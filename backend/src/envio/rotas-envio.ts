// Envio e assinatura nos detalhes do contrato (ADM). Reaproveita links, armazenamento e regras da T-029.
import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { BancoContratos } from "../banco.js";
import type { Papel } from "../auth/tipos-auth.js";
import { hashToken } from "../empresa/rotas-empresa.js";
import { LIMITES_EMPRESA, type Armazenamento, type RepositorioLinks } from "../empresa/tipos-empresa.js";
import { ErroDominio, type Contrato } from "../tipos.js";
import type { EstadoLink, RepositorioEnvio } from "./tipos-envio.js";
import { pdfDoContrato } from "../pdf/modelo-contrato.js";
import { simularIA } from "../pdf/ia-simulada.js";
import { criarProvedorSimulado } from "../ia/servico.js";
import { criarServicoDados, type ServicoDados } from "../ia/servico.js";

type Identificar = (req: FastifyRequest) => Promise<{ id: string; email: string; papel: Papel } | null>;

export interface DependenciasEnvio {
  repositorio: RepositorioEnvio;
  agora?: () => number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function nomeSeguro(v: unknown): string {
  let s = typeof v === "string" ? v : "";
  try {
    s = decodeURIComponent(s);
  } catch {
    /* segue com o texto original */
  }
  return s.replace(/[^\p{L}\p{N}._ -]/gu, "").trim().slice(0, 120) || "contrato.pdf";
}

export function registrarRotasEnvio(
  app: FastifyInstance,
  dep: DependenciasEnvio,
  links: RepositorioLinks,
  armazenamento: Armazenamento,
  banco: BancoContratos,
  identificar: Identificar,
  servicoDados: ServicoDados = criarServicoDados(criarProvedorSimulado()),
) {
  const repo = dep.repositorio;
  const agora = dep.agora ?? Date.now;

  app.addHook("onSend", async (req, resposta) => {
    if (req.url.startsWith("/adm/contratos/")) resposta.header("Cache-Control", "no-store");
  });

  async function exigirAdm(req: FastifyRequest) {
    const q = await identificar(req);
    if (!q) throw new ErroDominio("Sessão inválida ou expirada.", 401);
    if (q.papel !== "adm") throw new ErroDominio("Acesso restrito ao administrador.", 403);
  }
  async function contratoDaElaboracao(codigo: string): Promise<Contrato> {
    const c = await banco.buscarContrato(codigo);
    if (!c) throw new ErroDominio("Contrato não encontrado.", 404);
    return c;
  }
  const exigirAprovado = (c: Contrato) => {
    if (c.elaboracao !== "Aprovada internamente") throw new ErroDominio("O envio só é liberado depois da aprovação interna do contrato.", 409);
  };
  const estadoDoLink = (l: { expiraEm: string; revogadoEm: string | null; desativadoEm: string | null }): EstadoLink =>
    l.desativadoEm ? "usado" : l.revogadoEm ? "revogado" : new Date(l.expiraEm).getTime() <= agora() ? "vencido" : "ativo";

  /** Dados do contrato com o perfil da Novale escolhido no lugar da CONTRATADA. */
  async function dadosComPerfil(c: Contrato) {
    const r = await servicoDados.dadosDoContrato(c);
    const espelho = await repo.espelhoDoCodigo(c.codigo);
    const p = espelho ? await repo.perfilNovale(espelho.contratoId) : null;
    if (!p) return r;
    return { ...r, dados: { ...r.dados, contratada: { razaoSocial: p.nome, cnpj: p.cnpj ?? "", endereco: p.endereco ?? "", representante: p.representante ?? "" } } };
  }

  app.get<{ Params: { codigo: string } }>("/adm/contratos/:codigo/perfil-novale", async (req) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    const espelho = await repo.espelhoDoCodigo(c.codigo);
    return { perfilId: espelho ? ((await repo.perfilNovale(espelho.contratoId))?.id ?? null) : null };
  });

