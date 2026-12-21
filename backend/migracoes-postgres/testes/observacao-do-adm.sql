-- Teste da função concluir_etapa_pelo_adm (migração 15). Só no projeto de testes. Roda como service_role e termina com RAISE EXCEPTION (desfaz tudo).
do $$
declare v_mod uuid := gen_random_uuid(); v_ct uuid := gen_random_uuid(); v_a uuid := gen_random_uuid(); v_b uuid := gen_random_uuid(); v_arq uuid := gen_random_uuid(); n integer; t text; au uuid := gen_random_uuid();
begin
  insert into public.contratos (id, titulo, empresa_id) values (v_ct, 'TESTE observacao adm', (select id from public.empresas limit 1));
  insert into public.modulos (id, contrato_id, numero, nome) values (v_mod, v_ct, 1, 'TESTE módulo');
  insert into public.etapas (id, modulo_id, numero, nome, prazo, concluida, arquivada_em) values
    (v_a, v_mod, 9101, 'TESTE adm a', current_date, false, null), (v_b, v_mod, 9102, 'TESTE adm b', current_date, false, null), (v_arq, v_mod, 9103, 'TESTE adm arq', current_date, false, now());
  set local role service_role;
  if public.concluir_etapa_pelo_adm(v_a, now(), 'Fulana', 'entregue por e-mail', au, 'adm@x') <> 'ok' then raise exception 'FALHA 1'; end if;
  if public.concluir_etapa_pelo_adm(v_a, now(), 'Fulana', 'outra', au, 'adm@x') <> 'ja_concluida' then raise exception 'FALHA 2'; end if;
  if public.concluir_etapa_pelo_adm(v_b, now(), null, null, au, 'adm@x') <> 'ok' then raise exception 'FALHA 3'; end if;
  if public.concluir_etapa_pelo_adm(v_arq, now(), null, null, au, 'adm@x') <> 'etapa_inexistente' then raise exception 'FALHA 4: arquivada'; end if;
  if public.concluir_etapa_pelo_adm(gen_random_uuid(), now(), null, null, au, 'adm@x') <> 'etapa_inexistente' then raise exception 'FALHA 5'; end if;
  reset role;
  select count(*) into n from public.etapa_observacoes where etapa_id = v_a; if n <> 1 then raise exception 'FALHA 6: observação de a (%)', n; end if;
  select count(*) into n from public.etapa_observacoes where etapa_id in (v_b, v_arq); if n <> 0 then raise exception 'FALHA 7: observação indevida'; end if;
  select concluida_por into t from public.etapas where id = v_a; if t <> 'adm' then raise exception 'FALHA 8'; end if;
  select concluida_em_nome_de into t from public.etapas where id = v_a; if t <> 'Fulana' then raise exception 'FALHA 9'; end if;
  select count(*) into n from public.etapas where id = v_arq and concluida; if n <> 0 then raise exception 'FALHA 10: arquivada concluída'; end if;
  -- aceite com observação: limite do banco
  begin update public.modulos set aceite_observacao = repeat('x', 1001) where id = v_mod; raise exception 'FALHA 11: aceitou 1001';
  exception when check_violation then null; end;
  raise exception 'OK: tudo passou (desfeito de propósito)';
end $$;
