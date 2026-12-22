import { useEffect, useState, useRef } from "react";

// T-031: cliente das rotas protegidas e públicas do backend (via proxy /api). Sem chaves no frontend.
// O token de sessão fica em sessionStorage (some ao fechar a aba); cookie x corpo JSON segue em validação.

export type Papel = "adm" | "funcionario";
const CHAVE = "nv.sessao";

export class ErroApi extends Error {
  constructor(
    public status: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export const sessao = {
  token: () => sessionStorage.getItem(CHAVE),
  guardar: (t: string) => sessionStorage.setItem(CHAVE, t),
  limpar: () => sessionStorage.removeItem(CHAVE),
};

/** A sessão acabou enquanto a tela estava aberta; `Protegido` pede o login por cima, sem desmontar nada. */
export const SESSAO_EXPIRADA = "nv:sessao-expirada";

/** Único ponto de saída para a API: traduz falta de rede e avisa quando a sessão expirou (401 com token enviado). */
export async function pedir(caminho: string, init: RequestInit = {}): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(`/api${caminho}`, init);
  } catch {
    throw new ErroApi(0, "Não foi possível falar com o servidor. Ele está em execução?");
  }
  if (r.status === 401 && new Headers(init.headers).has("authorization")) window.dispatchEvent(new Event(SESSAO_EXPIRADA));
  return r;
}

export async function chamar<T>(caminho: string, opcoes: { metodo?: string; corpo?: unknown; bruto?: Blob; autenticado?: boolean; cabecalhos?: Record<string, string> } = {}): Promise<T> {
  const cab: Record<string, string> = { ...opcoes.cabecalhos };
  const t = opcoes.autenticado === false ? null : sessao.token();
  if (t) cab.authorization = `Bearer ${t}`;
  let corpo: BodyInit | undefined;
  if (opcoes.bruto) {
    cab["content-type"] = "application/pdf";
    cab["x-nome-arquivo"] = encodeURIComponent((opcoes.bruto as File).name ?? "assinado.pdf");
    corpo = opcoes.bruto;
  } else if (opcoes.corpo !== undefined) {
    cab["content-type"] = "application/json";
    corpo = JSON.stringify(opcoes.corpo);
  }
  const r = await pedir(caminho, { method: opcoes.metodo ?? "GET", headers: cab, body: corpo });
  if (r.ok && opcoes.metodo && opcoes.metodo !== "GET") window.dispatchEvent(new Event(GRAVOU));
  if (r.status === 204) return undefined as T;
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroApi(r.status, (dados as { erro?: string }).erro ?? erroPadrao(r.status));
  return dados as T;
}

/** Disparado depois de cada gravação bem-sucedida. */
export const GRAVOU = "nv-gravou";

/** Texto para quando a resposta não traz mensagem própria. */
export const erroPadrao = (status: number) => (status >= 500 ? "Não foi possível falar com o servidor. Tente de novo em instantes." : `Erro ${status}`);

/** Carrega dados de uma rota; sem dados de demonstração como alternativa (T-031). */
/** Recarga que falhou com dados antigos na tela: o Shell avisa. */
export const FALHA_RECARGA = "nv-falha-recarga";

export function useDados<T>(caminho: string | null, versao = 0) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<ErroApi | null>(null);
  const carregou = useRef(false);
  useEffect(() => {
    let vivo = true;
    if (!caminho) return;
    setErro(null);
    chamar<T>(caminho)
      .then((d) => {
        if (!vivo) return;
        carregou.current = true;
        setDados(d);
        window.dispatchEvent(new CustomEvent(FALHA_RECARGA, { detail: false }));
      })
      .catch((e: ErroApi) => {
        if (!vivo) return;
        setErro(e);
        if (carregou.current) window.dispatchEvent(new CustomEvent(FALHA_RECARGA, { detail: true }));
      });
    return () => {
      vivo = false;
    };
  }, [caminho, versao]);
  return { dados, erro };
}

/** Baixa um arquivo de rota protegida (com o token) e entrega ao navegador como download. */
export async function baixarArquivo(caminho: string, nomeSugerido: string): Promise<Headers> {
  const t = sessao.token();
  const r = await pedir(caminho, { headers: t ? { authorization: `Bearer ${t}` } : {} });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new ErroApi(r.status, (j as { erro?: string }).erro ?? erroPadrao(r.status));
  }
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeSugerido;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return r.headers;
}
