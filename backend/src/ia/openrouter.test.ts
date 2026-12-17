import assert from "node:assert/strict";
import { test } from "node:test";
import { criarProvedorOpenRouter, jsonDoTexto, MODELOS_OPENROUTER_PADRAO } from "./openrouter.js";
import { criarProvedorSimulado, criarServicoDados, provedorDoAmbiente } from "./servico.js";
import { ErroIA, type EntradaExtracao, type EventoUso } from "./tipos-ia.js";
import { ErroDominio, type Contrato } from "../tipos.js";
import { gerarPdf } from "../pdf/escrever-pdf.js";

// Respostas gravadas/simuladas: nenhuma chamada de rede. Dados fictícios.
const CHAVE_FALSA = "chave-de-teste-nao-real";
const M1 = "modelo/um:free", M2 = "modelo/dois:free";
const ENTRADA: EntradaExtracao = { pedido: "Pedido fictício confidencial XYZ", titulo: "Contrato X", empresa: "Empresa X Ltda.", clausulas: [{ titulo: "Objeto", texto: "Texto secreto da cláusula." }] };
const BOM = {
  titulo: "Contrato X", programa: "Projeto X", contratada: { razaoSocial: "Novale" }, contratante: { razaoSocial: "Empresa X Ltda." },
  modulos: [{ frente: "Fundação", abrangencia: "Base." }],
  cronograma: [{ entrega: "Fundação", data: "10/01/2027", validacao: "5 dias" }], pagamentos: [{ descricao: "Parcela 1", data: "15/01/2027", valor: "R$ 10.000,00" }], valorTotal: "R$ 10.000,00",
};
const comTool = (input: unknown) => new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { name: "x", arguments: JSON.stringify(input) } }] } }], usage: { prompt_tokens: 11, completion_tokens: 22 } }), { status: 200 });
const comTexto = (t: string) => new Response(JSON.stringify({ choices: [{ message: { content: t } }], usage: { prompt_tokens: 5, completion_tokens: 6 } }), { status: 200 });
const http = (status: number) => new Response(JSON.stringify({ error: { message: "CORPO-DE-ERRO-SECRETO" } }), { status });

function montar(respostas: Array<Response | Error>, extra: Partial<Parameters<typeof criarProvedorOpenRouter>[0]> = {}) {
  const eventos: EventoUso[] = [];
  const chamadas: Array<{ url: string; init: RequestInit }> = [];
  const f = (async (url: string, init: RequestInit) => {
    chamadas.push({ url, init });
    const r = respostas.shift();
    if (!r) throw new Error("sem resposta gravada");
    if (r instanceof Error) throw r;
    return r;
  }) as unknown as typeof fetch;
  const ia = criarProvedorOpenRouter({ chave: CHAVE_FALSA, modelos: [M1, M2], registrar: (e) => eventos.push(e), ...extra }, f);
  return { ia, eventos, chamadas };
}

