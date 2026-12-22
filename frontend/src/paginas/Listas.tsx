import { Clock, FileText, PenLine, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Contrato } from "../api/contratos";
import { useContratos } from "../api/contratos";
import { Carregando, ChipElaboracao } from "../componentes/estados";
import { AlternarArquivados, Botao, CabecalhoPagina, CelulaPrincipal, Destaque, LinkAcao, NotaContexto, Pagina, Tabela, Texto } from "../componentes/ui";

const TRILHA = "01  /  ELABORAÇÃO CONTRATUAL";
const rotulo = (n: number) => (n === 1 ? "1 registro" : `${n} registros`);
const detalhes = (c: Contrato) => `/contratos/${c.codigo}`;

export function EmAndamento() {
  const ir = useNavigate();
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
          acao={<Botao variante="secundario" para={`/elaboracao/contrato/${ultima.codigo}`}>Retomar elaboração</Botao>}
        />
      )}
      <Tabela
        titulo="Elaborações atuais"
        vazio="Nenhuma elaboração em andamento."
        contagem={rotulo(atual.length)}
        linhas={atual}
        aoClicar={(c) => ir(detalhes(c))}
        colunas={[
          { rotulo: "CONTRATO", celula: (c) => <CelulaPrincipal titulo={c.titulo} codigo={c.codigo} /> },
          { rotulo: "EMPRESA", largura: 190, celula: (c) => <Texto>{c.empresa}</Texto> },
          { rotulo: "RESPONSÁVEL", largura: 153, celula: (c) => <Texto>{c.responsavel}</Texto> },
          { rotulo: "STATUS", largura: 130, celula: (c) => <ChipElaboracao c={c} /> },
          { rotulo: "ATUALIZAÇÃO", largura: 105, celula: (c) => <Texto>{c.atualizadoEm}</Texto> },
          { rotulo: "ACESSO", largura: 90, celula: (c) => <LinkAcao para={detalhes(c)}>Detalhes</LinkAcao> },
        ]}
      />
      <NotaContexto icone={ShieldCheck} titulo="A elaboração continua na revisão humana" texto="A minuta só é aprovada internamente depois da aprovação de todas as cláusulas." />
    </Pagina>
  );
}

export function Historico() {
  const ir = useNavigate();
  const { contratos, erro } = useContratos();
  const [verArquivados, setVerArquivados] = useState(false);
  if (!contratos) return <Carregando erro={erro} />;
  const arquivados = contratos.filter((c) => c.elaboracao === "Arquivada").length;
  const lista = contratos.filter((c) => (c.elaboracao === "Arquivada") === verArquivados);
  return (
    <Pagina>
      <CabecalhoPagina trilha={TRILHA} titulo="Histórico" subtitulo="Consulte os contratos em qualquer estado e localize suas elaborações anteriores." />
      <Tabela
        titulo={verArquivados ? "Contratos arquivados" : "Todos os contratos"}
        vazio="Nenhum contrato cadastrado."
        contagem={rotulo(lista.length)}
        linhas={lista}
        aoClicar={(c) => ir(detalhes(c))}
        colunas={[
          { rotulo: "CONTRATO", celula: (c) => <CelulaPrincipal titulo={c.titulo} codigo={c.codigo} /> },
          { rotulo: "EMPRESA", largura: 196, celula: (c) => <Texto>{c.empresa}</Texto> },
          { rotulo: "RESPONSÁVEL", largura: 145, celula: (c) => <Texto>{c.responsavel}</Texto> },
          { rotulo: "STATUS", largura: 150, celula: (c) => <ChipElaboracao c={c} /> },
          { rotulo: "ATUALIZAÇÃO", largura: 110, celula: (c) => <Texto>{c.atualizadoEm}</Texto> },
          { rotulo: "ACESSO", largura: 90, celula: (c) => <LinkAcao para={detalhes(c)}>Detalhes</LinkAcao> },
        ]}
      />
      <AlternarArquivados total={arquivados} aberto={verArquivados} aoAlternar={() => setVerArquivados((v) => !v)} />
      <NotaContexto icone={Clock} titulo="Arquivar preserva o registro" texto="A versão arquivada e os registros anteriores permanecem no histórico contratual." />
    </Pagina>
  );
}

export function Finalizados() {
  const ir = useNavigate();
  const { contratos, erro } = useContratos();
  if (!contratos) return <Carregando erro={erro} />;
  const lista = contratos.filter((c) => c.elaboracao === "Aprovada internamente");
  return (
    <Pagina>
      <CabecalhoPagina
        trilha={TRILHA}
        titulo="Contratos finalizados"
        subtitulo="Consulte as minutas concluídas. A assinatura é acompanhada em um domínio separado."
      />
      <Tabela
        titulo="Contratos concluídos"
        vazio="Nenhum contrato concluído ainda."
        contagem={rotulo(lista.length)}
        linhas={lista}
        aoClicar={(c) => ir(detalhes(c))}
        colunas={[
          { rotulo: "CONTRATO", celula: (c) => <CelulaPrincipal titulo={c.titulo} codigo={c.codigo} /> },
          { rotulo: "EMPRESA", largura: 192, celula: (c) => <Texto>{c.empresa}</Texto> },
          { rotulo: "RESPONSÁVEL", largura: 140, celula: (c) => <Texto>{c.responsavel}</Texto> },
          { rotulo: "CRIAÇÃO", largura: 105, celula: (c) => <Texto>{c.criadoEm}</Texto> },
          { rotulo: "FINALIZAÇÃO", largura: 106, celula: (c) => <Texto>{c.atualizadoEm}</Texto> },
          { rotulo: "STATUS", largura: 98, celula: (c) => <ChipElaboracao c={c} comoFinalizado /> },
          { rotulo: "ACESSO", largura: 90, celula: (c) => <LinkAcao para={detalhes(c)}>Detalhes</LinkAcao> },
        ]}
      />
      <NotaContexto icone={PenLine} titulo="Finalizado não significa assinado" texto="Abra os detalhes do contrato para ver a assinatura e a gestão operacional." />
    </Pagina>
  );
}
