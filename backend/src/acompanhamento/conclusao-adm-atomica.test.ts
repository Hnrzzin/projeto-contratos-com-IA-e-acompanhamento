// Melhoria 2: conclusão pelo ADM com observação vai numa única chamada ao banco (migração 15); sem observação segue o caminho antigo.
import assert from "node:assert/strict";
import { test } from "node:test";
import { criarRepositorioAcomp } from "./supabase-acomp.js";

const ID = "11111111-1111-4111-8111-111111111111";
const linha = { id: ID, nome: "Etapa", tipo: "interna", recorrencia: "nenhuma", serie_id: null, prazo: "2026-12-30", concluida: false, atribuicoes: [{ funcionarios: { id: "f1", nome: "Fulana" } }], cobrancas: [], concluida_em: null, concluida_por: null, concluida_em_nome_de: null, modulos: { numero: 1, nome: "M" } };

function repo(rpc: { status: number; corpo: unknown }) {
  const chamadas: Array<{ url: string; metodo: string; corpo: string }> = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    const u = String(url);
    chamadas.push({ url: u, metodo: init.method ?? "GET", corpo: String(init.body ?? "") });
    if (u.includes("/rpc/concluir_etapa_pelo_adm")) return new Response(JSON.stringify(rpc.corpo), { status: rpc.status });
    if (init.method === "PATCH") return new Response(JSON.stringify([{ id: ID }]), { status: 200 });
    return new Response(JSON.stringify([linha]), { status: 200 });
  }) as unknown as typeof fetch;
  return { r: criarRepositorioAcomp({ url: "https://x.invalid", chaveServico: "s" } as never, f), chamadas };
}
const escritas = <T extends { metodo: string }>(c: T[]) => c.filter((x) => x.metodo !== "GET");
const QUANDO = new Date("2026-12-21T12:00:00Z");

test("com observação: UMA escrita, a função do banco, com o nome do responsável e o autor", async () => {
  const { r, chamadas } = repo({ status: 200, corpo: "ok" });
  assert.equal(await r.concluirPeloAdm(ID, QUANDO, { texto: "entregue por e-mail", autor: { id: "u1", nome: "adm@x" } }), "ok");
  const w = escritas(chamadas);
  assert.equal(w.length, 1);
  assert.match(w[0]!.url, /\/rest\/v1\/rpc\/concluir_etapa_pelo_adm$/);
  assert.deepEqual(JSON.parse(w[0]!.corpo), { p_etapa: ID, p_quando: QUANDO.toISOString(), p_nome: "Fulana", p_texto: "entregue por e-mail", p_autor: "u1", p_autor_nome: "adm@x" });
});

test("sem observação: caminho antigo (PATCH em etapas), sem chamar a função", async () => {
  const { r, chamadas } = repo({ status: 200, corpo: "ok" });
  assert.equal(await r.concluirPeloAdm(ID, QUANDO), "ok");
  const w = escritas(chamadas);
  assert.equal(w.length, 1);
  assert.equal(w[0]!.metodo, "PATCH");
});

test("falha ao gravar com observação: o erro sobe e não há escrita de compensação", async () => {
  const { r, chamadas } = repo({ status: 500, corpo: { message: "falha" } });
  await assert.rejects(r.concluirPeloAdm(ID, QUANDO, { texto: "x", autor: { id: "u", nome: "a" } }), /Falha ao gravar/);
  assert.equal(escritas(chamadas).length, 1);
});
