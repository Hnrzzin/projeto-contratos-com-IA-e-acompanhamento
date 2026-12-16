-- VARIANTE para o conector Supabase (que não mostra notices). NÃO substitui isolamento.sql.
-- Gerada a partir do arquivo literal: acrescenta sequências temporárias (não revertidas pelo ROLLBACK)
-- que registram cada bloco aprovado, e termina com uma tabela de resultado.
create temp sequence b1; create temp sequence b2; create temp sequence b3; create temp sequence b4; create temp sequence b5;
commit; -- grava as sequências (o ROLLBACK do teste não deve desfazê-las)
-- T-027: testes de isolamento por perfil e atribuição. Rodar SOMENTE no projeto de testes (Contrato-Testes),
-- depois das duas migrações. Tudo roda numa transação que termina em ROLLBACK: nada fica gravado.
-- Falha = erro "FALHOU: ..." e a execução para. Sucesso = a notice "ISOLAMENTO OK" e o resultado final 'ok'.
-- Dados 100% fictícios.

begin;

-- ---------- preparação (como dono do banco) ----------
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'adm@teste.invalid'),
  ('00000000-0000-4000-8000-0000000000b1', 'func-a@teste.invalid'),
  ('00000000-0000-4000-8000-0000000000b2', 'func-b@teste.invalid'),
  ('00000000-0000-4000-8000-0000000000b3', 'func-inativo@teste.invalid'),
  ('00000000-0000-4000-8000-0000000000c1', 'sem-perfil@teste.invalid');

insert into public.profiles (id, papel, email, ativo) values
  ('00000000-0000-4000-8000-0000000000a1', 'adm', 'adm@teste.invalid', true),
  ('00000000-0000-4000-8000-0000000000b1', 'funcionario', 'func-a@teste.invalid', true),
  ('00000000-0000-4000-8000-0000000000b2', 'funcionario', 'func-b@teste.invalid', true),
  ('00000000-0000-4000-8000-0000000000b3', 'funcionario', 'func-inativo@teste.invalid', true);

