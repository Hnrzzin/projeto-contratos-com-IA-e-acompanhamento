import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSimulado } from "../banco-simulado.js";
import { configDoAmbiente, criarCadastroPostgrest, criarGatewaySupabase } from "./supabase.js";
import type { CadastroAcesso, FuncionarioCadastrado, GatewayAuth, PerfilCadastrado, Sessao } from "./tipos-auth.js";

// Supabase falso: código de 6 dígitos, uso único, validade de 10 min, sessão de 1 h. Dados 100% fictícios.
function montar() {
  let agora = 1_000_000;
  const relogio = () => agora;
  const avancar = (ms: number) => (agora += ms);
  const enviados: string[] = [];
  const codigos = new Map<string, { codigo: string; expira: number }>();
  const tokens = new Map<string, { id: string; email: string; expira: number }>();
  const usuarios = new Map<string, string>([["adm@teste.invalid", "id-adm"]]);
  const senhas = new Map<string, string>([["adm@teste.invalid", "senha-ficticia-1"]]);
  const perfis = new Map<string, PerfilCadastrado>([["id-adm", { papel: "adm", ativo: true }]]);
  const funcionarios = new Map<string, FuncionarioCadastrado>([
    ["ana@teste.invalid", { id: "f1", ativo: true, perfilId: null }],
    ["inativo@teste.invalid", { id: "f2", ativo: false, perfilId: null }],
  ]);
  let proximo = 0;

  const sessao = (id: string, email: string): Sessao => {
    const accessToken = `tok-${++proximo}`;
    tokens.set(accessToken, { id, email, expira: agora + 3_600_000 });
    return { accessToken, expiraEmSegundos: 3600, usuarioId: id, email };
  };

  const gateway: GatewayAuth = {
    async loginSenha(email, senha) {
      return senhas.get(email) === senha ? sessao(usuarios.get(email)!, email) : null;
    },
    async enviarCodigo(email) {
      enviados.push(email);
      codigos.set(email, { codigo: "123456", expira: agora + 600_000 });
      if (!usuarios.has(email)) usuarios.set(email, `id-${email}`);
    },
    async verificarCodigo(email, codigo) {
      const c = codigos.get(email);
      if (!c || c.codigo !== codigo || c.expira < agora) return null;
      codigos.delete(email); // uso único
      return sessao(usuarios.get(email)!, email);
    },
    async usuarioDoToken(t) {
      const s = tokens.get(t);
      return s && s.expira >= agora ? { id: s.id, email: s.email } : null;
    },
    async sair(t) {
      tokens.delete(t);
    },
  };
  const cadastro: CadastroAcesso = {
    async funcionarioPorEmail(email) {
      return funcionarios.get(email) ?? null;
    },
    async perfilPorId(id) {
      return perfis.get(id) ?? null;
    },
    async ligarPerfilFuncionario(usuarioId, email, funcionarioId) {
      perfis.set(usuarioId, { papel: "funcionario", ativo: true });
      const f = funcionarios.get(email)!;
      funcionarios.set(email, { ...f, perfilId: usuarioId });
      assert.equal(f.id, funcionarioId);
    },
  };
  const app = criarApp(criarBancoSimulado(), false, { gateway, cadastro, agora: relogio });
  return { app, enviados, avancar, perfis, funcionarios };
}

const post = (app: ReturnType<typeof montar>["app"], url: string, payload: unknown, headers: Record<string, string> = {}) =>
  app.inject({ method: "POST", url, payload: payload as object, headers });

test("ADM entra com e-mail e senha e a sessão identifica o papel", async () => {
  const { app } = montar();
  const r = await post(app, "/auth/adm/entrar", { email: "ADM@teste.invalid", senha: "senha-ficticia-1" });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().papel, "adm");
  const eu = await app.inject({ method: "GET", url: "/auth/eu", headers: { authorization: `Bearer ${r.json().accessToken}` } });
  assert.equal(eu.statusCode, 200);
  assert.equal(eu.json().papel, "adm");
  assert.ok(!JSON.stringify(r.json()).includes("senha-ficticia-1"));
});

