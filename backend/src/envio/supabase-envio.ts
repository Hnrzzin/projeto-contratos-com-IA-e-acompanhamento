// Implementação real sobre `fetch` (PostgREST), sem pacote novo. Chave de serviço só no backend (D-45).
import { lerTudo } from "../ler-tudo.js";
import { registrarVersao } from "../empresa/guardar-pdf.js";
import { ErroDominio } from "../tipos.js";
import type { ContratoDoEspelho, DadosEnvio, Espelho, RepositorioEnvio } from "./tipos-envio.js";

interface Config {
  url: string;
  chaveServico: string;
}

const q = encodeURIComponent;

export function criarRepositorioEnvio(cfg: Config, f: typeof fetch = fetch): RepositorioEnvio {
  const cab = { apikey: cfg.chaveServico, Authorization: `Bearer ${cfg.chaveServico}`, "Content-Type": "application/json" };
  const rest = (caminho: string, init: RequestInit = {}) =>
    f(`${cfg.url}/rest/v1${caminho}`, { ...init, headers: { ...cab, ...(init.headers as object) }, signal: AbortSignal.timeout(10_000) });
  const ler = async (caminho: string, acao: string): Promise<any[]> => {
    const r = await rest(caminho);
    if (!r.ok) throw new Error(`Falha ao ${acao} (HTTP ${r.status}).`);
    return (await r.json()) as any[];
  };
  const gravar = async (caminho: string, corpo: unknown, acao: string): Promise<{ status: number; linhas: any[] }> => {
    const r = await rest(caminho, { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(corpo) });
    if (!r.ok && r.status !== 409) throw new Error(`Falha ao ${acao} (HTTP ${r.status}).`);
    return { status: r.status, linhas: r.ok ? ((await r.json()) as any[]) : [] };
  };

  const ehPerfilNovale = async (id: string) =>
    !!(await ler(`/empresas?id=eq.${q(id)}&tipo=eq.novale&select=id&limit=1`, "consultar o perfil da Novale"))[0];

  // INT-02: o código é reaproveitável (banco local recriado); só os contratos antigos, sem identificador, usam o código.
  const espelhoDoContrato = async (c: ContratoDoEspelho): Promise<Espelho | null> => {
    const filtro = c.espelhoId ? `id=eq.${q(c.espelhoId)}` : `origem_codigo=eq.${q(c.codigo)}`;
    const l = (await ler(`/contratos?${filtro}&select=id,empresa_id,titulo&limit=1`, "consultar o contrato"))[0];
    return l && (c.espelhoId || l.titulo === c.titulo) ? { contratoId: l.id, empresaId: l.empresa_id } : null;
  };

  const contratantePorNome = async (nome: string): Promise<string> => {
    let emp = (await ler(`/empresas?tipo=eq.contratante&nome=eq.${q(nome)}&select=id&limit=1`, "consultar a empresa"))[0];
    if (!emp) emp = (await gravar(`/empresas`, { tipo: "contratante", nome }, "criar a empresa")).linhas[0];
    return emp.id;
  };

  return {
    espelhoDoContrato,
    async garantirEspelho(c) {
      const ja = await espelhoDoContrato(c);
      if (ja) return ja;
      const emp = { id: await contratantePorNome(c.empresa) };
      const criado = await gravar(`/contratos`, { ...(c.espelhoId ? { id: c.espelhoId } : {}), titulo: c.titulo, empresa_id: emp.id, origem_codigo: c.codigo }, "criar o contrato");
      if (criado.status === 409) {
        const outra = await espelhoDoContrato(c); // outra chamada criou ao mesmo tempo
        if (outra) return outra;
        throw new ErroDominio(`O código ${c.codigo} já está ligado a outro contrato no Supabase. Nada foi alterado.`, 409);
      }
      return { contratoId: criado.linhas[0].id, empresaId: emp.id };
    },
    async marcarImportado(contratoId, d) {
      const r = await rest(`/contratos?id=eq.${q(contratoId)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ origem: "importado", codigo_referencia: d.codigoReferencia, assinado_em: d.assinadoEm, vigencia_inicio: d.vigenciaInicio, vigencia_fim: d.vigenciaFim, fase: "operacao" }),
      });
      if (!r.ok) throw new Error(`Falha ao marcar o contrato importado (HTTP ${r.status}).`);
    },
    async arquivarEspelho(contratoId, autor) {
      const r = await rest(`/contratos?id=eq.${q(contratoId)}&ativo=eq.true`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ativo: false, arquivado_em: new Date().toISOString(), arquivado_por: autor ?? null }) });
      if (!r.ok) throw new Error(`Falha ao arquivar o contrato (HTTP ${r.status}).`);
    },
    async perfilNovale(contratoId) {
      const l = await ler(`/contratos?id=eq.${q(contratoId)}&select=perfil:empresas!empresa_novale_id(id,nome,cnpj,endereco,representante)&limit=1`, "consultar o perfil da Novale");
      return l[0]?.perfil ?? null;
    },
    ehPerfilNovale,
    async definirPerfilNovale(contratoId, perfilId) {
      if (perfilId && !(await ehPerfilNovale(perfilId))) return "perfil_invalido";
      const r = await rest(`/contratos?id=eq.${q(contratoId)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ empresa_novale_id: perfilId }) });
      if (!r.ok) throw new Error(`Falha ao gravar o perfil da Novale (HTTP ${r.status}).`);
      return "ok";
    },
    async dados(contratoId): Promise<DadosEnvio> {
      const [pdfs, links, assin, recebimento] = await Promise.all([
        ler(`/documentos?contrato_id=eq.${q(contratoId)}&tipo=eq.contrato_pdf&select=nome,documento_versoes(versao,criado_em)&order=criado_em.asc,id.asc&limit=1`, "consultar o PDF"),
        ler(`/links_empresa?contrato_id=eq.${q(contratoId)}&order=criado_em.desc&limit=1&select=id,expira_em,revogado_em,desativado_em`, "consultar o link"),
        ler(`/documentos?contrato_id=eq.${q(contratoId)}&tipo=eq.assinado&select=nome,documento_versoes(versao,criado_em,hash_sha256)&order=criado_em.asc,id.asc&limit=1`, "consultar o assinado"),
        // Comprovante: data/hora e IP do evento de recebimento, só dos links deste contrato.
        ler(`/registro_acessos?evento=eq.assinado_recebido&links_empresa.contrato_id=eq.${q(contratoId)}&select=ip,criado_em,links_empresa!inner(contrato_id)&order=criado_em.desc&limit=1`, "consultar o recebimento"),
      ]);
      const ultima = (d: any) => (d?.documento_versoes ?? []).sort((a: any, b: any) => b.versao - a.versao)[0];
      const vp = ultima(pdfs[0]);
      const va = ultima(assin[0]);
      const l = links[0];
      return {
        pdf: vp ? { nome: pdfs[0].nome, versao: vp.versao, em: vp.criado_em } : null,
        link: l ? { id: l.id, expiraEm: l.expira_em, revogadoEm: l.revogado_em, desativadoEm: l.desativado_em } : null,
        assinado: va ? { nome: assin[0].nome, versao: va.versao, em: va.criado_em, hash: va.hash_sha256 ?? null, recebidoEm: recebimento[0]?.criado_em ?? null, ip: recebimento[0]?.ip ?? null } : null,
      };
    },
    async recebidos() {
      const l = await lerTudo<any>((c) => ler(c, "consultar os assinados"), `/documentos?tipo=eq.assinado&select=contratos!inner(id,origem_codigo,ativo)&contratos.ativo=eq.true&order=id`);
      return l.filter((d) => d.contratos.origem_codigo).map((d) => ({ id: d.contratos.id as string, codigo: d.contratos.origem_codigo as string }));
    },
    async contratante(contratoId) {
      const l = await ler(`/contratos?id=eq.${q(contratoId)}&select=empresa:empresas!empresa_id(id,nome,cnpj,endereco,representante)&limit=1`, "consultar a contratante");
      return l[0]?.empresa ?? null;
    },
    async definirContratante(contratoId, empresaId, nomePadrao) {
      if (empresaId && !(await ler(`/empresas?id=eq.${q(empresaId)}&tipo=eq.contratante&select=id&limit=1`, "consultar a empresa"))[0]) return "empresa_invalida";
      const r = await rest(`/contratos?id=eq.${q(contratoId)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ empresa_id: empresaId ?? (await contratantePorNome(nomePadrao)) }) });
      if (!r.ok) throw new Error(`Falha ao gravar a contratante (HTTP ${r.status}).`);
      return "ok";
    },
    registrarVersaoPdf: (contratoId, caminho, hash, nome) => registrarVersao(rest, contratoId, "contrato_pdf", caminho, hash, nome),
    async caminhoAssinado(contratoId) {
      const d = (await ler(`/documentos?contrato_id=eq.${q(contratoId)}&tipo=eq.assinado&select=nome,documento_versoes(versao,caminho_storage)&order=criado_em.asc,id.asc&limit=1`, "consultar o assinado"))[0];
      const v = (d?.documento_versoes ?? []).sort((a: any, b: any) => b.versao - a.versao)[0];
      return v ? { caminho: v.caminho_storage, nome: d.nome } : null;
    },
  };
}
