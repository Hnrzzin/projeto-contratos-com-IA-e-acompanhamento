// Parte B: acesso ao Postgres (PostgREST, chave de serviço só no backend). Sem pacote novo.
import { lerTudo } from "../ler-tudo.js";
import { ErroDominio } from "../tipos.js";
import { randomUUID } from "node:crypto";
import { prazosDaEtapa } from "./sugestao.js";
import { CODIGOS_ETAPA, type Autor, type EtapaAberta, type LinhaEtapa, type ModuloNovo, type RepositorioAcomp, type ResultadoConclusao, type ResultadoEtapa } from "./tipos-acomp.js";

interface Config { url: string; chaveServico: string }

type Linha = {
  id: string;
  nome: string;
  tipo: "interna" | "externa";
  recorrencia: "nenhuma" | "mensal" | "semanal";
  serie_id: string | null;
  prazo: string | null;
  concluida: boolean;
  modulos: { numero: number; nome: string; contratos?: { id?: string; codigo: string; origem_codigo: string | null } };
  atribuicoes: { funcionarios: { id: string; nome: string } | null }[];
  cobrancas: { registrada_em: string }[];
  responsavel_nome: string | null;
  concluida_em: string | null;
  concluida_por: "funcionario" | "adm" | null;
  concluida_em_nome_de: string | null;
};

const CAMPOS = "id,nome,tipo,recorrencia,serie_id,prazo,concluida,atribuicoes(funcionarios(id,nome)),cobrancas(registrada_em),responsavel_nome,concluida_em,concluida_por,concluida_em_nome_de";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function paraLinha(e: Linha): LinhaEtapa {
  return {
    id: e.id, moduloNumero: e.modulos.numero, moduloNome: e.modulos.nome, nome: e.nome, tipo: e.tipo, recorrencia: e.recorrencia,
    serieId: e.serie_id, prazo: e.prazo, concluida: e.concluida,
    responsavel: e.atribuicoes[0]?.funcionarios ?? (e.responsavel_nome ? { id: "", nome: e.responsavel_nome } : null),
    ultimaCobranca: e.cobrancas.map((c) => c.registrada_em).sort().at(-1) ?? null,
    concluidaEm: e.concluida_em, concluidaPor: e.concluida_por, emNomeDe: e.concluida_em_nome_de,
  };
}

