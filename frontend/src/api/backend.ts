import { useEffect, useState } from "react";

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

export async function chamar<T>(caminho: string, opcoes: { metodo?: string; corpo?: unknown; bruto?: Blob; autenticado?: boolean } = {}): Promise<T> {
  const cab: Record<string, string> = {};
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
  let r: Response;
  try {
    r = await fetch(`/api${caminho}`, { method: opcoes.metodo ?? "GET", headers: cab, body: corpo });
  } catch {
    throw new ErroApi(0, "Não foi possível falar com o servidor. Ele está em execução?");
  }
  if (r.status === 204) return undefined as T;
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroApi(r.status, (dados as { erro?: string }).erro ?? `Erro ${r.status}`);
  return dados as T;
}

/** Carrega dados de uma rota; sem dados de demonstração como alternativa (T-031). */
export function useDados<T>(caminho: string | null, versao = 0) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<ErroApi | null>(null);
  useEffect(() => {
    let vivo = true;
    if (!caminho) return;
    setErro(null);
    chamar<T>(caminho)
      .then((d) => vivo && setDados(d))
      .catch((e: ErroApi) => vivo && setErro(e));
    return () => {
      vivo = false;
    };
  }, [caminho, versao]);
  return { dados, erro };
}
