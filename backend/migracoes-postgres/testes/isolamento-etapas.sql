-- Migração 8: histórico, observações, arquivamento e isolamento. Só no Contrato-Testes.
-- Tudo numa transação que termina em ROLLBACK. Ao contrário de isolamento.sql, funciona com o banco já populado
-- (conta só as próprias linhas). Falha = erro "FALHOU: ..."; sucesso = resultado 'ISOLAMENTO ETAPAS OK'.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000e8a1', 'adm8@teste.invalid'),
  ('00000000-0000-4000-8000-00000000e8b1', 'func8@teste.invalid');
-- Só existe um ADM (índice único): o ADM do teste reaproveita o que houver.
insert into public.profiles (id, papel, email) values ('00000000-0000-4000-8000-00000000e8b1', 'funcionario', 'func8@teste.invalid');
insert into public.profiles (id, papel, email)
  select '00000000-0000-4000-8000-00000000e8a1', 'adm', 'adm8@teste.invalid' where not exists (select 1 from public.profiles where papel = 'adm');
insert into public.funcionarios (id, perfil_id, nome, email) values ('00000000-0000-4000-8000-00000000e8f1', '00000000-0000-4000-8000-00000000e8b1', 'Funcionario Oito', 'func8@teste.invalid');
insert into public.empresas (id, tipo, nome) values ('00000000-0000-4000-8000-00000000e8e1', 'contratante', 'Empresa Teste 8');
insert into public.contratos (id, titulo, empresa_id, assinaturas_confirmadas_em) values ('00000000-0000-4000-8000-00000000e8c1', 'Contrato Teste 8', '00000000-0000-4000-8000-00000000e8e1', now());

do $t$
declare
  c uuid := '00000000-0000-4000-8000-00000000e8c1';
  f uuid := '00000000-0000-4000-8000-00000000e8f1';
  u uuid := '00000000-0000-4000-8000-00000000e8b1';
  quem uuid; e uuid; n int;
begin
  select id into quem from public.profiles where papel = 'adm';
  set local role service_role;

  e := public.criar_etapa(c, null, 'Etapa oito', date '2027-01-10', 'interna', f, null, quem, 'adm');
  select count(*) into n from public.etapa_historico where etapa_id = e; assert n = 2, 'FALHOU: criação + responsável devem gerar 2 linhas, gerou ' || n;
  begin perform public.criar_etapa(c, null, 'etapa OITO', date '2027-01-10', 'interna', null, null, quem, 'adm'); raise exception 'FALHOU: duplicada aceita';
  exception when raise_exception then assert sqlerrm = 'duplicada', sqlerrm; end;

  perform public.editar_etapa(e, 'Etapa oito revisada', date '2027-01-12', 'externa', false, null, 'ajuste', quem, 'adm');
  select count(*) into n from public.etapa_historico where etapa_id = e and motivo = 'ajuste'; assert n = 3, 'FALHOU: 3 campos no histórico, veio ' || n;

  -- atomicidade: o motivo longo demais derruba o histórico; a alteração não pode ficar
  begin perform public.editar_etapa(e, 'Nao pode ficar', null, null, false, null, repeat('x', 301), quem, 'adm'); raise exception 'FALHOU: motivo longo aceito';
  exception when check_violation then null; end;
  select count(*) into n from public.etapas where id = e and nome = 'Etapa oito revisada'; assert n = 1, 'FALHOU: alteração ficou sem histórico';

  perform public.observar_etapa(e, 'Atrasou por motivo X', quem, 'adm');
  begin perform public.observar_etapa(e, 'Atrasou por motivo X', quem, 'adm'); raise exception 'FALHOU: observação repetida';
  exception when raise_exception then assert sqlerrm = 'duplicada', sqlerrm; end;
  begin update public.etapa_observacoes set texto = 'outro'; raise exception 'FALHOU: observação editada';
  exception when insufficient_privilege then null; end;
  begin delete from public.etapa_historico; raise exception 'FALHOU: histórico apagado';
  exception when insufficient_privilege then null; end;

  -- funcionário: vê a etapa, mas não histórico nem observações, e não chama as funções
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.etapas where id = e; assert n = 1, 'FALHOU: funcionário deveria ver a própria etapa';
  select count(*) into n from public.etapa_historico; assert n = 0, 'FALHOU: funcionário leu histórico';
  select count(*) into n from public.etapa_observacoes; assert n = 0, 'FALHOU: funcionário leu observações';
  begin insert into public.etapa_observacoes (etapa_id, autor_id, autor_nome, texto) values (e, u, 'x', 'x'); raise exception 'FALHOU: funcionário escreveu observação';
  exception when insufficient_privilege then null; end;
  begin perform public.arquivar_etapa(e, true, null, u, 'x'); raise exception 'FALHOU: funcionário arquivou';
  exception when insufficient_privilege then null; end;
  begin update public.etapas set arquivada_em = now() where id = e; raise exception 'FALHOU: funcionário arquivou pela tabela';
  exception when insufficient_privilege then null; end;

  -- arquivada: some para o funcionário e não pode ser concluída; continua no banco e é recuperável
  reset role; set local role service_role;
  perform public.arquivar_etapa(e, true, 'duplicada no contrato', quem, 'adm');
  begin perform public.arquivar_etapa(e, true, null, quem, 'adm'); raise exception 'FALHOU: arquivou duas vezes';
  exception when raise_exception then assert sqlerrm = 'sem_mudanca', sqlerrm; end;
  select count(*) into n from public.etapas where id = e and arquivada_em is not null; assert n = 1, 'FALHOU: arquivada deve continuar no banco';
  reset role; set local role authenticated;
  select count(*) into n from public.etapas where id = e; assert n = 0, 'FALHOU: funcionário vê arquivada';
  select count(*) into n from public.modulos_funcionario m join public.etapas x on x.modulo_id = m.id where x.id = e; assert n = 0, 'FALHOU: visão com arquivada';
  update public.etapas set concluida = true, concluida_em = now() where id = e; get diagnostics n = row_count; assert n = 0, 'FALHOU: concluiu arquivada';

  -- anônimo não lê nada
  reset role; perform set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon;
  begin perform 1 from public.etapa_observacoes; raise exception 'FALHOU: anônimo leu observações';
  exception when insufficient_privilege then null; end;

  reset role; set local role service_role;
  perform public.arquivar_etapa(e, false, null, quem, 'adm');
  update public.etapas set concluida = true, concluida_em = now() where id = e;
  begin perform public.editar_etapa(e, 'x', null, null, false, null, null, quem, 'adm'); raise exception 'FALHOU: editou concluída';
  exception when raise_exception then assert sqlerrm = 'concluida', sqlerrm; end;
  reset role;
