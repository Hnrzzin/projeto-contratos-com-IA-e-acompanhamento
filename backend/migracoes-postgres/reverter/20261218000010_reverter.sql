-- Reverte a migração 10. Apaga a autoria já registrada.
alter table public.contratos
  drop column arquivado_em,
  drop column arquivado_por;
