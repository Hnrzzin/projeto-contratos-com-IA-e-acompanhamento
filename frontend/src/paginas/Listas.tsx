import { Clock, FileText, PenLine, ShieldCheck } from "lucide-react";
import type { Contrato } from "../api/contratos";
import { useContratos } from "../api/contratos";
import { Carregando, ChipElaboracao } from "../componentes/estados";
import { Botao, CabecalhoPagina, CelulaPrincipal, Destaque, LinkAcao, NotaContexto, Pagina, Tabela, Texto } from "../componentes/ui";

const TRILHA = "01  /  ELABORAÇÃO CONTRATUAL";
const rotulo = (n: number) => (n === 1 ? "1 registro" : `${n} registros`);
const abrir = (c: Contrato) => `/elaboracao/contrato/${c.codigo}`;

export function EmAndamento() {
  const { contratos, erro } = useContratos();
  if (!contratos) return <Carregando erro={erro} />;
  const atual = contratos.filter((c) => ["Em andamento", "Aguardando informações", "Em revisão"].includes(c.elaboracao));
  const ultima = [...atual].reverse()[0];
  return (
    <Pagina>
      <CabecalhoPagina
        trilha={TRILHA}
        titulo="Em andamento"
        subtitulo="Retome uma elaboração e acompanhe o estado da revisão."
        acao={<Botao para="/elaboracao/nova">Nova elaboração</Botao>}
      />
      {ultima && (
        <Destaque
          icone={FileText}
          sobretitulo={`ÚLTIMA ELABORAÇÃO  /  ${ultima.codigo}`}
          titulo={ultima.titulo}
          texto={`${ultima.empresa} · Última atualização em ${ultima.atualizadoEm}`}
          acao={<Botao variante="secundario" para={abrir(ultima)}>Retomar elaboração</Botao>}
        />
      )}
      <Tabela
        titulo="Elaborações atuais"
        contagem={rotulo(atual.length)}
        linhas={atual}
        colunas={[
          { rotulo: "CONTRATO", celula: (c) => <CelulaPrincipal titulo={c.titulo} codigo={c.codigo} /> },
          { rotulo: "EMPRESA", largura: 190, celula: (c) => <Texto>{c.empresa}</Texto> },
          { rotulo: "RESPONSÁVEL", largura: 153, celula: (c) => <Texto>{c.responsavel}</Texto> },
          { rotulo: "STATUS", largura: 130, celula: (c) => <ChipElaboracao c={c} /> },
          { rotulo: "ATUALIZAÇÃO", largura: 105, celula: (c) => <Texto>{c.atualizadoEm}</Texto> },
          { rotulo: "ACESSO", largura: 70, celula: (c) => <LinkAcao para={abrir(c)}>Abrir</LinkAcao> },
        ]}
      />
      <NotaContexto icone={ShieldCheck} titulo="A elaboração continua na revisão humana" texto="A minuta só é aprovada internamente depois da aprovação de todas as cláusulas." />
    </Pagina>
  );
}

export function Historico() {
  const { contratos, erro } = useContratos();
  if (!contratos) return <Carregando erro={erro} />;
  return (
    <Pagina>
      <CabecalhoPagina trilha={TRILHA} titulo="Histórico" subtitulo="Consulte os contratos em qualquer estado e localize suas elaborações anteriores." />
      <Tabela
        titulo="Todos os contratos"
        contagem={rotulo(contratos.length)}
        linhas={contratos}
        colunas={[
          { rotulo: "CONTRATO", celula: (c) => <CelulaPrincipal titulo={c.titulo} codigo={c.codigo} /> },
          { rotulo: "EMPRESA", largura: 196, celula: (c) => <Texto>{c.empresa}</Texto> },
          { rotulo: "RESPONSÁVEL", largura: 145, celula: (c) => <Texto>{c.responsavel}</Texto> },
          { rotulo: "STATUS", largura: 150, celula: (c) => <ChipElaboracao c={c} /> },
          { rotulo: "ATUALIZAÇÃO", largura: 110, celula: (c) => <Texto>{c.atualizadoEm}</Texto> },
          {
            rotulo: "ACESSO",
            largura: 90,
            celula: (c) =>
              c.elaboracao === "Arquivada" ? (
                <Texto>—</Texto>
              ) : c.etapa === "formalizacao" ? (
                <LinkAcao para="/formalizacao">Ver lista</LinkAcao>
              ) : (
                <LinkAcao para={abrir(c)}>{c.elaboracao === "Aprovada internamente" ? "Ver" : "Abrir"}</LinkAcao>
              ),
          },
        ]}
      />
      <NotaContexto icone={Clock} titulo="Arquivar preserva o registro" texto="A versão arquivada e os registros anteriores permanecem no histórico contratual." />
    </Pagina>
  );
}

export function Finalizados() {
  const { contratos, erro } = useContratos();
  if (!contratos) return <Carregando erro={erro} />;
  const lista = contratos.filter((c) => c.elaboracao === "Aprovada internamente");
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
        contagem={rotulo(lista.length)}
        linhas={lista}
        colunas={[
          { rotulo: "CONTRATO", celula: (c) => <CelulaPrincipal titulo={c.titulo} codigo={c.codigo} /> },
          { rotulo: "EMPRESA", largura: 192, celula: (c) => <Texto>{c.empresa}</Texto> },
          { rotulo: "RESPONSÁVEL", largura: 140, celula: (c) => <Texto>{c.responsavel}</Texto> },
          { rotulo: "CRIAÇÃO", largura: 105, celula: (c) => <Texto>{c.criadoEm}</Texto> },
          { rotulo: "FINALIZAÇÃO", largura: 106, celula: (c) => <Texto>{c.atualizadoEm}</Texto> },
          { rotulo: "STATUS", largura: 98, celula: (c) => <ChipElaboracao c={c} comoFinalizado /> },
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
