import { Copy, Download, FileUp, Link2, ShieldCheck } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { baixarArquivo, chamar, ErroApi, useDados } from "../api/backend";
import { avisar } from "../componentes/dialogo";
import { Etiqueta } from "../componentes/ui";

type Envio = {
  podeEnviar: boolean;
  pdf: { nome: string; versao: number; em: string } | null;
  link: { id: string; estado: "ativo" | "vencido" | "revogado" | "usado"; expiraEm: string } | null;
  assinado: { nome: string; versao: number; em: string; hash?: string | null; recebidoEm?: string | null; ip?: string | null } | null;
};

const ESTADO = {
  ativo: { cor: "assinado", texto: "Link ativo" },
  usado: { cor: "assinado", texto: "Assinado recebido" },
  vencido: { cor: "envio", texto: "Link vencido" },
  revogado: { cor: "neutra", texto: "Link revogado" },
} as const;

const data = (iso: string) => new Date(iso).toLocaleString("pt-BR");

function Passo({ n, titulo, children }: { n: number; titulo: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-nv-line px-[18px] py-[14px] first:border-t-0">
      <p className="text-[11px] font-bold tracking-[1.2px] text-nv-muted">{`${n}. ${titulo}`}</p>
      {children}
    </div>
  );
}

const Botao2 = ({ onClick, desabilitado, children, primario }: { onClick: () => void; desabilitado?: boolean; children: ReactNode; primario?: boolean }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={desabilitado}
    className={`inline-flex w-fit items-center gap-2 rounded-[7px] px-3 py-2 text-[12px] font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
      primario ? "bg-nv-primary text-white hover:brightness-110" : "border border-nv-btn-line bg-white text-nv-btn-ink hover:bg-nv-step-off"
    }`}
  >
    {children}
  </button>
);

