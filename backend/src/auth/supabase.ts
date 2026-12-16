// T-028: implementações reais sobre `fetch`, sem pacote novo. Variáveis lidas do ambiente do processo (D-45).
// Nomes (sugestão D-39, em validação): SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY.
// Nenhum valor é registrado em log, resposta ou exceção.
import type { CadastroAcesso, GatewayAuth, Sessao } from "./tipos-auth.js";

interface Config {
  url: string;
  chavePublica: string;
  chaveServico: string;
}

export function configDoAmbiente(env: NodeJS.ProcessEnv = process.env): Config | null {
  const url = env.SUPABASE_URL;
  const chavePublica = env.SUPABASE_PUBLISHABLE_KEY;
  const chaveServico = env.SUPABASE_SECRET_KEY;
  if (!url || !chavePublica || !chaveServico) return null;
  return { url: url.replace(/\/+$/, ""), chavePublica, chaveServico };
}

function paraSessao(corpo: any): Sessao | null {
  if (!corpo?.access_token || !corpo?.user?.id) return null;
  return {
    accessToken: String(corpo.access_token),
    expiraEmSegundos: Number(corpo.expires_in ?? 3600),
    usuarioId: String(corpo.user.id),
    email: String(corpo.user.email ?? ""),
  };
}

async function json(r: Response): Promise<any> {
  try {
    return await r.json();
  } catch {
    return null;
  }
}

export function criarGatewaySupabase(cfg: Config, f: typeof fetch = fetch): GatewayAuth {
  const cabecalho = { apikey: cfg.chavePublica, "Content-Type": "application/json" };
  const chamar = (caminho: string, corpo: unknown, extra: Record<string, string> = {}) =>
    f(`${cfg.url}/auth/v1${caminho}`, { method: "POST", headers: { ...cabecalho, ...extra }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(10_000) });

  return {
    async loginSenha(email, senha) {
      const r = await chamar("/token?grant_type=password", { email, password: senha });
      return r.ok ? paraSessao(await json(r)) : null;
    },
    async enviarCodigo(email) {
      // O backend já confirmou que o e-mail está cadastrado e ativo. O usuário do Auth é criado aqui, pela API de
      // administração (chave de serviço), para que o cadastro aberto do Auth possa ficar desligado no painel.
      const c = await f(`${cfg.url}/auth/v1/admin/users`, {
        method: "POST",
        headers: { apikey: cfg.chaveServico, Authorization: `Bearer ${cfg.chaveServico}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email, email_confirm: true }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!c.ok && c.status !== 422 && c.status !== 409) throw new Error(`Falha ao preparar o usuário (HTTP ${c.status}).`); // 422/409: já existe
      const r = await chamar("/otp", { email, create_user: false });
      if (!r.ok) throw new Error(`Falha ao pedir o código (HTTP ${r.status}).`);
    },
    async verificarCodigo(email, codigo) {
      const r = await chamar("/verify", { type: "email", email, token: codigo });
      return r.ok ? paraSessao(await json(r)) : null;
    },
    async usuarioDoToken(token) {
      const r = await f(`${cfg.url}/auth/v1/user`, { headers: { apikey: cfg.chavePublica, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
      if (!r.ok) return null;
      const c = await json(r);
      return c?.id ? { id: String(c.id), email: String(c.email ?? "") } : null;
    },
    async sair(token) {
      await chamar("/logout", {}, { Authorization: `Bearer ${token}` });
    },
  };
}

export function criarCadastroPostgrest(cfg: Config, f: typeof fetch = fetch): CadastroAcesso {
  const cab = { apikey: cfg.chaveServico, Authorization: `Bearer ${cfg.chaveServico}`, "Content-Type": "application/json" };
  const rest = (caminho: string, init: RequestInit = {}) =>
    f(`${cfg.url}/rest/v1${caminho}`, { ...init, headers: { ...cab, ...(init.headers as object) }, signal: AbortSignal.timeout(10_000) });
  const q = encodeURIComponent;

  return {
    async funcionarioPorEmail(email) {
      const r = await rest(`/funcionarios?select=id,ativo,perfil_id&email=eq.${q(email)}&limit=1`);
      if (!r.ok) throw new Error(`Falha ao consultar o cadastro (HTTP ${r.status}).`);
      const l = (await json(r)) as Array<{ id: string; ativo: boolean; perfil_id: string | null }>;
      return l?.[0] ? { id: l[0].id, ativo: l[0].ativo, perfilId: l[0].perfil_id } : null;
    },
    async perfilPorId(id) {
      const r = await rest(`/profiles?select=papel,ativo&id=eq.${q(id)}&limit=1`);
      if (!r.ok) throw new Error(`Falha ao consultar o perfil (HTTP ${r.status}).`);
      const l = (await json(r)) as Array<{ papel: "adm" | "funcionario"; ativo: boolean }>;
      return l?.[0] ?? null;
    },
    async ligarPerfilFuncionario(usuarioId, email, funcionarioId) {
      const a = await rest(`/profiles`, { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify({ id: usuarioId, papel: "funcionario", email }) });
      if (!a.ok) throw new Error(`Falha ao criar o perfil (HTTP ${a.status}).`);
      const b = await rest(`/funcionarios?id=eq.${q(funcionarioId)}&perfil_id=is.null`, { method: "PATCH", body: JSON.stringify({ perfil_id: usuarioId }) });
      if (!b.ok) throw new Error(`Falha ao ligar o cadastro (HTTP ${b.status}).`);
    },
  };
}
