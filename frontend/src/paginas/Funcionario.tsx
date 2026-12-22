import { useState } from "react";
import { chamar, ErroApi, sessao, useDados } from "../api/backend";
import { Link, Outlet, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, LogOut, ShieldCheck } from "lucide-react";
import { Etiqueta, Pagina, Status, Tabela, CelulaPrincipal, Texto, LinkAcao, NotaContexto } from "../componentes/ui";
import { formatarData, prioridadeDoPrazo, rotuloAtraso, type Prioridade } from "../util/prazos";
import { Avisos } from "./Avisos";
import { Sino } from "../componentes/Sino";
import { BotaoCalendario } from "../componentes/BotaoCalendario";

const TOM: Record<Prioridade, "rejeitada" | "pendente" | "arquivado"> = { Alta: "rejeitada", Média: "pendente", Baixa: "arquivado" };

/** Moldura do funcionário: sem menu do ADM, só as próprias pendências. */
export function MoldeFuncionario() {
  const ir = useNavigate();
  return (
    <div className="flex h-full flex-col bg-nv-bg">
      <header className="relative z-30 flex flex-wrap items-center gap-x-3 gap-y-2 bg-nv-navy px-4 py-3 sm:px-6">
        <Link to="/funcionario" className="mr-auto text-[16px] font-bold text-white sm:mr-0">novale <span className="text-[9px] tracking-[1.8px] text-nv-side-text">CONTRATOS</span></Link>
        <span className="order-last w-full text-[12px] text-nv-side-text sm:order-none sm:w-auto sm:flex-1">Minhas pendências · <Link to="/funcionario/hoje" className="font-semibold text-white hover:underline">Hoje</Link></span>
        <button type="button" onClick={() => { void chamar("/auth/sair", { metodo: "POST" }).catch(() => undefined); sessao.limpar(); ir("/entrar/funcionario"); }} className="inline-flex items-center gap-2 text-[12px] font-semibold text-nv-side-text hover:text-white">
          <LogOut size={14} /> Sair
        </button>
        <BotaoCalendario caminho="/funcionario/calendario.ics" nome="meus-prazos.ics" rotulo="Meus prazos no calendário" />
        {/* à direita: a lista do sino abre para a esquerda */}
        <div className="ml-auto sm:ml-0"><Sino adm={false} /></div>
      </header>
      <main className="min-w-0 flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}

export type EtapaApi = { id: string; contrato: string; modulo: string; etapa: string; criterio: string | null; prazo: string | null; concluida: boolean };

// Dados vêm do backend, que só devolve as etapas do funcionário da sessão (D-58/D-65/D-67).
function useMinhas() {
  const [versao, setVersao] = useState(0);
  const { dados, erro } = useDados<EtapaApi[]>("/funcionario/etapas", versao);
  const concluir = async (id: string, observacao?: string) => {
    await chamar(`/funcionario/etapas/${id}/concluir`, { metodo: "POST", ...(observacao ? { corpo: { observacao } } : {}) });
    setVersao((v) => v + 1);
  };
  return { etapas: dados, erro, concluir };
}

function Estado({ erro }: { erro: ErroApi | null }) {
  return <p role={erro ? "alert" : "status"} className={`px-[34px] pt-[31px] text-[13px] ${erro ? "text-nv-pend-fg" : "text-nv-muted"}`}>{erro ? erro.message : "Carregando…"}</p>;
}

/** Lista de pendências agrupada por contrato: código, etapas pendentes, próxima entrega e prioridade. */
export function Pendencias() {
  const { etapas, erro } = useMinhas();
  if (!etapas) return <Estado erro={erro} />;
  const pendentes = etapas.filter((e) => !e.concluida);
  const porContrato = [...new Set(pendentes.map((e) => e.contrato))].map((codigo) => {
    const lista = pendentes.filter((e) => e.contrato === codigo);
    const proxima = lista.reduce((a, b) => ((a.prazo ?? "9999") <= (b.prazo ?? "9999") ? a : b));
    return { codigo, qtd: lista.length, proxima, primeira: proxima.id };
  });
  porContrato.sort((a, b) => (a.proxima.prazo ?? "9999").localeCompare(b.proxima.prazo ?? "9999"));
  return (
    <Pagina>
      <h1 className="text-[28px] leading-[40px] font-semibold text-nv-ink">Minhas pendências</h1>
      <Avisos adm={false} />
      {porContrato.length === 0 ? (
        <NotaContexto icone={CheckCircle2} titulo="Nenhuma pendência" texto="Você não tem etapas pendentes." />
      ) : (
        <Tabela
          titulo="Contratos com etapas atribuídas a você"
        vazio="Nenhuma etapa foi atribuída a você ainda."
          contagem={`${porContrato.length} ${porContrato.length === 1 ? "contrato" : "contratos"}`}
          linhas={porContrato}
          colunas={[
            { rotulo: "CONTRATO", celula: (l) => <CelulaPrincipal titulo={l.codigo} /> },
            { rotulo: "ETAPAS PENDENTES", largura: 140, celula: (l) => <Texto>{l.qtd}</Texto> },
            { rotulo: "PRÓXIMA ENTREGA", largura: 140, celula: (l) => <Texto>{formatarData(l.proxima.prazo)}</Texto> },
            { rotulo: "PRIORIDADE", largura: 110, celula: (l) => <Status tom={TOM[prioridadeDoPrazo(l.proxima.prazo)]}>{prioridadeDoPrazo(l.proxima.prazo)}</Status> },
            { rotulo: "ACESSO", largura: 80, celula: (l) => <LinkAcao para={`/funcionario/contrato/${l.codigo}`}>Abrir</LinkAcao> },
          ]}
        />
      )}
      <NotaContexto icone={ShieldCheck} titulo="Só o que é seu" texto="Aqui aparecem apenas as etapas atribuídas a você. A prioridade é calculada pelo prazo." />
    </Pagina>
  );
}

/** Etapas do contrato, só as do funcionário. */
export function EtapasDoContrato() {
  const { codigo } = useParams();
  const { etapas, erro } = useMinhas();
  if (!etapas) return <Estado erro={erro} />;
  const lista = etapas.filter((e) => e.contrato === codigo);
  if (lista.length === 0) return (
    <Pagina>
      <Voltar para="/funcionario" />
      <NotaContexto icone={ShieldCheck} titulo="Contrato não encontrado" texto="Este contrato não tem etapas atribuídas a você." />
    </Pagina>
  );
  return (
    <Pagina>
      <Voltar para="/funcionario" />
      <h1 className="text-[28px] leading-[40px] font-semibold text-nv-ink">{codigo}</h1>
      <Tabela
        titulo="Suas etapas"
        vazio="Você não tem etapas em aberto."
        contagem={`${lista.length}`}
        linhas={lista}
        colunas={[
          { rotulo: "ETAPA", celula: (e) => <CelulaPrincipal titulo={e.etapa} codigo={e.modulo} /> },
          { rotulo: "PRAZO", largura: 110, celula: (e) => <Texto>{formatarData(e.prazo)}</Texto> },
          { rotulo: "SITUAÇÃO", largura: 120, celula: (e) => (e.concluida ? <Status tom="aprovada">Concluída</Status> : <Status tom={TOM[prioridadeDoPrazo(e.prazo)]}>{prioridadeDoPrazo(e.prazo)}</Status>) },
          { rotulo: "ACESSO", largura: 80, celula: (e) => <LinkAcao para={`/funcionario/etapa/${e.id}`}>Abrir</LinkAcao> },
        ]}
      />
    </Pagina>
  );
}

function Voltar({ para }: { para: string }) {
  return (
    <Link to={para} className="inline-flex items-center gap-2 text-[12px] font-semibold text-nv-primary">
      <ArrowLeft size={14} /> Voltar
    </Link>
  );
}

/** Detalhe da etapa: só campos permitidos e a ação de concluir. Nunca valores ou colegas. */
export function DetalheEtapa() {
  const { id } = useParams();
  const { etapas, erro, concluir } = useMinhas();
  const [falha, setFalha] = useState("");
  const [abrindo, setAbrindo] = useState(false); // painel da observação (D-113)
  const [obs, setObs] = useState("");
  if (!etapas) return <Estado erro={erro} />;
  const e = etapas.find((x) => x.id === id);
  if (!e) return (
    <Pagina>
      <Voltar para="/funcionario" />
      <NotaContexto icone={ShieldCheck} titulo="Etapa não encontrada" texto="Esta etapa não está atribuída a você." />
    </Pagina>
  );
  const campos: [string, string][] = [
    ["Contrato", e.contrato],
    ["Módulo", e.modulo],
    ["Etapa", e.etapa],
    ["Critério de aceite", e.criterio ?? "Não informado"],
    ["Data", formatarData(e.prazo)],
  ];
  return (
    <Pagina>
      <Voltar para={`/funcionario/contrato/${e.contrato}`} />
      <h1 className="text-[28px] leading-[40px] font-semibold text-nv-ink">{e.etapa}</h1>
      <section className="flex w-full max-w-[640px] flex-col overflow-hidden rounded-[11px] border border-nv-line bg-white">
        {campos.map(([r, v]) => (
          <div key={r} className="flex items-center gap-[10px] border-t border-nv-line px-[18px] py-[13px] first:border-t-0">
            <span className="w-[150px] text-[12px] font-medium text-nv-muted">{r}</span>
            <span className="text-[13px] font-semibold text-nv-ink">{v}</span>
          </div>
        ))}
      </section>
      {e.concluida ? (
        <Etiqueta cor="assinado">Etapa concluída</Etiqueta>
      ) : !abrindo ? (
        <button type="button" onClick={() => setAbrindo(true)} className="w-fit rounded-[7px] bg-nv-primary px-4 py-2 text-[13px] font-semibold text-white hover:brightness-110">
          Concluir etapa
        </button>
      ) : (
        <section className="flex w-full max-w-[640px] flex-col gap-2 rounded-[11px] border border-nv-line bg-white p-[18px]">
          <label htmlFor="obs-etapa" className="text-[12px] font-medium text-nv-muted">Observação (opcional). Depois de enviada, não pode ser alterada.</label>
          <textarea id="obs-etapa" value={obs} onChange={(x) => setObs(x.target.value)} maxLength={1000} rows={4} className="rounded-[7px] border border-nv-line px-3 py-2 text-[13px] text-nv-ink" />
          <div className="flex gap-2">
            <button type="button" onClick={() => { setFalha(""); concluir(e.id, obs.trim()).catch((x: ErroApi) => setFalha(x.message)); }} className="w-fit rounded-[7px] bg-nv-primary px-4 py-2 text-[13px] font-semibold text-white hover:brightness-110">
              Concluir etapa
            </button>
            <button type="button" onClick={() => { setAbrindo(false); setObs(""); setFalha(""); }} className="w-fit rounded-[7px] border border-nv-btn-line px-4 py-2 text-[13px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">
              Cancelar
            </button>
          </div>
        </section>
      )}
      {falha && <p role="alert" className="text-[12px] text-nv-rej-fg">{falha}</p>}
    </Pagina>
  );
}

type AvisoHoje = { etapaId: string; contrato: string; titulo: string; tipo: "atrasada" | "hoje" | "proxima"; dias: number; prazo: string };
const TOM_HOJE = { atrasada: "rejeitada", hoje: "pendente", proxima: "arquivado" } as const;
const quando = (a: AvisoHoje) => (a.tipo === "atrasada" ? rotuloAtraso(a.dias) : a.tipo === "hoje" ? "Vence hoje" : `Faltam ${a.dias} ${a.dias === 1 ? "dia" : "dias"}`);

/** "Hoje" do funcionário: as etapas dele que vencem hoje ou em até 3 dias e TODAS as atrasadas, sem corte de dias (D-139). */
export function HojeDoFuncionario() {
  const { dados, erro } = useDados<AvisoHoje[]>("/funcionario/avisos?atrasadas=todas");
  if (!dados) return <Estado erro={erro} />;
  return (
    <Pagina>
      <Voltar para="/funcionario" />
      <h1 className="text-[28px] leading-[40px] font-semibold text-nv-ink">Hoje</h1>
      <Tabela
        titulo="O que fazer hoje"
        vazio="Nenhuma etapa atrasada ou com prazo nos próximos 3 dias."
        contagem={`${dados.length}`}
        linhas={dados}
        colunas={[
          { rotulo: "ETAPA", celula: (a) => <CelulaPrincipal titulo={a.titulo} codigo={a.contrato} /> },
          { rotulo: "PRAZO", largura: 110, celula: (a) => <Texto>{formatarData(a.prazo)}</Texto> },
          { rotulo: "SITUAÇÃO", largura: 190, celula: (a) => <Status tom={TOM_HOJE[a.tipo]}>{quando(a)}</Status> },
          { rotulo: "ACESSO", largura: 80, celula: (a) => <LinkAcao para={`/funcionario/etapa/${a.etapaId}`}>Abrir</LinkAcao> },
        ]}
      />
    </Pagina>
  );
}
