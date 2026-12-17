-- Contrato importado (já assinado): marca de origem e dados básicos digitados. Colunas opcionais; nada muda nos contratos existentes.
ALTER TABLE contratos ADD COLUMN origem TEXT;
ALTER TABLE contratos ADD COLUMN codigo_referencia TEXT;
ALTER TABLE contratos ADD COLUMN assinado_em TEXT;
ALTER TABLE contratos ADD COLUMN vigencia_inicio TEXT;
