import { FileText, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Botao, CabecalhoPagina, CelulaPrincipal, NotaContexto, Pagina, Tabela, Texto } from "../componentes/ui";
import { DOCUMENTOS, EMPRESAS, FUNCIONARIOS } from "../fixtures/dados";

const TRILHA = "01  /  BASE DE ELABORAÇÃO";

export function Empresas() {
  return (
    <Pagina>
      <CabecalhoPagina trilha={TRILHA} titulo="Empresas" subtitulo="Consulte os dados cadastrais e os documentos institucionais das empresas." />
      <Tabela
        titulo="Empresas cadastradas"
        contagem={`${EMPRESAS.length} registros`}
        linhas={EMPRESAS}
        colunas={[
          { rotulo: "EMPRESA", celula: (e) => <CelulaPrincipal titulo={e.nome} /> },
          { rotulo: "CNPJ", largura: 280, celula: (e) => <Texto>{e.cnpj}</Texto> },
          { rotulo: "CADASTRO", largura: 180, celula: (e) => <Texto>{e.cadastro}</Texto> },
        ]}
      />
      <NotaContexto
        icone={FileText}
        titulo="Documentos vinculados"
        texto="Consulte os documentos usados como referência na elaboração."
        acao={<Botao variante="secundario" para="/elaboracao/biblioteca">Abrir biblioteca</Botao>}
      />
    </Pagina>
  );
}

export function Funcionarios() {
  return (
    <Pagina>
      <CabecalhoPagina trilha={TRILHA} titulo="Funcionários" subtitulo="Identifique os responsáveis cadastrados e suas funções na Novale." />
      <Tabela
        titulo="Funcionários cadastrados"
        contagem={`${FUNCIONARIOS.length} registros`}
        linhas={FUNCIONARIOS}
        colunas={[
          { rotulo: "NOME", celula: (f) => <CelulaPrincipal titulo={f.nome} codigo={f.vinculo} /> },
          { rotulo: "SETOR", largura: 190, celula: (f) => <Texto>{f.setor}</Texto> },
          { rotulo: "CARGO OU FUNÇÃO", largura: 240, celula: (f) => <Texto>{f.cargo}</Texto> },
          { rotulo: "CADASTRO", largura: 110, celula: (f) => <Texto>{f.cadastro}</Texto> },
        ]}
      />
      <NotaContexto
        icone={ShieldCheck}
        titulo="Responsáveis no histórico"
        texto="O vínculo com um responsável ajuda a identificar quem acompanha cada elaboração."
        acao={<Botao variante="secundario" para="/elaboracao/historico">Consultar histórico</Botao>}
      />
    </Pagina>
  );
}

export function Biblioteca() {
  return (
    <Pagina>
      <CabecalhoPagina trilha={TRILHA} titulo="Biblioteca de documentos" subtitulo="Consulte documentos empresariais permanentes e suas versões." />
      <Tabela
        titulo="Documentos cadastrados"
        contagem={`${DOCUMENTOS.length} registros`}
        linhas={DOCUMENTOS}
        colunas={[
          { rotulo: "DOCUMENTO", celula: (d) => <CelulaPrincipal titulo={d.nome} codigo={d.codigo} /> },
          { rotulo: "EMPRESA", largura: 230, celula: (d) => <Texto>{d.empresa}</Texto> },
          { rotulo: "TIPO", largura: 150, celula: (d) => <Texto>{d.tipo}</Texto> },
          { rotulo: "INCLUSÃO", largura: 120, celula: (d) => <Texto>{d.inclusao}</Texto> },
          { rotulo: "VERSÃO", largura: 80, celula: (d) => <Texto>{d.versao}</Texto> },
        ]}
      />
      <NotaContexto
        icone={FileText}
        titulo="Biblioteca permanente"
        texto="Esses documentos pertencem aos cadastros das empresas. Anexos de conversa pertencem à elaboração."
        acao={<Botao variante="secundario" para="/elaboracao/empresas">Ver empresas</Botao>}
      />
    </Pagina>
  );
}

function Perfil({ titulo, linhas }: { titulo: string; linhas: [string, string][] }) {
  return (
    <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[11px] border border-nv-line bg-white">
      <h2 className="px-[18px] py-[14px] text-[16px] leading-[23px] font-semibold text-nv-ink">{titulo}</h2>
      {linhas.map(([rotulo, valor]): ReactNode => (
        <div key={rotulo} className="flex items-center gap-[10px] border-t border-nv-line px-[18px] py-[13px]">
          <span className="flex-1 text-[12px] leading-[17px] font-medium text-nv-muted">{rotulo}</span>
          <span className="text-[13px] leading-[19px] font-semibold whitespace-nowrap text-nv-ink">{valor}</span>
        </div>
      ))}
    </section>
  );
}

export function Configuracoes() {
  return (
    <Pagina>
      <CabecalhoPagina trilha={TRILHA} titulo="Configurações" subtitulo="Consulte as informações institucionais e o perfil administrativo." />
      <div className="flex w-full items-start gap-4">
        <Perfil
          titulo="Perfil institucional"
          linhas={[
            ["Nome da organização", "Novale"],
            ["Produto", "Novale Contratos"],
            ["Ambiente", "Interno"],
            ["Idioma da interface", "Português (Brasil)"],
            ["Contato institucional", "administracao@novale.test"],
          ]}
        />
        <Perfil
          titulo="Perfil administrativo"
          linhas={[
            ["Nome exibido", "Administrador"],
            ["Função", "Administração"],
            ["Organização", "Novale"],
          ]}
        />
      </div>
      <NotaContexto icone={ShieldCheck} titulo="Visualização demonstrativa" texto="As informações exibidas não são salvas nesta demonstração." />
    </Pagina>
  );
}
