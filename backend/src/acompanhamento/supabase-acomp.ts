// Parte B: acesso ao Postgres (PostgREST, chave de serviço só no backend). Sem pacote novo.
import { randomUUID } from "node:crypto";
import { prazosDaEtapa } from "./sugestao.js";
import type { EtapaAberta, LinhaEtapa, ModuloNovo, RepositorioAcomp, ResultadoAtribuir, ResultadoConclusao } from "./tipos-acomp.js";

interface Config { url: string; chaveServico: string }

type Linha = {
  id: string;
  nome: string;
  tipo: "interna" | "externa";
  recorrencia: "nenhuma" | "mensal" | "semanal";
  serie_id: string | null;
  prazo: string | null;
  concluida: boolean;
  modulos: { numero: number; nome: string; contratos?: { codigo: string; origem_codigo: string | null } };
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

  return {
    async confirmacao(id) {
      const l = await ler<{ assinaturas_confirmadas_em: string | null }[]>(`/contratos?id=eq.${q(id)}&select=assinaturas_confirmadas_em`);
      return l[0]?.assinaturas_confirmadas_em ?? null;
    },
    async confirmarAssinaturas(id, quando) {
      await gravar(`/contratos?id=eq.${q(id)}`, "PATCH", { assinaturas_confirmadas_em: quando.toISOString() });
    },
    async temModulos(id) {
      return (await ler<unknown[]>(`/modulos?contrato_id=eq.${q(id)}&select=id&limit=1`)).length > 0;
    },
    async criarEstrutura(id, modulos: ModuloNovo[]) {
      const criados = await (
        await gravar("/modulos", "POST", modulos.map((m) => ({ contrato_id: id, numero: m.numero, nome: m.nome, descricao: m.descricao })), "return=representation")
      ).json() as { id: string; numero: number }[];
      const idDoModulo = new Map(criados.map((m) => [m.numero, m.id]));
      const etapas: object[] = [];
      for (const m of modulos) {
        let n = 0;
        for (const e of m.etapas) {
          const serie = e.recorrencia && e.recorrencia !== "nenhuma" ? randomUUID() : null;
          for (const prazo of prazosDaEtapa(e)) {
            n += 1;
            const [a, mes] = prazo.split("-");
            etapas.push({
              modulo_id: idDoModulo.get(m.numero), numero: n, prazo, tipo: e.tipo, recorrencia: e.recorrencia ?? "nenhuma", serie_id: serie,
              nome: serie ? `${e.nome} — ${mes}/${a}` : e.nome, criterio_aceite: e.criterio ?? null, responsavel_nome: e.responsavelNome ?? null,
              // Todas as linhas com as mesmas chaves: o PostgREST recusa (400) um lote com objetos diferentes.
              concluida: e.concluida === true, concluida_em: e.concluida ? new Date().toISOString() : null, concluida_por: e.concluida ? "adm" : null, concluida_em_nome_de: e.concluida ? (e.responsavelNome ?? null) : null,
            });
          }
        }
      }
      await gravar("/etapas", "POST", etapas);
    },
    async criarSerie(contratoId, e) {
      const mods = await ler<{ id: string; numero: number; nome: string }[]>(`/modulos?contrato_id=eq.${q(contratoId)}&select=id,numero,nome&order=numero`);
      let modulo = mods.find((m) => m.nome === "Etapas recorrentes") ?? mods.find((m) => m.nome === "Rotina mensal");
      if (!modulo) {
        const criado = (await (await gravar("/modulos", "POST", [{ contrato_id: contratoId, numero: Math.max(0, ...mods.map((m) => m.numero)) + 1, nome: "Etapas recorrentes", descricao: "Etapas que se repetem até o fim do contrato." }], "return=representation")).json()) as { id: string; numero: number; nome: string }[];
        modulo = criado[0]!;
      }
      const ult = await ler<{ numero: number }[]>(`/etapas?modulo_id=eq.${q(modulo.id)}&select=numero&order=numero.desc&limit=1`);
      let n = ult[0]?.numero ?? 0;
      const serie = randomUUID();
      const linhas = prazosDaEtapa({ ...e, recorrencia: "mensal" }).map((prazo) => {
        n += 1;
        const [a, mes] = prazo.split("-");
        return { modulo_id: modulo!.id, numero: n, prazo, tipo: e.tipo, recorrencia: "mensal", serie_id: serie, nome: `${e.nome} — ${mes}/${a}`, criterio_aceite: null, responsavel_nome: e.responsavelNome ?? null };
      });
      await gravar("/etapas", "POST", linhas);
      return serie;
    },
    async editarSerie(serieId, p) {
      if (!UUID.test(serieId)) return "serie_inexistente";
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
    async removerSerie(serieId) {
      if (!UUID.test(serieId)) return "serie_inexistente";
      const l = await ler<{ id: string; concluida: boolean }[]>(`/etapas?serie_id=eq.${q(serieId)}&select=id,concluida`);
      if (l.length === 0) return "serie_inexistente";
      await gravar(`/etapas?serie_id=eq.${q(serieId)}&concluida=eq.false`, "DELETE");
      return { removidas: l.filter((x) => !x.concluida).length, mantidas: l.filter((x) => x.concluida).length };
    },
    async listar(id) {
      const l = await ler<Linha[]>(`/etapas?select=${CAMPOS},modulos!inner(numero,nome,contrato_id)&modulos.contrato_id=eq.${q(id)}&order=prazo`);
      return l.map(paraLinha);
    },
    async funcionarios() {
      return ler<{ id: string; nome: string }[]>("/funcionarios?ativo=eq.true&select=id,nome&order=nome");
    },
    async atribuir(etapaId, funcionarioId): Promise<ResultadoAtribuir> {
      if (!UUID.test(etapaId)) return "etapa_inexistente";
      const e = await ler<{ id: string; serie_id: string | null }[]>(`/etapas?id=eq.${q(etapaId)}&select=id,serie_id`);
      if (!e[0]) return "etapa_inexistente";
      if (funcionarioId !== null) {
        if (!UUID.test(funcionarioId) || (await ler<unknown[]>(`/funcionarios?id=eq.${q(funcionarioId)}&ativo=eq.true&select=id`)).length === 0) return "funcionario_invalido";
      }
      const ids = e[0].serie_id ? (await ler<{ id: string }[]>(`/etapas?serie_id=eq.${q(e[0].serie_id)}&select=id`)).map((x) => x.id) : [e[0].id];
      await gravar(`/atribuicoes?etapa_id=in.(${ids.map(q).join(",")})`, "DELETE");
      if (funcionarioId) await gravar("/atribuicoes", "POST", ids.map((i) => ({ etapa_id: i, funcionario_id: funcionarioId })));
      return "ok";
    },
    async registrarCobranca(etapaId, quando) {
      if (!UUID.test(etapaId) || (await ler<unknown[]>(`/etapas?id=eq.${q(etapaId)}&select=id`)).length === 0) return false;
      await gravar("/cobrancas", "POST", { etapa_id: etapaId, registrada_em: quando.toISOString() });
      return true;
    },
    async concluirPeloAdm(etapaId, quando): Promise<ResultadoConclusao> {
      if (!UUID.test(etapaId)) return "etapa_inexistente";
      const l = await ler<Linha[]>(`/etapas?id=eq.${q(etapaId)}&select=${CAMPOS},modulos(numero,nome)`);
      if (!l[0]) return "etapa_inexistente";
      if (l[0].concluida) return "ja_concluida";
      const nome = paraLinha(l[0]).responsavel?.nome ?? null;
      // Só conclui se ainda estiver aberta (evita concluir duas vezes ao mesmo tempo).
      const r = await rest(`/etapas?id=eq.${q(etapaId)}&concluida=eq.false`, {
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
      const l = await ler<Linha[]>(`/etapas?concluida=eq.false&prazo=not.is.null&select=${campos},modulos!inner(numero,nome,contratos!inner(codigo,origem_codigo))&modulos.contratos.ativo=eq.true${filtro}&order=prazo`);
      return l.map((e): EtapaAberta => ({ ...paraLinha(e), contrato: e.modulos.contratos?.origem_codigo ?? e.modulos.contratos?.codigo ?? "" }));
    },
  };
}
