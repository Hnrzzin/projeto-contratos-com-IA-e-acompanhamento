import { Fragment, type ReactNode } from "react";
import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { Shell } from "./layout/Shell";
import { Configuracoes, Empresas, Funcionarios } from "./paginas/Base";
import { DetalheContrato } from "./paginas/DetalheContrato";
import { Contratos } from "./paginas/Contratos";
import { Hoje } from "./paginas/Hoje";
import { ImportarContrato } from "./paginas/ImportarContrato";
import { Operacao } from "./paginas/Operacao";
import { EmAndamento, Finalizados, Historico } from "./paginas/Listas";
import { NovaElaboracao } from "./paginas/NovaElaboracao";
import { Contrato } from "./paginas/Contrato";
import { Acompanhamento } from "./paginas/Acompanhamento";
import { Empresa } from "./paginas/Empresa";
import { EntrarAdm, EntrarFuncionario } from "./paginas/Entrar";
import { Protegido } from "./componentes/Protegido";
import { DetalheEtapa, EtapasDoContrato, MoldeFuncionario, Pendencias } from "./paginas/Funcionario";
import { Placeholder } from "./paginas/Placeholder";

// Telas principais (D-50): Nova elaboração, Formalização e assinaturas, Gestão operacional.
// As demais rotas são placeholders até haver referência visual.
// Trocar de contrato remonta a tela: nada do anterior (confirmação aberta, link) fica valendo.
function PorCodigo({ children }: { children: ReactNode }) {
  return <Fragment key={useParams().codigo}>{children}</Fragment>;
}

export function App() {
  return (
    <Routes>
      <Route path="/entrar" element={<EntrarAdm />} />
      <Route path="/entrar/funcionario" element={<EntrarFuncionario />} />
      <Route path="/empresa/:token" element={<Empresa />} />
      <Route element={<Protegido papel="funcionario" />}>
        <Route path="/funcionario" element={<MoldeFuncionario />}>
          <Route index element={<Pendencias />} />
          <Route path="contrato/:codigo" element={<PorCodigo><EtapasDoContrato /></PorCodigo>} />
          <Route path="etapa/:id" element={<DetalheEtapa />} />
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
  );
}
