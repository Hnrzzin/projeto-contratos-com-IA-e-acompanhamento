// Gerador de PDF sem pacote externo (formato PDF 1.4 escrito direto; fontes padrão Helvetica, sem incorporar fonte).
// Recebe blocos de documento, faz quebra de linha por medida, paginação e cabeçalho com "Pág. n/N".
import { deflateSync } from "node:zlib";

export type Bloco =
  | { t: "titulo"; linhas: string[] }
  | { t: "subtitulo"; texto: string }
  | { t: "secao"; texto: string }
  | { t: "paragrafo"; texto: string; negrito?: boolean }
  | { t: "item"; numero: string; texto: string; nivel?: 1 | 2 }
  | { t: "campos"; titulo: string; pares: [string, string][] }
  | { t: "tabela"; colunas: string[]; larguras: number[]; linhas: string[][] }
  | { t: "assinatura"; rotulo: string; detalhe?: string }
  | { t: "espaco"; altura: number }
  | { t: "quebra" };

export interface OpcoesPdf {
  titulo: string; // metadado do arquivo
  cabecalhoEsquerda: string;
  cabecalhoDireita: string; // antes de "Pág. n/N"
  subcabecalho: string;
}

const LARG = 595.28;
const ALT = 841.89;
const MARGEM = 56;
const TOPO_CORPO = 104;
const BASE_CORPO = ALT - 56;
const LARG_UTIL = LARG - 2 * MARGEM;
const TAM = 10;
const ENTRELINHA = 14.2;

// Larguras Helvetica (milésimos de em) para ASCII 32..126; negrito só difere nas letras.
const REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const NEG_MAI = [722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611];
const NEG_MIN = [556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500];

const ESPECIAIS: Record<string, number> = { "—": 1000, "–": 556, "·": 278, "•": 350, "“": 333, "”": 333, "‘": 222, "’": 222, "ª": 370, "º": 365, "§": 556, "…": 1000, "€": 556 };

function larguraChar(ch: string, negrito: boolean): number {
  const e = ESPECIAIS[ch];
  if (e !== undefined) return e;
  let c = ch.codePointAt(0)!;
  if (c > 126 || c < 32) {
    const base = ch.normalize("NFD")[0]!;
    c = base.codePointAt(0)!;
    if (c > 126 || c < 32) return 556;
  }
  if (negrito) {
    if (c >= 65 && c <= 90) return NEG_MAI[c - 65]!;
    if (c >= 97 && c <= 122) return NEG_MIN[c - 97]!;
  }
  return REG[c - 32]!;
}

export function medir(texto: string, tam: number, negrito = false): number {
  let w = 0;
  for (const ch of texto) w += larguraChar(ch, negrito);
  return (w * tam) / 1000;
}

/** Quebra o texto em linhas que cabem em `max` pontos. Palavras maiores que a linha são cortadas. */
export function quebrar(texto: string, max: number, tam = TAM, negrito = false): string[] {
  const saida: string[] = [];
  for (const par of texto.split("\n")) {
    let linha = "";
    for (const palavra of par.split(/\s+/).filter(Boolean)) {
      let p = palavra;
      while (medir(p, tam, negrito) > max) {
        let n = p.length;
        while (n > 1 && medir(p.slice(0, n), tam, negrito) > max) n--;
        if (linha) { saida.push(linha); linha = ""; }
        saida.push(p.slice(0, n));
        p = p.slice(n);
      }
      const teste = linha ? `${linha} ${p}` : p;
      if (medir(teste, tam, negrito) <= max) linha = teste;
      else { saida.push(linha); linha = p; }
    }
    saida.push(linha);
  }
  return saida.length ? saida : [""];
}

// Codificação WinAnsi (cp1252): ASCII e Latin-1 passam; alguns símbolos têm código próprio; o resto vira "?".
const WIN: Record<string, number> = { "€": 0x80, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e, "˜": 0x98, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f };
// Sem lugar na fonte: troca por escrita equivalente (nunca por "?", que muda o sentido).
const EQUIVALENTE: Record<string, string> = { "→": "->", "≥": ">=", "≤": "<=", "≠": "!=", "≈": "~", "−": "-", "‐": "-", "‑": "-", "ﬁ": "fi", "ﬂ": "fl" };
function codificar(s: string): string {
  let r = "";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    const w = WIN[ch];
    if (w !== undefined) r += String.fromCharCode(w);
    else if (EQUIVALENTE[ch] !== undefined) r += EQUIVALENTE[ch];
    else if (c >= 32 && c <= 126) r += ch;
    else if (c >= 160 && c <= 255) r += String.fromCharCode(c);
    else r += "?";
  }
  return r;
}
const esc = (s: string) => codificar(s).replace(/[\\()]/g, (m) => `\\${m}`);
const n2 = (v: number) => v.toFixed(2);

type Op =
  | { k: "txt"; x: number; y: number; s: string; tam: number; neg: boolean; cinza?: number }
  | { k: "linha"; x1: number; y1: number; x2: number; y2: number; esp: number; cinza: number }
  | { k: "ret"; x: number; y: number; w: number; h: number; preenchimento?: number; borda?: boolean };

