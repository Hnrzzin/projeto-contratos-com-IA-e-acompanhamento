-- Melhoria 2 (pedido do usuário, 21/12): observação opcional do ADM ao concluir etapa em nome do responsável e ao registrar o aceite do módulo.
-- 1) Aceite do módulo: coluna opcional (1 a 1000 caracteres). O aceite continua gravado por um único PATCH, então já é atômico.
-- 2) Conclusão pelo ADM com observação: numa transação só (conclui e grava em `etapa_observacoes`, a mesma tabela das observações do ADM).
--    SECURITY INVOKER: roda com a chave de serviço, como a conclusão pelo ADM de hoje; nenhuma permissão nova.
alter table public.modulos add column aceite_observacao text
  check (aceite_observacao is null or char_length(btrim(aceite_observacao)) between 1 and 1000);

create function public.concluir_etapa_pelo_adm(p_etapa uuid, p_quando timestamptz, p_nome text, p_texto text, p_autor uuid, p_autor_nome text) returns text
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  update public.etapas set concluida = true, concluida_em = p_quando, concluida_por = 'adm', concluida_em_nome_de = p_nome
    where id = p_etapa and concluida = false and arquivada_em is null returning id into v_id;
  if v_id is null then
    return case when exists (select 1 from public.etapas where id = p_etapa and arquivada_em is null) then 'ja_concluida' else 'etapa_inexistente' end;
  end if;
  if p_texto is not null then
    insert into public.etapa_observacoes (etapa_id, autor_id, autor_nome, texto) values (p_etapa, p_autor, p_autor_nome, p_texto);
  end if;
  return 'ok';
end $$;

revoke all on function public.concluir_etapa_pelo_adm(uuid, timestamptz, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.concluir_etapa_pelo_adm(uuid, timestamptz, text, text, uuid, text) to service_role;
