// Tipos do domínio. Vocabulário de estados da C-01 (sem "Finalizado").
export type Etapa = "contexto" | "revisao" | "formalizacao" | "gestao";

export const ETAPAS: Etapa[] = ["contexto", "revisao", "formalizacao", "gestao"];

export type EstadoElaboracao = "Em andamento" | "Aguardando informações" | "Em revisão" | "Aprovada internamente" | "Arquivada";
export type EstadoAssinatura = "Aguardando envio" | "Enviada" | "Parcialmente assinada" | "Assinada" | "Formalizada";
export type EstadoVigencia = "Vigente internamente" | "Substituída";
export type EstadoOperacao = "Pendente" | "Em andamento" | "Concluída" | "Atrasada" | "Reaberta";
export type EstadoClausula = "Pendente" | "Aprovada" | "Rejeitada" | "Alterada";

/** `motivo`: motivo da rejeição (opcional). `textoOriginal`: texto antes da primeira alteração. */
export type Clausula = { numero: string; titulo: string; texto: string; estado: EstadoClausula; motivo?: string; textoOriginal?: string };

export type Mensagem = { papel: "usuario" | "assistente"; autor: string; hora: string; texto: string; anexo?: { arquivo: string; tamanho: string } };

export type Contrato = {
  codigo: string;
  titulo: string;
  empresa: string;
  responsavel: string;
  etapa: Etapa;
  elaboracao: EstadoElaboracao;
  assinatura?: EstadoAssinatura;
  vigencia?: EstadoVigencia;
  operacao?: EstadoOperacao;
  vigenciaAte?: string;
  /** Contrato já assinado, cadastrado pelo ADM (não montado na plataforma). */
  origem?: "importado";
  codigoReferencia?: string;
  assinadoEm?: string;
  vigenciaInicio?: string;
  proximoMarco?: { titulo: string; detalhe: string };
  /** Id do contrato correspondente no Supabase. Ausente nos contratos antigos. */
  espelhoId?: string;
  /** A minuta veio do modelo simulado: os documentos gerados saem marcados. */
  minutaSimulada?: boolean;
  /** Importação: identifica o pedido, para repetir sem duplicar. */
  importacaoChave?: string;
  /** Importação que não terminou: fora das listas até ser retomada. */
  importacaoPendente?: boolean;
  criadoEm: string;
  atualizadoEm: string;
  clausulas: Clausula[];
  mensagens: Mensagem[];
};

export class ErroDominio extends Error {
  constructor(
    mensagem: string,
    public status: 401 | 403 | 404 | 409 | 410 | 415 | 422 | 429 | 502,
  ) {
    super(mensagem);
  }
}
