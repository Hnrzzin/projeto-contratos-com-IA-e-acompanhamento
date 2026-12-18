import { useCallback, useEffect, useState } from "react";

// Cliente da API local. As chamadas passam pelo proxy do Vite (/api -> backend). Sem chaves no frontend.

export type Etapa = "contexto" | "revisao" | "formalizacao" | "gestao";
export type EstadoElaboracao = "Em andamento" | "Aguardando informações" | "Em revisão" | "Aprovada internamente" | "Arquivada";
export type EstadoAssinatura = "Aguardando envio" | "Enviada" | "Parcialmente assinada" | "Assinada" | "Formalizada";

export type EstadoClausula = "Pendente" | "Aprovada" | "Rejeitada" | "Alterada";
export type Clausula = { numero: string; titulo: string; texto: string; estado: EstadoClausula; motivo?: string; textoOriginal?: string };
export type Mensagem = { papel: "usuario" | "assistente"; autor: string; hora: string; texto: string; anexo?: { arquivo: string; tamanho: string } };

export type AnexoLido = { arquivo: string; tamanho: string; texto: string; tipo?: string; paginas?: number | null; truncado?: boolean };

export type Contrato = {
  codigo: string;
  titulo: string;
  empresa: string;
  responsavel: string;
  etapa: Etapa;
  elaboracao: EstadoElaboracao;
  assinatura?: EstadoAssinatura;
  vigencia?: "Vigente internamente" | "Substituída";
  operacao?: "Pendente" | "Em andamento" | "Concluída" | "Atrasada" | "Reaberta";
  vigenciaAte?: string;
  origem?: "importado";
  codigoReferencia?: string;
  assinadoEm?: string;
  vigenciaInicio?: string;
  proximoMarco?: { titulo: string; detalhe: string };
  criadoEm: string;
  atualizadoEm: string;
  clausulas: Clausula[];
  mensagens: Mensagem[];
};

async function chamar<T>(caminho: string, metodo = "GET", corpo?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${caminho}`, {
      method: metodo,
      headers: corpo ? { "content-type": "application/json" } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
  } catch {
    throw new Error("Não foi possível falar com o backend. Ele está em execução?");
  }
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((dados as { erro?: string }).erro ?? `Erro ${r.status}`);
  return dados as T;
}

export const api = {
  listar: () => chamar<Contrato[]>("/contratos"),
  buscar: (codigo: string) => chamar<Contrato>(`/contratos/${codigo}`),
  criar: (mensagem: string, anexo?: AnexoLido) => chamar<Contrato>("/elaboracoes", "POST", { mensagem, anexo: anexo && { arquivo: anexo.arquivo, tamanho: anexo.tamanho, texto: anexo.texto } }),
  /** Envia o arquivo (PDF, Word .docx, Markdown ou texto); o texto é lido no computador, sem ir a provedor de IA. */
  lerAnexo: async (arquivo: File): Promise<AnexoLido> => {
    let r: Response;
    try {
      r = await fetch("/api/elaboracoes/anexo", { method: "POST", headers: { "content-type": "application/octet-stream", "x-nome-arquivo": encodeURIComponent(arquivo.name) }, body: arquivo });
    } catch {
      throw new Error("Não foi possível falar com o backend. Ele está em execução?");
    }
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((dados as { erro?: string }).erro ?? `Erro ${r.status}`);
    return dados as AnexoLido;
  },
  enviarMensagem: (codigo: string, mensagem: string, anexo?: AnexoLido) =>
    chamar<Contrato>(`/contratos/${codigo}/mensagens`, "POST", { mensagem, anexo: anexo && { arquivo: anexo.arquivo, tamanho: anexo.tamanho, texto: anexo.texto } }),
  avancarEtapa: (codigo: string) => chamar<Contrato>(`/contratos/${codigo}/avancar-etapa`, "POST"),
  avancarSituacao: (codigo: string) => chamar<Contrato>(`/contratos/${codigo}/avancar-situacao`, "POST"),
  aprovarClausula: (codigo: string, numero: string) => chamar<Contrato>(`/contratos/${codigo}/clausulas/${numero}/aprovar`, "POST"),
  rejeitarClausula: (codigo: string, numero: string, motivo?: string) => chamar<Contrato>(`/contratos/${codigo}/clausulas/${numero}/rejeitar`, "POST", { motivo }),
  alterarClausula: (codigo: string, numero: string, texto: string) => chamar<Contrato>(`/contratos/${codigo}/clausulas/${numero}/alterar`, "POST", { texto }),
};

export function useContratos() {
  const [contratos, setContratos] = useState<Contrato[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    api
      .listar()
      .then((c) => vivo && setContratos(c))
      .catch((e: Error) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, []);
  return { contratos, erro };
}

/** `versao` muda para reler o contrato depois de uma ação na tela. */
export function useContrato(codigo: string | undefined, versao = 0) {
  const [contrato, setContrato] = useState<Contrato | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    if (!codigo) return;
    api
      .buscar(codigo)
      .then((c) => vivo && setContrato(c))
      .catch((e: Error) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [codigo, versao]);
  const executar = useCallback(async (acao: () => Promise<Contrato>) => {
    setErro(null);
    try {
      setContrato(await acao());
    } catch (e) {
      setErro((e as Error).message);
    }
  }, []);
  return { contrato, erro, executar };
}
