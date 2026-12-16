// Dados fictícios das telas por perfil (T-030, D-75). Nada aqui é real e nada é persistido.
// A T-031 troca estes dados pelas chamadas ao backend.

/** Data de referência fixa do protótipo, para a prioridade ser reproduzível. */
export const HOJE = new Date(2026, 11, 16);

export type Prioridade = "Alta" | "Média" | "Baixa";

/** Prioridade derivada só do prazo, sem preenchimento manual (D-75). Limites em validação. */
export function prioridadeDoPrazo(prazo: Date, hoje: Date = HOJE): Prioridade {
  const dias = Math.round((prazo.getTime() - hoje.getTime()) / 86_400_000);
  if (dias <= 2) return "Alta";
  if (dias <= 7) return "Média";
  return "Baixa";
}

export const formatarData = (d: Date) => d.toLocaleDateString("pt-BR");

export type EtapaFuncionario = {
  id: string;
  contrato: string; // CTR-NNN
  modulo: string;
  etapa: string;
  criterio?: string;
  prazo: Date;
  concluida: boolean;
};

// Só etapas atribuídas ao funcionário logado. Sem valores e sem etapas de colegas (D-58/D-65/D-67).
export const MINHAS_ETAPAS: EtapaFuncionario[] = [
  { id: "e1", contrato: "CTR-004", modulo: "Módulo 2 · Manutenção preventiva", etapa: "Relatório mensal ao cliente", criterio: "Relatório enviado até o 5º dia útil.", prazo: new Date(2026, 11, 17), concluida: false },
  { id: "e2", contrato: "CTR-004", modulo: "Módulo 2 · Manutenção preventiva", etapa: "Visita preventiva", criterio: "Checklist da visita preenchido.", prazo: new Date(2026, 11, 22), concluida: false },
  { id: "e3", contrato: "DEM-010", modulo: "Módulo 3 · Treinamento e entrada em operação", etapa: "Virada para produção", criterio: "Sistema em produção sem pendências críticas.", prazo: new Date(2027, 0, 5), concluida: false },
  { id: "e4", contrato: "DEM-010", modulo: "Módulo 2 · Configuração do sistema", etapa: "Carregar dados iniciais", prazo: new Date(2026, 10, 28), concluida: true },
];

export type LinhaAcompanhamento = {
  id: string;
  contrato: string;
  modulo: string;
  etapa: string;
  funcionario: string;
  prazo: Date;
  concluida: boolean;
};

export const ACOMPANHAMENTO: LinhaAcompanhamento[] = [
  { id: "a1", contrato: "CTR-004", modulo: "Módulo 2", etapa: "Relatório mensal ao cliente", funcionario: "Funcionário Exemplo", prazo: new Date(2026, 11, 17), concluida: false },
  { id: "a2", contrato: "CTR-004", modulo: "Módulo 2", etapa: "Visita preventiva", funcionario: "Funcionário Exemplo", prazo: new Date(2026, 11, 22), concluida: false },
  { id: "a3", contrato: "DEM-010", modulo: "Módulo 3", etapa: "Plano de contingência", funcionario: "Rafael Lima", prazo: new Date(2026, 11, 14), concluida: false },
  { id: "a4", contrato: "DEM-010", modulo: "Módulo 3", etapa: "Virada para produção", funcionario: "Funcionário Exemplo", prazo: new Date(2027, 0, 5), concluida: false },
  { id: "a5", contrato: "DEM-010", modulo: "Módulo 2", etapa: "Carregar dados iniciais", funcionario: "Funcionário Exemplo", prazo: new Date(2026, 10, 28), concluida: true },
];

export type ModuloAceite = { id: string; contrato: string; modulo: string; aceito: boolean };

// Aceite do módulo registrado manualmente pelo ADM quando a empresa responde por fora do sistema (D-72).
export const MODULOS_ACEITE: ModuloAceite[] = [
  { id: "m1", contrato: "DEM-010", modulo: "Módulo 1 · Diagnóstico e planejamento", aceito: false },
  { id: "m2", contrato: "CTR-004", modulo: "Módulo 1 · Levantamento do parque", aceito: true },
];

/** Documento exibido na tela da empresa (única tela do perfil, D-68). */
export const DOCUMENTO_EMPRESA = { nome: "Contrato de prestação de serviços.pdf", versao: 2 };
