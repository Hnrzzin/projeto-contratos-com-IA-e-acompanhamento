import { useEffect, useState } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { chamar, ErroApi, sessao, SESSAO_EXPIRADA, type Papel } from "../api/backend";
import { EntrarAdm, EntrarFuncionario } from "../paginas/Entrar";

/** Barra a rota sem sessão válida do papel pedido. A proteção real é do backend; isto só evita telas vazias. */
export function Protegido({ papel }: { papel: Papel }) {
  const [estado, setEstado] = useState<"verificando" | "ok" | "negado" | "sem-servidor">("verificando");
  const [expirou, setExpirou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let vivo = true;
    if (!sessao.token()) return setEstado("negado");
    chamar<{ papel: Papel }>("/auth/eu")
      .then((u) => vivo && setEstado(u.papel === papel ? "ok" : "negado"))
      .catch((e: unknown) => {
        if (!vivo) return;
        // Só a recusa da sessão apaga o token; servidor fora do ar não faz logout.
        if (e instanceof ErroApi && (e.status === 401 || e.status === 403)) {
          sessao.limpar();
          setEstado("negado");
        } else setEstado("sem-servidor");
      });
    return () => {
      vivo = false;
    };
  }, [papel, tentativa]);
  useEffect(() => {
    const aoExpirar = () => setExpirou(true);
    window.addEventListener(SESSAO_EXPIRADA, aoExpirar);
    return () => window.removeEventListener(SESSAO_EXPIRADA, aoExpirar);
  }, []);
  if (estado === "verificando") return <p className="px-[34px] pt-[31px] text-[13px] text-nv-muted">Carregando…</p>;
  if (estado === "sem-servidor")
    return (
      <div role="alert" className="flex flex-col items-start gap-3 px-[34px] pt-[31px] text-[13px] text-nv-ink">
        <p>Não foi possível confirmar a sessão: o servidor não respondeu.</p>
        <button type="button" onClick={() => { setEstado("verificando"); setTentativa((v) => v + 1); }} className="rounded-[7px] bg-nv-primary px-3 py-2 font-semibold text-white">Tentar de novo</button>
      </div>
    );
  if (estado === "negado") return <Navigate to={papel === "adm" ? "/entrar" : "/entrar/funcionario"} replace />;
  const Entrar = papel === "adm" ? EntrarAdm : EntrarFuncionario;
  return (
    <>
      <Outlet />
      {expirou && (
        <div role="dialog" aria-modal="true" aria-label="Sessão expirada: entre de novo" className="fixed inset-0 z-[60] overflow-auto">
          <Entrar aoEntrar={() => setExpirou(false)} />
        </div>
      )}
    </>
  );
}
