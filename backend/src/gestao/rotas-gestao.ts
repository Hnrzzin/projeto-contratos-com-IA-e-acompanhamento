// T-031: rotas do funcionário (só o que é dele) e do ADM (acompanhamento, aceite manual, lista para gerar link).
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { CadastroAcesso, Papel } from "../auth/tipos-auth.js";
import { tokenDaRequisicao } from "../auth/rotas-auth.js";
import { ErroDominio } from "../tipos.js";
import { DIAS_CONCLUIDA_VISIVEL, MAX_OBSERVACAO, type DependenciasGestao } from "./tipos-gestao.js";

type Identificar = (req: FastifyRequest) => Promise<{ id: string; email: string; papel: Papel } | null>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function registrarRotasGestao(app: FastifyInstance, dep: DependenciasGestao, identificar: Identificar, cadastro: CadastroAcesso) {
  const { repositorio: repo } = dep;
  const agora = dep.agora ?? Date.now;

  async function exigir(req: FastifyRequest, papel: Papel) {
    const q = await identificar(req);
    if (!q) throw new ErroDominio("Sessão inválida ou expirada.", 401);
    if (q.papel !== papel) throw new ErroDominio(papel === "adm" ? "Acesso restrito ao administrador." : "Acesso restrito ao funcionário.", 403);
    return q;
  }
  // O funcionário é sempre o da sessão; nada vindo da requisição escolhe de quem são as etapas.
  async function funcionarioDaSessao(req: FastifyRequest): Promise<string> {
    const q = await exigir(req, "funcionario");
    const f = await cadastro.funcionarioPorEmail(q.email.toLowerCase());
    if (!f || !f.ativo || f.perfilId !== q.id) throw new ErroDominio("Sessão inválida ou expirada.", 401);
    return f.id;
  }

  app.addHook("onSend", async (req, resposta) => {
    if (req.url.startsWith("/funcionario") || req.url.startsWith("/adm")) resposta.header("Cache-Control", "no-store");
  });

  const corteDeOcultacao = () => new Date(agora() - DIAS_CONCLUIDA_VISIVEL * 86_400_000);

  app.get("/funcionario/etapas", async (req) => repo.etapasDoFuncionario(await funcionarioDaSessao(req), corteDeOcultacao(), agora()));

  app.post<{ Params: { id: string } }>("/funcionario/etapas/:id/concluir", async (req, resposta) => {
    const fid = await funcionarioDaSessao(req);
    if (!UUID.test(req.params.id)) throw new ErroDominio("Etapa não encontrada.", 404);
    // D-113: observação opcional, validada antes de concluir (recusa não deixa a etapa meio feita).
    const bruta = (req.body as { observacao?: unknown } | null | undefined)?.observacao;
    if (bruta !== undefined && bruta !== null && typeof bruta !== "string") throw new ErroDominio("Observação inválida.", 422);
    const observacao = typeof bruta === "string" ? bruta.trim() : "";
    if (observacao.length > MAX_OBSERVACAO) throw new ErroDominio(`A observação aceita até ${MAX_OBSERVACAO} caracteres.`, 422);
    const r = await repo.concluirEtapa(fid, req.params.id, tokenDaRequisicao(req) ?? "", observacao || undefined);
    if (r === "nao_encontrada") throw new ErroDominio("Etapa não encontrada.", 404); // igual para etapa de colega: não revela que existe
    if (r === "ja_concluida") throw new ErroDominio("Etapa já concluída.", 409);
    return resposta.status(204).send();
  });

  app.get("/adm/acompanhamento", async (req) => {
    await exigir(req, "adm");
    return { etapas: await repo.acompanhamento(agora()), modulos: await repo.modulos() };
  });

  app.post<{ Params: { id: string } }>("/adm/modulos/:id/aceite", async (req, resposta) => {
    await exigir(req, "adm");
    // Observação opcional (até 1000 caracteres), validada antes de gravar; só espaços = sem observação.
    const bruta = (req.body as { observacao?: unknown } | null | undefined)?.observacao;
    if (bruta !== undefined && bruta !== null && typeof bruta !== "string") throw new ErroDominio("Observação inválida.", 422);
    const texto = (bruta ?? "").trim();
    if (texto.length > MAX_OBSERVACAO) throw new ErroDominio(`A observação pode ter até ${MAX_OBSERVACAO} caracteres.`, 422);
    if (!UUID.test(req.params.id) || !(await repo.registrarAceite(req.params.id, new Date(agora()), texto || undefined))) throw new ErroDominio("Módulo não encontrado.", 404);
    return resposta.status(204).send();
  });

  app.get("/adm/etapas-concluidas", async (req) => {
    await exigir(req, "adm");
    return { etapas: await repo.concluidas(corteDeOcultacao()) };
  });

  // Melhoria 3: exclusão em lote. Cada etapa é uma transação própria (função da migração 13); a que não for concluída é ignorada e contada.
  app.post("/adm/etapas-concluidas/excluir", async (req) => {
    await exigir(req, "adm");
    const ids = (req.body as { ids?: unknown } | null | undefined)?.ids;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 200 || !ids.every((i) => typeof i === "string" && UUID.test(i))) throw new ErroDominio("Escolha de 1 a 200 etapas.", 422);
    let excluidas = 0;
    for (const id of new Set(ids as string[])) if ((await repo.excluirConcluida(id)) === "ok") excluidas++;
    return { excluidas, ignoradas: new Set(ids).size - excluidas };
  });

  // D-112: só concluída; qualquer outra etapa é recusada aqui, não só escondida na tela.
  app.delete<{ Params: { id: string } }>("/adm/etapas-concluidas/:id", async (req, resposta) => {
    await exigir(req, "adm");
    const r = UUID.test(req.params.id) ? await repo.excluirConcluida(req.params.id) : "nao_encontrada";
    if (r === "nao_encontrada") throw new ErroDominio("Etapa não encontrada.", 404);
    if (r === "nao_concluida") throw new ErroDominio("Só etapas concluídas podem ser excluídas.", 409);
    return resposta.status(204).send();
  });

  app.get("/adm/contratos", async (req) => {
    await exigir(req, "adm");
    return repo.contratos();
  });
}
