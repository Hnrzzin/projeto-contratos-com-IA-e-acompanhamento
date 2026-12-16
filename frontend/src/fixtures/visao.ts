// Dados fictícios das áreas de visão do produto (Formalização e Gestão operacional).
// Nada aqui é real e nada é persistido. Vocabulário de estados segue a C-01.

export type EstadoAssinatura = "Aguardando envio" | "Enviada" | "Parcialmente assinada" | "Assinada";

export type DocumentoGerado = {
  codigo: string;
  titulo: string;
  empresa: string;
  paginas: number;
  geradoEm: string;
};

export type Signatario = { nome: string; papel: string; assinouEm?: string };

export type EmAssinatura = {
  codigo: string;
  titulo: string;
  empresa: string;
  enviadoEm: string;
  situacao: Extract<EstadoAssinatura, "Enviada" | "Parcialmente assinada">;
  signatarios: Signatario[];
};

export type DocumentoAssinado = {
  codigo: string;
  titulo: string;
  empresa: string;
  assinaturas: number;
  concluidoEm: string;
  /** Código do contrato correspondente na Gestão operacional, quando houver. */
  gestao?: string;
};

export const GERADOS: DocumentoGerado[] = [
  { codigo: "CTR-005", titulo: "Licenciamento de software", empresa: "Orbe Sistemas", paginas: 6, geradoEm: "12/12/2026" },
  { codigo: "CTR-006", titulo: "Acordo de confidencialidade", empresa: "Vértice Soluções S.A.", paginas: 4, geradoEm: "03/12/2026" },
  { codigo: "CTR-002", titulo: "Contrato de fornecimento", empresa: "Horizonte Operações Ltda.", paginas: 7, geradoEm: "28/11/2026" },
];

export const EM_ASSINATURA: EmAssinatura[] = [
  {
    codigo: "CTR-007",
    titulo: "Contrato de prestação de serviços",
    empresa: "Atlas Logística",
    enviadoEm: "09/12/2026",
    situacao: "Parcialmente assinada",
    signatarios: [
      { nome: "Marina Costa", papel: "Empresa Exemplo Ltda.", assinouEm: "09/12/2026" },
      { nome: "Paulo Henriques", papel: "Atlas Logística" },
      { nome: "Renata Lima", papel: "Testemunha" },
    ],
  },
  {
    codigo: "CTR-008",
    titulo: "Contrato de locação",
    empresa: "Edifício Central",
    enviadoEm: "01/12/2026",
    situacao: "Parcialmente assinada",
    signatarios: [
      { nome: "Marina Costa", papel: "Empresa Exemplo Ltda.", assinouEm: "01/12/2026" },
      { nome: "Sérgio Tavares", papel: "Central Imóveis", assinouEm: "04/12/2026" },
      { nome: "Luís Prado", papel: "Testemunha" },
    ],
  },
  {
    codigo: "CTR-009",
    titulo: "Contrato de transporte",
    empresa: "Rota Norte Ltda.",
    enviadoEm: "14/12/2026",
    situacao: "Enviada",
    signatarios: [
      { nome: "Marina Costa", papel: "Empresa Exemplo Ltda." },
      { nome: "Helena Duarte", papel: "Rota Norte Ltda." },
    ],
  },
];

export const ASSINADOS: DocumentoAssinado[] = [
  { codigo: "CTR-004", titulo: "Contrato de manutenção", empresa: "Vértice Soluções S.A.", assinaturas: 2, concluidoEm: "14/11/2026", gestao: "CTR-004" },
  { codigo: "CTR-010", titulo: "Implantação de sistema", empresa: "Orbe Sistemas", assinaturas: 3, concluidoEm: "22/10/2026", gestao: "CTR-010" },
  { codigo: "CTR-012", titulo: "Acordo de confidencialidade", empresa: "Banco Norte S.A.", assinaturas: 2, concluidoEm: "30/09/2026" },
];

// ---------- Gestão operacional ----------

