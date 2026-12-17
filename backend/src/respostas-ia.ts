import type { Clausula } from "./tipos.js";

// Respostas prontas (simuladas). Nenhuma chamada a modelo aqui; a IA real da primeira minuta fica em ia/ (D-30: só dados fictícios).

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

/** Resposta do assistente: sempre pronta (sem chamada a modelo). A IA real só atua na primeira minuta (ver /elaboracoes). */
export async function responderAssistente(_texto: string, indice: number): Promise<string> {
  return SEQUENCIA[Math.min(indice, SEQUENCIA.length - 1)];
}
