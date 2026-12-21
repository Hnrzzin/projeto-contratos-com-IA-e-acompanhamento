// T-079 (D-114): uma recorrente por vez; a repetição entra 3 dias antes do prazo (decisão do usuário, 21/12/2026).
import assert from "node:assert/strict";
import { test } from "node:test";
import { criarRepositorioGestao } from "../gestao/supabase-gestao.js";
import { calcularAvisos, repeticaoJaAparece, type EtapaAberta } from "./tipos-acomp.js";

const HOJE = Date.parse("2026-12-21T15:00:00Z");
const rec = (prazo: string, concluida = false) => ({ recorrencia: "mensal" as const, concluida, prazo });

test("repeticaoJaAparece: pontual e concluída sempre; recorrente só a partir de 3 dias antes; vencida segue visível", () => {
  assert.equal(repeticaoJaAparece({ recorrencia: "nenhuma", concluida: false, prazo: "2027-12-31" }, HOJE), true);
  assert.equal(repeticaoJaAparece(rec("2027-01-10", true), HOJE), true);
  assert.equal(repeticaoJaAparece(rec("2026-12-24"), HOJE), true, "faltam exatamente 3 dias");
  assert.equal(repeticaoJaAparece(rec("2026-12-25"), HOJE), false, "faltam 4 dias");
  assert.equal(repeticaoJaAparece(rec("2027-01-10"), HOJE), false);
  assert.equal(repeticaoJaAparece(rec("2026-11-10"), HOJE), true, "vencida e aberta continua aparecendo");
  assert.equal(repeticaoJaAparece({ recorrencia: "mensal", concluida: false, prazo: null }, HOJE), true);
});

test("com a de novembro vencida: aparecem a vencida e a de janeiro só quando chega a janela; nunca várias futuras", () => {
  const serie = ["2026-11-28", "2026-12-28", "2027-01-28", "2027-02-28", "2027-03-28"].map((p) => rec(p));
  const visiveis = (agoraMs: number) => serie.filter((e) => repeticaoJaAparece(e, agoraMs)).map((e) => e.prazo);
  // 21/12: a de novembro (vencida) e a de dezembro (faltam 7 dias) — dezembro ainda fora da janela
  assert.deepEqual(visiveis(HOJE), ["2026-11-28"]);
  // 25/12: entra a de dezembro (faltam 3 dias); a vencida de novembro segue
  assert.deepEqual(visiveis(Date.parse("2026-12-25T12:00:00Z")), ["2026-11-28", "2026-12-28"]);
  // 25/01: dezembro e novembro vencidas, janeiro entra; fevereiro e março ficam de fora
  assert.deepEqual(visiveis(Date.parse("2027-01-25T12:00:00Z")), ["2026-11-28", "2026-12-28", "2027-01-28"]);
  // Nunca mais de uma futura (prazo depois de hoje) visível ao mesmo tempo
  for (const dia of ["2026-12-21", "2026-12-26", "2027-01-26", "2027-02-27"]) {
    const ms = Date.parse(`${dia}T12:00:00Z`);
    const futuras = serie.filter((e) => repeticaoJaAparece(e, ms) && Date.parse(e.prazo) > ms);
    assert.ok(futuras.length <= 1, `${dia}: ${futuras.length} futuras`);
  }
});

test("a cadência de avisos não muda: filtrar as repetições não altera nenhum aviso (D-77)", () => {
  const base = { moduloNumero: 9, moduloNome: "Etapas recorrentes", nome: "Resumo", tipo: "interna", recorrencia: "mensal", serieId: "s1", concluida: false, responsavel: null, ultimaCobranca: null, contrato: "CTR-002" } as const;
  const todas: EtapaAberta[] = ["2026-11-28", "2026-12-24", "2026-12-25", "2027-01-28", "2027-02-28"].map((prazo, i) => ({ ...base, id: `e${i}`, prazo }));
  const completo = calcularAvisos(todas, HOJE);
  const filtrado = calcularAvisos(todas.filter((e) => repeticaoJaAparece(e, HOJE)), HOJE);
  assert.deepEqual(filtrado, completo);
  assert.deepEqual(completo.map((a) => a.prazo), ["2026-12-24"]); // sino: 28/11 está há 23 dias e passou dos 3 dias (melhoria 4; D-139 mantém)
  // "Hoje" do ADM (D-139): sem corte, volta a expectativa original, e filtrar as repetições continua sem mudar nada.
  const hojeCompleto = calcularAvisos(todas, HOJE, true);
  assert.deepEqual(calcularAvisos(todas.filter((e) => repeticaoJaAparece(e, HOJE)), HOJE, true), hojeCompleto);
  assert.deepEqual(hojeCompleto.map((a) => a.prazo), ["2026-11-28", "2026-12-24"]);
});

// Repositório do Postgres com `fetch` simulado: a lista do funcionário e a do ADM escondem repetição que não chegou, sem apagar nada.
function bancoSimulado() {
  const modulo = { numero: 9, nome: "Etapas recorrentes", contratos: { codigo: "CTR-002", origem_codigo: null } };
  const e = (id: string, prazo: string, recorrencia: string, concluida = false) => ({ id, nome: `Etapa ${id}`, prazo, criterio_aceite: null, concluida, concluida_em: concluida ? "2026-12-20T10:00:00Z" : null, recorrencia, modulos: modulo });
  const linhas = [e("v", "2026-11-28", "mensal"), e("d", "2026-12-24", "mensal"), e("j", "2027-01-28", "mensal"), e("f", "2027-02-28", "mensal"), e("p", "2027-02-01", "nenhuma"), e("c", "2027-01-05", "mensal", true)];
  const chamadas: string[] = [];
  const f = (async (url: string) => {
    chamadas.push(url);
    const u = new URL(url);
    if (u.pathname.endsWith("/atribuicoes")) {
      return new Response(JSON.stringify(linhas.map((l) => ({ etapas: l, funcionarios: { nome: "Ana" } }))), { status: 200 });
    }
    return new Response("[]", { status: 200 }); // etapas só com nome (importadas): nenhuma
  }) as unknown as typeof fetch;
  return { repo: criarRepositorioGestao({ url: "https://x.invalid", chavePublica: "p", chaveServico: "s" }, f), chamadas };
}

test("funcionário: vê vencida, a repetição dentro da janela, a pontual e a concluída; não vê as futuras", async () => {
  const { repo } = bancoSimulado();
  const l = await repo.etapasDoFuncionario("f1", undefined, HOJE);
  assert.deepEqual(l.map((x) => x.id).sort(), ["c", "d", "p", "v"]);
  // sem `agoraMs` (compatibilidade): nada é escondido
  assert.equal((await repo.etapasDoFuncionario("f1")).length, 6);
});

test("ADM (Demandas): mesma regra; a linha das futuras segue no banco (só não é listada)", async () => {
  const { repo, chamadas } = bancoSimulado();
  const l = await repo.acompanhamento(HOJE);
  assert.deepEqual(l.map((x) => x.id).sort(), ["c", "d", "p", "v"]);
  assert.ok(!chamadas.some((u) => /method=DELETE/.test(u)), "nenhuma exclusão");
});
