// Correções pós-teste manual de 18/12 (grupo 1). Dados fictícios, sem rede.
import assert from "node:assert/strict";
import { test } from "node:test";
import { calcularAvisos, type EtapaAberta } from "./acompanhamento/tipos-acomp.js";
import { criarProvedorOpenRouter } from "./ia/openrouter.js";
import { dadosComClausulasDoContrato, montarBlocos, type DadosContrato } from "./pdf/modelo-contrato.js";
import type { Contrato } from "./tipos.js";

const BASE: DadosContrato = { titulo: "T", programa: "", contratada: { razaoSocial: "Novale" }, contratante: { razaoSocial: "Empresa X" }, clausulas: [], modulos: [{ n: 1, frente: "Base", abrangencia: "" }], cronograma: [], pagamentos: [], concorrentes: [], local: "Cidade" };
const contrato = (titulo: string, texto: string) => ({ titulo: "T", empresa: "Empresa X", clausulas: [{ numero: "01", titulo, texto, estado: "Aprovada" }] }) as unknown as Contrato;

test("PDF: título sem numeração dupla e lista com ';' fica em um item", () => {
  const um = dadosComClausulasDoContrato(BASE, contrato("1. OBJETO", "Inclui: cadastro; Relatórios; Painéis. Vale para todos.")).clausulas[0]!;
  assert.equal(um.titulo, "OBJETO");
  assert.deepEqual(um.itens, ["Inclui: cadastro; Relatórios; Painéis.", "Vale para todos."]);
  const linhas = dadosComClausulasDoContrato(BASE, contrato("12 meses de garantia", "São entregues:\nCadastro;\nRelatórios.\nVale para todos. Sem custo.")).clausulas[0]!;
  assert.equal(linhas.titulo, "12 meses de garantia");
  assert.deepEqual(linhas.itens, ["São entregues: Cadastro; Relatórios.", "Vale para todos.", "Sem custo."]);
});

test("PDF: linha de data da assinatura e tabelas vazias com 'A definir'", () => {
  const b = montarBlocos(BASE);
  const textos = b.flatMap((x) => (x.t === "paragrafo" ? [x.texto] : []));
  assert.ok(textos.includes("Local e data: ____________, ____ de __________ de ______"));
  assert.ok(!textos.some((t) => t.startsWith(",")));
  const tabelas = b.flatMap((x) => (x.t === "tabela" ? [x.linhas] : []));
  assert.deepEqual(tabelas, [[["1", "Base", "A definir"]], [["A definir", "A definir", "A definir", "A definir"]], [["A definir", "A definir", "A definir"]]]);
});

test("avisos mostram o nome do módulo, sem o número interno", () => {
  const e = { id: "e", contrato: "CTR-001", moduloNumero: 5, moduloNome: "Entrega do Módulo 3", nome: "Entregar", tipo: "interna", prazo: "2026-12-18", concluida: false, responsavel: null, ultimaCobranca: null } as unknown as EtapaAberta;
  assert.equal(calcularAvisos([e], Date.parse("2026-12-18"))[0]!.titulo, "Entrega do Módulo 3 · Entregar");
});

test("minuta e conversa pedem CONTRATADA e CONTRATANTE nas cláusulas", async () => {
  const sistemas: string[] = [];
  const f = (async (_u: string, init: RequestInit) => { sistemas.push(JSON.parse(String(init.body)).messages[0].content); return new Response("{}", { status: 500 }); }) as unknown as typeof fetch;
  const ia = criarProvedorOpenRouter({ chave: "falsa", modelos: ["um:free"] }, f);
  await assert.rejects(() => ia.elaborarMinuta!({ mensagem: "m" }));
  await assert.rejects(() => ia.conversar!({ mensagem: "m", titulo: "T", empresa: "E", clausulas: [], historico: [] }));
  for (const s of sistemas) assert.match(s, /use "CONTRATADA" e "CONTRATANTE"/);
  assert.equal(sistemas.length, 2);
});