insert into public.setores (id, nome) values ('00000000-0000-4000-8000-000000000501', 'Setor Teste');
insert into public.funcionarios (id, perfil_id, setor_id, nome, email, ativo) values
  ('00000000-0000-4000-8000-000000000f01', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-000000000501', 'Funcionario A', 'func-a@teste.invalid', true),
  ('00000000-0000-4000-8000-000000000f02', '00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-000000000501', 'Funcionario B', 'func-b@teste.invalid', true),
  ('00000000-0000-4000-8000-000000000f03', '00000000-0000-4000-8000-0000000000b3', '00000000-0000-4000-8000-000000000501', 'Funcionario Inativo', 'func-inativo@teste.invalid', false);

insert into public.empresas (id, tipo, nome) values ('00000000-0000-4000-8000-000000000e01', 'contratante', 'Empresa Teste');
-- Contrato 1: etapas de A, de B e de ninguém no mesmo módulo. Contrato 2: só etapa de B.
insert into public.contratos (id, titulo, empresa_id) values
  ('00000000-0000-4000-8000-000000000c01', 'Contrato Teste 1', '00000000-0000-4000-8000-000000000e01'),
  ('00000000-0000-4000-8000-000000000c02', 'Contrato Teste 2', '00000000-0000-4000-8000-000000000e01');
insert into public.valores_contrato (contrato_id, valor_total) values
  ('00000000-0000-4000-8000-000000000c01', 1234.56), ('00000000-0000-4000-8000-000000000c02', 99.00);
insert into public.modulos (id, contrato_id, numero, nome, descricao, aceite_em) values
  ('00000000-0000-4000-8000-000000000d01', '00000000-0000-4000-8000-000000000c01', 1, 'Modulo 1', 'descricao restrita 1', now()),
  ('00000000-0000-4000-8000-000000000d02', '00000000-0000-4000-8000-000000000c02', 1, 'Modulo 2', 'descricao restrita 2', null);
insert into public.etapas (id, modulo_id, numero, nome, prazo, criterio_aceite) values
  ('00000000-0000-4000-8000-000000000a01', '00000000-0000-4000-8000-000000000d01', 1, 'Etapa de A', current_date + 5, 'criterio A'),
  ('00000000-0000-4000-8000-000000000a02', '00000000-0000-4000-8000-000000000d01', 2, 'Etapa de B', current_date + 6, 'criterio B'),
  ('00000000-0000-4000-8000-000000000a03', '00000000-0000-4000-8000-000000000d01', 3, 'Etapa de ninguem', current_date + 7, null),
  ('00000000-0000-4000-8000-000000000a04', '00000000-0000-4000-8000-000000000d02', 1, 'Etapa de B no contrato 2', current_date + 8, null);
insert into public.atribuicoes (etapa_id, funcionario_id) values
  ('00000000-0000-4000-8000-000000000a01', '00000000-0000-4000-8000-000000000f01'),
  ('00000000-0000-4000-8000-000000000a02', '00000000-0000-4000-8000-000000000f02'),
  ('00000000-0000-4000-8000-000000000a04', '00000000-0000-4000-8000-000000000f02'),
  ('00000000-0000-4000-8000-000000000a03', '00000000-0000-4000-8000-000000000f03');
insert into public.documentos (id, contrato_id, tipo, nome) values ('00000000-0000-4000-8000-000000000b01', '00000000-0000-4000-8000-000000000c01', 'minuta', 'minuta.pdf');
insert into public.documento_versoes (documento_id, versao, caminho_storage) values ('00000000-0000-4000-8000-000000000b01', 1, 'teste/minuta-v1.pdf');
insert into public.links_empresa (id, contrato_id, empresa_id, token_hash, expira_em)
  values ('00000000-0000-4000-8000-000000000b11', '00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000e01', repeat('a', 64), now() + interval '1 day');
insert into public.registro_acessos (link_id, evento) values ('00000000-0000-4000-8000-000000000b11', 'teste');

-- Entra como um usuário do Supabase Auth (papel authenticated + claim sub). Chamar sempre como dono.
create function pg_temp.como(p_uid uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $f$;

-- ---------- 1. ADM acessa os dados permitidos ----------
do $t$
declare n int; v numeric;
begin
  perform pg_temp.como('00000000-0000-4000-8000-0000000000a1');
  select count(*) into n from public.contratos;                 assert n = 2, 'FALHOU: ADM deve ler os 2 contratos, leu ' || n;
  select sum(valor_total) into v from public.valores_contrato;   assert v = 1333.56, 'FALHOU: ADM deve ler os valores';
  select count(*) into n from public.etapas;                    assert n = 4, 'FALHOU: ADM deve ler as 4 etapas';
  select count(*) into n from public.atribuicoes;               assert n = 4, 'FALHOU: ADM deve ler as atribuições';
  select count(*) into n from public.links_empresa;             assert n = 1, 'FALHOU: ADM deve ler os links';
  select count(*) into n from public.documento_versoes;         assert n = 1, 'FALHOU: ADM deve ler as versões';
  select count(*) into n from public.registro_acessos;          assert n = 1, 'FALHOU: ADM deve ler o registro de acessos';
  select count(*) into n from public.modulos where descricao is not null and id = '00000000-0000-4000-8000-000000000d01' and aceite_em is not null;
  assert n = 1, 'FALHOU: ADM deve ler descricao e aceite_em dos módulos';
  select count(*) into n from public.contratos where titulo = 'Contrato Teste 1';  assert n = 1, 'FALHOU: ADM deve ler o título';
  -- ADM é livre na etapa: conclui com data própria, altera a data e reabre
  update public.etapas set concluida = true, concluida_em = '2000-01-01' where id = '00000000-0000-4000-8000-000000000a03';
  update public.etapas set concluida_em = '2001-01-01' where id = '00000000-0000-4000-8000-000000000a03';
  select count(*) into n from public.etapas where id = '00000000-0000-4000-8000-000000000a03' and concluida_em = '2001-01-01';
  assert n = 1, 'FALHOU: ADM deve poder alterar a data de conclusão';
  update public.etapas set concluida = false, concluida_em = null where id = '00000000-0000-4000-8000-000000000a03';
  get diagnostics n = row_count;                                assert n = 1, 'FALHOU: ADM deve poder reabrir etapa';
  update public.valores_contrato set valor_total = 1 where contrato_id = '00000000-0000-4000-8000-000000000c02';
  get diagnostics n = row_count;                                assert n = 1, 'FALHOU: ADM deve poder alterar valores';
  update public.valores_contrato set valor_total = 99.00 where contrato_id = '00000000-0000-4000-8000-000000000c02';
  begin
    delete from public.registro_acessos;
    get diagnostics n = row_count;                              assert n = 0, 'FALHOU: ADM não deve apagar o registro de acessos';
  end;
  begin
    insert into public.profiles (id, papel, email) values ('00000000-0000-4000-8000-0000000000c1', 'adm', 'outro-adm@teste.invalid');
    raise exception 'FALHOU: deveria existir um único ADM';
  exception when unique_violation then null;
  end;
  reset role;
  -- chave de serviço / dono (current_user diferente de authenticated) também é livre no gatilho
  update public.etapas set concluida = true, concluida_em = '2002-02-02' where id = '00000000-0000-4000-8000-000000000a03';
  update public.etapas set concluida = false, concluida_em = null where id = '00000000-0000-4000-8000-000000000a03';
  perform nextval('pg_temp.b1');
  raise notice 'ok 1: ADM acessa os dados permitidos';
end $t$;

-- ---------- 2. Funcionário NÃO lê valores nem dados restritos ----------
do $t$
declare n int; col text;
begin
  perform pg_temp.como('00000000-0000-4000-8000-0000000000b1');
  select count(*) into n from public.valores_contrato;   assert n = 0, 'FALHOU: funcionário leu valores (' || n || ' linhas)';
  select count(*) into n from public.contratos;          assert n = 0, 'FALHOU: funcionário leu a tabela contratos';
  select count(*) into n from public.empresas;           assert n = 0, 'FALHOU: funcionário leu empresas';
  select count(*) into n from public.setores;            assert n = 0, 'FALHOU: funcionário leu setores';
  select count(*) into n from public.documentos;         assert n = 0, 'FALHOU: funcionário leu documentos';
  select count(*) into n from public.documento_versoes;  assert n = 0, 'FALHOU: funcionário leu versões';
  select count(*) into n from public.links_empresa;      assert n = 0, 'FALHOU: funcionário leu links da empresa';
  select count(*) into n from public.registro_acessos;   assert n = 0, 'FALHOU: funcionário leu o registro de acessos';
  -- não consegue escrever valores
  begin
    insert into public.valores_contrato (contrato_id, valor_total) values ('00000000-0000-4000-8000-000000000c01', 1);
    raise exception 'FALHOU: funcionário inseriu valor';
  exception when others then
    assert sqlerrm not like 'FALHOU%', sqlerrm;
  end;
  update public.valores_contrato set valor_total = 0;
  get diagnostics n = row_count;                         assert n = 0, 'FALHOU: funcionário alterou valores';
  -- a visão permitida expõe somente id, codigo e titulo
  reset role;
  select string_agg(column_name, ',' order by column_name) into col
    from information_schema.columns where table_schema = 'public' and table_name = 'contratos_funcionario';
  assert col = 'codigo,id', 'FALHOU: colunas de contratos_funcionario: ' || coalesce(col, 'nenhuma');
  select string_agg(column_name, ',' order by column_name) into col
    from information_schema.columns where table_schema = 'public' and table_name = 'modulos_funcionario';
  assert col = 'contrato_id,id,nome,numero', 'FALHOU: colunas de modulos_funcionario: ' || coalesce(col, 'nenhuma');
  -- o funcionário não lê título, descrição nem aceite
  perform pg_temp.como('00000000-0000-4000-8000-0000000000b1');
  begin
    execute 'select titulo from public.contratos_funcionario';
    raise exception 'FALHOU: funcionário leu titulo pela visão';
  exception when undefined_column then null;
  end;
  begin
    execute 'select descricao from public.modulos_funcionario';
    raise exception 'FALHOU: funcionário leu descricao pela visão';
  exception when undefined_column then null;
  end;
  begin
    execute 'select aceite_em from public.modulos_funcionario';
    raise exception 'FALHOU: funcionário leu aceite_em pela visão';
  exception when undefined_column then null;
  end;
  select count(*) into n from public.modulos;  assert n = 0, 'FALHOU: funcionário leu a tabela modulos (descricao/aceite_em)';
  select count(*) into n from public.contratos where titulo is not null; assert n = 0, 'FALHOU: funcionário leu título pela tabela contratos';
  reset role;
  perform nextval('pg_temp.b2');
  raise notice 'ok 2: funcionário não lê valores, título, descrição nem aceite; visões só têm campos permitidos';
end $t$;

-- ---------- 3. Funcionário NÃO lê etapas de colegas ----------
do $t$
declare n int; nomes text;
begin
  perform pg_temp.como('00000000-0000-4000-8000-0000000000b1');
  select count(*) into n from public.etapas where id in ('00000000-0000-4000-8000-000000000a02', '00000000-0000-4000-8000-000000000a03', '00000000-0000-4000-8000-000000000a04');
  assert n = 0, 'FALHOU: A leu etapas de colegas/sem dono (' || n || ')';
  select count(*) into n from public.atribuicoes where funcionario_id <> '00000000-0000-4000-8000-000000000f01';
  assert n = 0, 'FALHOU: A leu atribuições de colegas';
  select count(*) into n from public.funcionarios where id <> '00000000-0000-4000-8000-000000000f01';
  assert n = 0, 'FALHOU: A leu o cadastro de colegas';
  select count(*) into n from public.profiles where id <> '00000000-0000-4000-8000-0000000000b1';
  assert n = 0, 'FALHOU: A leu perfis de outros';
  reset role;
  perform pg_temp.como('00000000-0000-4000-8000-0000000000b2');
  select count(*) into n from public.etapas where id = '00000000-0000-4000-8000-000000000a01';
  assert n = 0, 'FALHOU: B leu a etapa de A';
  reset role;
  perform nextval('pg_temp.b3');
  raise notice 'ok 3: funcionário não lê etapas, atribuições nem cadastro de colegas';
end $t$;

-- ---------- 4. Funcionário lê as etapas atribuídas e só conclui ----------
do $t$
declare n int; nomes text;
begin
  perform pg_temp.como('00000000-0000-4000-8000-0000000000b1');
  select string_agg(nome, ',') into nomes from public.etapas;
  assert nomes = 'Etapa de A', 'FALHOU: A deveria ver só "Etapa de A", viu: ' || coalesce(nomes, 'nada');
  select count(*) into n from public.modulos_funcionario; assert n = 1, 'FALHOU: A deveria ver 1 módulo na visão, viu ' || n;
  select count(*) into n from public.contratos_funcionario; assert n = 1, 'FALHOU: A deveria ver 1 contrato na visão, viu ' || n;
  select count(*) into n from public.contratos_funcionario where codigo like 'CTR-%';
  assert n = 1, 'FALHOU: visão deveria trazer o código CTR-NNN do contrato 1';
  select count(*) into n from public.atribuicoes;        assert n = 1, 'FALHOU: A deveria ver só a própria atribuição';
  -- conclui a própria etapa; mesmo mandando outra data, o banco grava now()
  update public.etapas set concluida = true, concluida_em = '2000-01-01' where id = '00000000-0000-4000-8000-000000000a01';
  get diagnostics n = row_count;                         assert n = 1, 'FALHOU: A deveria concluir a própria etapa';
  select count(*) into n from public.etapas where id = '00000000-0000-4000-8000-000000000a01' and concluida and concluida_em = now();
  assert n = 1, 'FALHOU: a data de conclusão deveria ser definida pelo banco (now())';
  -- não reabre a etapa
  begin
    update public.etapas set concluida = false, concluida_em = null where id = '00000000-0000-4000-8000-000000000a01';
    raise exception 'FALHOU: A reabriu a etapa';
  exception when insufficient_privilege then null;
  end;
  -- não altera a data de conclusão
  begin
    update public.etapas set concluida_em = now() - interval '1 day' where id = '00000000-0000-4000-8000-000000000a01';
    raise exception 'FALHOU: A alterou concluida_em';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.etapas set concluida = false where id = '00000000-0000-4000-8000-000000000a01';
    raise exception 'FALHOU: A desmarcou concluida sem reabrir a data';
  exception when insufficient_privilege or check_violation then null;
  end;
  -- não conclui etapa de colega
  update public.etapas set concluida = true, concluida_em = now() where id = '00000000-0000-4000-8000-000000000a02';
  get diagnostics n = row_count;                         assert n = 0, 'FALHOU: A concluiu etapa de colega';
  -- não altera prazo nem outros campos da própria etapa
  begin
    update public.etapas set prazo = current_date + 99 where id = '00000000-0000-4000-8000-000000000a01';
    raise exception 'FALHOU: A alterou o prazo';
  exception when insufficient_privilege then null;
  end;
  -- não cria nem apaga atribuições, etapas ou contratos
  begin
    insert into public.atribuicoes (etapa_id, funcionario_id) values ('00000000-0000-4000-8000-000000000a03', '00000000-0000-4000-8000-000000000f01');
    raise exception 'FALHOU: A criou atribuição';
  exception when others then assert sqlerrm not like 'FALHOU%', sqlerrm;
  end;
  delete from public.etapas where id = '00000000-0000-4000-8000-000000000a01';
  get diagnostics n = row_count;                         assert n = 0, 'FALHOU: A apagou etapa';
  reset role;
  -- B vê as duas etapas dele e os dois contratos
  perform pg_temp.como('00000000-0000-4000-8000-0000000000b2');
  select count(*) into n from public.etapas;             assert n = 2, 'FALHOU: B deveria ver 2 etapas, viu ' || n;
  select count(*) into n from public.contratos_funcionario; assert n = 2, 'FALHOU: B deveria ver 2 contratos na visão, viu ' || n;
  select count(*) into n from public.modulos_funcionario;   assert n = 2, 'FALHOU: B deveria ver 2 módulos na visão, viu ' || n;
  reset role;
  perform nextval('pg_temp.b4');
  raise notice 'ok 4: funcionário vê e conclui só as etapas atribuídas';
end $t$;

-- ---------- 5. Perfil não promove a si mesmo; anônimo, sem perfil e inativo não leem nada ----------
do $t$
declare n int;
begin
  perform pg_temp.como('00000000-0000-4000-8000-0000000000b1');
  update public.profiles set papel = 'adm' where id = '00000000-0000-4000-8000-0000000000b1';
  get diagnostics n = row_count;                         assert n = 0, 'FALHOU: funcionário alterou o próprio perfil';
  reset role;

  perform pg_temp.como('00000000-0000-4000-8000-0000000000c1');   -- autenticado sem perfil
  select count(*) into n from public.etapas;             assert n = 0, 'FALHOU: usuário sem perfil leu etapas';
  select count(*) into n from public.contratos_funcionario; assert n = 0, 'FALHOU: usuário sem perfil leu a visão';
  select count(*) into n from public.contratos;          assert n = 0, 'FALHOU: usuário sem perfil leu contratos';
  select count(*) into n from public.modulos_funcionario; assert n = 0, 'FALHOU: usuário sem perfil leu a visão de módulos';
  reset role;

  perform pg_temp.como('00000000-0000-4000-8000-0000000000b3');   -- funcionário inativo
  select count(*) into n from public.etapas;             assert n = 0, 'FALHOU: funcionário inativo leu etapas';
  select count(*) into n from public.contratos_funcionario; assert n = 0, 'FALHOU: funcionário inativo leu a visão';
  select count(*) into n from public.modulos_funcionario; assert n = 0, 'FALHOU: funcionário inativo leu a visão de módulos';
  reset role;

  perform set_config('request.jwt.claims', '{"role":"anon"}', true);   -- anônimo
  set local role anon;
  begin
    perform 1 from public.contratos;
    raise exception 'FALHOU: anônimo leu contratos';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.contratos_funcionario;
    raise exception 'FALHOU: anônimo leu a visão';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.modulos_funcionario;
    raise exception 'FALHOU: anônimo leu a visão de módulos';
  exception when insufficient_privilege then null;
  end;
  begin
    perform privado.eh_adm();
    raise exception 'FALHOU: anônimo executou função privada';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform nextval('pg_temp.b5');
  raise notice 'ok 5: sem escalada de perfil; anônimo, sem perfil e inativo não leem nada';
end $t$;

do $t$ begin raise notice 'ISOLAMENTO OK'; end $t$;

rollback;
select b.bloco, case when b.passou then 'PASSOU' else 'NAO EXECUTOU/FALHOU' end as resultado from (
  select 1 as bloco, (select is_called from b1) as passou union all
  select 2, (select is_called from b2) union all
  select 3, (select is_called from b3) union all
  select 4, (select is_called from b4) union all
  select 5, (select is_called from b5)) b order by 1;
