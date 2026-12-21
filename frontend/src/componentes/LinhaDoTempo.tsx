import { ArrowRight, CheckCircle2, Circle, CircleDot } from "lucide-react";

export type Fase = { nome: string; situacao: "feita" | "atual" | "futura" | "naoSeAplica"; texto: string; proxima?: string };

/** Três fases do contrato (Elaboração → Formalização → Operação), cada uma com seu estado e a próxima ação. Só mostra; não muda a regra de nenhum estado. */
export function LinhaDoTempo({ fases }: { fases: Fase[] }) {
  // V4: a única coisa a fazer agora, no topo; sai da fase atual que tem próximo passo (nenhuma regra nova).
  const agora = fases.find((f) => f.situacao === "atual" && f.proxima);
  return (
    <>
      {agora && (
        <p role="status" className="m-0 mb-3 flex flex-wrap items-center gap-2 rounded-[10px] border border-nv-primary bg-nv-prog-bg px-4 py-3 text-[13px] text-nv-ink">
          <ArrowRight size={15} aria-hidden="true" className="shrink-0 text-nv-primary" />
          <span className="font-bold text-nv-primary">Próxima etapa</span>
          <span className="font-semibold">{agora.proxima!.charAt(0).toUpperCase() + agora.proxima!.slice(1)}</span>
          <span className="text-nv-muted">({agora.nome})</span>
        </p>
      )}
    <ol aria-label="Fases do contrato" className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-3">
      {fases.map((f, i) => {
        const Icone = f.situacao === "feita" ? CheckCircle2 : f.situacao === "atual" ? CircleDot : Circle;
        const cor = f.situacao === "feita" ? "text-nv-ok-fg" : f.situacao === "atual" ? "text-nv-primary" : "text-nv-muted";
        return (
          <li key={f.nome} aria-current={f.situacao === "atual" ? "step" : undefined} className={`flex flex-col gap-1 rounded-[10px] border bg-white px-4 py-3 ${f.situacao === "atual" ? "border-nv-primary" : "border-nv-line"}`}>
            <span className={`inline-flex items-center gap-2 text-[12px] font-bold ${cor}`}>
              <Icone size={15} aria-hidden="true" />
              {`${i + 1}. ${f.nome}`}
            </span>
            <span className="text-[13px] font-semibold text-nv-ink">{f.texto}</span>
            {f.proxima && <span className="text-[12px] text-nv-muted">{`Próximo passo: ${f.proxima}`}</span>}
          </li>
        );
      })}
    </ol>
    </>
  );
}

type C = { origem?: string; elaboracao: string; assinatura?: string | null; assinadoEm?: string | null };
type E = { concluida: boolean; prazo: string | null; etapa: string };

/** Deriva as três fases do que a tela já sabe do contrato (mesmas regras do rótulo geral). `atrasadas` = quantas etapas abertas estão atrasadas. */
export function fasesDoContrato(c: C, recebido: boolean, etapas: E[], atrasadas: number): Fase[] {
  const importado = c.origem === "importado";
  const assinado = importado || c.assinatura === "Assinada" || c.assinatura === "Formalizada";
  const aprovada = importado || c.elaboracao === "Aprovada internamente" || assinado;
  const abertas = etapas.filter((e) => !e.concluida);
  const prox = [...abertas].sort((a, b) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999"))[0];

  const elaboracao: Fase = importado
    ? { nome: "Elaboração", situacao: "naoSeAplica", texto: "Não se aplica (contrato importado)" }
    : aprovada
      ? { nome: "Elaboração", situacao: "feita", texto: "Aprovada internamente" }
      : { nome: "Elaboração", situacao: "atual", texto: c.elaboracao, proxima: c.elaboracao === "Aguardando informações" ? "responder o que a IA pediu" : "concluir a minuta e aprovar internamente" };

  const enviada = c.assinatura === "Enviada" || c.assinatura === "Parcialmente assinada";
  const formalizacao: Fase = assinado
    ? { nome: "Formalização", situacao: "feita", texto: "Assinada" }
    : !aprovada
      ? { nome: "Formalização", situacao: "futura", texto: "Começa quando a minuta for aprovada" }
      : recebido
        ? { nome: "Formalização", situacao: "atual", texto: "Assinado recebido da empresa", proxima: "conferir e confirmar as assinaturas" }
        : enviada
          ? { nome: "Formalização", situacao: "atual", texto: "Enviada para assinatura", proxima: "aguardar a empresa devolver o assinado" }
          : { nome: "Formalização", situacao: "atual", texto: "Aprovada, falta enviar", proxima: "anexar o PDF e gerar o link da empresa" };

  const operacao: Fase = !assinado
    ? { nome: "Operação", situacao: "futura", texto: "Começa depois da assinatura" }
    : etapas.length === 0
      ? { nome: "Operação", situacao: "atual", texto: "Sem etapas ainda", proxima: "gerar o acompanhamento e delegar as etapas" }
      : abertas.length === 0
        ? { nome: "Operação", situacao: "feita", texto: "Todas as etapas concluídas" }
        : { nome: "Operação", situacao: "atual", texto: `${abertas.length} etapa${abertas.length === 1 ? "" : "s"} em aberto${atrasadas > 0 ? ` · ${atrasadas} atrasada${atrasadas === 1 ? "" : "s"}` : ""}`, proxima: prox ? prox.etapa : undefined };
  return [elaboracao, formalizacao, operacao];
}
