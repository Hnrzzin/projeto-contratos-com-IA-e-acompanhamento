// Serviço de dados do contrato para PDF, resumo e acompanhamento: usa o provedor escolhido pelo ambiente e guarda o resultado
// em memória (mesmo pedido e mesmas cláusulas = mesma resposta, sem nova chamada paga). Padrão: IA simulada.
import { createHash } from "node:crypto";
import { simularIA, textoDoContrato } from "../pdf/ia-simulada.js";
import { dadosComClausulasDoContrato, type DadosContrato } from "../pdf/modelo-contrato.js";
import { ErroDominio, type Contrato } from "../tipos.js";
import { criarProvedorAnthropic } from "./anthropic.js";
import { extrairTexto } from "../documentos/extrair-texto.js";
import { criarProvedorOpenRouter, MODELOS_OPENROUTER_PADRAO } from "./openrouter.js";
import { ErroIA, type EntradaConversa, type MinutaIA, type RespostaConversa, type DadosImportacao, type EventoUso, type ProvedorIA } from "./tipos-ia.js";

export function criarProvedorSimulado(): ProvedorIA {
  return {
    nome: "simulada",
    async extrairDados(e) {
      return simularIA(textoDoContrato({ titulo: e.titulo, empresa: e.empresa, mensagens: [{ papel: "usuario", texto: e.pedido }] }));
    },
  };
}

/**
 * Escolha do provedor pelo ambiente (nomes das variáveis; valores nunca em arquivo). Padrão: simulada.
 *  - IA_PROVEDOR = simulada | anthropic | openrouter (tem prioridade quando definida);
 *  - sem IA_PROVEDOR, vale o jeito antigo: IA_ANTHROPIC=1 + CHAVE_ANTHROPIC (+ MODELO_ANTHROPIC);
 *  - openrouter: CHAVE_OPENROUTER, MODELOS_OPENROUTER (lista separada por vírgula, em ordem) e LIMITE_DIARIO_OPENROUTER (padrão 50).
 * Escolhido um provedor real sem a chave, volta para a simulada.
 */
export function provedorDoAmbiente(env: NodeJS.ProcessEnv, registrar?: (e: EventoUso) => void): ProvedorIA {
  const escolhido = env.IA_PROVEDOR?.trim().toLowerCase() || (env.IA_ANTHROPIC === "1" ? "anthropic" : "simulada");
  if (escolhido === "openrouter" && env.CHAVE_OPENROUTER) {
    const lista = (env.MODELOS_OPENROUTER ?? "").split(",").map((m) => m.trim()).filter(Boolean);
    const limite = Number(env.LIMITE_DIARIO_OPENROUTER);
    return criarProvedorOpenRouter({
      chave: env.CHAVE_OPENROUTER,
      modelos: lista.length > 0 ? lista : [...MODELOS_OPENROUTER_PADRAO],
      limiteDiario: Number.isInteger(limite) && limite > 0 ? limite : 50,
      registrar,
    });
  }
  if (escolhido === "anthropic" && env.CHAVE_ANTHROPIC) {
    return criarProvedorAnthropic({ chave: env.CHAVE_ANTHROPIC, modelo: env.MODELO_ANTHROPIC || "claude-sonnet-5-5", registrar });
  }
  return criarProvedorSimulado();
}

export interface DadosDoContrato {
  dados: DadosContrato;
  fonte: "simulada" | "anthropic" | "openrouter";
}

export interface ServicoDados {
  dadosDoContrato(c: Contrato): Promise<DadosDoContrato>;
  /** Sugere os dados básicos de um contrato assinado a partir do PDF; guarda por hash (o mesmo PDF não gasta outro pedido). */
  sugerirImportacao?(pdf: Buffer): Promise<DadosImportacao>;
  /** Primeira minuta pela IA real; ausente com a IA simulada. Falha vira ErroDominio (a rota cai na minuta simulada). Cada chamada gasta pedidos. */
  elaborarMinuta?(entrada: { mensagem: string; anexo?: string }): Promise<MinutaIA>;
  /** Mensagens seguintes da conversa pela IA real; ausente com a IA simulada. Cada chamada gasta pedidos. */
  conversar?(entrada: EntradaConversa): Promise<RespostaConversa>;
}

