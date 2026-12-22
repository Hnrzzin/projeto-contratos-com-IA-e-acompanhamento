import { diaDeNegocio } from "../data-negocio.js";
// Parte B: acompanhamento do contrato (delegação, tipos de etapa, repetição e avisos). Sem segredos.
export type TipoEtapa = "interna" | "externa";
export type Recorrencia = "nenhuma" | "mensal" | "semanal";

export interface EtapaNova {
  nome: string;
  tipo: TipoEtapa;
  prazo: string; // AAAA-MM-DD
  criterio?: string;
  /** Responsável informativo (só o nome, sem login), usado em contratos importados. */
  responsavelNome?: string;
  recorrencia?: Recorrencia;
  /** Para recorrentes: último prazo gerado (AAAA-MM-DD). */
  ate?: string;
  /** Contrato importado: etapa que já foi feita; entra concluída (pelo ADM) em vez de pendente. */
  concluida?: boolean;
}
export interface ModuloNovo { numero: number; nome: string; descricao: string; etapas: EtapaNova[] }

export interface LinhaEtapa {
  id: string;
  moduloNumero: number;
  moduloNome: string;
  nome: string;
  tipo: TipoEtapa;
  recorrencia: Recorrencia;
  serieId: string | null;
  prazo: string | null;
  concluida: boolean;
  /** `id` vazio = só o nome (sem cadastro de funcionário). */
  responsavel: { id: string; nome: string } | null;
  ultimaCobranca: string | null;
  concluidaEm?: string | null;
  concluidaPor?: "funcionario" | "adm" | null;
  emNomeDe?: string | null;
}
export interface EtapaAberta extends LinhaEtapa { contratoId?: string; contrato: string }

export type ResultadoConclusao = "ok" | "etapa_inexistente" | "ja_concluida";
/** Recusas de regra das funções do banco (migração 8). */
export const CODIGOS_ETAPA = ["etapa_inexistente", "contrato_inexistente", "arquivada", "concluida", "recorrente", "duplicada", "modulo_invalido", "funcionario_invalido", "sem_mudanca", "sem_assinaturas"] as const;
export type ResultadoEtapa = "ok" | (typeof CODIGOS_ETAPA)[number];
export interface Autor { id: string; nome: string }
/** Campo ausente = não mexer; `funcionarioId: null` = tirar o responsável. */
export interface EdicaoEtapa { nome?: string; prazo?: string; tipo?: TipoEtapa; funcionarioId?: string | null }
export interface EtapaPontualNova { nome: string; prazo: string; tipo: TipoEtapa; moduloId: string | null; funcionarioId: string | null }
export interface RegistroEtapa {
  historico: { quando: string; autor: string; acao: string; campo: string | null; anterior: string | null; novo: string | null; motivo: string | null }[];
  observacoes: { quando: string; autor: string; texto: string }[];
}

export type ResultadoEdicaoSerie = "ok" | "serie_inexistente" | "sem_abertas";
export interface AlteracaoSerie { nome?: string; tipo?: TipoEtapa; dia?: number }