test("senha errada não autentica e, após 5 erros, bloqueia (429)", async () => {
  const { app } = montar();
  for (let i = 0; i < 5; i++) {
    const r = await post(app, "/auth/adm/entrar", { email: "adm@teste.invalid", senha: "errada" });
    assert.equal(r.statusCode, 401);
  }
  const bloqueado = await post(app, "/auth/adm/entrar", { email: "adm@teste.invalid", senha: "senha-ficticia-1" });
  assert.equal(bloqueado.statusCode, 429);
});

test("funcionário não entra pela rota do ADM", async () => {
  const { app } = montar();
  await post(app, "/auth/funcionario/codigo", { email: "ana@teste.invalid" });
  const v = await post(app, "/auth/funcionario/verificar", { email: "ana@teste.invalid", codigo: "123456" });
  assert.equal(v.statusCode, 200);
  const r = await post(app, "/auth/adm/entrar", { email: "ana@teste.invalid", senha: "qualquer" });
  assert.equal(r.statusCode, 401);
});

test("código é enviado só a e-mail cadastrado e ativo; resposta é a mesma para os demais", async () => {
  const { app, enviados } = montar();
  const ok = await post(app, "/auth/funcionario/codigo", { email: "ana@teste.invalid" });
  const naoCadastrado = await post(app, "/auth/funcionario/codigo", { email: "ninguem@teste.invalid" });
  const inativo = await post(app, "/auth/funcionario/codigo", { email: "inativo@teste.invalid" });
  assert.equal(ok.statusCode, 202);
  assert.equal(naoCadastrado.statusCode, 202);
  assert.equal(inativo.statusCode, 202);
  assert.deepEqual(naoCadastrado.json(), ok.json());
  assert.deepEqual(inativo.json(), ok.json());
  assert.deepEqual(enviados, ["ana@teste.invalid"]);
});

test("funcionário entra com o código, sem senha; primeiro acesso liga o perfil", async () => {
  const { app, perfis } = montar();
  await post(app, "/auth/funcionario/codigo", { email: "ana@teste.invalid" });
  const r = await post(app, "/auth/funcionario/verificar", { email: "ana@teste.invalid", codigo: "123456" });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().papel, "funcionario");
  assert.equal([...perfis.values()].filter((p) => p.papel === "funcionario").length, 1);
  const eu = await app.inject({ method: "GET", url: "/auth/eu", headers: { authorization: `Bearer ${r.json().accessToken}` } });
  assert.equal(eu.json().papel, "funcionario");
});

test("código de uso único: segunda tentativa com o mesmo código falha", async () => {
  const { app } = montar();
  await post(app, "/auth/funcionario/codigo", { email: "ana@teste.invalid" });
  assert.equal((await post(app, "/auth/funcionario/verificar", { email: "ana@teste.invalid", codigo: "123456" })).statusCode, 200);
  assert.equal((await post(app, "/auth/funcionario/verificar", { email: "ana@teste.invalid", codigo: "123456" })).statusCode, 401);
});

test("código expirado não autentica", async () => {
  const { app, avancar } = montar();
  await post(app, "/auth/funcionario/codigo", { email: "ana@teste.invalid" });
  avancar(11 * 60_000);
  const r = await post(app, "/auth/funcionario/verificar", { email: "ana@teste.invalid", codigo: "123456" });
  assert.equal(r.statusCode, 401);
});

test("excesso de tentativas bloqueia mesmo com o código certo; libera após a janela", async () => {
  const { app, avancar } = montar();
  await post(app, "/auth/funcionario/codigo", { email: "ana@teste.invalid" });
  for (let i = 0; i < 5; i++) {
    assert.equal((await post(app, "/auth/funcionario/verificar", { email: "ana@teste.invalid", codigo: "000000" })).statusCode, 401);
  }
  assert.equal((await post(app, "/auth/funcionario/verificar", { email: "ana@teste.invalid", codigo: "123456" })).statusCode, 429);
  avancar(11 * 60_000);
  await post(app, "/auth/funcionario/codigo", { email: "ana@teste.invalid" });
  assert.equal((await post(app, "/auth/funcionario/verificar", { email: "ana@teste.invalid", codigo: "123456" })).statusCode, 200);
});

