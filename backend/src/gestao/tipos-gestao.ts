// T-031: contratos das rotas de gestão (funcionário e ADM). Sem segredos.
// O funcionário nunca recebe valores nem etapas de colegas (D-58/D-65/D-67): o repositório só devolve estes campos.

export interface EtapaDoFuncionario {
  id: string;
  contrato: string; // CTR-NNN
  modulo: string;
  etapa: string;
  criterio: string | null;
  prazo: string | null; // AAAA-MM-DD
  concluida: boolean;
}

export interface LinhaAcompanhamento extends EtapaDoFuncionario {
  funcionario: string;
}

export interface ModuloAceite {
  id: string;
  contrato: string;
  modulo: string;
  aceito: boolean;
  /** Observação opcional que o ADM escreveu ao registrar o aceite. */
  observacao?: string | null;
}

export interface ContratoResumo {
  id: string;
  codigo: string;
  titulo: string;
  empresa: string;
}

export type ResultadoConclusao = "ok" | "nao_encontrada" | "ja_concluida";
/** D-113: tamanho máximo da observação do funcionário (igual ao check do banco). */
export const MAX_OBSERVACAO = 1000;
export type ResultadoExclusao = "ok" | "nao_encontrada" | "nao_concluida";

/** D-112 (provisório, S-03): a concluída some da tela do funcionário depois de 3 dias, contados de `concluida_em`. */
export const DIAS_CONCLUIDA_VISIVEL = 3;

/** Linha do painel do ADM: todas as concluídas, inclusive as já ocultadas do funcionário. */
export interface EtapaConcluidaAdm {
  id: string;
  contrato: string;
  modulo: string;
  etapa: string;
  prazo: string | null;
  responsavel: string | null;
  concluidaEm: string; // ISO
  concluidaPor: "funcionario" | "adm" | null;
  oculta: boolean; // já não aparece para o funcionário
}

export interface RepositorioGestao {
  /** Só as etapas atribuídas a este funcionário. Concluída antes de `ocultarConcluidasAntesDe` não é devolvida (continua no banco); com `agoraMs`, a repetição de recorrente que ainda não chegou (D-114) também não. */
  etapasDoFuncionario(funcionarioId: string, ocultarConcluidasAntesDe?: Date, agoraMs?: number): Promise<EtapaDoFuncionario[]>;
  /** Conclui só se a etapa estiver atribuída ao funcionário. A atualização usa a sessão do próprio funcionário:
   *  RLS e gatilho do banco (D-58) é que decidem, e `concluida_em` é gravado pelo banco.
   *  `observacao` (D-113, opcional) só é gravada se esta chamada concluiu a etapa; não há outra forma de gravar ou alterar. */
  concluirEtapa(funcionarioId: string, etapaId: string, tokenDoFuncionario: string, observacao?: string): Promise<ResultadoConclusao>;
  /** `agoraMs` (D-114): repetição de recorrente só entra 3 dias antes do prazo. */
  acompanhamento(agoraMs?: number): Promise<LinhaAcompanhamento[]>;
  modulos(): Promise<ModuloAceite[]>;
  /** D-72: aceite manual pelo ADM. false se o módulo não existe. */
  registrarAceite(moduloId: string, quando: Date, observacao?: string): Promise<boolean>;
  contratos(): Promise<ContratoResumo[]>;
  /** D-112: todas as concluídas (ADM). `oculta` = concluída antes de `ocultarAntesDe`. */
  concluidas(ocultarAntesDe: Date): Promise<EtapaConcluidaAdm[]>;
  /** D-112: exclusão definitiva, só de etapa concluída. A regra é do repositório (filtro `concluida=true` na própria exclusão). */
  excluirConcluida(etapaId: string): Promise<ResultadoExclusao>;
}

export interface DependenciasGestao {
  repositorio: RepositorioGestao;
  agora?: () => number;
}
