import { useState } from "react";
import { Info } from "lucide-react";
import { chamar, ErroApi, useDados } from "../api/backend";
import { Carregando } from "../componentes/estados";
import { CabecalhoPagina, CelulaPrincipal, NotaContexto, Pagina, Status, Tabela, Texto, BOTAO } from "../componentes/ui";
import { atrasada, DIAS_MUITO_ATRASADA, diasDeAtraso, formatarData, prioridadeDoPrazo } from "../fixtures/perfis";
import { Avisos } from "./Avisos";
import { BotaoCalendario } from "../componentes/BotaoCalendario";
import { PainelObservacao } from "../componentes/PainelObservacao";

const TOM = { Alta: "rejeitada", Média: "pendente", Baixa: "arquivado" } as const;
type Etapa = { id: string; contrato: string; modulo: string; etapa: string; prazo: string | null; concluida: boolean; funcionario: string };
type Modulo = { id: string; contrato: string; modulo: string; aceito: boolean; observacao?: string | null };
type Concluida = { id: string; contrato: string; modulo: string; etapa: string; responsavel: string | null; concluidaEm: string; oculta: boolean };

const Botao2 = ({ onClick, children }: { onClick: () => void; children: string }) => (
  <button type="button" onClick={onClick} className="rounded-[7px] border border-nv-btn-line px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">
    {children}
  </button>
);

