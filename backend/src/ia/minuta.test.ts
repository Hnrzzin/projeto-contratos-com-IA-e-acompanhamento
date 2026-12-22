import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSimulado } from "../banco-simulado.js";
import { criarProvedorOpenRouter } from "./openrouter.js";
import { criarServicoDados } from "./servico.js";
import { ErroIA, type MinutaIA, type ProvedorIA } from "./tipos-ia.js";
import type { ServicoDados } from "./servico.js";
import { validarMinuta } from "./validar.js";

// Sem rede: respostas simuladas. Dados fictícios.
const MINUTA = { titulo: "Contrato de teste", empresa: "Empresa Teste Ltda.", clausulas: [{ titulo: "Objeto", texto: "Prestação de serviços [a definir]." }, { titulo: "Prazo", texto: "12 meses; foro de Cidade Teste." }], resposta: "Montei a minuta." };
const comTool = (input: unknown) => new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { name: "x", arguments: JSON.stringify(input) } }] } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), { status: 200 });

test("validarMinuta: aceita minuta boa, recusa sem cláusulas ou título", () => {
  assert.equal(validarMinuta(MINUTA).clausulas.length, 2);
  assert.equal(validarMinuta({ ...MINUTA, empresa: undefined }).empresa, "Empresa a definir");
  assert.throws(() => validarMinuta({ ...MINUTA, clausulas: [] }), ErroIA);
  assert.throws(() => validarMinuta({ ...MINUTA, titulo: "" }), ErroIA);
  assert.throws(() => validarMinuta({ ...MINUTA, clausulas: Array.from({ length: 9 }, () => MINUTA.clausulas[0]) }), ErroIA);
});

test("OpenRouter: elaborarMinuta usa a ferramenta registrar_minuta e manda o anexo entre marcas, sem arquivo", async () => {
  const corpos: string[] = [];
  const f = (async (_u: string, init: RequestInit) => { corpos.push(String(init.body)); return comTool(MINUTA); }) as unknown as typeof fetch;
  const ia = criarProvedorOpenRouter({ chave: "chave-falsa", modelos: ["m/um:free"] }, f);
  const m = await ia.elaborarMinuta!({ mensagem: "Preciso de um contrato", anexo: "TEXTO-DO-ANEXO" });
  assert.equal(m.clausulas.length, 2);
  const c = JSON.parse(corpos[0]!);
  assert.equal(c.tool_choice.function.name, "registrar_minuta");
  assert.equal(c.plugins, undefined);
  assert.match(JSON.stringify(c.messages), /INICIO DO ANEXO/);
});

const servicoCom = (elaborar: () => Promise<MinutaIA>): ServicoDados => criarServicoDados({ nome: "openrouter", extrairDados: async () => { throw new Error("x"); }, elaborarMinuta: elaborar } as ProvedorIA);

test("POST /elaboracoes com IA: cláusulas da IA entram como Pendente e a resposta da IA aparece", async () => {
  const app = criarApp(criarBancoSimulado(), false, undefined, undefined, undefined, undefined, undefined, servicoCom(async () => MINUTA));
  const r = await app.inject({ method: "POST", url: "/elaboracoes", payload: { mensagem: "Quero um contrato" } });
  assert.equal(r.statusCode, 201);
  const c = r.json();
  assert.equal(c.titulo, "Contrato de teste");
  assert.deepEqual(c.clausulas.map((x: { estado: string; numero: string }) => [x.numero, x.estado]), [["01", "Pendente"], ["02", "Pendente"]]);
  assert.equal(c.mensagens[1].texto, "Montei a minuta.");
});

test("POST /elaboracoes com IA que falha ou esgota o limite: volta ao modelo simulado e avisa", async () => {
  for (const erro of [new ErroIA("falhou"), new ErroIA("limite", true)]) {
    const app = criarApp(criarBancoSimulado(), false, undefined, undefined, undefined, undefined, undefined, servicoCom(async () => { throw erro; }));
    const r = await app.inject({ method: "POST", url: "/elaboracoes", payload: { mensagem: "Preciso de um contrato de fornecimento" } });
    assert.equal(r.statusCode, 201);
    const c = r.json();
    assert.equal(c.titulo, "Contrato de fornecimento");
    assert.match(c.mensagens[1].texto, /modelo de minuta simulado/);
  }
});

test("POST /elaboracoes sem IA ligada: continua simulado, sem aviso de falha; mensagens seguintes seguem prontas", async () => {
  const app = criarApp(criarBancoSimulado());
  const r = await app.inject({ method: "POST", url: "/elaboracoes", payload: { mensagem: "Contrato de manutenção" } });
  const c = r.json();
  assert.doesNotMatch(c.mensagens[1].texto, /A IA não respondeu/);
  const r2 = await app.inject({ method: "POST", url: `/contratos/${c.codigo}/mensagens`, payload: { mensagem: "Mais um dado" } });
  assert.equal(r2.statusCode, 200);
});

