import { FileUp, Sparkles } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { chamar, ErroApi, useDados } from "../api/backend";
import { useContratos } from "../api/contratos";
import { confirmar } from "../componentes/dialogo";
import { CabecalhoPagina, Pagina, BOTAO } from "../componentes/ui";

/** Cadastro guiado de um contrato que já foi assinado: dados básicos, PDF assinado e etapas (mensais e com data), que a IA pode sugerir e a administradora revisa. Sem valores. */

const campo = "w-full rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[13px] text-nv-ink";

type Sugestao = { titulo?: string; empresa?: string; codigoReferencia?: string; assinadoEm?: string; vigenciaInicio?: string; vigenciaFim?: string; etapas?: { nome: string; dia: number; tipo: "interna" | "externa" }[]; etapasPontuais?: { nome: string; data: string; tipo: "interna" | "externa"; modulo?: string }[]; avisos?: string[] };
type Tipo = "interna" | "externa";
type Mensal = { nome: string; dia: number; tipo: Tipo };
type Pontual = { nome: string; data: string; tipo: Tipo; modulo: string; concluida: boolean };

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
  const perfis = useDados<{ id: string; nome: string; cnpj: string | null }[]>("/adm/empresas?tipo=novale");
  const [perfilId, setPerfilId] = useState("");
  const hojeLocal = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }); // AAAA-MM-DD
  const vencida = (x: { data: string; concluida: boolean }) => !!x.data && x.data < hojeLocal && !x.concluida;
  const [versaoUso, setVersaoUso] = useState(0);
  const usoIa = useDados<{ uso: { usados: number; limite: number } | null }>("/adm/importacoes/uso-ia", versaoUso).dados?.uso;
  const [iniciarEm, setIniciarEm] = useState(""); // vazio = padrão do servidor (mês seguinte ao cadastro)
  const hoje = new Date();
  const proximoMes = new Date(Date.UTC(hoje.getFullYear(), hoje.getMonth() + 1, 1)).toISOString().slice(0, 7);

  const [titulo, setTitulo] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [codigoReferencia, setCodigoReferencia] = useState("");
  const [assinadoEm, setAssinadoEm] = useState("");
  const [vigenciaInicio, setVigenciaInicio] = useState("");
  const [vigenciaFim, setVigenciaFim] = useState("");
  // D-142: o fim da vigência pode ficar vazio; a data que a IA propõe é só sugestão e entra no campo apenas pelo botão "Usar sugestão".
  const [fimSugerido, setFimSugerido] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [falha, setFalha] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [criado, setCriado] = useState<string | null>(null);
  const [anonimo, setAnonimo] = useState(false);
  const [sugerindo, setSugerindo] = useState(false);
  const [sugeridos, setSugeridos] = useState<Set<string>>(new Set());
  const [avisoIa, setAvisoIa] = useState("");
  const [alertasIa, setAlertasIa] = useState<string[]>([]);
  const [mensais, setMensais] = useState<Mensal[]>([]);
  const [pontuais, setPontuais] = useState<Pontual[]>([]);

  const escolher = (f: File | undefined) => {
    setFalha("");
    setAlertasIa([]);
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
    setAlertasIa([]);
    setSugerindo(true);
    try {
      const r = await chamar<Sugestao>("/adm/importacoes/sugestao", { metodo: "POST", bruto: arquivo, cabecalhos: { "x-confirmo-envio-ia": "1" } });
      const novos = new Set<string>();
      if (r.titulo) { setTitulo(r.titulo); novos.add("titulo"); }
      if (r.empresa) { setEmpresa(r.empresa); novos.add("empresa"); }
      if (r.codigoReferencia) { setCodigoReferencia(r.codigoReferencia); novos.add("codigo"); }
      if (r.assinadoEm) { setAssinadoEm(r.assinadoEm); novos.add("assinadoEm"); }
      if (r.vigenciaInicio) { setVigenciaInicio(r.vigenciaInicio); novos.add("vigenciaInicio"); }
      setFimSugerido(r.vigenciaFim ?? "");
      setSugeridos(novos);
      setAlertasIa(r.avisos ?? []);
      if (r.etapas?.length) setMensais(r.etapas.map((e) => ({ nome: e.nome, dia: e.dia, tipo: e.tipo })));
      if (r.etapasPontuais?.length) setPontuais(r.etapasPontuais.map((e) => ({ nome: e.nome, data: e.data, tipo: e.tipo, modulo: e.modulo ?? "", concluida: false })));
      const achouEtapas = !!(r.etapas?.length || r.etapasPontuais?.length);
      setAvisoIa(novos.size === 0 && !achouEtapas && !r.vigenciaFim ? "A IA não encontrou dados no PDF. Preencha à mão." : `Campos e etapas preenchidos pela IA estão na tela. Confira tudo antes de cadastrar${achouEtapas ? ": ajuste, remova ou marque como já concluída cada etapa (seção 3)" : ""}.`);
    } catch (e) {
      setFalha((e as ErroApi).message);
    } finally {
      setSugerindo(false);
      setVersaoUso((v) => v + 1);
    }
  };

  const validar = (): string => {
    if (!titulo.trim()) return "Informe o título do contrato.";
    if (!empresa.trim()) return "Informe a empresa contratante.";
    if (!assinadoEm) return "Informe a data de assinatura.";
    if (!vigenciaInicio) return "Informe o início da vigência.";
    if (vigenciaFim && vigenciaFim < vigenciaInicio) return "O fim da vigência não pode ser antes do início.";
    if (!arquivo && !criado) return "Anexe o PDF do contrato assinado.";
    if (mensais.length > 0 && !vigenciaFim) return "Para criar etapas mensais aqui, informe o fim da vigência. Sem data final, crie as etapas recorrentes no detalhe do contrato.";
    if (mensais.some((e) => !e.nome.trim() || !(e.dia >= 1 && e.dia <= 28))) return "Etapa mensal: informe o nome e o dia (1 a 28).";
    if (pontuais.some((e) => !e.nome.trim() || !e.data)) return "Etapa com data: informe o nome e a data.";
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
      // Etapa mensal repete no máximo 60 vezes: avisa antes de cadastrar, para nada sumir em silêncio.
      const [ai = 0, mi = 0] = (iniciarEm || vigenciaInicio).split("-").map(Number);
      const [af = 0, mf = 0] = vigenciaFim.split("-").map(Number);
      if (!criado && mensais.length > 0 && vigenciaFim && (af - ai) * 12 + (mf - mi) + 1 > 60 && !(await confirmar({ titulo: "A vigência passa de 60 meses", texto: "As etapas mensais serão criadas só para os primeiros 60.", sim: "Continuar", nao: "Voltar" }))) return;
      let codigo = criado;
      if (!codigo) {
        const r = await chamar<{ codigo: string }>("/adm/importacoes", {
          metodo: "POST",
          corpo: {
            titulo, empresa, perfilId: perfilId || undefined, iniciarEm: iniciarEm || undefined, codigoReferencia: codigoReferencia || undefined, assinadoEm, vigenciaInicio, vigenciaFim: vigenciaFim || undefined,
            etapas: mensais.map((e) => ({ nome: e.nome.trim(), dia: e.dia, tipo: e.tipo })),
            pontuais: pontuais.map((e) => ({ nome: e.nome.trim(), data: e.data, tipo: e.tipo, modulo: e.modulo.trim() || undefined, concluida: e.concluida })),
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
        subtitulo="Para contrato que já foi assinado: guarde o PDF assinado e os dados básicos. Depois de cadastrar, as etapas (mensais e com data) entram no acompanhamento, e você pode ajustar depois no detalhe do contrato. Não peça valores nem dados bancários aqui."
      />

      {criado && (
        <p role="status" className="rounded-[7px] bg-nv-pend-bg px-3 py-2 text-[12px] text-nv-pend-fg">
          {`O contrato ${criado} já foi cadastrado, mas o PDF ainda não foi guardado. Toque em “Guardar PDF” para tentar de novo.`}
        </p>
      )}
      {falha && <p role="alert" className="rounded-[7px] bg-nv-rej-bg px-3 py-2 text-[13px] text-nv-rej-fg">{falha}</p>}

      <form
        onSubmit={(e) => { e.preventDefault(); void salvar(); }}
        onChangeCapture={() => setFalha("")} // na captura: o erro do próprio campo (PDF recusado) é gravado depois e fica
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
            <Rotulo texto="Empresa contratada (perfil Novale)" dica={perfis.erro ? "Não foi possível carregar os perfis." : "Opcional. Ajuda a reconhecer quem faz cada etapa nas mensagens."}>
              <select className={campo} value={perfilId} onChange={(e) => setPerfilId(e.target.value)}>
                <option value="">Não escolhida</option>
                {perfis.dados?.map((p) => <option key={p.id} value={p.id}>{p.cnpj ? `${p.nome} · ${p.cnpj}` : p.nome}</option>)}
              </select>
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
            <Rotulo texto="Fim da vigência" dica="Pode ficar em branco (contrato sem data final).">
              <input type="date" className={campo} value={vigenciaFim} onChange={(e) => setVigenciaFim(e.target.value)} />
              {fimSugerido && (
                <span className="flex flex-wrap items-center gap-2 text-[11px] font-normal text-nv-muted">
                  {`Sugerido: ${fimSugerido.split("-").reverse().join("/")}, conferir.`}
                  <button type="button" disabled={vigenciaFim === fimSugerido} onClick={() => setVigenciaFim(fimSugerido)} className={`${BOTAO.linkPequeno} disabled:cursor-not-allowed disabled:opacity-50`}>Usar sugestão</button>
                </span>
              )}
            </Rotulo>
          </div>
        </fieldset>

        <section className="flex flex-col gap-3 rounded-[10px] border border-nv-line bg-white p-[18px]" aria-labelledby="pdf-t">
          <h2 id="pdf-t" className="text-[15px] font-semibold text-nv-ink">2. PDF do contrato assinado</h2>
          <p className="text-[12px] text-nv-muted">Fica guardado em área privada, que só a administradora abre. Até 20 MB. Só vai a uma IA se você pedir, na opção abaixo.</p>
          <div className="flex flex-wrap items-center gap-3">
            <input ref={entrada} type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => escolher(e.target.files?.[0])} />
            <button type="button" onClick={() => entrada.current?.click()} className={BOTAO.contornoIcone}>
              <FileUp size={14} aria-hidden="true" />
              {arquivo ? "Trocar PDF" : "Escolher PDF"}
            </button>
            <span className="text-[13px] text-nv-ink">{arquivo ? `${arquivo.name} · ${(arquivo.size / 1024 / 1024).toFixed(1)} MB` : "Nenhum arquivo escolhido"}</span>
          </div>
          <div className="flex flex-col gap-2 rounded-[8px] border border-nv-line bg-nv-panel p-3">
            <p className="text-[12px] font-semibold text-nv-ink">Opcional: deixar a IA sugerir os dados</p>
            <p className="text-[12px] text-nv-muted">Ela lê o PDF e propõe título, empresa, código, datas e as etapas (mensais e com data). Nada é salvo: você confere e corrige. IA gratuita, qualidade menor.</p>
            <label className="flex items-start gap-2 text-[12px] text-nv-ink">
              <input type="checkbox" checked={anonimo} onChange={(e) => setAnonimo(e.target.checked)} className="mt-[2px]" />
              Confirmo que este PDF é fictício ou anonimizado. Contrato real não pode ser enviado à IA por enquanto.
            </label>
            <div>
              <button type="button" disabled={!arquivo || !anonimo || sugerindo || !!criado} onClick={() => void sugerir()} className="inline-flex items-center gap-2 rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off disabled:cursor-not-allowed disabled:opacity-50">
                <Sparkles size={14} aria-hidden="true" />
                {sugerindo ? "Lendo o PDF… (pode levar vários minutos, não clique de novo)" : "Preencher com IA"}
              </button>
            </div>
            {usoIa && <p className="text-[11px] text-nv-muted">{`Tentativas enviadas hoje neste computador: ${usoIa.usados} de ${usoIa.limite}. Não conta pedidos feitos fora daqui; o dia vira às 21h de Brasília.`}</p>}
            {avisoIa && <p role="status" className="text-[12px] text-nv-ink">{avisoIa}</p>}
            {alertasIa.map((a) => <p key={a} role="status" className="rounded-[7px] bg-nv-pend-bg px-3 py-2 text-[12px] text-nv-pend-fg">{a}</p>)}
          </div>
        </section>

        <fieldset disabled={!!criado} className="flex flex-col gap-4 rounded-[10px] border border-nv-line bg-white p-[18px]">
          <legend className="px-1 text-[15px] font-semibold text-nv-ink">3. Etapas do acompanhamento</legend>
          <p className="text-[12px] text-nv-muted">Interna = a Novale faz. Externa = depende da contratante. A IA sugere; você confere, ajusta e marca o que já foi feito. Etapa com data já vencida e não marcada fica como atrasada.</p>

          <div className="flex flex-col gap-2">
            <p className="text-[12px] font-semibold text-nv-ink">Etapas mensais (todo mês, no mesmo dia)</p>
            <label className="flex w-fit flex-col gap-1 text-[12px] font-semibold text-nv-muted">
              Primeira mensalidade (mês)
              <input type="month" className={`${campo} w-[180px]`} value={iniciarEm || proximoMes} onChange={(e) => setIniciarEm(e.target.value)} />
              <span className="text-[11px] font-normal">Vale para todas as etapas mensais. Mês que já passou entra como atrasado.</span>
            </label>
            {mensais.length === 0 && <p className="text-[12px] text-nv-muted">Nenhuma. Você pode adicionar ou montar depois, no detalhe do contrato.</p>}
            {mensais.map((e, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <input aria-label="Nome da etapa mensal" className={`${campo} min-w-[220px] flex-1`} value={e.nome} maxLength={160} onChange={(ev) => setMensais((l) => l.map((x, j) => (j === i ? { ...x, nome: ev.target.value } : x)))} />
                <label className="flex items-center gap-1 text-[12px] text-nv-muted">dia
                  <input aria-label="Dia do mês" type="number" min={1} max={28} className={`${campo} w-[70px]`} value={e.dia} onChange={(ev) => setMensais((l) => l.map((x, j) => (j === i ? { ...x, dia: Number(ev.target.value) } : x)))} />
                </label>
                <select aria-label="Tipo da etapa" className={`${campo} w-[110px]`} value={e.tipo} onChange={(ev) => setMensais((l) => l.map((x, j) => (j === i ? { ...x, tipo: ev.target.value as Tipo } : x)))}>
                  <option value="interna">interna</option><option value="externa">externa</option>
                </select>
                <button type="button" onClick={() => setMensais((l) => l.filter((_, j) => j !== i))} className={BOTAO.linkPerigo}>Remover</button>
              </div>
            ))}
            <div><button type="button" onClick={() => setMensais((l) => [...l, { nome: "", dia: 10, tipo: "interna" }])} className={BOTAO.link}>+ Adicionar etapa mensal</button></div>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-[12px] font-semibold text-nv-ink">Etapas com data (entregas, validações, pagamentos)</p>
            {pontuais.length === 0 && <p className="text-[12px] text-nv-muted">Nenhuma. Use o botão da IA ou adicione à mão.</p>}
            {pontuais.map((e, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <input aria-label="Nome da etapa com data" className={`${campo} min-w-[200px] flex-1`} value={e.nome} maxLength={160} onChange={(ev) => setPontuais((l) => l.map((x, j) => (j === i ? { ...x, nome: ev.target.value } : x)))} />
                <input aria-label="Data da etapa" type="date" className={`${campo} w-[150px]`} value={e.data} onChange={(ev) => setPontuais((l) => l.map((x, j) => (j === i ? { ...x, data: ev.target.value } : x)))} />
                <input aria-label="Módulo ou grupo" placeholder="Módulo" className={`${campo} w-[140px]`} value={e.modulo} maxLength={80} onChange={(ev) => setPontuais((l) => l.map((x, j) => (j === i ? { ...x, modulo: ev.target.value } : x)))} />
                <select aria-label="Tipo da etapa" className={`${campo} w-[110px]`} value={e.tipo} onChange={(ev) => setPontuais((l) => l.map((x, j) => (j === i ? { ...x, tipo: ev.target.value as Tipo } : x)))}>
                  <option value="interna">interna</option><option value="externa">externa</option>
                </select>
                <label className="flex items-center gap-1 text-[12px] text-nv-ink">
                  <input type="checkbox" checked={e.concluida} onChange={(ev) => setPontuais((l) => l.map((x, j) => (j === i ? { ...x, concluida: ev.target.checked } : x)))} />já concluída
                </label>
                <button type="button" onClick={() => setPontuais((l) => l.filter((_, j) => j !== i))} className={BOTAO.linkPerigo}>Remover</button>
              </div>
            ))}
            <div className="flex flex-wrap gap-4">
              <button type="button" onClick={() => setPontuais((l) => [...l, { nome: "", data: "", tipo: "interna", modulo: "", concluida: false }])} className={BOTAO.link}>+ Adicionar etapa com data</button>
            </div>
            <div>
              <button
                type="button"
                disabled={!pontuais.some(vencida)}
                onClick={() => setPontuais((l) => l.map((x) => (vencida(x) ? { ...x, concluida: true } : x)))}
                className="rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off disabled:cursor-not-allowed disabled:opacity-50"
              >
                Confirmar como feito todas as etapas antes do dia atual
              </button>
              <p className="mt-1 text-[11px] text-nv-muted">Vale só para as etapas com data; as mensais não mudam.</p>
            </div>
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
        {falha && <p className="rounded-[7px] bg-nv-rej-bg px-3 py-2 text-[13px] text-nv-rej-fg">{falha}</p>}
      </form>
    </Pagina>
  );
}
