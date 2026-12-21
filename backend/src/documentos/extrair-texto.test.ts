import assert from "node:assert/strict";
import { crc32 } from "node:zlib";
import { test } from "node:test";
import { gerarPdf } from "../pdf/escrever-pdf.js";
import { ErroDominio } from "../tipos.js";
import { extrairTexto, limparTexto, LIMITE_TEXTO_CARACTERES , tamanhoDescomprimidoZip } from "./extrair-texto.js";

// Zip mínimo (sem compressão) para montar um .docx fictício sem depender de ferramenta externa.
function zip(arquivos: Record<string, string>): Buffer {
  const partes: Buffer[] = [];
  const central: Buffer[] = [];
  let pos = 0;
  for (const [nome, conteudo] of Object.entries(arquivos)) {
    const n = Buffer.from(nome), d = Buffer.from(conteudo), c = crc32(d);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(c, 14); local.writeUInt32LE(d.length, 18); local.writeUInt32LE(d.length, 22); local.writeUInt16LE(n.length, 26);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt32LE(c, 16); cd.writeUInt32LE(d.length, 20); cd.writeUInt32LE(d.length, 24); cd.writeUInt16LE(n.length, 28); cd.writeUInt32LE(pos, 42);
    partes.push(local, n, d); central.push(cd, n);
    pos += 30 + n.length + d.length;
  }
  const cdBuf = Buffer.concat(central);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(Object.keys(arquivos).length, 8); fim.writeUInt16LE(Object.keys(arquivos).length, 10); fim.writeUInt32LE(cdBuf.length, 12); fim.writeUInt32LE(pos, 16);
  return Buffer.concat([...partes, cdBuf, fim]);
}
const docx = (paragrafos: string[]) =>
  zip({
    "[Content_Types].xml": '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    "_rels/.rels": '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    "word/document.xml": `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragrafos.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join("")}</w:body></w:document>`,
  });

const OPC = { titulo: "T", cabecalhoEsquerda: "NOVALE", cabecalhoDireita: "Documento", subcabecalho: "Contrato" };

test("PDF: lê o texto localmente e conta as páginas (documento fictício)", async () => {
  const pdf = gerarPdf([{ t: "titulo", linhas: ["CONTRATO DE TESTE"] }, { t: "paragrafo", texto: "A vigência é de doze meses, com pagamento no dia quinze de cada mês." }], OPC);
  const r = await extrairTexto(pdf, "teste.pdf");
  assert.equal(r.tipo, "pdf");
  assert.ok((r.paginas ?? 0) >= 1);
  assert.match(r.texto, /vigência/);
  assert.equal(r.truncado, false);
});

test("Word .docx: lê os parágrafos; Markdown e texto passam; .doc antigo e formatos estranhos são recusados com mensagem clara", async () => {
  const w = await extrairTexto(docx(["Cláusula primeira: objeto do contrato fictício.", "Cláusula segunda: prazo de doze meses."]), "minuta.docx");
  assert.equal(w.tipo, "docx");
  assert.match(w.texto, /objeto do contrato/);
  assert.match(w.texto, /prazo de doze meses/);
  const md = await extrairTexto(Buffer.from("# Contrato\n\nTexto em markdown com acentuação e mais de vinte caracteres."), "modelo.md");
  assert.equal(md.tipo, "texto");
  assert.match(md.texto, /acentuação/);
  await assert.rejects(() => extrairTexto(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3]), "antigo.doc"), (e: unknown) => e instanceof ErroDominio && e.status === 415 && /\.docx/.test(e.message));
  await assert.rejects(() => extrairTexto(Buffer.from("MZ binário qualquer coisa aqui"), "programa.exe"), (e: unknown) => e instanceof ErroDominio && e.status === 415);
});

test("arquivo vazio, corrompido, sem texto ou grande demais viram erro de 422 sem detalhe interno", async () => {
  await assert.rejects(() => extrairTexto(Buffer.alloc(0), "a.pdf"), (e: unknown) => e instanceof ErroDominio && e.status === 422);
  await assert.rejects(() => extrairTexto(Buffer.from("%PDF-1.4\nlixo sem estrutura"), "a.pdf"), (e: unknown) => e instanceof ErroDominio && e.status === 422 && !/pdf\.js|stack/i.test(e.message));
  await assert.rejects(() => extrairTexto(Buffer.from("curto"), "a.txt"), (e: unknown) => e instanceof ErroDominio && /OCR/.test(e.message));
  await assert.rejects(() => extrairTexto(Buffer.alloc(21 * 1024 * 1024), "a.pdf"), (e: unknown) => e instanceof ErroDominio && /20 MB/.test(e.message));
});

test("texto muito longo é cortado e avisa; limpeza tira controles e espaços repetidos", async () => {
  const longo = await extrairTexto(Buffer.from("palavra ".repeat(LIMITE_TEXTO_CARACTERES)), "longo.txt");
  assert.equal(longo.truncado, true);
  assert.equal(longo.texto.length, LIMITE_TEXTO_CARACTERES);
  assert.equal(limparTexto("a\u0000  b\t\tc\n\n\n\nd"), "a b c\n\nd");
});

test("Word .docx que declara mais de 50 MB depois de aberto é recusado antes de abrir (protege a memória); o normal passa", async () => {
  const normal = docx(["Cláusula primeira: objeto do contrato fictício, com texto suficiente."]);
  assert.ok((tamanhoDescomprimidoZip(normal) ?? 0) < 1_000_000);
  const bomba = Buffer.from(normal);
  const central = bomba.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  bomba.writeUInt32LE(60 * 1024 * 1024, central + 24); // o índice passa a declarar 60 MB para essa entrada
  await assert.rejects(() => extrairTexto(bomba, "m.docx"), /grande demais depois de aberto/);
  assert.equal(tamanhoDescomprimidoZip(Buffer.from("PK nada de zip")), null);
});
