import { Navigate, Route, Routes } from "react-router-dom";
import { Shell } from "./layout/Shell";
import { Placeholder } from "./paginas/Placeholder";

// Bloco 1: estrutura e menu. As telas reais entram nos blocos seguintes.
export function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Navigate to="/elaboracao/nova" replace />} />
        <Route path="/elaboracao/nova" element={<Placeholder titulo="Nova elaboração" />} />
        <Route path="/elaboracao/revisao" element={<Placeholder titulo="Revisão da minuta" />} />
        <Route path="/elaboracao/em-andamento" element={<Placeholder titulo="Em andamento" />} />
        <Route path="/elaboracao/historico" element={<Placeholder titulo="Histórico" />} />
        <Route path="/elaboracao/finalizados" element={<Placeholder titulo="Contratos finalizados" />} />
        <Route path="/elaboracao/empresas" element={<Placeholder titulo="Empresas" />} />
        <Route path="/elaboracao/funcionarios" element={<Placeholder titulo="Funcionários" />} />
        <Route path="/elaboracao/biblioteca" element={<Placeholder titulo="Biblioteca de documentos" />} />
        <Route path="/elaboracao/configuracoes" element={<Placeholder titulo="Configurações" />} />
        <Route path="/formalizacao" element={<Placeholder titulo="Fila de assinaturas" />} />
        <Route path="/operacao" element={<Placeholder titulo="Carteira de contratos" />} />
        <Route path="/elaboracao/minuta-prazo-aprovado" element={<Placeholder titulo="Minuta · Prazo aprovado" />} />
        <Route path="*" element={<Navigate to="/elaboracao/nova" replace />} />
      </Route>
    </Routes>
  );
}
