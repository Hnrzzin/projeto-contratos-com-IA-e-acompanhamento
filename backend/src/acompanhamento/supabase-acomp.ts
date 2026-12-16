// Parte B: acesso ao Postgres (PostgREST, chave de serviço só no backend). Sem pacote novo.
import { randomUUID } from "node:crypto";
import { prazosDaEtapa } from "./sugestao.js";
import type { EtapaAberta, LinhaEtapa, ModuloNovo, RepositorioAcomp, ResultadoAtribuir } from "./tipos-acomp.js";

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
};

const CAMPOS = "id,nome,tipo,recorrencia,serie_id,prazo,concluida,atribuicoes(funcionarios(id,nome)),cobrancas(registrada_em)";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function paraLinha(e: Linha): LinhaEtapa {
  return {
    id: e.id, moduloNumero: e.modulos.numero, moduloNome: e.modulos.nome, nome: e.nome, tipo: e.tipo, recorrencia: e.recorrencia,
    serieId: e.serie_id, prazo: e.prazo, concluida: e.concluida, responsavel: e.atribuicoes[0]?.funcionarios ?? null,
    ultimaCobranca: e.cobrancas.map((c) => c.registrada_em).sort().at(-1) ?? null,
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
              nome: serie ? `${e.nome} — ${mes}/${a}` : e.nome, criterio_aceite: e.criterio ?? null,
            });
          }
        }
      }
      await gravar("/etapas", "POST", etapas);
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
    async abertas(funcionarioId) {
      const filtro = funcionarioId ? `&atribuicoes.funcionario_id=eq.${q(funcionarioId)}` : "";
      const join = funcionarioId ? "atribuicoes!inner(funcionarios(id,nome))" : "atribuicoes(funcionarios(id,nome))";
      const campos = CAMPOS.replace("atribuicoes(funcionarios(id,nome))", join);
      const l = await ler<Linha[]>(`/etapas?concluida=eq.false&prazo=not.is.null&select=${campos},modulos(numero,nome,contratos(codigo,origem_codigo))${filtro}&order=prazo`);
      return l.map((e): EtapaAberta => ({ ...paraLinha(e), contrato: e.modulos.contratos?.origem_codigo ?? e.modulos.contratos?.codigo ?? "" }));
    },
  };
}
