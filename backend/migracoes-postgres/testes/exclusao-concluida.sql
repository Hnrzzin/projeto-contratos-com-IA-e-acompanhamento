-- Teste da função excluir_etapa_concluida (migração 13). Só no projeto de testes. Não deixa dados: termina com RAISE EXCEPTION,
-- que desfaz tudo; a mensagem é o resultado ("OK ..." ou a primeira falha).
do $$
declare v_mod uuid; v_func uuid; v_ab uuid := gen_random_uuid(); v_ok uuid := gen_random_uuid(); r text; n integer;
begin
  select id into v_mod from public.modulos limit 1;
  select id into v_func from public.funcionarios limit 1;
  insert into public.etapas (id, modulo_id, numero, nome, prazo, concluida, concluida_em, concluida_por) values
    (v_ok, v_mod, 9001, 'TESTE exclusao concluida', current_date, true, now(), 'adm'),
    (v_ab, v_mod, 9002, 'TESTE exclusao aberta', current_date, false, null, null);
  insert into public.atribuicoes (etapa_id, funcionario_id) values (v_ok, v_func), (v_ab, v_func);
  insert into public.cobrancas (etapa_id) values (v_ok);
  insert into public.etapa_historico (etapa_id, autor_id, autor_nome, acao) values (v_ok, gen_random_uuid(), 't', 'criacao'), (v_ab, gen_random_uuid(), 't', 'criacao');
  insert into public.etapa_observacoes (etapa_id, autor_id, autor_nome, texto) values (v_ok, gen_random_uuid(), 't', 'x'), (v_ab, gen_random_uuid(), 't', 'x');
  insert into public.etapa_observacao_funcionario (etapa_id, funcionario_id, texto) values (v_ok, v_func, 'x');

  if public.excluir_etapa_concluida(gen_random_uuid()) <> 'nao_encontrada' then raise exception 'FALHA: inexistente'; end if;
  if public.excluir_etapa_concluida(v_ab) <> 'nao_concluida' then raise exception 'FALHA: aberta não foi recusada'; end if;
  select count(*) into n from public.etapas where id = v_ab; if n <> 1 then raise exception 'FALHA: aberta foi apagada'; end if;
  select count(*) into n from public.etapa_historico where etapa_id = v_ab; if n <> 1 then raise exception 'FALHA: histórico da aberta foi apagado'; end if;
  select count(*) into n from public.etapa_observacoes where etapa_id = v_ab; if n <> 1 then raise exception 'FALHA: observação da aberta foi apagada'; end if;

  r := public.excluir_etapa_concluida(v_ok);
  if r <> 'ok' then raise exception 'FALHA: concluída retornou %', r; end if;
  select count(*) into n from public.etapas where id = v_ok; if n <> 0 then raise exception 'FALHA: etapa ficou'; end if;
  select count(*) into n from public.atribuicoes where etapa_id = v_ok; if n <> 0 then raise exception 'FALHA: atribuição ficou'; end if;
  select count(*) into n from public.cobrancas where etapa_id = v_ok; if n <> 0 then raise exception 'FALHA: cobrança ficou'; end if;
  select count(*) into n from public.etapa_historico where etapa_id = v_ok; if n <> 0 then raise exception 'FALHA: histórico ficou'; end if;
  select count(*) into n from public.etapa_observacoes where etapa_id = v_ok; if n <> 0 then raise exception 'FALHA: observação do ADM ficou'; end if;
  select count(*) into n from public.etapa_observacao_funcionario where etapa_id = v_ok; if n <> 0 then raise exception 'FALHA: observação do funcionário ficou'; end if;
  if public.excluir_etapa_concluida(v_ok) <> 'nao_encontrada' then raise exception 'FALHA: segunda exclusão'; end if;
  raise exception 'OK: tudo passou (desfeito de propósito)';
end $$;