  app.put<{ Params: { codigo: string }; Body: { perfilId?: unknown } }>("/adm/contratos/:codigo/perfil-novale", async (req) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    exigirAprovado(c);
    const id = req.body?.perfilId;
    if (id !== null && (typeof id !== "string" || !UUID.test(id))) throw new ErroDominio("Perfil inválido.", 422);
    const { contratoId } = await repo.garantirEspelho(c.codigo, c.titulo, c.empresa);
    if ((await repo.definirPerfilNovale(contratoId, id)) === "perfil_invalido") throw new ErroDominio("Perfil inválido.", 422);
    return { perfilId: id };
  });

  // PDF gerado pelo sistema no modelo da Novale, a partir das cláusulas aprovadas (provisório até a T-002).
  app.get<{ Params: { codigo: string } }>("/adm/contratos/:codigo/pdf-gerado", async (req, resposta) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    exigirAprovado(c);
    const { dados } = await dadosComPerfil(c);
    return resposta
      .header("Content-Type", "application/pdf")
      .header("Content-Disposition", `attachment; filename="${c.codigo}.pdf"`)
      .send(pdfDoContrato(dados, c.codigo));
  });

  // Resumo organizado do que vai no PDF (partes, valor, módulos, pagamentos, cláusulas e campos em branco).
  app.get<{ Params: { codigo: string } }>("/adm/contratos/:codigo/resumo", async (req) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    exigirAprovado(c);
    const { dados: d, fonte } = await dadosComPerfil(c);
    const falta = (rotulo: string, v?: string) => (v && v.trim() ? [] : [rotulo]);
    return {
      codigo: c.codigo,
      fonte,
      titulo: d.titulo,
      programa: d.programa,
      contratada: d.contratada,
      contratante: d.contratante,
      valorTotal: d.valorTotal ?? null,
      pagamentos: d.pagamentos,
      modulos: d.modulos,
      cronograma: d.cronograma,
      clausulas: d.clausulas.map((x, i) => ({ numero: i + 1, titulo: x.titulo, itens: x.itens.length })),
      camposEmBranco: [
        ...falta("Contratada: CNPJ", d.contratada.cnpj), ...falta("Contratada: endereço", d.contratada.endereco), ...falta("Contratada: representante", d.contratada.representante),
        ...falta("Contratante: CNPJ", d.contratante.cnpj), ...falta("Contratante: endereço", d.contratante.endereco), ...falta("Contratante: representante", d.contratante.representante),
        ...(d.concorrentes.length === 0 ? ["Anexo III: concorrentes diretos"] : []),
      ],
    };
  });

  // IA simulada: a mensagem pronta vira um contrato em PDF (para ver o modelo; não grava nada).
  app.post<{ Body: { mensagem?: unknown } }>("/adm/pdf-simulado", async (req, resposta) => {
    await exigirAdm(req);
    const m = req.body?.mensagem;
    if (typeof m !== "string" || !m.trim() || m.length > 4000) throw new ErroDominio("Mensagem inválida (1 a 4000 caracteres).", 422);
    return resposta.header("Content-Type", "application/pdf").header("Content-Disposition", 'attachment; filename="contrato-simulado.pdf"').send(pdfDoContrato(simularIA(m)));
  });

  app.get<{ Params: { codigo: string } }>("/adm/contratos/:codigo/envio", async (req) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    const podeEnviar = c.elaboracao === "Aprovada internamente";
    const espelho = await repo.espelhoDoCodigo(c.codigo);
    if (!espelho) return { podeEnviar, pdf: null, link: null, assinado: null };
    const d = await repo.dados(espelho.contratoId);
    return {
      podeEnviar,
      pdf: d.pdf,
      link: d.link ? { id: d.link.id, estado: estadoDoLink(d.link), expiraEm: d.link.expiraEm } : null,
      assinado: d.assinado,
    };
  });

  app.put<{ Params: { codigo: string } }>("/adm/contratos/:codigo/pdf", async (req, resposta) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    exigirAprovado(c);
    const corpo = req.body;
    if (!Buffer.isBuffer(corpo)) throw new ErroDominio("Envie o PDF do contrato.", 415);
    if (corpo.length === 0 || corpo.subarray(0, 5).toString("latin1") !== "%PDF-") throw new ErroDominio("O arquivo não é um PDF válido.", 422);
    const { contratoId } = await repo.garantirEspelho(c.codigo, c.titulo, c.empresa);
    const prox = await repo.proximoCaminhoPdf(contratoId);
    try {
      await armazenamento.enviar(prox.caminho, corpo);
      await repo.registrarVersaoPdf(contratoId, prox.versao, prox.caminho, createHash("sha256").update(corpo).digest("hex"), nomeSeguro(req.headers["x-nome-arquivo"]));
    } catch {
      await armazenamento.remover(prox.caminho).catch(() => undefined);
      throw new ErroDominio("Não foi possível guardar o PDF agora. Tente novamente.", 502);
    }
    return resposta.status(201).send({ versao: prox.versao });
  });

  app.post<{ Params: { codigo: string }; Body: { validadeDias?: unknown } }>("/adm/contratos/:codigo/link", async (req, resposta) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    exigirAprovado(c);
    const dias = req.body?.validadeDias ?? LIMITES_EMPRESA.validadePadraoDias;
    if (typeof dias !== "number" || !Number.isInteger(dias) || dias < 1 || dias > LIMITES_EMPRESA.validadeMaximaDias)
      throw new ErroDominio(`A validade deve ser de 1 a ${LIMITES_EMPRESA.validadeMaximaDias} dias.`, 422);
    const espelho = await repo.espelhoDoCodigo(c.codigo);
    if (!espelho || !(await repo.dados(espelho.contratoId)).pdf) throw new ErroDominio("Anexe o PDF do contrato antes de gerar o link.", 409);
    await links.revogarAtivosDoContrato(espelho.contratoId); // um link ativo por contrato
    const token = randomBytes(32).toString("base64url");
    const expiraEm = new Date(agora() + dias * 86_400_000).toISOString();
    const link = await links.criar(espelho.contratoId, espelho.empresaId, hashToken(token), expiraEm);
    return resposta.status(201).send({ id: link.id, caminho: `/empresa/${token}`, expiraEm }); // o token só existe nesta resposta
  });

  app.get<{ Params: { codigo: string } }>("/adm/contratos/:codigo/assinado", async (req) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    const espelho = await repo.espelhoDoCodigo(c.codigo);
    const a = espelho ? await repo.caminhoAssinado(espelho.contratoId) : null;
    if (!a) throw new ErroDominio("Ainda não há arquivo assinado.", 404);
    const url = await armazenamento.linkTemporario(a.caminho, LIMITES_EMPRESA.linkTemporarioSegundos);
    return { url, nome: a.nome, validoPorSegundos: LIMITES_EMPRESA.linkTemporarioSegundos };
  });
}
