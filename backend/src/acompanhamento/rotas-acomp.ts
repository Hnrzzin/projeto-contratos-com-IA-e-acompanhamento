// Parte B: liberação do acompanhamento, delegação das etapas, cobrança e avisos.
// O acompanhamento só nasce depois das duas assinaturas (assinado da empresa recebido + confirmação do ADM).
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { CadastroAcesso, Papel } from "../auth/tipos-auth.js";
import type { BancoContratos } from "../banco.js";
import type { RepositorioEnvio } from "../envio/tipos-envio.js";
import { criarProvedorSimulado, criarServicoDados, type ServicoDados } from "../ia/servico.js";
import { ErroDominio, type Contrato } from "../tipos.js";
import { interpretarMensagem } from "./interpretar-mensagem.js";
import { validarAlteracaoSerie, validarNovaSerie } from "./series.js";
import { sugerirAcompanhamento } from "./sugestao.js";
import { calcularAvisos, type DependenciasAcomp } from "./tipos-acomp.js";

type Identificar = (req: FastifyRequest) => Promise<{ id: string; email: string; papel: Papel } | null>;

export function registrarRotasAcomp(app: FastifyInstance, dep: DependenciasAcomp, envio: RepositorioEnvio, banco: BancoContratos, identificar: Identificar, cadastro: CadastroAcesso, servicoDados: ServicoDados = criarServicoDados(criarProvedorSimulado())) {
  const repo = dep.repositorio;
  const agora = dep.agora ?? Date.now;

  async function exigir(req: FastifyRequest, papel: Papel) {
    const q = await identificar(req);
    if (!q) throw new ErroDominio("Sessão inválida ou expirada.", 401);
    if (q.papel !== papel) throw new ErroDominio(papel === "adm" ? "Acesso restrito ao administrador." : "Acesso restrito ao funcionário.", 403);
    return q;
  }
  async function contrato(codigo: string): Promise<Contrato> {
    const c = await banco.buscarContrato(codigo);
    if (!c) throw new ErroDominio("Contrato não encontrado.", 404);
    return c;
  }
  const situacao = async (codigo: string) => {
    const espelho = await envio.espelhoDoCodigo(codigo);
    if (!espelho) return { espelho: null, recebido: false, confirmadaEm: null as string | null };
    const d = await envio.dados(espelho.contratoId);
    return { espelho, recebido: d.assinado !== null, confirmadaEm: await repo.confirmacao(espelho.contratoId) };
  };

  app.get<{ Params: { codigo: string } }>("/adm/contratos/:codigo/acompanhamento", async (req) => {
    await exigir(req, "adm");
    const c = await contrato(req.params.codigo);
    const s = await situacao(c.codigo);
    // Confirmação feita antes de o contrato passar a registrar "Assinada": ajusta ao consultar.
    if (s.confirmadaEm && c.assinatura !== "Assinada") await banco.registrarAssinaturas(c.codigo);
    if (!s.espelho || !s.confirmadaEm) return { assinadoRecebido: s.recebido, confirmadaEm: s.confirmadaEm, gerado: false, funcionarios: [], etapas: [] };
    const etapas = await repo.listar(s.espelho.contratoId);
    // Contrato importado nasce sem etapas: o quadro aparece (vazio) e as etapas recorrentes são montadas ali, sem IA.
    return { assinadoRecebido: true, confirmadaEm: s.confirmadaEm, gerado: etapas.length > 0 || c.origem === "importado", importado: c.origem === "importado", funcionarios: await repo.funcionarios(), etapas };
  });

  app.post<{ Params: { codigo: string } }>("/adm/contratos/:codigo/assinaturas-completas", async (req, resposta) => {
    await exigir(req, "adm");
    const c = await contrato(req.params.codigo);
    const s = await situacao(c.codigo);
    if (!s.espelho || !s.recebido) throw new ErroDominio("Só é possível confirmar depois de receber o arquivo assinado pela empresa.", 409);
    if (!s.confirmadaEm) await repo.confirmarAssinaturas(s.espelho.contratoId, new Date(agora()));
    await banco.registrarAssinaturas(c.codigo);
    return resposta.status(204).send();
  });

  app.post<{ Params: { codigo: string } }>("/adm/contratos/:codigo/acompanhamento/gerar", async (req, resposta) => {
    await exigir(req, "adm");
    const c = await contrato(req.params.codigo);
    const s = await situacao(c.codigo);
    if (!s.espelho || !s.confirmadaEm) throw new ErroDominio("O acompanhamento só é montado depois das duas assinaturas.", 409);
    if (c.origem === "importado") throw new ErroDominio("Contrato importado não usa a montagem por IA: crie as etapas recorrentes no próprio quadro.", 409);
    if (await repo.temModulos(s.espelho.contratoId)) throw new ErroDominio("O acompanhamento deste contrato já foi montado.", 409);
    const { dados } = await servicoDados.dadosDoContrato(c);
    await repo.criarEstrutura(s.espelho.contratoId, sugerirAcompanhamento(dados, agora()));
    return resposta.status(201).send({ gerado: true });
  });

  // Etapas recorrentes mensais: criar, alterar (só as repetições abertas) e remover (as concluídas ficam no histórico).
  app.post<{ Params: { codigo: string } }>("/adm/contratos/:codigo/series", async (req, resposta) => {
    await exigir(req, "adm");
    const c = await contrato(req.params.codigo);
    const nova = validarNovaSerie(req.body);
    const s = await situacao(c.codigo);
    if (!s.espelho || !s.confirmadaEm) throw new ErroDominio("As etapas só podem ser criadas depois das duas assinaturas.", 409);
    return resposta.status(201).send({ serieId: await repo.criarSerie(s.espelho.contratoId, nova) });
  });
  // Lê uma mensagem/e-mail colado e PROPÕE etapas recorrentes (leitura local, sem IA e sem gravar nada).
  app.post<{ Params: { codigo: string } }>("/adm/contratos/:codigo/series/interpretar", async (req) => {
    await exigir(req, "adm");
    await contrato(req.params.codigo);
    const t = (req.body as { texto?: unknown } | null)?.texto;
    if (typeof t !== "string" || t.trim().length < 10 || t.length > 20000) throw new ErroDominio("Cole a mensagem (até 20 mil caracteres).", 422);
    return interpretarMensagem(t);
  });
  app.put<{ Params: { serieId: string } }>("/adm/series/:serieId", async (req, resposta) => {
    await exigir(req, "adm");
    const r = await repo.editarSerie(req.params.serieId, validarAlteracaoSerie(req.body));
    if (r === "serie_inexistente") throw new ErroDominio("Etapa recorrente não encontrada.", 404);
    if (r === "sem_abertas") throw new ErroDominio("Todas as repetições já foram concluídas; não há o que alterar.", 409);
    return resposta.status(204).send();
  });
  app.delete<{ Params: { serieId: string } }>("/adm/series/:serieId", async (req) => {
    await exigir(req, "adm");
    const r = await repo.removerSerie(req.params.serieId);
    if (r === "serie_inexistente") throw new ErroDominio("Etapa recorrente não encontrada.", 404);
    return r;
  });

  app.put<{ Params: { id: string }; Body: { funcionarioId?: unknown } }>("/adm/etapas/:id/responsavel", async (req, resposta) => {
    await exigir(req, "adm");
    const f = req.body?.funcionarioId;
    if (f !== null && typeof f !== "string") throw new ErroDominio("Informe o funcionário (ou null para remover).", 422);
    const r = await repo.atribuir(req.params.id, f);
    if (r === "etapa_inexistente") throw new ErroDominio("Etapa não encontrada.", 404);
    if (r === "funcionario_invalido") throw new ErroDominio("Funcionário inválido.", 422);
    return resposta.status(204).send();
  });

  app.post<{ Params: { id: string } }>("/adm/etapas/:id/cobranca", async (req, resposta) => {
    await exigir(req, "adm");
    if (!(await repo.registrarCobranca(req.params.id, new Date(agora())))) throw new ErroDominio("Etapa não encontrada.", 404);
    return resposta.status(204).send();
  });

  app.get("/adm/avisos", async (req) => {
    await exigir(req, "adm");
    return calcularAvisos(await repo.abertas(), agora());
  });

  app.get("/funcionario/avisos", async (req) => {
    const q = await exigir(req, "funcionario");
    const f = await cadastro.funcionarioPorEmail(q.email.toLowerCase());
    if (!f || !f.ativo || f.perfilId !== q.id) throw new ErroDominio("Sessão inválida ou expirada.", 401);
    return calcularAvisos(await repo.abertas(f.id), agora()).map(({ ultimaCobranca: _u, cobrar: _c, ...a }) => a);
  });
}