/** Envio e assinatura do contrato: anexar o PDF, gerar o link da empresa e receber o assinado dentro do sistema. */
export function EnvioAssinatura({ codigo }: { codigo: string }) {
  const [versao, setVersao] = useState(0);
  const { dados, erro } = useDados<Envio>(`/adm/contratos/${encodeURIComponent(codigo)}/envio`, versao);
  const [gerando, setGerando] = useState(false);
  const contratantes = useDados<{ id: string; nome: string; cnpj: string | null }[]>("/adm/empresas?tipo=contratante");
  const contratante = useDados<{ empresaId: string | null }>(`/adm/contratos/${encodeURIComponent(codigo)}/contratante`, versao);
  const perfis = useDados<{ id: string; nome: string; cnpj: string | null }[]>("/adm/empresas?tipo=novale");
  const perfil = useDados<{ perfilId: string | null }>(`/adm/contratos/${encodeURIComponent(codigo)}/perfil-novale`, versao);
  const entrada = useRef<HTMLInputElement>(null);
  const [falha, setFalha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [novoLink, setNovoLink] = useState<{ url: string; expiraEm: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const base = `/adm/contratos/${encodeURIComponent(codigo)}`;

  if (!dados) return <p role={erro ? "alert" : "status"} className="px-[18px] py-[13px] text-[12px] text-nv-muted">{erro ? erro.message : "Carregando…"}</p>;
  if (!dados.podeEnviar) return <p className="px-[18px] py-[13px] text-[12px] text-nv-muted">O envio para assinatura é liberado depois da aprovação interna do contrato.</p>;

  const agir = async (f: () => Promise<void>) => {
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
  const anexar = (arquivo: File | undefined) => {
    if (!arquivo) return;
    if (!arquivo.name.toLowerCase().endsWith(".pdf")) return setFalha("Anexe o contrato em PDF.");
    if (arquivo.size > 20 * 1024 * 1024) return setFalha("O arquivo passa de 20 MB.");
    void agir(async () => {
      await chamar(`${base}/pdf`, { metodo: "PUT", bruto: arquivo });
      setNovoLink(null); // o link anterior continua válido, mas o novo PDF só vale para um link novo
    });
  };
  const gerar = () =>
    agir(async () => {
      const r = await chamar<{ caminho: string; expiraEm: string }>(`${base}/link`, { metodo: "POST", corpo: {} });
      setNovoLink({ url: `${window.location.origin}${r.caminho}`, expiraEm: r.expiraEm });
      setCopiado(false);
    });
  const revogar = (id: string) => agir(async () => { await chamar(`/adm/links/${id}/revogar`, { metodo: "POST", corpo: {} }); setNovoLink(null); });
  const baixar = () =>
    agir(async () => {
      const r = await chamar<{ url: string }>(`${base}/assinado`);
      window.open(r.url, "_blank", "noopener,noreferrer");
    });
  const copiar = async () => {
    if (!novoLink) return;
    try {
      await navigator.clipboard.writeText(novoLink.url);
      setCopiado(true);
    } catch {
      void avisar("Não foi possível copiar", "Selecione o link na tela e copie com Ctrl+C.");
    }
  };

  const est = dados.link ? ESTADO[dados.link.estado] : null;
  return (
    <>
      <div className="flex items-center gap-2 px-[18px] py-[12px]">
        <Etiqueta cor={dados.pdf ? "assinado" : "neutra"}>Contrato pronto</Etiqueta>
        <span className="text-nv-muted">→</span>
        <Etiqueta cor={dados.assinado ? "assinado" : "neutra"}>Contrato assinado</Etiqueta>
      </div>

      <Passo n={1} titulo="PDF DO CONTRATO">
        <p className="text-[12px] text-nv-muted">Baixe o contrato, assine pela Novale e anexe aqui o PDF já assinado por ela.</p>
        <label className="flex flex-col gap-1 text-[12px] font-semibold text-nv-ink">
          Empresa da Novale que assina
          <select
            className="w-fit max-w-full rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-normal text-nv-ink disabled:opacity-50"
            value={perfil.dados?.perfilId ?? ""}
            disabled={ocupado || !perfil.dados || !perfis.dados}
            onChange={(e) => void agir(async () => { await chamar(`${base}/perfil-novale`, { metodo: "PUT", corpo: { perfilId: e.target.value || null } }); })}
          >
            <option value="">Não escolhida (dados em branco no PDF)</option>
            {perfis.dados?.map((p) => <option key={p.id} value={p.id}>{p.cnpj ? `${p.nome} · ${p.cnpj}` : p.nome}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[12px] font-semibold text-nv-ink">
          Empresa contratante
          <select
            className="w-fit max-w-full rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-normal text-nv-ink disabled:opacity-50"
            value={contratante.dados?.empresaId ?? ""}
            disabled={ocupado || !contratante.dados || !contratantes.dados}
            onChange={(e) => void agir(async () => { await chamar(`${base}/contratante`, { metodo: "PUT", corpo: { empresaId: e.target.value || null } }); })}
          >
            <option value="">Como está na minuta</option>
            {contratantes.dados?.filter((p) => p.nome !== "Empresa a definir").map((p) => <option key={p.id} value={p.id}>{p.cnpj ? `${p.nome} · ${p.cnpj}` : p.nome}</option>)}
          </select>
        </label>
        {(contratantes.erro || contratante.erro) && <p role="alert" className="text-[12px] text-nv-rej-fg">Não foi possível carregar as empresas contratantes.</p>}
        {(perfis.erro || perfil.erro) && <p role="alert" className="text-[12px] text-nv-rej-fg">Não foi possível carregar os perfis da Novale.</p>}
        <Botao2 onClick={() => void (async () => { setGerando(true); await agir(async () => {
          const cab = await baixarArquivo(`${base}/pdf-gerado`, `${codigo}.pdf`);
          if (cab.get("x-fonte-dados") === "local") void avisar("O PDF saiu incompleto", "A IA não conseguiu ler os dados agora. O arquivo tem só as partes cadastradas e as cláusulas; o resto aparece como \"A definir\". Não envie para assinatura: baixe de novo em alguns minutos.");
        }); setGerando(false); })()} desabilitado={ocupado || gerando}><Download size={14} />Baixar PDF do contrato</Botao2>
        {gerando && <span role="status" className="text-[11px] text-nv-muted">Gerando o PDF: pode levar alguns minutos, não clique de novo.</span>}
        <p className="text-[13px] font-semibold text-nv-ink">{dados.pdf ? `${dados.pdf.nome} · versão ${dados.pdf.versao} · ${data(dados.pdf.em)}` : "Nenhum PDF anexado"}</p>
        <input ref={entrada} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { anexar(e.target.files?.[0]); e.target.value = ""; }} />
        <Botao2 onClick={() => entrada.current?.click()} desabilitado={ocupado}><FileUp size={14} />{dados.pdf ? "Trocar PDF" : "Anexar PDF assinado pela Novale"}</Botao2>
      </Passo>

      <Passo n={2} titulo="LINK PARA A EMPRESA ASSINAR">
        <div className="flex items-center gap-2">
          {est ? <Etiqueta cor={est.cor}>{est.texto}</Etiqueta> : <Etiqueta>Nenhum link gerado</Etiqueta>}
          {dados.link?.estado === "ativo" && <span className="text-[12px] text-nv-muted">vale até {data(dados.link.expiraEm)}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Botao2 primario onClick={() => void gerar()} desabilitado={ocupado || !dados.pdf}><Link2 size={14} />{dados.link ? "Gerar novo link" : "Gerar link"}</Botao2>
          {dados.link?.estado === "ativo" && <Botao2 onClick={() => void revogar(dados.link!.id)} desabilitado={ocupado}>Revogar link</Botao2>}
        </div>
        {!dados.pdf && <p className="text-[12px] text-nv-muted">Anexe o PDF para poder gerar o link.</p>}
        {novoLink && (
          <div role="status" className="flex flex-col gap-2 rounded-[8px] border border-nv-line bg-nv-panel p-3">
            <p className="text-[12px] font-semibold text-nv-ink">Copie agora: o link aparece só desta vez. Gerar outro revoga este.</p>
            <div className="flex gap-2">
              <input readOnly value={novoLink.url} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] text-nv-ink" />
              <Botao2 onClick={() => void copiar()}><Copy size={14} />{copiado ? "Copiado" : "Copiar"}</Botao2>
            </div>
            <p className="text-[11px] text-nv-muted">O link vale 30 dias. Envie à empresa por e-mail ou mensagem. Só funciona neste computador (localhost).</p>
          </div>
        )}
      </Passo>

      <Passo n={3} titulo="ARQUIVO ASSINADO">
        {dados.assinado ? (
          <>
            <p className="inline-flex items-center gap-2 text-[13px] font-semibold text-nv-ink"><ShieldCheck size={15} className="text-nv-ok-fg" />{`${dados.assinado.nome} · recebido em ${data(dados.assinado.em)}`}</p>
            <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 rounded-[8px] border border-nv-line bg-nv-step-off px-3 py-2 text-[12px] text-nv-ink" aria-label="Comprovante de recebimento">
              <dt className="font-semibold">Comprovante</dt>
              <dd className="m-0">{dados.assinado.recebidoEm ? "Recebido pelo link da empresa" : "Arquivo anexado pela Novale (sem link da empresa)"}</dd>
              <dt className="font-semibold">Data e hora</dt>
              <dd className="m-0">{data(dados.assinado.recebidoEm ?? dados.assinado.em)}</dd>
              {dados.assinado.ip && (<><dt className="font-semibold">IP de origem</dt><dd className="m-0">{dados.assinado.ip}</dd></>)}
              <dt className="font-semibold">Versão</dt>
              <dd className="m-0">{dados.assinado.versao}</dd>
              {dados.assinado.hash && (<><dt className="font-semibold">SHA-256</dt><dd className="m-0 break-all font-mono text-[11px]">{dados.assinado.hash}</dd></>)}
            </dl>
            <Botao2 onClick={() => void baixar()} desabilitado={ocupado}><Download size={14} />Baixar assinado</Botao2>
          </>
        ) : (
          <p className="text-[12px] text-nv-muted">Aguardando a empresa enviar o arquivo assinado pelo link. Ele aparece aqui sozinho.</p>
        )}
      </Passo>
      {falha && <p role="alert" className="mx-[18px] mb-3 rounded-[7px] bg-nv-rej-bg px-3 py-2 text-[12px] text-nv-rej-fg">{falha}</p>}
    </>
  );
}