export function criarServicoDados(provedor: ProvedorIA): ServicoDados {
  const cache = new Map<string, Promise<DadosContrato>>();
  const cacheImportacao = new Map<string, Promise<DadosImportacao>>();
  return {
    ...(provedor.conversar
      ? {
          async conversar(entrada: EntradaConversa) {
            try {
              return await provedor.conversar!(entrada);
            } catch (e) {
              if (e instanceof ErroIA && e.limite) throw new ErroDominio("O limite diário gratuito da IA acabou.", 429);
              if (e instanceof ErroIA) throw new ErroDominio("A IA não conseguiu responder agora.", 502);
              throw e;
            }
          },
        }
      : {}),
    ...(provedor.elaborarMinuta
      ? {
          async elaborarMinuta(entrada: { mensagem: string; anexo?: string }) {
            try {
              return await provedor.elaborarMinuta!(entrada);
            } catch (e) {
              if (e instanceof ErroIA && e.limite) throw new ErroDominio("O limite diário gratuito da IA acabou.", 429);
              if (e instanceof ErroIA) throw new ErroDominio("A IA não conseguiu montar a minuta agora.", 502);
              throw e;
            }
          },
        }
      : {}),
    async sugerirImportacao(pdf) {
      if (!provedor.extrairImportacao) throw new ErroDominio("A leitura do PDF por IA não está ligada neste ambiente. Preencha os dados à mão.", 409);
      const chave = createHash("sha256").update(pdf).digest("hex");
      let p = cacheImportacao.get(chave);
      if (!p) {
        // Lê o texto no computador e manda só o texto (até 60 mil caracteres) à IA.
        const ler = provedor.extrairImportacao.bind(provedor);
        p = extrairTexto(pdf, "contrato.pdf").then((t) => ler(t.texto.slice(0, 60_000)));
        cacheImportacao.set(chave, p);
        p.catch(() => cacheImportacao.delete(chave));
      }
      try {
        return await p;
      } catch (e) {
        if (e instanceof ErroIA && e.limite) throw new ErroDominio("O limite diário gratuito da IA acabou. Tente de novo amanhã ou preencha à mão.", 429);
        if (e instanceof ErroIA) throw new ErroDominio("A IA não conseguiu ler o PDF agora. Preencha à mão ou tente de novo em instantes.", 502);
        throw e;
      }
    },
    async dadosDoContrato(c) {
      const pedido = c.mensagens.filter((m) => m.papel === "usuario").map((m) => m.texto).join("\n");
      const chave = createHash("sha256").update(JSON.stringify([c.codigo, c.titulo, c.empresa, pedido, c.clausulas.map((x) => [x.titulo, x.texto, x.estado])])).digest("hex");
      let p = cache.get(chave);
      if (!p) {
        p = provedor.extrairDados({ pedido, titulo: c.titulo, empresa: c.empresa, clausulas: c.clausulas.filter((x) => x.estado !== "Rejeitada").map((x) => ({ titulo: x.titulo, texto: x.texto })) });
        cache.set(chave, p);
        p.catch(() => cache.delete(chave)); // falha não fica guardada: a próxima tentativa chama de novo
      }
      try {
        return { dados: dadosComClausulasDoContrato(await p, c), fonte: provedor.nome };
      } catch (e) {
        if (e instanceof ErroIA && e.limite) throw new ErroDominio("O limite diário gratuito da IA acabou. Tente de novo amanhã ou siga sem a IA.", 429);
        if (e instanceof ErroIA) throw new ErroDominio("A IA não conseguiu preparar os dados do contrato. Tente novamente em instantes.", 502);
        throw e;
      }
    },
  };
}
