// Conferência SÓ DE LEITURA entre o banco local (elaboração), o Postgres (espelho) e o bucket de arquivos. Nunca grava nem apaga:
// só aponta diferenças para a pessoa decidir (D-128: a limpeza de arquivos sem vínculo segue não implementada).
import type { Contrato } from "../tipos.js";

export interface EspelhoPg { id: string; origemCodigo: string | null; ativo: boolean }
export interface VersaoPg { contratoId: string; tipo: string; versao: number; caminho: string; hash: string | null }
export interface DadosParaConferir {
  locais: Pick<Contrato, "codigo" | "etapa" | "elaboracao" | "origem" | "espelhoId" | "importacaoPendente">[];
  espelhos: EspelhoPg[];
  versoes: VersaoPg[];
  objetos: string[];
  /** Hash SHA-256 do arquivo no bucket; ausente = não conferir hash. `null` = não foi possível ler o arquivo. */
  hashDoObjeto?: (caminho: string) => Promise<string | null>;
}

export interface RelatorioConferencia {
  contratosSemEspelho: string[];
  espelhosSemContratoLocal: string[];
  versoesSemArquivo: { contratoId: string; tipo: string; versao: number }[];
  arquivosSemVinculo: string[];
  hashDivergente: { contratoId: string; tipo: string; versao: number }[];
  hashNaoConferido: number;
  conferidos: { contratos: number; espelhos: number; versoes: number; arquivos: number };
}

export async function conferir(d: DadosParaConferir): Promise<RelatorioConferencia> {
  const idsEspelho = new Set(d.espelhos.map((e) => e.id));
  const origens = new Set(d.espelhos.map((e) => e.origemCodigo).filter((x): x is string => !!x));
  const locais = d.locais.filter((c) => !c.importacaoPendente);
  const codigosLocais = new Set(d.locais.map((c) => c.codigo));
  // Contrato ainda em elaboração (antes da formalização) legitimamente não tem espelho: só conta quem já deveria ter.
  const devia = (c: (typeof locais)[number]) => c.origem === "importado" || c.etapa === "formalizacao" || c.etapa === "gestao";
  const contratosSemEspelho = locais
    .filter((c) => devia(c) && c.elaboracao !== "Arquivada" && !(c.espelhoId && idsEspelho.has(c.espelhoId)) && !origens.has(c.codigo))
    .map((c) => c.codigo);
  const espelhosSemContratoLocal = d.espelhos.filter((e) => e.origemCodigo && !codigosLocais.has(e.origemCodigo)).map((e) => e.origemCodigo!);
  const objetos = new Set(d.objetos);
  const caminhosVinculados = new Set(d.versoes.map((v) => v.caminho));
  const versoesSemArquivo = d.versoes.filter((v) => !objetos.has(v.caminho)).map(({ contratoId, tipo, versao }) => ({ contratoId, tipo, versao }));
  const arquivosSemVinculo = d.objetos.filter((o) => !caminhosVinculados.has(o));
  const hashDivergente: RelatorioConferencia["hashDivergente"] = [];
  let hashNaoConferido = 0;
  if (d.hashDoObjeto) {
    for (const v of d.versoes) {
      if (!objetos.has(v.caminho)) continue;
      if (!v.hash) { hashNaoConferido++; continue; } // versão antiga sem hash gravado
      const h = await d.hashDoObjeto(v.caminho);
      if (h === null) hashNaoConferido++;
      else if (h !== v.hash) hashDivergente.push({ contratoId: v.contratoId, tipo: v.tipo, versao: v.versao });
    }
  }
  return { contratosSemEspelho, espelhosSemContratoLocal, versoesSemArquivo, arquivosSemVinculo, hashDivergente, hashNaoConferido, conferidos: { contratos: locais.length, espelhos: d.espelhos.length, versoes: d.versoes.length, arquivos: d.objetos.length } };
}
