import { Archive, ArrowLeft, CalendarClock, CheckCircle2, FileText, FileUp, Send, TriangleAlert, User, Users } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { chamar, ErroApi, useDados } from "../api/backend";
import { useContrato } from "../api/contratos";
import { Carregando, ChipElaboracao, signatarios } from "../componentes/estados";
import { Botao, Pagina, Status, BOTAO } from "../componentes/ui";
import { Delegacao } from "./Delegacao";
import { PainelEtapa, type EtapaPainelDados } from "./EtapaPainel";
import { EnvioAssinatura } from "./EnvioAssinatura";
import { atrasada, rotuloAtraso, diasDeAtraso, formatarData, dataCurta } from "../util/prazos";
import { estadoGeral } from "./Contratos";
import { fasesDoContrato, LinhaDoTempo } from "../componentes/LinhaDoTempo";
import { BotaoCalendario } from "../componentes/BotaoCalendario";
import { PainelObservacao } from "../componentes/PainelObservacao";

/** Contrato importado não passa pelo bloco de envio: o perfil da Novale é escolhido aqui. */
function PerfilNovaleImportado({ codigo }: { codigo: string }) {
  const [versao, setVersao] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [falha, setFalha] = useState("");
  const rota = `/adm/contratos/${encodeURIComponent(codigo)}/perfil-novale`;
  const perfis = useDados<{ id: string; nome: string; cnpj: string | null }[]>("/adm/empresas?tipo=novale");
  const atual = useDados<{ perfilId: string | null }>(rota, versao);
  const trocar = async (perfilId: string) => {
    setFalha("");
    setOcupado(true);
    try {
      await chamar(rota, { metodo: "PUT", corpo: { perfilId: perfilId || null } });
    } catch (e) {
      setFalha((e as ErroApi).message);
    } finally {
      setVersao((v) => v + 1); // relê o que ficou gravado, com ou sem erro
      setOcupado(false);
    }
  };
  return (
    <div className="flex flex-col gap-1 px-[18px] py-[12px]">
      <label className="flex flex-col gap-1 text-[12px] font-semibold text-nv-ink">
        Empresa contratada (perfil Novale)
        <select
          className="w-fit max-w-full rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-normal text-nv-ink disabled:opacity-50"
          value={atual.dados?.perfilId ?? ""}
          disabled={ocupado || !atual.dados || !perfis.dados}
          onChange={(e) => void trocar(e.target.value)}
        >
          <option value="">Não escolhida</option>
          {perfis.dados?.map((p) => <option key={p.id} value={p.id}>{p.cnpj ? `${p.nome} · ${p.cnpj}` : p.nome}</option>)}
        </select>
      </label>
      <span className="text-[11px] text-nv-muted">Trocar o perfil muda a leitura das próximas mensagens, não as etapas já criadas.</span>
      {(falha || perfis.erro || atual.erro) && <p role="alert" className="text-[12px] text-nv-rej-fg">{falha || "Não foi possível carregar os perfis da Novale."}</p>}
    </div>
  );
}

function Bloco({ icone: Icone, titulo, acao, children }: { icone: typeof FileText; titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex w-full flex-col overflow-hidden rounded-[10px] border border-nv-line bg-white">
      <div className="flex items-center gap-[10px] px-[18px] py-[14px]">
        <div className="rounded-[7px] bg-nv-tint p-2 text-nv-primary">
          <Icone size={16} />
        </div>
        <h2 className="flex-1 text-[16px] leading-[23px] font-semibold text-nv-ink">{titulo}</h2>
        {acao}
      </div>
      <div className="flex flex-col border-t border-nv-line">{children}</div>
    </section>
  );
}

function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-t border-nv-line px-[18px] py-[11px] first:border-t-0">
      <span className="w-[170px] shrink-0 text-[12px] font-medium text-nv-muted">{rotulo}</span>
      <span className="min-w-0 flex-1 text-[13px] font-semibold text-nv-ink">{children}</span>
    </div>
  );
}


