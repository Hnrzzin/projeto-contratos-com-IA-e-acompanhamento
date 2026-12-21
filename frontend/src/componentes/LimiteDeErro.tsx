import { Component, type ErrorInfo, type ReactNode } from "react";

/** Rede de segurança: um erro de renderização em qualquer tela vira esta mensagem, em vez de tela branca. Não mostra detalhes técnicos ao usuário. */
export class LimiteDeErro extends Component<{ children: ReactNode }, { falhou: boolean }> {
  state = { falhou: false };
  static getDerivedStateFromError() {
    return { falhou: true };
  }
  componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error("Erro de tela:", erro.message, info.componentStack);
  }
  render() {
    if (!this.state.falhou) return this.props.children;
    return (
      <div role="alert" className="mx-auto mt-16 flex max-w-[480px] flex-col gap-3 rounded-[10px] border border-nv-line bg-white px-6 py-5">
        <p className="text-[15px] font-semibold text-nv-ink">Algo deu errado nesta tela.</p>
        <p className="text-[13px] text-nv-muted">O que já foi salvo continua salvo. Recarregue a página; se continuar, avise a administradora.</p>
        <button type="button" onClick={() => window.location.reload()} className="w-fit cursor-pointer rounded-[7px] bg-nv-primary px-3 py-2 text-[13px] font-semibold text-white hover:brightness-110">
          Recarregar
        </button>
      </div>
    );
  }
}
