import assert from "node:assert/strict";
import { test } from "node:test";
import { criarProvedorAnthropic } from "./anthropic.js";
import { criarProvedorSimulado, criarServicoDados, provedorDoAmbiente } from "./servico.js";
import { ErroIA, type EntradaExtracao, type EventoUso, type ProvedorIA } from "./tipos-ia.js";
import { validarDados, validarImportacao } from "./validar.js";
import { ErroDominio, type Contrato } from "../tipos.js";

const CHAVE_FALSA = "chave-de-teste-nao-real";
const ENTRADA: EntradaExtracao = { pedido: "Contrato com Empresa X, 2 módulos, R$ 10.000,00", titulo: "Contrato X", empresa: "Empresa X Ltda.", clausulas: [{ titulo: "Objeto", texto: "Texto." }] };
const BOM = {
  titulo: "Contrato X", programa: "Projeto X", contratada: { razaoSocial: "Novale" }, contratante: { razaoSocial: "Empresa X Ltda.", cnpj: "" },
  modulos: [{ frente: "Fundação", abrangencia: "Base." }, { frente: "Entrega", abrangencia: "" }],
  cronograma: [{ entrega: "Fundação", data: "10/01/2027", validacao: "5 dias úteis" }], pagamentos: [{ descricao: "Parcela 1", data: "15/01/2027", valor: "R$ 10.000,00" }], valorTotal: "R$ 10.000,00",
};

const respostaOk = (input: unknown, status = 200) => new Response(JSON.stringify({ content: [{ type: "tool_use", input }], usage: { input_tokens: 11, output_tokens: 22 } }), { status });

test("validador: aceita o formato, numera módulos, zera cláusulas e limpa campos vazios", () => {
  const d = validarDados(BOM);
  assert.equal(d.modulos.map((m) => m.n).join(), "1,2");
  assert.deepEqual(d.clausulas, []);
  assert.equal(d.contratante.cnpj, undefined);
  assert.equal(d.valorTotal, "R$ 10.000,00");
  assert.equal(validarDados({ ...BOM, contratada: {} }).contratada.razaoSocial, "NOVALE (dados da contratada a preencher)");
});

test("validador: recusa formato errado, listas grandes e textos enormes", () => {
  for (const ruim of [null, "texto", [], { ...BOM, modulos: [] }, { ...BOM, modulos: "x" }, { ...BOM, titulo: "" }, { ...BOM, titulo: "a".repeat(201) },
    { ...BOM, pagamentos: Array.from({ length: 25 }, () => ({ descricao: "p" })) }, { ...BOM, concorrentes: Array.from({ length: 11 }, () => "c") }, { ...BOM, contratante: { razaoSocial: 5 } }])
    assert.throws(() => validarDados(ruim), ErroIA);
});

test("Anthropic: pedido com chave só no cabeçalho, ferramenta obrigatória e dados validados; evento sem conteúdo", async () => {
  const eventos: EventoUso[] = [];
  let visto: { url: string; init: RequestInit } | null = null;
  const f = (async (url: string, init: RequestInit) => { visto = { url, init }; return respostaOk(BOM); }) as unknown as typeof fetch;
  const ia = criarProvedorAnthropic({ chave: CHAVE_FALSA, modelo: "claude-sonnet-5-5", registrar: (e) => eventos.push(e) }, f);
  const d = await ia.extrairDados(ENTRADA);
  assert.equal(d.valorTotal, "R$ 10.000,00");
  const corpo = JSON.parse(String(visto!.init.body));
  assert.equal(visto!.url, "https://api.anthropic.com/v1/messages");
  assert.equal((visto!.init.headers as Record<string, string>)["x-api-key"], CHAVE_FALSA);
  assert.equal(corpo.model, "claude-sonnet-5-5");
  assert.deepEqual(corpo.tool_choice, { type: "tool", name: "registrar_dados_do_contrato" });
  assert.equal(JSON.stringify(corpo).includes(CHAVE_FALSA), false, "a chave nunca vai no corpo");
  assert.match(JSON.stringify(corpo), /Empresa X Ltda/);
  assert.equal(eventos.length, 1);
  assert.deepEqual([eventos[0]!.ok, eventos[0]!.tokensEntrada, eventos[0]!.tokensSaida], [true, 11, 22]);
  assert.equal(JSON.stringify(eventos).includes("Empresa X"), false, "evento sem conteúdo do contrato");
  assert.equal(JSON.stringify(eventos).includes(CHAVE_FALSA), false);
});

test("Anthropic: documento PDF vai como bloco de documento; erros viram ErroIA sem repassar o corpo nem a chave", async () => {
  let corpo: any;
  const f1 = (async (_u: string, init: RequestInit) => { corpo = JSON.parse(String(init.body)); return respostaOk(BOM); }) as unknown as typeof fetch;
  await criarProvedorAnthropic({ chave: CHAVE_FALSA, modelo: "m" }, f1).extrairDados({ ...ENTRADA, documentos: [{ nome: "a.pdf", pdfBase64: "QUJD" }] });
  assert.equal(corpo.messages[0].content[0].type, "document");
  assert.equal(corpo.messages[0].content[0].source.media_type, "application/pdf");

  const casos: [string, typeof fetch][] = [
    ["HTTP 401", (async () => new Response(`{"erro":"${CHAVE_FALSA} segredo do corpo"}`, { status: 401 })) as unknown as typeof fetch],
    ["rede", (async () => { throw new Error(`falha com ${CHAVE_FALSA}`); }) as unknown as typeof fetch],
    ["sem ferramenta", (async () => new Response(JSON.stringify({ content: [{ type: "text", text: "oi" }] }))) as unknown as typeof fetch],
    ["formato", (async () => respostaOk({ titulo: "x" })) as unknown as typeof fetch],
    ["json quebrado", (async () => new Response("não é json")) as unknown as typeof fetch],
  ];
  for (const [nome, f] of casos) {
    const e = await criarProvedorAnthropic({ chave: CHAVE_FALSA, modelo: "m" }, f).extrairDados(ENTRADA).then(() => null, (x: Error) => x);
    assert.ok(e instanceof ErroIA, nome);
    assert.equal(e!.message.includes(CHAVE_FALSA), false, `${nome}: sem chave`);
    assert.equal(e!.message.includes("segredo do corpo"), false, `${nome}: sem corpo da resposta`);
  }
});

