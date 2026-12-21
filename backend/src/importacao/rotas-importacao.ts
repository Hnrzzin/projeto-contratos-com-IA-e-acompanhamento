// Item C: importar contrato existente (já assinado). ADM cadastra dados básicos, anexa o PDF assinado (armazenamento
// privado); as etapas recorrentes são montadas depois, no detalhe do contrato (ou vêm no pedido, no modelo antigo). Sem valores e sem dados bancários.
import { diaDeNegocio } from "../data-negocio.js";
import { createHash } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Papel } from "../auth/tipos-auth.js";
import type { BancoContratos } from "../banco.js";
import { LIMITES_EMPRESA, type Armazenamento, type RepositorioLinks } from "../empresa/tipos-empresa.js";
import type { RepositorioEnvio } from "../envio/tipos-envio.js";
import { guardarPdf, pareceUmPdf } from "../empresa/guardar-pdf.js";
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
  /** D-142: pode ficar vazio (contrato sem data final); o ADM preenche depois, se quiser. */
  vigenciaFim: string | null;
  iniciarEm: string; // AAAA-MM
  /** Perfil da Novale que é a CONTRATADA (opcional). */
  perfilId: string | null;
  etapas: EtapaModelo[];
  pontuais: EtapaPontual[];
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PERFIL_INVALIDO = "Perfil da Novale inválido. Escolha um da lista ou deixe em branco.";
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
  for (const [k, rot] of [["assinadoEm", "a data de assinatura"], ["vigenciaInicio", "o início da vigência"]] as const) {
    if (typeof datas[k] !== "string" || !dataValida(datas[k] as string)) throw new ErroDominio(`Informe ${rot} (AAAA-MM-DD).`, 422);
  }
  const { assinadoEm, vigenciaInicio } = datas as Record<string, string>;
  // Fim da vigência é opcional: vazio vira null e nada é calculado no lugar (D-142). Se vier, tem de ser uma data válida.
  const fimBruto = datas.vigenciaFim;
  const vigenciaFim = fimBruto === undefined || fimBruto === null || fimBruto === "" ? null : fimBruto;
  if (vigenciaFim !== null && (typeof vigenciaFim !== "string" || !dataValida(vigenciaFim))) throw new ErroDominio("Informe o fim da vigência (AAAA-MM-DD) ou deixe em branco.", 422);
  if (vigenciaFim !== null && vigenciaFim < vigenciaInicio!) throw new ErroDominio("O fim da vigência não pode ser antes do início.", 422);

  const d = new Date(diaDeNegocio(agora));
  const padrao = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 7);
  const iniciarEm = x.iniciarEm === undefined || x.iniciarEm === "" ? padrao : x.iniciarEm;
  if (typeof iniciarEm !== "string" || !MES.test(iniciarEm)) throw new ErroDominio("Informe o mês de início (AAAA-MM).", 422);
  if (vigenciaFim !== null && iniciarEm > vigenciaFim.slice(0, 7)) throw new ErroDominio("O mês de início é depois do fim da vigência.", 422);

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
  const perfilId = x.perfilId === undefined || x.perfilId === null || x.perfilId === "" ? null : x.perfilId;
  if (perfilId !== null && (typeof perfilId !== "string" || !UUID.test(perfilId))) throw new ErroDominio(PERFIL_INVALIDO, 422);
  if (vigenciaFim === null && etapas.length > 0) throw new ErroDominio("Para criar etapas mensais aqui, informe o fim da vigência. Sem data final, crie as etapas recorrentes no detalhe do contrato.", 422);
  return { titulo, empresa, codigoReferencia, assinadoEm, vigenciaInicio, vigenciaFim, iniciarEm, perfilId, etapas, pontuais };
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
  if (p.vigenciaFim === null) return []; // sem data final não há onde parar a repetição; a validação já recusa etapas mensais nesse caso
  const fim = p.vigenciaFim;
  const [ai, mi] = p.iniciarEm.split("-").map(Number) as [number, number];
  const [af, mf] = fim.split("-").map(Number) as [number, number];
  const meses = Math.min(MAX_REPETICOES, (af - ai) * 12 + (mf - mi) + 1);
  return p.etapas.map((e) => {
    const dd = String(e.dia).padStart(2, "0");
    const ultimo = new Date(Date.UTC(ai, mi - 1 + meses - 1, e.dia)).toISOString().slice(0, 10);
    return { nome: e.nome, tipo: e.tipo, prazo: `${p.iniciarEm}-${dd}`, recorrencia: "mensal", ate: ultimo < fim ? ultimo : fim, ...(e.responsavel ? { responsavelNome: e.responsavel } : {}) };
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
    return q;
  }

  const emAndamento = new Set<string>();

  // 1) Cria o contrato como "Assinada" + origem "importado", confirma as assinaturas e monta o acompanhamento do modelo.
  app.post("/adm/importacoes", async (req, resposta) => {
    await exigirAdm(req);
    const p = validarPedido(req.body, agora());
    const etapasMensais = etapasDoModelo(p);
    const modulos: ModuloNovo[] = [
      ...(etapasMensais.length > 0 ? [{ numero: 1, nome: "Rotina mensal", descricao: "Fluxo mensal do contrato importado.", etapas: etapasMensais }] : []),
      ...modulosDasPontuais(p, etapasMensais.length > 0 ? 2 : 1),
    ];
    if (p.perfilId && !(await envio.ehPerfilNovale(p.perfilId))) throw new ErroDominio(PERFIL_INVALIDO, 422); // antes de criar qualquer coisa
    // Mesmo pedido repetido (clique duplo ou nova tentativa) retoma o mesmo contrato em vez de criar outro.
    const chave = createHash("sha256").update(JSON.stringify(p)).digest("hex");
    if (emAndamento.has(chave)) throw new ErroDominio("Este cadastro já está em andamento.", 409);
    emAndamento.add(chave);
    try {
      let c = await banco.buscarImportacao(chave);
      if (c && !c.importacaoPendente) return resposta.status(201).send({ codigo: c.codigo });
      c ??= await banco.criarContrato({
        titulo: p.titulo,
        empresa: p.empresa,
        responsavel: "Administrador",
        etapa: "gestao",
        elaboracao: "Aprovada internamente",
        assinatura: "Assinada",
        vigencia: "Vigente internamente",
        ...(p.vigenciaFim ? { vigenciaAte: p.vigenciaFim } : {}),
        origem: "importado",
        ...(p.codigoReferencia ? { codigoReferencia: p.codigoReferencia } : {}),
        assinadoEm: p.assinadoEm,
        vigenciaInicio: p.vigenciaInicio,
        clausulas: [],
        mensagens: [],
        importacaoChave: chave,
        importacaoPendente: true,
      });
      try {
        // Cada passo pode ser repetido sem efeito em dobro.
        const { contratoId } = await envio.garantirEspelho(c);
        if (p.perfilId && (await envio.definirPerfilNovale(contratoId, p.perfilId)) !== "ok") throw new ErroDominio(PERFIL_INVALIDO, 422);
        await envio.marcarImportado(contratoId, { codigoReferencia: p.codigoReferencia, assinadoEm: p.assinadoEm, vigenciaInicio: p.vigenciaInicio, vigenciaFim: p.vigenciaFim });
        if (modulos.length > 0 && !(await acomp.temModulos(contratoId))) await acomp.criarEstrutura(contratoId, modulos);
        await acomp.confirmarAssinaturas(contratoId, new Date(agora()));
      } catch (e) {
        if (e instanceof ErroDominio) {
          await banco.encerrarImportacao(c.codigo, "desistida");
          throw e;
        }
        throw new ErroDominio("Não foi possível cadastrar o contrato agora. Tente novamente: o cadastro continua de onde parou.", 502);
      }
      await banco.encerrarImportacao(c.codigo, "concluida");
      return resposta.status(201).send({ codigo: c.codigo });
    } finally {
      emAndamento.delete(chave);
    }
  });

  // Pedidos à IA usados hoje neste computador (null quando não há limite diário, como na IA simulada).
  app.get("/adm/importacoes/uso-ia", async (req) => {
    await exigirAdm(req);
    return { uso: servicoDados.usoDoDia?.() ?? null };
  });

  // Opcional: a IA sugere os dados básicos a partir do PDF. NÃO grava nada; a administradora revisa e confirma no formulário.
  // Só para PDF fictício ou anonimizado enquanto a política de dados dos provedores (P-56) não for decidida.
  app.post("/adm/importacoes/sugestao", async (req) => {
    await exigirAdm(req);
    const corpo = req.body;
    if (!Buffer.isBuffer(corpo)) throw new ErroDominio("Envie o PDF do contrato.", 415);
    if (corpo.length === 0 || corpo.length > LIMITES_EMPRESA.tamanhoMaximoBytes || !pareceUmPdf(corpo))
      throw new ErroDominio("O arquivo não é um PDF válido (até 20 MB).", 422);
    if (!servicoDados.sugerirImportacao) throw new ErroDominio("A leitura do PDF por IA não está ligada neste ambiente. Preencha os dados à mão.", 409);
    if (servicoDados.modo !== "simulada" && req.headers["x-confirmo-envio-ia"] !== "1") throw new ErroDominio("Confirme o envio do documento à IA externa.", 409);
    return servicoDados.sugerirImportacao(corpo);
  });

  // 2) Anexa (ou troca) o PDF assinado, em armazenamento privado. Só contrato importado.
  app.put<{ Params: { codigo: string } }>("/adm/importacoes/:codigo/pdf", async (req, resposta) => {
    await exigirAdm(req);
    const c = await banco.buscarContrato(req.params.codigo);
    if (!c || c.origem !== "importado") throw new ErroDominio("Contrato importado não encontrado.", 404);
    const corpo = req.body;
    if (!Buffer.isBuffer(corpo)) throw new ErroDominio("Envie o PDF do contrato.", 415);
    if (corpo.length === 0 || corpo.length > LIMITES_EMPRESA.tamanhoMaximoBytes || !pareceUmPdf(corpo))
      throw new ErroDominio("O arquivo não é um PDF válido (até 20 MB).", 422);
    const espelho = await envio.espelhoDoContrato(c);
    if (!espelho) throw new ErroDominio("Contrato importado não encontrado.", 404);
    try {
      const nome = decodeURIComponentSeguro(req.headers["x-nome-arquivo"]);
      await guardarPdf(armazenamento, `${espelho.contratoId}/assinado`, corpo, (caminho, hash) => links.registrarVersaoAssinada(espelho.contratoId, caminho, hash, nome));
    } catch {
      throw new ErroDominio("Não foi possível guardar o PDF agora. Tente novamente.", 502);
    }
    return resposta.status(201).send({ guardado: true });
  });

  // 3) O ADM conclui a etapa em nome do responsável; fica registrado quem concluiu, em nome de quem e quando.
  app.post<{ Params: { id: string } }>("/adm/etapas/:id/concluir", async (req, resposta) => {
    const q = await exigirAdm(req);
    // Observação opcional (até 1000 caracteres), validada antes de concluir; só espaços = sem observação.
    const bruta = (req.body as { observacao?: unknown } | null | undefined)?.observacao;
    if (bruta !== undefined && bruta !== null && typeof bruta !== "string") throw new ErroDominio("Observação inválida.", 422);
    const texto = (bruta ?? "").trim();
    if (texto.length > 1000) throw new ErroDominio("A observação pode ter até 1000 caracteres.", 422);
    const r = await acomp.concluirPeloAdm(req.params.id, new Date(agora()), texto ? { texto, autor: { id: q.id, nome: q.email } } : undefined);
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
