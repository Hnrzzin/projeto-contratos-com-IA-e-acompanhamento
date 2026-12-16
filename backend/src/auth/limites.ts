// T-028: limites de pedidos e de tentativas, em memória (um processo). Valores em validação (não aprovados).

export const LIMITES = {
  /** Intervalo mínimo entre dois pedidos de código para o mesmo e-mail. */
  intervaloPedidoMs: 60_000,
  /** Máximo de pedidos de código por e-mail na janela de uma hora. */
  pedidosPorHora: 5,
  /** Máximo de códigos errados por e-mail antes de bloquear. */
  tentativasErradas: 5,
  /** Duração do bloqueio após exceder as tentativas e janela de contagem. */
  janelaTentativasMs: 10 * 60_000,
} as const;

export class Limitador {
  private pedidos = new Map<string, number[]>();
  private erros = new Map<string, number[]>();

  constructor(private agora: () => number = Date.now) {}

  private recentes(mapa: Map<string, number[]>, chave: string, janelaMs: number): number[] {
    const limite = this.agora() - janelaMs;
    const lista = (mapa.get(chave) ?? []).filter((t) => t > limite);
    mapa.set(chave, lista);
    return lista;
  }

  /** Registra e libera, ou devolve false se o pedido excede o intervalo ou o total por hora. */
  permitirPedido(chave: string): boolean {
    const hora = this.recentes(this.pedidos, chave, 3_600_000);
    const ultimo = hora[hora.length - 1];
    if (ultimo !== undefined && this.agora() - ultimo < LIMITES.intervaloPedidoMs) return false;
    if (hora.length >= LIMITES.pedidosPorHora) return false;
    hora.push(this.agora());
    return true;
  }

  bloqueadoPorErros(chave: string): boolean {
    return this.recentes(this.erros, chave, LIMITES.janelaTentativasMs).length >= LIMITES.tentativasErradas;
  }

  registrarErro(chave: string): void {
    this.recentes(this.erros, chave, LIMITES.janelaTentativasMs).push(this.agora());
  }

  zerarErros(chave: string): void {
    this.erros.delete(chave);
  }
}
