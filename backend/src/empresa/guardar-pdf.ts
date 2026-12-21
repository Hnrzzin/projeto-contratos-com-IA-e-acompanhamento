// Guarda um PDF e registra a versão. Cada pedido tem seu próprio arquivo, então uma falha nunca apaga o de outro.
import { createHash, randomUUID } from "node:crypto";
import type { Armazenamento } from "./tipos-empresa.js";

/** Confere o formato de um PDF sem abrir o arquivo (abrir exporia o processo a PDF malicioso): cabeçalho `%PDF-1.` ou `%PDF-2.` e marca `%%EOF` no fim. Não prova que o arquivo é íntegro; recusa o que claramente não é PDF ou veio cortado. */
export function pareceUmPdf(b: Buffer): boolean {
  if (!/^%PDF-[12]\./.test(b.subarray(0, 8).toString("latin1"))) return false;
  return b.subarray(Math.max(0, b.length - 2048)).toString("latin1").includes("%%EOF");
}

/** O banco respondeu que não gravou (4xx). Qualquer outra falha é incerta: pode ter gravado. */
export class RecusadoPeloBanco extends Error {}

export type Rest = (caminho: string, init?: RequestInit) => Promise<Response>;

export async function guardarPdf<T>(armazenamento: Armazenamento, pasta: string, corpo: Buffer, registrar: (caminho: string, hashSha256: string) => Promise<T>): Promise<T> {
  const caminho = `${pasta}/${randomUUID()}.pdf`;
  await armazenamento.enviar(caminho, corpo);
  try {
    return await registrar(caminho, createHash("sha256").update(corpo).digest("hex"));
  } catch (e) {
    // shortcut: arquivo sem registro pode sobrar no Storage após falha incerta; limpar por rotina se acumular.
    if (e instanceof RecusadoPeloBanco) await armazenamento.remover(caminho).catch(() => undefined);
    throw e;
  }
}

const falha = (r: Response, acao: string) => new (r.status >= 400 && r.status < 500 ? RecusadoPeloBanco : Error)(`Falha ao ${acao} (HTTP ${r.status}).`);

/** Cria o documento do tipo (se faltar) e a próxima versão; conflito (409) relê e tenta o número seguinte. */
export async function registrarVersao(rest: Rest, contratoId: string, tipo: "contrato_pdf" | "assinado", caminho: string, hashSha256: string, nome: string): Promise<number> {
  const q = encodeURIComponent;
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const achado = await rest(`/documentos?contrato_id=eq.${q(contratoId)}&tipo=eq.${tipo}&select=id,documento_versoes(versao)&order=criado_em.asc,id.asc&limit=1`);
    if (!achado.ok) throw falha(achado, "consultar o documento");
    let doc = ((await achado.json()) as { id: string; documento_versoes?: { versao: number }[] }[])[0];
    if (!doc) {
      const criado = await rest(`/documentos`, { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ contrato_id: contratoId, tipo, nome }) });
      if (criado.status === 409) continue;
      if (!criado.ok) throw falha(criado, "criar o documento");
      doc = { id: ((await criado.json()) as { id: string }[])[0]!.id };
    }
    const versao = Math.max(0, ...(doc.documento_versoes ?? []).map((x) => x.versao)) + 1;
    const r = await rest(`/documento_versoes`, { method: "POST", body: JSON.stringify({ documento_id: doc.id, versao, caminho_storage: caminho, hash_sha256: hashSha256 }) });
    if (r.ok) return versao;
    if (r.status !== 409) throw falha(r, "registrar a versão");
  }
  throw new RecusadoPeloBanco("Não foi possível reservar uma versão do documento.");
}