export function criarRepositorioAcomp(cfg: Config, f: typeof fetch = fetch): RepositorioAcomp {
  const cab = { apikey: cfg.chaveServico, Authorization: `Bearer ${cfg.chaveServico}`, "Content-Type": "application/json" };
  const rest = (caminho: string, init: RequestInit = {}) =>
    f(`${cfg.url}/rest/v1${caminho}`, { ...init, headers: { ...cab, ...(init.headers as object) }, signal: AbortSignal.timeout(15_000) });
  const ler = async <T>(caminho: string): Promise<T> => {
    const r = await rest(caminho);
    if (!r.ok) throw new Error(`Falha ao consultar o banco (HTTP ${r.status}).`);
    return (await r.json()) as T;
  };
  const gravar = async (caminho: string, metodo: string, corpo?: unknown, prefer = "return=minimal") => {
    const r = await rest(caminho, { method: metodo, headers: { Prefer: prefer }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    if (!r.ok) throw new Error(`Falha ao gravar no banco (HTTP ${r.status}).`);
    return r;
  };
  const q = encodeURIComponent;
  /** Função do banco: alteração e histórico na mesma transação. */
  const funcao = async (nome: string, args: object): Promise<ResultadoEtapa> => {
    const r = await rest(`/rpc/${nome}`, { method: "POST", body: JSON.stringify(args) });
    if (r.ok) return "ok";
    const erro = (await r.json().catch(() => null)) as { code?: string; message?: string } | null;
    const codigo = erro?.code === "P0001" ? CODIGOS_ETAPA.find((c) => c === erro.message) : undefined;
    if (codigo) return codigo;
    throw new Error(`Falha ao gravar no banco (HTTP ${r.status}).`);
  };
  /** Função da migração 11. `ausente`: o banco ainda não a tem e vale o caminho antigo, sem transação. */
  const transacao = async (nome: string, args: object): Promise<{ ausente: true } | { ausente: false; erro?: string; dados?: unknown }> => {
    const r = await rest(`/rpc/${nome}`, { method: "POST", body: JSON.stringify(args) });
    const corpo = (await r.json().catch(() => null)) as { code?: string; message?: string } | null;
    if (r.ok) return { ausente: false, dados: corpo };
    if (r.status === 404 && corpo?.code === "PGRST202") return { ausente: true };
    if (corpo?.code === "P0001") return { ausente: false, erro: corpo.message };
    throw new Error(`Falha ao gravar no banco (HTTP ${r.status}).`);
  };
  const quem = (a: Autor) => ({ p_autor: a.id, p_autor_nome: a.nome });

  return {
    async confirmacao(id) {
      const l = await ler<{ assinaturas_confirmadas_em: string | null }[]>(`/contratos?id=eq.${q(id)}&select=assinaturas_confirmadas_em`);
      return l[0]?.assinaturas_confirmadas_em ?? null;
    },
    async confirmarAssinaturas(id, quando) {
      await gravar(`/contratos?id=eq.${q(id)}&assinaturas_confirmadas_em=is.null`, "PATCH", { assinaturas_confirmadas_em: quando.toISOString() });
    },
    async fimDaVigencia(id) {
      const l = await ler<{ vigencia_fim: string | null }[]>(`/contratos?id=eq.${q(id)}&select=vigencia_fim`);
      return l[0]?.vigencia_fim ?? null;
    },
    async definirFimDaVigencia(id, data) {
      await gravar(`/contratos?id=eq.${q(id)}`, "PATCH", { vigencia_fim: data });
    },
    async vigencias() {
      const l = await lerTudo<{ codigo: string; origem_codigo: string | null; titulo: string; vigencia_fim: string; empresas: { nome: string } }>(
        ler, `/contratos?ativo=eq.true&vigencia_fim=not.is.null&select=codigo,origem_codigo,titulo,vigencia_fim,empresas!contratos_empresa_id_fkey(nome)&order=id`,
      );
      return l.map((c) => ({ contrato: c.origem_codigo ?? c.codigo, titulo: c.titulo, empresa: c.empresas.nome, fim: c.vigencia_fim }));
    },
    async temModulos(id) {
      return (await ler<unknown[]>(`/modulos?contrato_id=eq.${q(id)}&select=id&limit=1`)).length > 0;
    },
    async criarEstrutura(id, modulos: ModuloNovo[]) {
      const comEtapas = modulos.map((m) => {
        let n = 0;
        const etapas: object[] = [];
        for (const e of m.etapas) {
          const serie = e.recorrencia && e.recorrencia !== "nenhuma" ? randomUUID() : null;
          for (const prazo of prazosDaEtapa(e)) {
            n += 1;
            const [a, mes] = prazo.split("-");
            etapas.push({
              numero: n, prazo, tipo: e.tipo, recorrencia: e.recorrencia ?? "nenhuma", serie_id: serie,
              nome: serie ? `${e.nome} — ${mes}/${a}` : e.nome, criterio_aceite: e.criterio ?? null, responsavel_nome: e.responsavelNome ?? null,
              // Todas as linhas com as mesmas chaves: o PostgREST recusa (400) um lote com objetos diferentes.
              concluida: e.concluida === true, concluida_em: e.concluida ? new Date().toISOString() : null, concluida_por: e.concluida ? "adm" : null, concluida_em_nome_de: e.concluida ? (e.responsavelNome ?? null) : null,
            });
          }
        }
        return { numero: m.numero, nome: m.nome, descricao: m.descricao, etapas };
      });
      const jaMontado = () => new ErroDominio("O acompanhamento deste contrato já foi montado.", 409);
      const rpc = await transacao("criar_estrutura", { p_contrato: id, p_modulos: comEtapas });
      if (!rpc.ausente) {
        if (rpc.erro === "ja_montado") throw jaMontado();
        if (rpc.erro) throw new Error("Falha ao montar o acompanhamento.");
        return;
      }
      const r = await rest("/modulos", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(comEtapas.map((m) => ({ contrato_id: id, numero: m.numero, nome: m.nome, descricao: m.descricao }))) });
      if (r.status === 409) throw jaMontado(); // outro pedido criou ao mesmo tempo
      if (!r.ok) throw new Error(`Falha ao gravar no banco (HTTP ${r.status}).`);
      const criados = (await r.json()) as { id: string; numero: number }[];
      const idDoModulo = new Map(criados.map((m) => [m.numero, m.id]));
      const etapas = comEtapas.flatMap((m) => m.etapas.map((e) => ({ modulo_id: idDoModulo.get(m.numero), ...e })));
      try {
        if (etapas.length) await gravar("/etapas", "POST", etapas);
      } catch (e) {
        // Desfaz só os módulos criados agora, para a montagem poder ser repetida.
        await gravar(`/modulos?id=in.(${criados.map((m) => q(m.id)).join(",")})`, "DELETE").catch(() => undefined);
        throw e;
      }
    },
    async criarSerie(contratoId, e, autor) {
      const serie = randomUUID();
      const base = prazosDaEtapa({ ...e, recorrencia: "mensal" }).map((prazo) => {
        const [a, mes] = prazo.split("-");
        return { prazo, tipo: e.tipo, serie_id: serie, nome: `${e.nome} — ${mes}/${a}`, responsavel_nome: e.responsavelNome ?? null };
      });
      const rpc = await transacao("criar_serie", { p_contrato: contratoId, p_etapas: base, ...quem(autor) });
      if (!rpc.ausente) {
        if (rpc.erro) throw new Error("Falha ao criar a etapa recorrente.");
        return serie;
      }
      const mods = await ler<{ id: string; numero: number; nome: string }[]>(`/modulos?contrato_id=eq.${q(contratoId)}&select=id,numero,nome&order=numero`);
      let modulo = mods.find((m) => m.nome === "Etapas recorrentes") ?? mods.find((m) => m.nome === "Rotina mensal");
      if (!modulo) {
        const criado = (await (await gravar("/modulos", "POST", [{ contrato_id: contratoId, numero: Math.max(0, ...mods.map((m) => m.numero)) + 1, nome: "Etapas recorrentes", descricao: "Etapas que se repetem até o fim do contrato." }], "return=representation")).json()) as { id: string; numero: number; nome: string }[];
        modulo = criado[0]!;
      }
      const ult = await ler<{ numero: number }[]>(`/etapas?modulo_id=eq.${q(modulo.id)}&select=numero&order=numero.desc&limit=1`);
      let n = ult[0]?.numero ?? 0;
      await gravar("/etapas", "POST", base.map((x) => ({ modulo_id: modulo!.id, numero: ++n, recorrencia: "mensal", criterio_aceite: null, ...x })));
      return serie;
    },
    async editarSerie(serieId, p, autor) {
      if (!UUID.test(serieId)) return "serie_inexistente";
      const rpc = await transacao("editar_serie", { p_serie: serieId, p_nome: p.nome ?? null, p_tipo: p.tipo ?? null, p_dia: p.dia ?? null, ...quem(autor) });
      if (!rpc.ausente) {
        if (rpc.erro === "serie_inexistente" || rpc.erro === "sem_abertas") return rpc.erro;
        if (rpc.erro) throw new Error("Falha ao alterar a etapa recorrente.");
        return "ok";
      }
      const l = await ler<{ id: string; prazo: string | null; concluida: boolean }[]>(`/etapas?serie_id=eq.${q(serieId)}&select=id,prazo,concluida`);
      if (l.length === 0) return "serie_inexistente";
      const abertas = l.filter((x) => !x.concluida && x.prazo);
      if (abertas.length === 0) return "sem_abertas";
      for (const x of abertas) {
        const [a, mes] = x.prazo!.split("-");
        const patch: Record<string, unknown> = {};
        if (p.nome !== undefined) patch.nome = `${p.nome} — ${mes}/${a}`;
        if (p.tipo !== undefined) patch.tipo = p.tipo;
        if (p.dia !== undefined) patch.prazo = `${a}-${mes}-${String(p.dia).padStart(2, "0")}`;
        if (Object.keys(patch).length > 0) await gravar(`/etapas?id=eq.${q(x.id)}&concluida=eq.false`, "PATCH", patch);
      }
      return "ok";
    },
    async removerSerie(serieId, autor) {
      if (!UUID.test(serieId)) return "serie_inexistente";
      const rpc = await transacao("remover_serie", { p_serie: serieId, ...quem(autor) });
      if (!rpc.ausente) {
        if (rpc.erro === "serie_inexistente") return "serie_inexistente";
        if (rpc.erro) throw new Error("Falha ao remover a etapa recorrente.");
        return rpc.dados as { removidas: number; mantidas: number };
      }
      const l = await ler<{ id: string; concluida: boolean }[]>(`/etapas?serie_id=eq.${q(serieId)}&select=id,concluida`);
      if (l.length === 0) return "serie_inexistente";
      await gravar(`/etapas?serie_id=eq.${q(serieId)}&concluida=eq.false`, "DELETE");
      return { removidas: l.filter((x) => !x.concluida).length, mantidas: l.filter((x) => x.concluida).length };
    },
    async listar(id) {
      const l = await ler<Linha[]>(`/etapas?select=${CAMPOS},modulos!inner(numero,nome,contrato_id)&modulos.contrato_id=eq.${q(id)}&arquivada_em=is.null&order=prazo`);
      return l.map(paraLinha);
    },
    async arquivadas(id) {
      const l = await ler<Linha[]>(`/etapas?select=${CAMPOS},modulos!inner(numero,nome,contrato_id)&modulos.contrato_id=eq.${q(id)}&arquivada_em=not.is.null&order=prazo`);
      return l.map(paraLinha);
    },
    async modulos(id) {
      return ler<{ id: string; numero: number; nome: string }[]>(`/modulos?contrato_id=eq.${q(id)}&select=id,numero,nome&order=numero`);
    },
    async criarEtapa(contratoId, e, motivo, autor) {
      return funcao("criar_etapa", { p_contrato: contratoId, p_modulo: e.moduloId, p_nome: e.nome, p_prazo: e.prazo, p_tipo: e.tipo, p_funcionario: e.funcionarioId, p_motivo: motivo, ...quem(autor) });
    },
    async editarEtapa(id, a, motivo, autor) {
      if (!UUID.test(id)) return "etapa_inexistente";
      return funcao("editar_etapa", { p_etapa: id, p_nome: a.nome ?? null, p_prazo: a.prazo ?? null, p_tipo: a.tipo ?? null, p_mudar_responsavel: a.funcionarioId !== undefined, p_funcionario: a.funcionarioId ?? null, p_motivo: motivo, ...quem(autor) });
    },
    async arquivarEtapa(id, arquivar, motivo, autor) {
      if (!UUID.test(id)) return "etapa_inexistente";
      return funcao("arquivar_etapa", { p_etapa: id, p_arquivar: arquivar, p_motivo: motivo, ...quem(autor) });
    },
    async observar(id, texto, autor) {
      if (!UUID.test(id)) return "etapa_inexistente";
      return funcao("observar_etapa", { p_etapa: id, p_texto: texto, ...quem(autor) });
    },
    async registro(id) {
      if (!UUID.test(id)) return { historico: [], observacoes: [] };
      const [h, o] = await Promise.all([
        ler<{ quando: string; autor_nome: string; acao: string; campo: string | null; valor_anterior: string | null; valor_novo: string | null; motivo: string | null }[]>(`/etapa_historico?etapa_id=eq.${q(id)}&select=quando,autor_nome,acao,campo,valor_anterior,valor_novo,motivo&order=id.desc`),
        ler<{ criada_em: string; autor_nome: string; texto: string }[]>(`/etapa_observacoes?etapa_id=eq.${q(id)}&select=criada_em,autor_nome,texto&order=criada_em.desc`),
      ]);
      return {
        historico: h.map((x) => ({ quando: x.quando, autor: x.autor_nome, acao: x.acao, campo: x.campo, anterior: x.valor_anterior, novo: x.valor_novo, motivo: x.motivo })),
        observacoes: o.map((x) => ({ quando: x.criada_em, autor: x.autor_nome, texto: x.texto })),
      };
    },
    async funcionarios() {
      return ler<{ id: string; nome: string }[]>("/funcionarios?ativo=eq.true&select=id,nome&order=nome");
    },
    async atribuir(etapaId, funcionarioId, autor) {
      if (!UUID.test(etapaId)) return "etapa_inexistente";
      if (funcionarioId !== null && !UUID.test(funcionarioId)) return "funcionario_invalido";
      return funcao("atribuir_etapa", { p_etapa: etapaId, p_funcionario: funcionarioId, ...quem(autor) });
    },
    async registrarCobranca(etapaId, quando) {
      if (!UUID.test(etapaId) || (await ler<unknown[]>(`/etapas?id=eq.${q(etapaId)}&arquivada_em=is.null&select=id`)).length === 0) return false;
      await gravar("/cobrancas", "POST", { etapa_id: etapaId, registrada_em: quando.toISOString() });
      return true;
    },
    async concluirPeloAdm(etapaId, quando, observacao): Promise<ResultadoConclusao> {
      if (!UUID.test(etapaId)) return "etapa_inexistente";
      const l = await ler<Linha[]>(`/etapas?id=eq.${q(etapaId)}&arquivada_em=is.null&select=${CAMPOS},modulos(numero,nome)`);
      if (!l[0]) return "etapa_inexistente";
      if (l[0].concluida) return "ja_concluida";
      const nome = paraLinha(l[0]).responsavel?.nome ?? null;
      if (observacao) {
        // Conclusão e observação numa transação só (migração 15): se a observação falhar, a etapa continua aberta.
        const rpc = await transacao("concluir_etapa_pelo_adm", { p_etapa: etapaId, p_quando: quando.toISOString(), p_nome: nome, p_texto: observacao.texto, p_autor: observacao.autor.id, p_autor_nome: observacao.autor.nome });
        if (rpc.ausente) throw new Error("A função concluir_etapa_pelo_adm não existe no banco (migração 15).");
        if (rpc.erro) throw new Error(`Falha ao gravar no banco: ${rpc.erro}`);
        if (rpc.dados === "ok" || rpc.dados === "ja_concluida" || rpc.dados === "etapa_inexistente") return rpc.dados;
        throw new Error("Resposta inesperada ao concluir a etapa.");
      }
      // Só conclui se ainda estiver aberta (evita concluir duas vezes ao mesmo tempo).
      const r = await rest(`/etapas?id=eq.${q(etapaId)}&concluida=eq.false&arquivada_em=is.null`, {
        method: "PATCH", headers: { Prefer: "return=representation" },
        body: JSON.stringify({ concluida: true, concluida_em: quando.toISOString(), concluida_por: "adm", concluida_em_nome_de: nome }),
      });
      if (!r.ok) throw new Error(`Falha ao gravar no banco (HTTP ${r.status}).`);
      return ((await r.json()) as unknown[]).length > 0 ? "ok" : "ja_concluida";
    },
    async abertas(funcionarioId) {
      const filtro = funcionarioId ? `&atribuicoes.funcionario_id=eq.${q(funcionarioId)}` : "";
      const join = funcionarioId ? "atribuicoes!inner(funcionarios(id,nome))" : "atribuicoes(funcionarios(id,nome))";
      const campos = CAMPOS.replace("atribuicoes(funcionarios(id,nome))", join);
      const l = await lerTudo<Linha>(ler, `/etapas?concluida=eq.false&prazo=not.is.null&arquivada_em=is.null&select=${campos},modulos!inner(numero,nome,contratos!inner(id,codigo,origem_codigo))&modulos.contratos.ativo=eq.true${filtro}&order=prazo,id`);
      return l.map((e): EtapaAberta => ({ ...paraLinha(e), contrato: e.modulos.contratos?.origem_codigo ?? e.modulos.contratos?.codigo ?? "", contratoId: e.modulos.contratos?.id }));
    },
  };
}
