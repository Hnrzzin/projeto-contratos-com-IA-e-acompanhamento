// IA SIMULADA do acompanhamento: a partir dos dados do contrato sugere módulos, etapas, tipo (interna/externa) e repetição.
// Sem modelo e sem rede. Reproduz o fluxo mensal real descrito pelo usuário (relatório dia 3, aprovação e nota dia 8, pagamento dia 15).
// A IA real troca só esta função (D-30).
import type { DadosContrato } from "../pdf/modelo-contrato.js";
import type { EtapaNova, ModuloNovo } from "./tipos-acomp.js";

const DIA = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Próxima data com este dia do mês (a partir de `desde`, inclusive), limitada ao dia 28 para valer em todo mês. */
function proximoDiaDoMes(desde: number, dia: number): number {
  const d = new Date(desde);
  let ano = d.getUTCFullYear();
  let mes = d.getUTCMonth();
  let alvo = Date.UTC(ano, mes, Math.min(dia, 28));
  if (alvo < Date.parse(iso(desde))) {
    mes += 1;
    alvo = Date.UTC(ano + (mes > 11 ? 1 : 0), mes % 12, Math.min(dia, 28));
  }
  return alvo;
}

export function sugerirAcompanhamento(dados: DadosContrato, hojeMs: number, mesesDeRotina = 6): ModuloNovo[] {
  const hoje = Date.parse(iso(hojeMs));
  const modulos: ModuloNovo[] = dados.modulos.map((m, i) => {
    const entrega = iso(hoje + (i + 1) * 14 * DIA);
    const etapas: EtapaNova[] = [
      { nome: `Desenvolver ${m.frente}`, tipo: "interna", prazo: entrega, criterio: m.abrangencia },
      { nome: `Validação de ${m.frente} pela contratante`, tipo: "externa", prazo: iso(Date.parse(entrega) + 5 * DIA), criterio: "Aceite da contratante no prazo de validação." },
    ];
    return { numero: m.n, nome: m.frente, descricao: m.abrangencia, etapas };
  });
  const rotina = (dia: number, nome: string, tipo: EtapaNova["tipo"]): EtapaNova => {
    const primeiro = proximoDiaDoMes(hoje, dia);
    const f = new Date(primeiro);
    const ate = Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + mesesDeRotina - 1, Math.min(dia, 28));
    return { nome, tipo, prazo: iso(primeiro), recorrencia: "mensal", ate: iso(ate) };
  };
  modulos.push({
    numero: modulos.length + 1,
    nome: "Rotina mensal",
    descricao: "Fluxo mensal de faturamento e pagamento.",
    etapas: [
      rotina(3, "Disponibilizar relatório de usuários", "interna"),
      rotina(8, "Análise e aprovação do relatório pela contratante", "externa"),
      rotina(8, "Emitir e enviar a nota fiscal (mín. 7 dias antes do pagamento)", "interna"),
      rotina(15, "Pagamento pela contratante", "externa"),
    ],
  });
  return modulos;
}

/** Expande uma etapa recorrente em todos os prazos (mensal: mesmo dia; semanal: a cada 7 dias). Máximo 60 repetições. */
export function prazosDaEtapa(e: EtapaNova): string[] {
  if (!e.recorrencia || e.recorrencia === "nenhuma") return [e.prazo];
  const fim = Date.parse(e.ate ?? e.prazo);
  const saida: string[] = [];
  let p = Date.parse(e.prazo);
  const dia = new Date(p).getUTCDate();
  while (p <= fim && saida.length < 60) {
    saida.push(iso(p));
    if (e.recorrencia === "semanal") p += 7 * DIA;
    else {
      const d = new Date(p);
      p = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, dia);
    }
  }
  return saida;
}
