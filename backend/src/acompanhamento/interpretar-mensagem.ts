// Lê, no computador e sem IA, uma mensagem/e-mail que descreve o fluxo mensal ("Até o 3º dia do mês: ...", "Até o dia 8: ...", "Dia 15: ...")
// e propõe etapas recorrentes. Só propõe: a administradora revisa e confirma antes de criar. Nada é gravado aqui.
export interface PropostaSerie { nome: string; dia: number; tipo: "interna" | "externa"; trecho: string; observacao?: string }
export interface LeituraMensagem { propostas: PropostaSerie[]; avisos: string[] }

const PADROES: RegExp[] = [
  /\baté\s+(?:o\s+)?(\d{1,2})\s*[ºo°]?\s*dia(?:\s+(?:útil|util))?(?:\s+do\s+mês)?/i,
  /\b(?:até\s+(?:o\s+)?|todo\s+|no\s+|em\s+)?dia\s+(\d{1,2})\b/i,
  /\bo\s+(\d{1,2})\s*[ºo°]\s*dia(?:\s+(?:útil|util))?(?:\s+do\s+mês)?/i,
];

const limparNome = (t: string) => {
  const n = t.replace(/^[\s•\-–—*·\d.)]+/, "").replace(/^[,:;\s]+/, "").replace(/[.\s;]+$/, "").trim();
  return n ? n[0]!.toUpperCase() + n.slice(1) : n;
};

export function interpretarMensagem(texto: string): LeituraMensagem {
  const avisos: string[] = [];
  const propostas: PropostaSerie[] = [];
  const segmentos = texto.replace(/\r/g, "").split(/\n+|(?<=[.;])\s+(?=(?:até|dia)\b)/i).map((s) => s.trim()).filter(Boolean);
  let ignoradas = 0;
  for (const seg of segmentos) {
    let casou: RegExpExecArray | null = null;
    for (const p of PADROES) { casou = p.exec(seg); if (casou) break; }
    if (!casou) { ignoradas++; continue; }
    const dia = Number(casou[1]);
    const util = /útil|util/i.test(casou[0]) || /dias?\s+úteis/i.test(seg);
    if (dia < 1 || dia > 28) { avisos.push(`"${seg.slice(0, 60)}": o dia ${dia} não cabe (o sistema aceita de 1 a 28); ajuste à mão se for o caso.`); continue; }
    // O nome é o que vem depois dos dois pontos; sem eles, o que sobra do trecho sem a expressão do dia.
    const doisPontos = seg.indexOf(":");
    let resto = doisPontos >= 0 && doisPontos > casou.index ? seg.slice(doisPontos + 1) : (seg.slice(0, casou.index) + " " + seg.slice(casou.index + casou[0].length));
    const virgula = resto.indexOf(",");
    let observacao: string | undefined;
    if (virgula > 15) { observacao = limparNome(resto.slice(virgula + 1)); resto = resto.slice(0, virgula); }
    const nome = limparNome(resto).slice(0, 160);
    if (!nome) { ignoradas++; continue; }
    const tipo: "interna" | "externa" = /novale/i.test(seg) ? "interna" : /\bpel[ao]s?\s+(?!novale)\S+/i.test(seg) ? "externa" : "interna";
    if (util) avisos.push(`"${nome}": a mensagem fala em dia útil; o sistema conta dias corridos (decisão em aberto).`);
    propostas.push({ nome, dia, tipo, trecho: seg.slice(0, 300), ...(observacao ? { observacao: observacao.slice(0, 300) } : {}) });
  }
  if (propostas.length === 0) avisos.push("Não encontrei datas do tipo \"até o dia 8\" ou \"dia 15\" na mensagem. Acrescente as etapas à mão.");
  else if (ignoradas > 0) avisos.push(`${ignoradas} linha(s) sem data foram ignoradas (introdução, assinatura etc.).`);
  return { propostas: propostas.slice(0, 20), avisos };
}
