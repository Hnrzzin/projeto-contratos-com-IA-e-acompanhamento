// Item C: importar contrato existente (já assinado). ADM cadastra dados básicos, anexa o PDF assinado (armazenamento
// privado); as etapas recorrentes são montadas depois, no detalhe do contrato (ou vêm no pedido, no modelo antigo). Sem valores e sem dados bancários.
import { createHash } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Papel } from "../auth/tipos-auth.js";
import type { BancoContratos } from "../banco.js";
import { LIMITES_EMPRESA, type Armazenamento, type RepositorioLinks } from "../empresa/tipos-empresa.js";
import type { RepositorioEnvio } from "../envio/tipos-envio.js";
import { criarProvedorSimulado, criarServicoDados, type ServicoDados } from "../ia/servico.js";
import { ErroDominio } from "../tipos.js";
import type { EtapaNova, ModuloNovo, RepositorioAcomp, TipoEtapa } from "../acompanhamento/tipos-acomp.js";

type Identificar = (req: FastifyRequest) => Promise<{ id: string; email: string; papel: Papel } | null>;

export interface DependenciasImportacao {
  agora?: () => number;
}

export interface EtapaModelo { nome: string; dia: number; tipo: TipoEtapa; responsavel: string | null }
/** Etapa com data certa (entrega, validação, pagamento, marco); `concluida` = já foi feita (a administradora marca na importação). */
export interface EtapaPontual { nome: string; data: string; tipo: TipoEtapa; modulo: string; concluida: boolean }
export interface PedidoImportacao {
  titulo: string;
  empresa: string;
  codigoReferencia: string | null;
  assinadoEm: string;
  vigenciaInicio: string;
  vigenciaFim: string;
  iniciarEm: string; // AAAA-MM
  etapas: EtapaModelo[];
  pontuais: EtapaPontual[];
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const dataValida = (s: string) => DATA.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const MAX_PONTUAIS = 60;
const MODULO_PADRAO = "Etapas do contrato";
const MAX_REPETICOES = 60; // mesmo limite das etapas recorrentes existentes
export const DIA_MAXIMO = 28;

function texto(v: unknown, campo: string, max: number, obrigatorio = true): string | null {
  if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) {
    if (obrigatorio) throw new ErroDominio(`Informe ${campo}.`, 422);
    return null;
  }
  if (typeof v !== "string" || v.trim().length > max) throw new ErroDominio(`${campo[0]!.toUpperCase()}${campo.slice(1)} inválido (até ${max} caracteres).`, 422);
  return v.trim().replace(/[\u0000-\u001f]/g, " ");
}

