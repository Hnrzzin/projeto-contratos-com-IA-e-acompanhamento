import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { chamar, ErroApi, sessao } from "../api/backend";

type Entrada = { accessToken: string };
const msg = (e: unknown) => (e instanceof ErroApi ? e.message : "Não foi possível concluir. Tente de novo.");

function Cartao({ titulo, texto, children }: { titulo: string; texto: string; children: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-nv-bg px-4 py-10">
      <div className="flex w-full max-w-[400px] flex-col gap-5 rounded-[12px] border border-nv-line bg-white p-7">
        <div className="flex flex-col gap-1">
          <p className="text-[10px] font-bold tracking-[1.45px] text-nv-primary">NOVALE CONTRATOS</p>
          <h1 className="text-[24px] leading-[32px] font-semibold text-nv-ink">{titulo}</h1>
          <p className="text-[13px] leading-[19px] text-nv-muted">{texto}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

function Campo({ rotulo, valor, aoMudar, tipo = "text", dica }: { rotulo: string; valor: string; aoMudar: (v: string) => void; tipo?: string; dica?: string }) {
  return (
    <label className="flex flex-col gap-1 text-[12px] font-semibold text-nv-ink">
      {rotulo}
      <input
        type={tipo}
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
        inputMode={dica === "codigo" ? "numeric" : undefined}
        autoComplete={tipo === "password" ? "current-password" : "off"}
        className="rounded-[7px] border border-nv-btn-line px-3 py-2 text-[14px] font-normal text-nv-ink outline-none focus:border-nv-primary"
      />
    </label>
  );
}

const Aviso = ({ children }: { children: ReactNode }) => (
  <p role="status" className="rounded-[7px] bg-nv-pend-bg px-3 py-2 text-[12px] text-nv-pend-fg">
    {children}
  </p>
);

/** Entrada do ADM: e-mail e senha (D-53). */
export function EntrarAdm() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const ir = useNavigate();
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.includes("@") || !senha) return setErro("Informe e-mail e senha.");
    try {
      const r = await chamar<Entrada>("/auth/adm/entrar", { metodo: "POST", corpo: { email, senha }, autenticado: false });
      sessao.guardar(r.accessToken);
      ir("/elaboracao/nova");
    } catch (x) {
      setErro(msg(x));
    }
  };
  return (
    <Cartao titulo="Entrar como administrador" texto="Use o e-mail e a senha do administrador.">
      <form onSubmit={enviar} className="flex flex-col gap-4">
        <Campo rotulo="E-mail" valor={email} aoMudar={setEmail} tipo="email" />
        <Campo rotulo="Senha" valor={senha} aoMudar={setSenha} tipo="password" />
        {erro && <Aviso>{erro}</Aviso>}
        <button type="submit" className="rounded-[7px] bg-nv-primary px-3 py-2 text-[13px] font-semibold text-white hover:brightness-110">
          Entrar
        </button>
      </form>
      <Link to="/entrar/funcionario" className="text-[12px] font-semibold text-nv-primary">
        Sou funcionário
      </Link>
    </Cartao>
  );
}

/** Entrada do funcionário: e-mail → código de 6 dígitos (D-53). */
export function EntrarFuncionario() {
  const [email, setEmail] = useState("");
  const [codigo, setCodigo] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState("");
  const ir = useNavigate();
  const pedir = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.includes("@")) return setErro("Informe um e-mail válido.");
    try {
      await chamar("/auth/funcionario/codigo", { metodo: "POST", corpo: { email }, autenticado: false });
      setErro("");
      setEnviado(true);
    } catch (x) {
      setErro(msg(x));
    }
  };
  const verificar = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(codigo)) return setErro("O código tem 6 dígitos.");
    try {
      const r = await chamar<Entrada>("/auth/funcionario/verificar", { metodo: "POST", corpo: { email, codigo }, autenticado: false });
      sessao.guardar(r.accessToken);
      ir("/funcionario");
    } catch (x) {
      setErro(msg(x));
    }
  };
  return (
    <Cartao titulo="Entrar como funcionário" texto="Enviaremos um código de 6 dígitos para o seu e-mail cadastrado.">
      {!enviado ? (
        <form onSubmit={pedir} className="flex flex-col gap-4">
          <Campo rotulo="E-mail" valor={email} aoMudar={setEmail} tipo="email" />
          {erro && <Aviso>{erro}</Aviso>}
          <button type="submit" className="rounded-[7px] bg-nv-primary px-3 py-2 text-[13px] font-semibold text-white hover:brightness-110">
            Receber código
          </button>
        </form>
      ) : (
        <form onSubmit={verificar} className="flex flex-col gap-4">
          <Aviso>Se o e-mail estiver cadastrado e ativo, o código foi enviado.</Aviso>
          <Campo rotulo="Código de 6 dígitos" valor={codigo} aoMudar={(v) => setCodigo(v.replace(/\D/g, "").slice(0, 6))} dica="codigo" />
          {erro && <Aviso>{erro}</Aviso>}
          <button type="submit" className="rounded-[7px] bg-nv-primary px-3 py-2 text-[13px] font-semibold text-white hover:brightness-110">
            Entrar
          </button>
        </form>
      )}
      <Link to="/entrar" className="text-[12px] font-semibold text-nv-primary">
        Sou administrador
      </Link>
    </Cartao>
  );
}
