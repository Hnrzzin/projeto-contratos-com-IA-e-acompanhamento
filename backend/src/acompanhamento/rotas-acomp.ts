// Parte B: liberação do acompanhamento, delegação das etapas, cobrança e avisos.
// O acompanhamento só nasce depois das duas assinaturas (assinado da empresa recebido + confirmação do ADM).
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { CadastroAcesso, Papel } from "../auth/tipos-auth.js";
import type { BancoContratos } from "../banco.js";
import type { RepositorioEnvio } from "../envio/tipos-envio.js";
import { criarProvedorSimulado, criarServicoDados, type ServicoDados } from "../ia/servico.js";
import { ErroDominio, type Contrato } from "../tipos.js";
import { interpretarMensagem } from "./interpretar-mensagem.js";
import { validarAlteracaoSerie, validarEdicaoEtapa, validarEtapaPontual, validarMotivo, validarNovaSerie, dataValida, validarObservacao } from "./series.js";
import { montarDosDados, sugerirFimDaVigencia } from "./sugestao.js";
import { montarICS } from "./calendario.js";
import { calcularAvisos, calcularAvisosVigencia, repeticaoJaAparece, type Autor, type DependenciasAcomp, type ResultadoEtapa } from "./tipos-acomp.js";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RECUSAS: Record<Exclude<ResultadoEtapa, "ok">, [404 | 409 | 422, string]> = {
  etapa_inexistente: [404, "Etapa não encontrada."],
  contrato_inexistente: [404, "Contrato não encontrado."],
  arquivada: [409, "Esta etapa está arquivada. Recupere-a antes de alterar."],
  concluida: [409, "Etapa concluída não pode ser alterada."],
  recorrente: [409, "Etapa recorrente é alterada no quadro de etapas recorrentes."],
  duplicada: [409, "Isso já foi registrado: há um item igual."],
  modulo_invalido: [422, "Módulo inválido."],
  funcionario_invalido: [422, "Funcionário inválido."],
  sem_mudanca: [409, "A etapa já estava nesse estado. Atualize a tela."],
  sem_assinaturas: [409, "As etapas só podem ser criadas depois das duas assinaturas."],
};
function exigirOk(r: ResultadoEtapa) {
  if (r !== "ok") throw new ErroDominio(RECUSAS[r][1], RECUSAS[r][0]);
}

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
  const autorAdm = async (req: FastifyRequest): Promise<Autor> => {
    const q = await exigir(req, "adm");
    return { id: q.id, nome: q.email };
  };
  async function contrato(codigo: string): Promise<Contrato> {
    const c = await banco.buscarContrato(codigo);
    if (!c) throw new ErroDominio("Contrato não encontrado.", 404);
    return c;
  }
  const situacao = async (c: Contrato) => {
    const espelho = await envio.espelhoDoContrato(c);
    if (!espelho) return { espelho: null, recebido: false, confirmadaEm: null as string | null };
    const d = await envio.dados(espelho.contratoId);
    return { espelho, recebido: d.assinado !== null, confirmadaEm: await repo.confirmacao(espelho.contratoId) };
  };

  // Para a lista de contratos: inclui etapa sem responsável (/adm/acompanhamento só traz as delegadas).
  app.get("/adm/proximas-etapas", async (req) => {
    await exigir(req, "adm");
    const contratos = await banco.listarContratos();
    const desta = (e: { contrato: string; contratoId?: string }) => contratos.every((c) => c.codigo !== e.contrato || !c.espelhoId || !e.contratoId || c.espelhoId === e.contratoId);
    return (await repo.abertas()).filter(desta).filter((e) => repeticaoJaAparece(e, agora())).map((e) => ({ contrato: e.contrato, etapa: e.nome, prazo: e.prazo, funcionario: e.responsavel?.nome ?? "Sem responsável" }));
  });

  app.get<{ Params: { codigo: string } }>("/adm/contratos/:codigo/acompanhamento", async (req) => {
    await exigir(req, "adm");
    const c = await contrato(req.params.codigo);
    const s = await situacao(c);
    if (!s.espelho || !s.confirmadaEm) return { assinadoRecebido: s.recebido, confirmadaEm: s.confirmadaEm, gerado: false, funcionarios: [], etapas: [], modulos: [], arquivadas: [] };
    // D-114: `visivel` = a repetição já apareceu (3 dias antes do prazo). O quadro das recorrentes usa todas; as listas e contagens só as visíveis.
    const etapas = (await repo.listar(s.espelho.contratoId)).map((e) => ({ ...e, visivel: repeticaoJaAparece(e, agora()) }));
    // Contrato importado nasce sem etapas: o quadro aparece (vazio) e as etapas recorrentes são montadas ali, sem IA.
    const id = s.espelho.contratoId;
    const [modulos, arquivadas, funcionarios, fimVigencia] = await Promise.all([repo.modulos(id), repo.arquivadas(id), repo.funcionarios(), repo.fimDaVigencia(id)]);
    const gerado = modulos.length > 0 || etapas.length > 0 || c.origem === "importado";
    // Sugestão só antes de montar, e só com o que já foi lido (nenhuma chamada de IA para abrir o quadro).
    const lidos = !gerado && servicoDados.dadosJaExtraidos ? await servicoDados.dadosJaExtraidos(c) : null;
    const sugestaoFim = lidos ? sugerirFimDaVigencia(lidos.dados) : null;
    // Com módulos já montados o quadro continua aparecendo, mesmo que todas as etapas estejam arquivadas.
    return { assinadoRecebido: true, confirmadaEm: s.confirmadaEm, gerado, importado: c.origem === "importado", funcionarios, etapas, modulos, arquivadas, fimVigencia, sugestaoFim };
  });

  // Preencher ou corrigir o fim da vigência depois de montado o acompanhamento (D-142: sem data final, o ADM preenche à mão).
  app.put<{ Params: { codigo: string } }>("/adm/contratos/:codigo/vigencia-fim", async (req, resposta) => {
    await exigir(req, "adm");
    const c = await contrato(req.params.codigo);
    const s = await situacao(c);
    if (!s.espelho) throw new ErroDominio("O contrato ainda não tem acompanhamento.", 409);
    const fim = (req.body as { fimVigencia?: unknown } | null)?.fimVigencia;
    if (!dataValida(fim)) throw new ErroDominio("Fim da vigência inválido.", 422);
    await repo.definirFimDaVigencia(s.espelho.contratoId, fim);
    await banco.registrarFimDaVigencia(c.codigo, fim);
    return resposta.status(204).send();
  });

  app.post<{ Params: { codigo: string } }>("/adm/contratos/:codigo/assinaturas-completas", async (req, resposta) => {
    await exigir(req, "adm");
    const c = await contrato(req.params.codigo);
    const s = await situacao(c);
    if (!s.espelho || !s.recebido) throw new ErroDominio("Só é possível confirmar depois de receber o arquivo assinado pela empresa.", 409);
    if (!s.confirmadaEm) await repo.confirmarAssinaturas(s.espelho.contratoId, new Date(agora()));
    await banco.registrarAssinaturas(c.codigo);
    return resposta.status(204).send();
  });

  app.post<{ Params: { codigo: string } }>("/adm/contratos/:codigo/acompanhamento/gerar", async (req, resposta) => {
    await exigir(req, "adm");
    const c = await contrato(req.params.codigo);
    const s = await situacao(c);
    if (!s.espelho || !s.confirmadaEm) throw new ErroDominio("O acompanhamento só é montado depois das duas assinaturas.", 409);
    if (c.origem === "importado") throw new ErroDominio("Contrato importado não usa a montagem por IA: crie as etapas recorrentes no próprio quadro.", 409);
    if (await repo.temModulos(s.espelho.contratoId)) throw new ErroDominio("O acompanhamento deste contrato já foi montado.", 409);
    const fim = (req.body as { fimVigencia?: unknown } | null)?.fimVigencia ?? null;
    if (fim !== null && !dataValida(fim)) throw new ErroDominio("Fim da vigência inválido.", 422);
    const lidos = servicoDados.dadosJaExtraidos ? await servicoDados.dadosJaExtraidos(c) : await servicoDados.dadosDoContrato(c);
    if (!lidos) throw new ErroDominio("Abra antes a prévia do contrato: é ela que lê os dados usados aqui.", 409);
    const { modulos, faltou } = montarDosDados(lidos.dados, agora(), fim);
    // O fim vai antes: se ele falhar, nada foi montado e dá para repetir.
    if (fim) await repo.definirFimDaVigencia(s.espelho.contratoId, fim);
    await repo.criarEstrutura(s.espelho.contratoId, modulos);
    if (fim) await banco.registrarFimDaVigencia(c.codigo, fim);
    return resposta.status(201).send({ gerado: true, faltou });
  });

  // Etapas recorrentes mensais: criar, alterar (só as repetições abertas) e remover (as concluídas ficam no histórico).
  app.post<{ Params: { codigo: string } }>("/adm/contratos/:codigo/series", async (req, resposta) => {
    const autor = await autorAdm(req);
    const c = await contrato(req.params.codigo);
    const nova = validarNovaSerie(req.body);
    const s = await situacao(c);
    if (!s.espelho || !s.confirmadaEm) throw new ErroDominio("As etapas só podem ser criadas depois das duas assinaturas.", 409);
    return resposta.status(201).send({ serieId: await repo.criarSerie(s.espelho.contratoId, nova, autor) });
  });
  /** Razões sociais que a leitura de mensagem reconhece neste contrato. */
  async function partes(codigo: string) {
    const c = await contrato(codigo);
    const espelho = await envio.espelhoDoContrato(c);
    const nome = (espelho ? (await envio.contratante(espelho.contratoId))?.nome : null) ?? c.empresa;
    return { contratante: nome === "Empresa a definir" ? null : nome, perfil: espelho ? ((await envio.perfilNovale(espelho.contratoId))?.nome ?? null) : null };
  }
  app.get<{ Params: { codigo: string } }>("/adm/contratos/:codigo/series/reconhecidos", async (req) => {
    await exigir(req, "adm");
    return partes(req.params.codigo);
  });
  // Lê uma mensagem/e-mail colado e PROPÕE etapas recorrentes (leitura local, sem IA e sem gravar nada).
  app.post<{ Params: { codigo: string } }>("/adm/contratos/:codigo/series/interpretar", async (req) => {
    await exigir(req, "adm");
    const p = await partes(req.params.codigo);
    const t = (req.body as { texto?: unknown } | null)?.texto;
    if (typeof t !== "string" || t.trim().length < 10 || t.length > 20000) throw new ErroDominio("Cole a mensagem (até 20 mil caracteres).", 422);
    return interpretarMensagem(t, p);
  });
  app.put<{ Params: { serieId: string } }>("/adm/series/:serieId", async (req, resposta) => {
    const autor = await autorAdm(req);
    const r = await repo.editarSerie(req.params.serieId, validarAlteracaoSerie(req.body), autor);
    if (r === "serie_inexistente") throw new ErroDominio("Etapa recorrente não encontrada.", 404);
    if (r === "sem_abertas") throw new ErroDominio("Todas as repetições já foram concluídas; não há o que alterar.", 409);
    return resposta.status(204).send();
  });
  app.delete<{ Params: { serieId: string } }>("/adm/series/:serieId", async (req) => {
    const autor = await autorAdm(req);
    const r = await repo.removerSerie(req.params.serieId, autor);
    if (r === "serie_inexistente") throw new ErroDominio("Etapa recorrente não encontrada.", 404);
    return r;
  });

  app.put<{ Params: { id: string }; Body: { funcionarioId?: unknown } }>("/adm/etapas/:id/responsavel", async (req, resposta) => {
    const autor = await autorAdm(req);
    const f = req.body?.funcionarioId;
    if (f !== null && typeof f !== "string") throw new ErroDominio("Informe o funcionário (ou null para remover).", 422);
    exigirOk(await repo.atribuir(req.params.id, f, autor));
    return resposta.status(204).send();
  });

  // ---------- etapas pontuais: adicionar, editar, arquivar, recuperar, observar (só ADM; D: 18/12) ----------
  app.post<{ Params: { codigo: string } }>("/adm/contratos/:codigo/etapas", async (req, resposta) => {
    const autor = await autorAdm(req);
    const c = await contrato(req.params.codigo);
    const nova = validarEtapaPontual(req.body);
    const motivo = validarMotivo(req.body);
    const espelho = await envio.espelhoDoContrato(c);
    if (!espelho) exigirOk("sem_assinaturas");
    exigirOk(await repo.criarEtapa(espelho!.contratoId, nova, motivo, autor));
    return resposta.status(201).send({ criada: true });
  });
  app.put<{ Params: { id: string } }>("/adm/etapas/:id", async (req, resposta) => {
    const autor = await autorAdm(req);
    const alteracao = validarEdicaoEtapa(req.body);
    exigirOk(await repo.editarEtapa(req.params.id, alteracao, validarMotivo(req.body), autor));
    return resposta.status(204).send();
  });
  for (const [acao, arquivar] of [["arquivar", true], ["recuperar", false]] as const) {
    app.post<{ Params: { id: string } }>(`/adm/etapas/:id/${acao}`, async (req, resposta) => {
      const autor = await autorAdm(req);
      exigirOk(await repo.arquivarEtapa(req.params.id, arquivar, validarMotivo(req.body), autor));
      return resposta.status(204).send();
    });
  }
  app.get<{ Params: { id: string } }>("/adm/etapas/:id/registro", async (req, resposta) => {
    await exigir(req, "adm");
    resposta.header("Cache-Control", "no-store");
    return repo.registro(req.params.id);
  });
  app.post<{ Params: { id: string } }>("/adm/etapas/:id/observacoes", async (req, resposta) => {
    const autor = await autorAdm(req);
    exigirOk(await repo.observar(req.params.id, validarObservacao(req.body), autor));
    return resposta.status(201).send({ registrada: true });
  });

  app.post<{ Params: { id: string } }>("/adm/etapas/:id/cobranca", async (req, resposta) => {
    await exigir(req, "adm");
    if (!(await repo.registrarCobranca(req.params.id, new Date(agora())))) throw new ErroDominio("Etapa não encontrada.", 404);
    return resposta.status(204).send();
  });

  // Sino: atrasada até 3 dias depois do prazo. "Hoje" do ADM: `?atrasadas=todas`, sem corte (D-139).
  app.get<{ Querystring: { atrasadas?: string } }>("/adm/avisos", async (req) => {
    await exigir(req, "adm");
    return calcularAvisos(await repo.abertas(), agora(), req.query.atrasadas === "todas");
  });

  // Melhoria 7: prazos em .ics. ADM: todos, ou só de um contrato (?contrato=) ou de um funcionário (?funcionario=). Funcionário: só os dele.
  const enviarIcs = (resposta: FastifyReply, ics: string, nome: string) =>
    resposta.header("Content-Type", "text/calendar; charset=utf-8").header("Content-Disposition", `attachment; filename="${nome}"`).header("Cache-Control", "no-store").send(ics);
  app.get<{ Querystring: { contrato?: string; funcionario?: string } }>("/adm/calendario.ics", async (req, resposta) => {
    await exigir(req, "adm");
    const { contrato, funcionario } = req.query;
    if (funcionario !== undefined && !UUID.test(funcionario)) throw new ErroDominio("Funcionário inválido.", 422);
    let abertas = await repo.abertas(funcionario);
    if (contrato !== undefined) abertas = abertas.filter((e) => e.contrato === contrato);
    return enviarIcs(resposta, montarICS(abertas, agora(), contrato ? `Prazos ${contrato}` : "Prazos dos contratos"), "prazos.ics");
  });
  app.get("/funcionario/calendario.ics", async (req, resposta) => {
    const q = await exigir(req, "funcionario");
    const f = await cadastro.funcionarioPorEmail(q.email.toLowerCase());
    if (!f || !f.ativo || f.perfilId !== q.id) throw new ErroDominio("Sessão inválida ou expirada.", 401);
    return enviarIcs(resposta, montarICS(await repo.abertas(f.id), agora(), "Meus prazos"), "meus-prazos.ics");
  });

  // Melhoria 6: aviso do sino para contrato perto do fim da vigência (só ADM).
  app.get("/adm/avisos-vigencia", async (req) => {
    await exigir(req, "adm");
    return calcularAvisosVigencia(await repo.vigencias(), agora());
  });

  // Sino e faixa: corte de 3 dias. "Hoje" do funcionário: `?atrasadas=todas`, sem corte (D-139).
  app.get<{ Querystring: { atrasadas?: string } }>("/funcionario/avisos", async (req) => {
    const q = await exigir(req, "funcionario");
    const f = await cadastro.funcionarioPorEmail(q.email.toLowerCase());
    if (!f || !f.ativo || f.perfilId !== q.id) throw new ErroDominio("Sessão inválida ou expirada.", 401);
    return calcularAvisos(await repo.abertas(f.id), agora(), req.query.atrasadas === "todas").map(({ ultimaCobranca: _u, cobrar: _c, ...a }) => a);
  });
}