interface Pagina {
  ops: Op[];
}

function paginar(blocos: Bloco[]): Pagina[] {
  const paginas: Pagina[] = [{ ops: [] }];
  let y = TOPO_CORPO;
  const atual = () => paginas[paginas.length - 1]!;
  const nova = () => { paginas.push({ ops: [] }); y = TOPO_CORPO; };
  const cabe = (h: number) => y + h <= BASE_CORPO;
  const garantir = (h: number) => { if (!cabe(h)) nova(); };
  const texto = (x: number, yy: number, s: string, tam = TAM, neg = false, cinza?: number) => atual().ops.push({ k: "txt", x, y: yy, s, tam, neg, cinza });

  for (const b of blocos) {
    switch (b.t) {
      case "quebra": nova(); break;
      case "espaco": y += b.altura; break;
      case "titulo": {
        garantir(b.linhas.length * 24 + 12);
        for (const l of b.linhas) {
          const tam = 15;
          texto((LARG - medir(l, tam, true)) / 2, y + tam, l, tam, true);
          y += 21;
        }
        y += 8;
        break;
      }
      case "subtitulo": {
        garantir(24);
        texto((LARG - medir(b.texto, 10)) / 2, y + 10, b.texto, 10, false, 0.35);
        y += 24;
        break;
      }
      case "secao": {
        garantir(ENTRELINHA * 3 + 18);
        y += 10;
        texto(MARGEM, y + 11, b.texto, 11, true);
        y += 16;
        atual().ops.push({ k: "linha", x1: MARGEM, y1: y, x2: LARG - MARGEM, y2: y, esp: 0.6, cinza: 0.6 });
        y += 8;
        break;
      }
      case "paragrafo": {
        const ls = quebrar(b.texto, LARG_UTIL, TAM, !!b.negrito);
        let i = 0;
        while (i < ls.length) {
          garantir(ENTRELINHA * Math.min(2, ls.length - i));
          const livres = Math.max(1, Math.floor((BASE_CORPO - y) / ENTRELINHA));
          for (const l of ls.slice(i, i + livres)) { texto(MARGEM, y + TAM, l, TAM, !!b.negrito); y += ENTRELINHA; }
          i += livres;
        }
        y += 5;
        break;
      }
      case "item": {
        const recuo = b.nivel === 2 ? 56 : 28;
        const x0 = MARGEM + (b.nivel === 2 ? 26 : 0);
        const ls = quebrar(b.texto, LARG_UTIL - recuo - (b.nivel === 2 ? 0 : 0), TAM);
        let i = 0;
        let primeira = true;
        while (i < ls.length) {
          garantir(ENTRELINHA * Math.min(2, ls.length - i));
          const livres = Math.max(1, Math.floor((BASE_CORPO - y) / ENTRELINHA));
          for (const l of ls.slice(i, i + livres)) {
            if (primeira) { texto(x0, y + TAM, b.numero, TAM, true); primeira = false; }
            texto(MARGEM + recuo, y + TAM, l);
            y += ENTRELINHA;
          }
          i += livres;
        }
        y += 4;
        break;
      }
      case "campos": {
        const col1 = 128;
        const linhas = b.pares.map(([r, v]) => ({ r, v: quebrar(v || "_".repeat(40), LARG_UTIL - col1 - 16, TAM) }));
        const hTotal = 24 + linhas.reduce((s, l) => s + Math.max(1, l.v.length) * ENTRELINHA + 8, 0);
        garantir(Math.min(hTotal, 200));
        atual().ops.push({ k: "ret", x: MARGEM, y, w: LARG_UTIL, h: 20, preenchimento: 0.93 });
        texto(MARGEM + 8, y + 14, b.titulo, 9, true);
        y += 24;
        for (const l of linhas) {
          const h = Math.max(1, l.v.length) * ENTRELINHA + 8;
          garantir(h);
          texto(MARGEM + 8, y + 12, l.r, 8, true, 0.4);
          l.v.forEach((t, i) => texto(MARGEM + col1, y + 12 + i * ENTRELINHA, t));
          y += h;
          atual().ops.push({ k: "linha", x1: MARGEM, y1: y, x2: LARG - MARGEM, y2: y, esp: 0.3, cinza: 0.8 });
        }
        y += 12;
        break;
      }
      case "tabela": {
        const larguras = b.larguras.map((f) => f * LARG_UTIL);
        const celulas = (linha: string[], neg: boolean) => linha.map((c, i) => quebrar(c, larguras[i]! - 12, 9, neg));
        const desenhar = (linha: string[], cab: boolean) => {
          const cs = celulas(linha, cab);
          const h = Math.max(...cs.map((c) => c.length)) * 12.5 + 10;
          garantir(h + (cab ? 12.5 + 10 : 0));
          let x = MARGEM;
          cs.forEach((ls, i) => {
            atual().ops.push({ k: "ret", x, y, w: larguras[i]!, h, preenchimento: cab ? 0.93 : undefined, borda: true });
            ls.forEach((l, j) => texto(x + 6, y + 14 + j * 12.5, l, 9, cab));
            x += larguras[i]!;
          });
          y += h;
        };
        desenhar(b.colunas, true);
        for (const l of b.linhas) {
          const antes = paginas.length;
          desenhar(l, false);
          if (paginas.length > antes) { /* linha foi para a página nova; cabeçalho da tabela se repete na próxima quebra */ }
        }
        y += 12;
        break;
      }
      case "assinatura": {
        garantir(70);
        y += 34;
        atual().ops.push({ k: "linha", x1: MARGEM, y1: y, x2: MARGEM + 250, y2: y, esp: 0.7, cinza: 0 });
        texto(MARGEM, y + 14, b.rotulo, TAM, true);
        if (b.detalhe) texto(MARGEM, y + 28, b.detalhe, 9, false, 0.35);
        y += b.detalhe ? 40 : 28;
        break;
      }
    }
  }
  return paginas;
}

