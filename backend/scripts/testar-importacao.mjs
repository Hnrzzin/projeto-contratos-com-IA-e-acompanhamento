// Teste manual da leitura de contrato por IA (importação). Usa SÓ a cópia anonimizada (caminho em PDF_TESTE).
// Lê o texto no computador e manda só o texto ao provedor. Gasta 1 pedido (ou mais, se o 1º modelo falhar). Variáveis: as mesmas de testar-ia.mjs.
// Mostra só um resumo: modelo, tempo, tokens e quais campos vieram (sem valores do contrato).
import { readFileSync } from "node:fs";
import { provedorDoAmbiente } from "../dist/ia/servico.js";
import { extrairTexto } from "../dist/documentos/extrair-texto.js";

const caminho = process.env.PDF_TESTE;
if (!caminho) { console.log("Defina PDF_TESTE com o caminho de um PDF fictício ou anonimizado."); process.exit(1); }
const ia = provedorDoAmbiente(process.env, (e) => console.log("uso:", JSON.stringify(e)));
console.log("Provedor em uso:", ia.nome);
if (!ia.extrairImportacao) { console.log("Este provedor não lê importação (defina IA_PROVEDOR=openrouter e a chave)."); process.exit(1); }
const t = await extrairTexto(readFileSync(caminho), "contrato.pdf");
const texto = t.texto.slice(0, 60_000);
console.log("Texto lido localmente:", texto.length, "caracteres");
const t0 = Date.now();
try {
  const d = await ia.extrairImportacao(texto);
  const campos = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Array.isArray(v) ? `${v.length} item(ns)` : v && String(v).trim() ? "preenchido" : "em branco"]));
  console.log(`OK em ${Date.now() - t0} ms`, campos);
  if (process.env.MOSTRAR_ETAPAS && Array.isArray(d.etapas)) console.log("etapas (nome/dia/tipo):", JSON.stringify(d.etapas));
} catch (e) {
  console.log(`FALHOU em ${Date.now() - t0} ms:`, e instanceof Error ? e.message : "erro", e?.limite ? "(limite diário)" : "");
  process.exitCode = 1;
}
