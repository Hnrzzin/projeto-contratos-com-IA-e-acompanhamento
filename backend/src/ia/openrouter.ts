// Adaptador do OpenRouter (API compatível com OpenAI) sobre `fetch`, sem pacote novo. A chave vem só do ambiente do processo e nunca
// é registrada. Conteúdo de contrato, corpo de erro e chave NÃO vão para logs: só um evento de uso por tentativa
// (função, modelo, tempo, tokens, ok). Uma tentativa por modelo, em ordem; sem laço de repetição. Resultado sempre passa pelo validador.
import { FERRAMENTA, SISTEMA, montarTexto } from "./anthropic.js";
import { ErroIA, type EntradaExtracao, type EventoUso, type ProvedorIA } from "./tipos-ia.js";
import { validarDados } from "./validar.js";
import type { DadosContrato } from "../pdf/modelo-contrato.js";

/** IDs conferidos na lista pública do OpenRouter em 17/12/2026. ERNIE-5.5-Flash-Preview existe, mas NÃO é gratuito (sem variante ":free"), por isso fica de fora do padrão. */
export const MODELOS_OPENROUTER_PADRAO = ["nvidia/nemotron-3-ultra-550b-a55b:free", "nvidia/nemotron-3.5-super-vl:free"] as const;

export interface ConfigOpenRouter {
  chave: string;
  /** Ordem de preferência; se um falhar, esgotar o limite ou não existir, tenta o próximo. */
  modelos: string[];
  url?: string;
  timeoutMs?: number;
  /** Pedidos por dia (UTC) enviados ao OpenRouter; cada tentativa conta. Padrão 50 (limite gratuito). */
  limiteDiario?: number;
  agora?: () => number;
  registrar?: (e: EventoUso) => void;
}

type Corpo = {
  choices?: { message?: { content?: unknown; tool_calls?: { function?: { arguments?: unknown } }[] } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: unknown;
};

/** Extrai o objeto JSON de um texto (aceita cerca de código ```json e texto em volta). */
export function jsonDoTexto(t: string): unknown {
  const limpo = t.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(limpo);
  } catch {
    const a = limpo.indexOf("{");
    const b = limpo.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(limpo.slice(a, b + 1));
    throw new ErroIA("Resposta da IA sem o formato esperado.");
  }
}

function extrair(j: Corpo | null): unknown {
  const m = j?.choices?.[0]?.message;
  const args = m?.tool_calls?.[0]?.function?.arguments;
  if (typeof args === "string") return jsonDoTexto(args);
  if (args && typeof args === "object") return args;
  if (typeof m?.content === "string" && m.content.trim()) return jsonDoTexto(m.content);
  throw new ErroIA("Resposta da IA sem o formato esperado.");
}

export function criarProvedorOpenRouter(cfg: ConfigOpenRouter, f: typeof fetch = fetch): ProvedorIA {
  const agora = cfg.agora ?? Date.now;
  const limite = cfg.limiteDiario ?? 50;
  let dia = "";
  let usados = 0;
  const contar = (): boolean => {
    const hoje = new Date(agora()).toISOString().slice(0, 10);
    if (hoje !== dia) { dia = hoje; usados = 0; }
    if (usados >= limite) return false;
    usados += 1;
    return true;
  };

  return {
    nome: "openrouter",
    async extrairDados(e: EntradaExtracao): Promise<DadosContrato> {
      const docs = e.documentos ?? [];
      const conteudo: unknown[] = docs.map((d, i) => ({ type: "file", file: { filename: `documento-${i + 1}.pdf`, file_data: `data:application/pdf;base64,${d.pdfBase64}` } }));
      conteudo.push({ type: "text", text: montarTexto(e) });
      let limiteEsgotado = false;
      let outras = 0; // falhas que não são de limite
      for (const modelo of cfg.modelos) {
        if (!contar()) { limiteEsgotado = true; break; }
        const t0 = Date.now();
        const evento = (ok: boolean, uso: Partial<EventoUso> = {}) =>
          cfg.registrar?.({ funcao: "extrair_dados", provedor: "openrouter", modelo, ms: Date.now() - t0, ok, ...uso });
        let r: Response;
        try {
          r = await f(cfg.url ?? "https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: { Authorization: `Bearer ${cfg.chave}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: modelo,
              max_tokens: 8000,
              temperature: 0,
              messages: [{ role: "system", content: SISTEMA }, { role: "user", content: conteudo }],
              tools: [{ type: "function", function: { name: FERRAMENTA.name, description: FERRAMENTA.description, parameters: FERRAMENTA.input_schema } }],
              tool_choice: { type: "function", function: { name: FERRAMENTA.name } },
              // PDF: leitura de texto gratuita do OpenRouter (sem OCR pago), para não gerar custo sem aprovação.
              ...(docs.length > 0 ? { plugins: [{ id: "file-parser", pdf: { engine: "pdf-text" } }] } : {}),
            }),
            signal: AbortSignal.timeout(cfg.timeoutMs ?? 90_000),
          });
        } catch {
          evento(false);
          outras += 1;
          continue; // timeout/rede: próximo modelo
        }
        if (r.status === 401 || r.status === 402 || r.status === 403) {
          evento(false);
          throw new ErroIA("A IA recusou o acesso (chave inválida ou sem saldo)."); // não adianta tentar outro modelo
        }
        if (r.status === 429) { limiteEsgotado = true; evento(false); continue; }
        if (!r.ok) { evento(false); outras += 1; continue; } // 404 (modelo inexistente), 400, 5xx: próximo modelo; corpo nunca é lido nem repassado
        const j = (await r.json().catch(() => null)) as Corpo | null;
        const uso = { tokensEntrada: j?.usage?.prompt_tokens, tokensSaida: j?.usage?.completion_tokens };
        if (j?.error) {
          // OpenRouter às vezes responde 200 com erro do provedor no corpo.
          const cod = (j.error as { code?: unknown }).code;
          if (cod === 429) limiteEsgotado = true;
          else outras += 1;
          evento(false, uso);
          continue;
        }
        try {
          const dados = validarDados(extrair(j));
          evento(true, uso);
          return dados;
        } catch {
          outras += 1;
          evento(false, uso); // JSON inválido ou fora do formato: próximo modelo
        }
      }
      if (limiteEsgotado && outras === 0) throw new ErroIA("Limite diário da IA gratuita esgotado.", true);
      throw new ErroIA("A IA não conseguiu responder agora.");
    },
  };
}
