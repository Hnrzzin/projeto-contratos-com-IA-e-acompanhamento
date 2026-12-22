import type { BancoContratos } from "./banco.js";
import { arquivarRegra, registrarAssinaturasRegra, reescreverRascunhoRegra, alterarClausulaRegra, aprovarClausulaRegra, rejeitarClausulaRegra, avancarEtapaRegra, avancarSituacaoRegra } from "./regras.js";
import { ErroDominio, type Clausula, type Contrato, type Mensagem } from "./tipos.js";

// Banco simulado: só memória (lista). Nada vai para arquivo; ao reiniciar, volta ao estado inicial.

const CL = (n: string, titulo: string, texto: string, ok = false): Clausula => ({ numero: n, titulo, texto, estado: ok ? "Aprovada" : "Pendente" });

/** Dados fictícios iniciais; também usados para popular o SQLite quando vazio. */
export function dadosIniciais(): Contrato[] {
  const clausulas = (aprov: number): Clausula[] => [
    CL("01", "Objeto do contrato", "Prestação de serviços de suporte técnico conforme o escopo acordado entre as partes.", aprov >= 1),
    CL("02", "Prazo de vigência", "O contrato terá vigência de 12 meses, contados a partir da assinatura pelas partes.", aprov >= 2),
    CL("03", "Remuneração e pagamento", "A contratante pagará R$ 8.500,00 por mês pela prestação dos serviços.", aprov >= 3),
  ];
  return [
    {
      codigo: "CTR-001",
      titulo: "Contrato de prestação de serviços",
      empresa: "Empresa Exemplo Ltda.",
      responsavel: "Funcionário Exemplo",
      etapa: "revisao",
      elaboracao: "Em revisão",
      criadoEm: "18/06/2026",
      atualizadoEm: "18/06/2026",
      clausulas: clausulas(1),
      mensagens: [
        { papel: "usuario", autor: "Funcionário Exemplo", hora: "09:41", texto: "Preciso de um contrato de prestação de serviços para a Empresa Exemplo Ltda. Use o escopo em anexo como referência.", anexo: { arquivo: "escopo-servicos.pdf", tamanho: "240 KB" } },
        { papel: "usuario", autor: "Funcionário Exemplo", hora: "09:45", texto: "A vigência é de 12 meses e o valor é de R$ 8.500,00 por mês." },
        { papel: "assistente", autor: "Assistente Novale", hora: "09:46", texto: "Preparei a minuta inicial. Revise as cláusulas no painel ao lado; as mudanças serão registradas no histórico." },
      ],
    },
    {
      codigo: "CTR-002",
      titulo: "Contrato de fornecimento",
      empresa: "Horizonte Operações Ltda.",
      responsavel: "Ana Ribeiro",
      etapa: "formalizacao",
      elaboracao: "Aprovada internamente",
      assinatura: "Aguardando envio",
      criadoEm: "10/06/2026",
      atualizadoEm: "16/06/2026",
      clausulas: clausulas(3),
      mensagens: [],
    },
    {
      codigo: "CTR-003",
      titulo: "Acordo de confidencialidade",
      empresa: "Vértice Soluções S.A.",
      responsavel: "Rafael Lima",
      etapa: "contexto",
      elaboracao: "Arquivada",
      criadoEm: "01/06/2026",
      atualizadoEm: "03/06/2026",
      clausulas: [],
      mensagens: [],
    },
    {
      codigo: "CTR-004",
      titulo: "Contrato de manutenção",
      empresa: "Vértice Soluções S.A.",
      responsavel: "Rafael Lima",
      etapa: "gestao",
      elaboracao: "Aprovada internamente",
      assinatura: "Assinada",
      vigencia: "Vigente internamente",
      operacao: "Pendente",
      vigenciaAte: "30/06/2027",
      proximoMarco: { titulo: "1ª revisão trimestral", detalhe: "30/09/2026 · Revisão de escopo" },
      criadoEm: "01/06/2026",
      atualizadoEm: "20/06/2026",
      clausulas: clausulas(3),
      mensagens: [],
    },
  ];
}

export function hoje(): string {
  return new Date().toLocaleDateString("pt-BR");
}

