-- Teste da função concluir_etapa e da política de INSERT do funcionário (migração 14). Só no projeto de testes.
-- Roda como o funcionário (papel authenticated) e termina com RAISE EXCEPTION, que desfaz tudo; a mensagem é o resultado.
-- Observação: a transação inteira tem o mesmo now(); por isso a "inserção tardia" é testada com etapa concluída em outro dia.
do $$
declare
  v_mod uuid; v_perfil uuid; v_func uuid; v_outro uuid;
  e_ok uuid := gen_random_uuid(); e_falha uuid := gen_random_uuid(); e_sem uuid := gen_random_uuid(); e_outro uuid := gen_random_uuid();
  e_velha uuid := gen_random_uuid(); e_adm uuid := gen_random_uuid(); r text; n integer; t text;
begin
  select f.id, f.perfil_id into v_func, v_perfil from public.funcionarios f join public.profiles p on p.id = f.perfil_id
    where p.papel = 'funcionario' and f.ativo and p.ativo limit 1;
  select id into v_outro from public.funcionarios where id <> v_func limit 1;
  select id into v_mod from public.modulos limit 1;
  insert into public.etapas (id, modulo_id, numero, nome, prazo, concluida, concluida_em, concluida_por) values
    (e_ok, v_mod, 9001, 'TESTE ok', current_date, false, null, null), (e_falha, v_mod, 9002, 'TESTE falha', current_date, false, null, null),
    (e_sem, v_mod, 9003, 'TESTE sem obs', current_date, false, null, null), (e_outro, v_mod, 9004, 'TESTE de outro', current_date, false, null, null),
    (e_velha, v_mod, 9005, 'TESTE velha', current_date, true, now() - interval '1 day', 'funcionario'),
    (e_adm, v_mod, 9006, 'TESTE adm', current_date, true, now(), 'adm');
  insert into public.atribuicoes (etapa_id, funcionario_id) values (e_ok, v_func), (e_falha, v_func), (e_sem, v_func), (e_velha, v_func), (e_adm, v_func), (e_outro, v_outro);

  perform set_config('request.jwt.claims', json_build_object('sub', v_perfil, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. com observação: conclui e grava
  if public.concluir_etapa(e_ok, 'feito com a equipe') <> 'ok' then raise exception 'FALHA 1: concluir com observação'; end if;
  -- 2. observação inválida (acima de 1000): a função falha e a conclusão é DESFEITA
  begin
    r := public.concluir_etapa(e_falha, repeat('x', 1001));
    raise exception 'FALHA 2: observação inválida não falhou (%)', r;
  exception when check_violation then null; end;
  -- 3. sem observação conclui e não grava nada
  if public.concluir_etapa(e_sem, null) <> 'ok' then raise exception 'FALHA 3: concluir sem observação'; end if;
  -- 4. segunda chamada: já concluída, sem tocar na observação
  if public.concluir_etapa(e_ok, 'trocada') <> 'ja_concluida' then raise exception 'FALHA 4: segunda chamada'; end if;
  -- 5. etapa de outro funcionário: indistinguível de inexistente
  if public.concluir_etapa(e_outro, 'invasão') <> 'nao_encontrada' then raise exception 'FALHA 5: etapa de colega'; end if;
  -- 6. inserção direta pela API: tardia (etapa concluída em outro dia), em etapa de outro, e em etapa que o ADM concluiu
  begin insert into public.etapa_observacao_funcionario (etapa_id, funcionario_id, texto) values (e_velha, v_func, 'tarde'); raise exception 'FALHA 6a: inserção tardia passou';
  exception when insufficient_privilege then null; end;
  begin insert into public.etapa_observacao_funcionario (etapa_id, funcionario_id, texto) values (e_outro, v_func, 'em etapa alheia'); raise exception 'FALHA 6b: etapa alheia passou';
  exception when insufficient_privilege then null; end;
  begin insert into public.etapa_observacao_funcionario (etapa_id, funcionario_id, texto) values (e_adm, v_func, 'concluída pelo ADM'); raise exception 'FALHA 6c: concluída pelo ADM passou';
  exception when insufficient_privilege then null; end;
  -- 7. o funcionário não lê a tabela
  begin perform 1 from public.etapa_observacao_funcionario limit 1; raise exception 'FALHA 7: funcionário leu a tabela';
  exception when insufficient_privilege then null; end;
  -- 8. a etapa da falha continua aberta (vista pelo próprio funcionário)
  select count(*) into n from public.etapas where id = e_falha and not concluida; if n <> 1 then raise exception 'FALHA 8: a conclusão não foi desfeita'; end if;

  reset role;
  select count(*) into n from public.etapa_observacao_funcionario where etapa_id = e_falha; if n <> 0 then raise exception 'FALHA 9: sobrou observação da etapa que falhou'; end if;
  select texto into t from public.etapa_observacao_funcionario where etapa_id = e_ok; if t is distinct from 'feito com a equipe' then raise exception 'FALHA 10: observação trocada (%)', t; end if;
  select count(*) into n from public.etapa_observacao_funcionario where etapa_id in (e_sem, e_outro, e_velha, e_adm); if n <> 0 then raise exception 'FALHA 11: observação indevida (%)', n; end if;
  select count(*) into n from public.etapas where id = e_outro and not concluida; if n <> 1 then raise exception 'FALHA 12: etapa do colega foi concluída'; end if;
  select count(*) into n from public.etapas where id in (e_ok, e_sem) and concluida and concluida_por = 'funcionario' and concluida_em is not null; if n <> 2 then raise exception 'FALHA 13: conclusões'; end if;
  raise exception 'OK: tudo passou (desfeito de propósito)';
end $$;