test("escolha do provedor: simulada por padrão; real só com IA_ANTHROPIC=1 e a chave", () => {
  assert.equal(provedorDoAmbiente({}).nome, "simulada");
  assert.equal(provedorDoAmbiente({ CHAVE_ANTHROPIC: CHAVE_FALSA }).nome, "simulada");
  assert.throws(() => provedorDoAmbiente({ IA_ANTHROPIC: "1" }), /CHAVE_ANTHROPIC/);
  assert.equal(provedorDoAmbiente({ IA_ANTHROPIC: "1", CHAVE_ANTHROPIC: CHAVE_FALSA }).nome, "anthropic");
});

const contrato = (texto = "Texto."): Contrato => ({
  codigo: "CTR-100", titulo: "Contrato X", empresa: "Empresa X Ltda.", responsavel: "R", etapa: "formalizacao", elaboracao: "Aprovada internamente", criadoEm: "", atualizadoEm: "",
  clausulas: [{ numero: "01", titulo: "Objeto", texto, estado: "Aprovada" }], mensagens: [{ papel: "usuario", autor: "R", hora: "09:00", texto: "Pedido com 2 módulos" }],
});

test("serviço: guarda o resultado (uma chamada por contrato igual), refaz se mudar e não guarda falha", async () => {
  let chamadas = 0;
  let quebrar = false;
  const ia: ProvedorIA = { nome: "anthropic", async extrairDados() { chamadas++; if (quebrar) throw new ErroIA("falhou"); return validarDados(BOM); } };
  const s = criarServicoDados(ia);
  const [a, b] = await Promise.all([s.dadosDoContrato(contrato()), s.dadosDoContrato(contrato())]);
  assert.equal(chamadas, 1, "chamadas simultâneas dividem a mesma resposta");
  assert.equal(a.fonte, "anthropic");
  assert.equal(b.dados.clausulas[0]!.titulo, "Objeto", "as cláusulas do PDF são as do sistema");
  await s.dadosDoContrato(contrato());
  assert.equal(chamadas, 1);
  await s.dadosDoContrato(contrato("Texto alterado."));
  assert.equal(chamadas, 2, "cláusula alterada pede nova extração");
  quebrar = true;
  assert.equal((await s.dadosDoContrato(contrato("Outro texto."))).fonte, "local", "falha da IA cai nos dados locais");
  quebrar = false;
  await s.dadosDoContrato(contrato("Outro texto."));
  assert.equal(chamadas, 4, "a falha não ficou guardada");
});

test("provedor simulado devolve dados no mesmo formato validado", async () => {
  const d = await criarProvedorSimulado().extrairDados(ENTRADA);
  assert.deepEqual([d.titulo, d.contratante.razaoSocial, d.modulos, d.pagamentos], [ENTRADA.titulo, ENTRADA.empresa, [], []]);
});

test("dados já extraídos: não chama a IA; depois de uma falha entrega os dados locais", async () => {
  let chamadas = 0;
  const s = criarServicoDados({ nome: "openrouter", async extrairDados() { chamadas++; throw new ErroIA("falhou"); } });
  assert.equal(await s.dadosJaExtraidos!(contrato()), null);
  assert.equal(chamadas, 0);
  await s.dadosDoContrato(contrato());
  assert.equal((await s.dadosJaExtraidos!(contrato()))!.fonte, "local");
  assert.equal(chamadas, 1);
});

test("importação: datas incoerentes geram aviso (sem recusar nem corrigir); datas coerentes não geram", () => {
  const base = { titulo: "T", empresa: "E", assinadoEm: "2026-01-10", vigenciaInicio: "2026-02-01", vigenciaFim: "2027-02-01", etapasPontuais: [{ nome: "A", data: "2026-06-01", tipo: "interna" }] };
  assert.equal(validarImportacao(base).avisos, undefined);
  const r = validarImportacao({ ...base, assinadoEm: "2026-03-01", vigenciaFim: "2040-01-01", etapasPontuais: [{ nome: "A", data: "2026-01-01", tipo: "interna" }, { nome: "B", data: "2026-06-01", tipo: "interna" }] });
  assert.equal(r.vigenciaFim, "2040-01-01"); // não corrige
  assert.equal(r.etapasPontuais?.length, 2); // não descarta
  assert.equal(r.avisos?.length, 3);
  assert.ok(r.avisos!.some((x) => /depois do início/.test(x)) && r.avisos!.some((x) => /passa de 10 anos/.test(x)) && r.avisos!.some((x) => /1 etapa com data está fora/.test(x)));
  assert.ok(validarImportacao({ ...base, vigenciaFim: "2026-02-01" }).avisos!.some((x) => /mesmo dia/.test(x)));
});

test("T-101: importação sem fim da vigência não gera aviso de coerência", () => {
  const r = validarImportacao({ titulo: "Fictício", assinadoEm: "2026-11-30", vigenciaInicio: "2026-12-01" });
  assert.equal(r.vigenciaFim, undefined);
  assert.deepEqual(r.avisos ?? [], []);
});
