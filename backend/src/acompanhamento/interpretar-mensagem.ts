// Lê, no computador e sem IA, uma mensagem/e-mail que descreve o fluxo mensal ("Até o 3º dia do mês: ...", "Até o dia 8: ...", "Dia 15: ...")
// e propõe etapas recorrentes. Só propõe: a administradora revisa e confirma antes de criar. Nada é gravado aqui.
export interface PropostaSerie { nome: string; dia: number; tipo: "interna" | "externa" | null; trecho: string; observacao?: string }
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

/** Nomes que valem como um lado ou outro: a razão social da contratante e a do perfil Novale do contrato. */
export interface PartesContrato { contratante?: string | null; perfil?: string | null }

const normalizar = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}-]+|(?<![\p{L}\p{N}])-|-(?![\p{L}\p{N}])/gu, " ").replace(/ +/g, " ").trim();
/** Razão social sem o sufixo societário ("Ltda", "S.A.", "ME", "EPP", "Eireli"). */
const semSufixo = (nome: string) => normalizar(nome.replace(/\bs[./]\s?a\b\.?/gi, "sa")).replace(/( (ltda|sa|s a|me|epp|eireli))+$/, "");

/** Só o que vem logo depois de "pela"/"pelo", em palavras inteiras. Os dois lados ou nenhum: null (quem revisa escolhe). */
function tipoPelasPartes(trecho: string, partes: PartesContrato): "interna" | "externa" | null {
  const depois = `${normalizar(trecho)} `.split(/(?:^| )pel[ao] /).slice(1);
  const casa = (nomes: (string | null | undefined)[]) => nomes.map((n) => semSufixo(n ?? "")).some((n) => !!n && depois.some((d) => `${d} `.startsWith(`${n} `)));
  const interna = casa([partes.perfil, "Novale", "contratada"]);
  const externa = casa([partes.contratante, "contratante"]);
  return interna === externa ? null : interna ? "interna" : "externa";
}

export function interpretarMensagem(texto: string, partes: PartesContrato = {}): LeituraMensagem {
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
    const tipo = tipoPelasPartes(seg, partes);
    if (util) avisos.push(`"${nome}": a mensagem fala em dia útil; o sistema conta dias corridos (decisão em aberto).`);
    propostas.push({ nome, dia, tipo, trecho: seg.slice(0, 300), ...(observacao ? { observacao: observacao.slice(0, 300) } : {}) });
  }
  if (propostas.length === 0) avisos.push("Não encontrei datas do tipo \"até o dia 8\" ou \"dia 15\" na mensagem. Acrescente as etapas à mão.");
  else if (ignoradas > 0) avisos.push(`${ignoradas} linha(s) sem data foram ignoradas (introdução, assinatura etc.).`);
  return { propostas: propostas.slice(0, 20), avisos };
}