export type Categoria = "Geral" | "Interna" | "Externa" | "Recorrente";
export type Origem = "Contratual" | "Operacional" | "Recorrente";
export type SituacaoAtividade = "Pendente" | "Em andamento" | "Concluída" | "Atrasada" | "Reaberta";

export type Atividade = {
  id: string;
  titulo: string;
  prazo: string;
  responsavel: string;
  categoria: Categoria;
  origem: Origem;
  situacao: SituacaoAtividade;
};

export type Etapa = { nome: string; atividades: Atividade[] };

export type Modulo = {
  id: string;
  numero: number;
  nome: string;
  descricao: string;
  etapas: Etapa[];
  criterios: string[];
  /** Entrega do módulo e aceite formal são marcos próprios, separados da conclusão das atividades. */
  entregue: boolean;
  aceito: boolean;
};

export type ContratoGestao = {
  codigo: string;
  titulo: string;
  empresa: string;
  vigenciaAte: string;
  modulos: Modulo[];
};

const RESP = { ana: "Ana Ribeiro", rafael: "Rafael Lima", marina: "Marina Costa", funcionario: "Funcionário Exemplo" };

export const GESTAO: ContratoGestao[] = [
  {
    codigo: "CTR-010",
    titulo: "Implantação de sistema",
    empresa: "Orbe Sistemas",
    vigenciaAte: "30/10/2027",
    modulos: [
      {
        id: "m1",
        numero: 1,
        nome: "Diagnóstico e planejamento",
        descricao: "Levantamento do cenário atual e plano de implantação.",
        entregue: true,
        aceito: false,
        criterios: ["Relatório de diagnóstico entregue em PDF.", "Cronograma validado pelas duas partes."],
        etapas: [
          {
            nome: "Levantamento",
            atividades: [
              { id: "a1", titulo: "Reunião de abertura", prazo: "02/11/2026", responsavel: RESP.marina, categoria: "Geral", origem: "Contratual", situacao: "Concluída" },
              { id: "a2", titulo: "Mapear processos atuais", prazo: "06/11/2026", responsavel: RESP.funcionario, categoria: "Interna", origem: "Operacional", situacao: "Concluída" },
              { id: "a3", titulo: "Receber inventário de sistemas do fornecedor", prazo: "08/11/2026", responsavel: RESP.ana, categoria: "Externa", origem: "Contratual", situacao: "Concluída" },
            ],
          },
          {
            nome: "Plano de implantação",
            atividades: [
              { id: "a4", titulo: "Elaborar cronograma", prazo: "12/11/2026", responsavel: RESP.rafael, categoria: "Interna", origem: "Contratual", situacao: "Concluída" },
              { id: "a5", titulo: "Reunião de acompanhamento", prazo: "Mensal · 1º dia do mês", responsavel: RESP.marina, categoria: "Recorrente", origem: "Recorrente", situacao: "Concluída" },
            ],
          },
        ],
      },
      {
        id: "m2",
        numero: 2,
        nome: "Configuração do sistema",
        descricao: "Parametrização, carga inicial de dados e testes integrados.",
        entregue: false,
        aceito: false,
        criterios: ["Ambiente de homologação disponível.", "Carga inicial conferida por amostragem."],
        etapas: [
          {
            nome: "Parametrização",
            atividades: [
              { id: "b1", titulo: "Configurar perfis e acessos", prazo: "20/11/2026", responsavel: RESP.rafael, categoria: "Interna", origem: "Contratual", situacao: "Concluída" },
              { id: "b2", titulo: "Receber layout de integração", prazo: "22/11/2026", responsavel: RESP.ana, categoria: "Externa", origem: "Contratual", situacao: "Concluída" },
            ],
          },
          {
            nome: "Carga e testes",
            atividades: [
              { id: "b3", titulo: "Carregar dados iniciais", prazo: "28/11/2026", responsavel: RESP.funcionario, categoria: "Interna", origem: "Operacional", situacao: "Concluída" },
              { id: "b4", titulo: "Executar testes integrados", prazo: "05/12/2026", responsavel: RESP.rafael, categoria: "Geral", origem: "Contratual", situacao: "Concluída" },
            ],
          },
        ],
      },
      {
        id: "m3",
        numero: 3,
        nome: "Treinamento e entrada em operação",
        descricao: "Capacitação das equipes e virada para produção.",
        entregue: false,
        aceito: false,
        criterios: ["Equipes-chave treinadas.", "Sistema em produção sem pendências críticas."],
        etapas: [
          {
            nome: "Treinamento",
            atividades: [
              { id: "c1", titulo: "Treinar equipe de operações", prazo: "10/12/2026", responsavel: RESP.marina, categoria: "Geral", origem: "Contratual", situacao: "Concluída" },
              { id: "c2", titulo: "Treinar equipe do fornecedor", prazo: "12/12/2026", responsavel: RESP.ana, categoria: "Externa", origem: "Contratual", situacao: "Atrasada" },
            ],
          },
          {
            nome: "Entrada em operação",
            atividades: [
              { id: "c3", titulo: "Plano de contingência", prazo: "18/12/2026", responsavel: RESP.rafael, categoria: "Interna", origem: "Operacional", situacao: "Em andamento" },
              { id: "c4", titulo: "Virada para produção", prazo: "05/01/2027", responsavel: RESP.funcionario, categoria: "Geral", origem: "Contratual", situacao: "Pendente" },
              { id: "c5", titulo: "Reunião de acompanhamento", prazo: "Mensal · 1º dia do mês", responsavel: RESP.marina, categoria: "Recorrente", origem: "Recorrente", situacao: "Pendente" },
            ],
          },
        ],
      },
    ],
  },
  {
    codigo: "CTR-004",
    titulo: "Contrato de manutenção",
    empresa: "Vértice Soluções S.A.",
    vigenciaAte: "30/06/2027",
    modulos: [
      {
        id: "m1",
        numero: 1,
        nome: "Levantamento do parque",
        descricao: "Inventário dos equipamentos cobertos pelo contrato.",
        entregue: true,
        aceito: true,
        criterios: ["Inventário assinado pelas duas partes."],
        etapas: [
          {
            nome: "Inventário",
            atividades: [
              { id: "d1", titulo: "Vistoria dos equipamentos", prazo: "20/11/2026", responsavel: RESP.rafael, categoria: "Externa", origem: "Contratual", situacao: "Concluída" },
              { id: "d2", titulo: "Consolidar lista de ativos", prazo: "27/11/2026", responsavel: RESP.funcionario, categoria: "Interna", origem: "Operacional", situacao: "Concluída" },
            ],
          },
        ],
      },
      {
        id: "m2",
        numero: 2,
        nome: "Manutenção preventiva",
        descricao: "Rotina periódica de revisão e relatórios.",
        entregue: false,
        aceito: false,
        criterios: ["Relatório mensal enviado até o 5º dia útil.", "1ª revisão trimestral realizada."],
        etapas: [
          {
            nome: "Rotina mensal",
            atividades: [
              { id: "e1", titulo: "Visita preventiva", prazo: "Mensal · 1º dia do mês", responsavel: RESP.rafael, categoria: "Recorrente", origem: "Recorrente", situacao: "Em andamento" },
              { id: "e2", titulo: "Relatório mensal ao cliente", prazo: "Mensal · 1º dia do mês", responsavel: RESP.funcionario, categoria: "Recorrente", origem: "Recorrente", situacao: "Pendente" },
            ],
          },
          {
            nome: "Revisão trimestral",
            atividades: [
              { id: "e3", titulo: "1ª revisão de escopo", prazo: "30/09/2026", responsavel: RESP.marina, categoria: "Geral", origem: "Contratual", situacao: "Reaberta" },
            ],
          },
        ],
      },
    ],
  },
];
