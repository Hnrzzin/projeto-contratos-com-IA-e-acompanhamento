// FUN-01 / DEP-03: nada inventado pode sair como se fosse do contrato.
import { ErroIA } from "./ia/tipos-ia.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { criarProvedorSimulado, criarServicoDados, provedorDoAmbiente } from "./ia/servico.js";
import { pdfDoContrato } from "./pdf/modelo-contrato.js";
import { montarMinuta } from "./respostas-ia.js";
import type { Contrato } from "./tipos.js";

const contrato = (pedido: string): Contrato => ({
  codigo: "CTR-009", titulo: "Contrato de teste", empresa: "Empresa a definir", responsavel: "x", etapa: "formalizacao", elaboracao: "Aprovada internamente",
  criadoEm: "01/01/2027", atualizadoEm: "01/01/2027",
  clausulas: [{ numero: "01", titulo: "Objeto", texto: "Texto.", estado: "Aprovada" }],
  mensagens: [{ papel: "usuario", autor: "x", hora: "10:00", texto: pedido }],
});
const textoDoPdf = (pdf: Buffer) => [...pdf.toString("latin1").matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => inflateSync(Buffer.from(m[1]!, "latin1")).toString("latin1")).join("\n");

test("modo simulado: sem valor, datas, parcelas, módulos ou empresa inventados", async () => {
  const { dados, fonte } = await criarServicoDados(criarProvedorSimulado()).dadosDoContrato(contrato("Quero um contrato de manutenção, 3 módulos."));
  assert.equal(fonte, "simulada");
  assert.deepEqual([dados.valorTotal, dados.modulos, dados.cronograma, dados.pagamentos, dados.local], [undefined, [], [], [], ""]);
  assert.equal(dados.contratante.razaoSocial, "Empresa a definir");
});

test("modo simulado: o que foi escrito no pedido continua valendo", async () => {
  const { dados } = await criarServicoDados(criarProvedorSimulado()).dadosDoContrato(contrato("Valor R$ 90.000,00. Representante: Ana Teste; CNPJ: 11.111.111/0001-11"));
  assert.match(dados.valorTotal!, /90\.000,00/);
  assert.equal(dados.contratante.representante, "Ana Teste");
  assert.equal(dados.contratante.cnpj, "11.111.111/0001-11");
});

test("PDF simulado leva a marca de simulação; o outro não", async () => {
  const { dados } = await criarServicoDados(criarProvedorSimulado()).dadosDoContrato(contrato("x"));
  assert.match(textoDoPdf(pdfDoContrato(dados, "CTR-009", true)), /SIMULA/);
  assert.doesNotMatch(textoDoPdf(pdfDoContrato(dados, "CTR-009")), /SIMULA/);
});

test("minuta de modelo não inventa a empresa contratante", () => {
  assert.equal(montarMinuta("Contrato com a Horizonte para manutenção").empresa, "Empresa a definir");
});

test("provedor inválido ou sem chave: o backend não sobe em silêncio com a IA simulada", () => {
  assert.throws(() => provedorDoAmbiente({ IA_PROVEDOR: "openrouter" }), /CHAVE_OPENROUTER/);
  assert.throws(() => provedorDoAmbiente({ IA_PROVEDOR: "anthropic" }), /CHAVE_ANTHROPIC/);
  assert.throws(() => provedorDoAmbiente({ IA_ANTHROPIC: "1" }), /CHAVE_ANTHROPIC/);
  assert.throws(() => provedorDoAmbiente({ IA_PROVEDOR: "openruter", CHAVE_OPENROUTER: "x" }), /IA_PROVEDOR/);
});

test("o cache de leituras tem teto: o mais antigo sai", async () => {
  let chamadas = 0;
  const servico = criarServicoDados({ nome: "openrouter", async extrairDados() { chamadas++; throw new ErroIA("falhou"); } });
  assert.equal((await servico.dadosDoContrato(contrato("x"))).fonte, "local");
  for (let i = 0; i < 101; i++) await servico.dadosDoContrato(contrato(`pedido ${i}`));
  const antes = chamadas;
  await servico.dadosDoContrato(contrato("x"));
  assert.equal(chamadas, antes + 1, "o mais antigo saiu do cache");
});
