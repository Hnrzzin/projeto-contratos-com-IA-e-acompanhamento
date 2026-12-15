// Dados fictícios do protótipo (D-30, D-47). Nada aqui é real e nada é persistido.

export type StatusContrato = "andamento" | "finalizado" | "arquivado";

export type Contrato = {
  codigo: string;
  titulo: string;
  empresa: string;
  responsavel: string;
  status: StatusContrato;
  atualizacao: string;
  criacao?: string;
  finalizacao?: string;
};

export const CONTRATOS: Contrato[] = [
  { codigo: "CTR-001", titulo: "Contrato de prestação de serviços", empresa: "Empresa Exemplo Ltda.", responsavel: "Funcionário Exemplo", status: "andamento", atualizacao: "18/06/2026" },
  { codigo: "CTR-002", titulo: "Contrato de fornecimento", empresa: "Horizonte Operações Ltda.", responsavel: "Ana Ribeiro", status: "finalizado", atualizacao: "16/06/2026", criacao: "10/06/2026", finalizacao: "16/06/2026" },
  { codigo: "CTR-003", titulo: "Acordo de confidencialidade", empresa: "Vértice Soluções S.A.", responsavel: "Rafael Lima", status: "arquivado", atualizacao: "03/06/2026" },
];

export const EMPRESAS = [
  { nome: "Empresa Exemplo Ltda.", cnpj: "00.000.000/0001-00", cadastro: "EMP-001" },
  { nome: "Horizonte Operações Ltda.", cnpj: "00.000.000/0002-00", cadastro: "EMP-002" },
  { nome: "Vértice Soluções S.A.", cnpj: "00.000.000/0003-00", cadastro: "EMP-003" },
];

export const FUNCIONARIOS = [
  { nome: "Funcionário Exemplo", vinculo: "Responsável pelo CTR-001", setor: "Operações", cargo: "Analista de contratos", cadastro: "FUN-001" },
  { nome: "Ana Ribeiro", vinculo: "Responsável pelo CTR-002", setor: "Suprimentos", cargo: "Coordenadora de compras", cadastro: "FUN-002" },
  { nome: "Rafael Lima", vinculo: "Responsável pelo CTR-003", setor: "Jurídico", cargo: "Analista jurídico", cadastro: "FUN-003" },
];

export const DOCUMENTOS = [
  { nome: "Contrato social", codigo: "DOC-001", empresa: "Empresa Exemplo Ltda.", tipo: "Ato constitutivo", inclusao: "02/06/2026", versao: "v2" },
  { nome: "Comprovante de inscrição", codigo: "DOC-002", empresa: "Horizonte Operações Ltda.", tipo: "Cadastro fiscal", inclusao: "10/06/2026", versao: "v1" },
  { nome: "Estatuto social", codigo: "DOC-003", empresa: "Vértice Soluções S.A.", tipo: "Ato constitutivo", inclusao: "03/06/2026", versao: "v1" },
];

export const ASSINATURAS = [
  { titulo: "Contrato de fornecimento", codigo: "CTR-002", empresa: "Horizonte Operações Ltda.", signatarios: "0 de 2", situacao: "envio" as const, proxima: "Enviar aos signatários" },
  { titulo: "Contrato de manutenção", codigo: "CTR-004", empresa: "Vértice Soluções S.A.", signatarios: "2 de 2", situacao: "assinado" as const, proxima: "Abrir carteira" },
];

export const CARTEIRA = [
  { titulo: "Contrato de manutenção", codigo: "CTR-004", responsavel: "Rafael Lima", situacao: "Vigente", vigencia: "30/06/2027", marco: "1ª revisão trimestral", marcoDetalhe: "30/09/2026 · Revisão de escopo" },
];

export const CONVERSA = [
  { autor: "Funcionário Exemplo", hora: "09:41", lado: "usuario" as const, texto: "Preciso de um contrato de prestação de serviços para a Empresa Exemplo Ltda. Use o escopo em anexo como referência.", anexo: { arquivo: "escopo-servicos.pdf", tamanho: "240 KB" } },
  { autor: "Funcionário Exemplo", hora: "09:45", lado: "usuario" as const, texto: "A vigência é de 12 meses e o valor é de R$ 8.500,00 por mês." },
  { autor: "Assistente Novale", hora: "09:46", lado: "assistente" as const, texto: "Preparei a minuta inicial. Revise as cláusulas no painel ao lado; as mudanças serão registradas no histórico." },
];

export const CLAUSULAS = [
  { numero: "01", titulo: "Objeto do contrato", texto: "Prestação de serviços de suporte técnico conforme o escopo acordado entre as partes." },
  { numero: "02", titulo: "Prazo de vigência", texto: "O contrato terá vigência de 12 meses, contados a partir da assinatura pelas partes." },
  { numero: "03", titulo: "Remuneração e pagamento", texto: "A contratante pagará R$ 8.500,00 por mês pela prestação dos serviços." },
];
