-- C2 (T-078, decisão do usuário 21/12: opção B): concluir a etapa e gravar a observação do funcionário numa única transação.
-- A função roda com a SESSÃO DO FUNCIONÁRIO (SECURITY INVOKER): a conclusão continua decidida pela RLS e pelo gatilho
-- `restringe_update_etapa` (D-58), e `concluida_em` continua gravado pelo banco. Se a observação não puder ser gravada, a
-- função inteira falha e a conclusão é desfeita.
--
-- Única permissão ampliada: INSERT do funcionário em `etapa_observacao_funcionario`, SEM leitura. A política só aceita a linha
-- na própria transação em que ele concluiu a etapa (`concluida_em = now()`, que é o mesmo instante da transação). Fora disso, uma
-- inserção direta pela API é recusada: nem depois, nem em etapa de outro, nem em etapa que o ADM concluiu em nome dele.
grant insert on public.etapa_observacao_funcionario to authenticated;
create policy funcionario_grava_ao_concluir on public.etapa_observacao_funcionario for insert to authenticated
  with check (
    funcionario_id = privado.funcionario_atual()
    and exists (
      select 1 from public.etapas e
      where e.id = etapa_id and e.concluida and e.concluida_por = 'funcionario' and e.concluida_em = now()
    )
  );

create function public.concluir_etapa(p_etapa uuid, p_observacao text) returns text
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  update public.etapas set concluida = true where id = p_etapa and concluida = false returning id into v_id;
  if v_id is null then
    -- a RLS esconde etapa de colega: para o funcionário, "não é minha" e "não existe" são a mesma resposta
    return case when exists (select 1 from public.etapas where id = p_etapa) then 'ja_concluida' else 'nao_encontrada' end;
  end if;
  if p_observacao is not null then
    insert into public.etapa_observacao_funcionario (etapa_id, funcionario_id, texto) values (p_etapa, privado.funcionario_atual(), p_observacao);
  end if;
  return 'ok';
end $$;

revoke all on function public.concluir_etapa(uuid, text) from public, anon;
grant execute on function public.concluir_etapa(uuid, text) to authenticated;
