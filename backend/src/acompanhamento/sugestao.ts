// Acompanhamento montado a partir dos dados já lidos do contrato, sem chamar IA. O fluxo mensal (modelo de exemplo) é opcional, na tela.
import { diaDeNegocio } from "../data-negocio.js";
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

/** "dd/mm/aaaa" ou "aaaa-mm-dd" de uma data que existe; o resto é null. */
function dataDe(v: string): string | null {
  const t = v.trim().replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1");
  return /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t)) && iso(Date.parse(t)) === t ? t : null;
}

/** Sugestão (para conferir): entrega do Módulo 6 + 30 meses; sem Módulo 6, o período "de X a Y" escrito na cláusula de vigência. */
export function sugerirFimDaVigencia(dados: DadosContrato): string | null {
  const data = dataDe(dados.cronograma.find((e) => e.n === 6)?.data ?? "");
  if (!data) {
    for (const c of dados.clausulas) {
      const m = /vig(?:ora|[êe]ncia)[^.]*?\d{2}\/\d{2}\/\d{4}\s+(?:a|até)\s+(\d{2}\/\d{2}\/\d{4})/i.exec(c.itens.join(" "));
      const fim = m && dataDe(m[1]!);
      if (fim) return fim;
    }
    return null;
  }
  const d = new Date(data);
  const alvo = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 30, 1);
  const ultimoDia = new Date(Date.UTC(new Date(alvo).getUTCFullYear(), new Date(alvo).getUTCMonth() + 1, 0)).getUTCDate();
  return iso(alvo + (Math.min(d.getUTCDate(), ultimoDia) - 1) * DIA);
}

/** Monta o acompanhamento só com o que foi lido do contrato: nada de datas, parcelas ou fluxo mensal inventados. */
export function montarDosDados(dados: DadosContrato, hojeMs: number, fimVigencia: string | null): { modulos: ModuloNovo[]; faltou: string[] } {
  const faltou: string[] = [];
  const modulos: ModuloNovo[] = [];
  const entrega = (nome: string, prazo: string, abrangencia: string, validacao: string): EtapaNova => {
    const criterio = [abrangencia, validacao && `Validação: ${validacao}`].filter(Boolean).join(" · ");
    return { nome, tipo: "interna", prazo, ...(criterio ? { criterio } : {}) };
  };
  const numeros = [...new Set([...dados.modulos.map((m) => m.n), ...dados.cronograma.map((e) => e.n)])].sort((x, y) => x - y);
  for (const n of numeros) {
    const m = dados.modulos.find((x) => x.n === n);
    const c = dados.cronograma.find((x) => x.n === n);
    const nome = m?.frente || c?.entrega || `Módulo ${n}`;
    const prazo = dataDe(c?.data ?? "");
    if (!prazo) { faltou.push(`Data de entrega: ${nome}`); continue; }
    modulos.push({ numero: modulos.length + 1, nome, descricao: m?.abrangencia ?? "", etapas: [entrega(c?.entrega || nome, prazo, m?.abrangencia ?? "", c?.validacao ?? "")] });
  }
  const pagamentos: EtapaNova[] = [];
  for (const p of dados.pagamentos) {
    const texto = `${p.descricao} ${p.data}`;
    const dia = /mens/i.test(texto) ? Number(/\bdia\s+(\d{1,2})\b/i.exec(texto)?.[1] ?? 0) : 0;
    const data = dataDe(p.data);
    if (data) pagamentos.push({ nome: p.descricao, tipo: "externa", prazo: data });
    else if (dia >= 1 && dia <= 28 && fimVigencia && iso(proximoDiaDoMes(Date.parse(diaDeNegocio(hojeMs)), dia)) <= fimVigencia) pagamentos.push({ nome: p.descricao, tipo: "externa", prazo: iso(proximoDiaDoMes(Date.parse(diaDeNegocio(hojeMs)), dia)), recorrencia: "mensal", ate: fimVigencia });
    else faltou.push(dia ? `Mensalidade no dia ${dia}: informe o fim da vigência` : `Vencimento: ${p.descricao}`);
  }
  if (dados.pagamentos.length === 0) faltou.push("Parcelas ou mensalidade: o contrato lido não traz");
  if (pagamentos.length) modulos.push({ numero: modulos.length + 1, nome: "Pagamentos", descricao: "Vencimentos lidos do contrato.", etapas: pagamentos });
  // Sem nada com data, o quadro ainda precisa existir para as etapas serem criadas à mão.
  if (modulos.length === 0) modulos.push({ numero: 1, nome: "Etapas do contrato", descricao: "", etapas: [] });
  return { modulos, faltou };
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
