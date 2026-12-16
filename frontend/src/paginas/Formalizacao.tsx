import { Check, Clock, FileText, PenLine } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { AvisoVisao } from "../componentes/visao";
import { Botao, CabecalhoPagina, CelulaPrincipal, Destaque, Etiqueta, LinkAcao, NotaContexto, Pagina, Tabela, Texto } from "../componentes/ui";
import { ASSINADOS, EM_ASSINATURA, GERADOS, type EmAssinatura } from "../fixtures/visao";

type Aba = "gerados" | "assinatura" | "assinados";

const ABAS: { id: Aba; etapa: string; rotulo: string; total: number }[] = [
  { id: "gerados", etapa: "Etapa 1", rotulo: "Documentos gerados", total: GERADOS.length },
  { id: "assinatura", etapa: "Etapa 2", rotulo: "Em assinatura", total: EM_ASSINATURA.length },
  { id: "assinados", etapa: "Etapa 3", rotulo: "Documentos assinados", total: ASSINADOS.length },
];

// Contratos que existem na elaboração de exemplo (backend simulado). Os demais são só ilustrativos.
const COM_PAGINA = new Set(["CTR-001", "CTR-002", "CTR-003"]);

const dois = (n: number) => String(n).padStart(2, "0");
const registros = (n: number) => (n === 1 ? "1 registro" : `${n} registros`);

function Iniciais({ nome }: { nome: string }) {
  const [a, b] = nome.split(" ");
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-nv-tint text-[11px] font-bold text-nv-primary">
      {a[0]}
      {b?.[0] ?? ""}
    </span>
  );
}

function CartaoAssinatura({ doc }: { doc: EmAssinatura }) {
  const feitas = doc.signatarios.filter((s) => s.assinouEm).length;
  return (
    <article className="flex flex-col overflow-hidden rounded-[10px] border border-nv-line bg-white">
      <div className="flex items-center gap-3 px-[18px] py-[14px]">
        <div className="min-w-0 flex-1">
          <CelulaPrincipal titulo={`${doc.titulo} — ${doc.empresa}`} codigo={`${doc.codigo} · enviado em ${doc.enviadoEm} · ${feitas} de ${doc.signatarios.length} assinaturas`} />
        </div>
        <Etiqueta cor={doc.situacao === "Enviada" ? "neutra" : "envio"}>{doc.situacao}</Etiqueta>
      </div>
      <ul className="flex flex-col border-t border-nv-line bg-nv-panel">
        {doc.signatarios.map((s) => (
          <li key={s.nome} className="flex items-center gap-3 border-b border-nv-line px-[18px] py-[10px] last:border-b-0">
            <Iniciais nome={s.nome} />
            <div className="flex min-w-0 flex-1 flex-col leading-none">
              <span className="text-[13px] font-semibold text-nv-ink">{s.nome}</span>
              <span className="mt-[3px] text-[11px] text-nv-muted">{s.papel}</span>
            </div>
            {s.assinouEm ? (
              <span className="inline-flex items-center gap-[5px] text-[12px] font-medium text-nv-assin-fg">
                <Check size={14} />
                Assinou em {s.assinouEm}
              </span>
            ) : (
              <span className="inline-flex items-center gap-[5px] text-[12px] font-medium text-nv-muted">
                <Clock size={14} />
                Assinatura pendente
              </span>
            )}
          </li>
        ))}
      </ul>
    </article>
  );
}