export interface RepositorioAcomp {
  confirmacao(contratoId: string): Promise<string | null>;
  confirmarAssinaturas(contratoId: string, quando: Date): Promise<void>;
  temModulos(contratoId: string): Promise<boolean>;
  fimDaVigencia(contratoId: string): Promise<string | null>;
  definirFimDaVigencia(contratoId: string, data: string): Promise<void>;
  /** Contratos ativos com fim de vigência preenchido (aviso de fim de vigência). */
  vigencias(): Promise<ContratoVigencia[]>;
  criarEstrutura(contratoId: string, modulos: ModuloNovo[]): Promise<void>;
  listar(contratoId: string): Promise<LinhaEtapa[]>;
  funcionarios(): Promise<{ id: string; nome: string }[]>;
  /** Atribui a etapa (e toda a série, se for recorrente), com histórico. funcionarioId null remove a atribuição. */
  atribuir(etapaId: string, funcionarioId: string | null, autor: Autor): Promise<ResultadoEtapa>;
  criarEtapa(contratoId: string, etapa: EtapaPontualNova, motivo: string | null, autor: Autor): Promise<ResultadoEtapa>;
  editarEtapa(etapaId: string, alteracao: EdicaoEtapa, motivo: string | null, autor: Autor): Promise<ResultadoEtapa>;
  /** Arquiva (true) ou recupera (false); nunca apaga. */
  arquivarEtapa(etapaId: string, arquivar: boolean, motivo: string | null, autor: Autor): Promise<ResultadoEtapa>;
  /** Observação da gestora: só acrescenta. */
  observar(etapaId: string, texto: string, autor: Autor): Promise<ResultadoEtapa>;
  registro(etapaId: string): Promise<RegistroEtapa>;
  arquivadas(contratoId: string): Promise<LinhaEtapa[]>;
  modulos(contratoId: string): Promise<{ id: string; numero: number; nome: string }[]>;
  registrarCobranca(etapaId: string, quando: Date): Promise<boolean>;
  /** O ADM conclui a etapa em nome do responsável; registra quem concluiu, em nome de quem e quando. */
  concluirPeloAdm(etapaId: string, quando: Date, observacao?: { texto: string; autor: Autor }): Promise<ResultadoConclusao>;
  /** Cria uma série recorrente num contrato que já tem acompanhamento; devolve o id da série. */
  criarSerie(contratoId: string, etapa: EtapaNova, autor: Autor): Promise<string>;
  /** Altera as repetições ainda abertas da série (as concluídas ficam como estão). */
  editarSerie(serieId: string, alteracao: AlteracaoSerie, autor: Autor): Promise<ResultadoEdicaoSerie>;
  /** Remove as repetições abertas; as concluídas ficam (histórico). */
  removerSerie(serieId: string, autor: Autor): Promise<{ removidas: number; mantidas: number } | "serie_inexistente">;
  /** Etapas ainda abertas com prazo; de um funcionário, ou todas (ADM). */
  abertas(funcionarioId?: string): Promise<EtapaAberta[]>;
}

export interface DependenciasAcomp { repositorio: RepositorioAcomp; agora?: () => number }

export type TipoAviso = "atrasada" | "hoje" | "proxima";
export interface Aviso {
  etapaId: string;
  contrato: string;
  titulo: string; // "Entrega do Módulo 2 · Nota fiscal"
  tipo: TipoAviso;
  dias: number; // atraso (positivo) ou dias restantes
  prazo: string;
  etapaTipo: TipoEtapa;
  cobrar: boolean; // externa: lembrete de cobrança
  responsavel: string | null;
  ultimaCobranca: string | null;
  mensagem: string;
}

export const DIAS_ANTECEDENCIA = 3;
/** Melhoria 4 (decisão do usuário, 21/12/2026) e D-139: a atrasada fica no SINO até 3 dias depois do prazo; o "Hoje" do ADM lista todas (`todasAtrasadas`). */
export const DIAS_APOS_PRAZO = 3;
/** Melhoria 6 (escolha minha, a confirmar): o aviso de fim de vigência aparece 30 dias antes e fica até 3 dias depois do fim. */
export const DIAS_AVISO_VIGENCIA = 30;
export interface ContratoVigencia { contrato: string; titulo: string; empresa: string; fim: string }
export interface AvisoVigencia { contrato: string; titulo: string; fim: string; dias: number; mensagem: string }

export function calcularAvisosVigencia(contratos: ContratoVigencia[], agoraMs: number): AvisoVigencia[] {
  const hoje = Date.parse(diaDeNegocio(agoraMs));
  return contratos
    .filter((c) => !!c.fim) // sem data final não há aviso (D-142)
    .map((c) => ({ ...c, dias: Math.round((Date.parse(c.fim) - hoje) / 86_400_000) }))
    .filter((c) => c.dias <= DIAS_AVISO_VIGENCIA && c.dias >= -DIAS_APOS_PRAZO)
    .sort((a, b) => a.fim.localeCompare(b.fim))
    .map((c) => ({ ...c, quem: c.empresa === "Empresa a definir" ? `do contrato ${c.contrato}` : `com ${c.empresa}` }))
    .map((c) => ({
      contrato: c.contrato, titulo: c.titulo, fim: c.fim, dias: c.dias,
      mensagem: c.dias < 0 ? `A vigência ${c.quem} terminou há ${-c.dias} dia${c.dias === -1 ? "" : "s"}. Renove ou encerre o contrato.`
        : c.dias === 0 ? `A vigência ${c.quem} termina hoje.`
        : `A vigência ${c.quem} termina em ${c.dias} dia${c.dias === 1 ? "" : "s"}.`,
    }));
}
const DIA = 86_400_000;
const soData = diaDeNegocio;

