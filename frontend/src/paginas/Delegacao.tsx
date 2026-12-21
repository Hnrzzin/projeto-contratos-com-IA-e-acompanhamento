import { CalendarClock, GripVertical, Megaphone, Plus, Repeat, SquarePen, Trash2, User } from "lucide-react";
import { useEffect, useState, type DragEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { chamar, ErroApi, useDados } from "../api/backend";
import { Etiqueta, BOTAO } from "../componentes/ui";
import { NovaEtapa } from "./EtapaPainel";
import { atrasada, dataCurta, diasDeAtraso } from "../util/prazos";

type Etapa = {
  id: string; moduloNumero: number; moduloNome: string; nome: string; tipo: "interna" | "externa"; recorrencia: "nenhuma" | "mensal" | "semanal";
  serieId: string | null; prazo: string | null; concluida: boolean; responsavel: { id: string; nome: string } | null; ultimaCobranca: string | null;
};
type Dados = { fimVigencia?: string | null; sugestaoFim?: string | null; importado?: boolean; assinadoRecebido: boolean; confirmadaEm: string | null; gerado: boolean; funcionarios: { id: string; nome: string }[]; etapas: Etapa[]; modulos: { id: string; numero: number; nome: string }[]; arquivadas: Etapa[] };
export type Cartao = { chave: string; etapa: Etapa; total: number; abertas: number; ids: string[] };

const dia = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "sem prazo");
const REC = { mensal: "mensal", semanal: "semanal", nenhuma: "" } as const;

const Botao2 = ({ onClick, desabilitado, children, primario }: { onClick: () => void; desabilitado?: boolean; children: ReactNode; primario?: boolean }) => (
  <button type="button" onClick={onClick} disabled={desabilitado}
    className={`inline-flex w-fit items-center gap-2 rounded-[7px] px-3 py-2 text-[12px] font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${primario ? "bg-nv-primary text-white hover:brightness-110" : "border border-nv-btn-line bg-white text-nv-btn-ink hover:bg-nv-step-off"}`}>
    {children}
  </button>
);

