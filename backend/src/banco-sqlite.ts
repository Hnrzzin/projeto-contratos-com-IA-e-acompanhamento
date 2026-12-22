import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import type { BancoContratos } from "./banco.js";
import { dadosIniciais, hoje } from "./banco-simulado.js";
import { arquivarRegra, registrarAssinaturasRegra, reescreverRascunhoRegra, alterarClausulaRegra, aprovarClausulaRegra, avancarEtapaRegra, avancarSituacaoRegra, rejeitarClausulaRegra } from "./regras.js";
import { ErroDominio, type Clausula, type Contrato, type Mensagem } from "./tipos.js";

// Implementação SQLite da interface BancoContratos. SQL portável (sem recursos exclusivos de SQLite).
// Driver: `node:sqlite`, embutido no Node (nenhum pacote instalado). Rota/respostas da API não mudam.

const PASTA_MIGRACOES = fileURLToPath(new URL("../migracoes/", import.meta.url));

type Linha = Record<string, string | number | null>;
const txt = (v: unknown): string | undefined => (v === null || v === undefined ? undefined : String(v));

function aplicarMigracoes(db: DatabaseSync): void {
  db.exec("CREATE TABLE IF NOT EXISTS migracoes_aplicadas (versao TEXT NOT NULL PRIMARY KEY, aplicada_em TEXT NOT NULL)");
  const feitas = new Set((db.prepare("SELECT versao FROM migracoes_aplicadas").all() as Linha[]).map((l) => String(l.versao)));
  const arquivos = readdirSync(PASTA_MIGRACOES).filter((a) => /^\d+_.+\.sql$/.test(a)).sort();
  for (const arq of arquivos) {
    if (feitas.has(arq)) continue;
    db.exec("BEGIN");
    try {
      db.exec(readFileSync(PASTA_MIGRACOES + arq, "utf-8"));
      db.prepare("INSERT INTO migracoes_aplicadas (versao, aplicada_em) VALUES (?, ?)").run(arq, new Date().toISOString());
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
}

export type OpcoesSqlite = { semDadosIniciais?: boolean };

/** Abre (ou cria) o banco em `caminho`. Use ":memory:" para um banco temporário. */
export function criarBancoSqlite(caminho: string, opcoes: OpcoesSqlite = {}): BancoContratos & { fechar(): void } {
  if (caminho !== ":memory:") mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho);
  db.exec("PRAGMA foreign_keys = ON");
  // WAL + espera: o banco e o contador de IA abrem o mesmo arquivo; sem isso, escrita simultânea falha com "database is locked".
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec("PRAGMA journal_mode = WAL");
  aplicarMigracoes(db);

  const transacao = <T,>(f: () => T): T => {
    db.exec("BEGIN");
    try {
      const r = f();
      db.exec("COMMIT");
      return r;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };

  const inserirContrato = (c: Contrato, numero: number) => {
    db.prepare(
      `INSERT INTO contratos (codigo, numero, titulo, empresa, responsavel, etapa, elaboracao, assinatura, vigencia, operacao, vigencia_ate, proximo_marco_titulo, proximo_marco_detalhe, criado_em, atualizado_em, origem, codigo_referencia, assinado_em, vigencia_inicio, espelho_id, minuta_simulada, importacao_chave, importacao_pendente)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(c.codigo, numero, c.titulo, c.empresa, c.responsavel, c.etapa, c.elaboracao, c.assinatura ?? null, c.vigencia ?? null, c.operacao ?? null, c.vigenciaAte ?? null, c.proximoMarco?.titulo ?? null, c.proximoMarco?.detalhe ?? null, c.criadoEm, c.atualizadoEm, c.origem ?? null, c.codigoReferencia ?? null, c.assinadoEm ?? null, c.vigenciaInicio ?? null, c.espelhoId ?? randomUUID(), c.minutaSimulada ? 1 : null, c.importacaoChave ?? null, c.importacaoPendente ? 1 : null);
    c.clausulas.forEach((x, i) => inserirClausula(c.codigo, i, x));
    inserirMensagens(c.codigo, 0, c.mensagens);
  };
  const inserirClausula = (codigo: string, ordem: number, x: Clausula) =>
    db.prepare("INSERT INTO clausulas (contrato_codigo, ordem, numero, titulo, texto, estado, motivo, texto_original) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(codigo, ordem, x.numero, x.titulo, x.texto, x.estado, x.motivo ?? null, x.textoOriginal ?? null);
  const inserirMensagens = (codigo: string, inicio: number, ms: Mensagem[]) =>
    ms.forEach((m, i) =>
      db.prepare("INSERT INTO mensagens (contrato_codigo, ordem, papel, autor, hora, texto, anexo_arquivo, anexo_tamanho) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(codigo, inicio + i, m.papel, m.autor, m.hora, m.texto, m.anexo?.arquivo ?? null, m.anexo?.tamanho ?? null),
    );

  const ler = (l: Linha): Contrato => {
    const codigo = String(l.codigo);
    const clausulas = (db.prepare("SELECT * FROM clausulas WHERE contrato_codigo = ? ORDER BY ordem").all(codigo) as Linha[]).map((x): Clausula => {
      const cl: Clausula = { numero: String(x.numero), titulo: String(x.titulo), texto: String(x.texto), estado: String(x.estado) as Clausula["estado"] };
      if (x.motivo !== null) cl.motivo = String(x.motivo);
      if (x.texto_original !== null) cl.textoOriginal = String(x.texto_original);
      return cl;
    });
    const mensagens = (db.prepare("SELECT * FROM mensagens WHERE contrato_codigo = ? ORDER BY ordem").all(codigo) as Linha[]).map((m): Mensagem => {
      const msg: Mensagem = { papel: String(m.papel) as Mensagem["papel"], autor: String(m.autor), hora: String(m.hora), texto: String(m.texto) };
      if (m.anexo_arquivo !== null) msg.anexo = { arquivo: String(m.anexo_arquivo), tamanho: String(m.anexo_tamanho) };
      return msg;
    });
    const c: Contrato = {
      codigo,
      titulo: String(l.titulo),
      empresa: String(l.empresa),
      responsavel: String(l.responsavel),
      etapa: String(l.etapa) as Contrato["etapa"],
      elaboracao: String(l.elaboracao) as Contrato["elaboracao"],
      criadoEm: String(l.criado_em),
      atualizadoEm: String(l.atualizado_em),
      clausulas,
      mensagens,
    };
    const assinatura = txt(l.assinatura);
    if (assinatura) c.assinatura = assinatura as Contrato["assinatura"];
    const vigencia = txt(l.vigencia);
    if (vigencia) c.vigencia = vigencia as Contrato["vigencia"];
    const operacao = txt(l.operacao);
    if (operacao) c.operacao = operacao as Contrato["operacao"];
    const ate = txt(l.vigencia_ate);
    if (ate) c.vigenciaAte = ate;
    if (txt(l.origem) === "importado") c.origem = "importado";
    const ref = txt(l.codigo_referencia);
    if (ref) c.codigoReferencia = ref;
    const assinadoEm = txt(l.assinado_em);
    if (assinadoEm) c.assinadoEm = assinadoEm;
    const vi = txt(l.vigencia_inicio);
    if (vi) c.vigenciaInicio = vi;
    const espelhoId = txt(l.espelho_id);
    if (espelhoId) c.espelhoId = espelhoId;
    if (l.minuta_simulada) c.minutaSimulada = true;
    const chave = txt(l.importacao_chave);
    if (chave) c.importacaoChave = chave;
    if (l.importacao_pendente) c.importacaoPendente = true;
    if (l.proximo_marco_titulo !== null) c.proximoMarco = { titulo: String(l.proximo_marco_titulo), detalhe: String(l.proximo_marco_detalhe) };
    return c;
  };

  const buscar = (codigo: string): Contrato | undefined => {
    const l = db.prepare("SELECT * FROM contratos WHERE codigo = ?").get(codigo) as Linha | undefined;
    return l ? ler(l) : undefined;
  };
  const obter = (codigo: string): Contrato => {
    const c = buscar(codigo);
    if (!c) throw new ErroDominio("Contrato não encontrado.", 404);
    return c;
  };

  /** Carrega, aplica a regra de domínio (pura) e grava o resultado, tudo numa transação. */
  const mutar = (codigo: string, regra: (c: Contrato) => void): Contrato =>
    transacao(() => {
      const c = obter(codigo);
      regra(c);
      c.atualizadoEm = hoje();
      db.prepare(
        "UPDATE contratos SET etapa = ?, elaboracao = ?, assinatura = ?, vigencia = ?, operacao = ?, vigencia_ate = ?, proximo_marco_titulo = ?, proximo_marco_detalhe = ?, atualizado_em = ? WHERE codigo = ?",
      ).run(c.etapa, c.elaboracao, c.assinatura ?? null, c.vigencia ?? null, c.operacao ?? null, c.vigenciaAte ?? null, c.proximoMarco?.titulo ?? null, c.proximoMarco?.detalhe ?? null, c.atualizadoEm, codigo);
      db.prepare("DELETE FROM clausulas WHERE contrato_codigo = ?").run(codigo);
      c.clausulas.forEach((x, i) => inserirClausula(codigo, i, x));
      return c;
    });

  const proximoNumero = () => Number((db.prepare("SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM contratos").get() as Linha).n);

  // Banco esvaziado de propósito (marca em migracoes_aplicadas): não recria os contratos de demonstração.
  const semDemonstracao = db.prepare("SELECT 1 FROM migracoes_aplicadas WHERE versao = 'sem-dados-demonstracao'").get() !== undefined;
  if (!opcoes.semDadosIniciais && !semDemonstracao && Number((db.prepare("SELECT COUNT(*) AS n FROM contratos").get() as Linha).n) === 0) {
    transacao(() => dadosIniciais().forEach((c, i) => inserirContrato(c, i + 1)));
  }

  return {
    fechar: () => db.close(),
    async registrarEvento(codigo, autor, acao, detalhe) {
      db.prepare("INSERT INTO eventos_contrato (contrato_codigo, quando, autor, acao, detalhe) VALUES (?, ?, ?, ?, ?)").run(codigo, new Date().toISOString(), autor, acao, detalhe ?? null);
    },
    async listarEventos(codigo) {
      return (db.prepare("SELECT quando, autor, acao, detalhe FROM eventos_contrato WHERE contrato_codigo = ? ORDER BY id").all(codigo) as Linha[]).map((l) => ({ quando: String(l.quando), autor: String(l.autor), acao: String(l.acao), ...(l.detalhe !== null ? { detalhe: String(l.detalhe) } : {}) }));
    },
    async criarContrato(dados) {
      return transacao(() => {
        const numero = proximoNumero();
        const c: Contrato = { ...structuredClone(dados), codigo: `CTR-${String(numero).padStart(3, "0")}`, criadoEm: hoje(), atualizadoEm: hoje() };
        inserirContrato(c, numero);
        return obter(c.codigo);
      });
    },
    async listarContratos() {
      return (db.prepare("SELECT * FROM contratos WHERE importacao_pendente IS NULL ORDER BY numero").all() as Linha[]).map(ler);
    },
    async buscarImportacao(chave) {
      const l = db.prepare("SELECT * FROM contratos WHERE importacao_chave = ? AND elaboracao <> 'Arquivada' ORDER BY numero DESC LIMIT 1").get(chave) as Linha | undefined;
      return l ? ler(l) : undefined;
    },
    async encerrarImportacao(codigo, resultado) {
      db.prepare(resultado === "concluida" ? "UPDATE contratos SET importacao_pendente = NULL WHERE codigo = ?" : "UPDATE contratos SET importacao_chave = NULL WHERE codigo = ?").run(codigo);
    },
    async buscarContrato(codigo) {
      return buscar(codigo);
    },
    async adicionarMensagens(codigo, mensagens) {
      return transacao(() => {
        obter(codigo);
        const n = Number((db.prepare("SELECT COUNT(*) AS n FROM mensagens WHERE contrato_codigo = ?").get(codigo) as Linha).n);
        inserirMensagens(codigo, n, mensagens);
        db.prepare("UPDATE contratos SET atualizado_em = ? WHERE codigo = ?").run(hoje(), codigo);
        return obter(codigo);
      });
    },
    async guardarAnexo(codigo, arquivo, texto) {
      db.prepare("INSERT INTO anexos_texto (contrato_codigo, arquivo, texto) VALUES (?, ?, ?) ON CONFLICT (contrato_codigo, arquivo) DO UPDATE SET texto = excluded.texto").run(codigo, arquivo, texto);
    },
    lerAnexos: async (codigo) => (db.prepare("SELECT arquivo, texto FROM anexos_texto WHERE contrato_codigo = ? ORDER BY rowid").all(codigo) as Linha[]).map((l) => ({ arquivo: String(l.arquivo), texto: String(l.texto) })),
    async avancarEtapa(codigo) {
      return mutar(codigo, avancarEtapaRegra);
    },
    async avancarSituacao(codigo) {
      return mutar(codigo, avancarSituacaoRegra);
    },
    async aprovarClausula(codigo, numero) {
      return mutar(codigo, (c) => aprovarClausulaRegra(c, numero));
    },
    async rejeitarClausula(codigo, numero, motivo) {
      return mutar(codigo, (c) => rejeitarClausulaRegra(c, numero, motivo));
    },
    async arquivar(codigo) {
      return mutar(codigo, arquivarRegra);
    },
    async registrarFimDaVigencia(codigo, data) {
      return mutar(codigo, (c) => void (c.vigenciaAte = data));
    },
    async registrarAssinaturas(codigo) {
      return mutar(codigo, registrarAssinaturasRegra);
    },
    async reescreverRascunho(codigo, numero, texto) {
      return mutar(codigo, (c) => reescreverRascunhoRegra(c, numero, texto));
    },
    async alterarClausula(codigo, numero, texto) {
      return mutar(codigo, (c) => alterarClausulaRegra(c, numero, texto));
    },
  };
}
