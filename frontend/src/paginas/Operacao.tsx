import { BarChart3, Check, ChevronDown, ChevronRight, Circle, CircleCheck, ShieldCheck } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Botao, CabecalhoPagina, Destaque, Etiqueta, NotaContexto, Pagina, Status, type TomStatus } from "../componentes/ui";
import { AvisoVisao } from "../componentes/visao";
import { GESTAO, type Atividade, type Categoria, type ContratoGestao, type Modulo, type SituacaoAtividade } from "../fixtures/visao";

const FILTROS: ("Todas" | Categoria)[] = ["Todas", "Geral", "Interna", "Externa", "Recorrente"];

const TOM_SITUACAO: Record<SituacaoAtividade, TomStatus> = {
  Pendente: "pendente",
  "Em andamento": "andamento",
  Concluída: "aprovada",
  Atrasada: "rejeitada",
  Reaberta: "arquivado",
};

const COR_CATEGORIA: Record<Categoria, "neutra" | "roxa" | "envio" | "assinado"> = {
  Geral: "neutra",
  Interna: "roxa",
  Externa: "envio",
  Recorrente: "assinado",
};

type Sobrescritas = Record<string, SituacaoAtividade>;

const situacaoDe = (a: Atividade, sobrescritas: Sobrescritas): SituacaoAtividade => sobrescritas[`${a.id}`] ?? a.situacao;

function atividadesDo(m: Modulo) {
  return m.etapas.flatMap((e) => e.atividades);
}

/** Situação do módulo olhando só entrega e aceite, nunca a conclusão das atividades. */
function resumoModulo(m: Modulo): { tom: TomStatus; texto: string } {
  if (m.aceito) return { tom: "aprovada", texto: "Aceito" };
  if (m.entregue) return { tom: "andamento", texto: "Aguardando aceite" };
  return { tom: "pendente", texto: "Aguardando entrega" };
}

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-[9px] border border-nv-line bg-white p-3">
      <p className="text-[10px] leading-[14px] font-bold tracking-[1.3px] text-nv-muted">{titulo}</p>
      {children}
    </section>
  );
}

function LinhaAtividade({ a, situacao, aoAlternar }: { a: Atividade; situacao: SituacaoAtividade; aoAlternar: () => void }) {
  const concluida = situacao === "Concluída";
  return (
    <li className="flex items-center gap-3 py-[9px]">
      <button
        type="button"
        onClick={aoAlternar}
        aria-pressed={concluida}
        aria-label={`${concluida ? "Reabrir" : "Concluir"} atividade: ${a.titulo}`}
        className={`shrink-0 cursor-pointer rounded-full ${concluida ? "text-nv-ok-fg" : "text-nv-muted hover:text-nv-primary"}`}
      >
        {concluida ? <CircleCheck size={19} /> : <Circle size={19} />}
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
        <span className={`text-[13px] leading-[19px] font-medium ${concluida ? "text-nv-muted" : "text-nv-ink"}`}>{a.titulo}</span>
        <span className="text-[11px] leading-4 text-nv-muted">
          {a.prazo} · {a.responsavel} · Origem {a.origem.toLowerCase()}
        </span>
      </div>
      <Etiqueta cor={COR_CATEGORIA[a.categoria]}>{a.categoria}</Etiqueta>
      <div className="w-[104px] shrink-0">
        <Status tom={TOM_SITUACAO[situacao]}>{situacao}</Status>
      </div>
    </li>
  );
}

function PassoAceite({ numero, rotulo, estado, ativo }: { numero: number; rotulo: string; estado: string; ativo: boolean }) {
  return (
    <div className="flex items-center gap-[10px]">
      <span
        className={`grid size-[22px] shrink-0 place-items-center rounded-full text-[11px] font-bold ${
          ativo ? "bg-nv-ok-bg text-nv-ok-fg" : "bg-nv-step-off text-nv-muted"
        }`}
      >
        {ativo ? <Check size={13} /> : numero}
      </span>
      <span className="flex-1 text-[12px] font-semibold text-nv-ink">{rotulo}</span>
      <Etiqueta cor={ativo ? "assinado" : "neutra"}>{estado}</Etiqueta>
    </div>
  );
}

