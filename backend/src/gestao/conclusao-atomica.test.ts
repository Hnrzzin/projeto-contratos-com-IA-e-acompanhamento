// C2 (opção B): conclusão e observação numa única chamada ao banco, com a sessão do funcionário; falha = nada gravado.
import assert from "node:assert/strict";
import { test } from "node:test";
import { criarRepositorioGestao } from "./supabase-gestao.js";

const ID = "11111111-1111-4111-8111-111111111111";
function repo(rpc: { status: number; corpo: unknown }) {
  const chamadas: Array<{ url: string; metodo: string; corpo: string; auth: string }> = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    const u = String(url);
    chamadas.push({ url: u, metodo: init.method ?? "GET", corpo: String(init.body ?? ""), auth: String((init.headers as Record<string, string> | undefined)?.Authorization ?? "") });
    if (u.includes("/rpc/concluir_etapa")) return new Response(JSON.stringify(rpc.corpo), { status: rpc.status });
    if (u.includes("/atribuicoes")) return new Response(JSON.stringify([{ etapa_id: ID }]), { status: 200 }); // a etapa é do funcionário
    return new Response("[]", { status: 200 });
  }) as unknown as typeof fetch;
  return { r: criarRepositorioGestao({ url: "https://x.invalid", chavePublica: "pub", chaveServico: "serv" }, f), chamadas };
}
const escritas = <T extends { metodo: string }>(c: T[]) => c.filter((x) => x.metodo !== "GET");

test("conclusão com observação: UMA escrita, a função do banco, com a sessão do funcionário (não a chave de serviço)", async () => {
  const { r, chamadas } = repo({ status: 200, corpo: "ok" });
  assert.equal(await r.concluirEtapa("f1", ID, "token-do-funcionario", "feito"), "ok");
  const w = escritas(chamadas);
  assert.equal(w.length, 1, "nada de PATCH em etapas nem POST separado da observação");
  assert.match(w[0]!.url, /\/rest\/v1\/rpc\/concluir_etapa$/);
  assert.equal(w[0]!.auth, "Bearer token-do-funcionario");
  assert.deepEqual(JSON.parse(w[0]!.corpo), { p_etapa: ID, p_observacao: "feito" });
});

test("conclusão sem observação manda p_observacao nulo", async () => {
  const { r, chamadas } = repo({ status: 200, corpo: "ok" });
  await r.concluirEtapa("f1", ID, "tok");
  assert.deepEqual(JSON.parse(escritas(chamadas)[0]!.corpo), { p_etapa: ID, p_observacao: null });
});

test("traduz 'ja_concluida' e 'nao_encontrada'", async () => {
  assert.equal(await repo({ status: 200, corpo: "ja_concluida" }).r.concluirEtapa("f1", ID, "t", "x"), "ja_concluida");
  assert.equal(await repo({ status: 200, corpo: "nao_encontrada" }).r.concluirEtapa("f1", ID, "t"), "nao_encontrada");
});

test("falha ao gravar: o erro sobe, nada é gravado por outro caminho e a mensagem permite tentar de novo", async () => {
  const { r, chamadas } = repo({ status: 500, corpo: { message: "falha forçada" } });
  await assert.rejects(r.concluirEtapa("f1", ID, "tok", "texto"), /nada foi gravado\. Tente de novo/);
  assert.equal(escritas(chamadas).length, 1, "só a tentativa da função; nenhuma escrita de compensação ou fallback");
  await assert.rejects(repo({ status: 200, corpo: "talvez" }).r.concluirEtapa("f1", ID, "tok"), /inesperada/);
});
