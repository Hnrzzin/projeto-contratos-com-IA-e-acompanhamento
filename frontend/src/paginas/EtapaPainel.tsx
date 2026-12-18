import { Archive, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { chamar, ErroApi, useDados } from "../api/backend";

/** Painel de uma etapa (editar, arquivar, observar, histórico) e formulário de etapa nova. Só a administradora chega aqui. */
export type EtapaPainelDados = {
  id: string; nome: string; moduloNumero: number; moduloNome: string; tipo: "interna" | "externa"; recorrencia: "nenhuma" | "mensal" | "semanal";
  prazo: string | null; concluida: boolean; responsavel: { id: string; nome: string } | null;
};
type Pessoa = { id: string; nome: string };
type Registro = {
  historico: { quando: string; autor: string; acao: string; campo: string | null; anterior: string | null; novo: string | null; motivo: string | null }[];
  observacoes: { quando: string; autor: string; texto: string }[];
};

const campo = "rounded-[6px] border border-nv-btn-line bg-white px-2 py-1 text-[13px] font-normal text-nv-ink";
const rotulo = "flex flex-col gap-1 text-[12px] font-semibold text-nv-muted";
const botao = "rounded-[7px] bg-nv-primary px-3 py-[6px] text-[12px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50";
const botao2 = "rounded-[7px] border border-nv-btn-line bg-white px-3 py-[6px] text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off disabled:cursor-not-allowed disabled:opacity-50";
const titulo = "text-[11px] font-bold tracking-[1.2px] text-nv-muted";

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const valor = (v: string | null) => (v === null ? "vazio" : /^\d{4}-\d\d-\d\d$/.test(v) ? v.split("-").reverse().join("/") : v);
const CAMPOS: Record<string, string> = { nome: "Nome", prazo: "Prazo", tipo: "Tipo", responsavel: "Responsável" };
const frase = (h: Registro["historico"][number]) =>
  h.acao === "criacao" ? `Etapa criada: ${h.novo}` : h.acao === "arquivamento" ? "Etapa arquivada" : h.acao === "recuperacao" ? "Etapa recuperada" : `${CAMPOS[h.campo ?? ""] ?? h.campo}: ${valor(h.anterior)} → ${valor(h.novo)}`;

/** Uma ação por vez: o botão fica desligado até o servidor responder. */
function useAcao(aoMudar: () => void) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const agir = async (f: () => Promise<unknown>, depois?: () => void) => {
    setOcupado(true);
    setErro("");
    try {
      await f();
      depois?.();
      aoMudar();
    } catch (e) {
      setErro((e as ErroApi).message);
    } finally {
      setOcupado(false);
    }
  };
  const bloco = erro && <p role="alert" className="rounded-[7px] bg-nv-rej-bg px-3 py-2 text-[12px] text-nv-rej-fg">{erro}</p>;
  return { ocupado, agir, bloco };
}