/** Valida o pedido (sem confiar no que veio do navegador). `agora` só serve para o mês padrão (próximo mês). */
export function validarPedido(b: unknown, agora: number): PedidoImportacao {
  const x = (b ?? {}) as Record<string, unknown>;
  const titulo = texto(x.titulo, "o título do contrato", 200)!;
  const empresa = texto(x.empresa, "a empresa", 200)!;
  const codigoReferencia = texto(x.codigoReferencia, "o código do contrato", 60, false);
  const datas = { assinadoEm: x.assinadoEm, vigenciaInicio: x.vigenciaInicio, vigenciaFim: x.vigenciaFim } as Record<string, unknown>;
  for (const [k, rot] of [["assinadoEm", "a data de assinatura"], ["vigenciaInicio", "o início da vigência"], ["vigenciaFim", "o fim da vigência"]] as const) {
    if (typeof datas[k] !== "string" || !dataValida(datas[k] as string)) throw new ErroDominio(`Informe ${rot} (AAAA-MM-DD).`, 422);
  }
  const { assinadoEm, vigenciaInicio, vigenciaFim } = datas as Record<string, string>;
  if (vigenciaFim! < vigenciaInicio!) throw new ErroDominio("O fim da vigência não pode ser antes do início.", 422);

  const d = new Date(agora);
  const padrao = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 7);
  const iniciarEm = x.iniciarEm === undefined || x.iniciarEm === "" ? padrao : x.iniciarEm;
  if (typeof iniciarEm !== "string" || !MES.test(iniciarEm)) throw new ErroDominio("Informe o mês de início (AAAA-MM).", 422);
  if (iniciarEm > vigenciaFim!.slice(0, 7)) throw new ErroDominio("O mês de início é depois do fim da vigência.", 422);

  // As etapas recorrentes agora são montadas no detalhe do contrato; aqui são opcionais (compatível com o modelo antigo).
  const brutas = x.etapas === undefined || x.etapas === null ? [] : x.etapas;
  if (!Array.isArray(brutas) || brutas.length > 20) throw new ErroDominio("Informe até 20 etapas recorrentes.", 422);
  const etapas = brutas.map((e, i): EtapaModelo => {
    const o = (e ?? {}) as Record<string, unknown>;
    const n = i + 1;
    const nome = texto(o.nome, `o nome da etapa ${n}`, 160)!;
    const responsavel = texto(o.responsavel, `o responsável da etapa ${n}`, 80, false);
    if (typeof o.dia !== "number" || !Number.isInteger(o.dia) || o.dia < 1 || o.dia > DIA_MAXIMO) throw new ErroDominio(`O dia da etapa ${n} deve ser de 1 a ${DIA_MAXIMO}.`, 422);
    if (o.tipo !== "interna" && o.tipo !== "externa") throw new ErroDominio(`Informe se a etapa ${n} é interna ou externa.`, 422);
    return { nome, dia: o.dia, tipo: o.tipo, responsavel };
  });
  const brutasP = x.pontuais === undefined || x.pontuais === null ? [] : x.pontuais;
  if (!Array.isArray(brutasP) || brutasP.length > MAX_PONTUAIS) throw new ErroDominio(`Informe até ${MAX_PONTUAIS} etapas com data.`, 422);
  const pontuais = brutasP.map((e, i): EtapaPontual => {
    const o = (e ?? {}) as Record<string, unknown>;
    const n = i + 1;
    const nome = texto(o.nome, `o nome da etapa com data ${n}`, 160)!;
    if (typeof o.data !== "string" || !dataValida(o.data)) throw new ErroDominio(`Informe a data da etapa com data ${n} (AAAA-MM-DD).`, 422);
    if (o.tipo !== "interna" && o.tipo !== "externa") throw new ErroDominio(`Informe se a etapa com data ${n} é interna ou externa.`, 422);
    const modulo = texto(o.modulo, `o módulo da etapa com data ${n}`, 80, false) ?? MODULO_PADRAO;
    return { nome, data: o.data, tipo: o.tipo, modulo, concluida: o.concluida === true };
  });
  return { titulo, empresa, codigoReferencia, assinadoEm, vigenciaInicio, vigenciaFim, iniciarEm, etapas, pontuais };
}

/** Módulos das etapas com data: um por nome de módulo (ordem de aparição), numerados a partir de `primeiro`. */
export function modulosDasPontuais(p: PedidoImportacao, primeiro: number): ModuloNovo[] {
  const nomes = [...new Set(p.pontuais.map((e) => e.modulo))];
  return nomes.map((nome, i) => ({
    numero: primeiro + i,
    nome,
    descricao: "Etapas com data prevista no contrato importado.",
    etapas: p.pontuais
      .filter((e) => e.modulo === nome)
      .sort((a, b) => a.data.localeCompare(b.data))
      .map((e): EtapaNova => ({ nome: e.nome, tipo: e.tipo, prazo: e.data, recorrencia: "nenhuma", ...(e.concluida ? { concluida: true } : {}) })),
  }));
}

