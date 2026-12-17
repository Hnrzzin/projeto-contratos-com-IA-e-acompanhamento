// IA do sistema (plano aprovado em 16/12/2026): um adaptador por provedor, o mesmo formato de saída para todos.
// A IA só PROPÕE dados; o backend valida o formato e o ADM revisa (prévia e resumo). Sem segredos neste arquivo.
import type { DadosContrato } from "../pdf/modelo-contrato.js";

export interface EntradaExtracao {
  /** Pedido do ADM na conversa (texto). */
  pedido: string;
  titulo: string;
  empresa: string;
  /** Cláusulas do contrato no sistema (título e texto); o PDF usa as do sistema, a IA só as lê como contexto. */
  clausulas: { titulo: string; texto: string }[];
  /** Documentos de apoio (PDF em base64), quando houver. */
  documentos?: { nome: string; pdfBase64: string }[];
}

export interface ResultadoIA<T> {
  dados: T;
  fonte: "simulada" | "anthropic" | "openrouter";
}

export interface ProvedorIA {
  readonly nome: "simulada" | "anthropic" | "openrouter";
  extrairDados(e: EntradaExtracao): Promise<DadosContrato>;
}

/** `limite`: o limite diário gratuito acabou (todos os modelos recusaram por limite ou o contador local chegou ao teto). */
export class ErroIA extends Error {
  constructor(mensagem: string, public limite = false) {
    super(mensagem);
  }
}

export interface EventoUso {
  funcao: string;
  provedor: string;
  modelo?: string;
  ms: number;
  tokensEntrada?: number;
  tokensSaida?: number;
  ok: boolean;
}
