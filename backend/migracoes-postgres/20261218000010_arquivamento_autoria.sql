-- Quem arquivou e quando (só "Contrato-Testes" por enquanto). Reversão: reverter/20261218000010_reverter.sql
alter table public.contratos
  add column arquivado_em timestamptz,
  add column arquivado_por text check (arquivado_por is null or char_length(arquivado_por) <= 200);
