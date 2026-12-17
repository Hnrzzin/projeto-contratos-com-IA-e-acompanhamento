import { FileUp, Sparkles } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { chamar, ErroApi } from "../api/backend";
import { useContratos } from "../api/contratos";
import { CabecalhoPagina, Pagina } from "../componentes/ui";

/** Cadastro guiado de um contrato que já foi assinado: dados básicos e PDF assinado. As etapas recorrentes são montadas depois, no detalhe do contrato. Sem valores. */

const campo = "w-full rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[13px] text-nv-ink";

type Sugestao = { titulo?: string; empresa?: string; codigoReferencia?: string; assinadoEm?: string; vigenciaInicio?: string; vigenciaFim?: string; etapas?: { nome: string; dia: number; tipo: "interna" | "externa" }[] };

function Rotulo({ texto, dica, sugerido, children }: { texto: string; dica?: string; sugerido?: boolean; children: React.ReactNode }) {
  return (
    <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-[12px] font-semibold text-nv-muted">
      <span className="flex flex-wrap items-center gap-2">
        {texto}
        {sugerido && <span className="inline-flex items-center gap-1 rounded-full bg-nv-tint px-2 py-[1px] text-[10px] font-semibold text-nv-primary"><Sparkles size={10} aria-hidden="true" />Sugerido pela IA: confira</span>}
      </span>
      {children}
      {dica && <span className="text-[11px] font-normal text-nv-muted">{dica}</span>}
    </label>
  );
}