function CartaoModulo({
  m,
  aberto,
  aoAlternarAberto,
  filtro,
  sobrescritas,
  aoAlternarAtividade,
}: {
  m: Modulo;
  aberto: boolean;
  aoAlternarAberto: () => void;
  filtro: "Todas" | Categoria;
  sobrescritas: Sobrescritas;
  aoAlternarAtividade: (id: string, atual: SituacaoAtividade) => void;
}) {
  const todas = atividadesDo(m);
  const concluidas = todas.filter((a) => situacaoDe(a, sobrescritas) === "Concluída").length;
  const resumo = resumoModulo(m);
  const pct = todas.length ? Math.round((concluidas / todas.length) * 100) : 0;
  const etapas = m.etapas
    .map((e) => ({ ...e, atividades: e.atividades.filter((a) => filtro === "Todas" || a.categoria === filtro) }))
    .filter((e) => e.atividades.length > 0);
  return (
    <section className="overflow-hidden rounded-[10px] border border-nv-line bg-white">
      <button
        type="button"
        onClick={aoAlternarAberto}
        aria-expanded={aberto}
        className="flex w-full cursor-pointer items-center gap-3 px-[18px] py-[14px] text-left hover:bg-nv-step-off"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
          <span className="text-[10px] leading-[14px] font-bold tracking-[1.3px] text-nv-muted">{`MÓDULO ${m.numero}`}</span>
          <span className="text-[16px] leading-[23px] font-semibold text-nv-ink">{m.nome}</span>
        </div>
        <span className="text-[12px] text-nv-muted">{`${concluidas}/${todas.length} atividades`}</span>
        <Status tom={resumo.tom}>{resumo.texto}</Status>
        {aberto ? <ChevronDown size={18} className="text-nv-muted" /> : <ChevronRight size={18} className="text-nv-muted" />}
      </button>
      {aberto && (
        <div className="grid grid-cols-[minmax(0,1fr)_290px] gap-5 border-t border-nv-line px-[18px] py-4">
          <div className="flex min-w-0 flex-col gap-4">
            <p className="text-[13px] leading-[19px] text-nv-muted">{m.descricao}</p>
            <p className="text-[10px] leading-[14px] font-bold tracking-[1.3px] text-nv-muted">ETAPAS E ATIVIDADES</p>
            {etapas.length === 0 && <p className="text-[12px] text-nv-muted">Nenhuma atividade desta categoria neste módulo.</p>}
            {etapas.map((e) => (
              <div key={e.nome} className="flex flex-col border-l-2 border-nv-tint pl-3">
                <p className="text-[13px] leading-[19px] font-semibold text-nv-ink">{e.nome}</p>
                <ul className="flex flex-col divide-y divide-nv-line">
                  {e.atividades.map((a) => {
                    const sit = situacaoDe(a, sobrescritas);
                    return <LinhaAtividade key={a.id} a={a} situacao={sit} aoAlternar={() => aoAlternarAtividade(a.id, sit)} />;
                  })}
                </ul>
              </div>
            ))}
          </div>
          <aside className="flex flex-col gap-3">
            <Bloco titulo="CONCLUSÃO OPERACIONAL">
              <div className="flex items-center gap-2">
                <div className="h-[6px] flex-1 overflow-hidden rounded-full bg-nv-step-off">
                  <div className="h-full rounded-full bg-nv-primary" style={{ width: `${pct}%` }} />
                </div>
                <span className="text-[12px] font-semibold text-nv-ink">{pct}%</span>
              </div>
              <p className="text-[12px] font-semibold text-nv-ink">{`${concluidas} de ${todas.length} atividades concluídas`}</p>
              <p className="text-[11px] leading-4 text-nv-muted">Mostra só o andamento das atividades. Não representa entrega nem aceite.</p>
            </Bloco>
            <Bloco titulo="ENTREGA E ACEITE FORMAL">
              <PassoAceite numero={1} rotulo="Entrega do módulo" estado={m.entregue ? "Entregue" : "Não entregue"} ativo={m.entregue} />
              <PassoAceite numero={2} rotulo="Aceite formal" estado={m.aceito ? "Aceito" : "Não aceito"} ativo={m.aceito} />
              <p className="text-[11px] leading-4 text-nv-muted">Marcos próprios do módulo, independentes da conclusão das atividades.</p>
            </Bloco>
            <Bloco titulo="CRITÉRIOS DE ACEITE">
              <ul className="flex flex-col gap-[6px]">
                {m.criterios.map((c) => (
                  <li key={c} className="flex gap-2 text-[12px] leading-[17px] text-nv-ink">
                    <ShieldCheck size={14} className="mt-[2px] shrink-0 text-nv-primary" />
                    {c}
                  </li>
                ))}
              </ul>
            </Bloco>
          </aside>
        </div>
      )}
    </section>
  );
}

function Hierarquia({ c }: { c: ContratoGestao }) {
  const passos = [`${c.codigo} · ${c.titulo}`, "Módulos", "Etapas e atividades", "Critérios de aceite"];
  return (
    <ol aria-label="Hierarquia" className="flex flex-wrap items-center gap-[6px] text-[11px] font-semibold text-nv-muted">
      {passos.map((p, i) => (
        <li key={p} className="flex items-center gap-[6px]">
          {i > 0 && <ChevronRight size={12} />}
          <span className={i === 0 ? "rounded-md bg-nv-tint px-2 py-1 text-nv-primary" : "rounded-md bg-nv-chip px-2 py-1"}>{p}</span>
        </li>
      ))}
    </ol>
  );
}

