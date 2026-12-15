import {
  Building2,
  Check,
  Clock,
  FileText,
  Folder,
  Library,
  PenLine,
  Plus,
  SlidersHorizontal,
  Users,
  BarChart3,
  type LucideIcon,
} from "lucide-react";

export type Dominio = "elaboracao" | "formalizacao" | "operacao";

export type ItemMenu = { rotulo: string; para: string; icone: LucideIcon };

export const DOMINIOS: { id: Dominio; rotulo: string; para: string; icone: LucideIcon }[] = [
  { id: "elaboracao", rotulo: "Elaboração contratual", para: "/elaboracao/nova", icone: FileText },
  { id: "formalizacao", rotulo: "Formalização e assinaturas", para: "/formalizacao", icone: PenLine },
  { id: "operacao", rotulo: "Gestão operacional", para: "/operacao", icone: BarChart3 },
];

export const MENU_ELABORACAO: ItemMenu[] = [
  { rotulo: "Nova elaboração", para: "/elaboracao/nova", icone: Plus },
  { rotulo: "Em andamento", para: "/elaboracao/em-andamento", icone: Folder },
  { rotulo: "Histórico", para: "/elaboracao/historico", icone: Clock },
  { rotulo: "Contratos finalizados", para: "/elaboracao/finalizados", icone: Check },
];

export const MENU_BASE: ItemMenu[] = [
  { rotulo: "Empresas", para: "/elaboracao/empresas", icone: Building2 },
  { rotulo: "Funcionários", para: "/elaboracao/funcionarios", icone: Users },
  { rotulo: "Biblioteca de documentos", para: "/elaboracao/biblioteca", icone: Library },
  { rotulo: "Configurações", para: "/elaboracao/configuracoes", icone: SlidersHorizontal },
];

export function dominioDaRota(caminho: string): Dominio {
  if (caminho.startsWith("/formalizacao")) return "formalizacao";
  if (caminho.startsWith("/operacao")) return "operacao";
  return "elaboracao";
}