/** Dias corridos (decisão do usuário). `prazo` e hoje em AAAA-MM-DD, sem hora, para não depender de fuso. */
export function calcularAvisos(abertas: EtapaAberta[], agoraMs: number, todasAtrasadas = false): Aviso[] {
  const hoje = Date.parse(soData(agoraMs));
  const lista: Aviso[] = [];
  for (const e of abertas) {
    if (e.concluida || !e.prazo) continue;
    const dias = Math.round((Date.parse(e.prazo) - hoje) / DIA);
    if (dias > DIAS_ANTECEDENCIA || (dias < -DIAS_APOS_PRAZO && !todasAtrasadas)) continue;
    const tipo: TipoAviso = dias < 0 ? "atrasada" : dias === 0 ? "hoje" : "proxima";
    const cobrar = e.tipo === "externa";
    const quem = e.responsavel?.nome ? ` (${e.responsavel.nome})` : "";
    const base =
      tipo === "atrasada"
        ? `${cobrar ? "Cobrar: " : ""}atrasada há ${-dias} dia${-dias === 1 ? "" : "s"}${quem}.`
        : tipo === "hoje"
          ? `${cobrar ? "Cobrar hoje: " : ""}vence hoje${quem}.`
          : dias === 1
            ? `${cobrar ? "Cobrar amanhã: " : ""}vence amanhã${quem}.`
            : `${cobrar ? "Cobrar: " : ""}faltam ${dias} dias${quem}.`;
    // Etapa externa: diz há quanto tempo foi a última cobrança, para a administradora saber se é hora de cobrar de novo.
    let situacaoCobranca = "";
    if (cobrar) {
      if (!e.ultimaCobranca) situacaoCobranca = " Ainda não cobrada.";
      else {
        const d = Math.max(0, Math.round((hoje - Date.parse(soData(Date.parse(e.ultimaCobranca)))) / DIA));
        situacaoCobranca = d === 0 ? " Cobrada hoje." : ` Última cobrança há ${d} dia${d === 1 ? "" : "s"}.`;
      }
    }
    const mensagem = base + situacaoCobranca;
    lista.push({
      etapaId: e.id, contrato: e.contrato, titulo: `${e.moduloNome} · ${e.nome}`, tipo, dias: tipo === "atrasada" ? -dias : dias,
      prazo: e.prazo, etapaTipo: e.tipo, cobrar, responsavel: e.responsavel?.nome ?? null, ultimaCobranca: e.ultimaCobranca, mensagem,
    });
  }
  const ordem = { atrasada: 0, hoje: 1, proxima: 2 } as const;
  return lista.sort((a, b) => ordem[a.tipo] - ordem[b.tipo] || a.prazo.localeCompare(b.prazo));
}

/** D-114 (decisão do usuário, 21/12/2026): a repetição de uma recorrente aparece nas listas 3 dias antes do prazo, a mesma janela dos
 *  avisos (D-77, `DIAS_ANTECEDENCIA`), então a cadência de avisos não muda. A vencida e a concluída seguem visíveis; etapa pontual idem.
 *  Só esconde a exibição: nada é apagado nem recriado. */
export function repeticaoJaAparece(e: { recorrencia: Recorrencia; concluida: boolean; prazo: string | null }, agoraMs: number): boolean {
  if (e.recorrencia === "nenhuma" || e.concluida || !e.prazo) return true;
  return Math.round((Date.parse(e.prazo) - Date.parse(soData(agoraMs))) / DIA) <= DIAS_ANTECEDENCIA;
}