export function ImportarContrato() {
  const ir = useNavigate();
  const { contratos } = useContratos();
  const empresas = useMemo(() => [...new Set((contratos ?? []).map((c) => c.empresa))].sort(), [contratos]);
  const entrada = useRef<HTMLInputElement>(null);

  const [titulo, setTitulo] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [codigoReferencia, setCodigoReferencia] = useState("");
  const [assinadoEm, setAssinadoEm] = useState("");
  const [vigenciaInicio, setVigenciaInicio] = useState("");
  const [vigenciaFim, setVigenciaFim] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [falha, setFalha] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [criado, setCriado] = useState<string | null>(null);
  const [anonimo, setAnonimo] = useState(false);
  const [sugerindo, setSugerindo] = useState(false);
  const [sugeridos, setSugeridos] = useState<Set<string>>(new Set());
  const [avisoIa, setAvisoIa] = useState("");

  const escolher = (f: File | undefined) => {
    setFalha("");
    if (!f) return setArquivo(null);
    if (!f.name.toLowerCase().endsWith(".pdf")) return setFalha("Anexe o contrato assinado em PDF.");
    if (f.size > 20 * 1024 * 1024) return setFalha("O arquivo passa de 20 MB.");
    setArquivo(f);
  };
  const limpa = (k: string) => setSugeridos((s) => { const n = new Set(s); n.delete(k); return n; });
  const sugerir = async () => {
    if (!arquivo) return;
    setFalha("");
    setAvisoIa("");
    setSugerindo(true);
    try {
      const r = await chamar<Sugestao>("/adm/importacoes/sugestao", { metodo: "POST", bruto: arquivo });
      const novos = new Set<string>();
      if (r.titulo) { setTitulo(r.titulo); novos.add("titulo"); }
      if (r.empresa) { setEmpresa(r.empresa); novos.add("empresa"); }
      if (r.codigoReferencia) { setCodigoReferencia(r.codigoReferencia); novos.add("codigo"); }
      if (r.assinadoEm) { setAssinadoEm(r.assinadoEm); novos.add("assinadoEm"); }
      if (r.vigenciaInicio) { setVigenciaInicio(r.vigenciaInicio); novos.add("vigenciaInicio"); }
      if (r.vigenciaFim) { setVigenciaFim(r.vigenciaFim); novos.add("vigenciaFim"); }
      setSugeridos(novos);
      setAvisoIa(novos.size === 0 ? "A IA não encontrou dados no PDF. Preencha à mão." : "Campos preenchidos pela IA estão marcados. Confira tudo antes de cadastrar. As etapas recorrentes você monta depois, no detalhe do contrato.");
    } catch (e) {
      setFalha((e as ErroApi).message);
    } finally {
      setSugerindo(false);
    }
  };

  const validar = (): string => {
    if (!titulo.trim()) return "Informe o título do contrato.";
    if (!empresa.trim()) return "Informe a empresa contratante.";
    if (!assinadoEm) return "Informe a data de assinatura.";
    if (!vigenciaInicio || !vigenciaFim) return "Informe o início e o fim da vigência.";
    if (vigenciaFim < vigenciaInicio) return "O fim da vigência não pode ser antes do início.";
    if (!arquivo && !criado) return "Anexe o PDF do contrato assinado.";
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
            titulo, empresa, codigoReferencia: codigoReferencia || undefined, assinadoEm, vigenciaInicio, vigenciaFim,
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
        subtitulo="Para contrato que já foi assinado: guarde o PDF assinado e os dados básicos. Depois de cadastrar, as etapas recorrentes de acompanhamento são montadas no detalhe do contrato, igual aos demais contratos assinados. Não peça valores nem dados bancários aqui."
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
            <Rotulo texto="Título do contrato *" sugerido={sugeridos.has("titulo")}>
              <input className={campo} value={titulo} onChange={(e) => { setTitulo(e.target.value); limpa("titulo"); }} maxLength={200} />
            </Rotulo>
            <Rotulo texto="Empresa contratante *" dica="Escolha uma já usada ou escreva o nome de uma nova." sugerido={sugeridos.has("empresa")}>
              <input className={campo} list="empresas-lista" value={empresa} onChange={(e) => { setEmpresa(e.target.value); limpa("empresa"); }} maxLength={200} />
              <datalist id="empresas-lista">{empresas.map((e) => <option key={e} value={e} />)}</datalist>
            </Rotulo>
          </div>
          <div className="flex flex-wrap gap-4">
            <Rotulo texto="Código do contrato" dica="Opcional. O número que ele já tem, se houver." sugerido={sugeridos.has("codigo")}>
              <input className={campo} value={codigoReferencia} onChange={(e) => { setCodigoReferencia(e.target.value); limpa("codigo"); }} maxLength={60} />
            </Rotulo>
            <Rotulo texto="Data de assinatura *" sugerido={sugeridos.has("assinadoEm")}>
              <input type="date" className={campo} value={assinadoEm} onChange={(e) => { setAssinadoEm(e.target.value); limpa("assinadoEm"); }} />
            </Rotulo>
            <Rotulo texto="Início da vigência *" sugerido={sugeridos.has("vigenciaInicio")}>
              <input type="date" className={campo} value={vigenciaInicio} onChange={(e) => { setVigenciaInicio(e.target.value); limpa("vigenciaInicio"); }} />
            </Rotulo>
            <Rotulo texto="Fim da vigência *" sugerido={sugeridos.has("vigenciaFim")}>
              <input type="date" className={campo} value={vigenciaFim} onChange={(e) => { setVigenciaFim(e.target.value); limpa("vigenciaFim"); }} />
            </Rotulo>
          </div>
        </fieldset>

        <section className="flex flex-col gap-3 rounded-[10px] border border-nv-line bg-white p-[18px]" aria-labelledby="pdf-t">
          <h2 id="pdf-t" className="text-[15px] font-semibold text-nv-ink">2. PDF do contrato assinado</h2>
          <p className="text-[12px] text-nv-muted">Fica guardado em área privada, que só a administradora abre. Até 20 MB. Só vai a uma IA se você pedir, na opção abaixo.</p>
          <div className="flex flex-wrap items-center gap-3">
            <input ref={entrada} type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => escolher(e.target.files?.[0])} />
            <button type="button" onClick={() => entrada.current?.click()} className="inline-flex items-center gap-2 rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">
              <FileUp size={14} aria-hidden="true" />
              {arquivo ? "Trocar PDF" : "Escolher PDF"}
            </button>
            <span className="text-[13px] text-nv-ink">{arquivo ? `${arquivo.name} · ${(arquivo.size / 1024 / 1024).toFixed(1)} MB` : "Nenhum arquivo escolhido"}</span>
          </div>
          <div className="flex flex-col gap-2 rounded-[8px] border border-nv-line bg-nv-panel p-3">
            <p className="text-[12px] font-semibold text-nv-ink">Opcional: deixar a IA sugerir os dados</p>
            <p className="text-[12px] text-nv-muted">Ela lê o PDF e propõe título, empresa, código e datas. Nada é salvo: você confere e corrige. IA gratuita, qualidade menor.</p>
            <label className="flex items-start gap-2 text-[12px] text-nv-ink">
              <input type="checkbox" checked={anonimo} onChange={(e) => setAnonimo(e.target.checked)} className="mt-[2px]" />
              Confirmo que este PDF é fictício ou anonimizado. Contrato real não pode ser enviado à IA por enquanto.
            </label>
            <div>
              <button type="button" disabled={!arquivo || !anonimo || sugerindo || !!criado} onClick={() => void sugerir()} className="inline-flex items-center gap-2 rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off disabled:cursor-not-allowed disabled:opacity-50">
                <Sparkles size={14} aria-hidden="true" />
                {sugerindo ? "Lendo o PDF…" : "Preencher com IA"}
              </button>
            </div>
            {avisoIa && <p role="status" className="text-[12px] text-nv-ink">{avisoIa}</p>}
          </div>
        </section>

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
