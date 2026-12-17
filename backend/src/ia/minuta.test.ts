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
const MINUTA = { titulo: "Contrato de teste", empresa: "Empresa Teste Ltda.", clausulas: [{ titulo: "Objeto", texto: "Prestação de serviços [a definir]." }, { titulo: "Prazo", texto: "12 meses." }], resposta: "Montei a minuta." };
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
