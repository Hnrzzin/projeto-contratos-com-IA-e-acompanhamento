-- C1 (T-077, decisão do usuário 21/12): ao excluir definitivamente uma etapa concluída, o histórico e as observações dela saem juntos.
-- Função única e transacional. Escolhida no lugar de chave estrangeira com CASCADE porque a cascata também apagaria o histórico de
-- `remover_serie` (que grava o registro de remoção ANTES de apagar as etapas abertas): efeito colateral fora do escopo.
-- SECURITY DEFINER porque a chave de serviço não tem DELETE em `etapa_historico` nem em `etapa_observacoes` (migração 8: ninguém
-- apaga). O caminho aberto é só este: só apaga as linhas da etapa que a própria função exclui, e só se ela estiver concluída.
-- Atribuições, cobranças e a observação do funcionário saem pelas chaves estrangeiras com ON DELETE CASCADE.
create function public.excluir_etapa_concluida(p_etapa uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_concluida boolean;
begin
  select concluida into v_concluida from public.etapas where id = p_etapa for update;
  if not found then return 'nao_encontrada'; end if;
  if not v_concluida then return 'nao_concluida'; end if;
  delete from public.etapa_historico where etapa_id = p_etapa;
  delete from public.etapa_observacoes where etapa_id = p_etapa;
  delete from public.etapas where id = p_etapa;
  return 'ok';
end $$;

revoke all on function public.excluir_etapa_concluida(uuid) from public, anon, authenticated;
grant execute on function public.excluir_etapa_concluida(uuid) to service_role;
