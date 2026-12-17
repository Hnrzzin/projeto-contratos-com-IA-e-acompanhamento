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
export interface EtapaAberta extends LinhaEtapa { contrato: string }

export type ResultadoConclusao = "ok" | "etapa_inexistente" | "ja_concluida";
export type ResultadoAtribuir = "ok" | "etapa_inexistente" | "funcionario_invalido";

export type ResultadoEdicaoSerie = "ok" | "serie_inexistente" | "sem_abertas";
export interface AlteracaoSerie { nome?: string; tipo?: TipoEtapa; dia?: number }

export interface RepositorioAcomp {
  confirmacao(contratoId: string): Promise<string | null>;
  confirmarAssinaturas(contratoId: string, quando: Date): Promise<void>;
  temModulos(contratoId: string): Promise<boolean>;
  criarEstrutura(contratoId: string, modulos: ModuloNovo[]): Promise<void>;
  listar(contratoId: string): Promise<LinhaEtapa[]>;
  funcionarios(): Promise<{ id: string; nome: string }[]>;
  /** Atribui a etapa (e toda a série, se for recorrente). funcionarioId null remove a atribuição. */
  atribuir(etapaId: string, funcionarioId: string | null): Promise<ResultadoAtribuir>;
  registrarCobranca(etapaId: string, quando: Date): Promise<boolean>;
  /** O ADM conclui a etapa em nome do responsável; registra quem concluiu, em nome de quem e quando. */
  concluirPeloAdm(etapaId: string, quando: Date): Promise<ResultadoConclusao>;
  /** Cria uma série recorrente num contrato que já tem acompanhamento; devolve o id da série. */
  criarSerie(contratoId: string, etapa: EtapaNova): Promise<string>;
  /** Altera as repetições ainda abertas da série (as concluídas ficam como estão). */
  editarSerie(serieId: string, alteracao: AlteracaoSerie): Promise<ResultadoEdicaoSerie>;
  /** Remove as repetições abertas; as concluídas ficam (histórico). */
  removerSerie(serieId: string): Promise<{ removidas: number; mantidas: number } | "serie_inexistente">;
  /** Etapas ainda abertas com prazo; de um funcionário, ou todas (ADM). */
  abertas(funcionarioId?: string): Promise<EtapaAberta[]>;
}

export interface DependenciasAcomp { repositorio: RepositorioAcomp; agora?: () => number }

export type TipoAviso = "atrasada" | "hoje" | "proxima";
export interface Aviso {
  etapaId: string;
  contrato: string;
  titulo: string; // "Módulo 2 · Nota fiscal"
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
const DIA = 86_400_000;
const soData = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Dias corridos (decisão do usuário). `prazo` e hoje em AAAA-MM-DD, sem hora, para não depender de fuso. */
export function calcularAvisos(abertas: EtapaAberta[], agoraMs: number): Aviso[] {
  const hoje = Date.parse(soData(agoraMs));
  const lista: Aviso[] = [];
  for (const e of abertas) {
    if (e.concluida || !e.prazo) continue;
    const dias = Math.round((Date.parse(e.prazo) - hoje) / DIA);
    if (dias > DIAS_ANTECEDENCIA) continue;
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
      etapaId: e.id, contrato: e.contrato, titulo: `Módulo ${e.moduloNumero} · ${e.nome}`, tipo, dias: tipo === "atrasada" ? -dias : dias,
      prazo: e.prazo, etapaTipo: e.tipo, cobrar, responsavel: e.responsavel?.nome ?? null, ultimaCobranca: e.ultimaCobranca, mensagem,
    });
  }
  const ordem = { atrasada: 0, hoje: 1, proxima: 2 } as const;
  return lista.sort((a, b) => ordem[a.tipo] - ordem[b.tipo] || a.prazo.localeCompare(b.prazo));
}
