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
}

export interface ContratoResumo {
  id: string;
  codigo: string;
  titulo: string;
  empresa: string;
}

export type ResultadoConclusao = "ok" | "nao_encontrada" | "ja_concluida";

export interface RepositorioGestao {
  /** Só as etapas atribuídas a este funcionário. */
  etapasDoFuncionario(funcionarioId: string): Promise<EtapaDoFuncionario[]>;
  /** Conclui só se a etapa estiver atribuída ao funcionário. A atualização usa a sessão do próprio funcionário:
   *  RLS e gatilho do banco (D-58) é que decidem, e `concluida_em` é gravado pelo banco. */
  concluirEtapa(funcionarioId: string, etapaId: string, tokenDoFuncionario: string): Promise<ResultadoConclusao>;
  acompanhamento(): Promise<LinhaAcompanhamento[]>;
  modulos(): Promise<ModuloAceite[]>;
  /** D-72: aceite manual pelo ADM. false se o módulo não existe. */
  registrarAceite(moduloId: string, quando: Date): Promise<boolean>;
  contratos(): Promise<ContratoResumo[]>;
}

export interface DependenciasGestao {
  repositorio: RepositorioGestao;
  agora?: () => number;
}