export function PainelEtapa({ etapa: e, arquivada, funcionarios, versao, aoMudar, aoFechar }: {
  etapa: EtapaPainelDados; arquivada: boolean; funcionarios: Pessoa[]; versao: number; aoMudar: () => void; aoFechar: () => void;
}) {
  const janela = useRef<HTMLDialogElement>(null);
  useEffect(() => janela.current?.showModal(), []);
  const [recarga, setRecarga] = useState(0);
  const base = `/adm/etapas/${encodeURIComponent(e.id)}`;
  const { dados: registro, erro } = useDados<Registro>(`${base}/registro`, versao + recarga);
  const { ocupado, agir, bloco } = useAcao(() => { setRecarga((n) => n + 1); aoMudar(); });
  const [nome, setNome] = useState(e.nome);
  const [prazo, setPrazo] = useState(e.prazo ?? "");
  const [tipo, setTipo] = useState(e.tipo);
  const [resp, setResp] = useState(e.responsavel?.id ?? "");
  const [motivo, setMotivo] = useState("");
  const [obs, setObs] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const pontual = e.recorrencia === "nenhuma";
  const editavel = pontual && !e.concluida && !arquivada;
  const alterado = {
    ...(nome.trim() !== e.nome && { nome: nome.trim() }),
    ...(prazo !== (e.prazo ?? "") && { prazo }),
    ...(tipo !== e.tipo && { tipo }),
    ...(resp !== (e.responsavel?.id ?? "") && { funcionarioId: resp || null }),
  };
  const corpoMotivo = motivo.trim() ? { motivo: motivo.trim() } : {};
  const limparMotivo = () => { setMotivo(""); setConfirmar(false); };
  const podeSalvar = !!nome.trim() && !(e.prazo && !prazo) && Object.keys(alterado).length > 0;
  const salvar = () => void agir(() => chamar(base, { metodo: "PUT", corpo: { ...alterado, ...corpoMotivo } }), limparMotivo);

  return (
    <dialog ref={janela} onClose={aoFechar} aria-label={`Etapa ${e.nome}`}
      className="m-auto max-h-[90vh] w-[min(640px,94vw)] overflow-auto rounded-xl border border-nv-line bg-white p-0 shadow-xl backdrop:bg-black/40">
      <div className="flex items-start gap-3 border-b border-nv-line px-[18px] py-3">
        <div className="flex-1">
          <h2 className="text-[15px] font-semibold text-nv-ink">{e.nome}</h2>
          <p className="text-[11px] text-nv-muted">{`${e.moduloNome}${arquivada ? " · arquivada" : e.concluida ? " · concluída" : ""}`}</p>
        </div>
        <button type="button" onClick={() => janela.current?.close()} className={botao2}>Fechar</button>
      </div>

      <div className="flex flex-col gap-3 px-[18px] py-[14px]">
        {!pontual && <p className="text-[12px] text-nv-muted">Etapa recorrente: nome, dia e tipo são alterados no quadro de etapas recorrentes.</p>}
        {pontual && e.concluida && !arquivada && <p className="text-[12px] text-nv-muted">Etapa concluída não pode ser editada.</p>}
        {editavel && (
          <form className="flex flex-col gap-3" onSubmit={(x) => { x.preventDefault(); if (podeSalvar && !ocupado) salvar(); }}>
            <label className={rotulo}>Nome<input className={campo} value={nome} maxLength={160} required onChange={(x) => setNome(x.target.value)} /></label>
            <div className="flex flex-wrap gap-3">
              <label className={rotulo}>Prazo<input type="date" className={campo} value={prazo} onChange={(x) => setPrazo(x.target.value)} /></label>
              <label className={rotulo}>Tipo
                <select className={campo} value={tipo} onChange={(x) => setTipo(x.target.value as typeof tipo)}>
                  <option value="interna">Interna</option>
                  <option value="externa">Externa (cobrar)</option>
                </select>
              </label>
              <label className={`${rotulo} min-w-[180px] flex-1`}>Responsável
                <select className={campo} value={resp} onChange={(x) => setResp(x.target.value)}>
                  <option value="">Sem responsável</option>
                  {funcionarios.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                </select>
              </label>
            </div>
          </form>
        )}
        {(pontual || arquivada) && (
          <label className={rotulo}>Motivo (opcional, fica no histórico)<input className={campo} value={motivo} maxLength={300} onChange={(x) => setMotivo(x.target.value)} /></label>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {editavel && (
            <button type="button" className={botao} disabled={ocupado || !podeSalvar} onClick={salvar}>Salvar alterações</button>
          )}
          {arquivada && <button type="button" className={botao} disabled={ocupado} onClick={() => void agir(() => chamar(`${base}/recuperar`, { metodo: "POST", corpo: corpoMotivo }), limparMotivo)}>Recuperar etapa</button>}
          {pontual && !arquivada && (confirmar ? (
            <span role="alertdialog" aria-label="Confirmar arquivamento da etapa" className="flex flex-wrap items-center gap-2 text-[12px] text-nv-ink">
              <span>Ela sai das listas e dos avisos. Nada é apagado e dá para recuperar.</span>
              <button type="button" disabled={ocupado} onClick={() => void agir(() => chamar(`${base}/arquivar`, { metodo: "POST", corpo: corpoMotivo }), limparMotivo)} className="rounded-[7px] bg-nv-rej-fg px-3 py-[6px] text-[12px] font-semibold text-white disabled:opacity-50">Sim, arquivar</button>
              <button type="button" onClick={() => setConfirmar(false)} className={botao2}>Cancelar</button>
            </span>
          ) : (
            <button type="button" disabled={ocupado} onClick={() => setConfirmar(true)} className="inline-flex items-center gap-1 rounded-[7px] border border-nv-btn-line bg-white px-3 py-[6px] text-[12px] font-semibold text-nv-rej-fg hover:bg-nv-step-off disabled:opacity-50">
              <Archive size={13} aria-hidden="true" />
              Excluir (arquivar)
            </button>
          ))}
        </div>
        {bloco}
      </div>

      <section aria-label="Observações da etapa" className="flex flex-col gap-2 border-t border-nv-line px-[18px] py-[14px]">
        <h3 className={titulo}>OBSERVAÇÕES DA ADMINISTRADORA</h3>
        <p className="text-[11px] text-nv-muted">Só a administradora vê. Depois de registrada, não é editada nem apagada.</p>
        {!arquivada && (
          <form className="flex flex-col gap-2" onSubmit={(x) => { x.preventDefault(); void agir(() => chamar(`${base}/observacoes`, { metodo: "POST", corpo: { texto: obs.trim() } }), () => setObs("")); }}>
            <label className={rotulo}>Nova observação<textarea className={campo} rows={3} maxLength={1000} value={obs} onChange={(x) => setObs(x.target.value)} /></label>
            <button type="submit" className={`${botao} w-fit`} disabled={ocupado || !obs.trim()}>Registrar observação</button>
          </form>
        )}
        {registro && registro.observacoes.length === 0 && <p className="text-[12px] text-nv-muted">Nenhuma observação.</p>}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {registro?.observacoes.map((o) => (
            <li key={o.quando} className="rounded-[7px] bg-nv-panel px-3 py-2">
              <p className="text-[13px] whitespace-pre-wrap text-nv-ink">{o.texto}</p>
              <p className="text-[11px] text-nv-muted">{`${o.autor} · ${quando(o.quando)}`}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Histórico da etapa" className="flex flex-col gap-2 border-t border-nv-line px-[18px] py-[14px]">
        <h3 className={titulo}>HISTÓRICO DE ALTERAÇÕES</h3>
        {!registro && <p role={erro ? "alert" : "status"} className="text-[12px] text-nv-muted">{erro ? erro.message : "Carregando…"}</p>}
        {registro && registro.historico.length === 0 && <p className="text-[12px] text-nv-muted">Nenhuma alteração registrada.</p>}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {registro?.historico.map((h, i) => (
            <li key={i} className="text-[12px] text-nv-ink">
              {frase(h)}
              <span className="block text-[11px] text-nv-muted">{`${h.autor} · ${quando(h.quando)}${h.motivo ? ` · motivo: ${h.motivo}` : ""}`}</span>
            </li>
          ))}
        </ul>
      </section>
    </dialog>
  );
}

export function NovaEtapa({ codigo, modulos, funcionarios, aoMudar }: { codigo: string; modulos: { id: string; numero: number; nome: string }[]; funcionarios: Pessoa[]; aoMudar: () => void }) {
  const [aberto, setAberto] = useState(false);
  const vazio = { nome: "", prazo: "", tipo: "interna", moduloId: "", funcionarioId: "" };
  const [f, setF] = useState(vazio);
  const { ocupado, agir, bloco } = useAcao(aoMudar);
  const mudar = (p: Partial<typeof vazio>) => setF((x) => ({ ...x, ...p }));
  if (!aberto)
    return (
      <div className="border-t border-nv-line px-[18px] py-[14px]">
        <button type="button" onClick={() => setAberto(true)} className={`${botao2} inline-flex items-center gap-2`}>
          <Plus size={14} aria-hidden="true" />
          Adicionar etapa
        </button>
      </div>
    );
  return (
    <form aria-label="Adicionar etapa" className="flex flex-col gap-3 border-t border-nv-line px-[18px] py-[14px]"
      onSubmit={(x) => { x.preventDefault(); void agir(() => chamar(`/adm/contratos/${encodeURIComponent(codigo)}/etapas`, { metodo: "POST", corpo: f }), () => { setF(vazio); setAberto(false); }); }}>
      <p className={titulo}>NOVA ETAPA</p>
      <div className="flex flex-wrap gap-3">
        <label className={`${rotulo} min-w-[220px] flex-1`}>Nome<input className={campo} value={f.nome} maxLength={160} required onChange={(x) => mudar({ nome: x.target.value })} /></label>
        <label className={rotulo}>Prazo<input type="date" className={campo} value={f.prazo} required onChange={(x) => mudar({ prazo: x.target.value })} /></label>
        <label className={rotulo}>Tipo
          <select className={campo} value={f.tipo} onChange={(x) => mudar({ tipo: x.target.value })}>
            <option value="interna">Interna</option>
            <option value="externa">Externa (cobrar)</option>
          </select>
        </label>
        <label className={rotulo}>Módulo
          <select className={campo} value={f.moduloId} onChange={(x) => mudar({ moduloId: x.target.value })}>
            <option value="">Etapas do contrato</option>
            {modulos.filter((m) => m.nome !== "Etapas do contrato").map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
        </label>
        <label className={rotulo}>Responsável
          <select className={campo} value={f.funcionarioId} onChange={(x) => mudar({ funcionarioId: x.target.value })}>
            <option value="">Sem responsável</option>
            {funcionarios.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={botao} disabled={ocupado || !f.nome.trim() || !f.prazo}>Adicionar</button>
        <button type="button" className={botao2} onClick={() => setAberto(false)}>Cancelar</button>
      </div>
      {bloco}
    </form>
  );
}
