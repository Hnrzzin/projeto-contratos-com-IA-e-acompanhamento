// O PostgREST corta listas em 1000 linhas sem avisar: busca as páginas seguintes.
const PAGINA = 1000;

export async function lerTudo<T>(ler: (caminho: string) => Promise<T[]>, caminho: string): Promise<T[]> {
  const tudo: T[] = [];
  for (let inicio = 0; ; inicio += PAGINA) {
    const pagina = await ler(`${caminho}&limit=${PAGINA}&offset=${inicio}`);
    tudo.push(...pagina);
    if (pagina.length < PAGINA) return tudo;
  }
}
