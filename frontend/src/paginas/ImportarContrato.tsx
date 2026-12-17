import { FileUp, Plus, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { chamar, ErroApi } from "../api/backend";
import { useContratos } from "../api/contratos";
import { CabecalhoPagina, Pagina } from "../componentes/ui";

/** Cadastro guiado de um contrato que já foi assinado: dados básicos, PDF assinado e cronograma mensal editável. Sem valores. */

type Linha = { nome: string; dia: string; tipo: "interna" | "externa"; responsavel: string };

// Modelo inicial (fluxo mensal do contrato Century); tudo pode ser editado, removido ou acrescentado.
const MODELO: Linha[] = [
  { nome: "Relatório de usuários (envio interno)", dia: "3", tipo: "interna", responsavel: "Guilherme" },
  { nome: "Análise e aprovação do relatório pela contratante", dia: "8", tipo: "externa", responsavel: "Contratante" },
  { nome: "Emissão e envio da nota fiscal", dia: "8", tipo: "interna", responsavel: "Valesca" },
  { nome: "Pagamento pela contratante", dia: "15", tipo: "externa", responsavel: "Contratante" },
];

const MAX_ETAPAS = 20;
const campo = "w-full rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[13px] text-nv-ink";

function proximoMes(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth() + 1, 1)).toISOString().slice(0, 7);
}

function Rotulo({ texto, dica, children }: { texto: string; dica?: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-[12px] font-semibold text-nv-muted">
      {texto}
      {children}
      {dica && <span className="text-[11px] font-normal text-nv-muted">{dica}</span>}
    </label>
  );
}

