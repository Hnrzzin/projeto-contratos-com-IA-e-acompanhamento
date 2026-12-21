// Leituras do Postgres e do bucket para a conferência (só GET/listagem; chave de serviço só no backend).
import { createHash } from "node:crypto";
import { lerTudo } from "../ler-tudo.js";
import { BUCKET } from "../empresa/supabase-empresa.js";
import type { EspelhoPg, VersaoPg } from "./conferir.js";

interface Config { url: string; chaveServico: string }
const q = encodeURIComponent;

export interface FontesConferencia {
  espelhos(): Promise<EspelhoPg[]>;
  versoes(): Promise<VersaoPg[]>;
  objetos(): Promise<string[]>;
  hashDoObjeto(caminho: string): Promise<string | null>;
}

export function criarFontesConferencia(cfg: Config, f: typeof fetch = fetch): FontesConferencia {
  const cab = { apikey: cfg.chaveServico, Authorization: `Bearer ${cfg.chaveServico}`, "Content-Type": "application/json" };
  const base = `${cfg.url}/storage/v1`;
  const ler = async (caminho: string): Promise<any[]> => {
    const r = await f(`${cfg.url}/rest/v1${caminho}`, { headers: cab, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`Falha ao consultar o cadastro (HTTP ${r.status}).`);
    return (await r.json()) as any[];
  };
  // Lista o bucket por pastas (o Storage lista um nível por vez; pasta vem sem `id`).
  async function listar(prefixo: string, profundidade = 0): Promise<string[]> {
    if (profundidade > 4) return [];
    const achados: string[] = [];
    for (let offset = 0; ; offset += 100) {
      const r = await f(`${base}/object/list/${BUCKET}`, { method: "POST", headers: cab, body: JSON.stringify({ prefix: prefixo, limit: 100, offset }), signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`Falha ao listar os arquivos (HTTP ${r.status}).`);
      const itens = (await r.json()) as { name: string; id: string | null }[];
      for (const i of itens) {
        const caminho = prefixo ? `${prefixo}/${i.name}` : i.name;
        if (i.id === null) achados.push(...(await listar(caminho, profundidade + 1)));
        else achados.push(caminho);
      }
      if (itens.length < 100) return achados;
    }
  }
  return {
    async espelhos() {
      return (await lerTudo(ler, "/contratos?select=id,origem_codigo,ativo&order=id")).map((l) => ({ id: l.id, origemCodigo: l.origem_codigo ?? null, ativo: !!l.ativo }));
    },
    async versoes() {
      const l = await lerTudo(ler, "/documento_versoes?select=versao,caminho_storage,hash_sha256,documentos!inner(contrato_id,tipo)&order=id");
      return l.map((v) => ({ contratoId: v.documentos.contrato_id, tipo: v.documentos.tipo, versao: v.versao, caminho: v.caminho_storage, hash: v.hash_sha256 ?? null }));
    },
    objetos: () => listar(""),
    async hashDoObjeto(caminho) {
      try {
        const r = await f(`${base}/object/${BUCKET}/${caminho.split("/").map(q).join("/")}`, { headers: cab, signal: AbortSignal.timeout(60_000) });
        if (!r.ok) return null;
        return createHash("sha256").update(Buffer.from(await r.arrayBuffer())).digest("hex");
      } catch {
        return null;
      }
    },
  };
}
