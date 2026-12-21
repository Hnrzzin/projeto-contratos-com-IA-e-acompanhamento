import { ArrowRight, CalendarClock, CheckCircle2, Clock, Megaphone, TriangleAlert, User, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { chamar, ErroApi, useDados } from "../api/backend";
import { ordenarAvisos, type AvisoSino } from "../componentes/Sino";
import { Carregando } from "../componentes/estados";
import { CabecalhoPagina, Pagina, BOTAO } from "../componentes/ui";
import { formatarData } from "../fixtures/perfis";
import { PainelObservacao } from "../componentes/PainelObservacao";

/** Visão inicial do ADM: o que cobrar hoje e nos próximos dias, de quem e em qual contrato (usa os mesmos avisos do sino). */

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

const URGENCIA: Record<AvisoSino["tipo"], { icone: LucideIcon; rotulo: string; classe: string }> = {
  atrasada: { icone: TriangleAlert, rotulo: "Atrasada", classe: "bg-nv-rej-bg text-nv-rej-fg" },
  hoje: { icone: Clock, rotulo: "Vence hoje", classe: "bg-nv-pend-bg text-nv-pend-fg" },
  proxima: { icone: CalendarClock, rotulo: "Em breve", classe: "bg-nv-arq-bg text-nv-arq-fg" },
};

function quandoFalar(a: AvisoSino): string {
  if (a.tipo === "atrasada") return `Atrasada há ${plural(a.dias, "dia", "dias")}`;
  if (a.tipo === "hoje") return "Vence hoje";
  return `Faltam ${plural(a.dias, "dia", "dias")}`;
}

type Filtro = "tudo" | "cobrancas" | "atrasadas" | "hoje" | "proximas";

/** Filtro com contagem (V1): um só conjunto de botões no lugar dos quatro cartões; mostra ou esconde as seções abaixo. */
function Filtros({ atual, aoMudar, itens }: { atual: Filtro; aoMudar: (f: Filtro) => void; itens: { id: Filtro; rotulo: string; n: number; icone?: LucideIcon }[] }) {
  return (
    <div role="group" aria-label="Filtrar a lista" className="flex flex-wrap gap-2">
      {itens.map(({ id, rotulo, n, icone: Icone }) => (
        <button
          key={id}
          type="button"
          aria-pressed={atual === id}
          onClick={() => aoMudar(id)}
          className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-[6px] text-[12px] font-semibold ${atual === id ? "border-nv-primary bg-nv-primary text-white" : "border-nv-btn-line bg-white text-nv-btn-ink hover:bg-nv-step-off"}`}
        >
          {Icone && <Icone size={13} aria-hidden="true" />}
          {rotulo}
          <span className={atual === id ? "text-white" : "text-nv-muted"}>{n}</span>
        </button>
      ))}
    </div>
  );
}

type AvisoContrato = { contrato: string; titulo: string; mensagem: string };

function Linha({ a, aoCobrar, aoConcluir, ocupado }: { a: AvisoSino; aoCobrar: (id: string) => void; aoConcluir: (id: string, observacao?: string) => void; ocupado: boolean }) {
  const [confirmar, setConfirmar] = useState(false);
  const u = URGENCIA[a.tipo];
  const Icone = u.icone;
  const cobrada = a.ultimaCobranca ? new Date(a.ultimaCobranca).toLocaleDateString("pt-BR") : null;
  return (
    <li className="flex flex-col gap-3 border-t border-nv-line px-[18px] py-[14px] first:border-t-0 md:flex-row md:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-[5px]">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/contratos/${encodeURIComponent(a.contrato)}`} className="text-[12px] font-bold text-nv-link hover:underline">
            {a.contrato}
          </Link>
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[11px] font-semibold ${u.classe}`}>
            <Icone size={12} aria-hidden="true" />
            {u.rotulo}
          </span>
          <span className="rounded-md bg-nv-chip px-2 py-[2px] text-[11px] font-semibold text-nv-muted">{a.etapaTipo === "externa" ? "Externa: depende da outra parte" : "Interna"}</span>
        </div>
        <p className="text-[14px] font-semibold text-nv-ink">{a.titulo}</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-nv-muted">
          <span className={`inline-flex items-center gap-1 ${a.responsavel ? "" : "font-semibold text-nv-pend-fg"}`}>
            <User size={13} aria-hidden="true" />
            {a.responsavel ? `Responsável: ${a.responsavel}` : "Sem responsável definido"}
          </span>
          <span>{`Prazo ${formatarData(a.prazo)} · ${quandoFalar(a)}`}</span>
          {cobrada && <span>{`Última cobrança em ${cobrada}`}</span>}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {a.cobrar && (
          <button
            type="button"
            disabled={ocupado}
            onClick={() => aoCobrar(a.etapaId)}
            className="inline-flex items-center gap-2 rounded-[7px] bg-nv-primary px-3 py-2 text-[12px] font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Megaphone size={14} aria-hidden="true" />
            Registrar cobrança
          </button>
        )}
        {confirmar ? (
          <PainelObservacao confirmar={`Confirmar${a.responsavel ? ` em nome de ${a.responsavel}` : ""}`} ocupado={ocupado} aoConfirmar={(obs) => { setConfirmar(false); aoConcluir(a.etapaId, obs); }} aoCancelar={() => setConfirmar(false)} />
        ) : (
          <button type="button" disabled={ocupado} onClick={() => setConfirmar(true)} className={BOTAO.contornoIconeOff}>
            <CheckCircle2 size={14} aria-hidden="true" />
            {a.responsavel ? `Concluir em nome de ${a.responsavel}` : "Marcar como concluída"}
          </button>
        )}
        <Link
          to={`/contratos/${encodeURIComponent(a.contrato)}?etapa=${encodeURIComponent(a.etapaId)}`}
          className="inline-flex items-center gap-2 rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off"
        >
          Abrir contrato
          <ArrowRight size={13} aria-hidden="true" />
        </Link>
      </div>
    </li>
  );
}

function Secao({ id, titulo, dica, lista, aoCobrar, aoConcluir, ocupado }: { id: string; titulo: string; dica: string; lista: AvisoSino[]; aoCobrar: (id: string) => void; aoConcluir: (id: string, observacao?: string) => void; ocupado: boolean }) {
  if (lista.length === 0) return null;
  return (
    <section id={id} aria-labelledby={`${id}-t`} className="scroll-mt-4 overflow-hidden rounded-[10px] border border-nv-line bg-white">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-[18px] py-[14px]">
        <h2 id={`${id}-t`} className="text-[16px] font-semibold text-nv-ink">{`${titulo} · ${lista.length}`}</h2>
        <p className="text-[12px] text-nv-muted">{dica}</p>
      </header>
      <ul className="m-0 list-none border-t border-nv-line p-0">
        {lista.map((a) => (
          <Linha key={a.etapaId} a={a} aoCobrar={aoCobrar} aoConcluir={aoConcluir} ocupado={ocupado} />
        ))}
      </ul>
    </section>
  );
}

export function Hoje() {
  const [versao, setVersao] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("tudo");
  const [falha, setFalha] = useState("");
  const [ok, setOk] = useState("");
  const { dados, erro } = useDados<AvisoSino[]>("/adm/avisos", versao);
  // Caixa única: além das etapas, contratos com assinatura recebida e perto do fim da vigência. Se esses pedidos falharem, a lista de etapas segue valendo.
  const assinaturas = useDados<AvisoContrato[]>("/adm/avisos-assinatura", versao).dados ?? [];
  const vigencias = useDados<AvisoContrato[]>("/adm/avisos-vigencia", versao).dados ?? [];
  if (!dados) return <Carregando erro={erro?.message ?? null} />;

  const cobrar = async (id: string) => {
    setFalha("");
    setOk("");
    setOcupado(true);
    try {
      await chamar(`/adm/etapas/${id}/cobranca`, { metodo: "POST" });
      setOk("Cobrança registrada.");
      setVersao((v) => v + 1);
    } catch (e) {
      setFalha((e as ErroApi).message);
    } finally {
      setOcupado(false);
    }
  };

  const concluir = async (id: string, observacao?: string) => {
    setFalha("");
    setOk("");
    setOcupado(true);
    try {
      await chamar(`/adm/etapas/${encodeURIComponent(id)}/concluir`, { metodo: "POST", ...(observacao ? { corpo: { observacao } } : {}) });
      setOk("Etapa concluída em nome do responsável.");
      setVersao((v) => v + 1);
    } catch (e) {
      setFalha((e as ErroApi).message);
    } finally {
      setOcupado(false);
    }
  };

  const todos = ordenarAvisos(dados);
  const cobrancas = todos.filter((a) => a.cobrar);
  const resto = todos.filter((a) => !a.cobrar);
  const atrasadas = resto.filter((a) => a.tipo === "atrasada");
  const hoje = resto.filter((a) => a.tipo === "hoje");
  const proximas = resto.filter((a) => a.tipo === "proxima");
  const contratosAtencao = [...assinaturas.map((a) => ({ ...a, rotulo: "Assinatura recebida" })), ...vigencias.map((a) => ({ ...a, rotulo: "Fim de vigência" }))];
  const dataHoje = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const p = { aoCobrar: (id: string) => void cobrar(id), aoConcluir: (id: string, obs?: string) => void concluir(id, obs), ocupado };

  return (
    <Pagina>
      <CabecalhoPagina trilha="GESTÃO  /  HOJE" titulo="O que fazer hoje" subtitulo={`${dataHoje.charAt(0).toUpperCase()}${dataHoje.slice(1)}. Contratos pedindo atenção, atrasos, prazos de hoje e dos próximos 3 dias, e cobranças a fazer.`} />
      <div role="status" aria-live="polite" className="empty:hidden">
        {ok && <p className="rounded-[7px] bg-nv-ok-bg px-3 py-2 text-[12px] font-semibold text-nv-ok-fg">{ok}</p>}
      </div>
      {falha && <p role="alert" className="rounded-[7px] bg-nv-rej-bg px-3 py-2 text-[12px] text-nv-rej-fg">{falha}</p>}
      {erro && <p role="alert" className="rounded-[7px] bg-nv-pend-bg px-3 py-2 text-[12px] text-nv-pend-fg">{erro.message}</p>}

      <Filtros
        atual={filtro}
        aoMudar={setFiltro}
        itens={[
          { id: "tudo", rotulo: "Tudo", n: todos.length },
          { id: "atrasadas", rotulo: "Atrasadas", n: atrasadas.length, icone: TriangleAlert },
          { id: "hoje", rotulo: "Vencem hoje", n: hoje.length, icone: Clock },
          { id: "proximas", rotulo: "Próximos 3 dias", n: proximas.length, icone: CalendarClock },
          { id: "cobrancas", rotulo: "Cobranças", n: cobrancas.length, icone: Megaphone },
        ]}
      />

      {filtro === "tudo" && contratosAtencao.length > 0 && (
        <section id="contratos" aria-labelledby="contratos-t" className="overflow-hidden rounded-[10px] border border-nv-line bg-white">
          <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-[18px] py-[14px]">
            <h2 id="contratos-t" className="text-[16px] font-semibold text-nv-ink">{`Contratos pedindo atenção · ${contratosAtencao.length}`}</h2>
            <p className="text-[12px] text-nv-muted">Assinado recebido para confirmar e vigências perto do fim.</p>
          </header>
          <ul className="m-0 list-none border-t border-nv-line p-0">
            {contratosAtencao.map((a) => (
              <li key={`${a.rotulo}-${a.contrato}`} className="flex flex-col gap-2 border-t border-nv-line px-[18px] py-[14px] first:border-t-0 md:flex-row md:items-center">
                <div className="flex min-w-0 flex-1 flex-col gap-[5px]">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[12px] font-bold text-nv-link">{a.contrato}</span>
                    <span className="rounded-full bg-nv-pend-bg px-2 py-[2px] text-[11px] font-semibold text-nv-pend-fg">{a.rotulo}</span>
                  </span>
                  <p className="text-[13px] text-nv-ink">{a.mensagem}</p>
                </div>
                <Link to={`/contratos/${encodeURIComponent(a.contrato)}`} className="inline-flex items-center gap-2 rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">
                  Abrir contrato
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {filtro !== "tudo" && (filtro === "cobrancas" ? cobrancas : filtro === "atrasadas" ? atrasadas : filtro === "hoje" ? hoje : proximas).length === 0 && (
        <p className="rounded-[10px] border border-nv-line bg-white px-[18px] py-4 text-[13px] text-nv-muted">Nada neste filtro.</p>
      )}
      {filtro === "tudo" && todos.length === 0 && contratosAtencao.length === 0 && (
        <section className="flex items-center gap-3 rounded-[10px] border border-nv-line bg-white px-[18px] py-5">
          <CheckCircle2 size={22} className="text-nv-ok-fg" aria-hidden="true" />
          <div>
            <p className="text-[14px] font-semibold text-nv-ink">Tudo em dia</p>
            <p className="text-[12px] text-nv-muted">Nenhuma etapa atrasada ou com prazo nos próximos 3 dias.</p>
          </div>
        </section>
      )}

      {(filtro === "tudo" || filtro === "cobrancas") && <Secao id="cobrancas" titulo="Cobranças a fazer" dica="Etapas que dependem da outra parte; registre quando cobrar." lista={cobrancas} {...p} />}
      {(filtro === "tudo" || filtro === "atrasadas") && <Secao id="atrasadas" titulo="Atrasadas" dica="Já passaram do prazo." lista={atrasadas} {...p} />}
      {(filtro === "tudo" || filtro === "hoje") && <Secao id="hoje" titulo="Vencem hoje" dica="O prazo termina hoje." lista={hoje} {...p} />}
      {(filtro === "tudo" || filtro === "proximas") && <Secao id="proximas" titulo="Próximos 3 dias" dica="Para se antecipar." lista={proximas} {...p} />}
    </Pagina>
  );
}
