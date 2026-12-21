// Leitura LOCAL de texto de documentos (PDF, Word .docx, Markdown/texto). Nada sai do computador: serve para a IA receber só o texto
// (e não o arquivo), com tamanho limitado. Pacotes: unpdf (PDF) e mammoth (.docx), versões exatas no package.json.
import { extractText, getDocumentProxy } from "unpdf";
import mammoth from "mammoth";
import { ErroDominio } from "../tipos.js";

export type TipoDocumento = "pdf" | "docx" | "texto";
export interface TextoExtraido { tipo: TipoDocumento; texto: string; paginas?: number; truncado: boolean }

export const LIMITE_ARQUIVO_BYTES = 20 * 1024 * 1024;
/** Teto de texto guardado/enviado: documentos longos são cortados (e o aviso `truncado` sobe). */
export const LIMITE_TEXTO_CARACTERES = 120_000;
const TEMPO_MAXIMO_MS = 30_000;

const limitar = <T>(p: Promise<T>): Promise<T> =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new ErroDominio("O arquivo demorou demais para ser lido.", 422)), TEMPO_MAXIMO_MS).unref())]);

/** Normaliza espaços sem perder quebras de parágrafo; remove caracteres de controle. */
export function limparTexto(t: string): string {
  return t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Teto do que um .docx pode ocupar depois de aberto; um Word comum fica bem abaixo (um .docx de 352 KB que expandia a ~100 MB derrubou o processo por falta de memória). */
export const LIMITE_DOCX_DESCOMPRIMIDO = 50 * 1024 * 1024;

/** Soma os tamanhos descomprimidos declarados no índice do zip, SEM abrir os arquivos. null = índice ilegível. Zip64 conta como grande demais.
 * shortcut: confia no tamanho declarado; um zip que mente no índice é recusado pelo leitor ao abrir, mas só a medição com arquivo hostil real prova. */
export function tamanhoDescomprimidoZip(z: Buffer): number | null {
  let eocd = -1;
  for (let i = z.length - 22; i >= Math.max(0, z.length - 65_557); i--) if (z.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  const entradas = z.readUInt16LE(eocd + 10);
  let pos = z.readUInt32LE(eocd + 16);
  let total = 0;
  for (let n = 0; n < entradas; n++) {
    if (pos + 46 > z.length || z.readUInt32LE(pos) !== 0x02014b50) return null;
    const tam = z.readUInt32LE(pos + 24);
    if (tam === 0xffffffff) return Number.POSITIVE_INFINITY;
    total += tam;
    pos += 46 + z.readUInt16LE(pos + 28) + z.readUInt16LE(pos + 30) + z.readUInt16LE(pos + 32);
  }
  return total;
}

export async function extrairTexto(arquivo: Buffer, nome: string): Promise<TextoExtraido> {
  if (arquivo.length === 0) throw new ErroDominio("O arquivo está vazio.", 422);
  if (arquivo.length > LIMITE_ARQUIVO_BYTES) throw new ErroDominio("O arquivo passa de 20 MB.", 422);
  const minusculo = nome.toLowerCase();
  let tipo: TipoDocumento;
  let texto: string;
  let paginas: number | undefined;
  try {
    if (arquivo.subarray(0, 5).toString("latin1") === "%PDF-") {
      tipo = "pdf";
      const doc = await limitar(getDocumentProxy(new Uint8Array(arquivo)));
      const r = await limitar(extractText(doc, { mergePages: true }));
      texto = r.text;
      paginas = r.totalPages;
    } else if (arquivo[0] === 0x50 && arquivo[1] === 0x4b && minusculo.endsWith(".docx")) {
      tipo = "docx";
      const aberto = tamanhoDescomprimidoZip(arquivo);
      if (aberto === null || aberto > LIMITE_DOCX_DESCOMPRIMIDO) throw new ErroDominio("O arquivo Word é grande demais depois de aberto ou está danificado. Salve de novo como .docx ou anexe um PDF.", 422);
      texto = (await limitar(mammoth.extractRawText({ buffer: arquivo }))).value;
    } else if (arquivo[0] === 0xd0 && arquivo[1] === 0xcf) {
      throw new ErroDominio("Arquivo Word antigo (.doc) não é lido. Salve como .docx ou PDF e anexe de novo.", 415);
    } else if (/\.(md|markdown|txt)$/.test(minusculo)) {
      tipo = "texto";
      texto = new TextDecoder("utf-8", { fatal: true }).decode(arquivo);
    } else {
      throw new ErroDominio("Formato não aceito. Anexe PDF, Word (.docx), Markdown (.md) ou texto (.txt).", 415);
    }
  } catch (e) {
    if (e instanceof ErroDominio) throw e;
    throw new ErroDominio("Não foi possível ler o arquivo. Confira se ele não está protegido, corrompido ou escaneado.", 422);
  }
  texto = limparTexto(texto);
  if (texto.length < 20) throw new ErroDominio("Não encontrei texto no arquivo. Se for um PDF escaneado (imagem), ele precisaria de leitura por OCR, que ainda não existe.", 422);
  const truncado = texto.length > LIMITE_TEXTO_CARACTERES;
  return { tipo, texto: truncado ? texto.slice(0, LIMITE_TEXTO_CARACTERES) : texto, ...(paginas !== undefined ? { paginas } : {}), truncado };
}
