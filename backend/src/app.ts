import { anunciouSemMudar, respostaComPergunta } from "./ia/faltando.js";
import { randomUUID } from "node:crypto";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import type { BancoContratos } from "./banco.js";
import { criarBancoSimulado } from "./banco-simulado.js";
import { registrarRotasAuth } from "./auth/rotas-auth.js";
import type { DependenciasAuth } from "./auth/tipos-auth.js";
import { mascararUrl, registrarRotasEmpresa } from "./empresa/rotas-empresa.js";
import type { DependenciasEmpresa } from "./empresa/tipos-empresa.js";
import { registrarRotasEnvio, type DependenciasEnvio } from "./envio/rotas-envio.js";
import type { ServicoDados } from "./ia/servico.js";
import { blocoDeAnexos } from "./ia/servico.js";
import { registrarRotasAcomp } from "./acompanhamento/rotas-acomp.js";
import type { DependenciasAcomp } from "./acompanhamento/tipos-acomp.js";
import { registrarRotasImportacao } from "./importacao/rotas-importacao.js";
import { registrarRotasGestao } from "./gestao/rotas-gestao.js";
import { registrarRotasCadastros } from "./cadastros/rotas-cadastros.js";
import type { DependenciasCadastros } from "./cadastros/tipos-cadastros.js";
import type { DependenciasGestao } from "./gestao/tipos-gestao.js";
import { extrairTexto, LIMITE_ARQUIVO_BYTES } from "./documentos/extrair-texto.js";
import { montarMinuta, responderAssistente } from "./respostas-ia.js";
import { conferir } from "./conferencia/conferir.js";
import type { FontesConferencia } from "./conferencia/supabase-conferencia.js";
import { ErroDominio, type Mensagem, type Contrato } from "./tipos.js";

const AUTOR_USUARIO = "Administrador"; // quem elabora é o ADM; mesmo nome usado na importação
const AUTOR_IA = "Assistente Novale";

