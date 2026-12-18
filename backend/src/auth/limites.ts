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
  /** Teto de tentativas erradas por e-mail somando todos os endereços (o bloqueio normal é por e-mail + IP). */
  tentativasPorEmail: 50,
} as const;

export class Limitador {
  private pedidos = new Map<string, number[]>();
  private erros = new Map<string, number[]>();

  constructor(private agora: () => number = Date.now) {}

  private recentes(mapa: Map<string, number[]>, chave: string, janelaMs: number): number[] {
    const limite = this.agora() - janelaMs;
    const lista = (mapa.get(chave) ?? []).filter((t) => t > limite);
    if (lista.length > 0) mapa.set(chave, lista);
    else mapa.delete(chave); // sem isso, e-mails aleatórios acumulam na memória
    return lista;
  }

  /** Registra e libera, ou devolve false se o pedido excede o intervalo ou o total por hora. */
  permitirPedido(chave: string): boolean {
    const hora = this.recentes(this.pedidos, chave, 3_600_000);
    const ultimo = hora[hora.length - 1];
    if (ultimo !== undefined && this.agora() - ultimo < LIMITES.intervaloPedidoMs) return false;
    if (hora.length >= LIMITES.pedidosPorHora) return false;
    hora.push(this.agora());
    this.pedidos.set(chave, hora);
    return true;
  }

  /** Conta a tentativa antes de ir ao provedor (pedidos simultâneos não escapam); quem acerta zera. */
  tentar(email: string, ip: string): boolean {
    const par = this.recentes(this.erros, `${email}|${ip}`, LIMITES.janelaTentativasMs);
    const total = this.recentes(this.erros, email, LIMITES.janelaTentativasMs);
    if (par.length >= LIMITES.tentativasErradas || total.length >= LIMITES.tentativasPorEmail) return false;
    par.push(this.agora());
    total.push(this.agora());
    this.erros.set(`${email}|${ip}`, par);
    this.erros.set(email, total);
    return true;
  }

  zerarErros(email: string, ip: string): void {
    this.erros.delete(`${email}|${ip}`);
    this.erros.delete(email);
  }
}