export function Formalizacao() {
  const [params, setParams] = useSearchParams();
  const pedida = params.get("aba");
  const aba: Aba = pedida === "assinatura" || pedida === "assinados" ? pedida : "gerados";
  return (
    <Pagina>
      <CabecalhoPagina
        trilha="02  /  FORMALIZAÇÃO E ASSINATURAS"
        titulo="Fila de assinaturas"
        subtitulo="Acompanhe o caminho do documento, da geração até a assinatura."
      />
      <AvisoVisao />
      <Destaque
        icone={PenLine}
        sobretitulo="FLUXO DE ASSINATURAS"
        titulo="Do PDF definitivo ao documento assinado"
        texto="Separe o que ainda precisa ser enviado do que já voltou com assinatura."
        indicadores={[
          { valor: dois(GERADOS.length), rotulo: "A enviar" },
          { valor: dois(EM_ASSINATURA.length), rotulo: "Em assinatura" },
          { valor: dois(ASSINADOS.length), rotulo: "Assinado" },
        ]}
      />
      <nav aria-label="Etapas da formalização" className="grid grid-cols-3 gap-3">
        {ABAS.map((a) => {
          const ativa = a.id === aba;
          return (
            <button
              key={a.id}
              type="button"
              aria-current={ativa ? "page" : undefined}
              onClick={() => setParams(a.id === "gerados" ? {} : { aba: a.id })}
              className={`flex cursor-pointer items-center gap-3 rounded-[10px] border px-4 py-[11px] text-left ${
                ativa ? "border-nv-primary bg-nv-tint" : "border-nv-line bg-white hover:bg-nv-step-off"
              }`}
            >
              <span className="flex min-w-0 flex-1 flex-col leading-none">
                <span className="text-[10px] font-bold tracking-[1.3px] text-nv-muted">{a.etapa.toUpperCase()}</span>
                <span className={`mt-[5px] text-[13px] font-semibold ${ativa ? "text-nv-primary" : "text-nv-ink"}`}>{a.rotulo}</span>
              </span>
              <span className="text-[22px] font-semibold text-nv-ink">{a.total}</span>
            </button>
          );
        })}
      </nav>

      {aba === "gerados" && (
        <Tabela
          titulo="Documentos gerados"
          contagem={registros(GERADOS.length)}
          linhas={GERADOS}
          colunas={[
            { rotulo: "DOCUMENTO", celula: (d) => <CelulaPrincipal titulo={`${d.titulo} — ${d.empresa}`} codigo={d.codigo} /> },
            {
              rotulo: "ARQUIVO",
              largura: 210,
              celula: (d) => (
                <span className="inline-flex items-center gap-[6px]">
                  <FileText size={14} className="text-nv-muted" />
                  <Texto>{`PDF · ${d.paginas} páginas · ${d.geradoEm}`}</Texto>
                </span>
              ),
            },
            { rotulo: "SITUAÇÃO", largura: 150, celula: () => <Etiqueta cor="envio">Aguardando envio</Etiqueta> },
            {
              rotulo: "AÇÃO",
              largura: 150,
              celula: (d) => (COM_PAGINA.has(d.codigo) ? <LinkAcao para={`/elaboracao/contrato/${d.codigo}`}>Abrir contrato</LinkAcao> : <Texto>—</Texto>),
            },
          ]}
        />
      )}

      {aba === "assinatura" && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <h2 className="flex-1 text-[16px] leading-[23px] font-semibold text-nv-ink">Contratos em acompanhamento de assinaturas</h2>
            <Etiqueta>{registros(EM_ASSINATURA.length)}</Etiqueta>
          </div>
          {EM_ASSINATURA.map((d) => (
            <CartaoAssinatura key={d.codigo} doc={d} />
          ))}
        </section>
      )}

      {aba === "assinados" && (
        <Tabela
          titulo="Documentos assinados"
          contagem={registros(ASSINADOS.length)}
          linhas={ASSINADOS}
          colunas={[
            { rotulo: "DOCUMENTO", celula: (d) => <CelulaPrincipal titulo={`${d.titulo} — ${d.empresa}`} codigo={d.codigo} /> },
            { rotulo: "ASSINATURAS", largura: 120, celula: (d) => <Texto>{`${d.assinaturas} de ${d.assinaturas}`}</Texto> },
            { rotulo: "CONCLUÍDO EM", largura: 120, celula: (d) => <Texto>{d.concluidoEm}</Texto> },
            { rotulo: "SITUAÇÃO", largura: 110, celula: () => <Etiqueta cor="assinado">Assinada</Etiqueta> },
            {
              rotulo: "PRÓXIMA ETAPA",
              largura: 170,
              celula: (d) =>
                d.gestao ? (
                  <Link to={`/operacao?contrato=${d.gestao}`} className="text-[12px] font-semibold text-nv-primary">
                    Abrir na gestão →
                  </Link>
                ) : (
                  <Texto>—</Texto>
                ),
            },
          ]}
        />
      )}

      <NotaContexto
        icone={Check}
        titulo="A gestão começa com o documento assinado"
        texto="Depois da assinatura, acompanhe módulos, atividades e critérios de aceite na gestão operacional."
        acao={<Botao variante="secundario" para="/operacao">Ir à gestão operacional</Botao>}
      />
    </Pagina>
  );
}