function conteudo(p: Pagina, i: number, total: number, o: OpcoesPdf): string {
  const ops: string[] = [];
  const Y = (y: number) => n2(ALT - y);
  const txt = (x: number, y: number, s: string, tam: number, neg: boolean, cinza = 0) =>
    ops.push(`BT ${n2(cinza)} g /${neg ? "F2" : "F1"} ${tam} Tf ${n2(x)} ${Y(y)} Td (${esc(s)}) Tj ET`);
  // cabeçalho em todas as páginas
  txt(MARGEM, 48, o.cabecalhoEsquerda, 8, true);
  const dir = `${o.cabecalhoDireita}    Pág. ${i + 1}/${total}`;
  txt(LARG - MARGEM - medir(dir, 8), 48, dir, 8, false, 0.35);
  txt(MARGEM, 66, o.subcabecalho, 8, false, 0.35);
  ops.push(`0.5 w 0.6 G ${n2(MARGEM)} ${Y(76)} m ${n2(LARG - MARGEM)} ${Y(76)} l S`);
  for (const op of p.ops) {
    if (op.k === "txt") txt(op.x, op.y, op.s, op.tam, op.neg, op.cinza ?? 0);
    else if (op.k === "linha") ops.push(`${n2(op.esp)} w ${n2(op.cinza)} G ${n2(op.x1)} ${Y(op.y1)} m ${n2(op.x2)} ${Y(op.y2)} l S`);
    else {
      if (op.preenchimento !== undefined) ops.push(`${n2(op.preenchimento)} g ${n2(op.x)} ${Y(op.y + op.h)} ${n2(op.w)} ${n2(op.h)} re f 0 g`);
      if (op.borda) ops.push(`0.5 w 0.6 G ${n2(op.x)} ${Y(op.y + op.h)} ${n2(op.w)} ${n2(op.h)} re S`);
    }
  }
  return ops.join("\n");
}

export function gerarPdf(blocos: Bloco[], o: OpcoesPdf): Buffer {
  const paginas = paginar(blocos);
  const partes: Buffer[] = [];
  const offsets: number[] = [];
  let tamanho = 0;
  const adicionar = (b: Buffer | string) => {
    const buf = typeof b === "string" ? Buffer.from(b, "latin1") : b;
    partes.push(buf);
    tamanho += buf.length;
  };
  const objeto = (id: number, corpo: Buffer | string) => {
    offsets[id] = tamanho;
    adicionar(`${id} 0 obj\n`);
    adicionar(corpo);
    adicionar("\nendobj\n");
  };
  adicionar("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const nPag = paginas.length;
  const idPag = (i: number) => 6 + i * 2;
  objeto(1, "<< /Type /Catalog /Pages 2 0 R >>");
  objeto(2, `<< /Type /Pages /Count ${nPag} /Kids [${paginas.map((_, i) => `${idPag(i)} 0 R`).join(" ")}] >>`);
  objeto(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objeto(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  objeto(5, `<< /Title (${esc(o.titulo)}) /Producer (Novale Contratos) >>`);
  paginas.forEach((p, i) => {
    const comprimido = deflateSync(Buffer.from(conteudo(p, i, nPag, o), "latin1"));
    objeto(idPag(i), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n2(LARG)} ${n2(ALT)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${idPag(i) + 1} 0 R >>`);
    objeto(idPag(i) + 1, Buffer.concat([Buffer.from(`<< /Length ${comprimido.length} /Filter /FlateDecode >>\nstream\n`, "latin1"), comprimido, Buffer.from("\nendstream", "latin1")]));
  });
  const totalObjs = 6 + nPag * 2;
  const inicioXref = tamanho;
  let xref = `xref\n0 ${totalObjs}\n0000000000 65535 f \n`;
  for (let id = 1; id < totalObjs; id++) xref += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  adicionar(xref);
  adicionar(`trailer\n<< /Size ${totalObjs} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`);
  return Buffer.concat(partes);
}
