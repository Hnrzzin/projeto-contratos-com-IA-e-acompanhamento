import type { Clausula } from "./tipos.js";

// Respostas prontas (mocks). Por padrão não há chamada a nenhum modelo.
// Modo real (desligado por padrão): IA_REAL=1 + CHAVE_OPENROUTER + MODELO_OPENROUTER. Só com dados fictícios (D-30).

export type Minuta = { titulo: string; empresa: string; clausulas: Clausula[] };

const MODELOS: { palavras: string[]; titulo: string; clausulas: [string, string][] }[] = [
  {
    palavras: ["fornecimento", "fornecer", "entrega"],
    titulo: "Contrato de fornecimento",
    clausulas: [
      ["Objeto do contrato", "Fornecimento dos bens descritos no pedido, conforme as especificações acordadas entre as partes."],
      ["Prazo de entrega", "A entrega será feita em até 15 dias corridos após a confirmação do pedido."],
      ["Preço e pagamento", "O pagamento será feito em até 30 dias após o recebimento dos bens."],
    ],
  },
  {
    palavras: ["confidencial", "sigilo", "nda"],
    titulo: "Acordo de confidencialidade",
    clausulas: [
      ["Informações confidenciais", "São confidenciais as informações trocadas entre as partes para a finalidade do acordo."],
      ["Dever de sigilo", "Cada parte manterá sigilo e não divulgará a informação a terceiros sem autorização por escrito."],
      ["Prazo de vigência", "O dever de sigilo vale por 24 meses a partir da assinatura."],
    ],
  },
  {
    palavras: ["manuten"],
    titulo: "Contrato de manutenção",
    clausulas: [
      ["Objeto do contrato", "Manutenção preventiva e corretiva dos equipamentos listados no anexo."],
      ["Prazo de atendimento", "Os chamados serão atendidos em até 24 horas úteis."],
      ["Remuneração e pagamento", "A contratante pagará o valor mensal acordado pela manutenção."],
    ],
  },
];

const PADRAO = {
  titulo: "Contrato de prestação de serviços",
  clausulas: [
    ["Objeto do contrato", "Prestação de serviços conforme o escopo acordado entre as partes."],
    ["Prazo de vigência", "O contrato terá vigência de 12 meses, contados a partir da assinatura pelas partes."],
    ["Remuneração e pagamento", "A contratante pagará o valor acordado pela prestação dos serviços."],
  ] as [string, string][],
};

const EMPRESAS = ["Empresa Exemplo Ltda.", "Horizonte Operações Ltda.", "Vértice Soluções S.A."];

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function montarMinuta(mensagem: string): Minuta {
  const t = semAcento(mensagem);
  const modelo = MODELOS.find((m) => m.palavras.some((p) => t.includes(p))) ?? PADRAO;
  const empresa = EMPRESAS.find((e) => t.includes(semAcento(e.split(" ")[0]))) ?? EMPRESAS[0];
  return {
    titulo: modelo.titulo,
    empresa,
    clausulas: modelo.clausulas.map(([titulo, texto], i) => ({ numero: String(i + 1).padStart(2, "0"), titulo, texto, estado: "Pendente" as const })),
  };
}

const SEQUENCIA = [
  "Entendi. Preparei uma minuta inicial com três cláusulas. Revise as cláusulas no painel ao lado; as mudanças serão registradas no histórico.",
  "Anotei a informação. Quando estiver pronto, avance para a revisão humana.",
  "Registrado. A minuta continua em Contexto e minuta até você avançar.",
];

/** Resposta do assistente: mock por padrão; modelo real só se IA_REAL=1. */
export async function responderAssistente(texto: string, indice: number): Promise<string> {
  if (process.env.IA_REAL === "1" && process.env.CHAVE_OPENROUTER && process.env.MODELO_OPENROUTER) {
    try {
      const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env.CHAVE_OPENROUTER}` },
        body: JSON.stringify({
          model: process.env.MODELO_OPENROUTER,
          messages: [
            { role: "system", content: "Você é o assistente de elaboração de contratos. Use apenas dados fictícios. Responda em português do Brasil, em até 3 frases." },
            { role: "user", content: texto },
          ],
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (r.ok) {
        const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
        const c = j.choices?.[0]?.message?.content;
        if (c) return c;
      }
    } catch {
      // cai no mock
    }
  }
  return SEQUENCIA[Math.min(indice, SEQUENCIA.length - 1)];
}