/** Recorrentes aparecem uma vez por série (a próxima etapa aberta); as demais, uma a uma. */
function cartoes(etapas: Etapa[]): Cartao[] {
  const saida: Cartao[] = [];
  const vistas = new Set<string>();
  for (const e of [...etapas].sort((a, b) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999"))) {
    if (e.serieId) {
      if (vistas.has(e.serieId)) continue;
      vistas.add(e.serieId);
      const serie = etapas.filter((x) => x.serieId === e.serieId);
      const abertas = serie.filter((x) => !x.concluida);
      saida.push({ chave: e.serieId, etapa: abertas[0] ?? e, total: serie.length, abertas: abertas.length, ids: serie.map((x) => x.id) });
    } else saida.push({ chave: e.id, etapa: e, total: 1, abertas: e.concluida ? 0 : 1, ids: [e.id] });
  }
  return saida;
}

const PREFIXO = "func:";
const base_nome = (n: string) => n.replace(/ — \d\d\/\d{4}$/, "");
const campoTxt = "rounded-[6px] border border-nv-btn-line bg-white px-2 py-1 text-[12px] text-nv-ink";

/** Nomes dos funcionários para arrastar até a etapa. */
function Funcionarios({ lista }: { lista: { id: string; nome: string }[] }) {
  return (
    <div className="flex flex-col gap-2 border-t border-nv-line px-[18px] py-[14px] first:border-t-0">
      <p className="text-[11px] font-bold tracking-[1.2px] text-nv-muted">{`FUNCIONÁRIOS · ${lista.length}`}</p>
      <p className="text-[12px] text-nv-muted">Arraste o nome de um funcionário até a etapa para delegar (ou arraste a etapa para a coluna da pessoa). Em etapa recorrente, vale para todas as repetições. Também dá para escolher no seletor de cada etapa.</p>
      {lista.length === 0 ? (
        <p className="text-[12px] text-nv-muted">Nenhum funcionário ativo cadastrado.</p>
      ) : (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {lista.map((f) => (
            <li key={f.id} draggable onDragStart={(e) => { e.dataTransfer.setData("text/plain", PREFIXO + f.id); e.dataTransfer.effectAllowed = "copy"; }}
              className="inline-flex cursor-grab items-center gap-2 rounded-full border border-nv-btn-line bg-white px-3 py-1 text-[12px] font-semibold text-nv-ink active:cursor-grabbing">
              <User size={13} aria-hidden="true" />
              {f.nome}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Responsável atual de uma etapa: usuário, só nome (sem usuário) ou ninguém. */
function Responsavel({ r }: { r: Etapa["responsavel"] }) {
  if (!r) return <span className="text-[11px] text-nv-muted">Sem responsável</span>;
  return <span className="text-[11px] font-semibold text-nv-ink">{r.id ? `Responsável: ${r.nome}` : `Responsável informado: ${r.nome} (sem usuário)`}</span>;
}

function useSoltar(aoSoltar: (funcionarioId: string) => void) {
  const [sobre, setSobre] = useState(false);
  return {
    sobre,
    props: {
      onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes("text/plain")) { e.preventDefault(); setSobre(true); } },
      onDragLeave: () => setSobre(false),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        setSobre(false);
        const t = e.dataTransfer.getData("text/plain");
        if (t.startsWith(PREFIXO)) aoSoltar(t.slice(PREFIXO.length));
      },
    },
  };
}

const iniciais = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

/** Prazo como selo: vermelho se atrasada, âmbar se vence em até 3 dias, neutro nos demais casos. */
function SeloPrazo({ e }: { e: Etapa }) {
  const atraso = diasDeAtraso(e.prazo, e.concluida);
  const faltam = e.prazo && !e.concluida ? Math.round((new Date(`${e.prazo}T00:00:00`).getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000) : null;
  const [classe, texto] = e.concluida ? ["bg-nv-ok-bg text-nv-ok-fg", "Concluída"]
    : atraso > 0 ? ["bg-nv-rej-bg text-nv-rej-fg", `${dia(e.prazo)} · ${atraso} ${atraso === 1 ? "dia" : "dias"} de atraso`]
    : faltam !== null && faltam <= 3 ? ["bg-nv-pend-bg text-nv-pend-fg", faltam === 0 ? "Vence hoje" : `${dia(e.prazo)} · em ${faltam} ${faltam === 1 ? "dia" : "dias"}`]
    : ["bg-nv-chip text-nv-muted", dia(e.prazo)];
  return (
    <span className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-[2px] text-[11px] font-semibold ${classe}`}>
      <CalendarClock size={12} aria-hidden="true" />
      {texto}
    </span>
  );
}

function CartaoEtapa({ c, funcionarios, mover, cobrar, abrir, destaque }: { abrir: (etapaId: string) => void; c: Cartao; funcionarios: { id: string; nome: string }[]; mover: (etapaId: string, funcionarioId: string | null) => void; cobrar: (etapaId: string) => void; destaque: string | null }) {
  const marcado = !!destaque && c.ids.includes(destaque);
  const e = c.etapa;
  // O cartão aceita o nome de um funcionário solto sobre ele e também pode ser arrastado de uma coluna para outra.
  const alvo = useSoltar((f) => mover(e.id, f));
  const faixa = e.concluida ? "border-l-nv-ok-fg" : diasDeAtraso(e.prazo, e.concluida) > 0 ? "border-l-nv-rej-fg" : "border-l-nv-line";
  return (
    <div id={`cartao-${e.id}`} data-destaque={marcado ? "sim" : undefined} {...alvo.props} draggable onDragStart={(ev) => ev.dataTransfer.setData("text/plain", e.id)}
      className={`group flex cursor-grab flex-col gap-2 rounded-[9px] border border-l-[4px] bg-white p-3 shadow-[0_1px_2px_rgba(20,26,59,0.06)] transition-shadow hover:shadow-[0_3px_10px_rgba(20,26,59,0.12)] active:cursor-grabbing ${faixa} ${marcado ? "border-nv-primary ring-2 ring-nv-primary" : alvo.sobre ? "border-nv-primary bg-nv-tint" : "border-nv-line"}`}>
      {marcado && <span className="w-fit rounded-full bg-nv-tint px-2 py-[2px] text-[11px] font-semibold text-nv-primary">Etapa do aviso</span>}
      <div className="flex items-start gap-1">
        <GripVertical size={14} aria-hidden="true" className="mt-[2px] shrink-0 text-nv-muted opacity-40 group-hover:opacity-100" />
        <p className="min-w-0 flex-1 text-[13px] leading-[18px] font-semibold text-nv-ink">{e.nome}</p>
        <button type="button" onClick={() => abrir(e.id)} aria-label={`Abrir etapa ${e.nome}`} title="Editar, observações e histórico" className="shrink-0 cursor-pointer rounded-md p-[5px] text-nv-muted hover:bg-nv-step-off hover:text-nv-primary">
          <SquarePen size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-[6px]">
        <SeloPrazo e={e} />
        {e.tipo === "externa" && <span className="rounded-full bg-nv-envio-bg px-2 py-[2px] text-[11px] font-semibold text-nv-envio-fg">Externa</span>}
        {c.total > 1 && <span className="inline-flex items-center gap-1 rounded-full bg-nv-chip px-2 py-[2px] text-[11px] font-semibold text-nv-muted"><Repeat size={11} aria-hidden="true" />{REC[e.recorrencia] || "recorrente"}</span>}
      </div>
      <p className="truncate text-[11px] text-nv-muted" title={e.moduloNome}>{e.moduloNome}</p>
      {e.responsavel && !e.responsavel.id && <p className="text-[11px] text-nv-pend-fg">{`Responsável informado: ${e.responsavel.nome} (sem usuário no sistema)`}</p>}
      <div className="flex items-center gap-2 border-t border-nv-line pt-2">
        <select aria-label={`Responsável por ${e.nome}`} value={idDe(e) ?? ""} onChange={(ev) => mover(e.id, ev.target.value || null)} className="min-w-0 flex-1 cursor-pointer rounded-[6px] border border-nv-btn-line bg-white px-2 py-[5px] text-[12px] text-nv-ink">
          <option value="">Sem responsável</option>
          {funcionarios.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </select>
        {e.tipo === "externa" && !e.concluida && (
          <button type="button" onClick={() => cobrar(e.id)} title={e.ultimaCobranca ? `Última cobrança em ${dataCurta(e.ultimaCobranca)}` : "Ainda não cobrada"} aria-label={`Registrar cobrança de ${e.nome}${e.ultimaCobranca ? ` (última ${dataCurta(e.ultimaCobranca)})` : ""}`}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-[6px] border border-nv-btn-line bg-white px-2 py-[5px] text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">
            <Megaphone size={13} aria-hidden="true" />
            Cobrar
          </button>
        )}
      </div>
    </div>
  );
}

const idDe = (e: Etapa) => e.responsavel?.id || null;

/** Uma coluna por pessoa: cabeçalho com iniciais, total e atrasadas; realça ao receber uma etapa arrastada. */
function Coluna({ col, cartoes: lista, rotulo, aoSoltar, children }: { col: { id: string | null; nome: string }; cartoes: Cartao[]; rotulo: string; aoSoltar: (e: DragEvent, id: string | null) => void; children: ReactNode }) {
  const [sobre, setSobre] = useState(false);
  const atrasadas = lista.filter((c) => atrasada(c.etapa.prazo, c.etapa.concluida)).length;
  const semDono = col.id === null;
  return (
    <div role="group" aria-label={rotulo} onDragOver={(e) => { e.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)} onDrop={(e) => { setSobre(false); aoSoltar(e, col.id); }}
      className={`flex min-h-[120px] w-[256px] shrink-0 flex-col gap-2 rounded-[12px] border p-2 transition-colors ${sobre ? "border-nv-primary bg-nv-tint" : semDono ? "border-dashed border-nv-pend-fg/40 bg-nv-pend-bg/30" : "border-nv-line bg-nv-panel"}`}>
      <div className="flex items-center gap-2 px-1 pt-1">
        <span aria-hidden="true" className={`flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${semDono ? "border border-dashed border-nv-pend-fg/60 text-nv-pend-fg" : "bg-nv-primary text-white"}`}>
          {semDono ? <User size={13} /> : iniciais(col.nome)}
        </span>
        <p className="min-w-0 flex-1 truncate text-[13px] font-semibold text-nv-ink">{col.nome}</p>
        {atrasadas > 0 && <span className="rounded-full bg-nv-rej-bg px-2 py-[1px] text-[11px] font-semibold text-nv-rej-fg">{`${atrasadas} ${atrasadas === 1 ? "atrasada" : "atrasadas"}`}</span>}
        <span className="rounded-full bg-white px-2 py-[1px] text-[11px] font-semibold text-nv-muted ring-1 ring-nv-line">{lista.length}</span>
      </div>
      {lista.length === 0 ? <p className="rounded-[8px] border border-dashed border-nv-line px-2 py-5 text-center text-[11px] text-nv-muted">Solte uma etapa aqui</p> : children}
    </div>
  );
}

export function Quadro({ titulo, dica, lista, funcionarios, mover, cobrar, abrir, destaque }: {
  abrir: (etapaId: string) => void; destaque: string | null; titulo: string; dica: string; lista: Cartao[]; funcionarios: { id: string; nome: string }[];
  mover: (etapaId: string, funcionarioId: string | null) => void; cobrar: (etapaId: string) => void;
}) {
  const colunas: { id: string | null; nome: string }[] = [{ id: null, nome: "Sem responsável" }, ...funcionarios];
  // Responsável só com nome (sem usuário) vem com id vazio: fica em "Sem responsável" e o nome aparece no cartão.
  const soltar = (e: DragEvent, id: string | null) => {
    e.preventDefault();
    const t = e.dataTransfer.getData("text/plain");
    if (t && !t.startsWith(PREFIXO)) mover(t, id);
  };
  return (
    <div className="flex flex-col gap-2 border-t border-nv-line px-[18px] py-[14px] first:border-t-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[14px] font-semibold text-nv-ink">{`${titulo} · ${lista.length}`}</h3>
        <p className="text-[12px] text-nv-muted">{dica}</p>
      </div>
      {lista.length === 0 ? (
        <p className="text-[12px] text-nv-muted">Nenhuma etapa neste grupo.</p>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {colunas.map((col) => {
            const dela = lista.filter((c) => idDe(c.etapa) === col.id);
            return (
              <Coluna key={col.id ?? "nenhum"} col={col} cartoes={dela} rotulo={`${titulo}: ${col.nome}`} aoSoltar={soltar}>
                {dela.map((c) => <CartaoEtapa key={c.chave} c={c} funcionarios={funcionarios} mover={mover} cobrar={cobrar} abrir={abrir} destaque={destaque} />)}
              </Coluna>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Uma etapa recorrente já criada: dá para renomear, mudar tipo e dia (só repetições abertas), delegar ou remover. */
function LinhaSerie({ c, funcionarios, mover, ocupado, salvar, remover, abrir, destaque }: {
  abrir: (etapaId: string) => void; c: Cartao; funcionarios: { id: string; nome: string }[]; mover: (etapaId: string, funcionarioId: string | null) => void; ocupado: boolean;
  salvar: (serieId: string, a: { nome: string; tipo: Etapa["tipo"]; dia: number }) => void; remover: (serieId: string) => void; destaque: string | null;
}) {
  const e = c.etapa;
  const [nome, setNome] = useState(base_nome(e.nome));
  const [diaTxt, setDiaTxt] = useState(String(Number((e.prazo ?? "--01").slice(8, 10)) || 1));
  const [tipo, setTipo] = useState<Etapa["tipo"]>(e.tipo);
  const [confirmar, setConfirmar] = useState(false);
  const marcado = !!destaque && c.ids.includes(destaque);
  const alvo = useSoltar((f) => mover(e.id, f));
  const d = Number(diaTxt);
  const valido = nome.trim().length > 0 && Number.isInteger(d) && d >= 1 && d <= 28;
  const mudou = nome.trim() !== base_nome(e.nome) || tipo !== e.tipo || d !== (Number((e.prazo ?? "--01").slice(8, 10)) || 1);
  return (
    <li id={`cartao-${e.id}`} data-destaque={marcado ? "sim" : undefined} {...alvo.props}
      className={`flex flex-col gap-2 rounded-[8px] border p-3 ${marcado ? "border-nv-primary ring-2 ring-nv-primary" : alvo.sobre ? "border-nv-primary bg-nv-tint" : "border-nv-line bg-nv-panel"}`}>
      {marcado && <span className="w-fit rounded-full bg-nv-tint px-2 py-[2px] text-[11px] font-semibold text-nv-primary">Etapa do aviso</span>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-[12px] font-semibold text-nv-muted">
          Etapa recorrente
          <input className={`${campoTxt} w-full text-[13px]`} value={nome} maxLength={160} onChange={(x) => setNome(x.target.value)} />
        </label>
        <label className="flex w-[80px] flex-col gap-1 text-[12px] font-semibold text-nv-muted">
          Dia
          <input type="number" min={1} max={28} className={`${campoTxt} text-[13px]`} value={diaTxt} onChange={(x) => setDiaTxt(x.target.value)} />
        </label>
        <label className="flex w-[150px] flex-col gap-1 text-[12px] font-semibold text-nv-muted">
          Tipo
          <select className={`${campoTxt} text-[13px]`} value={tipo} onChange={(x) => setTipo(x.target.value as Etapa["tipo"])}>
            <option value="interna">Interna</option>
            <option value="externa">Externa (cobrar)</option>
          </select>
        </label>
      </div>
      <p className="text-[11px] text-nv-muted">{`Repete todo mês. Próxima: ${dia(e.prazo)} · ${c.abertas} de ${c.total} em aberto. Alterações valem só para as repetições em aberto; as concluídas ficam como estão.`}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Responsavel r={e.responsavel} />
        <select aria-label={`Responsável por ${base_nome(e.nome)}`} value={idDe(e) ?? ""} onChange={(x) => mover(e.id, x.target.value || null)} className={campoTxt}>
          <option value="">Sem responsável</option>
          {funcionarios.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </select>
        <button type="button" disabled={ocupado || !valido || !mudou || c.abertas === 0} onClick={() => salvar(e.serieId!, { nome: nome.trim(), tipo, dia: d })}
          className="rounded-[7px] bg-nv-primary px-3 py-[6px] text-[12px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">Salvar alterações</button>
        <button type="button" onClick={() => abrir(e.id)} className="text-[12px] font-semibold text-nv-link hover:underline">Observações e histórico da próxima</button>
        {confirmar ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <button type="button" disabled={ocupado} onClick={() => { setConfirmar(false); remover(e.serieId!); }} className="rounded-[7px] bg-nv-rej-fg px-3 py-[6px] text-[12px] font-semibold text-white disabled:opacity-50">{`Confirmar: remover ${c.abertas} repetição${c.abertas === 1 ? "" : "ões"} em aberto`}</button>
            <button type="button" onClick={() => setConfirmar(false)} className={BOTAO.link}>Cancelar</button>
          </span>
        ) : (
          <button type="button" disabled={ocupado || c.abertas === 0} onClick={() => setConfirmar(true)} className="inline-flex items-center gap-1 rounded-[7px] border border-nv-btn-line bg-white px-3 py-[6px] text-[12px] font-semibold text-nv-rej-fg hover:bg-nv-step-off disabled:opacity-50">
            <Trash2 size={13} aria-hidden="true" />
            Remover
          </button>
        )}
      </div>
    </li>
  );
}

type Rascunho = { nome: string; dia: string; tipo: Etapa["tipo"] | "" };
// Modelo de exemplo de fluxo mensal: os dias são ilustrativos, conferir e ajustar.
const MODELO_MENSAL: Rascunho[] = [
  { nome: "Resumo mensal de atividades (envio interno)", dia: "5", tipo: "interna" },
  { nome: "Conferência do resumo pela contratante", dia: "10", tipo: "externa" },
  { nome: "Emissão e envio da nota fiscal", dia: "10", tipo: "interna" },
  { nome: "Pagamento pela contratante", dia: "20", tipo: "externa" },
];
const mesAtual = (deslocar: number) => {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth() + deslocar, 1)).toISOString().slice(0, 7);
};

/** Etapas recorrentes: as que já existem (editáveis) e o formulário para acrescentar novas. */
function EtapasRecorrentes({ lista, funcionarios, mover, ocupado, agir, base, vigenciaAte, abrir, destaque }: {
  abrir: (etapaId: string) => void; lista: Cartao[]; funcionarios: { id: string; nome: string }[]; mover: (etapaId: string, funcionarioId: string | null) => void;
  ocupado: boolean; agir: (f: () => Promise<unknown>) => Promise<void>; base: string; vigenciaAte?: string; destaque: string | null;
}) {
  const fimPadrao = vigenciaAte && /^\d{4}-\d{2}/.test(vigenciaAte) ? vigenciaAte.slice(0, 7) : "";
  const [rascunho, setRascunho] = useState<Rascunho[]>([]);
  const [inicio, setInicio] = useState(mesAtual(1));
  const [ate, setAte] = useState(fimPadrao);
  const [erro, setErro] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [avisosLeitura, setAvisosLeitura] = useState<string[]>([]);
  const [lendo, setLendo] = useState(false);
  const nomes = useDados<{ contratante: string | null; perfil: string | null }>(`${base}/series/reconhecidos`);
  const semTipo = rascunho.some((r) => !r.tipo);
  const ler = async () => {
    setErro("");
    setAvisosLeitura([]);
    setLendo(true);
    try {
      const r = await chamar<{ propostas: { nome: string; dia: number; tipo: Etapa["tipo"]; observacao?: string }[]; avisos: string[] }>(`${base}/series/interpretar`, { metodo: "POST", corpo: { texto: mensagem } });
      setRascunho((l) => [...l, ...r.propostas.map((x) => ({ nome: x.nome, dia: String(x.dia), tipo: x.tipo ?? ("" as const) }))].slice(0, 20));
      setAvisosLeitura([...r.avisos, ...r.propostas.filter((x) => x.observacao).map((x) => `${x.nome}: ${x.observacao}`)]);
      if (r.propostas.length > 0) setMensagem("");
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setLendo(false);
    }
  };
  const invalido = (r: Rascunho) => !r.nome.trim() || !Number.isInteger(Number(r.dia)) || Number(r.dia) < 1 || Number(r.dia) > 28;
  const criar = () => {
    if (rascunho.length === 0) return setErro("Acrescente ao menos uma etapa.");
    if (rascunho.some(invalido)) return setErro("Confira o nome e o dia (1 a 28) de cada etapa.");
    if (!inicio || !ate) return setErro("Informe o primeiro e o último mês.");
    if (ate < inicio) return setErro("O último mês não pode ser antes do primeiro.");
    setErro("");
    void agir(async () => {
      for (const r of rascunho) {
        await chamar(`${base}/series`, { metodo: "POST", corpo: { nome: r.nome.trim(), tipo: r.tipo, dia: Number(r.dia), inicio, ate } });
        setRascunho((l) => l.filter((x) => x !== r)); // falha no meio: repetir não duplica as já criadas
      }
    });
  };
  const mudar = (i: number, p: Partial<Rascunho>) => setRascunho((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <div className="flex flex-col gap-3 border-t border-nv-line px-[18px] py-[14px] first:border-t-0">
      <p className="text-[11px] font-bold tracking-[1.2px] text-nv-muted">{`ETAPAS RECORRENTES · ${lista.length}`}</p>
      <p className="text-[12px] text-nv-muted">Repetem todo mês até o fim do contrato; cada repetição tem o seu prazo.</p>
      {lista.length === 0 ? (
        <p className="text-[12px] text-nv-muted">Nenhuma etapa recorrente ainda. Acrescente abaixo, ou use o modelo de fluxo mensal.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {lista.map((c) => (
            <LinhaSerie key={`${c.chave}-${c.etapa.nome}-${c.etapa.prazo}-${c.etapa.tipo}-${c.abertas}`} c={c} funcionarios={funcionarios} mover={mover} ocupado={ocupado} destaque={destaque} abrir={abrir}
              salvar={(id, a) => void agir(() => chamar(`/adm/series/${id}`, { metodo: "PUT", corpo: a }))}
              remover={(id) => void agir(() => chamar(`/adm/series/${id}`, { metodo: "DELETE" }))} />
          ))}
        </ul>
      )}

      <section aria-label="Acrescentar etapas recorrentes" className="flex flex-col gap-3 rounded-[8px] border border-dashed border-nv-btn-line p-3">
        <p className="text-[13px] font-semibold text-nv-ink">Acrescentar etapas recorrentes</p>
        <p className="text-[12px] text-nv-muted">
          Como funcionam os dias: informe o dia do mês (de 1 a 28) em que a etapa vence. Ela se repete todo mês, sempre nesse dia, do primeiro ao último mês escolhidos. Se o contrato não traz a data
          (por exemplo, ela foi combinada por e-mail ou por telefone), coloque a combinada e ajuste depois aqui mesmo. O limite é 28 para o dia existir em todos os meses; os prazos contam em dias corridos.
          Interna: a equipe faz. Externa: depende da outra parte e entra como cobrança.
        </p>
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-[12px] font-semibold text-nv-muted">
            Primeira repetição (mês)
            <input type="month" className={`${campoTxt} text-[13px]`} value={inicio} onChange={(e) => setInicio(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-[12px] font-semibold text-nv-muted">
            Última repetição (mês)
            <input type="month" className={`${campoTxt} text-[13px]`} value={ate} onChange={(e) => setAte(e.target.value)} />
            <span className="text-[11px] font-normal">{fimPadrao ? "Sugestão: o mês do fim da vigência." : "Informe o mês do fim da vigência."}</span>
          </label>
        </div>
        {rascunho.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {rascunho.map((r, i) => (
              <li key={i} className="flex flex-wrap items-end gap-3 rounded-[8px] border border-nv-line bg-nv-panel p-3">
                <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-[12px] font-semibold text-nv-muted">
                  {`Etapa ${i + 1}`}
                  <input className={`${campoTxt} w-full text-[13px]`} value={r.nome} maxLength={160} onChange={(e) => mudar(i, { nome: e.target.value })} />
                </label>
                <label className="flex w-[80px] flex-col gap-1 text-[12px] font-semibold text-nv-muted">
                  Dia
                  <input type="number" min={1} max={28} className={`${campoTxt} text-[13px]`} value={r.dia} onChange={(e) => mudar(i, { dia: e.target.value })} />
                </label>
                <label className="flex w-[150px] flex-col gap-1 text-[12px] font-semibold text-nv-muted">
                  Tipo
                  <select className={`${campoTxt} text-[13px]`} value={r.tipo} onChange={(e) => mudar(i, { tipo: e.target.value as Rascunho["tipo"] })}>
                    <option value="">Escolha…</option>
                    <option value="interna">Interna</option>
                    <option value="externa">Externa (cobrar)</option>
                  </select>
                </label>
                <button type="button" onClick={() => setRascunho((l) => l.filter((_, j) => j !== i))} aria-label={`Tirar a etapa ${i + 1}`} className="inline-flex items-center gap-1 rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-rej-fg hover:bg-nv-step-off">
                  <Trash2 size={13} aria-hidden="true" />
                  Tirar
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-2 rounded-[7px] bg-nv-panel p-3">
          {nomes.dados && <p className="text-[11px] text-nv-muted">{`Reconhecidos: ${nomes.dados.contratante ?? "sem empresa contratante"}, ${nomes.dados.perfil ?? "sem perfil Novale"}`}</p>}
          <label className="flex flex-col gap-1 text-[12px] font-semibold text-nv-ink">
            Chegou uma mensagem ou e-mail com as datas? Cole aqui
            <textarea value={mensagem} onChange={(e) => setMensagem(e.target.value)} rows={4} placeholder={"Ex.: Até o dia 8: análise e aprovação do relatório pela contratante\nDia 15: pagamento pela contratante"} className={`${campoTxt} font-normal`} />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={lendo || mensagem.trim().length < 10} onClick={() => void ler()} className="rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off disabled:opacity-50">{lendo ? "Lendo…" : "Ler mensagem"}</button>
            <span className="text-[11px] text-nv-muted">A leitura é feita no computador, sem IA. As etapas encontradas entram na lista abaixo para você revisar antes de criar.</span>
          </div>
          {avisosLeitura.length > 0 && <ul className="m-0 list-disc pl-5 text-[11px] text-nv-muted">{avisosLeitura.map((a, i) => <li key={i}>{a}</li>)}</ul>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={rascunho.length >= 20} onClick={() => setRascunho((l) => [...l, { nome: "", dia: "10", tipo: "interna" }])} className={BOTAO.contornoIconeOff}>
            <Plus size={14} aria-hidden="true" />
            Acrescentar etapa recorrente
          </button>
          <button type="button" onClick={() => setRascunho((l) => [...l, ...MODELO_MENSAL].slice(0, 20))} className={BOTAO.contorno}>Usar o modelo de fluxo mensal</button>
          <button type="button" disabled={ocupado || rascunho.length === 0 || semTipo} onClick={criar} className="rounded-[7px] bg-nv-primary px-3 py-2 text-[12px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">Criar etapas recorrentes</button>
        </div>
        {semTipo && <p role="status" className="text-[12px] text-nv-pend-fg">Escolha o tipo (interna ou externa) das etapas em branco para poder criar.</p>}
        <p className="text-[11px] text-nv-muted">O modelo tem resumo no dia 5, conferência da contratante no dia 10, nota fiscal no dia 10 e pagamento no dia 20. São dias de exemplo: ajuste aos do contrato.</p>
        {erro && <p role="alert" className="rounded-[7px] bg-nv-rej-bg px-3 py-2 text-[12px] text-nv-rej-fg">{erro}</p>}
      </section>
    </div>
  );
}

/** Acompanhamento e delegação do contrato: só depois das duas assinaturas; etapas internas, externas e recorrentes. */
export function Delegacao({ codigo, vigenciaAte, aoMudar, abrir, revisao = 0 }: { codigo: string; vigenciaAte?: string; aoMudar?: () => void; abrir: (etapaId: string) => void; revisao?: number }) {
  const [versao, setVersao] = useState(0);
  const base = `/adm/contratos/${encodeURIComponent(codigo)}`;
  const { dados, erro } = useDados<Dados>(`${base}/acompanhamento`, versao + revisao);
  const [falha, setFalha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [fimVigencia, setFimVigencia] = useState<string | null>(null); // null = ainda não mexido: o campo de montagem fica vazio (a sugestão só entra pelo botão "Usar sugestão")
  const [faltou, setFaltou] = useState<string[]>([]);
  const [params] = useSearchParams();
  const destaque = params.get("etapa");
  const pronto = !!dados?.gerado;
  useEffect(() => {
    if (!destaque || !pronto) return;
    document.querySelector('[data-destaque="sim"]')?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [destaque, pronto]);
  if (!dados) return <p role={erro ? "alert" : "status"} className="px-[18px] py-[13px] text-[12px] text-nv-muted">{erro ? erro.message : "Carregando…"}</p>;

  const agir = async (f: () => Promise<unknown>) => {
    setFalha("");
    setOcupado(true);
    try {
      await f();
      setVersao((v) => v + 1);
      aoMudar?.();
    } catch (e) {
      setFalha((e as ErroApi).message);
    } finally {
      setOcupado(false);
    }
  };
  const mover = (etapaId: string, funcionarioId: string | null) => void agir(() => chamar(`/adm/etapas/${etapaId}/responsavel`, { metodo: "PUT", corpo: { funcionarioId } }));
  const cobrar = (etapaId: string) => void agir(() => chamar(`/adm/etapas/${etapaId}/cobranca`, { metodo: "POST" }));

  const erroBloco = falha && <p role="alert" className="mx-[18px] mb-3 rounded-[7px] bg-nv-rej-bg px-3 py-2 text-[12px] text-nv-rej-fg">{falha}</p>;

  if (!dados.assinadoRecebido)
    return <p className="px-[18px] py-[13px] text-[12px] text-nv-muted">O acompanhamento é montado só depois das duas assinaturas: a empresa envia o arquivo assinado pelo link e o ADM confirma aqui.</p>;
  if (!dados.confirmadaEm)
    return (
      <div className="flex flex-col gap-2 px-[18px] py-[14px]">
        <p className="text-[13px] text-nv-ink">Arquivo assinado pela empresa recebido. Confirme que as duas assinaturas (Novale e empresa) estão completas para liberar o acompanhamento.</p>
        <Botao2 primario desabilitado={ocupado} onClick={() => void agir(() => chamar(`${base}/assinaturas-completas`, { metodo: "POST", corpo: {} }))}>Confirmar as duas assinaturas</Botao2>
        {erroBloco}
      </div>
    );
  if (!dados.gerado)
    return (
      <div className="flex flex-col gap-2 px-[18px] py-[14px]">
        <p className="text-[13px] text-nv-ink">{`Assinaturas confirmadas em ${dataCurta(dados.confirmadaEm)}. O acompanhamento usa só as datas lidas do contrato na prévia; o fluxo mensal não entra sozinho.`}</p>
        <label className="flex flex-col gap-1 text-[12px] font-semibold text-nv-ink">
          Fim da vigência
          <input type="date" className={`${campoTxt} w-fit text-[13px]`} value={fimVigencia ?? ""} onChange={(e) => setFimVigencia(e.target.value)} />
        </label>
        {dados.sugestaoFim ? (
          <p className="flex flex-wrap items-center gap-2 text-[11px] text-nv-muted">
            {`Sugerido: ${dia(dados.sugestaoFim)}, conferir (entrega do Módulo 6 + 30 meses).`}
            <button type="button" disabled={ocupado || fimVigencia === dados.sugestaoFim} onClick={() => setFimVigencia(dados.sugestaoFim ?? null)} className={`${BOTAO.linkPequeno} disabled:cursor-not-allowed disabled:opacity-50`}>Usar sugestão</button>
          </p>
        ) : (
          <p className="text-[11px] text-nv-muted">O campo pode ficar em branco. Preencha só se souber o fim da vigência.</p>
        )}
        <Botao2 primario desabilitado={ocupado} onClick={() => void agir(async () => {
          const r = await chamar<{ faltou: string[] }>(`${base}/acompanhamento/gerar`, { metodo: "POST", corpo: { fimVigencia: fimVigencia || undefined } });
          setFaltou(r.faltou);
        })}>Montar acompanhamento</Botao2>
        {erroBloco}
      </div>
    );

  const recorrentes = cartoes(dados.etapas.filter((e) => e.recorrencia !== "nenhuma"));
  const internas = cartoes(dados.etapas.filter((e) => e.recorrencia === "nenhuma" && e.tipo === "interna"));
  const externas = cartoes(dados.etapas.filter((e) => e.recorrencia === "nenhuma" && e.tipo === "externa"));
  const p = { funcionarios: dados.funcionarios, mover, cobrar, abrir, destaque };
  return (
    <>
      {faltou.length > 0 && (
        <div role="status" className="mx-[18px] mt-3 rounded-[7px] border border-nv-line bg-nv-panel px-3 py-2 text-[12px] text-nv-ink">
          <p className="font-semibold">Não veio na leitura do contrato (acrescente à mão se precisar):</p>
          <ul className="list-disc pl-4">{faltou.map((f) => <li key={f}>{f}</li>)}</ul>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2 border-t border-nv-line px-[18px] py-[14px]">
        <label className="flex flex-col gap-1 text-[12px] font-semibold text-nv-ink">
          Fim da vigência
          <input type="date" className={`${campoTxt} w-fit text-[13px]`} value={fimVigencia ?? dados.fimVigencia ?? ""} onChange={(e) => setFimVigencia(e.target.value)} />
        </label>
        <Botao2 desabilitado={ocupado || !fimVigencia} onClick={() => void agir(async () => { await chamar(`${base}/vigencia-fim`, { metodo: "PUT", corpo: { fimVigencia } }); setFimVigencia(null); setVersao((v) => v + 1); aoMudar?.(); })}>Salvar fim da vigência</Botao2>
        <p className="basis-full text-[11px] text-nv-muted">{dados.fimVigencia ? "Corrija se precisar." : "Sem fim da vigência não há aviso de fim de vigência. Preencha se souber."}</p>
      </div>
      <Funcionarios lista={dados.funcionarios} />
      {(internas.length > 0 || dados.etapas.length > 0) && <Quadro titulo="Etapas internas" dica="A Novale executa." lista={internas} {...p} />}
      {(externas.length > 0 || dados.etapas.length > 0) && <Quadro titulo="Etapas externas" dica="Dependem da outra parte; a Novale cobra." lista={externas} {...p} />}
      <EtapasRecorrentes lista={recorrentes} funcionarios={dados.funcionarios} mover={mover} ocupado={ocupado} agir={agir} base={base} vigenciaAte={dados.fimVigencia ?? vigenciaAte} abrir={abrir} destaque={destaque} />
      <NovaEtapa codigo={codigo} modulos={dados.modulos} funcionarios={dados.funcionarios} aoMudar={() => { setVersao((v) => v + 1); aoMudar?.(); }} />
      {dados.arquivadas.length > 0 && (
        <details className="border-t border-nv-line px-[18px] py-[14px]">
          <summary className="cursor-pointer text-[11px] font-bold tracking-[1.2px] text-nv-muted">{`ETAPAS ARQUIVADAS · ${dados.arquivadas.length}`}</summary>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 pt-2">
            {dados.arquivadas.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 text-[12px] text-nv-ink">
                <span>{`${e.nome} · prazo ${dia(e.prazo)}`}</span>
                <button type="button" onClick={() => abrir(e.id)} className={BOTAO.linkPequeno}>Ver ou recuperar</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {erroBloco}
    </>
  );
}
