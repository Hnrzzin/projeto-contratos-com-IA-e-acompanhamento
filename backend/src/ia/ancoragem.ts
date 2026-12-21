// Confere, no texto que a IA leu, se os dados sugeridos aparecem de fato. Só gera AVISO (nada é descartado nem corrigido):
// data alucinada passa pelo validador de formato, mas não aparece no documento.
import type { DadosImportacao } from "./tipos-ia.js";

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const soLetrasENumeros = (t: string) => semAcento(t).replace(/[^a-z0-9]+/g, " ").trim();

/** A data AAAA-MM-DD aparece escrita como 05/03/2027, 5.3.2027, 2027-03-05 ou "5 de março de 2027" (texto já sem acento e em minúsculas)? */
export function dataNoTexto(texto: string, iso: string): boolean {
  const [a, m, d] = iso.split("-").map(Number) as [number, number, number];
  const dia = `0?${d}`;
  const formas = [
    `\\b${dia}\\s*[/.\\-]\\s*0?${m}\\s*[/.\\-]\\s*${a}\\b`,
    `\\b${a}-0?${m}-0?${d}\\b`,
    `\\b${dia}\\s*[o°]?\\s+de\\s+${MESES[m - 1]}\\s+de\\s+${a}\\b`,
  ];
  return formas.some((f) => new RegExp(f).test(texto));
}

/** Nome da empresa: aparece inteiro ou, se escrito diferente, ao menos 80% das palavras de 3+ letras. */
function nomeNoTexto(norm: string, nome: string): boolean {
  const n = soLetrasENumeros(nome);
  if (!n) return true;
  if (norm.includes(n)) return true;
  const palavras = n.split(" ").filter((p) => p.length >= 3);
  return palavras.length > 0 && palavras.filter((p) => norm.includes(p)).length / palavras.length >= 0.8;
}

/** Rótulos (e contagem) do que a IA sugeriu e não foi achado no texto. Lista vazia = tudo conferido. */
export function naoEncontradosNoTexto(texto: string, d: DadosImportacao): string[] {
  const leve = semAcento(texto).replace(/\s+/g, " ");
  const norm = soLetrasENumeros(texto);
  const faltam: string[] = [];
  if (d.empresa && !nomeNoTexto(norm, d.empresa)) faltam.push("o nome da empresa");
  if (d.codigoReferencia && !norm.includes(soLetrasENumeros(d.codigoReferencia))) faltam.push("o código do contrato");
  for (const [k, rotulo] of [["assinadoEm", "a data de assinatura"], ["vigenciaInicio", "o início da vigência"], ["vigenciaFim", "o fim da vigência"]] as const) {
    const v = d[k];
    if (v && !dataNoTexto(leve, v)) faltam.push(rotulo);
  }
  const datas = [...(d.etapasPontuais ?? [])].filter((e) => !dataNoTexto(leve, e.data)).length;
  if (datas > 0) faltam.push(datas === 1 ? "a data de 1 etapa" : `as datas de ${datas} etapas`);
  return faltam;
}

export function avisoDeAncoragem(texto: string, d: DadosImportacao): string[] {
  const f = naoEncontradosNoTexto(texto, d);
  return f.length === 0 ? [] : [`Não achei no texto lido: ${f.join(", ")}. Pode estar escrito de outra forma ou ter sido calculado pela IA; confira no documento.`];
}
