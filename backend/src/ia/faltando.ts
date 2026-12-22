// Dados que o contrato precisa ter. A IA diz o que encontrou; o programa calcula o que falta e pergunta, sem chamada extra.
// Se a IA esquecer de marcar um dado, a pergunta se repete (melhor que deixar o campo em branco sem avisar).
const PARTES = [["razao", "razão social"], ["cnpj", "CNPJ"], ["endereco", "endereço"], ["email", "e-mail"], ["representante", "representante"]] as const;
const CONTRATO = [["valor_total", "valor total"], ["forma_pagamento", "parcelas e vencimentos"], ["datas_entrega", "datas de entrega"], ["foro", "cidade/UF do foro"]] as const;
const GRUPOS: [string, readonly (readonly [string, string])[]][] = [
  ["CONTRATADA", PARTES.map(([k, n]) => [`contratada_${k}`, n] as const)],
  ["CONTRATANTE", PARTES.map(([k, n]) => [`contratante_${k}`, n] as const)],
  ["Contrato", CONTRATO],
];

/** Campo pedido à IA junto da minuta e da conversa. */
export const CAMPO_INFORMADOS = {
  type: "array",
  description: "Dados essenciais que JÁ constam no pedido, na conversa ou nos anexos. Marque só o que está escrito de fato (\"a definir\" não conta).",
  items: { type: "string", enum: GRUPOS.flatMap(([, itens]) => itens.map(([k]) => k)) },
};

const juntar = (n: string[]) => (n.length > 1 ? `${n.slice(0, -1).join(", ")} e ${n.at(-1)}` : n[0]!);

export function perguntaDoQueFalta(informados: string[] | undefined): string {
  if (!informados) return "";
  const falta = GRUPOS.flatMap(([grupo, itens]) => {
    const nomes = itens.filter(([k]) => !informados.includes(k)).map(([, n]) => n);
    return nomes.length ? [`${grupo}: ${juntar(nomes)}`] : [];
  });
  return falta.length
    ? ` Para o contrato sair completo, ainda preciso de — ${falta.join("; ")}. Pode responder aqui no chat (o que você escrever vai para o PDF) ou cadastrar a empresa e escolhê-la na tela de envio, sem passar pela IA.`
    : "";
}

/** Chaves que uma pergunta anterior já não pedia: o modelo gratuito às vezes marca só o que veio na última mensagem. */
function dispensados(texto: string): string[] {
  const pergunta = texto.split("ainda preciso de — ")[1]?.split(". Pode responder")[0];
  if (pergunta === undefined) return [];
  const trechos = pergunta.split("; ");
  return GRUPOS.flatMap(([grupo, itens]) => {
    const trecho = trechos.find((t) => t.startsWith(`${grupo}: `)) ?? "";
    return itens.filter(([, n]) => !trecho.includes(n)).map(([k]) => k);
  });
}

/** A resposta da IA mais a pergunta do programa; a lista que a própria IA fizer sai, para não haver duas (nem uma errada). */
export function respostaComPergunta(resposta: string, informados: string[] | undefined, anteriores: string[] = []): string {
  if (!informados) return resposta;
  const pergunta = perguntaDoQueFalta([...informados, ...anteriores.flatMap(dispensados)]) || " Os dados essenciais já constam; pode aprovar as cláusulas e gerar o PDF.";
  return resposta.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú])/).filter((f) => !/^ainda\s+(falta|precisa)/i.test(f)).join(" ") + pergunta;
}

/** A IA anuncia uma mudança que foi pedida e não veio. "Ainda não alterei" não é anúncio. */
export const anunciouSemMudar = (resposta: string, pedido: string) =>
  /reescrev|reescreva|altere|alterar|mude|mudar|troqu|trocar|preench|ajust|inclu[ia]|acrescent/i.test(pedido) &&
  /(?<!não )\b(reescrevi|alterei|atualizei|ajustei|incluí)(?![a-zà-ú])/i.test(resposta);