// ---- Conversa (mensagens depois da primeira minuta) ----
import { validarConversa } from "./validar.js";
import type { EntradaConversa, RespostaConversa } from "./tipos-ia.js";

const servicoConversa = (conversar: (e: EntradaConversa) => Promise<RespostaConversa>): ServicoDados =>
  criarServicoDados({ nome: "openrouter", extrairDados: async () => { throw new Error("x"); }, conversar } as ProvedorIA);

test("validarConversa: exige resposta; descarta alteração inválida", () => {
  const v = validarConversa({ resposta: "Ok", alteracoes: [{ numero: "2", texto: "Novo texto." }, { numero: "abc", texto: "x" }, { numero: "03", texto: "" }] });
  assert.deepEqual(v.alteracoes, [{ numero: "02", texto: "Novo texto." }]);
  assert.throws(() => validarConversa({ alteracoes: [] }), ErroIA);
});

test("OpenRouter: conversar usa responder_e_ajustar e manda as cláusulas atuais", async () => {
  const corpos: string[] = [];
  const f = (async (_u: string, init: RequestInit) => { corpos.push(String(init.body)); return comTool({ resposta: "Feito.", alteracoes: [] }); }) as unknown as typeof fetch;
  const ia = criarProvedorOpenRouter({ chave: "chave-falsa", modelos: ["m/um:free"] }, f);
  const r = await ia.conversar!({ mensagem: "Mude o prazo", titulo: "T", empresa: "E", clausulas: [{ numero: "01", titulo: "Objeto", texto: "TEXTO-ATUAL", estado: "Pendente" }], historico: [] });
  assert.equal(r.resposta, "Feito.");
  const c = JSON.parse(corpos[0]!);
  assert.equal(c.tool_choice.function.name, "responder_e_ajustar");
  assert.match(JSON.stringify(c.messages), /TEXTO-ATUAL/);
});

test("POST mensagens com IA: altera cláusula pendente, ignora aprovada, mostra aviso", async () => {
  const banco = criarBancoSimulado();
  const app = criarApp(banco, false, undefined, undefined, undefined, undefined, undefined, servicoConversa(async () => ({ resposta: "Ajustei.", alteracoes: [{ numero: "01", texto: "Objeto novo." }, { numero: "02", texto: "Prazo novo." }] })));
  const novo = await banco.criarContrato({ titulo: "T", empresa: "E", responsavel: "R", etapa: "contexto", elaboracao: "Em andamento", mensagens: [], clausulas: [
    { numero: "01", titulo: "Objeto", texto: "Objeto antigo.", estado: "Pendente" },
    { numero: "02", titulo: "Prazo", texto: "Prazo antigo.", estado: "Aprovada" },
  ] });
  const r = await app.inject({ method: "POST", url: `/contratos/${novo.codigo}/mensagens`, payload: { mensagem: "Ajuste as cláusulas" } });
  assert.equal(r.statusCode, 200);
  const c = r.json();
  assert.equal(c.clausulas[0].texto, "Objeto novo.");
  assert.equal(c.clausulas[0].estado, "Pendente");
  assert.equal(c.clausulas[1].texto, "Prazo antigo.");
  assert.match(c.mensagens.at(-1).texto, /Ajustei\. \(Reescrevi a cláusula 01 /);
});

test("POST mensagens com IA que falha: resposta pronta com aviso, cláusulas intactas", async () => {
  const banco = criarBancoSimulado();
  const app = criarApp(banco, false, undefined, undefined, undefined, undefined, undefined, servicoConversa(async () => { throw new ErroIA("limite", true); }));
  const novo = await banco.criarContrato({ titulo: "T", empresa: "E", responsavel: "R", etapa: "contexto", elaboracao: "Em andamento", mensagens: [], clausulas: [{ numero: "01", titulo: "Objeto", texto: "Objeto antigo.", estado: "Pendente" }] });
  const r = await app.inject({ method: "POST", url: `/contratos/${novo.codigo}/mensagens`, payload: { mensagem: "Oi" } });
  assert.equal(r.statusCode, 200);
  assert.match(r.json().mensagens.at(-1).texto, /A IA não respondeu agora/);
  assert.equal(r.json().clausulas[0].texto, "Objeto antigo.");
});

// ---- Importação: etapas com data ----
import { validarImportacao } from "./validar.js";

test("validarImportacao: etapas pontuais válidas entram; data inválida ou tipo inválido são descartados", () => {
  const v = validarImportacao({ titulo: "T", etapasPontuais: [
    { nome: "Entrega 1", data: "2026-12-20", tipo: "interna", modulo: "Módulo 1" },
    { nome: "Ruim", data: "20 de dezembro", tipo: "interna" }, // DD/MM/AAAA passou a ser aceito
    { nome: "Ruim 2", data: "2026-12-21", tipo: "talvez" },
  ] });
  assert.deepEqual(v.etapasPontuais, [{ nome: "Entrega 1", data: "2026-12-20", tipo: "interna", modulo: "Módulo 1" }]);
});
