import { useEffect, useState, type DragEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { chamar, ErroApi, useDados } from "../api/backend";
import { Etiqueta } from "../componentes/ui";

type Etapa = {
  id: string; moduloNumero: number; moduloNome: string; nome: string; tipo: "interna" | "externa"; recorrencia: "nenhuma" | "mensal" | "semanal";
  serieId: string | null; prazo: string | null; concluida: boolean; responsavel: { id: string; nome: string } | null; ultimaCobranca: string | null;
};
type Dados = { assinadoRecebido: boolean; confirmadaEm: string | null; gerado: boolean; funcionarios: { id: string; nome: string }[]; etapas: Etapa[] };
type Cartao = { chave: string; etapa: Etapa; total: number; abertas: number; ids: string[] };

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

function Quadro({ titulo, dica, lista, funcionarios, mover, cobrar, destaque }: {
  destaque: string | null; titulo: string; dica: string; lista: Cartao[]; funcionarios: { id: string; nome: string }[];
  mover: (etapaId: string, funcionarioId: string | null) => void; cobrar: (etapaId: string) => void;
}) {
  const colunas: { id: string | null; nome: string }[] = [{ id: null, nome: "Sem responsável" }, ...funcionarios];
  // Responsável só com nome (contrato importado, sem usuário) vem com id vazio: fica em "Sem responsável" e o nome aparece no cartão.
  const idDe = (e: Etapa) => e.responsavel?.id || null;
  const soltar = (e: DragEvent, id: string | null) => {
    e.preventDefault();
    const etapa = e.dataTransfer.getData("text/plain");
    if (etapa) mover(etapa, id);
  };
  return (
    <div className="flex flex-col gap-2 border-t border-nv-line px-[18px] py-[14px] first:border-t-0">
      <p className="text-[11px] font-bold tracking-[1.2px] text-nv-muted">{`${titulo.toUpperCase()} · ${lista.length}`}</p>
      <p className="text-[12px] text-nv-muted">{dica}</p>
      {lista.length === 0 ? (
        <p className="text-[12px] text-nv-muted">Nenhuma etapa neste grupo.</p>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-1">
          {colunas.map((col) => (
            <div key={col.id ?? "nenhum"} onDragOver={(e) => e.preventDefault()} onDrop={(e) => soltar(e, col.id)} aria-label={`${titulo}: ${col.nome}`}
              className="flex min-h-[90px] w-[230px] shrink-0 flex-col gap-2 rounded-[8px] border border-nv-line bg-nv-panel p-2">
              <p className="text-[12px] font-semibold text-nv-ink">{col.nome}</p>
              {lista.filter((c) => idDe(c.etapa) === col.id).map((c) => (
                <div key={c.chave} id={`cartao-${c.etapa.id}`} data-destaque={destaque && c.ids.includes(destaque) ? "sim" : undefined} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", c.etapa.id)}
                  className={`flex cursor-grab flex-col gap-1 rounded-[7px] border bg-white p-2 active:cursor-grabbing ${destaque && c.ids.includes(destaque) ? "border-nv-primary ring-2 ring-nv-primary" : "border-nv-line"}`}>
                  {destaque && c.ids.includes(destaque) && <span className="w-fit rounded-full bg-nv-tint px-2 py-[2px] text-[11px] font-semibold text-nv-primary">Etapa do aviso</span>}
                  <p className="text-[12px] font-semibold text-nv-ink">{c.etapa.serieId ? c.etapa.nome.replace(/ — \d\d\/\d{4}$/, "") : c.etapa.nome}</p>
                  <p className="text-[11px] text-nv-muted">{`Módulo ${c.etapa.moduloNumero} · ${c.etapa.moduloNome}`}</p>
                  <div className="flex flex-wrap items-center gap-1">
                    <Etiqueta cor={c.etapa.tipo === "externa" ? "envio" : "neutra"}>{c.etapa.tipo === "externa" ? "Externa" : "Interna"}</Etiqueta>
                    {c.etapa.recorrencia !== "nenhuma" && <Etiqueta cor="roxa">{`Repete ${REC[c.etapa.recorrencia]}`}</Etiqueta>}
                  </div>
                  {c.etapa.responsavel && !c.etapa.responsavel.id && <p className="text-[11px] text-nv-muted">{`Responsável informado: ${c.etapa.responsavel.nome} (sem usuário no sistema)`}</p>}
                  <p className="text-[11px] text-nv-muted">
                    {c.etapa.serieId ? `Próxima: ${dia(c.etapa.prazo)} · ${c.abertas} de ${c.total} em aberto` : `Prazo ${dia(c.etapa.prazo)}${c.etapa.concluida ? " · concluída" : ""}`}
                  </p>
                  <select aria-label={`Responsável por ${c.etapa.nome}`} value={idDe(c.etapa) ?? ""} onChange={(e) => mover(c.etapa.id, e.target.value || null)}
                    className="rounded-[6px] border border-nv-btn-line bg-white px-2 py-1 text-[11px] text-nv-ink">
                    <option value="">Sem responsável</option>
                    {funcionarios.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                  </select>
                  {c.etapa.tipo === "externa" && !c.etapa.concluida && (
                    <button type="button" onClick={() => cobrar(c.etapa.id)} className="w-fit text-[11px] font-semibold text-nv-link hover:underline">
                      Registrar cobrança{c.etapa.ultimaCobranca ? ` (última ${new Date(c.etapa.ultimaCobranca).toLocaleDateString("pt-BR")})` : ""}
                    </button>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Acompanhamento e delegação do contrato: só depois das duas assinaturas; etapas internas, externas e recorrentes. */
export function Delegacao({ codigo }: { codigo: string }) {
  const [versao, setVersao] = useState(0);
  const base = `/adm/contratos/${encodeURIComponent(codigo)}`;
  const { dados, erro } = useDados<Dados>(`${base}/acompanhamento`, versao);
  const [falha, setFalha] = useState("");
  const [ocupado, setOcupado] = useState(false);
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
        <p className="text-[13px] text-nv-ink">{`Assinaturas confirmadas em ${new Date(dados.confirmadaEm).toLocaleDateString("pt-BR")}. A IA (simulada) lê o contrato e sugere módulos, etapas, tipo e repetição.`}</p>
        <Botao2 primario desabilitado={ocupado} onClick={() => void agir(() => chamar(`${base}/acompanhamento/gerar`, { metodo: "POST", corpo: {} }))}>Montar acompanhamento</Botao2>
        {erroBloco}
      </div>
    );

  const recorrentes = cartoes(dados.etapas.filter((e) => e.recorrencia !== "nenhuma"));
  const internas = cartoes(dados.etapas.filter((e) => e.recorrencia === "nenhuma" && e.tipo === "interna"));
  const externas = cartoes(dados.etapas.filter((e) => e.recorrencia === "nenhuma" && e.tipo === "externa"));
  const p = { funcionarios: dados.funcionarios, mover, cobrar, destaque };
  return (
    <>
      <p className="px-[18px] pt-3 text-[12px] text-nv-muted">Arraste a etapa para o funcionário, ou escolha no seletor do cartão. Em etapa recorrente, a escolha vale para todas as repetições.</p>
      <Quadro titulo="Etapas internas" dica="A Novale executa." lista={internas} {...p} />
      <Quadro titulo="Etapas externas" dica="Dependem da outra parte; a Novale cobra." lista={externas} {...p} />
      <Quadro titulo="Etapas recorrentes" dica="Repetem até o fim do contrato; cada repetição tem o seu prazo." lista={recorrentes} {...p} />
      {erroBloco}
    </>
  );
}
