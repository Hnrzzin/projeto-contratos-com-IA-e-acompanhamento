-- Reverte a migração 15. A coluna e as observações gravadas por ela são apagadas junto com a coluna (só `aceite_observacao`); as de `etapa_observacoes` ficam.
drop function if exists public.concluir_etapa_pelo_adm(uuid, timestamptz, text, text, uuid, text);
alter table public.modulos drop column if exists aceite_observacao;
