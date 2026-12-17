// Serviço de dados do contrato para PDF, resumo e acompanhamento: usa o provedor escolhido pelo ambiente e guarda o resultado
// em memória (mesmo pedido e mesmas cláusulas = mesma resposta, sem nova chamada paga). Padrão: IA simulada.
import { createHash } from "node:crypto";
import { simularIA, textoDoContrato } from "../pdf/ia-simulada.js";
import { dadosComClausulasDoContrato, type DadosContrato } from "../pdf/modelo-contrato.js";
import { ErroDominio, type Contrato } from "../tipos.js";
import { criarProvedorAnthropic } from "./anthropic.js";
import { criarProvedorOpenRouter, MODELOS_OPENROUTER_PADRAO } from "./openrouter.js";
import { ErroIA, type EventoUso, type ProvedorIA } from "./tipos-ia.js";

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
}

export function criarServicoDados(provedor: ProvedorIA): ServicoDados {
  const cache = new Map<string, Promise<DadosContrato>>();
  return {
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