/** Monta o módulo recorrente mensal: do mês de início até o mês do fim da vigência (no máximo 60 repetições). */
export function etapasDoModelo(p: PedidoImportacao): EtapaNova[] {
  const [ai, mi] = p.iniciarEm.split("-").map(Number) as [number, number];
  const [af, mf] = p.vigenciaFim.split("-").map(Number) as [number, number];
  const meses = Math.min(MAX_REPETICOES, (af - ai) * 12 + (mf - mi) + 1);
  return p.etapas.map((e) => {
    const dd = String(e.dia).padStart(2, "0");
    const ultimo = new Date(Date.UTC(ai, mi - 1 + meses - 1, e.dia)).toISOString().slice(0, 10);
    return { nome: e.nome, tipo: e.tipo, prazo: `${p.iniciarEm}-${dd}`, recorrencia: "mensal", ate: ultimo, ...(e.responsavel ? { responsavelNome: e.responsavel } : {}) };
  });
}

export function registrarRotasImportacao(
  app: FastifyInstance,
  dep: DependenciasImportacao,
  envio: RepositorioEnvio,
  acomp: RepositorioAcomp,
  links: RepositorioLinks,
  armazenamento: Armazenamento,
  banco: BancoContratos,
  identificar: Identificar,
  servicoDados: ServicoDados = criarServicoDados(criarProvedorSimulado()),
) {
  const agora = dep.agora ?? Date.now;

  app.addHook("onSend", async (req, resposta) => {
    if (req.url.startsWith("/adm/importacoes") || req.url.startsWith("/adm/etapas/")) resposta.header("Cache-Control", "no-store");
  });
  async function exigirAdm(req: FastifyRequest) {
    const q = await identificar(req);
    if (!q) throw new ErroDominio("Sessão inválida ou expirada.", 401);
    if (q.papel !== "adm") throw new ErroDominio("Acesso restrito ao administrador.", 403);
  }

  // 1) Cria o contrato como "Assinada" + origem "importado", confirma as assinaturas e monta o acompanhamento do modelo.
  app.post("/adm/importacoes", async (req, resposta) => {
    await exigirAdm(req);
    const p = validarPedido(req.body, agora());
    const etapasMensais = etapasDoModelo(p);
    const modulos: ModuloNovo[] = [
      ...(etapasMensais.length > 0 ? [{ numero: 1, nome: "Rotina mensal", descricao: "Fluxo mensal do contrato importado.", etapas: etapasMensais }] : []),
      ...modulosDasPontuais(p, etapasMensais.length > 0 ? 2 : 1),
    ];
    const c = await banco.criarContrato({
      titulo: p.titulo,
      empresa: p.empresa,
      responsavel: "Administrador",
      etapa: "gestao",
      elaboracao: "Aprovada internamente",
      assinatura: "Assinada",
      vigencia: "Vigente internamente",
      vigenciaAte: p.vigenciaFim,
      origem: "importado",
      ...(p.codigoReferencia ? { codigoReferencia: p.codigoReferencia } : {}),
      assinadoEm: p.assinadoEm,
      vigenciaInicio: p.vigenciaInicio,
      clausulas: [],
      mensagens: [],
    });
    try {
      // Proteção: nunca reaproveitar um contrato espelhado que já existe com este código.
      if (await envio.espelhoDoCodigo(c.codigo)) throw new ErroDominio("Já existe um contrato com este código no banco. Nada foi alterado.", 409);
      const { contratoId } = await envio.garantirEspelho(c.codigo, p.titulo, p.empresa);
      await envio.marcarImportado(contratoId, { codigoReferencia: p.codigoReferencia, assinadoEm: p.assinadoEm, vigenciaInicio: p.vigenciaInicio, vigenciaFim: p.vigenciaFim });
      if (modulos.length > 0) await acomp.criarEstrutura(contratoId, modulos);
      await acomp.confirmarAssinaturas(contratoId, new Date(agora()));
    } catch (e) {
      if (e instanceof ErroDominio) throw e;
      throw new ErroDominio("Não foi possível cadastrar o contrato agora. Tente novamente.", 502);
    }
    return resposta.status(201).send({ codigo: c.codigo });
  });

  // Opcional: a IA sugere os dados básicos a partir do PDF. NÃO grava nada; a administradora revisa e confirma no formulário.
  // Só para PDF fictício ou anonimizado enquanto a política de dados dos provedores (P-56) não for decidida.
  app.post("/adm/importacoes/sugestao", async (req) => {
    await exigirAdm(req);
    const corpo = req.body;
    if (!Buffer.isBuffer(corpo)) throw new ErroDominio("Envie o PDF do contrato.", 415);
    if (corpo.length === 0 || corpo.length > LIMITES_EMPRESA.tamanhoMaximoBytes || corpo.subarray(0, 5).toString("latin1") !== "%PDF-")
      throw new ErroDominio("O arquivo não é um PDF válido (até 20 MB).", 422);
    if (!servicoDados.sugerirImportacao) throw new ErroDominio("A leitura do PDF por IA não está ligada neste ambiente. Preencha os dados à mão.", 409);
    return servicoDados.sugerirImportacao(corpo);
  });

  // 2) Anexa (ou troca) o PDF assinado, em armazenamento privado. Só contrato importado.
  app.put<{ Params: { codigo: string } }>("/adm/importacoes/:codigo/pdf", async (req, resposta) => {
    await exigirAdm(req);
    const c = await banco.buscarContrato(req.params.codigo);
    if (!c || c.origem !== "importado") throw new ErroDominio("Contrato importado não encontrado.", 404);
    const corpo = req.body;
    if (!Buffer.isBuffer(corpo)) throw new ErroDominio("Envie o PDF do contrato.", 415);
    if (corpo.length === 0 || corpo.length > LIMITES_EMPRESA.tamanhoMaximoBytes || corpo.subarray(0, 5).toString("latin1") !== "%PDF-")
      throw new ErroDominio("O arquivo não é um PDF válido (até 20 MB).", 422);
    const espelho = await envio.espelhoDoCodigo(c.codigo);
    if (!espelho) throw new ErroDominio("Contrato importado não encontrado.", 404);
    let caminho: string | null = null;
    try {
      const prox = await links.proximoCaminhoAssinado(espelho.contratoId);
      caminho = prox.caminho;
      await armazenamento.enviar(prox.caminho, corpo);
      const nome = decodeURIComponentSeguro(req.headers["x-nome-arquivo"]);
      await links.registrarVersaoAssinada(espelho.contratoId, prox.versao, prox.caminho, createHash("sha256").update(corpo).digest("hex"), nome);
    } catch {
      if (caminho) await armazenamento.remover(caminho).catch(() => undefined);
      throw new ErroDominio("Não foi possível guardar o PDF agora. Tente novamente.", 502);
    }
    return resposta.status(201).send({ guardado: true });
  });

  // 3) O ADM conclui a etapa em nome do responsável; fica registrado quem concluiu, em nome de quem e quando.
  app.post<{ Params: { id: string } }>("/adm/etapas/:id/concluir", async (req, resposta) => {
    await exigirAdm(req);
    const r = await acomp.concluirPeloAdm(req.params.id, new Date(agora()));
    if (r === "etapa_inexistente") throw new ErroDominio("Etapa não encontrada.", 404);
    if (r === "ja_concluida") throw new ErroDominio("Esta etapa já foi concluída.", 409);
    return resposta.status(204).send();
  });
}

function decodeURIComponentSeguro(v: unknown): string {
  let s = typeof v === "string" ? v : "";
  try {
    s = decodeURIComponent(s);
  } catch {
    /* mantém o texto */
  }
  return s.replace(/[^\p{L}\p{N}._ -]/gu, "").trim().slice(0, 120) || "contrato-assinado.pdf";
}
