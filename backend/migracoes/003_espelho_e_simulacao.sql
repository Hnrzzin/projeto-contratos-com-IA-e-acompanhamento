-- Identificador estável do espelho no Supabase (INT-02) e marca de minuta vinda do modelo simulado (FUN-01).
-- Só acrescenta colunas. Contratos antigos ficam com NULL e seguem ligados pelo código, com conferência do título.
ALTER TABLE contratos ADD COLUMN espelho_id TEXT;
ALTER TABLE contratos ADD COLUMN minuta_simulada INTEGER;
-- INT-03: importação retomável. `pendente` esconde o que ainda não terminou; a chave reconhece a repetição do mesmo pedido.
ALTER TABLE contratos ADD COLUMN importacao_chave TEXT;
ALTER TABLE contratos ADD COLUMN importacao_pendente INTEGER;
