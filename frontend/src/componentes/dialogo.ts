// Janelinha do sistema no lugar das caixas do navegador. <dialog> nativo: prende o foco e fecha com Esc.
type Opcoes = { titulo: string; texto: string; itens?: string[]; sim?: string; nao?: string | null };

function criar<K extends keyof HTMLElementTagNameMap>(tag: K, classes: string, texto = "") {
  const el = document.createElement(tag);
  el.className = classes;
  el.textContent = texto; // nunca innerHTML: nomes de arquivo e títulos vêm de fora
  return el;
}

export function confirmar({ titulo, texto, itens = [], sim = "Continuar", nao = "Cancelar" }: Opcoes): Promise<boolean> {
  const janela = criar("dialog", "m-auto max-h-[85vh] w-[min(440px,92vw)] overflow-auto rounded-xl border border-nv-line bg-white p-0 shadow-xl backdrop:bg-black/40");
  const forma = criar("form", "flex flex-col gap-3 p-5");
  forma.method = "dialog";
  janela.setAttribute("aria-label", titulo);
  forma.append(criar("h2", "text-[16px] leading-[23px] font-semibold text-nv-ink", titulo), criar("p", "text-[13px] leading-[19px] text-nv-muted", texto));
  if (itens.length) {
    const lista = criar("ul", "flex flex-col gap-1 rounded-[8px] bg-nv-pend-bg px-3 py-2 text-[12px] leading-[17px] font-semibold text-nv-pend-fg");
    lista.append(...itens.map((i) => criar("li", "", i)));
    forma.append(lista);
  }
  const botoes = criar("div", "mt-1 flex flex-wrap justify-end gap-2");
  if (nao !== null) {
    const b = criar("button", "cursor-pointer rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off", nao);
    b.value = "nao";
    botoes.append(b);
  }
  const b = criar("button", "cursor-pointer rounded-[7px] bg-nv-primary px-3 py-2 text-[12px] font-semibold text-white hover:brightness-110", sim);
  b.value = "sim";
  botoes.append(b);
  forma.append(botoes);
  janela.append(forma);
  document.body.append(janela);
  return new Promise((resolver) => {
    janela.addEventListener("close", () => { janela.remove(); resolver(janela.returnValue === "sim"); });
    janela.showModal();
  });
}

export const avisar = (titulo: string, texto: string) => confirmar({ titulo, texto, sim: "Entendi", nao: null });
