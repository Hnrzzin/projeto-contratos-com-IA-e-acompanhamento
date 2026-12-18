// Implementação real sobre `fetch` (PostgREST), sem pacote novo. Chave de serviço só no backend (D-45).
import type { DadosEnvio, Espelho, RepositorioEnvio } from "./tipos-envio.js";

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

  const espelhoDoCodigo = async (codigo: string): Promise<Espelho | null> => {
    const l = await ler(`/contratos?origem_codigo=eq.${q(codigo)}&select=id,empresa_id&limit=1`, "consultar o contrato");
    return l[0] ? { contratoId: l[0].id, empresaId: l[0].empresa_id } : null;
  };

  return {
    espelhoDoCodigo,
    async garantirEspelho(codigo, titulo, empresaNome) {
      const ja = await espelhoDoCodigo(codigo);
      if (ja) return ja;
      let emp = (await ler(`/empresas?tipo=eq.contratante&nome=eq.${q(empresaNome)}&select=id&limit=1`, "consultar a empresa"))[0];
      if (!emp) emp = (await gravar(`/empresas`, { tipo: "contratante", nome: empresaNome }, "criar a empresa")).linhas[0];
      const c = await gravar(`/contratos`, { titulo, empresa_id: emp.id, origem_codigo: codigo }, "criar o contrato");
      if (c.status === 409) {
        const outra = await espelhoDoCodigo(codigo); // outra chamada criou ao mesmo tempo
        if (outra) return outra;
        throw new Error("Conflito ao criar o contrato.");
      }
      return { contratoId: c.linhas[0].id, empresaId: emp.id };
    },
    async marcarImportado(contratoId, d) {
      const r = await rest(`/contratos?id=eq.${q(contratoId)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ origem: "importado", codigo_referencia: d.codigoReferencia, assinado_em: d.assinadoEm, vigencia_inicio: d.vigenciaInicio, vigencia_fim: d.vigenciaFim, fase: "operacao" }),
      });
      if (!r.ok) throw new Error(`Falha ao marcar o contrato importado (HTTP ${r.status}).`);
    },
    async arquivarEspelho(contratoId) {
      const r = await rest(`/contratos?id=eq.${q(contratoId)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ativo: false }) });
      if (!r.ok) throw new Error(`Falha ao arquivar o contrato (HTTP ${r.status}).`);
    },
    async perfilNovale(contratoId) {
      const l = await ler(`/contratos?id=eq.${q(contratoId)}&select=perfil:empresas!empresa_novale_id(id,nome,cnpj,endereco,representante)&limit=1`, "consultar o perfil da Novale");
      return l[0]?.perfil ?? null;
    },
    async definirPerfilNovale(contratoId, perfilId) {
      if (perfilId && !(await ler(`/empresas?id=eq.${q(perfilId)}&tipo=eq.novale&select=id&limit=1`, "consultar o perfil da Novale"))[0]) return "perfil_invalido";
      const r = await rest(`/contratos?id=eq.${q(contratoId)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ empresa_novale_id: perfilId }) });
      if (!r.ok) throw new Error(`Falha ao gravar o perfil da Novale (HTTP ${r.status}).`);
      return "ok";
    },
    async dados(contratoId): Promise<DadosEnvio> {
      const [pdfs, links, assin] = await Promise.all([
        ler(`/documentos?contrato_id=eq.${q(contratoId)}&tipo=eq.contrato_pdf&select=nome,documento_versoes(versao,criado_em)&limit=1`, "consultar o PDF"),
        ler(`/links_empresa?contrato_id=eq.${q(contratoId)}&order=criado_em.desc&limit=1&select=id,expira_em,revogado_em,desativado_em`, "consultar o link"),
        ler(`/documentos?contrato_id=eq.${q(contratoId)}&tipo=eq.assinado&select=nome,documento_versoes(versao,criado_em,hash_sha256)&limit=1`, "consultar o assinado"),
      ]);
      const ultima = (d: any) => (d?.documento_versoes ?? []).sort((a: any, b: any) => b.versao - a.versao)[0];
      const vp = ultima(pdfs[0]);
      const va = ultima(assin[0]);
      const l = links[0];
      return {
        pdf: vp ? { nome: pdfs[0].nome, versao: vp.versao, em: vp.criado_em } : null,
        link: l ? { id: l.id, expiraEm: l.expira_em, revogadoEm: l.revogado_em, desativadoEm: l.desativado_em } : null,
        assinado: va ? { nome: assin[0].nome, versao: va.versao, em: va.criado_em, hash: va.hash_sha256 ?? null } : null,
      };
    },
    async proximoCaminhoPdf(contratoId) {
      const d = (await ler(`/documentos?contrato_id=eq.${q(contratoId)}&tipo=eq.contrato_pdf&select=documento_versoes(versao)&limit=1`, "consultar o PDF"))[0];
      const versao = Math.max(0, ...((d?.documento_versoes ?? []) as any[]).map((x) => x.versao)) + 1;
      return { versao, caminho: `${contratoId}/contrato/v${versao}.pdf` };
    },
    async registrarVersaoPdf(contratoId, versao, caminho, hash, nome) {
      let id = (await ler(`/documentos?contrato_id=eq.${q(contratoId)}&tipo=eq.contrato_pdf&select=id&limit=1`, "consultar o PDF"))[0]?.id as string | undefined;
      if (!id) id = (await gravar(`/documentos`, { contrato_id: contratoId, tipo: "contrato_pdf", nome }, "criar o documento")).linhas[0].id;
      const v = await gravar(`/documento_versoes`, { documento_id: id, versao, caminho_storage: caminho, hash_sha256: hash }, "registrar a versão do PDF");
      if (v.status === 409) throw new Error("Versão já existe.");
    },
    async caminhoAssinado(contratoId) {
      const d = (await ler(`/documentos?contrato_id=eq.${q(contratoId)}&tipo=eq.assinado&select=nome,documento_versoes(versao,caminho_storage)&limit=1`, "consultar o assinado"))[0];
      const v = (d?.documento_versoes ?? []).sort((a: any, b: any) => b.versao - a.versao)[0];
      return v ? { caminho: v.caminho_storage, nome: d.nome } : null;
    },
  };
}
