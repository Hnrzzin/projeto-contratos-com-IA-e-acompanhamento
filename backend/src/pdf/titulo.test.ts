import assert from "node:assert/strict";
import { test } from "node:test";
import { extrairTexto } from "../documentos/extrair-texto.js";
import { gerarPdf } from "./escrever-pdf.js";
import { quebrarTitulo } from "./modelo-contrato.js";

test("título com palavra maior que a linha não perde texto", () => {
  const palavra = "A".repeat(70);
  const linhas = quebrarTitulo(`CONTRATO ${palavra} FIM`);
  assert.equal(linhas.join("").replace(/\s/g, ""), `CONTRATO${palavra}FIM`);
  assert.ok(linhas.every((l) => l.length <= 48));
});

test("símbolos fora da fonte saem por escrito, nunca como interrogação", async () => {
  const pdf = gerarPdf([{ t: "paragrafo", texto: "Prazo ≥ 30 dias e multa ≤ 2 por cento do valor mensal." }], { titulo: "T", cabecalhoEsquerda: "N", cabecalhoDireita: "D", subcabecalho: "C" });
  const { texto } = await extrairTexto(pdf, "a.pdf");
  assert.match(texto, />= 30 dias e multa <= 2/);
});