function hora(): string {
  return new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

const LIMITE_TEXTO_ANEXO = 30_000;
type AnexoLido = { arquivo: string; tamanho: string; texto: string };

const formatarTamanho = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** Anexo da conversa: o texto já foi lido no computador (rota /elaboracoes/anexo); aqui só se valida o que o navegador devolveu. */
function anexoValido(v: unknown): AnexoLido | null {
  if (v === undefined || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.arquivo !== "string" || !o.arquivo.trim() || o.arquivo.length > 200 || typeof o.tamanho !== "string" || o.tamanho.length > 20 || typeof o.texto !== "string" || o.texto.length > LIMITE_TEXTO_ANEXO)
    throw new ErroDominio("Anexo inválido. Anexe o arquivo de novo.", 422);
  return { arquivo: o.arquivo.trim().replace(/[\u0000-\u001f]/g, " "), tamanho: o.tamanho, texto: o.texto };
}

/** Um ou mais arquivos na mesma mensagem, tratados como um anexo só; `partes` é o que se guarda, arquivo por arquivo. */
function anexosValidos(v: unknown): (AnexoLido & { partes: AnexoLido[] }) | null {
  const partes = (Array.isArray(v) ? v : [v]).map(anexoValido).filter((a): a is AnexoLido => a !== null);
  if (partes.length === 0) return null;
  if (partes.length > 5 || partes.reduce((t, a) => t + a.texto.length, 0) > 2 * LIMITE_TEXTO_ANEXO)
    throw new ErroDominio("Envie até 5 arquivos, com no máximo 60 mil caracteres juntos; o restante vai em outra mensagem.", 422);
  if (partes.length === 1) return { ...partes[0]!, partes };
  return { arquivo: partes.map((a) => a.arquivo).join(", "), tamanho: partes.map((a) => a.tamanho).join(", "), texto: blocoDeAnexos(partes), partes };
}

/** Mensagem do usuário; com anexo, o texto pode vir vazio. */
function mensagemComAnexo(v: unknown, anexo: AnexoLido | null): string {
  if (anexo && (v === undefined || v === null || (typeof v === "string" && v.trim() === ""))) return "Segue o documento em anexo.";
  return textoValido(v);
}

/** Aviso do anexo na resposta. Com a IA real, o texto do anexo foi enviado ao provedor; no modelo simulado ele só foi lido no computador e ajudou a escolher o modelo de minuta. */
const avisoAnexo = (a: AnexoLido, comIA = false, naoEnviado = false) =>
  naoEnviado
    ? ` O texto do anexo "${a.arquivo}" não foi enviado à IA externa (envio de documentos desligado ou não confirmado).`
    : comIA
    ? ` Usei o anexo "${a.arquivo}" (${a.texto.length.toLocaleString("pt-BR")} caracteres) para montar a minuta; confira cada cláusula.`
    : ` Li o anexo "${a.arquivo}" (${a.texto.length.toLocaleString("pt-BR")} caracteres) no computador, mas o assistente está no modo simulado: o anexo só ajudou a escolher o modelo de minuta.`;

function textoValido(v: unknown): string {
  if (typeof v !== "string" || v.trim().length === 0 || v.length > 2000) throw new ErroDominio("Informe uma mensagem de até 2000 caracteres.", 422);
  return v.trim();
}

export function criarApp(banco: BancoContratos = criarBancoSimulado(), logger = false, auth?: DependenciasAuth, empresa?: DependenciasEmpresa, gestao?: DependenciasGestao, envio?: DependenciasEnvio, acomp?: DependenciasAcomp, servicoDados?: ServicoDados, cadastros?: DependenciasCadastros, fontesConferencia?: FontesConferencia) {
  // D-54: o token do link da empresa nunca aparece nos logs.
  const app = Fastify({
    // IP real vindo do proxy, só quando o proxy é conhecido (padrão: o do próprio computador).
    trustProxy: process.env.PROXY_CONFIAVEL || "loopback",
    // Código curto do pedido: aparece no log e na resposta, para ligar o erro que o usuário viu à linha do log. Nunca aceito do cliente.
    genReqId: () => randomUUID().slice(0, 8),
    logger: logger ? { serializers: { req: (r: { method: string; url: string; ip?: string }) => ({ method: r.method, url: mascararUrl(r.url), remoteAddress: r.ip }) } } : false,
  });
  const urlBaseServicoIa = process.env.URL_SERVICO_IA ?? "http://127.0.0.1:8000";

  app.setErrorHandler((erro, req, resposta) => {
    if (erro instanceof ErroDominio) return resposta.status(erro.status).send({ erro: erro.message });
    const http = (erro as { statusCode?: number }).statusCode;
    if (http === 413) return resposta.status(413).send({ erro: "Arquivo grande demais." });
    if (http === 415) return resposta.status(415).send({ erro: "Tipo de conteúdo não aceito." });
    if (http && http >= 400 && http < 500) return resposta.status(400).send({ erro: "Requisição inválida." });
    req.log.error({ err: erro }, "erro não tratado");
    return resposta.status(500).send({ erro: `Erro interno. Se continuar, informe o código ${req.id}.` });
  });

  // Pedido que altera dados vindo de outro site é recusado (o navegador manda Origin). ORIGENS_PERMITIDAS: lista para publicar fora do computador.
  const origens = (process.env.ORIGENS_PERMITIDAS ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  app.addHook("onRequest", async (req) => {
    const origem = req.headers.origin;
    if (!origem || req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS" || origens.includes(origem)) return;
    if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origem)) throw new ErroDominio("Origem não permitida.", 403);
  });

  // Cabeçalhos de segurança em toda resposta (os das rotas da empresa, mais específicos, não são trocados).
  app.addHook("onSend", async (req, resposta) => {
    const define = (n: string, v: string) => { if (!resposta.hasHeader(n)) resposta.header(n, v); };
    resposta.header("X-Request-Id", req.id);
    define("X-Content-Type-Options", "nosniff");
    define("X-Frame-Options", "DENY");
    define("Referrer-Policy", "no-referrer");
    if (/^\/(auth|adm|funcionario|contratos|elaboracoes)(\/|$)/.test(req.url)) define("Cache-Control", "no-store"); // dado de sessão não fica em cache
  });

  const documentoParaIa = (anexo: AnexoLido | null | undefined, corpo: unknown): string | undefined =>
    anexo && servicoDados?.enviaDocumentos && (corpo as { confirmaEnvioIA?: unknown }).confirmaEnvioIA === true ? anexo.texto : undefined;

  const identificar = auth ? registrarRotasAuth(app, auth) : undefined;
  // Arquivo só é lido nas rotas de envio, e nas do ADM só depois do login (até 20 MB por pedido).
  if (identificar) {
    app.addHook("onRequest", async (req) => {
      if (!/^application\/(pdf|octet-stream)/i.test(req.headers["content-type"] ?? "")) return;
      const rota = req.routeOptions.url ?? "";
      if (rota === "/empresa/:token/assinado" || rota === "/elaboracoes/anexo") return;
      if (!rota.startsWith("/adm/")) throw new ErroDominio("Tipo de conteúdo não aceito.", 415);
      const q = await identificar(req);
      if (!q) throw new ErroDominio("Sessão inválida ou expirada.", 401);
      if (q.papel !== "adm") throw new ErroDominio("Acesso restrito ao administrador.", 403);
    });
  }
  // A-29/A-46: com login ligado, as rotas de contrato e de elaboração são só do ADM (antes de ler o corpo do pedido).
  const admDaRequisicao = new WeakMap<FastifyRequest, string>();
  if (identificar) {
    app.addHook("onRequest", async (req) => {
      if (!/^\/(contratos|elaboracoes)(\/|$)/.test(req.routeOptions.url ?? "")) return;
      const q = await identificar(req);
      if (!q) throw new ErroDominio("Sessão inválida ou expirada.", 401);
      if (q.papel !== "adm") throw new ErroDominio("Acesso restrito ao administrador.", 403);
      admDaRequisicao.set(req, q.email);
    });
  }
  // Trilha da elaboração: quem (e-mail da sessão do ADM) fez o quê. Registrada depois da ação; se falhar, a ação vale e o erro vai ao log.
  const auditar = async (req: FastifyRequest, codigo: string, acao: string, detalhe?: string) => {
    try {
      await banco.registrarEvento(codigo, admDaRequisicao.get(req) ?? "sem login (uso local)", acao, detalhe);
    } catch (e) {
      req.log.error({ err: e }, "evento da elaboração não registrado");
    }
  };
  if (empresa && identificar) registrarRotasEmpresa(app, empresa, identificar);
  if (cadastros && identificar) registrarRotasCadastros(app, cadastros, identificar);
  if (gestao && identificar && auth) registrarRotasGestao(app, gestao, identificar, auth.cadastro);
  if (envio && empresa && identificar) registrarRotasEnvio(app, envio, empresa.repositorio, empresa.armazenamento, banco, identificar, servicoDados);
  if (acomp && envio && identificar && auth) registrarRotasAcomp(app, acomp, envio.repositorio, banco, identificar, auth.cadastro, servicoDados);

  if (acomp && envio && empresa && identificar) registrarRotasImportacao(app, { agora: acomp.agora }, envio.repositorio, acomp.repositorio, empresa.repositorio, empresa.armazenamento, banco, identificar, servicoDados);

  // Conferência só de leitura (ADM): aponta diferenças entre banco local, Postgres e arquivos; nada é gravado nem apagado. ?hash=1 relê cada arquivo (mais lento).
  if (fontesConferencia && identificar) {
    app.get<{ Querystring: { hash?: string } }>("/adm/conferencia", async (req) => {
      const q = await identificar(req);
      if (!q) throw new ErroDominio("Sessão inválida ou expirada.", 401);
      if (q.papel !== "adm") throw new ErroDominio("Acesso restrito ao administrador.", 403);
      const [locais, espelhos, versoes, objetos] = await Promise.all([banco.listarContratos(), fontesConferencia.espelhos(), fontesConferencia.versoes(), fontesConferencia.objetos()]);
      // Importação em andamento fica fora da lista; sem isto o espelho dela pareceria "sem contrato local".
      const codigos = new Set(locais.map((c) => c.codigo));
      for (const e of espelhos) {
        if (!e.origemCodigo || codigos.has(e.origemCodigo)) continue;
        const c = await banco.buscarContrato(e.origemCodigo);
        if (c) locais.push(c);
      }
      return conferir({ locais, espelhos, versoes, objetos, ...(req.query.hash === "1" ? { hashDoObjeto: fontesConferencia.hashDoObjeto } : {}) });
    });
  }

  app.get("/health", async () => {
    let servicoIa: { status: string; detalhe?: string } = { status: "indisponivel" };
    try {
      const r = await fetch(new URL("/health", urlBaseServicoIa).toString(), { signal: AbortSignal.timeout(2000) });
      servicoIa = r.ok ? { status: "ok" } : { status: "indisponivel", detalhe: `HTTP ${r.status}` };
    } catch {
      servicoIa = { status: "indisponivel" };
    }
    return { status: "ok", servico: "backend", servicoIa, ia: servicoDados?.modo ?? "simulada", iaDocumentos: servicoDados?.enviaDocumentos === true };
  });

  // Anexo da conversa de elaboração: PDF, Word (.docx), Markdown ou texto. O texto é lido aqui, no computador; o arquivo não vai a provedor de IA aqui; o texto só segue para a IA externa com IA_DOCUMENTOS=1 e a confirmação do envio.
  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: LIMITE_ARQUIVO_BYTES }, (_req, body, done) => done(null, body));
  app.post("/elaboracoes/anexo", async (req) => {
    if (!Buffer.isBuffer(req.body)) throw new ErroDominio("Envie o arquivo.", 415);
    let nome = "documento";
    try { nome = decodeURIComponent(String(req.headers["x-nome-arquivo"] ?? "documento")).slice(0, 200); } catch { /* nome ilegível: usa o genérico */ }
    const lido = await extrairTexto(req.body, nome);
    return {
      arquivo: nome.replace(/[\u0000-\u001f]/g, " "), tamanho: formatarTamanho(req.body.length), tipo: lido.tipo, paginas: lido.paginas ?? null, caracteres: lido.texto.length,
      truncado: lido.truncado || lido.texto.length > LIMITE_TEXTO_ANEXO, texto: lido.texto.slice(0, LIMITE_TEXTO_ANEXO),
    };
  });

  app.get("/contratos", async () => banco.listarContratos());

  app.get<{ Params: { codigo: string } }>("/contratos/:codigo", async (req) => {
    const c = await banco.buscarContrato(req.params.codigo);
    if (!c) throw new ErroDominio("Contrato não encontrado.", 404);
    return c;
  });

  // Função principal: a mensagem em "Nova elaboração" cria o contrato na etapa "Contexto e minuta".
  const criando = new Set<string>(); // pedidos de elaboração em andamento: o repetido não cria outro contrato
  app.post<{ Body: { mensagem?: unknown; anexo?: unknown } }>("/elaboracoes", async (req, resposta) => {
    const chave = JSON.stringify(req.body ?? null);
    if (criando.has(chave)) throw new ErroDominio("Este pedido já está sendo processado.", 409);
    criando.add(chave);
    try {
      return await elaborar(req, resposta);
    } finally {
      criando.delete(chave);
    }
  });
  async function elaborar(req: FastifyRequest<{ Body: { mensagem?: unknown; anexo?: unknown } }>, resposta: FastifyReply) {
    const anexo = anexosValidos(req.body?.anexo);
    const texto = mensagemComAnexo(req.body?.mensagem, anexo);
    // Só a primeira minuta usa a IA real (se ligada); qualquer falha ou limite volta ao modelo simulado, dizendo isso na resposta.
    let minuta = montarMinuta(anexo ? `${texto}\n${anexo.texto}` : texto);
    let resp = (await responderAssistente(texto, 0)) + (anexo ? avisoAnexo(anexo) : "");
    let simulada = true;
    if (servicoDados?.elaborarMinuta) {
      try {
        const enviado = documentoParaIa(anexo, req.body);
        const ia = await servicoDados.elaborarMinuta({ mensagem: texto, anexo: enviado });
        minuta = { titulo: ia.titulo, empresa: ia.empresa, clausulas: ia.clausulas.map((c, i) => ({ numero: String(i + 1).padStart(2, "0"), titulo: c.titulo, texto: c.texto, estado: "Pendente" as const })) };
        // O modelo às vezes esquece o foro; contrato não sai sem ele, e o "[a definir]" é cobrado na aprovação.
        if (!minuta.clausulas.some((c) => /\bforo\b/i.test(`${c.titulo} ${c.texto}`)))
          minuta.clausulas.push({ numero: String(minuta.clausulas.length + 1).padStart(2, "0"), titulo: "Foro", texto: "Fica eleito o foro da Comarca de [a definir] para dirimir as controvérsias deste contrato, com renúncia de qualquer outro.", estado: "Pendente" });
        resp = respostaComPergunta(ia.resposta, ia.informados) + (anexo ? avisoAnexo(anexo, true, enviado === undefined) : "");
        simulada = false;
      } catch (e) {
        req.log.warn({ motivo: e instanceof ErroDominio ? e.message : "falha" }, "IA indisponível na elaboração; usei a minuta simulada");
        resp = `A IA não respondeu agora (limite diário ou instabilidade), então usei um modelo de minuta simulado. ${resp}`;
      }
    }
    const mensagens: Mensagem[] = [
      { papel: "usuario", autor: AUTOR_USUARIO, hora: hora(), texto, ...(anexo ? { anexo: { arquivo: anexo.arquivo, tamanho: anexo.tamanho } } : {}) },
      { papel: "assistente", autor: AUTOR_IA, hora: hora(), texto: resp },
    ];
    const c = await banco.criarContrato({
      titulo: minuta.titulo,
      empresa: minuta.empresa,
      responsavel: AUTOR_USUARIO,
      etapa: "contexto",
      elaboracao: "Em andamento",
      clausulas: minuta.clausulas,
      mensagens,
      ...(simulada ? { minutaSimulada: true } : {}),
    });
    const confirmado = documentoParaIa(anexo, req.body);
    if (confirmado !== undefined) for (const a of anexo!.partes) await banco.guardarAnexo(c.codigo, a.arquivo, a.texto);
    await auditar(req, c.codigo, "criou_contrato", simulada ? "minuta simulada" : "minuta da IA");
    return resposta.status(201).send(c);
  }

  app.post<{ Params: { codigo: string }; Body: { mensagem?: unknown; anexo?: unknown } }>("/contratos/:codigo/mensagens", async (req) => {
    const anexo = anexosValidos(req.body?.anexo);
    const texto = mensagemComAnexo(req.body?.mensagem, anexo);
    const atual = await banco.buscarContrato(req.params.codigo);
    if (!atual) throw new ErroDominio("Contrato não encontrado.", 404);
    if (atual.etapa !== "contexto" || atual.elaboracao === "Arquivada") throw new ErroDominio("A conversa só aceita mensagens na etapa Contexto e minuta.", 409);
    const respostas = atual.mensagens.filter((m) => m.papel === "assistente").length;
    let resp = await responderAssistente(texto, respostas);
    let usouIA = false;
    const confirmado = documentoParaIa(anexo, req.body);
    if (confirmado !== undefined) for (const a of anexo!.partes) await banco.guardarAnexo(atual.codigo, a.arquivo, a.texto);
    if (servicoDados?.conversar) {
      try {
        const guardados = servicoDados.enviaDocumentos ? await banco.lerAnexos(atual.codigo) : [];
        const ia = await servicoDados.conversar({
          mensagem: texto,
          anexo: blocoDeAnexos(guardados) || undefined,
          titulo: atual.titulo,
          empresa: atual.empresa,
          clausulas: atual.clausulas.map((c) => ({ numero: c.numero, titulo: c.titulo, texto: c.texto, estado: c.estado })),
          historico: atual.mensagens.map((m) => ({ papel: m.papel, texto: m.texto })),
        });
        const aplicadas: string[] = [];
        for (const a of ia.alteracoes) {
          const cl = atual.clausulas.find((c) => c.numero === a.numero);
          if (!cl || cl.estado !== "Pendente") continue; // aprovadas/rejeitadas nunca são mexidas pela IA
          try {
            await banco.reescreverRascunho(atual.codigo, a.numero, a.texto);
            aplicadas.push(a.numero);
            await auditar(req, atual.codigo, "ia_reescreveu_rascunho", `cláusula ${a.numero}`);
          } catch {
            // texto igual ao atual ou cláusula não editável: ignora esta edição
          }
        }
        resp = respostaComPergunta(ia.resposta, ia.informados, atual.mensagens.filter((m) => m.papel === "assistente").map((m) => m.texto)) + (aplicadas.length > 0 ? ` (Reescrevi a cláusula ${aplicadas.join(", ")} no rascunho; confira o texto no painel.)` : "");
        // O modelo gratuito às vezes anuncia a mudança sem mandar o texto novo (ou o texto é recusado pelo tamanho).
        if (aplicadas.length === 0 && anunciouSemMudar(ia.resposta, texto)) resp += " Atenção: nenhuma cláusula foi alterada. Cláusulas aprovadas não mudam; nas pendentes, peça de novo, uma por vez e com texto mais curto.";
        usouIA = true;
      } catch (e) {
        req.log.warn({ motivo: e instanceof ErroDominio ? e.message : "falha" }, "IA indisponível na conversa; usei resposta pronta");
        resp = `A IA não respondeu agora (limite diário ou instabilidade); segue uma resposta pronta. ${resp}`;
      }
    }
    // A IA pode demorar: o contrato pode ter sido arquivado ou avançado enquanto isso.
    const agora = await banco.buscarContrato(atual.codigo);
    if (!agora || agora.etapa !== "contexto" || agora.elaboracao === "Arquivada") throw new ErroDominio("O contrato mudou enquanto a resposta era gerada; a mensagem não foi registrada.", 409);
    return banco.adicionarMensagens(atual.codigo, [
      { papel: "usuario", autor: AUTOR_USUARIO, hora: hora(), texto, ...(anexo ? { anexo: { arquivo: anexo.arquivo, tamanho: anexo.tamanho } } : {}) },
      { papel: "assistente", autor: AUTOR_IA, hora: hora(), texto: resp + (anexo ? avisoAnexo(anexo, usouIA, usouIA && documentoParaIa(anexo, req.body) === undefined) : "") },
    ]);
  });

  app.post<{ Params: { codigo: string } }>("/contratos/:codigo/arquivar", async (req) => {
    const autor = admDaRequisicao.get(req);
    const c = await banco.buscarContrato(req.params.codigo);
    // O espelho vai primeiro: se falhar, o contrato segue ativo aqui e dá para tentar de novo.
    if (c && c.elaboracao !== "Arquivada" && envio) {
      const espelho = await envio.repositorio.espelhoDoContrato(c);
      if (espelho) {
        await empresa?.repositorio.revogarAtivosDoContrato(espelho.contratoId); // reativar exige link novo
        await envio.repositorio.arquivarEspelho(espelho.contratoId, autor);
      }
    }
    const arquivado = await banco.arquivar(req.params.codigo);
    await auditar(req, req.params.codigo, "arquivou");
    return arquivado;
  });
  /** A tela manda o estado que estava vendo (`de`); se o contrato já mudou, nada avança. */
  async function conferirEstado(codigo: string, corpo: unknown, atual: (c: Contrato) => string | undefined) {
    const c = await banco.buscarContrato(codigo);
    const de = (corpo as { de?: unknown } | null | undefined)?.de;
    if (c && de !== undefined && de !== atual(c)) throw new ErroDominio("O contrato já mudou de situação. Atualize a página.", 409);
    return c;
  }
  app.post<{ Params: { codigo: string } }>("/contratos/:codigo/avancar-etapa", async (req) => {
    await conferirEstado(req.params.codigo, req.body, (c) => c.etapa);
    const novo = await banco.avancarEtapa(req.params.codigo);
    await auditar(req, novo.codigo, "avancou_etapa", `para ${novo.etapa}`);
    return novo;
  });
  app.post<{ Params: { codigo: string } }>("/contratos/:codigo/avancar-situacao", async (req) => {
    const c = await conferirEstado(req.params.codigo, req.body, (x) => (x.etapa === "gestao" ? x.operacao : x.assinatura));
    // Com o envio de documentos ligado, "Assinada" só vem do PDF assinado e da confirmação em Envio para assinatura.
    if (envio && c?.etapa === "formalizacao" && c.assinatura === "Parcialmente assinada") {
      throw new ErroDominio("Para marcar como assinada, anexe o PDF assinado em Envio para assinatura.", 409);
    }
    const novo = await banco.avancarSituacao(req.params.codigo);
    await auditar(req, novo.codigo, "avancou_situacao", `para ${(novo.etapa === "gestao" ? novo.operacao : novo.assinatura) ?? "—"}`);
    return novo;
  });
  app.post<{ Params: { codigo: string; numero: string } }>("/contratos/:codigo/clausulas/:numero/aprovar", async (req) => {
    const novo = await banco.aprovarClausula(req.params.codigo, req.params.numero);
    await auditar(req, novo.codigo, "aprovou_clausula", `cláusula ${req.params.numero}`);
    return novo;
  });

  app.post<{ Params: { codigo: string; numero: string }; Body: { motivo?: unknown } }>("/contratos/:codigo/clausulas/:numero/rejeitar", async (req) => {
    const m = req.body?.motivo;
    if (m !== undefined && (typeof m !== "string" || m.length > 500)) throw new ErroDominio("Motivo inválido (até 500 caracteres).", 422);
    const novo = await banco.rejeitarClausula(req.params.codigo, req.params.numero, m?.trim() || undefined);
    await auditar(req, novo.codigo, "rejeitou_clausula", `cláusula ${req.params.numero}${m?.trim() ? " (com motivo)" : ""}`);
    return novo;
  });
  app.post<{ Params: { codigo: string; numero: string }; Body: { texto?: unknown } }>("/contratos/:codigo/clausulas/:numero/alterar", async (req) => {
    const novo = await banco.alterarClausula(req.params.codigo, req.params.numero, textoValido(req.body?.texto));
    await auditar(req, novo.codigo, "alterou_clausula", `cláusula ${req.params.numero}`); // o texto não vai para a trilha
    return novo;
  });
  // Só o ADM lê (o filtro de /contratos vale para esta rota).
  app.get<{ Params: { codigo: string } }>("/contratos/:codigo/eventos", async (req) => {
    if (!(await banco.buscarContrato(req.params.codigo))) throw new ErroDominio("Contrato não encontrado.", 404);
    return banco.listarEventos(req.params.codigo);
  });

  return app;
}
