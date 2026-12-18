-- Reverte a migração 11. Dados não são apagados.
drop function if exists public.criar_estrutura(uuid, jsonb);
drop function if exists public.criar_serie(uuid, jsonb, uuid, text);
drop function if exists public.editar_serie(uuid, text, text, integer, uuid, text);
drop function if exists public.remover_serie(uuid, uuid, text);
drop index if exists public.documentos_um_por_tipo_idx;
drop index if exists public.links_empresa_um_ativo_idx;