/** Sem `?contrato=`, mostra o primeiro contrato; com código desconhecido, avisa em vez de trocar em silêncio. */
export function Operacao() {
  const [params] = useSearchParams();
  const pedido = params.get("contrato");
  const contrato = pedido === null ? GESTAO[0] : GESTAO.find((c) => c.codigo === pedido);
  if (!contrato) {
    return (
      <Pagina>
        <CabecalhoPagina trilha="03  /  GESTÃO OPERACIONAL" titulo="Carteira de contratos" subtitulo="Cada contrato se desdobra em módulos; cada módulo reúne suas etapas, atividades e critérios de aceite." />
        <NotaContexto
          icone={Check}
          titulo="Contrato não encontrado"
          texto="O código informado não está na carteira de demonstração."
          acao={<Botao variante="secundario" para="/operacao">Ver a carteira</Botao>}
        />
      </Pagina>
    );
  }
  return <CarteiraContrato contrato={contrato} />;
}

function CarteiraContrato({ contrato }: { contrato: ContratoGestao }) {
  const [, setParams] = useSearchParams();
  const [filtro, setFiltro] = useState<"Todas" | Categoria>("Todas");
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const [sobrescritas, setSobrescritas] = useState<Sobrescritas>({});

  const contagem = useMemo(() => {
    const r = contrato.modulos.map(resumoModulo);
    return {
      entrega: r.filter((x) => x.texto === "Aguardando entrega").length,
      aceite: r.filter((x) => x.texto === "Aguardando aceite").length,
      aceitos: r.filter((x) => x.texto === "Aceito").length,
    };
  }, [contrato]);

  const chave = (m: Modulo) => `${contrato.codigo}:${m.id}`;
  const dois = (n: number) => String(n).padStart(2, "0");

  return (
    <Pagina>
      <CabecalhoPagina
        trilha="03  /  GESTÃO OPERACIONAL"
        titulo="Carteira de contratos"
        subtitulo="Cada contrato se desdobra em módulos; cada módulo reúne suas etapas, atividades e critérios de aceite."
      />
      <AvisoVisao>
        Esta área mostra como o sistema pode evoluir depois da assinatura. Ainda não é uma funcionalidade confirmada para o MVP. As regras de passagem entre entrega e aceite ainda não foram definidas; a tela só representa as situações. Dados fictícios.
      </AvisoVisao>
      <Destaque
        icone={BarChart3}
        sobretitulo="CARTEIRA ATIVA"
        titulo={`${contrato.titulo} — ${contrato.empresa}`}
        texto={`${contrato.codigo} · vigência até ${contrato.vigenciaAte}`}
        indicadores={[
          { valor: dois(contagem.entrega), rotulo: "Aguardando entrega" },
          { valor: dois(contagem.aceite), rotulo: "Aguardando aceite" },
          { valor: dois(contagem.aceitos), rotulo: "Aceito" },
        ]}
      />
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Contrato">
        {GESTAO.map((c) => {
          const ativo = c.codigo === contrato.codigo;
          return (
            <button
              key={c.codigo}
              type="button"
              aria-pressed={ativo}
              onClick={() => setParams({ contrato: c.codigo })}
              className={`cursor-pointer rounded-full border px-[14px] py-[7px] text-[12px] font-semibold ${
                ativo ? "border-nv-primary bg-nv-primary text-white" : "border-nv-line bg-white text-nv-ink hover:bg-nv-step-off"
              }`}
            >
              {`${c.titulo} — ${c.empresa}`}
            </button>
          );
        })}
      </div>
      <Hierarquia c={contrato} />
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Categoria da atividade">
        <span className="text-[12px] text-nv-muted">Atividades:</span>
        {FILTROS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filtro === f}
            onClick={() => setFiltro(f)}
            className={`cursor-pointer rounded-full border px-3 py-[5px] text-[12px] font-semibold ${
              filtro === f ? "border-nv-primary bg-nv-tint text-nv-primary" : "border-nv-line bg-white text-nv-muted hover:bg-nv-step-off"
            }`}
          >
            {f}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        {contrato.modulos.map((m) => (
          <CartaoModulo
            key={chave(m)}
            m={m}
            aberto={chave(m) in abertos ? abertos[chave(m)] : m.numero === 1}
            aoAlternarAberto={() => setAbertos((s) => ({ ...s, [chave(m)]: !(chave(m) in s ? s[chave(m)] : m.numero === 1) }))}
            filtro={filtro}
            sobrescritas={sobrescritas}
            aoAlternarAtividade={(id, atual) => setSobrescritas((s) => ({ ...s, [id]: atual === "Concluída" ? "Pendente" : "Concluída" }))}
          />
        ))}
      </div>
      <p className="text-[11px] leading-4 text-nv-muted">
        Clique no círculo de uma atividade para simular a conclusão: o andamento do módulo muda, mas a entrega e o aceite formal não.
      </p>
      <NotaContexto
        icone={Check}
        titulo="O documento assinado permanece na formalização"
        texto="Volte à fila de assinaturas para consultar a situação do documento e sua origem."
        acao={<Botao variante="secundario" para="/formalizacao?aba=assinados">Voltar à formalização</Botao>}
      />
    </Pagina>
  );
}
