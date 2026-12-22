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
  | { t: "tabela"; colunas: string[]; larguras: number[]; linhas: string[][]; total?: string[] }
  | { t: "testemunhas" }
  | { t: "assinatura"; rotulo: string; detalhe?: string }
  | { t: "espaco"; altura: number }
  | { t: "quebra" };

export interface OpcoesPdf {
  titulo: string; // metadado do arquivo
  cabecalhoEsquerda: string;
  cabecalhoDireita: string; // antes de "Pág. n/N"
  subcabecalho: string;
  marca?: string; // caixa cinza do cabeçalho (lugar do logotipo)
}

const LARG = 595.28;
const ALT = 841.89;
const MARGEM = 48;
const TOPO_CORPO = 104;
const BASE_CORPO = ALT - 70;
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

// Cores do modelo de contrato (RGB de 0 a 1).
const MARINHO = "0.055 0.165 0.373";
const PRETO = "0.1 0.1 0.1";
const CINZA = "0.36 0.36 0.36";
const BRANCO = "1 1 1";
const ZEBRA = "0.97 0.976 0.992";
const BORDA = "0.84 0.86 0.91";
const LOGO = "0.8 0.8 0.8";

type Op =
  | { k: "txt"; x: number; y: number; s: string; tam: number; neg: boolean; cor: string; tw?: number }
  | { k: "linha"; x1: number; y1: number; x2: number; y2: number; esp: number; cor: string }
  | { k: "ret"; x: number; y: number; w: number; h: number; fundo?: string; borda?: string };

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
  const texto = (x: number, yy: number, s: string, tam = TAM, neg = false, cor = PRETO, tw?: number) => atual().ops.push({ k: "txt", x, y: yy, s, tam, neg, cor, tw });
  const linha = (x1: number, yy: number, x2: number, cor: string, esp: number) => atual().ops.push({ k: "linha", x1, y1: yy, x2, y2: yy, esp, cor });
  const ret = (x: number, yy: number, w: number, h: number, fundo?: string, borda?: string) => atual().ops.push({ k: "ret", x, y: yy, w, h, fundo, borda });

  /** Texto corrido justificado (a última linha fica solta); `marca` é o número do item, só na primeira linha. */
  const corrido = (x: number, largura: number, t: string, neg: boolean, marca?: { x: number; s: string }) => {
    const ls = quebrar(t, largura, TAM, neg);
    ls.forEach((l, i) => {
      garantir(ENTRELINHA * Math.min(2, ls.length - i));
      const espacos = l.split(" ").length - 1;
      const sobra = largura - medir(l, TAM, neg);
      // Só justifica linha quase cheia: espichar uma linha curta abre buracos.
      const tw = i < ls.length - 1 && espacos > 0 && sobra < largura * 0.2 ? sobra / espacos : undefined;
      if (i === 0 && marca) texto(marca.x, y + TAM, marca.s, TAM, true, MARINHO);
      texto(x, y + TAM, l, TAM, neg, PRETO, tw);
      y += ENTRELINHA;
    });
  };

  for (const b of blocos) {
    switch (b.t) {
      case "quebra": nova(); break;
      case "espaco": y += b.altura; break;
      case "titulo": {
        garantir(b.linhas.length * 22 + 12);
        for (const l of b.linhas) {
          texto((LARG - medir(l, 16, true)) / 2, y + 16, l, 16, true, MARINHO);
          y += 22;
        }
        y += 6;
        break;
      }
      case "subtitulo": {
        garantir(30);
        texto(MARGEM, y + 11, b.texto, 11, false, CINZA);
        y += 20;
        linha(MARGEM, y, LARG - MARGEM, MARINHO, 1.6);
        y += 18;
        break;
      }
      case "secao": {
        garantir(ENTRELINHA * 3 + 22);
        y += 8;
        for (const l of quebrar(b.texto, LARG_UTIL, 11, true)) { texto(MARGEM, y + 11, l, 11, true, MARINHO); y += 15; }
        // Anexos e assinaturas levam um fio claro embaixo; cláusulas não.
        if (!b.texto.startsWith("CLÁUSULA")) { y += 3; linha(MARGEM, y, LARG - MARGEM, BORDA, 1); y += 4; }
        y += 6;
        break;
      }
      case "paragrafo": {
        corrido(MARGEM, LARG_UTIL, b.texto, !!b.negrito);
        y += 6;
        break;
      }
      case "item": {
        const x0 = MARGEM + (b.nivel === 2 ? 40 : 0);
        const x = x0 + Math.max(b.nivel === 2 ? 16 : 24, medir(b.numero, TAM, true) + 6);
        corrido(x, LARG - MARGEM - x, b.texto, false, { x: x0, s: b.numero });
        y += 4;
        break;
      }
      case "campos": {
        const col1 = 132;
        const linhas = b.pares.map(([r, v]) => ({ r, v: quebrar(v || "_".repeat(40), LARG_UTIL - col1 - 16, 9) }));
        garantir(100);
        texto(MARGEM, y + 9, b.titulo, 9, true, MARINHO);
        y += 14;
        linhas.forEach((l, n) => {
          const h = Math.max(1, l.v.length) * 12 + 11;
          garantir(h);
          ret(MARGEM, y, col1, h, MARINHO, BORDA);
          ret(MARGEM + col1, y, LARG_UTIL - col1, h, n % 2 ? ZEBRA : undefined, BORDA);
          texto(MARGEM + 7, y + h / 2 + 3, l.r, 8.5, true, BRANCO);
          l.v.forEach((t, i) => texto(MARGEM + col1 + 8, y + 14 + i * 12, t, 9, false, CINZA));
          y += h;
        });
        y += 10;
        break;
      }
      case "tabela": {
        const larguras = b.larguras.map((f) => f * LARG_UTIL);
        // Primeira coluna em destaque só quando é rótulo curto (número, gravidade); frase longa fica normal.
        const rotulos = b.linhas.every((l) => l[0]!.length <= 40);
        const destaca = (_c: string, i: number, forte: boolean) => forte || (i === 0 && rotulos);
        const desenhar = (celulas: string[], tipo: "cab" | "total" | "linha", n = 0) => {
          const forte = tipo !== "linha";
          const cs = celulas.map((c, i) => quebrar(c, larguras[i]! - 12, 9, destaca(c, i, forte)));
          const h = Math.max(...cs.map((c) => c.length)) * 12 + 11;
          if (tipo === "cab") garantir(h + 23);
          else if (!cabe(h)) { nova(); desenhar(b.colunas, "cab"); }
          let x = MARGEM;
          cs.forEach((ls, i) => {
            ret(x, y, larguras[i]!, h, forte ? MARINHO : n % 2 ? ZEBRA : undefined, BORDA);
            const cor = forte ? BRANCO : destaca(celulas[i]!, i, forte) ? MARINHO : CINZA;
            ls.forEach((l, j) => texto(x + 6, y + 14 + j * 12, l, 9, destaca(celulas[i]!, i, forte), cor));
            x += larguras[i]!;
          });
          y += h;
        };
        desenhar(b.colunas, "cab");
        b.linhas.forEach((l, n) => desenhar(l, "linha", n));
        if (b.total) desenhar(b.total, "total");
        y += 12;
        break;
      }
      case "assinatura": {
        garantir(72);
        y += 34;
        linha(MARGEM, y, MARGEM + 280, PRETO, 0.7);
        texto(MARGEM, y + 14, b.rotulo, TAM, true, MARINHO);
        if (b.detalhe) texto(MARGEM, y + 28, b.detalhe, 9, false, CINZA);
        y += b.detalhe ? 36 : 24;
        break;
      }
      case "testemunhas": {
        garantir(96);
        y += 16;
        texto(MARGEM, y + 11, "Testemunhas", 11, true, MARINHO);
        y += 16;
        linha(MARGEM, y, LARG - MARGEM, PRETO, 0.7);
        y += 18;
        [MARGEM, MARGEM + LARG_UTIL / 2 + 8].forEach((x, i) => {
          texto(x, y + 10, `Testemunha ${i + 1}`, TAM, true, MARINHO);
          texto(x, y + 26, "Nome: ______________________________", 9, false, CINZA);
          texto(x, y + 40, "CPF: ________________________________", 9, false, CINZA);
        });
        y += 46;
        break;
      }
    }
  }
  return paginas;
}

