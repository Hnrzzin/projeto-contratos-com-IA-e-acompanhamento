// T-031: acesso ao Postgres (PostgREST, chave de serviço só no backend). Sem pacote novo.
import { lerTudo } from "../ler-tudo.js";
import { repeticaoJaAparece, type Recorrencia } from "../acompanhamento/tipos-acomp.js";
import type { ContratoResumo, EtapaConcluidaAdm, EtapaDoFuncionario, LinhaAcompanhamento, ModuloAceite, RepositorioGestao } from "./tipos-gestao.js";

interface Config {
  url: string;
  chavePublica: string;
  chaveServico: string;
}

type LinhaEtapa = {
  id: string;
  nome: string;
  prazo: string | null;
  criterio_aceite: string | null;
  concluida: boolean;
  concluida_em: string | null;
  recorrencia: Recorrencia;
  modulos: { numero: number; nome: string; contratos: { codigo: string; origem_codigo: string | null } };
};

// Só contratos ativos: os arquivados saem das listas.
const MODULO_ATIVO = "modulos!inner(numero,nome,contratos!inner(codigo,origem_codigo))";
const SELECT_ETAPA = `etapas!inner(id,nome,prazo,criterio_aceite,concluida,concluida_em,recorrencia,${MODULO_ATIVO})`;
const SO_ATIVOS = "etapas.modulos.contratos.ativo=eq.true&etapas.arquivada_em=is.null";

function paraEtapa(e: LinhaEtapa): EtapaDoFuncionario {
  return {
    id: e.id,
    contrato: e.modulos.contratos.origem_codigo ?? e.modulos.contratos.codigo,
    modulo: e.modulos.nome,
    etapa: e.nome,
    criterio: e.criterio_aceite,
    prazo: e.prazo,
    concluida: e.concluida,
  };
}

