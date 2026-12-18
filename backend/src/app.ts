import Fastify from "fastify";
import type { BancoContratos } from "./banco.js";
import { criarBancoSimulado } from "./banco-simulado.js";
import { registrarRotasAuth } from "./auth/rotas-auth.js";
import type { DependenciasAuth } from "./auth/tipos-auth.js";
import { mascararUrl, registrarRotasEmpresa } from "./empresa/rotas-empresa.js";
import type { DependenciasEmpresa } from "./empresa/tipos-empresa.js";
import { registrarRotasEnvio, type DependenciasEnvio } from "./envio/rotas-envio.js";
import type { ServicoDados } from "./ia/servico.js";
import { registrarRotasAcomp } from "./acompanhamento/rotas-acomp.js";
import type { DependenciasAcomp } from "./acompanhamento/tipos-acomp.js";
import { registrarRotasImportacao } from "./importacao/rotas-importacao.js";
import { registrarRotasGestao } from "./gestao/rotas-gestao.js";
import { registrarRotasCadastros } from "./cadastros/rotas-cadastros.js";
import type { DependenciasCadastros } from "./cadastros/tipos-cadastros.js";
import type { DependenciasGestao } from "./gestao/tipos-gestao.js";
import { extrairTexto, LIMITE_ARQUIVO_BYTES } from "./documentos/extrair-texto.js";
import { montarMinuta, responderAssistente } from "./respostas-ia.js";
import { ErroDominio, type Mensagem } from "./tipos.js";

const AUTOR_USUARIO = "Funcionário Exemplo";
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

/** Mensagem do usuário; com anexo, o texto pode vir vazio. */
function mensagemComAnexo(v: unknown, anexo: AnexoLido | null): string {
  if (anexo && (v === undefined || v === null || (typeof v === "string" && v.trim() === ""))) return "Segue o documento em anexo.";
  return textoValido(v);
}

/** Aviso do anexo na resposta. Com a IA real, o texto do anexo foi enviado ao provedor; no modelo simulado ele só foi lido no computador e ajudou a escolher o modelo de minuta. */
const avisoAnexo = (a: AnexoLido, comIA = false) =>
  comIA
    ? ` Usei o anexo "${a.arquivo}" (${a.texto.length.toLocaleString("pt-BR")} caracteres) para montar a minuta; confira cada cláusula.`
    : ` Li o anexo "${a.arquivo}" (${a.texto.length.toLocaleString("pt-BR")} caracteres) no computador, mas o assistente está no modo simulado: o anexo só ajudou a escolher o modelo de minuta.`;

function textoValido(v: unknown): string {
  if (typeof v !== "string" || v.trim().length === 0 || v.length > 2000) throw new ErroDominio("Informe uma mensagem de até 2000 caracteres.", 422);
  return v.trim();
}

