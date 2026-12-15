import { Navigate, Route, Routes } from "react-router-dom";
import { Shell } from "./layout/Shell";
import { Formalizacao, Operacao } from "./paginas/Dominios";
import { NovaElaboracao } from "./paginas/NovaElaboracao";
import { Placeholder } from "./paginas/Placeholder";

// Telas principais (D-50): Nova elaboração, Formalização e assinaturas, Gestão operacional.
// As demais rotas são placeholders até haver referência visual.
export function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Navigate to="/elaboracao/nova" replace />} />
        <Route path="/elaboracao/nova" element={<NovaElaboracao />} />
        <Route path="/formalizacao" element={<Formalizacao />} />
        <Route path="/operacao" element={<Operacao />} />
        <Route path="/elaboracao/revisao" element={<Placeholder titulo="Revisão da minuta" />} />
        <Route path="/elaboracao/em-andamento" element={<Placeholder titulo="Em andamento" />} />
        <Route path="/elaboracao/historico" element={<Placeholder titulo="Histórico" />} />
        <Route path="/elaboracao/finalizados" element={<Placeholder titulo="Contratos finalizados" />} />
        <Route path="/elaboracao/empresas" element={<Placeholder titulo="Empresas" />} />
        <Route path="/elaboracao/funcionarios" element={<Placeholder titulo="Funcionários" />} />
        <Route path="/elaboracao/biblioteca" element={<Placeholder titulo="Biblioteca de documentos" />} />
        <Route path="/elaboracao/configuracoes" element={<Placeholder titulo="Configurações" />} />
        <Route path="*" element={<Navigate to="/elaboracao/nova" replace />} />
      </Route>
    </Routes>
  );
}
