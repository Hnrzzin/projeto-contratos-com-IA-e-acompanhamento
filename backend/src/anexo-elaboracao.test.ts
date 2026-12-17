import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "./app.js";
import { criarBancoSimulado } from "./banco-simulado.js";
import { gerarPdf } from "./pdf/escrever-pdf.js";

const OPC = { titulo: "T", cabecalhoEsquerda: "N", cabecalhoDireita: "D", subcabecalho: "C" };
const pdfFicticio = () => gerarPdf([{ t: "paragrafo", texto: "Contrato de manutenção preventiva e corretiva dos equipamentos da empresa fictícia, com atendimento em vinte e quatro horas." }], OPC);
const enviarAnexo = (app: ReturnType<typeof criarApp>, corpo: Buffer, nome: string) =>
  app.inject({ method: "POST", url: "/elaboracoes/anexo", headers: { "content-type": "application/octet-stream", "x-nome-arquivo": encodeURIComponent(nome) }, payload: corpo });

test("anexo da elaboração: lê o texto do PDF no computador e devolve nome, tamanho e conteúdo", async () => {
  const app = criarApp(criarBancoSimulado());
  const r = await enviarAnexo(app, pdfFicticio(), "Escopo da Empresa.pdf");
  assert.equal(r.statusCode, 200);
  const j = r.json();
  assert.equal(j.arquivo, "Escopo da Empresa.pdf");
  assert.equal(j.tipo, "pdf");
  assert.match(j.tamanho, /KB$/);
  assert.match(j.texto, /manutenção preventiva/);
  assert.equal(j.truncado, false);
});

test("anexo da elaboração: formato não aceito → 415; arquivo ilegível → 422; sem corpo → 415", async () => {
  const app = criarApp(criarBancoSimulado());
  assert.equal((await enviarAnexo(app, Buffer.from("MZ programa qualquer"), "a.exe")).statusCode, 415);
  assert.equal((await enviarAnexo(app, Buffer.from("%PDF-1.4\nlixo"), "a.pdf")).statusCode, 422);
  assert.equal((await app.inject({ method: "POST", url: "/elaboracoes/anexo", headers: { "content-type": "application/json" }, payload: {} })).statusCode, 415);
});

test("criar elaboração com anexo: o conteúdo escolhe o modelo da minuta, o anexo aparece na mensagem e a resposta o cita", async () => {
  const app = criarApp(criarBancoSimulado());
  const lido = (await enviarAnexo(app, pdfFicticio(), "escopo.pdf")).json();
  const r = await app.inject({ method: "POST", url: "/elaboracoes", payload: { mensagem: "Preciso de um contrato com base no documento.", anexo: { arquivo: lido.arquivo, tamanho: lido.tamanho, texto: lido.texto } } });
  assert.equal(r.statusCode, 201);
  const c = r.json();
  assert.equal(c.titulo, "Contrato de manutenção", "o modelo veio do conteúdo do anexo");
  assert.deepEqual(c.mensagens[0].anexo, { arquivo: "escopo.pdf", tamanho: lido.tamanho });
  assert.match(c.mensagens[1].texto, /Li o anexo "escopo\.pdf"/);
  assert.ok(!JSON.stringify(c).includes("atendimento em vinte e quatro horas"), "o texto do anexo não é guardado");
});

test("só anexo (sem texto) vale; anexo malformado ou grande demais → 422; mensagem sem anexo continua obrigatória", async () => {
  const app = criarApp(criarBancoSimulado());
  const anexo = { arquivo: "a.pdf", tamanho: "1 KB", texto: "conteúdo fictício do documento anexo" };
  const ok = await app.inject({ method: "POST", url: "/elaboracoes", payload: { anexo } });
  assert.equal(ok.statusCode, 201);
  assert.equal(ok.json().mensagens[0].texto, "Segue o documento em anexo.");
  for (const ruim of [{ ...anexo, arquivo: "" }, { ...anexo, texto: "x".repeat(30_001) }, { arquivo: "a" }, "texto"]) {
    assert.equal((await app.inject({ method: "POST", url: "/elaboracoes", payload: { mensagem: "oi", anexo: ruim } })).statusCode, 422);
  }
  assert.equal((await app.inject({ method: "POST", url: "/elaboracoes", payload: {} })).statusCode, 422);
  const cod = ok.json().codigo;
  const m = await app.inject({ method: "POST", url: `/contratos/${cod}/mensagens`, payload: { mensagem: "Veja também.", anexo } });
  assert.equal(m.statusCode, 200);
  const ult = m.json().mensagens.at(-2);
  assert.deepEqual(ult.anexo, { arquivo: "a.pdf", tamanho: "1 KB" });
});