function conteudo(p: Pagina, i: number, total: number, o: OpcoesPdf): string {
  const ops: string[] = [];
  const Y = (y: number) => n2(ALT - y);
  const txt = (x: number, y: number, s: string, tam: number, neg: boolean, cor: string, tw = 0) =>
    ops.push(`BT ${cor} rg /${neg ? "F2" : "F1"} ${tam} Tf ${n2(tw)} Tw ${n2(x)} ${Y(y)} Td (${esc(s)}) Tj ET`);
  const ret = (x: number, y: number, w: number, h: number, fundo?: string, borda?: string) => {
    if (fundo) ops.push(`${fundo} rg ${n2(x)} ${Y(y + h)} ${n2(w)} ${n2(h)} re f`);
    if (borda) ops.push(`0.5 w ${borda} RG ${n2(x)} ${Y(y + h)} ${n2(w)} ${n2(h)} re S`);
  };
  const traco = (x1: number, y1: number, x2: number, y2: number, esp: number, cor: string) => ops.push(`${n2(esp)} w ${cor} RG ${n2(x1)} ${Y(y1)} m ${n2(x2)} ${Y(y2)} l S`);
  // Texto de uma linha que precisa caber: diminui a fonte até caber.
  const ajustar = (s: string, max: number, tam: number, neg: boolean) => { while (tam > 5 && medir(s, tam, neg) > max) tam -= 0.5; return tam; };

  // Cabeçalho: caixa da marca (cinza) e faixa azul-marinho.
  const caixa = 122;
  const faixa = LARG_UTIL * 0.86 - caixa;
  ret(MARGEM, 34, caixa, 50, LOGO, CINZA);
  ret(MARGEM + caixa, 34, faixa, 50, MARINHO);
  const marca = o.marca ?? o.cabecalhoEsquerda;
  quebrar(marca, caixa - 14, 8.5, true).slice(0, 3).forEach((l, n, ls) => txt(MARGEM + (caixa - medir(l, 8.5, true)) / 2, 62 - (ls.length - 1) * 5.5 + n * 11, l, 8.5, true, PRETO));
  const tf = ajustar(o.subcabecalho, faixa - 16, 8.5, true);
  txt(MARGEM + caixa + (faixa - medir(o.subcabecalho, tf, true)) / 2, 62, o.subcabecalho, tf, true, BRANCO);

  // Rodapé: fio azul, contratada, confidencialidade e página.
  traco(MARGEM, ALT - 52, LARG - MARGEM, ALT - 52, 1.4, MARINHO);
  const resto = `${o.cabecalhoDireita}    Pág. ${i + 1}/${total}`;
  const te = ajustar(o.cabecalhoEsquerda, LARG_UTIL - medir(resto, 7) - 16, 7, true);
  txt(MARGEM, ALT - 38, o.cabecalhoEsquerda, te, true, MARINHO);
  txt(LARG - MARGEM - medir(resto, 7), ALT - 38, resto, 7, false, CINZA);

  for (const op of p.ops) {
    if (op.k === "txt") txt(op.x, op.y, op.s, op.tam, op.neg, op.cor, op.tw);
    else if (op.k === "linha") traco(op.x1, op.y1, op.x2, op.y2, op.esp, op.cor);
    else ret(op.x, op.y, op.w, op.h, op.fundo, op.borda);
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
