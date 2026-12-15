import { Clock, FileText, PenLine, ShieldCheck } from "lucide-react";
import { Botao, CabecalhoPagina, CelulaPrincipal, Destaque, LinkAcao, NotaContexto, Pagina, Status, Tabela, Texto } from "../componentes/ui";
import { CONTRATOS, type Contrato } from "../fixtures/dados";

const TRILHA = "01  /  ELABORAÇÃO CONTRATUAL";

function StatusContratoChip({ c }: { c: Contrato }) {
  if (c.status === "andamento") return <Status tom="andamento">Em andamento</Status>;
  if (c.status === "finalizado") return <Status tom="aprovada">Finalizado</Status>;
  return <Status tom="arquivado">Arquivado</Status>;
}

export function EmAndamento() {
  const atual = CONTRATOS.filter((c) => c.status === "andamento");
  return (
    <Pagina>
      <CabecalhoPagina
        trilha={TRILHA}
        titulo="Em andamento"
        subtitulo="Retome uma elaboração e acompanhe o estado da revisão."
        acao={<Botao para="/elaboracao/nova">Nova elaboração</Botao>}
      />
      <Destaque
        icone={FileText}
        sobretitulo={"ÚLTIMA ELABORAÇÃO  /  CTR-001"}
        titulo="Contrato de prestação de serviços"
        texto="Empresa Exemplo Ltda. · Última atualização em 18/06/2026"
        acao={<Botao variante="secundario" para="/elaboracao/revisao">Retomar elaboração</Botao>}
      />
      <Tabela
        titulo="Elaborações atuais"
        contagem={`${atual.length} registro`}
        linhas={atual}
        colunas={[
          { rotulo: "CONTRATO", celula: (c) => <CelulaPrincipal titulo={c.titulo} codigo={c.codigo} /> },
          { rotulo: "EMPRESA", largura: 190, celula: (c) => <Texto>{c.empresa}</Texto> },
          { rotulo: "RESPONSÁVEL", largura: 153, celula: (c) => <Texto>{c.responsavel}</Texto> },
          { rotulo: "STATUS", largura: 113, celula: (c) => <StatusContratoChip c={c} /> },
          { rotulo: "ATUALIZAÇÃO", largura: 105, celula: (c) => <Texto>{c.atualizacao}</Texto> },
          { rotulo: "ACESSO", largura: 70, celula: () => <LinkAcao para="/elaboracao/revisao">Abrir</LinkAcao> },
        ]}
      />
      <NotaContexto
        icone={ShieldCheck}
        titulo="A elaboração continua na revisão humana"
        texto="A minuta só é finalizada depois da aprovação de todas as cláusulas."
      />
    </Pagina>
  );
}

export function Historico() {
  return (
    <Pagina>
      <CabecalhoPagina trilha={TRILHA} titulo="Histórico" subtitulo="Consulte os contratos em qualquer estado e localize suas elaborações anteriores." />
      <Tabela
        titulo="Todos os contratos"
        contagem={`${CONTRATOS.length} registros`}
        linhas={CONTRATOS}
        colunas={[
          { rotulo: "CONTRATO", celula: (c) => <CelulaPrincipal titulo={c.titulo} codigo={c.codigo} /> },
          { rotulo: "EMPRESA", largura: 196, celula: (c) => <Texto>{c.empresa}</Texto> },
          { rotulo: "RESPONSÁVEL", largura: 145, celula: (c) => <Texto>{c.responsavel}</Texto> },
          { rotulo: "STATUS", largura: 112, celula: (c) => <StatusContratoChip c={c} /> },
          { rotulo: "ATUALIZAÇÃO", largura: 110, celula: (c) => <Texto>{c.atualizacao}</Texto> },
          {
            rotulo: "ACESSO",
            largura: 75,
            celula: (c) =>
              c.status === "andamento" ? (
                <LinkAcao para="/elaboracao/revisao">Abrir</LinkAcao>
              ) : c.status === "finalizado" ? (
                <LinkAcao para="/elaboracao/finalizados">Ver lista</LinkAcao>
              ) : (
                <Texto>—</Texto>
              ),
          },
        ]}
      />
      <NotaContexto icone={Clock} titulo="Arquivar preserva o registro" texto="A versão arquivada e os registros anteriores permanecem no histórico contratual." />
    </Pagina>
  );
}

export function Finalizados() {
  const lista = CONTRATOS.filter((c) => c.status === "finalizado");
  return (
    <Pagina>
      <CabecalhoPagina
        trilha={TRILHA}
        titulo="Contratos finalizados"
        subtitulo="Consulte as minutas concluídas. A assinatura é acompanhada em um domínio separado."
        acao={<Botao para="/formalizacao">Fila de assinaturas →</Botao>}
      />
      <Tabela
        titulo="Contratos concluídos"
        contagem={`${lista.length} registro`}
        linhas={lista}
        colunas={[
          { rotulo: "CONTRATO", celula: (c) => <CelulaPrincipal titulo={c.titulo} codigo={c.codigo} /> },
          { rotulo: "EMPRESA", largura: 192, celula: (c) => <Texto>{c.empresa}</Texto> },
          { rotulo: "RESPONSÁVEL", largura: 140, celula: (c) => <Texto>{c.responsavel}</Texto> },
          { rotulo: "CRIAÇÃO", largura: 105, celula: (c) => <Texto>{c.criacao ?? "—"}</Texto> },
          { rotulo: "FINALIZAÇÃO", largura: 106, celula: (c) => <Texto>{c.finalizacao ?? "—"}</Texto> },
          { rotulo: "STATUS", largura: 98, celula: (c) => <StatusContratoChip c={c} /> },
        ]}
      />
      <NotaContexto
        icone={PenLine}
        titulo="Finalizado não significa assinado"
        texto="O PDF definitivo conclui a elaboração. O envio e o retorno das assinaturas ficam na fila de formalização."
        acao={<Botao variante="secundario" para="/formalizacao">Acompanhar assinaturas</Botao>}
      />
    </Pagina>
  );
}