end $t$;

-- Migração 9: a troca de responsável de uma série não mexe nas repetições concluídas.
insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000e8b2', 'func9@teste.invalid');
insert into public.profiles (id, papel, email) values ('00000000-0000-4000-8000-00000000e8b2', 'funcionario', 'func9@teste.invalid');
insert into public.funcionarios (id, perfil_id, nome, email) values ('00000000-0000-4000-8000-00000000e8f2', '00000000-0000-4000-8000-00000000e8b2', 'Funcionario Nove', 'func9@teste.invalid');
insert into public.modulos (id, contrato_id, numero, nome) values ('00000000-0000-4000-8000-00000000e8d1', '00000000-0000-4000-8000-00000000e8c1', 90, 'Serie');
insert into public.etapas (id, modulo_id, numero, nome, prazo, recorrencia, serie_id, concluida, concluida_em)
  select ('00000000-0000-4000-8000-00000000e90' || n)::uuid, '00000000-0000-4000-8000-00000000e8d1', n, 'Serie ' || n, date '2027-01-01' + n, 'mensal', '00000000-0000-4000-8000-00000000e8d2', n = 1, case when n = 1 then now() end
  from generate_series(1, 3) n;
insert into public.atribuicoes (etapa_id, funcionario_id)
  select id, '00000000-0000-4000-8000-00000000e8f1' from public.etapas where serie_id = '00000000-0000-4000-8000-00000000e8d2';

do $s$
declare
  f uuid := '00000000-0000-4000-8000-00000000e8f1';
  g uuid := '00000000-0000-4000-8000-00000000e8f2';
  feita uuid := '00000000-0000-4000-8000-00000000e901';
  aberta uuid := '00000000-0000-4000-8000-00000000e902';
  quem uuid; n int;
begin
  select id into quem from public.profiles where papel = 'adm';
  set local role service_role;

  perform public.atribuir_etapa(aberta, g, quem, 'adm');
  select count(*) into n from public.atribuicoes where etapa_id = feita and funcionario_id = f; assert n = 1, 'FALHOU: a troca reescreveu o responsável da repetição concluída';
  select count(*) into n from public.etapa_historico where etapa_id = feita; assert n = 0, 'FALHOU: repetição concluída ganhou histórico';
  select count(*) into n from public.atribuicoes a join public.etapas e on e.id = a.etapa_id where e.serie_id = '00000000-0000-4000-8000-00000000e8d2' and a.funcionario_id = g;
  assert n = 2, 'FALHOU: as 2 abertas deviam trocar, trocaram ' || n;

  -- informando a concluída: as abertas mudam, ela não
  perform public.atribuir_etapa(feita, null, quem, 'adm');
  select count(*) into n from public.atribuicoes a join public.etapas e on e.id = a.etapa_id where e.serie_id = '00000000-0000-4000-8000-00000000e8d2';
  assert n = 1, 'FALHOU: só a concluída devia continuar atribuída, há ' || n;
  select count(*) into n from public.atribuicoes where etapa_id = feita and funcionario_id = f; assert n = 1, 'FALHOU: a concluída informada mudou';

  -- série sem nada em aberto: recusa
  update public.etapas set concluida = true, concluida_em = now() where serie_id = '00000000-0000-4000-8000-00000000e8d2' and not concluida;
  begin perform public.atribuir_etapa(feita, g, quem, 'adm'); raise exception 'FALHOU: trocou série sem repetição em aberto';
  exception when raise_exception then assert sqlerrm = 'concluida', sqlerrm; end;
  reset role;
end $s$;

select 'ISOLAMENTO ETAPAS OK' as resultado;
rollback;