export function criarApp(banco: BancoContratos = criarBancoSimulado(), logger = false, auth?: DependenciasAuth, empresa?: DependenciasEmpresa, gestao?: DependenciasGestao, envio?: DependenciasEnvio, acomp?: DependenciasAcomp, servicoDados?: ServicoDados, cadastros?: DependenciasCadastros) {
  // D-54: o token do link da empresa nunca aparece nos logs.
  const app = Fastify({
    logger: logger ? { serializers: { req: (r: { method: string; url: string; ip?: string }) => ({ method: r.method, url: mascararUrl(r.url), remoteAddress: r.ip }) } } : false,
  });
  const urlBaseServicoIa = process.env.URL_SERVICO_IA ?? "http://127.0.0.1:8000";

  app.setErrorHandler((erro, _req, resposta) => {
    if (erro instanceof ErroDominio) return resposta.status(erro.status).send({ erro: erro.message });
    const http = (erro as { statusCode?: number }).statusCode;
    if (http === 413) return resposta.status(413).send({ erro: "Arquivo grande demais." });
    if (http === 415) return resposta.status(415).send({ erro: "Tipo de conteúdo não aceito." });
    if (http && http >= 400 && http < 500) return resposta.status(400).send({ erro: "Requisição inválida." });
    return resposta.status(500).send({ erro: "Erro interno." });
  });

  const identificar = auth ? registrarRotasAuth(app, auth) : undefined;
  if (empresa && identificar) registrarRotasEmpresa(app, empresa, identificar);
  if (cadastros && identificar) registrarRotasCadastros(app, cadastros, identificar);
  if (gestao && identificar && auth) registrarRotasGestao(app, gestao, identificar, auth.cadastro);
  if (envio && empresa && identificar) registrarRotasEnvio(app, envio, empresa.repositorio, empresa.armazenamento, banco, identificar, servicoDados);
  if (acomp && envio && identificar && auth) registrarRotasAcomp(app, acomp, envio.repositorio, banco, identificar, auth.cadastro, servicoDados);

  if (acomp && envio && empresa && identificar) registrarRotasImportacao(app, { agora: acomp.agora }, envio.repositorio, acomp.repositorio, empresa.repositorio, empresa.armazenamento, banco, identificar, servicoDados);

  app.get("/health", async () => {
    let servicoIa: { status: string; detalhe?: string } = { status: "indisponivel" };
    try {
      const r = await fetch(new URL("/health", urlBaseServicoIa).toString(), { signal: AbortSignal.timeout(2000) });
      servicoIa = r.ok ? { status: "ok" } : { status: "indisponivel", detalhe: `HTTP ${r.status}` };
    } catch {
      servicoIa = { status: "indisponivel" };
    }
    return { status: "ok", servico: "backend", servicoIa };
  });

  // Anexo da conversa de elaboração: PDF, Word (.docx), Markdown ou texto. O texto é lido aqui, no computador; nada vai a provedor de IA.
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
  app.post<{ Body: { mensagem?: unknown; anexo?: unknown } }>("/elaboracoes", async (req, resposta) => {
    const anexo = anexoValido(req.body?.anexo);
    const texto = mensagemComAnexo(req.body?.mensagem, anexo);
    // Só a primeira minuta usa a IA real (se ligada); qualquer falha ou limite volta ao modelo simulado, dizendo isso na resposta.
    let minuta = montarMinuta(anexo ? `${texto}\n${anexo.texto}` : texto);
    let resp = (await responderAssistente(texto, 0)) + (anexo ? avisoAnexo(anexo) : "");
    if (servicoDados?.elaborarMinuta) {
      try {
        const ia = await servicoDados.elaborarMinuta({ mensagem: texto, anexo: anexo?.texto });
        minuta = { titulo: ia.titulo, empresa: ia.empresa, clausulas: ia.clausulas.map((c, i) => ({ numero: String(i + 1).padStart(2, "0"), titulo: c.titulo, texto: c.texto, estado: "Pendente" as const })) };
        resp = ia.resposta + (anexo ? avisoAnexo(anexo, true) : "");
      } catch {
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
    });
    return resposta.status(201).send(c);
  });

  app.post<{ Params: { codigo: string }; Body: { mensagem?: unknown; anexo?: unknown } }>("/contratos/:codigo/mensagens", async (req) => {
    const anexo = anexoValido(req.body?.anexo);
    const texto = mensagemComAnexo(req.body?.mensagem, anexo);
    const atual = await banco.buscarContrato(req.params.codigo);
    if (!atual) throw new ErroDominio("Contrato não encontrado.", 404);
    if (atual.etapa !== "contexto" || atual.elaboracao === "Arquivada") throw new ErroDominio("A conversa só aceita mensagens na etapa Contexto e minuta.", 409);
    const respostas = atual.mensagens.filter((m) => m.papel === "assistente").length;
    let resp = await responderAssistente(texto, respostas);
    let usouIA = false;
    if (servicoDados?.conversar) {
      try {
        const ia = await servicoDados.conversar({
          mensagem: texto,
          anexo: anexo?.texto,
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
          } catch {
            // texto igual ao atual ou cláusula não editável: ignora esta edição
          }
        }
        resp = ia.resposta + (aplicadas.length > 0 ? ` (Reescrevi a cláusula ${aplicadas.join(", ")} no rascunho; confira o texto no painel.)` : "");
        usouIA = true;
      } catch {
        resp = `A IA não respondeu agora (limite diário ou instabilidade); segue uma resposta pronta. ${resp}`;
      }
    }
    return banco.adicionarMensagens(atual.codigo, [
      { papel: "usuario", autor: AUTOR_USUARIO, hora: hora(), texto, ...(anexo ? { anexo: { arquivo: anexo.arquivo, tamanho: anexo.tamanho } } : {}) },
      { papel: "assistente", autor: AUTOR_IA, hora: hora(), texto: resp + (anexo ? avisoAnexo(anexo, usouIA) : "") },
    ]);
  });

  app.post<{ Params: { codigo: string } }>("/contratos/:codigo/arquivar", async (req) => {
    // Arquivar também grava no Postgres (chave de serviço): com login ligado, só o ADM.
    if (identificar) {
      const q = await identificar(req);
      if (!q) throw new ErroDominio("Sessão inválida ou expirada.", 401);
      if (q.papel !== "adm") throw new ErroDominio("Acesso restrito ao administrador.", 403);
    }
    const c = await banco.buscarContrato(req.params.codigo);
    // O espelho vai primeiro: se falhar, o contrato segue ativo aqui e dá para tentar de novo.
    if (c && c.elaboracao !== "Arquivada" && envio) {
      const espelho = await envio.repositorio.espelhoDoCodigo(c.codigo);
      if (espelho) await envio.repositorio.arquivarEspelho(espelho.contratoId);
    }
    return banco.arquivar(req.params.codigo);
  });
  app.post<{ Params: { codigo: string } }>("/contratos/:codigo/avancar-etapa", async (req) => banco.avancarEtapa(req.params.codigo));
  app.post<{ Params: { codigo: string } }>("/contratos/:codigo/avancar-situacao", async (req) => banco.avancarSituacao(req.params.codigo));
  app.post<{ Params: { codigo: string; numero: string } }>("/contratos/:codigo/clausulas/:numero/aprovar", async (req) =>
    banco.aprovarClausula(req.params.codigo, req.params.numero),
  );

  app.post<{ Params: { codigo: string; numero: string }; Body: { motivo?: unknown } }>("/contratos/:codigo/clausulas/:numero/rejeitar", async (req) => {
    const m = req.body?.motivo;
    if (m !== undefined && (typeof m !== "string" || m.length > 500)) throw new ErroDominio("Motivo inválido (até 500 caracteres).", 422);
    return banco.rejeitarClausula(req.params.codigo, req.params.numero, m?.trim() || undefined);
  });
  app.post<{ Params: { codigo: string; numero: string }; Body: { texto?: unknown } }>("/contratos/:codigo/clausulas/:numero/alterar", async (req) =>
    banco.alterarClausula(req.params.codigo, req.params.numero, textoValido(req.body?.texto)),
  );

  return app;
}
