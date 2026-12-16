// T-028: rotas de login. D-53: ADM com e-mail e senha; funcionário com código de 6 dígitos enviado ao e-mail
// cadastrado pelo ADM, sem senha. Respostas genéricas para não revelar quais e-mails existem.
import type { FastifyInstance, FastifyRequest } from "fastify";
import { ErroDominio } from "../tipos.js";
import { Limitador } from "./limites.js";
import type { DependenciasAuth, Papel } from "./tipos-auth.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODIGO = /^\d{6}$/;
const MSG_CREDENCIAIS = "E-mail ou credenciais inválidos.";
const MSG_PEDIDO = "Se o e-mail estiver cadastrado, enviamos um código de 6 dígitos.";

function email(v: unknown): string {
  const e = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (!e || e.length > 254 || !EMAIL.test(e)) throw new ErroDominio("Informe um e-mail válido.", 422);
  return e;
}

export function tokenDaRequisicao(req: FastifyRequest): string | null {
  const h = req.headers.authorization;
  if (typeof h !== "string") return null;
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  return m?.[1] ?? null;
}

export function registrarRotasAuth(app: FastifyInstance, dep: DependenciasAuth) {
  const { gateway, cadastro } = dep;
  const limites = new Limitador(dep.agora);

  /** Identifica quem chama; null se o token é inválido, expirou ou o perfil está inativo. */
  async function identificar(req: FastifyRequest): Promise<{ id: string; email: string; papel: Papel } | null> {
    const token = tokenDaRequisicao(req);
    if (!token) return null;
    const u = await gateway.usuarioDoToken(token);
    if (!u) return null;
    const p = await cadastro.perfilPorId(u.id);
    if (!p || !p.ativo) return null;
    if (p.papel === "funcionario") {
      // Desativar o cadastro (D-11) corta a sessão já aberta, não só o próximo login.
      const f = await cadastro.funcionarioPorEmail(u.email.toLowerCase());
      if (!f || !f.ativo || f.perfilId !== u.id) return null;
    }
    return { id: u.id, email: u.email, papel: p.papel };
  }

  app.post<{ Body: { email?: unknown; senha?: unknown } }>("/auth/adm/entrar", async (req) => {
    const e = email(req.body?.email);
    const senha = req.body?.senha;
    if (typeof senha !== "string" || senha.length === 0 || senha.length > 256) throw new ErroDominio(MSG_CREDENCIAIS, 401);
    const chave = `adm:${e}`;
    if (limites.bloqueadoPorErros(chave)) throw new ErroDominio("Muitas tentativas. Aguarde alguns minutos.", 429);
    const sessao = await gateway.loginSenha(e, senha);
    if (!sessao) {
      limites.registrarErro(chave);
      throw new ErroDominio(MSG_CREDENCIAIS, 401);
    }
    const perfil = await cadastro.perfilPorId(sessao.usuarioId);
    if (!perfil || perfil.papel !== "adm" || !perfil.ativo) {
      await gateway.sair(sessao.accessToken);
      limites.registrarErro(chave);
      throw new ErroDominio(MSG_CREDENCIAIS, 401);
    }
    limites.zerarErros(chave);
    return { accessToken: sessao.accessToken, expiraEmSegundos: sessao.expiraEmSegundos, papel: "adm" as const };
  });

  app.post<{ Body: { email?: unknown } }>("/auth/funcionario/codigo", async (req, resposta) => {
    const e = email(req.body?.email);
    if (!limites.permitirPedido(`pedido:${e}`)) throw new ErroDominio("Aguarde antes de pedir outro código.", 429);
    const f = await cadastro.funcionarioPorEmail(e);
    if (f && f.ativo) {
      try {
        await gateway.enviarCodigo(e);
      } catch {
        throw new ErroDominio("Não foi possível enviar o código agora. Tente mais tarde.", 502);
      }
    }
    // Mesma resposta para e-mail cadastrado, não cadastrado ou desativado.
    return resposta.status(202).send({ mensagem: MSG_PEDIDO });
  });

  app.post<{ Body: { email?: unknown; codigo?: unknown } }>("/auth/funcionario/verificar", async (req) => {
    const e = email(req.body?.email);
    const codigo = typeof req.body?.codigo === "string" ? req.body.codigo.trim() : "";
    if (!CODIGO.test(codigo)) throw new ErroDominio("O código tem 6 dígitos.", 422);
    const chave = `func:${e}`;
    if (limites.bloqueadoPorErros(chave)) throw new ErroDominio("Muitas tentativas. Aguarde alguns minutos.", 429);
    const f = await cadastro.funcionarioPorEmail(e);
    if (!f || !f.ativo) {
      limites.registrarErro(chave);
      throw new ErroDominio(MSG_CREDENCIAIS, 401);
    }
    const sessao = await gateway.verificarCodigo(e, codigo);
    if (!sessao) {
      limites.registrarErro(chave);
      throw new ErroDominio(MSG_CREDENCIAIS, 401);
    }
    if (f.perfilId && f.perfilId !== sessao.usuarioId) {
      await gateway.sair(sessao.accessToken);
      throw new ErroDominio(MSG_CREDENCIAIS, 401);
    }
    if (!f.perfilId) await cadastro.ligarPerfilFuncionario(sessao.usuarioId, e, f.id);
    const perfil = await cadastro.perfilPorId(sessao.usuarioId);
    if (!perfil || perfil.papel !== "funcionario" || !perfil.ativo) {
      await gateway.sair(sessao.accessToken);
      throw new ErroDominio(MSG_CREDENCIAIS, 401);
    }
    limites.zerarErros(chave);
    return { accessToken: sessao.accessToken, expiraEmSegundos: sessao.expiraEmSegundos, papel: "funcionario" as const };
  });

  app.get("/auth/eu", async (req) => {
    const q = await identificar(req);
    if (!q) throw new ErroDominio("Sessão inválida ou expirada.", 401);
    return { papel: q.papel, email: q.email };
  });

  app.post("/auth/sair", async (req, resposta) => {
    const token = tokenDaRequisicao(req);
    if (token) await gateway.sair(token);
    return resposta.status(204).send();
  });

  return identificar;
}