export function ImportarContrato() {
  const ir = useNavigate();
  const { contratos } = useContratos();
  const empresas = useMemo(() => [...new Set((contratos ?? []).map((c) => c.empresa))].sort(), [contratos]);
  const responsaveis = useMemo(() => ["Guilherme", "Valesca", "Contratante"], []);
  const entrada = useRef<HTMLInputElement>(null);

  const [titulo, setTitulo] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [codigoReferencia, setCodigoReferencia] = useState("");
  const [assinadoEm, setAssinadoEm] = useState("");
  const [vigenciaInicio, setVigenciaInicio] = useState("");
  const [vigenciaFim, setVigenciaFim] = useState("");
  const [iniciarEm, setIniciarEm] = useState(proximoMes());
  const [linhas, setLinhas] = useState<Linha[]>(MODELO);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [falha, setFalha] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [criado, setCriado] = useState<string | null>(null);

  const escolher = (f: File | undefined) => {
    setFalha("");
    if (!f) return setArquivo(null);
    if (!f.name.toLowerCase().endsWith(".pdf")) return setFalha("Anexe o contrato assinado em PDF.");
    if (f.size > 20 * 1024 * 1024) return setFalha("O arquivo passa de 20 MB.");
    setArquivo(f);
  };
  const mudar = (i: number, p: Partial<Linha>) => setLinhas((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const validar = (): string => {
    if (!titulo.trim()) return "Informe o título do contrato.";
    if (!empresa.trim()) return "Informe a empresa contratante.";
    if (!assinadoEm) return "Informe a data de assinatura.";
    if (!vigenciaInicio || !vigenciaFim) return "Informe o início e o fim da vigência.";
    if (vigenciaFim < vigenciaInicio) return "O fim da vigência não pode ser antes do início.";
    if (!iniciarEm) return "Informe o mês em que o cronograma começa.";
    if (iniciarEm > vigenciaFim.slice(0, 7)) return "O cronograma começa depois do fim da vigência.";
    if (!arquivo && !criado) return "Anexe o PDF do contrato assinado.";
    if (linhas.length === 0) return "Deixe ao menos uma etapa no cronograma.";
    for (const [i, l] of linhas.entries()) {
      const n = i + 1;
      if (!l.nome.trim()) return `Escreva o nome da etapa ${n}.`;
      const d = Number(l.dia);
      if (!Number.isInteger(d) || d < 1 || d > 28) return `O dia da etapa ${n} deve ser de 1 a 28.`;
      if (!l.responsavel.trim()) return `Escolha o responsável da etapa ${n}.`;
    }
    return "";
  };

  const enviarPdf = async (codigo: string) => {
    await chamar(`/adm/importacoes/${encodeURIComponent(codigo)}/pdf`, { metodo: "PUT", bruto: arquivo! });
  };

  const salvar = async () => {
    const erro = validar();
    if (erro) return setFalha(erro);
    setFalha("");
    setEnviando(true);
    try {
      let codigo = criado;
      if (!codigo) {
        const r = await chamar<{ codigo: string }>("/adm/importacoes", {
          metodo: "POST",
          corpo: {
            titulo, empresa, codigoReferencia: codigoReferencia || undefined, assinadoEm, vigenciaInicio, vigenciaFim, iniciarEm,
            etapas: linhas.map((l) => ({ nome: l.nome, dia: Number(l.dia), tipo: l.tipo, responsavel: l.responsavel })),
          },
        });
        codigo = r.codigo;
        setCriado(codigo);
      }
      await enviarPdf(codigo);
      ir(`/contratos/${encodeURIComponent(codigo)}`);
    } catch (e) {
      setFalha((e as ErroApi).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Pagina>
      <Link to="/contratos" className="inline-flex w-fit items-center gap-2 text-[12px] font-semibold text-nv-link">← Voltar para contratos</Link>
      <CabecalhoPagina
        trilha="GESTÃO  /  IMPORTAR"
        titulo="Importar contrato existente"
        subtitulo="Para contrato que já foi assinado: guarde o PDF e monte a rotina mensal de acompanhamento. Não peça valores nem dados bancários aqui."
      />

      {criado && (
        <p role="status" className="rounded-[7px] bg-nv-pend-bg px-3 py-2 text-[12px] text-nv-pend-fg">
          {`O contrato ${criado} já foi cadastrado, mas o PDF ainda não foi guardado. Toque em “Guardar PDF” para tentar de novo.`}
        </p>
      )}
      {falha && <p role="alert" className="rounded-[7px] bg-nv-rej-bg px-3 py-2 text-[13px] text-nv-rej-fg">{falha}</p>}

      <form
        onSubmit={(e) => { e.preventDefault(); void salvar(); }}
        className="flex flex-col gap-5"
      >
        <fieldset disabled={!!criado} className="flex flex-col gap-4 rounded-[10px] border border-nv-line bg-white p-[18px]">
          <legend className="px-1 text-[15px] font-semibold text-nv-ink">1. Dados do contrato</legend>
          <div className="flex flex-wrap gap-4">
            <Rotulo texto="Título do contrato *">
              <input className={campo} value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} />
            </Rotulo>
            <Rotulo texto="Empresa contratante *" dica="Escolha uma já usada ou escreva o nome de uma nova.">
              <input className={campo} list="empresas-lista" value={empresa} onChange={(e) => setEmpresa(e.target.value)} maxLength={200} />
              <datalist id="empresas-lista">{empresas.map((e) => <option key={e} value={e} />)}</datalist>
            </Rotulo>
          </div>
          <div className="flex flex-wrap gap-4">
            <Rotulo texto="Código do contrato" dica="Opcional. O número que ele já tem, se houver.">
              <input className={campo} value={codigoReferencia} onChange={(e) => setCodigoReferencia(e.target.value)} maxLength={60} />
            </Rotulo>
            <Rotulo texto="Data de assinatura *">
              <input type="date" className={campo} value={assinadoEm} onChange={(e) => setAssinadoEm(e.target.value)} />
            </Rotulo>
            <Rotulo texto="Início da vigência *">
              <input type="date" className={campo} value={vigenciaInicio} onChange={(e) => setVigenciaInicio(e.target.value)} />
            </Rotulo>
            <Rotulo texto="Fim da vigência *">
              <input type="date" className={campo} value={vigenciaFim} onChange={(e) => setVigenciaFim(e.target.value)} />
            </Rotulo>
          </div>
        </fieldset>

        <section className="flex flex-col gap-3 rounded-[10px] border border-nv-line bg-white p-[18px]" aria-labelledby="pdf-t">
          <h2 id="pdf-t" className="text-[15px] font-semibold text-nv-ink">2. PDF do contrato assinado</h2>
          <p className="text-[12px] text-nv-muted">Fica guardado em área privada, que só a administradora abre. Até 20 MB. Ele não é enviado a nenhuma IA.</p>
          <div className="flex flex-wrap items-center gap-3">
            <input ref={entrada} type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => escolher(e.target.files?.[0])} />
            <button type="button" onClick={() => entrada.current?.click()} className="inline-flex items-center gap-2 rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">
              <FileUp size={14} aria-hidden="true" />
              {arquivo ? "Trocar PDF" : "Escolher PDF"}
            </button>
            <span className="text-[13px] text-nv-ink">{arquivo ? `${arquivo.name} · ${(arquivo.size / 1024 / 1024).toFixed(1)} MB` : "Nenhum arquivo escolhido"}</span>
          </div>
        </section>

        <fieldset disabled={!!criado} className="flex flex-col gap-4 rounded-[10px] border border-nv-line bg-white p-[18px]">
          <legend className="px-1 text-[15px] font-semibold text-nv-ink">3. Rotina mensal de acompanhamento</legend>
          <p className="text-[12px] text-nv-muted">
            Cada etapa se repete todo mês, do mês de início até o fim da vigência. O dia vai de 1 a 28. Interna: a equipe faz. Externa: depende da outra parte (aparece como cobrança).
          </p>
          <Rotulo texto="Começar em (mês)" dica="Sugestão: o próximo mês.">
            <input type="month" className={`${campo} max-w-[220px]`} value={iniciarEm} onChange={(e) => setIniciarEm(e.target.value)} />
          </Rotulo>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {linhas.map((l, i) => (
              <li key={i} className="flex flex-wrap items-end gap-3 rounded-[8px] border border-nv-line bg-nv-panel p-3">
                <Rotulo texto={`Etapa ${i + 1}`}>
                  <input className={campo} value={l.nome} onChange={(e) => mudar(i, { nome: e.target.value })} maxLength={160} />
                </Rotulo>
                <label className="flex w-[90px] flex-col gap-1 text-[12px] font-semibold text-nv-muted">
                  Dia
                  <input type="number" min={1} max={28} className={campo} value={l.dia} onChange={(e) => mudar(i, { dia: e.target.value })} />
                </label>
                <label className="flex w-[150px] flex-col gap-1 text-[12px] font-semibold text-nv-muted">
                  Tipo
                  <select className={campo} value={l.tipo} onChange={(e) => mudar(i, { tipo: e.target.value as Linha["tipo"] })}>
                    <option value="interna">Interna</option>
                    <option value="externa">Externa (cobrar)</option>
                  </select>
                </label>
                <label className="flex w-[170px] flex-col gap-1 text-[12px] font-semibold text-nv-muted">
                  Responsável
                  <input className={campo} list="resp-lista" value={l.responsavel} onChange={(e) => mudar(i, { responsavel: e.target.value })} maxLength={80} />
                </label>
                <button type="button" onClick={() => setLinhas((x) => x.filter((_, j) => j !== i))} aria-label={`Remover a etapa ${i + 1}`} className="inline-flex items-center gap-1 rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-rej-fg hover:bg-nv-step-off">
                  <Trash2 size={14} aria-hidden="true" />
                  Remover
                </button>
              </li>
            ))}
          </ul>
          <datalist id="resp-lista">{responsaveis.map((r) => <option key={r} value={r} />)}</datalist>
          <div>
            <button
              type="button"
              disabled={linhas.length >= MAX_ETAPAS}
              onClick={() => setLinhas((l) => [...l, { nome: "", dia: "10", tipo: "interna", responsavel: "" }])}
              className="inline-flex items-center gap-2 rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off disabled:opacity-50"
            >
              <Plus size={14} aria-hidden="true" />
              Acrescentar etapa
            </button>
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={enviando}
            className="inline-flex items-center gap-2 rounded-[7px] bg-nv-primary px-4 py-[10px] text-[13px] font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {enviando ? "Salvando…" : criado ? "Guardar PDF" : "Cadastrar contrato"}
          </button>
          <Link to="/contratos" className="text-[13px] font-semibold text-nv-link">Cancelar</Link>
        </div>
      </form>
    </Pagina>
  );
}
