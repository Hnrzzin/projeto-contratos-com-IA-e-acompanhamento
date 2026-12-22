// T-029: rotas do ADM (gerar e revogar link) e rotas públicas da empresa (acesso por token, sem conta).
// D-54: token de 256 bits, só o hash no banco, validade e revogação pelo ADM, registro com data/hora/IP, sem indexação,
// sem token em logs. D-56/D-68: a empresa baixa o documento e envia um arquivo assinado; o link se desativa ao receber.
import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Papel } from "../auth/tipos-auth.js";
import { guardarPdf, pareceUmPdf } from "./guardar-pdf.js";
import { ErroDominio } from "../tipos.js";
import { type DependenciasEmpresa, LIMITES_EMPRESA, type LinkEmpresa } from "./tipos-empresa.js";

const TOKEN = /^[A-Za-z0-9_-]{43}$/; // 32 bytes em base64url
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MSG_INATIVO = "Este link não está mais ativo. Peça um novo link à Novale.";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Troca o token por *** em qualquer URL que vá para log. */
export function mascararUrl(url: string): string {
  return url.replace(/(\/empresa\/)[^/?#]+/g, "$1***");
}

type Identificar = (req: FastifyRequest) => Promise<{ id: string; email: string; papel: Papel } | null>;

function nomeSeguro(v: unknown): string {
  let s = typeof v === "string" ? v : "";
  try {
    s = decodeURIComponent(s); // o front envia o nome codificado (acentos não cabem em cabeçalho HTTP)
  } catch {
    /* nome malformado: segue com o texto original e a limpeza abaixo */
  }
  const limpo = s.replace(/[^\p{L}\p{N}._ -]/gu, "").trim().slice(0, 120);
  return limpo || "assinado.pdf";
}

export function registrarRotasEmpresa(app: FastifyInstance, dep: DependenciasEmpresa, identificar: Identificar) {
  const { repositorio: repo, armazenamento } = dep;
  const agora = dep.agora ?? Date.now;

  // Corpo do arquivo assinado: PDF cru (sem pacote de multipart).
  app.addContentTypeParser("application/pdf", { parseAs: "buffer", bodyLimit: LIMITES_EMPRESA.tamanhoMaximoBytes }, (_req, body, done) => done(null, body));

  app.addHook("onSend", async (req, resposta) => {
    if (req.url.startsWith("/empresa") || req.url.startsWith("/adm/links")) {
      resposta.header("X-Robots-Tag", "noindex, nofollow, noarchive");
      resposta.header("Cache-Control", "no-store");
      resposta.header("Referrer-Policy", "no-referrer");
    }
  });

  async function exigirAdm(req: FastifyRequest) {
    const q = await identificar(req);
    if (!q) throw new ErroDominio("Sessão inválida ou expirada.", 401);
    if (q.papel !== "adm") throw new ErroDominio("Acesso restrito ao administrador.", 403);
    return q;
  }

  /** Valida o token. Desconhecido: 404. Revogado, vencido ou já usado: 410 (e o acesso fica registrado). */
  async function linkAtivo(token: string, ip: string): Promise<LinkEmpresa> {
    if (!TOKEN.test(token)) throw new ErroDominio("Link inválido.", 404);
    const link = await repo.buscarPorHash(hashToken(token));
    if (!link) throw new ErroDominio("Link inválido.", 404);
    if (link.revogadoEm || link.desativadoEm || new Date(link.expiraEm).getTime() <= agora()) {
      await repo.registrarEvento(link.id, "acesso_recusado", ip);
      throw new ErroDominio(MSG_INATIVO, 410);
    }
    // Contrato arquivado: o link não serve, mesmo que a revogação tenha falhado.
    if (!(await repo.contratoEmpresa(link.contratoId))) {
      await repo.registrarEvento(link.id, "acesso_recusado", ip);
      throw new ErroDominio(MSG_INATIVO, 410);
    }
    return link;
  }

  // ---------- ADM ----------
  app.post<{ Body: { contratoId?: unknown; validadeDias?: unknown } }>("/adm/links", async (req, resposta) => {
    await exigirAdm(req);
    const contratoId = req.body?.contratoId;
    if (typeof contratoId !== "string" || !UUID.test(contratoId)) throw new ErroDominio("Informe o contrato.", 422);
    const dias = req.body?.validadeDias ?? LIMITES_EMPRESA.validadePadraoDias;
    if (typeof dias !== "number" || !Number.isInteger(dias) || dias < 1 || dias > LIMITES_EMPRESA.validadeMaximaDias)
      throw new ErroDominio(`A validade deve ser de 1 a ${LIMITES_EMPRESA.validadeMaximaDias} dias.`, 422);
    const contrato = await repo.contratoEmpresa(contratoId);
    if (!contrato) throw new ErroDominio("Contrato não encontrado.", 404);
    await repo.revogarAtivosDoContrato(contratoId); // um link ativo por contrato
    const token = randomBytes(32).toString("base64url");
    const expiraEm = new Date(agora() + dias * 86_400_000).toISOString();
    const link = await repo.criar(contratoId, contrato.empresaId, hashToken(token), expiraEm);
    // O token só existe nesta resposta; depois só o hash fica guardado.
    return resposta.status(201).send({ id: link.id, caminho: `/empresa/${token}`, expiraEm });
  });

  app.post<{ Params: { id: string } }>("/adm/links/:id/revogar", async (req, resposta) => {
    await exigirAdm(req);
    if (!UUID.test(req.params.id)) throw new ErroDominio("Link não encontrado.", 404);
    if (!(await repo.revogar(req.params.id))) throw new ErroDominio("Link não encontrado ou já revogado.", 404);
    return resposta.status(204).send();
  });

  // ---------- Empresa (público, só por token) ----------
  app.get<{ Params: { token: string } }>("/empresa/:token", async (req) => {
    const link = await linkAtivo(req.params.token, req.ip);
    const doc = await repo.documentoVigente(link.contratoId);
    if (!doc) throw new ErroDominio("O documento ainda não está disponível.", 404);
    await repo.registrarEvento(link.id, "acesso", req.ip);
    return { documento: { nome: doc.nome, versao: doc.versao }, expiraEm: link.expiraEm };
  });

  app.get<{ Params: { token: string } }>("/empresa/:token/documento", async (req) => {
    const link = await linkAtivo(req.params.token, req.ip);
    const doc = await repo.documentoVigente(link.contratoId);
    if (!doc) throw new ErroDominio("O documento ainda não está disponível.", 404);
    await repo.registrarEvento(link.id, "download", req.ip);
    const url = await armazenamento.linkTemporario(doc.caminhoStorage, LIMITES_EMPRESA.linkTemporarioSegundos);
    return { url, validoPorSegundos: LIMITES_EMPRESA.linkTemporarioSegundos };
  });

  // O link é conferido antes de ler o arquivo (até 20 MB).
  const antesDoCorpo = async (req: FastifyRequest) => void (await linkAtivo((req.params as { token: string }).token, req.ip));
  app.post<{ Params: { token: string } }>("/empresa/:token/assinado", { onRequest: antesDoCorpo }, async (req, resposta) => {
    const link = await linkAtivo(req.params.token, req.ip);
    const corpo = req.body;
    if (!Buffer.isBuffer(corpo)) throw new ErroDominio("Envie o arquivo assinado em PDF.", 415);
    if (corpo.length === 0 || !pareceUmPdf(corpo)) {
      await repo.registrarEvento(link.id, "assinado_rejeitado", req.ip);
      throw new ErroDominio("O arquivo não é um PDF válido.", 422); // o link continua ativo
    }
    // Reserva atômica: só um envio ganha; depois do recebimento o link não serve mais.
    if (!(await repo.reivindicar(link.id))) throw new ErroDominio(MSG_INATIVO, 410);
    try {
      const nome = nomeSeguro(req.headers["x-nome-arquivo"]);
      await guardarPdf(armazenamento, `${link.contratoId}/assinado`, corpo, (caminho, hash) => repo.registrarVersaoAssinada(link.contratoId, caminho, hash, nome));
    } catch {
      await repo.liberar(link.id).catch(() => undefined);
      throw new ErroDominio("Não foi possível receber o arquivo agora. Tente novamente.", 502);
    }
    // O arquivo já está guardado: falhar ao anotar o evento não desfaz o recebimento.
    await repo.registrarEvento(link.id, "assinado_recebido", req.ip).catch((e) => req.log.error({ err: e }, "evento de recebimento não registrado"));
    return resposta.status(201).send({ recebido: true, em: new Date().toISOString() });
  });
}