export function criarBancoSimulado(): BancoContratos {
  let contratos: Contrato[] = dadosIniciais();
  let proximo = contratos.length + 1;

  const obter = (codigo: string): Contrato => {
    const c = contratos.find((x) => x.codigo === codigo);
    if (!c) throw new ErroDominio("Contrato não encontrado.", 404);
    return c;
  };
  const copia = <T,>(v: T): T => structuredClone(v);

  const eventos: { codigo: string; quando: string; autor: string; acao: string; detalhe?: string }[] = [];
  const anexos: { codigo: string; arquivo: string; texto: string }[] = [];

  return {
    async registrarEvento(codigo, autor, acao, detalhe) {
      obter(codigo);
      eventos.push({ codigo, quando: new Date().toISOString(), autor, acao, ...(detalhe !== undefined ? { detalhe } : {}) });
    },
    async listarEventos(codigo) {
      return eventos.filter((e) => e.codigo === codigo).map(({ codigo: _c, ...e }) => e);
    },
    async criarContrato(dados) {
      const codigo = `CTR-${String(proximo++).padStart(3, "0")}`;
      const c: Contrato = { ...copia(dados), codigo, criadoEm: hoje(), atualizadoEm: hoje() };
      contratos.push(c);
      return copia(c);
    },
    async listarContratos() {
      return copia(contratos.filter((c) => !c.importacaoPendente));
    },
    async buscarImportacao(chave) {
      const c = contratos.findLast((x) => x.importacaoChave === chave && x.elaboracao !== "Arquivada");
      return c ? copia(c) : undefined;
    },
    async encerrarImportacao(codigo, resultado) {
      const c = obter(codigo);
      if (resultado === "concluida") delete c.importacaoPendente;
      else delete c.importacaoChave;
    },
    async buscarContrato(codigo) {
      const c = contratos.find((x) => x.codigo === codigo);
      return c ? copia(c) : undefined;
    },
    async adicionarMensagens(codigo, mensagens: Mensagem[]) {
      const c = obter(codigo);
      c.mensagens.push(...copia(mensagens));
      c.atualizadoEm = hoje();
      return copia(c);
    },
    async guardarAnexo(codigo, arquivo, texto) {
      const i = anexos.findIndex((a) => a.codigo === codigo && a.arquivo === arquivo);
      if (i < 0) anexos.push({ codigo, arquivo, texto });
      else anexos[i]!.texto = texto;
    },
    lerAnexos: async (codigo) => anexos.filter((a) => a.codigo === codigo).map(({ arquivo, texto }) => ({ arquivo, texto })),
    async avancarEtapa(codigo) {
      const c = obter(codigo);
      avancarEtapaRegra(c);
      c.atualizadoEm = hoje();
      return copia(c);
    },
    async avancarSituacao(codigo) {
      const c = obter(codigo);
      avancarSituacaoRegra(c);
      c.atualizadoEm = hoje();
      return copia(c);
    },
    async aprovarClausula(codigo, numero) {
      const c = obter(codigo);
      aprovarClausulaRegra(c, numero);
      c.atualizadoEm = hoje();
      return copia(c);
    },
    async rejeitarClausula(codigo, numero, motivo) {
      const c = obter(codigo);
      rejeitarClausulaRegra(c, numero, motivo);
      c.atualizadoEm = hoje();
      return copia(c);
    },
    async arquivar(codigo) {
      const c = obter(codigo);
      arquivarRegra(c);
      c.atualizadoEm = hoje();
      return copia(c);
    },
    async registrarFimDaVigencia(codigo, data) {
      const c = obter(codigo);
      c.vigenciaAte = data;
      c.atualizadoEm = hoje();
      return copia(c);
    },
    async registrarAssinaturas(codigo) {
      const c = obter(codigo);
      registrarAssinaturasRegra(c);
      c.atualizadoEm = hoje();
      return copia(c);
    },
    async reescreverRascunho(codigo, numero, texto) {
      const c = obter(codigo);
      reescreverRascunhoRegra(c, numero, texto);
      c.atualizadoEm = hoje();
      return copia(c);
    },
    async alterarClausula(codigo, numero, texto) {
      const c = obter(codigo);
      alterarClausulaRegra(c, numero, texto);
      c.atualizadoEm = hoje();
      return copia(c);
    },
  };
}