test("OpenRouter: pedido no formato OpenAI, chave só no cabeçalho, ferramenta obrigatória, dados validados", async () => {
  const { ia, eventos, chamadas } = montar([comTool(BOM)]);
  const d = await ia.extrairDados(ENTRADA);
  assert.equal(d.valorTotal, "R$ 10.000,00");
  const c = chamadas[0]!;
  assert.equal(c.url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal((c.init.headers as Record<string, string>).Authorization, `Bearer ${CHAVE_FALSA}`);
  const corpo = JSON.parse(String(c.init.body));
  assert.equal(corpo.model, M1);
  assert.equal(corpo.tool_choice.function.name, "registrar_dados_do_contrato");
  assert.equal(corpo.tools[0].type, "function");
  assert.equal(corpo.messages[0].role, "system");
  assert.ok(!String(c.init.body).includes(CHAVE_FALSA), "chave fora do corpo");
  assert.equal(corpo.plugins, undefined, "sem PDF, sem plugin");
  assert.equal(eventos.length, 1);
  assert.deepEqual({ ok: eventos[0]!.ok, modelo: eventos[0]!.modelo, tokensEntrada: eventos[0]!.tokensEntrada, tokensSaida: eventos[0]!.tokensSaida, provedor: eventos[0]!.provedor }, { ok: true, modelo: M1, tokensEntrada: 11, tokensSaida: 22, provedor: "openrouter" });
});

test("OpenRouter: PDF vai no formato de arquivo, com nome genérico e leitura gratuita de texto", async () => {
  const { ia, chamadas } = montar([comTool(BOM)]);
  await ia.extrairDados({ ...ENTRADA, documentos: [{ nome: "Contrato da Empresa Real.pdf", pdfBase64: "JVBERi0=" }] });
  const corpo = JSON.parse(String(chamadas[0]!.init.body));
  const parte = corpo.messages[1].content[0];
  assert.equal(parte.type, "file");
  assert.equal(parte.file.filename, "documento-1.pdf");
  assert.equal(parte.file.file_data, "data:application/pdf;base64,JVBERi0=");
  assert.deepEqual(corpo.plugins, [{ id: "file-parser", pdf: { engine: "pdf-text" } }]);
  assert.ok(!String(chamadas[0]!.init.body).includes("Empresa Real"));
});

test("OpenRouter: sem ferramenta, aceita JSON no texto (inclusive com cerca de código)", async () => {
  const { ia } = montar([comTexto("```json\n" + JSON.stringify(BOM) + "\n```")]);
  assert.equal((await ia.extrairDados(ENTRADA)).titulo, "Contrato X");
  assert.deepEqual(jsonDoTexto('Aqui está: {"a":1} fim'), { a: 1 });
  assert.throws(() => jsonDoTexto("sem json"), ErroIA);
});

test("OpenRouter: se o 1º modelo não existe (404), erra no formato, dá 5xx, cai por tempo ou devolve erro no corpo, usa o próximo", async () => {
  for (const ruim of [http(404), http(500), http(400), comTexto("não é json"), comTool({ titulo: "" }), new Error("timeout"), new Response(JSON.stringify({ error: { code: 502 } }), { status: 200 })]) {
    const { ia, eventos, chamadas } = montar([ruim, comTool(BOM)]);
    assert.equal((await ia.extrairDados(ENTRADA)).titulo, "Contrato X");
    assert.equal(chamadas.length, 2);
    assert.deepEqual(eventos.map((e) => [e.modelo, e.ok]), [[M1, false], [M2, true]]);
  }
});

test("OpenRouter: 429 em um modelo passa ao próximo; 429 em todos vira erro de limite (sem laço de repetição)", async () => {
  const um = montar([http(429), comTool(BOM)]);
  assert.equal((await um.ia.extrairDados(ENTRADA)).titulo, "Contrato X");
  const todos = montar([http(429), http(429)]);
  await assert.rejects(() => todos.ia.extrairDados(ENTRADA), (e: unknown) => e instanceof ErroIA && e.limite === true);
  assert.equal(todos.chamadas.length, 2, "uma tentativa por modelo");
  const misto = montar([http(429), http(500)]);
  await assert.rejects(() => misto.ia.extrairDados(ENTRADA), (e: unknown) => e instanceof ErroIA && e.limite === false);
});

test("OpenRouter: chave inválida ou sem saldo para na hora (não tenta outro modelo) e não repassa o corpo do erro", async () => {
  for (const s of [401, 402, 403]) {
    const { ia, chamadas, eventos } = montar([http(s), comTool(BOM)]);
    await assert.rejects(() => ia.extrairDados(ENTRADA), (e: unknown) => e instanceof ErroIA && !e.message.includes("SECRETO") && !e.limite);
    assert.equal(chamadas.length, 1);
    assert.equal(eventos.length, 1);
  }
});

test("OpenRouter: contador diário bloqueia sem chamar a rede, reinicia no dia seguinte", async () => {
  let agora = Date.parse("2026-12-17T10:00:00Z");
  const { ia, chamadas } = montar([comTool(BOM), comTool(BOM), comTool(BOM)], { limiteDiario: 2, agora: () => agora });
  await ia.extrairDados(ENTRADA);
  await ia.extrairDados(ENTRADA);
  await assert.rejects(() => ia.extrairDados(ENTRADA), (e: unknown) => e instanceof ErroIA && e.limite === true);
  assert.equal(chamadas.length, 2, "o 3º pedido nem saiu");
  agora = Date.parse("2026-12-18T00:30:00Z");
  assert.equal((await ia.extrairDados(ENTRADA)).titulo, "Contrato X");
  assert.equal(chamadas.length, 3);
});

test("OpenRouter: eventos de uso não carregam conteúdo, chave nem corpo de erro", async () => {
  const { ia, eventos } = montar([http(500), comTool(BOM)]);
  await ia.extrairDados(ENTRADA);
  const texto = JSON.stringify(eventos);
  for (const proibido of [CHAVE_FALSA, "confidencial", "secreto", "SECRETO", "Empresa X"]) assert.ok(!texto.includes(proibido), proibido);
  assert.deepEqual(Object.keys(eventos[1]!).sort(), ["funcao", "modelo", "ms", "ok", "provedor", "tokensEntrada", "tokensSaida"]);
});

test("serviço: limite esgotado vira 429 com mensagem clara; outra falha vira 502 genérico; falha não fica em cache", async () => {
  const c = { codigo: "CTR-1", titulo: "T", empresa: "E", clausulas: [], mensagens: [{ papel: "usuario", texto: "pedido" }] } as unknown as Contrato;
  const s1 = criarServicoDados(montar([http(429), http(429)]).ia);
  await assert.rejects(() => s1.dadosDoContrato(c), (e: unknown) => e instanceof ErroDominio && e.status === 429 && /limite diário/.test(e.message));
  const s2 = criarServicoDados(montar([http(500), http(500)]).ia);
  await assert.rejects(() => s2.dadosDoContrato(c), (e: unknown) => e instanceof ErroDominio && e.status === 502 && !e.message.includes("SECRETO"));
  const m = montar([comTool(BOM)]);
  const s3 = criarServicoDados(m.ia);
  await s3.dadosDoContrato(c);
  await s3.dadosDoContrato(c);
  assert.equal(m.chamadas.length, 1, "mesmo pedido reaproveita o cache");
});

test("ambiente: padrão simulada; IA_PROVEDOR escolhe; sem chave volta à simulada; compatível com IA_ANTHROPIC", () => {
  assert.equal(provedorDoAmbiente({}).nome, "simulada");
  assert.equal(provedorDoAmbiente({ IA_PROVEDOR: "openrouter" }).nome, "simulada", "sem chave");
  assert.equal(provedorDoAmbiente({ IA_PROVEDOR: "openrouter", CHAVE_OPENROUTER: CHAVE_FALSA }).nome, "openrouter");
  assert.equal(provedorDoAmbiente({ IA_PROVEDOR: "OpenRouter", CHAVE_OPENROUTER: CHAVE_FALSA, IA_ANTHROPIC: "1", CHAVE_ANTHROPIC: "x" }).nome, "openrouter", "IA_PROVEDOR tem prioridade");
  assert.equal(provedorDoAmbiente({ IA_ANTHROPIC: "1", CHAVE_ANTHROPIC: "x" }).nome, "anthropic");
  assert.equal(provedorDoAmbiente({ IA_PROVEDOR: "anthropic", CHAVE_ANTHROPIC: "x" }).nome, "anthropic");
  assert.equal(provedorDoAmbiente({ IA_PROVEDOR: "simulada", IA_ANTHROPIC: "1", CHAVE_ANTHROPIC: "x" }).nome, "simulada");
  assert.equal(criarProvedorSimulado().nome, "simulada");
  assert.deepEqual([...MODELOS_OPENROUTER_PADRAO], ["nvidia/nemotron-3.5-super-vl:free", "nvidia/nemotron-3-ultra-550b-a55b:free"]);
});

test("ambiente: lista de modelos e limite vêm das variáveis, na ordem informada", async () => {
  const chamados: string[] = [];
  const antigo = globalThis.fetch;
  globalThis.fetch = (async (_u: string, init: RequestInit) => { chamados.push(JSON.parse(String(init.body)).model); return http(404); }) as unknown as typeof fetch;
  try {
    const ia = provedorDoAmbiente({ IA_PROVEDOR: "openrouter", CHAVE_OPENROUTER: CHAVE_FALSA, MODELOS_OPENROUTER: " a/b:free , c/d:free ", LIMITE_DIARIO_OPENROUTER: "1" });
    await assert.rejects(() => ia.extrairDados(ENTRADA));
    assert.deepEqual(chamados, ["a/b:free"], "limite 1: só a primeira tentativa sai");
  } finally {
    globalThis.fetch = antigo;
  }
});

// ---- Função (a): dados básicos a partir do PDF (item E aprovado) ----
const BASICOS = { titulo: "Contrato Y", empresa: "Empresa Y Ltda.", codigoReferencia: "Y-1", assinadoEm: "2026-11-30", vigenciaInicio: "2026-12-01", vigenciaFim: "2027-05-31", etapas: [{ nome: "Relatório", dia: 3, tipo: "interna" }, { nome: "Pagamento", dia: 15, tipo: "externa" }] };

test("importação por IA: só o TEXTO vai ao provedor (sem arquivo nem plugin), ferramenta de dados básicos e resultado validado", async () => {
  const { ia, chamadas, eventos } = montar([comTool(BASICOS)]);
  const d = await ia.extrairImportacao!("Texto fictício do contrato assinado, com vigência e partes.");
  assert.deepEqual(d, BASICOS);
  const corpo = JSON.parse(String(chamadas[0]!.init.body));
  assert.equal(corpo.tool_choice.function.name, "registrar_dados_basicos");
  assert.equal(corpo.plugins, undefined);
  assert.ok(!String(chamadas[0]!.init.body).includes('"type":"file"'));
  assert.match(corpo.messages[1].content[0].text, /Texto fictício do contrato/);
  assert.match(corpo.messages[0].content, /NÃO extraia nem repita valores/);
  assert.equal(eventos[0]!.funcao, "extrair_importacao");
  assert.ok(!JSON.stringify(eventos).includes("Texto fictício"));
});

test("importação por IA: campos inválidos são descartados (ficam em branco), nada é inventado; sem nada reconhecido falha e tenta o próximo modelo", async () => {
  const ruim = { titulo: "", empresa: 5, assinadoEm: "30/11/2026", vigenciaInicio: "2027-06-01", vigenciaFim: "2027-01-01", etapas: [{ nome: "A", dia: 29, tipo: "interna" }, { nome: "B", dia: 10, tipo: "outra" }, { nome: "C", dia: 10, tipo: "externa" }] };
  const { ia } = montar([comTool(ruim)]);
  assert.deepEqual(await ia.extrairImportacao!("x"), { etapas: [{ nome: "C", dia: 10, tipo: "externa" }] });
  const vazio = montar([comTool({ nada: 1 }), comTool(BASICOS)]);
  assert.equal((await vazio.ia.extrairImportacao!("x")).titulo, "Contrato Y");
  assert.equal(vazio.chamadas.length, 2);
});

test("importação por IA: limite diário compartilhado e erros claros pelo serviço (429, 502, 409 sem leitura de PDF)", async () => {
  const pdf = gerarPdf([{ t: "paragrafo", texto: "Contrato fictício de teste com vigência de doze meses e partes identificadas." }], { titulo: "T", cabecalhoEsquerda: "N", cabecalhoDireita: "D", subcabecalho: "C" });
  await assert.rejects(() => criarServicoDados(montar([http(429), http(429)]).ia).sugerirImportacao!(pdf), (e: unknown) => e instanceof ErroDominio && e.status === 429 && /limite diário/.test(e.message));
  await assert.rejects(() => criarServicoDados(montar([http(500), http(500)]).ia).sugerirImportacao!(pdf), (e: unknown) => e instanceof ErroDominio && e.status === 502 && !e.message.includes("SECRETO"));
  await assert.rejects(() => criarServicoDados(criarProvedorSimulado()).sugerirImportacao!(pdf), (e: unknown) => e instanceof ErroDominio && e.status === 409);
  const m = montar([comTool(BASICOS)]);
  const s = criarServicoDados(m.ia);
  await s.sugerirImportacao!(pdf);
  await s.sugerirImportacao!(pdf);
  assert.equal(m.chamadas.length, 1, "o mesmo PDF reaproveita o resultado");
});
