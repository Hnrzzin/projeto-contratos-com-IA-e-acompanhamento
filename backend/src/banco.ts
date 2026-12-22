import type { Contrato, Mensagem } from "./tipos.js";

/** Interface de acesso aos dados. Trocar para o Supabase depois muda só a implementação desta interface. */
export interface EventoContrato { quando: string; autor: string; acao: string; detalhe?: string }

export interface AnexoGuardado { arquivo: string; texto: string }

export interface BancoContratos {
  /** Trilha da elaboração: só inclusão. Falha aqui nunca desfaz a ação já feita (a rota registra no log). */
  registrarEvento(codigo: string, autor: string, acao: string, detalhe?: string): Promise<void>;
  listarEventos(codigo: string): Promise<EventoContrato[]>;
  criarContrato(dados: Omit<Contrato, "codigo" | "criadoEm" | "atualizadoEm">): Promise<Contrato>;
  /** Não traz importações que não terminaram. */
  listarContratos(): Promise<Contrato[]>;
  /** Contrato não arquivado criado por este mesmo pedido de importação. */
  buscarImportacao(chave: string): Promise<Contrato | undefined>;
  /** `concluida`: passa a aparecer. `desistida`: continua oculto e o pedido pode criar outro. */
  encerrarImportacao(codigo: string, resultado: "concluida" | "desistida"): Promise<void>;
  buscarContrato(codigo: string): Promise<Contrato | undefined>;
  adicionarMensagens(codigo: string, mensagens: Mensagem[]): Promise<Contrato>;
  /** Texto de anexo que o usuário confirmou enviar à IA (mesmo nome de arquivo substitui). Nunca faz parte do contrato devolvido à tela. */
  guardarAnexo(codigo: string, arquivo: string, texto: string): Promise<void>;
  lerAnexos(codigo: string): Promise<AnexoGuardado[]>;
  avancarEtapa(codigo: string): Promise<Contrato>;
  avancarSituacao(codigo: string): Promise<Contrato>;
  aprovarClausula(codigo: string, numero: string): Promise<Contrato>;
  rejeitarClausula(codigo: string, numero: string, motivo?: string): Promise<Contrato>;
  arquivar(codigo: string): Promise<Contrato>;
  /** As duas assinaturas foram confirmadas pelo ADM: o contrato passa a "Assinada" (repetir não muda nada). */
  registrarAssinaturas(codigo: string): Promise<Contrato>;
  /** Fim informado ao montar o acompanhamento (AAAA-MM-DD): é o que a lista e o detalhe mostram. */
  registrarFimDaVigencia(codigo: string, data: string): Promise<Contrato>;
  alterarClausula(codigo: string, numero: string, texto: string): Promise<Contrato>;
  /** Reescreve o texto de cláusula Pendente na etapa Contexto e minuta (uso da IA na conversa). */
  reescreverRascunho(codigo: string, numero: string, texto: string): Promise<Contrato>;
}
