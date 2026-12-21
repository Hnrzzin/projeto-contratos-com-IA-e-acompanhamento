import { Fragment, lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { Shell } from "./layout/Shell";
import { EntrarAdm, EntrarFuncionario } from "./paginas/Entrar";
import { Protegido } from "./componentes/Protegido";
import { Carregando } from "./componentes/estados";
import { LimiteDeErro } from "./componentes/LimiteDeErro";

// Cada tela carrega só quando é aberta (divide o pacote; a entrada e o Shell ficam fora para o login abrir logo).
const Configuracoes = lazy(() => import("./paginas/Base").then((m) => ({ default: m.Configuracoes })));
const Empresas = lazy(() => import("./paginas/Base").then((m) => ({ default: m.Empresas })));
const Funcionarios = lazy(() => import("./paginas/Base").then((m) => ({ default: m.Funcionarios })));
const DetalheContrato = lazy(() => import("./paginas/DetalheContrato").then((m) => ({ default: m.DetalheContrato })));
const Contratos = lazy(() => import("./paginas/Contratos").then((m) => ({ default: m.Contratos })));
const Hoje = lazy(() => import("./paginas/Hoje").then((m) => ({ default: m.Hoje })));
const ImportarContrato = lazy(() => import("./paginas/ImportarContrato").then((m) => ({ default: m.ImportarContrato })));
const Operacao = lazy(() => import("./paginas/Operacao").then((m) => ({ default: m.Operacao })));
const EmAndamento = lazy(() => import("./paginas/Listas").then((m) => ({ default: m.EmAndamento })));
const Finalizados = lazy(() => import("./paginas/Listas").then((m) => ({ default: m.Finalizados })));
const Historico = lazy(() => import("./paginas/Listas").then((m) => ({ default: m.Historico })));
const NovaElaboracao = lazy(() => import("./paginas/NovaElaboracao").then((m) => ({ default: m.NovaElaboracao })));
const Contrato = lazy(() => import("./paginas/Contrato").then((m) => ({ default: m.Contrato })));
const Acompanhamento = lazy(() => import("./paginas/Acompanhamento").then((m) => ({ default: m.Acompanhamento })));
const Empresa = lazy(() => import("./paginas/Empresa").then((m) => ({ default: m.Empresa })));
const DetalheEtapa = lazy(() => import("./paginas/Funcionario").then((m) => ({ default: m.DetalheEtapa })));
const EtapasDoContrato = lazy(() => import("./paginas/Funcionario").then((m) => ({ default: m.EtapasDoContrato })));
const MoldeFuncionario = lazy(() => import("./paginas/Funcionario").then((m) => ({ default: m.MoldeFuncionario })));
const Pendencias = lazy(() => import("./paginas/Funcionario").then((m) => ({ default: m.Pendencias })));
const HojeDoFuncionario = lazy(() => import("./paginas/Funcionario").then((m) => ({ default: m.HojeDoFuncionario })));
const Placeholder = lazy(() => import("./paginas/Placeholder").then((m) => ({ default: m.Placeholder })));

// Telas principais (D-50): Nova elaboração, Formalização e assinaturas, Gestão operacional.
// As demais rotas são placeholders até haver referência visual.
// Trocar de contrato remonta a tela: nada do anterior (confirmação aberta, link) fica valendo.
function PorCodigo({ children }: { children: ReactNode }) {
  return <Fragment key={useParams().codigo}>{children}</Fragment>;
}

export function App() {
  return (
    <LimiteDeErro>
    <Suspense fallback={<Carregando erro={null} />}>
    <Routes>
      <Route path="/entrar" element={<EntrarAdm />} />
      <Route path="/entrar/funcionario" element={<EntrarFuncionario />} />
      <Route path="/empresa/:token" element={<Empresa />} />
      <Route element={<Protegido papel="funcionario" />}>
        <Route path="/funcionario" element={<MoldeFuncionario />}>
          <Route index element={<Pendencias />} />
          <Route path="contrato/:codigo" element={<PorCodigo><EtapasDoContrato /></PorCodigo>} />
          <Route path="etapa/:id" element={<DetalheEtapa />} />
          <Route path="hoje" element={<HojeDoFuncionario />} />
        </Route>
      </Route>
      <Route element={<Protegido papel="adm" />}>
      <Route element={<Shell />}>
        <Route index element={<Navigate to="/hoje" replace />} />
        <Route path="/hoje" element={<Hoje />} />
        <Route path="/contratos" element={<Contratos />} />
        <Route path="/contratos/importar" element={<ImportarContrato />} />
        <Route path="/elaboracao/nova" element={<NovaElaboracao />} />
        <Route path="/contratos/:codigo" element={<PorCodigo><DetalheContrato /></PorCodigo>} />
        <Route path="/formalizacao" element={<Navigate to="/elaboracao/historico" replace />} />
        <Route path="/operacao" element={<Operacao />} />
        <Route path="/acompanhamento" element={<Acompanhamento />} />
        <Route path="/elaboracao/contrato/:codigo" element={<PorCodigo><Contrato /></PorCodigo>} />
        <Route path="/elaboracao/revisao" element={<Navigate to="/elaboracao/contrato/CTR-001" replace />} />
        <Route path="/elaboracao/minuta-prazo-aprovado" element={<Placeholder titulo="Minuta · Prazo aprovado" />} />
        <Route path="/elaboracao/em-andamento" element={<EmAndamento />} />
        <Route path="/elaboracao/historico" element={<Historico />} />
        <Route path="/elaboracao/finalizados" element={<Finalizados />} />
        <Route path="/elaboracao/empresas" element={<Empresas />} />
        <Route path="/elaboracao/funcionarios" element={<Funcionarios />} />
        <Route path="/elaboracao/configuracoes" element={<Configuracoes />} />
        <Route path="*" element={<Navigate to="/hoje" replace />} />
      </Route>
      </Route>
    </Routes>
    </Suspense>
    </LimiteDeErro>
  );
}