test("limite de pedidos: intervalo mínimo e total por hora", async () => {
  const { app, avancar } = montar();
  assert.equal((await post(app, "/auth/funcionario/codigo", { email: "ana@teste.invalid" })).statusCode, 202);
  assert.equal((await post(app, "/auth/funcionario/codigo", { email: "ana@teste.invalid" })).statusCode, 429);
  for (let i = 0; i < 4; i++) {
    avancar(61_000);
    assert.equal((await post(app, "/auth/funcionario/codigo", { email: "ana@teste.invalid" })).statusCode, 202);
  }
  avancar(61_000);
  assert.equal((await post(app, "/auth/funcionario/codigo", { email: "ana@teste.invalid" })).statusCode, 429);
});

test("e-mail não cadastrado e funcionário desativado não autenticam", async () => {
  const { app } = montar();
  const a = await post(app, "/auth/funcionario/verificar", { email: "ninguem@teste.invalid", codigo: "123456" });
  const b = await post(app, "/auth/funcionario/verificar", { email: "inativo@teste.invalid", codigo: "123456" });
  assert.equal(a.statusCode, 401);
  assert.equal(b.statusCode, 401);
});

test("funcionário desativado depois do login perde o acesso na hora", async () => {
  const { app, perfis } = montar();
  await post(app, "/auth/funcionario/codigo", { email: "ana@teste.invalid" });
  const r = await post(app, "/auth/funcionario/verificar", { email: "ana@teste.invalid", codigo: "123456" });
  const h = { authorization: `Bearer ${r.json().accessToken}` };
  assert.equal((await app.inject({ method: "GET", url: "/auth/eu", headers: h })).statusCode, 200);
  for (const [id, p] of perfis) if (p.papel === "funcionario") perfis.set(id, { ...p, ativo: false });
  assert.equal((await app.inject({ method: "GET", url: "/auth/eu", headers: h })).statusCode, 401);
});

test("desativar o cadastro do funcionário (não só o perfil) derruba a sessão aberta", async () => {
  const { app, funcionarios } = montar();
  await post(app, "/auth/funcionario/codigo", { email: "ana@teste.invalid" });
  const r = await post(app, "/auth/funcionario/verificar", { email: "ana@teste.invalid", codigo: "123456" });
  const h = { authorization: `Bearer ${r.json().accessToken}` };
  assert.equal((await app.inject({ method: "GET", url: "/auth/eu", headers: h })).statusCode, 200);
  funcionarios.set("ana@teste.invalid", { ...funcionarios.get("ana@teste.invalid")!, ativo: false });
  assert.equal((await app.inject({ method: "GET", url: "/auth/eu", headers: h })).statusCode, 401);
});

test("sessão expira e sair invalida o token", async () => {
  const { app, avancar } = montar();
  const r = await post(app, "/auth/adm/entrar", { email: "adm@teste.invalid", senha: "senha-ficticia-1" });
  const h = { authorization: `Bearer ${r.json().accessToken}` };
  assert.equal((await post(app, "/auth/sair", {}, h)).statusCode, 204);
  assert.equal((await app.inject({ method: "GET", url: "/auth/eu", headers: h })).statusCode, 401);
  const r2 = await post(app, "/auth/adm/entrar", { email: "adm@teste.invalid", senha: "senha-ficticia-1" });
  avancar(3_700_000);
  assert.equal((await app.inject({ method: "GET", url: "/auth/eu", headers: { authorization: `Bearer ${r2.json().accessToken}` } })).statusCode, 401);
});

