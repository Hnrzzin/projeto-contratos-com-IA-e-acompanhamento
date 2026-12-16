// T-029: implementações reais sobre `fetch` (PostgREST e Storage do Supabase), sem pacote novo.
// Chave de serviço só no backend, vinda do ambiente do processo (D-45). Nenhum valor vai a log ou exceção.
import type { Armazenamento, DocumentoVigente, LinkEmpresa, RepositorioLinks } from "./tipos-empresa.js";

export const BUCKET = "contratos";

interface Config {
  url: string;
  chaveServico: string;
}

const q = encodeURIComponent;

function mapear(l: any): LinkEmpresa {
  return {
    id: l.id,
    contratoId: l.contrato_id,
    empresaId: l.empresa_id,
    expiraEm: l.expira_em,
    revogadoEm: l.revogado_em ?? null,
    desativadoEm: l.desativado_em ?? null,
  };
}

export function criarRepositorioPostgrest(cfg: Config, f: typeof fetch = fetch): RepositorioLinks {
  const cab = { apikey: cfg.chaveServico, Authorization: `Bearer ${cfg.chaveServico}`, "Content-Type": "application/json" };
  const rest = (caminho: string, init: RequestInit = {}) =>
    f(`${cfg.url}/rest/v1${caminho}`, { ...init, headers: { ...cab, ...(init.headers as object) }, signal: AbortSignal.timeout(10_000) });
  const ok = async (r: Response, acao: string) => {
    if (!r.ok) throw new Error(`Falha ao ${acao} (HTTP ${r.status}).`);
    return r;
  };
  const agoraIso = () => new Date().toISOString();

  return {
    async buscarPorHash(hash) {
      const r = await ok(await rest(`/links_empresa?token_hash=eq.${q(hash)}&select=*&limit=1`), "consultar o link");
      const l = (await r.json()) as any[];
      return l[0] ? mapear(l[0]) : null;
    },
    async contratoEmpresa(contratoId) {
      const r = await ok(await rest(`/contratos?id=eq.${q(contratoId)}&ativo=eq.true&select=empresa_id&limit=1`), "consultar o contrato");
      const l = (await r.json()) as any[];
      return l[0] ? { empresaId: l[0].empresa_id } : null;
    },
    async revogarAtivosDoContrato(contratoId) {
      await ok(
        await rest(`/links_empresa?contrato_id=eq.${q(contratoId)}&revogado_em=is.null&desativado_em=is.null`, { method: "PATCH", body: JSON.stringify({ revogado_em: agoraIso() }) }),
        "revogar links anteriores",
      );
    },
    async criar(contratoId, empresaId, hash, expiraEm) {
      const r = await ok(
        await rest(`/links_empresa`, { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ contrato_id: contratoId, empresa_id: empresaId, token_hash: hash, expira_em: expiraEm }) }),
        "criar o link",
      );
      return mapear(((await r.json()) as any[])[0]);
    },
    async revogar(linkId) {
      const r = await ok(
        await rest(`/links_empresa?id=eq.${q(linkId)}&revogado_em=is.null`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ revogado_em: agoraIso() }) }),
        "revogar o link",
      );
      return ((await r.json()) as any[]).length > 0;
    },
    async reivindicar(linkId) {
      const r = await ok(
        await rest(`/links_empresa?id=eq.${q(linkId)}&desativado_em=is.null&revogado_em=is.null&expira_em=gt.${q(agoraIso())}`, {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ desativado_em: agoraIso() }),
        }),
        "reservar o link",
      );
      return ((await r.json()) as any[]).length > 0;
    },
    async liberar(linkId) {
      await ok(await rest(`/links_empresa?id=eq.${q(linkId)}`, { method: "PATCH", body: JSON.stringify({ desativado_em: null }) }), "liberar o link");
    },
    async registrarEvento(linkId, evento, ip) {
      await ok(await rest(`/registro_acessos`, { method: "POST", body: JSON.stringify({ link_id: linkId, evento, ip }) }), "registrar o acesso");
    },
    async documentoVigente(contratoId) {
      const r = await ok(
        await rest(`/documentos?contrato_id=eq.${q(contratoId)}&tipo=eq.contrato_pdf&select=nome,documento_versoes(versao,caminho_storage)&order=criado_em.desc&limit=1`),
        "consultar o documento",
      );
      const d = ((await r.json()) as any[])[0];
      const v = (d?.documento_versoes ?? []).sort((a: any, b: any) => b.versao - a.versao)[0];
      return v ? ({ nome: d.nome, versao: v.versao, caminhoStorage: v.caminho_storage } satisfies DocumentoVigente) : null;
    },
    async proximoCaminhoAssinado(contratoId) {
      const r = await ok(await rest(`/documentos?contrato_id=eq.${q(contratoId)}&tipo=eq.assinado&select=id,documento_versoes(versao)&limit=1`), "consultar assinados");
      const d = ((await r.json()) as any[])[0];
      const max = Math.max(0, ...((d?.documento_versoes ?? []) as any[]).map((x) => x.versao));
      const versao = max + 1;
      return { versao, caminho: `${contratoId}/assinado/v${versao}.pdf` };
    },
    async registrarVersaoAssinada(contratoId, versao, caminho, hashSha256, nome) {
      const r = await ok(await rest(`/documentos?contrato_id=eq.${q(contratoId)}&tipo=eq.assinado&select=id&limit=1`), "consultar assinados");
      let id = ((await r.json()) as any[])[0]?.id as string | undefined;
      if (!id) {
        const c = await ok(
          await rest(`/documentos`, { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ contrato_id: contratoId, tipo: "assinado", nome }) }),
          "criar o documento assinado",
        );
        id = ((await c.json()) as any[])[0].id;
      }
      await ok(
        await rest(`/documento_versoes`, { method: "POST", body: JSON.stringify({ documento_id: id, versao, caminho_storage: caminho, hash_sha256: hashSha256 }) }),
        "registrar a versão assinada",
      );
    },
  };
}

export function criarArmazenamentoSupabase(cfg: Config, f: typeof fetch = fetch): Armazenamento {
  const cab = { apikey: cfg.chaveServico, Authorization: `Bearer ${cfg.chaveServico}` };
  const base = `${cfg.url}/storage/v1`;
  const caminhoSeguro = (c: string) => c.split("/").map(q).join("/");

  return {
    async linkTemporario(caminho, segundos) {
      const r = await f(`${base}/object/sign/${BUCKET}/${caminhoSeguro(caminho)}`, {
        method: "POST",
        headers: { ...cab, "Content-Type": "application/json" },
        body: JSON.stringify({ expiresIn: segundos }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) throw new Error(`Falha ao gerar o link temporário (HTTP ${r.status}).`);
      const j = (await r.json()) as { signedURL?: string };
      if (!j.signedURL) throw new Error("Resposta sem link temporário.");
      return `${base}${j.signedURL.startsWith("/") ? "" : "/"}${j.signedURL}`;
    },
    async enviar(caminho, conteudo) {
      const r = await f(`${base}/object/${BUCKET}/${caminhoSeguro(caminho)}`, {
        method: "POST",
        headers: { ...cab, "Content-Type": "application/pdf", "x-upsert": "false" },
        body: new Uint8Array(conteudo),
        signal: AbortSignal.timeout(60_000),
      });
      if (!r.ok) throw new Error(`Falha ao gravar o arquivo (HTTP ${r.status}).`);
    },
    async remover(caminho) {
      await f(`${base}/object/${BUCKET}/${caminhoSeguro(caminho)}`, { method: "DELETE", headers: cab, signal: AbortSignal.timeout(10_000) });
    },
  };
}
