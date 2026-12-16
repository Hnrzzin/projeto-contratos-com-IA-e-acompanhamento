import { useEffect, useState } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { chamar, sessao, type Papel } from "../api/backend";

/** Barra a rota sem sessão válida do papel pedido. A proteção real é do backend; isto só evita telas vazias. */
export function Protegido({ papel }: { papel: Papel }) {
  const [estado, setEstado] = useState<"verificando" | "ok" | "negado">("verificando");
  useEffect(() => {
    let vivo = true;
    if (!sessao.token()) return setEstado("negado");
    chamar<{ papel: Papel }>("/auth/eu")
      .then((u) => vivo && setEstado(u.papel === papel ? "ok" : "negado"))
      .catch(() => {
        sessao.limpar();
        if (vivo) setEstado("negado");
      });
    return () => {
      vivo = false;
    };
  }, [papel]);
  if (estado === "verificando") return <p className="px-[34px] pt-[31px] text-[13px] text-nv-muted">Carregando…</p>;
  if (estado === "negado") return <Navigate to={papel === "adm" ? "/entrar" : "/entrar/funcionario"} replace />;
  return <Outlet />;
}
