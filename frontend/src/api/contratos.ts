import { useCallback, useEffect, useState } from "react";
import { erroPadrao, chamar as chamarApi, pedir, sessao } from "./backend";
import { confirmar } from "../componentes/dialogo";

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

const chamar = <T>(caminho: string, metodo = "GET", corpo?: unknown) => chamarApi<T>(caminho, { metodo, corpo });

/** O texto do anexo só segue para a IA externa se o backend permitir (IA_DOCUMENTOS) e a pessoa confirmar. */
async function confirmarEnvioIA(anexos?: { arquivo: string }[]): Promise<boolean> {
  if (!anexos?.length) return false;
  const saude = (await chamar("/health").catch(() => null)) as { iaDocumentos?: boolean } | null;
  return !!saude?.iaDocumentos && confirmar({
    titulo: "Enviar o anexo à IA externa?",
    texto: "O texto fica guardado neste contrato e volta a ser enviado nas próximas mensagens e na geração do PDF. Use só documento fictício ou sem dados reais.",
    itens: anexos.map((a) => a.arquivo),
    sim: "Enviar",
    nao: "Não enviar o texto",
  });
}

export const api = {
  listar: () => chamar<Contrato[]>("/contratos"),
  buscar: (codigo: string) => chamar<Contrato>(`/contratos/${codigo}`),
  criar: async (mensagem: string, anexos?: AnexoLido[]) => chamar<Contrato>("/elaboracoes", "POST", { mensagem, anexo: anexos?.map((a) => ({ arquivo: a.arquivo, tamanho: a.tamanho, texto: a.texto })), confirmaEnvioIA: await confirmarEnvioIA(anexos) }),
  /** Envia o arquivo (PDF, Word .docx, Markdown ou texto); o texto é lido no computador, sem ir a provedor de IA. */
  lerAnexo: async (arquivo: File): Promise<AnexoLido> => {
    const r = await pedir("/elaboracoes/anexo", { method: "POST", headers: { authorization: `Bearer ${sessao.token() ?? ""}`, "content-type": "application/octet-stream", "x-nome-arquivo": encodeURIComponent(arquivo.name) }, body: arquivo });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((dados as { erro?: string }).erro ?? erroPadrao(r.status));
    return dados as AnexoLido;
  },
  enviarMensagem: async (codigo: string, mensagem: string, anexos?: AnexoLido[]) =>
    chamar<Contrato>(`/contratos/${codigo}/mensagens`, "POST", { mensagem, anexo: anexos?.map((a) => ({ arquivo: a.arquivo, tamanho: a.tamanho, texto: a.texto })), confirmaEnvioIA: await confirmarEnvioIA(anexos) }),
  avancarEtapa: (codigo: string, de: string) => chamar<Contrato>(`/contratos/${codigo}/avancar-etapa`, "POST", { de }),
  avancarSituacao: (codigo: string, de: string | undefined) => chamar<Contrato>(`/contratos/${codigo}/avancar-situacao`, "POST", { de }),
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
  const [ocupado, setOcupado] = useState(false);
  const executar = useCallback(async (acao: () => Promise<Contrato>) => {
    setErro(null);
    setOcupado(true);
    try {
      setContrato(await acao());
      return true;
    } catch (e) {
      setErro((e as Error).message);
      return false;
    } finally {
      setOcupado(false);
    }
  }, []);
  return { contrato, erro, executar, ocupado };
}