export function criarRepositorioGestao(cfg: Config, f: typeof fetch = fetch): RepositorioGestao {
  const cab = { apikey: cfg.chaveServico, Authorization: `Bearer ${cfg.chaveServico}`, "Content-Type": "application/json" };
  const rest = (caminho: string, init: RequestInit = {}) =>
    f(`${cfg.url}/rest/v1${caminho}`, { ...init, headers: { ...cab, ...(init.headers as object) }, signal: AbortSignal.timeout(10_000) });
  const ler = async <T>(caminho: string): Promise<T> => {
    const r = await rest(caminho);
    if (!r.ok) throw new Error(`Falha ao consultar o banco (HTTP ${r.status}).`);
    return (await r.json()) as T;
  };
  const q = encodeURIComponent;

  return {
    async etapasDoFuncionario(funcionarioId, ocultarConcluidasAntesDe, agoraMs) {
      const l = await lerTudo<{ etapas: LinhaEtapa }>(ler, `/atribuicoes?funcionario_id=eq.${q(funcionarioId)}&select=${SELECT_ETAPA}&${SO_ATIVOS}&order=etapa_id`);
      // Filtro aqui (não no PostgREST): `concluida_em` é sempre preenchido em concluída (check do banco).
      const corte = ocultarConcluidasAntesDe?.getTime();
      return l
        .filter((a) => corte === undefined || !a.etapas.concluida || !a.etapas.concluida_em || Date.parse(a.etapas.concluida_em) >= corte)
        .filter((a) => agoraMs === undefined || repeticaoJaAparece({ recorrencia: a.etapas.recorrencia, concluida: a.etapas.concluida, prazo: a.etapas.prazo }, agoraMs))
        .map((a) => paraEtapa(a.etapas));
    },
    async concluirEtapa(funcionarioId, etapaId, tokenDoFuncionario, observacao) {
      const a = await ler<unknown[]>(`/atribuicoes?funcionario_id=eq.${q(funcionarioId)}&etapa_id=eq.${q(etapaId)}&select=etapa_id,etapas!inner(id)&etapas.arquivada_em=is.null`);
      if (a.length === 0) return "nao_encontrada";
      // Com a chave de serviço o gatilho de `etapas` falha (sem acesso ao schema privado), e seria o código, não o banco,
      // a decidir. Com a sessão do funcionário valem a RLS e o gatilho restringe_update_etapa.
      const r = await f(`${cfg.url}/rest/v1/etapas?id=eq.${q(etapaId)}&concluida=eq.false`, {
        method: "PATCH",
        headers: { apikey: cfg.chavePublica, Authorization: `Bearer ${tokenDoFuncionario}`, "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ concluida: true }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) throw new Error(`Falha ao concluir a etapa (HTTP ${r.status}).`);
      if (((await r.json()) as unknown[]).length !== 1) return "ja_concluida";
      // Só quem de fato concluiu grava a observação; a chave primária (etapa_id) impede uma segunda.
      if (observacao) {
        const o = await rest("/etapa_observacao_funcionario", { method: "POST", body: JSON.stringify({ etapa_id: etapaId, funcionario_id: funcionarioId, texto: observacao }) });
        if (!o.ok) throw new Error(`A etapa foi concluída, mas a observação não foi gravada (HTTP ${o.status}).`);
      }
      return "ok";
    },
    async acompanhamento(agoraMs) {
      // D-114: repetição de recorrente que ainda não chegou fica fora da lista (continua no banco).
      const aparece = (e: LinhaEtapa) => agoraMs === undefined || repeticaoJaAparece({ recorrencia: e.recorrencia, concluida: e.concluida, prazo: e.prazo }, agoraMs);
      const l = await lerTudo<{ etapas: LinhaEtapa; funcionarios: { nome: string } }>(ler, `/atribuicoes?select=${SELECT_ETAPA},funcionarios(nome)&${SO_ATIVOS}&order=etapa_id`);
      const delegadas = l.filter((a) => aparece(a.etapas)).map((a): LinhaAcompanhamento => ({ ...paraEtapa(a.etapas), funcionario: a.funcionarios.nome }));
      // Contrato importado: o responsável é só um nome (sem cadastro de funcionário).
      const soNome = await lerTudo<LinhaEtapa & { responsavel_nome: string; atribuicoes: unknown[] }>(
        ler, `/etapas?responsavel_nome=not.is.null&select=id,nome,prazo,criterio_aceite,concluida,recorrencia,responsavel_nome,atribuicoes(etapa_id),${MODULO_ATIVO}&modulos.contratos.ativo=eq.true&arquivada_em=is.null&order=id`,
      );
      const importadas = soNome.filter((e) => e.atribuicoes.length === 0 && aparece(e)).map((e): LinhaAcompanhamento => ({ ...paraEtapa(e), funcionario: e.responsavel_nome }));
      return [...delegadas, ...importadas];
    },
    async modulos() {
      const l = await ler<Array<{ id: string; numero: number; nome: string; aceite_em: string | null; contratos: { codigo: string; origem_codigo: string | null } }>>(
        `/modulos?select=id,numero,nome,aceite_em,contratos!inner(codigo,origem_codigo,origem)&contratos.origem=eq.elaboracao&contratos.ativo=eq.true&order=numero`,
      );
      return l.map((m): ModuloAceite => ({ id: m.id, contrato: m.contratos.origem_codigo ?? m.contratos.codigo, modulo: m.nome, aceito: m.aceite_em !== null }));
    },
    async registrarAceite(moduloId, quando) {
      // Só o primeiro aceite grava: repetir não troca a data.
      const r = await rest(`/modulos?id=eq.${q(moduloId)}&aceite_em=is.null`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ aceite_em: quando.toISOString() }),
      });
      if (!r.ok) throw new Error(`Falha ao registrar o aceite (HTTP ${r.status}).`);
      if (((await r.json()) as unknown[]).length === 1) return true;
      return (await ler<unknown[]>(`/modulos?id=eq.${q(moduloId)}&select=id`)).length === 1;
    },
    async concluidas(ocultarAntesDe) {
      const l = await lerTudo<{ id: string; nome: string; prazo: string | null; concluida_em: string; concluida_por: "funcionario" | "adm" | null; responsavel_nome: string | null;
        modulos: { nome: string; contratos: { codigo: string; origem_codigo: string | null } }; atribuicoes: Array<{ funcionarios: { nome: string } }> }>(
        ler, `/etapas?concluida=eq.true&select=id,nome,prazo,concluida_em,concluida_por,responsavel_nome,modulos(nome,contratos(codigo,origem_codigo)),atribuicoes(funcionarios(nome))&order=concluida_em.desc,id`,
      );
      return l.map((e): EtapaConcluidaAdm => ({
        id: e.id, contrato: e.modulos.contratos.origem_codigo ?? e.modulos.contratos.codigo, modulo: e.modulos.nome, etapa: e.nome, prazo: e.prazo,
        responsavel: e.atribuicoes[0]?.funcionarios.nome ?? e.responsavel_nome, concluidaEm: e.concluida_em, concluidaPor: e.concluida_por,
        oculta: Date.parse(e.concluida_em) < ocultarAntesDe.getTime(),
      }));
    },
    async excluirConcluida(etapaId) {
      // O filtro `concluida=eq.true` vai na própria exclusão: etapa aberta nunca é apagada, nem numa corrida com a conclusão.
      const r = await rest(`/etapas?id=eq.${q(etapaId)}&concluida=eq.true`, { method: "DELETE", headers: { Prefer: "return=representation" } });
      if (!r.ok) throw new Error(`Falha ao excluir a etapa (HTTP ${r.status}).`);
      if (((await r.json()) as unknown[]).length === 1) return "ok";
      return (await ler<unknown[]>(`/etapas?id=eq.${q(etapaId)}&select=id`)).length === 1 ? "nao_concluida" : "nao_encontrada";
    },
    async contratos() {
      const l = await ler<Array<{ id: string; codigo: string; titulo: string; empresas: { nome: string } }>>(
        `/contratos?ativo=eq.true&select=id,codigo,titulo,empresas!contratos_empresa_id_fkey(nome)&order=numero`,
      );
      return l.map((c): ContratoResumo => ({ id: c.id, codigo: c.codigo, titulo: c.titulo, empresa: c.empresas.nome }));
    },
  };
}
