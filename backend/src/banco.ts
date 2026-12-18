import type { Contrato, Mensagem } from "./tipos.js";

/** Interface de acesso aos dados. Trocar para o Supabase depois muda só a implementação desta interface. */
export interface BancoContratos {
  criarContrato(dados: Omit<Contrato, "codigo" | "criadoEm" | "atualizadoEm">): Promise<Contrato>;
  listarContratos(): Promise<Contrato[]>;
  buscarContrato(codigo: string): Promise<Contrato | undefined>;
  adicionarMensagens(codigo: string, mensagens: Mensagem[]): Promise<Contrato>;
  avancarEtapa(codigo: string): Promise<Contrato>;
  avancarSituacao(codigo: string): Promise<Contrato>;
  aprovarClausula(codigo: string, numero: string): Promise<Contrato>;
  rejeitarClausula(codigo: string, numero: string, motivo?: string): Promise<Contrato>;
  arquivar(codigo: string): Promise<Contrato>;
  /** As duas assinaturas foram confirmadas pelo ADM: o contrato passa a "Assinada" (repetir não muda nada). */
  registrarAssinaturas(codigo: string): Promise<Contrato>;
  alterarClausula(codigo: string, numero: string, texto: string): Promise<Contrato>;
  /** Reescreve o texto de cláusula Pendente na etapa Contexto e minuta (uso da IA na conversa). */
  reescreverRascunho(codigo: string, numero: string, texto: string): Promise<Contrato>;
}
