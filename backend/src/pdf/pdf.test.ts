import test from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { gerarPdf, quebrar, medir, type Bloco } from "./escrever-pdf.js";
import { simularIA } from "./ia-simulada.js";
import { pdfDoContrato } from "./modelo-contrato.js";

const OPC = { titulo: "T", cabecalhoEsquerda: "NOVALE", cabecalhoDireita: "Documento Confidencial", subcabecalho: "Contrato" };
const textoDoPdf = (pdf: Buffer) => {
  const s = pdf.toString("latin1");
  return [...s.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => inflateSync(Buffer.from(m[1]!, "latin1")).toString("latin1")).join("\n");
};

test("quebrar respeita a largura e corta palavra gigante", () => {
  const ls = quebrar("palavra ".repeat(60) + "x".repeat(300), 200);
  for (const l of ls) assert.ok(medir(l, 10) <= 200.5, l);
  assert.ok(ls.length > 5);
});

test("PDF tem estrutura válida: xref aponta para os objetos e várias páginas numeradas", () => {
  const blocos: Bloco[] = [{ t: "titulo", linhas: ["CONTRATO"] }];
  for (let i = 0; i < 120; i++) blocos.push({ t: "paragrafo", texto: `Cláusula ${i}: ação, atenção, não, é “aspas” — texto longo `.repeat(3) });
  const pdf = gerarPdf(blocos, OPC);
  const s = pdf.toString("latin1");
  assert.ok(s.startsWith("%PDF-1.4"));
  const inicio = Number(s.match(/startxref\n(\d+)/)![1]);
  assert.ok(s.slice(inicio).startsWith("xref"));
  const offsets = [...s.slice(inicio).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  offsets.forEach((o, i) => assert.ok(s.slice(o).startsWith(`${i + 1} 0 obj`), `objeto ${i + 1}`));
  const paginas = Number(s.match(/\/Count (\d+)/)![1]);
  assert.ok(paginas > 2);
  const t = textoDoPdf(pdf);
  assert.match(t, new RegExp(`Pág\\. ${paginas}/${paginas}`));
  assert.ok(t.includes("\xE7\xE3o"), "acentos em WinAnsi (ção)");
});

test("IA simulada lê a mensagem: contratante, módulos e valor; sem dado inventado nos campos em branco", () => {
  const d = simularIA("Contratante: Empresa Teste Ltda.; 3 módulos, valor R$ 90.000,00. Representante: Ana Teste");
  assert.equal(d.contratante.razaoSocial, "Empresa Teste Ltda.");
  assert.equal(d.contratante.representante, "Ana Teste");
  assert.equal(d.modulos.length, 3);
  assert.equal(d.pagamentos.length, 3);
  assert.match(d.pagamentos[0]!.valor, /30\.000,00/);
  assert.equal(d.contratante.cnpj, undefined);
  assert.equal(d.contratada.cnpj, undefined);
});

test("contrato completo sai com cláusulas, anexos e assinaturas", () => {
  const t = textoDoPdf(pdfDoContrato(simularIA("Contratante: Empresa Teste Ltda."), "CTR-009"));
  for (const trecho of ["CONTRATADA", "CONTRATANTE", "ANEXO I", "ANEXO II", "ANEXO III", "ASSINATURAS", "CTR-009", "Testemunha 2"]) assert.ok(t.includes(trecho), trecho);
});