type EtapaAdm = { id: string; etapa: string; prazo: string | null; concluida: boolean; funcionario: string; concluidaEm?: string | null; concluidaPor?: "adm" | "funcionario" | null; emNomeDe?: string | null };
type EtapaApi = EtapaPainelDados & { visivel?: boolean; concluidaEm?: string | null; concluidaPor?: "adm" | "funcionario" | null; emNomeDe?: string | null };

function Cartao({ icone: Icone, rotulo, valor, detalhe, classe = "bg-nv-tint text-nv-primary" }: { icone: typeof FileText; rotulo: string; valor: ReactNode; detalhe?: string; classe?: string }) {
  return (
    <div className="flex min-w-[200px] flex-1 items-start gap-3 rounded-[10px] border border-nv-line bg-white px-4 py-3">
      <span className={`rounded-lg p-2 ${classe}`}>
        <Icone size={17} aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-col gap-[2px]">
        <span className="text-[11px] font-semibold tracking-[0.6px] text-nv-muted">{rotulo}</span>
        <span className="text-[14px] leading-5 font-semibold text-nv-ink">{valor}</span>
        {detalhe && <span className="text-[12px] text-nv-muted">{detalhe}</span>}
      </div>
    </div>
  );
}

/** Etapas deste contrato por responsável (só leitura; a troca de responsável continua em "Acompanhamento e delegação"). */
/** Janela flutuante: fecha com Esc, clique fora ou no X; o fundo da página não rola enquanto ela está aberta. */
function Janela({ titulo, aoFechar, children }: { titulo: string; aoFechar: () => void; children: ReactNode }) {
  useEffect(() => {
    // Com o painel de uma etapa (<dialog>) aberto por cima, o Esc é dele.
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("dialog[open]") && aoFechar();
    document.addEventListener("keydown", tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", tecla); document.body.style.overflow = antes; };
  }, [aoFechar]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div role="dialog" aria-modal="true" aria-label={titulo} className="flex max-h-full w-full max-w-[1100px] flex-col overflow-hidden rounded-xl border border-nv-line bg-white shadow-xl">
        <div className="flex shrink-0 items-center gap-3 border-b border-nv-line px-[18px] py-3">
          <Users size={16} className="text-nv-primary" aria-hidden="true" />
          <h2 className="flex-1 text-[15px] font-semibold text-nv-ink">{titulo}</h2>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="cursor-pointer rounded-md border border-nv-btn-line bg-white px-3 py-1 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">Fechar</button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">{children}</div>
      </div>
    </div>
  );
}

function Cronograma({ carregando = false, semVisiveis, etapas, aoConcluir, abrir, ocupado }: { carregando?: boolean; semVisiveis?: string; etapas: EtapaAdm[]; aoConcluir: (id: string, observacao?: string) => void; abrir: (id: string) => void; ocupado: boolean }) {
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const abertas = etapas.filter((e) => !e.concluida).sort((a, b) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999"));
  const feitas = etapas.filter((e) => e.concluida).sort((a, b) => (b.prazo ?? "").localeCompare(a.prazo ?? ""));
  const nomes = [...new Set(abertas.map((e) => e.funcionario))];
  if (carregando) return <p className="px-[18px] py-[13px] text-[12px] text-nv-muted">Carregando etapas…</p>;
  if (etapas.length === 0) return <p className="px-[18px] py-[13px] text-[12px] text-nv-muted">{semVisiveis ?? "Ainda não há etapas para este contrato. Elas aparecem depois de montar o acompanhamento."}</p>;
  return (
    <>
      <div className="grid gap-3 px-[18px] py-[14px] md:grid-cols-2">
        {nomes.length === 0 && <p className="text-[13px] text-nv-muted">Nenhuma etapa em aberto.</p>}
        {nomes.map((n) => {
          const dele = abertas.filter((e) => e.funcionario === n);
          return (
            <section key={n} aria-label={`Etapas de ${n}`} className="flex flex-col gap-2 rounded-[8px] border border-nv-line bg-nv-panel p-3">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-nv-ink">
                <User size={14} aria-hidden="true" />
                {n}
                <span className="ml-auto text-[11px] font-medium text-nv-muted">{`${dele.length} em aberto${dele.some((e) => atrasada(e.prazo, e.concluida)) ? " · com atraso" : ""}`}</span>
              </h3>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {dele.slice(0, 3).map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-2 text-[12px] text-nv-ink">
                    <span className="font-medium">{e.etapa}</span>
                    <span className="text-nv-muted">{formatarData(e.prazo)}</span>
                    {atrasada(e.prazo, e.concluida) && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-nv-rej-bg px-2 py-[1px] text-[11px] font-semibold text-nv-rej-fg">
                        <TriangleAlert size={11} aria-hidden="true" />
                        {rotuloAtraso(diasDeAtraso(e.prazo, e.concluida))}
                      </span>
                    )}
                    <button type="button" onClick={() => abrir(e.id)} aria-label={`Abrir etapa ${e.etapa}`} className={BOTAO.linkPequeno}>Abrir</button>
                    {confirmar === e.id ? (
                      <PainelObservacao confirmar={`Confirmar: concluir em nome de ${n}`} ocupado={ocupado} aoConfirmar={(obs) => { setConfirmar(null); aoConcluir(e.id, obs); }} aoCancelar={() => setConfirmar(null)} />
                    ) : (
                      <button type="button" disabled={ocupado} onClick={() => setConfirmar(e.id)} className="rounded-[6px] border border-nv-btn-line bg-white px-2 py-[2px] text-[11px] font-semibold text-nv-btn-ink hover:bg-nv-step-off disabled:opacity-50">{`Concluir em nome de ${n}`}</button>
                    )}
                  </li>
                ))}
                {dele.length > 3 && <li className="text-[11px] text-nv-muted">{`e mais ${dele.length - 3}`}</li>}
              </ul>
            </section>
          );
        })}
      </div>
      <div className="border-t border-nv-line px-[18px] py-[12px]">
        <h3 className="flex items-center gap-2 text-[13px] font-semibold text-nv-ink">
          <CheckCircle2 size={14} className="text-nv-ok-fg" aria-hidden="true" />
          {`Já concluídas · ${feitas.length}`}
        </h3>
        {feitas.length === 0 ? (
          <p className="pt-1 text-[12px] text-nv-muted">Nenhuma etapa concluída ainda.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0 pt-2">
            {feitas.slice(0, 5).map((e) => (
              <li key={e.id} className="text-[12px] text-nv-ink">
                {`${e.etapa} · prazo ${formatarData(e.prazo)} · ${e.funcionario} `}
                <button type="button" onClick={() => abrir(e.id)} aria-label={`Abrir etapa ${e.etapa}`} className={BOTAO.linkPequeno}>Abrir</button>
                <span className="block text-[11px] text-nv-muted">
                  {e.concluidaEm
                    ? e.concluidaPor === "adm"
                      ? `Concluída em ${dataCurta(e.concluidaEm)} pela administradora, em nome de ${e.emNomeDe ?? e.funcionario}`
                      : `Concluída em ${dataCurta(e.concluidaEm)} por ${e.funcionario}`
                    : "Concluída (data não registrada)"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/** Tudo de um contrato em um lugar: elaboração, formalização e gestão operacional (pedido do usuário, 16/12/2026). */
export function DetalheContrato() {
  const { codigo } = useParams();
  const [versao, setVersao] = useState(0);
  const { contrato: c, erro } = useContrato(codigo, versao);
  // Vindo de um aviso (?etapa=...), a janela das etapas já abre para mostrar a etapa.
  const [janelaEtapas, setJanelaEtapas] = useState(() => new URLSearchParams(window.location.search).has("etapa"));
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ tom: "ok" | "erro"; texto: string } | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const ir = useNavigate();
  const [confirmarArquivo, setConfirmarArquivo] = useState(false);
  const [etapaAberta, setEtapaAberta] = useState<string | null>(null);
  const { dados: acomp, erro: erroAcomp } = useDados<{ gerado?: boolean; etapas: EtapaApi[]; arquivadas?: EtapaApi[]; funcionarios: { id: string; nome: string }[] }>(codigo ? `/adm/contratos/${encodeURIComponent(codigo)}/acompanhamento` : null, versao);
  const recebidos = useDados<{ codigos: string[] }>("/adm/assinaturas-recebidas", versao).dados?.codigos;
  if (!c) return <Carregando erro={erro} />;
  const arquivada = acomp?.arquivadas?.find((e) => e.id === etapaAberta);
  const aberta = acomp?.etapas.find((e) => e.id === etapaAberta) ?? arquivada;
  const importado = c.origem === "importado";
  // D-114: repetição de recorrente só entra nas listas e contagens 3 dias antes do prazo; o quadro das recorrentes (Delegação) mostra todas.
  const etapas: EtapaAdm[] = (acomp?.etapas ?? []).filter((e) => e.visivel !== false).map((e) => ({ id: e.id, etapa: e.nome, prazo: e.prazo, concluida: e.concluida, funcionario: e.responsavel?.nome ?? "Sem responsável", concluidaEm: e.concluidaEm, concluidaPor: e.concluidaPor, emNomeDe: e.emNomeDe }));
  const agir = async (acao: () => Promise<void>, ok: string) => {
    setAviso(null);
    setOcupado(true);
    try {
      await acao();
      setAviso({ tom: "ok", texto: ok });
      setVersao((v) => v + 1);
    } catch (e) {
      setAviso({ tom: "erro", texto: (e as ErroApi).message });
    } finally {
      setOcupado(false);
    }
  };
  const concluir = (id: string, observacao?: string) => void agir(() => chamar(`/adm/etapas/${encodeURIComponent(id)}/concluir`, { metodo: "POST", ...(observacao ? { corpo: { observacao } } : {}) }), "Etapa concluída em nome do responsável.");
  const abrirPdf = () =>
    void agir(async () => {
      const r = await chamar<{ url: string }>(`/adm/contratos/${encodeURIComponent(c.codigo)}/assinado`);
      window.open(r.url, "_blank", "noopener,noreferrer");
    }, "PDF aberto em outra aba (o link vale 5 minutos).");
  const trocarPdf = (f: File | undefined) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".pdf")) return setAviso({ tom: "erro", texto: "Anexe o contrato em PDF." });
    if (f.size > 20 * 1024 * 1024) return setAviso({ tom: "erro", texto: "O arquivo passa de 20 MB." });
    void agir(() => chamar(`/adm/importacoes/${encodeURIComponent(c.codigo)}/pdf`, { metodo: "PUT", bruto: f }), "PDF guardado.");
  };
  const emAberto = etapas.filter((e) => !e.concluida);
  const atrasadas = emAberto.filter((e) => atrasada(e.prazo, e.concluida));
  const proxima = [...emAberto].sort((a, b) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999"))[0];
  const estado = estadoGeral(c, recebidos);
  // Sem etapa visível não quer dizer sem etapa: pode haver repetições futuras (D-114) ou acompanhamento já montado.
  const programadas = (acomp?.etapas ?? []).filter((e) => e.visivel === false && !e.concluida).sort((a, b) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999"));
  const vazio = programadas[0]
    ? { texto: `${programadas.length} etapa${programadas.length === 1 ? " programada" : "s programadas"}`, proxima: `${programadas[0].nome} em ${formatarData(programadas[0].prazo)}` }
    : acomp?.gerado
      ? { texto: "Sem etapas ainda", proxima: "acrescentar as etapas em Etapas e delegação" }
      : undefined;

  const aprovadas = c.clausulas.filter((x) => x.estado === "Aprovada").length;

  return (
    <Pagina>
      <Link to="/contratos" className="inline-flex w-fit items-center gap-2 text-[12px] font-semibold text-nv-link">
        <ArrowLeft size={14} aria-hidden="true" /> Voltar para contratos
      </Link>
      <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-[260px] flex-col gap-[5px]">
          <p className="text-[10px] leading-[14px] font-bold tracking-[1.45px] text-nv-primary">{c.codigo}</p>
          <h1 className="text-[30px] leading-[42px] font-semibold text-nv-ink">{c.titulo}</h1>
          <p className="text-[14px] leading-5 text-nv-muted">
            {c.empresa} · Responsável: {c.responsavel}
          </p>
        </div>
        <Status tom={estado.tom}>{estado.rotulo}</Status>
        <BotaoCalendario caminho={`/adm/calendario.ics?contrato=${encodeURIComponent(c.codigo)}`} nome={`prazos-${c.codigo}.ics`} rotulo="Prazos no calendário" />
        {c.elaboracao !== "Arquivada" && !confirmarArquivo && (
          <Botao variante="secundario" onClick={() => setConfirmarArquivo(true)} desabilitado={ocupado}>
            <Archive size={14} className="mr-2" aria-hidden="true" />
            Arquivar contrato
          </Botao>
        )}
      </div>
      {confirmarArquivo && (
        <div role="alertdialog" aria-label="Confirmar arquivamento" className="flex flex-wrap items-center gap-3 rounded-[8px] border border-nv-line bg-nv-pend-bg px-4 py-3 text-[13px] text-nv-pend-fg">
          <span className="flex-1">Arquivar este contrato? Ele sai do andamento, mas nada é apagado: o registro e o histórico ficam guardados.</span>
          <Botao desabilitado={ocupado} onClick={() => void agir(async () => { await chamar(`/contratos/${encodeURIComponent(c.codigo)}/arquivar`, { metodo: "POST" }); ir("/contratos"); }, "Contrato arquivado.")}>Sim, arquivar</Botao>
          <Botao variante="secundario" onClick={() => setConfirmarArquivo(false)}>Cancelar</Botao>
        </div>
      )}

      <LinhaDoTempo fases={fasesDoContrato(c, !!recebidos?.includes(c.codigo), etapas, atrasadas.length, !acomp && !erroAcomp, vazio)} />

      <div className="flex flex-wrap gap-3">
        <Cartao icone={FileText} rotulo="SITUAÇÃO" valor={estado.rotulo} detalhe={importado ? `Assinado em ${formatarData(c.assinadoEm ?? null)}` : c.assinatura ? `Assinaturas: ${signatarios(c)}` : undefined} />
        <Cartao
          icone={CalendarClock}
          rotulo="PRÓXIMA ETAPA"
          valor={proxima ? proxima.etapa : !acomp && !erroAcomp ? "Carregando…" : "Sem etapa em aberto"}
          detalhe={proxima ? `${formatarData(proxima.prazo)} · ${proxima.funcionario}` : undefined}
        />
        <Cartao
          icone={!acomp && !erroAcomp ? CalendarClock : atrasadas.length > 0 ? TriangleAlert : CheckCircle2}
          classe={!acomp && !erroAcomp ? undefined : atrasadas.length > 0 ? "bg-nv-rej-bg text-nv-rej-fg" : "bg-nv-ok-bg text-nv-ok-fg"}
          rotulo="ETAPAS EM ABERTO"
          valor={!acomp && !erroAcomp ? "…" : `${emAberto.length}`}
          detalhe={!acomp && !erroAcomp ? undefined : atrasadas.length > 0 ? `${atrasadas.length} atrasada${atrasadas.length === 1 ? "" : "s"}` : "Nenhuma atrasada"}
        />
      </div>

      <div role="status" aria-live="polite" className="empty:hidden">
        {aviso && <p className={`rounded-[7px] px-3 py-2 text-[12px] ${aviso.tom === "ok" ? "bg-nv-ok-bg font-semibold text-nv-ok-fg" : "bg-nv-rej-bg text-nv-rej-fg"}`}>{aviso.texto}</p>}
      </div>

      {importado && (
        <Bloco icone={FileUp} titulo="Contrato assinado (arquivo subido)">
          <Linha rotulo="Origem">Arquivo assinado subido pela administradora; sem elaboração nem envio na plataforma</Linha>
          {c.codigoReferencia && <Linha rotulo="Código do contrato">{c.codigoReferencia}</Linha>}
          <Linha rotulo="Assinado em">{formatarData(c.assinadoEm ?? null)}</Linha>
          <Linha rotulo="Vigência">{!c.vigenciaInicio && c.vigenciaAte ? `até ${formatarData(c.vigenciaAte)}` : `${formatarData(c.vigenciaInicio ?? null)} a ${formatarData(c.vigenciaAte ?? null)}`}</Linha>
          <PerfilNovaleImportado codigo={c.codigo} />
          <div className="flex flex-wrap items-center gap-2 px-[18px] py-[12px]">
            <input ref={entrada} type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => { trocarPdf(e.target.files?.[0]); e.target.value = ""; }} />
            <Botao onClick={abrirPdf} desabilitado={ocupado}>Abrir PDF assinado</Botao>
            <Botao variante="secundario" onClick={() => entrada.current?.click()} desabilitado={ocupado}>Anexar ou trocar PDF</Botao>
            <span className="text-[11px] text-nv-muted">Área privada: só a administradora abre. O link vale 5 minutos.</span>
          </div>
        </Bloco>
      )}

      <Bloco icone={Users} titulo="Acompanhamento e delegação">
        <div className="flex flex-wrap items-center gap-3 px-[18px] py-[14px]">
          <Botao onClick={() => setJanelaEtapas(true)}>Etapas e delegação</Botao>
          <span className="text-[12px] text-nv-muted">
            {!acomp && !erroAcomp ? "Carregando etapas…" : etapas.length === 0 ? (programadas.length > 0 ? `${vazio!.texto} · próxima: ${vazio!.proxima}` : "Ainda sem etapas. Abra para acrescentar as etapas recorrentes.") : `${etapas.filter((e) => !e.concluida).length} em aberto · ${etapas.filter((e) => e.concluida).length} concluídas`}
          </span>
        </div>
      </Bloco>
      {janelaEtapas && (
        <Janela titulo={`Etapas e delegação · ${c.codigo}`} aoFechar={() => setJanelaEtapas(false)}>
          <Delegacao codigo={c.codigo} vigenciaAte={c.vigenciaAte} aoMudar={() => setVersao((v) => v + 1)} abrir={setEtapaAberta} revisao={versao} />
          <div className="border-t border-nv-line">
            <p className="px-[18px] pt-[14px] text-[11px] font-bold tracking-[1.2px] text-nv-muted">POR RESPONSÁVEL</p>
            <Cronograma carregando={!acomp && !erroAcomp} semVisiveis={programadas.length > 0 ? "Nenhuma etapa para agora. As repetições aparecem aqui 3 dias antes do prazo." : acomp?.gerado ? "Ainda não há etapas para este contrato." : undefined} etapas={etapas} aoConcluir={concluir} abrir={setEtapaAberta} ocupado={ocupado} />
          </div>
          {aberta && (
            <PainelEtapa key={aberta.id} etapa={aberta} arquivada={!!arquivada} funcionarios={acomp!.funcionarios} versao={versao}
              aoMudar={() => setVersao((v) => v + 1)} aoFechar={() => setEtapaAberta(null)} />
          )}
        </Janela>
      )}

      {!importado && (
        <>
      <Bloco icone={Send} titulo="Envio e assinatura">
        <EnvioAssinatura codigo={c.codigo} />
      </Bloco>

      <Bloco
        icone={FileText}
        titulo="Elaboração"
        acao={<Botao variante="secundario" para={`/elaboracao/contrato/${c.codigo}`}>{c.elaboracao === "Aprovada internamente" ? "Ver elaboração" : "Retomar elaboração"}</Botao>}
      >
        <Linha rotulo="Situação"><ChipElaboracao c={c} /></Linha>
        <Linha rotulo="Cláusulas aprovadas">{c.clausulas.length === 0 ? "Nenhuma cláusula ainda" : `${aprovadas} de ${c.clausulas.length}`}</Linha>
        <Linha rotulo="Criado em">{c.criadoEm}</Linha>
        <Linha rotulo="Última atualização">{c.atualizadoEm}</Linha>
      </Bloco>
        </>
      )}
    </Pagina>
  );
}
