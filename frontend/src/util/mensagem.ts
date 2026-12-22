// Organiza o texto corrido do assistente em blocos, sem mudar o que foi gravado.
export type Item = { rotulo?: string; texto: string };
export type Bloco = { tipo: "p" | "aviso" | "nota"; texto: string } | { tipo: "lista"; itens: Item[] };

const FALTA = /Para o contrato sair completo, ainda preciso de — (.+?)\. (?=Pode responder)/s;
const MARCAS = / (?=Atenção: |A IA não respondeu|Usei o anexo |Li o anexo |O texto do anexo |Os dados essenciais já constam|Pode responder aqui)/;

function trecho(t: string): Bloco[] {
  return t.split(MARCAS).flatMap((parte) =>
    parte.split("\n").reduce<Bloco[]>((saida, linha) => {
      const l = linha.trim();
      if (!l) return saida;
      const item = /^(?:[-•*]|\d+[.)])\s+(.*)$/.exec(l);
      const ultimo = saida.at(-1);
      if (item) {
        if (ultimo?.tipo === "lista") ultimo.itens.push({ texto: item[1]! });
        else saida.push({ tipo: "lista", itens: [{ texto: item[1]! }] });
      } else {
        const tipo = /^(Atenção:|A IA não respondeu)/.test(l) ? "aviso" : /^(Usei o anexo|Li o anexo|O texto do anexo)/.test(l) ? "nota" : "p";
        saida.push({ tipo, texto: l });
      }
      return saida;
    }, []),
  );
}

export function blocos(texto: string): Bloco[] {
  const limpo = texto.replace(/\*\*/g, "");
  const falta = FALTA.exec(limpo);
  if (!falta) return trecho(limpo);
  const itens = falta[1]!.split("; ").map((g) => {
    const [rotulo, ...resto] = g.split(": ");
    return { rotulo, texto: resto.join(": ") };
  });
  return [
    ...trecho(limpo.slice(0, falta.index).trim()),
    { tipo: "p", texto: "Para o contrato sair completo, ainda preciso de:" },
    { tipo: "lista", itens },
    ...trecho(limpo.slice(falta.index + falta[0].length)),
  ];
}
