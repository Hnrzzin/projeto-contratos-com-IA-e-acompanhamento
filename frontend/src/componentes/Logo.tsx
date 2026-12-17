/** Logotipo oficial da Novale (public/novale-logo.jpg). `fundo`: em qual fundo ele aparece. */
export function Logo({ fundo = "claro", altura = 28, className = "" }: { fundo?: "claro" | "escuro"; altura?: number; className?: string }) {
  return <img src="/novale-logo.jpg" alt="Novale" height={altura} style={{ height: altura, width: "auto" }} className={`${fundo === "claro" ? "logo-claro" : "logo-escuro"} select-none ${className}`} draggable={false} />;
}
