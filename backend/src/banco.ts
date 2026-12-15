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
}