/** Acompanhamento do ADM: demandas, aceite manual do módulo (D-72). O link da empresa agora é gerado nos detalhes de cada contrato. */
export function Acompanhamento() {
  const [versao, setVersao] = useState(0);
  const { dados, erro } = useDados<{ etapas: Etapa[]; modulos: Modulo[] }>("/adm/acompanhamento", versao);
  const { dados: concluidas } = useDados<{ etapas: Concluida[] }>("/adm/etapas-concluidas", versao);
  const [falha, setFalha] = useState("");
  const [aceitando, setAceitando] = useState<string | null>(null); // módulo com a janelinha de observação aberta
  const [marcadas, setMarcadas] = useState<string[]>([]); // lote de concluídas escolhidas
  const [confirmandoLote, setConfirmandoLote] = useState(false);
  const [confirmando, setConfirmando] = useState<string | null>(null); // etapa concluída à espera da confirmação (em validação)
  if (!dados) return <Carregando erro={erro?.message ?? null} />;

  const tentar = async (f: () => Promise<void>) => {
    setFalha("");
    try {
      await f();
    } catch (e) {
      setFalha((e as ErroApi).message);
    }
  };
  const aceitar = (id: string, observacao?: string) => tentar(async () => { await chamar(`/adm/modulos/${id}/aceite`, { metodo: "POST", ...(observacao ? { corpo: { observacao } } : {}) }); setAceitando(null); setVersao((v) => v + 1); });

  // D-112: exclusão definitiva de etapa concluída, uma a uma. O backend recusa qualquer etapa que não esteja concluída.
  const excluir = (id: string) => tentar(async () => { await chamar(`/adm/etapas-concluidas/${id}`, { metodo: "DELETE" }); setConfirmando(null); setVersao((v) => v + 1); });

  const idsConcluidas = concluidas?.etapas.map((e) => e.id) ?? [];
  const lote = marcadas.filter((id) => idsConcluidas.includes(id));
  const alternar = (id: string) => setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const excluirLote = () => tentar(async () => { await chamar("/adm/etapas-concluidas/excluir", { metodo: "POST", corpo: { ids: lote } }); setMarcadas([]); setConfirmandoLote(false); setVersao((v) => v + 1); });

  return (
    <Pagina>
      <CabecalhoPagina trilha="03  /  ACOMPANHAMENTO" titulo="Acompanhamento" subtitulo="Demandas por funcionário, etapa, prazo e prioridade." />
      {falha && <p role="alert" className="rounded-[7px] bg-nv-rej-bg px-3 py-2 text-[12px] text-nv-rej-fg">{falha}</p>}
      <div><BotaoCalendario caminho="/adm/calendario.ics" nome="prazos.ics" rotulo="Exportar todos os prazos (calendário)" /></div>
      <Avisos adm />
      <Tabela
        titulo="Demandas"
        vazio="Nenhuma demanda em aberto."
        contagem={`${dados.etapas.length} etapas`}
        linhas={dados.etapas}
        colunas={[
          { rotulo: "ETAPA", celula: (l) => <CelulaPrincipal titulo={l.etapa} codigo={`${l.contrato} · ${l.modulo}`} /> },
          { rotulo: "FUNCIONÁRIO", largura: 160, celula: (l) => <Texto>{l.funcionario}</Texto> },
          { rotulo: "PRAZO", largura: 100, celula: (l) => <Texto>{formatarData(l.prazo)}</Texto> },
          { rotulo: "PRIORIDADE", largura: 100, celula: (l) => (l.concluida ? <Texto>—</Texto> : <Status tom={TOM[prioridadeDoPrazo(l.prazo)]}>{prioridadeDoPrazo(l.prazo)}</Status>) },
          { rotulo: "AVISO", largura: 190, celula: (l) => (l.concluida ? <Status tom="aprovada">Concluída</Status> : atrasada(l.prazo, l.concluida) ? <Status tom="rejeitada">{diasDeAtraso(l.prazo, l.concluida) >= DIAS_MUITO_ATRASADA ? `Muito atrasada · ${diasDeAtraso(l.prazo, l.concluida)} dias` : `Atrasada · ${diasDeAtraso(l.prazo, l.concluida)} dia${diasDeAtraso(l.prazo, l.concluida) === 1 ? "" : "s"}`}</Status> : <Texto>—</Texto>) },
        ]}
      />
      {concluidas && concluidas.etapas.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-nv-line bg-white px-[18px] py-3">
          <label className="inline-flex items-center gap-2 text-[12px] font-semibold text-nv-ink">
            <input type="checkbox" checked={lote.length === idsConcluidas.length} onChange={(e) => setMarcadas(e.target.checked ? idsConcluidas : [])} />
            Selecionar todas as concluídas
          </label>
          <span className="text-[12px] text-nv-muted">{`${lote.length} selecionada${lote.length === 1 ? "" : "s"}`}</span>
          {lote.length > 0 && !confirmandoLote && <Botao2 onClick={() => setConfirmandoLote(true)}>{`Excluir ${lote.length} etapa${lote.length === 1 ? "" : "s"}`}</Botao2>}
          {confirmandoLote && (
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] text-nv-ink">{`Excluir ${lote.length} etapa${lote.length === 1 ? "" : "s"} definitivamente? Apaga também o histórico e as observações delas. Não pode ser desfeito.`}</span>
              <button type="button" onClick={() => void excluirLote()} className={BOTAO.perigo}>Confirmar</button>
              <Botao2 onClick={() => setConfirmandoLote(false)}>Cancelar</Botao2>
            </span>
          )}
        </div>
      )}
      {concluidas && (
        <Tabela
          titulo="Etapas concluídas"
        vazio="Nenhuma etapa concluída ainda."
          contagem={`${concluidas.etapas.length} etapas`}
          linhas={concluidas.etapas}
          colunas={[
            { rotulo: "", largura: 36, celula: (l) => <input type="checkbox" aria-label={`Selecionar ${l.etapa}`} checked={marcadas.includes(l.id)} onChange={() => { setConfirmandoLote(false); alternar(l.id); }} /> },
            { rotulo: "ETAPA", celula: (l) => <CelulaPrincipal titulo={l.etapa} codigo={`${l.contrato} · ${l.modulo}`} /> },
            { rotulo: "RESPONSÁVEL", largura: 150, celula: (l) => <Texto>{l.responsavel ?? "—"}</Texto> },
            { rotulo: "CONCLUÍDA EM", largura: 130, celula: (l) => <Texto>{new Date(l.concluidaEm).toLocaleDateString("pt-BR")}</Texto> },
            { rotulo: "FUNCIONÁRIO VÊ", largura: 130, celula: (l) => (l.oculta ? <Status tom="arquivado">Oculta (3 dias)</Status> : <Status tom="aprovada">Visível</Status>) },
            {
              rotulo: "AÇÃO", largura: 260,
              celula: (l) => confirmando !== l.id ? <Botao2 onClick={() => setConfirmando(l.id)}>Excluir definitivamente</Botao2> : (
                <div className="flex flex-col gap-2">
                  <p className="text-[12px] text-nv-ink">Excluir definitivamente? Isso apaga também o histórico e as observações da etapa. Não pode ser desfeito.</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => void excluir(l.id)} className={BOTAO.perigo}>Confirmar</button>
                    <Botao2 onClick={() => setConfirmando(null)}>Cancelar</Botao2>
                  </div>
                </div>
              ),
            },
          ]}
        />
      )}
      <Tabela
        titulo="Aceite dos módulos"
        vazio="Nenhum módulo aguardando aceite."
        contagem={`${dados.modulos.length} módulos`}
        linhas={dados.modulos}
        colunas={[
          { rotulo: "MÓDULO", celula: (m) => <CelulaPrincipal titulo={m.modulo} codigo={m.contrato} /> },
          { rotulo: "ACEITE", largura: 150, celula: (m) => (m.aceito ? <Status tom="aprovada">Aceito</Status> : <Status tom="pendente">Sem aceite</Status>) },
          { rotulo: "AÇÃO", largura: 190, celula: (m) => (m.aceito ? <Texto>{m.observacao ? `Registrado · ${m.observacao}` : "Registrado"}</Texto> : aceitando === m.id ? <PainelObservacao confirmar="Registrar aceite" ocupado={false} aoConfirmar={(obs) => void aceitar(m.id, obs)} aoCancelar={() => setAceitando(null)} /> : <Botao2 onClick={() => setAceitando(m.id)}>Registrar aceite</Botao2>) },
        ]}
      />
      <NotaContexto icone={Info} titulo="Aceite manual" texto="O ADM registra o aceite quando a empresa responde por fora do sistema (D-72)." />
    </Pagina>
  );
}
