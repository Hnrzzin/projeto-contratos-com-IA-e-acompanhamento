// O "hoje" do negócio é o de Brasília, não o do relógio em UTC.
const FORMATO = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
/** AAAA-MM-DD em America/Sao_Paulo. */
export const diaDeNegocio = (ms: number): string => FORMATO.format(new Date(ms));
