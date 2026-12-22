// Envio e assinatura nos detalhes do contrato (ADM). Reaproveita links, armazenamento e regras da T-029.
import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { BancoContratos } from "../banco.js";
import type { Papel } from "../auth/tipos-auth.js";
import { hashToken } from "../empresa/rotas-empresa.js";
import { LIMITES_EMPRESA, type Armazenamento, type RepositorioLinks } from "../empresa/tipos-empresa.js";
import { ErroDominio, type Contrato } from "../tipos.js";
import type { EstadoLink, RepositorioEnvio, PerfilNovale } from "./tipos-envio.js";
import { guardarPdf, pareceUmPdf } from "../empresa/guardar-pdf.js";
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

  /** A contratante só substitui o que a IA leu quando foi escolhida (nome diferente) ou tem dados de cadastro. */
  const escolhida = (t: PerfilNovale | null, c: Contrato) => (t && (t.cnpj || t.endereco || t.representante || t.nome !== c.empresa) ? t : null);
  const parteDe = (p: PerfilNovale) => ({ razaoSocial: p.nome, cnpj: p.cnpj ?? "", endereco: p.endereco ?? "", representante: p.representante ?? "" });

  /** Dados do contrato com o perfil da Novale e a contratante do cadastro nos lugares certos. */
  async function dadosComPerfil(c: Contrato) {
    const r = await servicoDados.dadosDoContrato(c);
    const espelho = await repo.espelhoDoContrato(c);
    if (!espelho) return r;
    const p = await repo.perfilNovale(espelho.contratoId);
    const t = escolhida(await repo.contratante(espelho.contratoId), c);
    return { ...r, dados: { ...r.dados, ...(p ? { contratada: parteDe(p) } : {}), ...(t ? { contratante: parteDe(t) } : {}) } };
  }

  app.get<{ Params: { codigo: string } }>("/adm/contratos/:codigo/contratante", async (req) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    const espelho = await repo.espelhoDoContrato(c);
    return { empresaId: espelho ? (escolhida(await repo.contratante(espelho.contratoId), c)?.id ?? null) : null };
  });

  app.put<{ Params: { codigo: string }; Body: { empresaId?: unknown } }>("/adm/contratos/:codigo/contratante", async (req) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    exigirAprovado(c);
    const id = req.body?.empresaId;
    if (id !== null && (typeof id !== "string" || !UUID.test(id))) throw new ErroDominio("Empresa inválida.", 422);
    const { contratoId } = await repo.garantirEspelho(c);
    if ((await repo.definirContratante(contratoId, id, c.empresa)) === "empresa_invalida") throw new ErroDominio("Empresa inválida.", 422);
    return { empresaId: id };
  });

  app.get<{ Params: { codigo: string } }>("/adm/contratos/:codigo/perfil-novale", async (req) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    const espelho = await repo.espelhoDoContrato(c);
    return { perfilId: espelho ? ((await repo.perfilNovale(espelho.contratoId))?.id ?? null) : null };
  });

  app.put<{ Params: { codigo: string }; Body: { perfilId?: unknown } }>("/adm/contratos/:codigo/perfil-novale", async (req) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    exigirAprovado(c);
    const id = req.body?.perfilId;
    if (id !== null && (typeof id !== "string" || !UUID.test(id))) throw new ErroDominio("Perfil inválido.", 422);
    const { contratoId } = await repo.garantirEspelho(c);
    if ((await repo.definirPerfilNovale(contratoId, id)) === "perfil_invalido") throw new ErroDominio("Perfil inválido.", 422);
    return { perfilId: id };
  });

  // PDF gerado pelo sistema no modelo da Novale, a partir das cláusulas aprovadas (provisório até a T-002).
  app.get<{ Params: { codigo: string } }>("/adm/contratos/:codigo/pdf-gerado", async (req, resposta) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    exigirAprovado(c);
    if (!c.clausulas.some((x) => x.estado !== "Rejeitada")) throw new ErroDominio("Este contrato não tem cláusulas no sistema: use o PDF assinado anexado.", 409);
    const { dados, fonte } = await dadosComPerfil(c);
    return resposta
      .header("Content-Type", "application/pdf")
      .header("Content-Disposition", `attachment; filename="${c.codigo}.pdf"`)
      .header("X-Fonte-Dados", fonte) // "local": a IA não leu; a tela avisa que o PDF saiu incompleto
      .send(pdfDoContrato(dados, c.codigo, fonte === "simulada" || c.minutaSimulada === true));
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
      simulado: fonte === "simulada" || c.minutaSimulada === true,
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
    return resposta.header("Content-Type", "application/pdf").header("Content-Disposition", 'attachment; filename="contrato-simulado.pdf"').send(pdfDoContrato(simularIA(m), undefined, true));
  });

  // Para a lista mostrar "assinatura recebida" antes da confirmação do ADM.
  app.get("/adm/assinaturas-recebidas", async (req) => {
    await exigirAdm(req);
    const [recebidos, contratos] = await Promise.all([repo.recebidos(), banco.listarContratos()]);
    // Só o que pertence ao contrato desta base: um código reaproveitado não herda o assinado de outro (INT-02).
    const meus = recebidos.filter((r) => contratos.some((c) => c.codigo === r.codigo && (!c.espelhoId || c.espelhoId === r.id)));
    return { codigos: [...new Set(meus.map((r) => r.codigo))] };
  });

  // Aviso do sino: a empresa enviou o assinado e o ADM ainda não confirmou. Mesma regra do rótulo "Assinatura recebida, aguardando confirmação".
  app.get("/adm/avisos-assinatura", async (req) => {
    await exigirAdm(req);
    const [recebidos, contratos] = await Promise.all([repo.recebidos(), banco.listarContratos()]);
    const aguardando = contratos.filter(
      (c) =>
        c.origem !== "importado" && c.elaboracao === "Aprovada internamente" && !["Enviada", "Parcialmente assinada", "Assinada", "Formalizada"].includes(c.assinatura ?? "") &&
        recebidos.some((r) => r.codigo === c.codigo && (!c.espelhoId || c.espelhoId === r.id)),
    );
    return aguardando.map((c) => ({
      contrato: c.codigo,
      titulo: c.titulo,
      mensagem: `${c.empresa === "Empresa a definir" ? "A empresa" : c.empresa} enviou o contrato assinado. Confira e confirme; depois já pode delegar as etapas à equipe.`,
    }));
  });

  app.get<{ Params: { codigo: string } }>("/adm/contratos/:codigo/envio", async (req) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    const podeEnviar = c.elaboracao === "Aprovada internamente";
    const espelho = await repo.espelhoDoContrato(c);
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
    if (corpo.length === 0 || !pareceUmPdf(corpo)) throw new ErroDominio("O arquivo não é um PDF válido.", 422);
    const { contratoId } = await repo.garantirEspelho(c);
    const nome = nomeSeguro(req.headers["x-nome-arquivo"]);
    let versao: number;
    try {
      versao = await guardarPdf(armazenamento, `${contratoId}/contrato`, corpo, (caminho, hash) => repo.registrarVersaoPdf(contratoId, caminho, hash, nome));
    } catch {
      throw new ErroDominio("Não foi possível guardar o PDF agora. Tente novamente.", 502);
    }
    return resposta.status(201).send({ versao });
  });

  app.post<{ Params: { codigo: string }; Body: { validadeDias?: unknown } }>("/adm/contratos/:codigo/link", async (req, resposta) => {
    await exigirAdm(req);
    const c = await contratoDaElaboracao(req.params.codigo);
    exigirAprovado(c);
    const dias = req.body?.validadeDias ?? LIMITES_EMPRESA.validadePadraoDias;
    if (typeof dias !== "number" || !Number.isInteger(dias) || dias < 1 || dias > LIMITES_EMPRESA.validadeMaximaDias)
      throw new ErroDominio(`A validade deve ser de 1 a ${LIMITES_EMPRESA.validadeMaximaDias} dias.`, 422);
    const espelho = await repo.espelhoDoContrato(c);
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
    const espelho = await repo.espelhoDoContrato(c);
    const a = espelho ? await repo.caminhoAssinado(espelho.contratoId) : null;
    if (!a) throw new ErroDominio("Ainda não há arquivo assinado.", 404);
    const url = await armazenamento.linkTemporario(a.caminho, LIMITES_EMPRESA.linkTemporarioSegundos);
    return { url, nome: a.nome, validoPorSegundos: LIMITES_EMPRESA.linkTemporarioSegundos };
  });
}