test("sem token ou com formato inválido: 401; código fora do formato: 422", async () => {
  const { app } = montar();
  assert.equal((await app.inject({ method: "GET", url: "/auth/eu" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/auth/eu", headers: { authorization: "Basic abc" } })).statusCode, 401);
  assert.equal((await post(app, "/auth/funcionario/verificar", { email: "ana@teste.invalid", codigo: "12ab56" })).statusCode, 422);
  assert.equal((await post(app, "/auth/funcionario/codigo", { email: "isso-nao-e-email" })).statusCode, 422);
});

// ---- implementação real sobre fetch, com fetch falso (nenhuma chamada de rede, chaves fictícias) ----
const CFG = { url: "https://exemplo.invalid", chavePublica: "pub-ficticia", chaveServico: "serv-ficticia" };

test("gateway real: cria o usuário pela API de admin e pede o código sem create_user; erro não vaza chave", async () => {
  const chamadas: Array<{ url: string; corpo: any; auth?: string; apikey?: string }> = [];
  let falhaOtp = false;
  const f = (async (url: string, init: RequestInit) => {
    chamadas.push({ url, corpo: JSON.parse(String(init.body)), auth: (init.headers as any).Authorization, apikey: (init.headers as any).apikey });
    if (url.endsWith("/admin/users")) return new Response("{}", { status: 422 }); // já existe: tudo bem
    return new Response("{}", { status: falhaOtp ? 500 : 200 });
  }) as unknown as typeof fetch;
  const g = criarGatewaySupabase(CFG as any, f);
  await g.enviarCodigo("ana@teste.invalid");
  assert.equal(chamadas[0]!.url, "https://exemplo.invalid/auth/v1/admin/users");
  assert.equal(chamadas[0]!.auth, "Bearer serv-ficticia");
  assert.equal(chamadas[1]!.url, "https://exemplo.invalid/auth/v1/otp");
  assert.equal(chamadas[1]!.corpo.create_user, false);
  assert.equal(chamadas[1]!.apikey, "pub-ficticia");
  falhaOtp = true;
  await assert.rejects(() => g.enviarCodigo("ana@teste.invalid"), (e: Error) => !e.message.includes("ficticia"));
});

test("cadastro real: consulta com a chave de serviço e codifica o e-mail", async () => {
  let visto = { url: "", auth: "" };
  const f = (async (url: string, init: RequestInit) => {
    visto = { url, auth: (init.headers as any).Authorization };
    return new Response(JSON.stringify([{ id: "f1", ativo: true, perfil_id: null }]), { status: 200 });
  }) as unknown as typeof fetch;
  const c = criarCadastroPostgrest(CFG as any, f);
  const r = await c.funcionarioPorEmail("a+b@teste.invalid");
  assert.deepEqual(r, { id: "f1", ativo: true, perfilId: null });
  assert.ok(visto.url.includes("email=eq.a%2Bb%40teste.invalid"));
  assert.equal(visto.auth, "Bearer serv-ficticia");
});

test("configuração: só liga com as três variáveis e remove a barra final", () => {
  assert.equal(configDoAmbiente({ SUPABASE_URL: "https://x.invalid/" } as NodeJS.ProcessEnv), null);
  const c = configDoAmbiente({ SUPABASE_URL: "https://x.invalid/", SUPABASE_PUBLISHABLE_KEY: "p", SUPABASE_SECRET_KEY: "s" } as NodeJS.ProcessEnv);
  assert.equal(c?.url, "https://x.invalid");
});

test("tentativas simultâneas também contam: depois de 5, as demais recebem 429", async () => {
  const { app } = montar();
  const r = await Promise.all(Array.from({ length: 12 }, () => post(app, "/auth/adm/entrar", { email: "adm@teste.invalid", senha: "errada" })));
  assert.equal(r.filter((x) => x.statusCode === 401).length, 5);
  assert.equal(r.filter((x) => x.statusCode === 429).length, 7);
});

test("o bloqueio causado por um endereço não impede o ADM de entrar de outro", async () => {
  const { app } = montar();
  const entrar = (senha: string, remoteAddress: string) => app.inject({ method: "POST", url: "/auth/adm/entrar", remoteAddress, payload: { email: "adm@teste.invalid", senha } });
  for (let i = 0; i < 6; i++) await entrar("errada", "203.0.113.9");
  assert.equal((await entrar("senha-ficticia-1", "203.0.113.9")).statusCode, 429);
  assert.equal((await entrar("senha-ficticia-1", "198.51.100.7")).statusCode, 200);
});

test("arquivo binário fora das rotas de envio é recusado antes de ser processado", async () => {
  const { app } = montar();
  const r = await app.inject({ method: "POST", url: "/auth/adm/entrar", headers: { "content-type": "application/octet-stream" }, payload: Buffer.alloc(1024) });
  assert.equal(r.statusCode, 415);
});
