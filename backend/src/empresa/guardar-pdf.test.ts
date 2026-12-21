import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarPdf } from "../pdf/escrever-pdf.js";
import { guardarPdf, pareceUmPdf, RecusadoPeloBanco, registrarVersao, type Rest } from "./guardar-pdf.js";
import type { Armazenamento } from "./tipos-empresa.js";

function arquivosFalsos() {
  const arquivos = new Map<string, Buffer>();
  const arm: Armazenamento = {
    async linkTemporario() { return ""; },
    async enviar(c, b) { if (arquivos.has(c)) throw new Error("já existe"); arquivos.set(c, b); },
    async remover(c) { arquivos.delete(c); },
  };
  return { arquivos, arm };
}

/** Banco falso com a mesma unicidade do Postgres: um documento por tipo e uma versão por número. */
function bancoFalso() {
  const docs: { id: string; versoes: number[] }[] = [];
  const rest: Rest = async (caminho, init) => {
    await new Promise((ok) => setImmediate(ok)); // intercala os pedidos simultâneos
    if (!init) return Response.json(docs.slice(0, 1).map((d) => ({ id: d.id, documento_versoes: d.versoes.map((versao) => ({ versao })) })));
    const corpo = JSON.parse(String(init.body));
    if (caminho === "/documentos") {
      if (docs.length) return new Response(null, { status: 409 });
      docs.push({ id: "d1", versoes: [] });
      return Response.json([{ id: "d1" }], { status: 201 });
    }
    if (docs[0]!.versoes.includes(corpo.versao)) return new Response(null, { status: 409 });
    docs[0]!.versoes.push(corpo.versao);
    return new Response(null, { status: 201 });
  };
  return { docs, rest };
}

test("envios simultâneos: os dois arquivos ficam, com versões diferentes", async () => {
  const { arquivos, arm } = arquivosFalsos();
  const { rest } = bancoFalso();
  const enviar = () => guardarPdf(arm, "c1/contrato", Buffer.from("%PDF-x"), (caminho, hash) => registrarVersao(rest, "c1", "contrato_pdf", caminho, hash, "a.pdf"));
  const versoes = await Promise.all([enviar(), enviar(), enviar()]);
  assert.deepEqual(versoes.sort(), [1, 2, 3]);
  assert.equal(arquivos.size, 3);
});

test("registro recusado apaga só o próprio arquivo; resposta incerta não apaga nada", async () => {
  const { arquivos, arm } = arquivosFalsos();
  arquivos.set("c1/contrato/alheio.pdf", Buffer.from("%PDF-"));
  await assert.rejects(() => guardarPdf(arm, "c1/contrato", Buffer.from("%PDF-x"), async () => { throw new RecusadoPeloBanco("não"); }));
  assert.deepEqual([...arquivos.keys()], ["c1/contrato/alheio.pdf"]);
  await assert.rejects(() => guardarPdf(arm, "c1/contrato", Buffer.from("%PDF-x"), async () => { throw new Error("tempo esgotado"); }));
  assert.equal(arquivos.size, 2, "o banco pode ter gravado: o arquivo não é apagado");
});

test("falha do Postgres 4xx é recusa; 5xx é incerta", async () => {
  const com = (status: number): Rest => async (_c, init) => (init ? new Response(null, { status }) : Response.json([{ id: "d1", documento_versoes: [] }]));
  await assert.rejects(() => registrarVersao(com(400), "c1", "assinado", "p", "h", "n"), RecusadoPeloBanco);
  await assert.rejects(() => registrarVersao(com(500), "c1", "assinado", "p", "h", "n"), (e: unknown) => e instanceof Error && !(e instanceof RecusadoPeloBanco));
});

test("pareceUmPdf: aceita PDF gerado pelo sistema e com lixo curto no fim; recusa cabeçalho errado, arquivo cortado e vazio", () => {
  const pdf = gerarPdf([{ t: "paragrafo", texto: "Contrato fictício de teste." }], { titulo: "T", cabecalhoEsquerda: "N", cabecalhoDireita: "D", subcabecalho: "C" });
  assert.equal(pareceUmPdf(pdf), true);
  assert.equal(pareceUmPdf(Buffer.concat([pdf, Buffer.from("\n".repeat(500))])), true);
  assert.equal(pareceUmPdf(pdf.subarray(0, pdf.length - 200)), false, "cortado, sem %%EOF");
  assert.equal(pareceUmPdf(Buffer.from("%PDF-1.4 e nada mais")), false);
  assert.equal(pareceUmPdf(Buffer.from("MZ executavel %%EOF")), false);
  assert.equal(pareceUmPdf(Buffer.alloc(0)), false);
});
