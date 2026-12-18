-- Migração 11: unicidade de documento e de link ativo (CON-02) e operações compostas numa transação (CON-04, IDP-02).
-- Aplicada só em Contrato-Testes (18/12); produção aguarda autorização. O backend funciona sem ela (sem a atomicidade). Reversão: reverter/20261218000011_reverter.sql
-- Antes de aplicar: rodar testes/duplicidades.sql. Esta migração não apaga nada; com duplicatas ela para e nada muda.

do $$
declare d integer; l integer;
begin
  select count(*) into d from (select 1 from public.documentos where tipo in ('minuta', 'contrato_pdf', 'assinado') group by contrato_id, tipo having count(*) > 1) x;
  select count(*) into l from (select 1 from public.links_empresa where revogado_em is null and desativado_em is null group by contrato_id having count(*) > 1) x;
  if d > 0 or l > 0 then
    raise exception 'Há duplicidades (documentos: %, links ativos: %). Resolva antes; veja testes/duplicidades.sql.', d, l;
  end if;
end $$;

create unique index documentos_um_por_tipo_idx on public.documentos (contrato_id, tipo) where tipo in ('minuta', 'contrato_pdf', 'assinado');
create unique index links_empresa_um_ativo_idx on public.links_empresa (contrato_id) where revogado_em is null and desativado_em is null;

-- ---------- montagem do acompanhamento: tudo ou nada ----------
create function public.criar_estrutura(p_contrato uuid, p_modulos jsonb) returns void
language plpgsql set search_path = '' as $$
declare m jsonb; v_modulo uuid;
begin
  perform 1 from public.contratos where id = p_contrato for update;
  if not found then raise exception 'contrato_inexistente'; end if;
  if exists (select 1 from public.modulos where contrato_id = p_contrato) then raise exception 'ja_montado'; end if;
  for m in select * from jsonb_array_elements(p_modulos) loop
    insert into public.modulos (contrato_id, numero, nome, descricao)
    values (p_contrato, (m->>'numero')::integer, m->>'nome', m->>'descricao') returning id into v_modulo;
    insert into public.etapas (modulo_id, numero, nome, prazo, tipo, recorrencia, serie_id, criterio_aceite, responsavel_nome, concluida, concluida_em, concluida_por, concluida_em_nome_de)
    select v_modulo, e.numero, e.nome, e.prazo, e.tipo, e.recorrencia, e.serie_id, e.criterio_aceite, e.responsavel_nome, e.concluida, e.concluida_em, e.concluida_por, e.concluida_em_nome_de
    from jsonb_populate_recordset(null::public.etapas, m->'etapas') e;
  end loop;
end $$;

-- ---------- etapas recorrentes: alteração e histórico na mesma transação ----------
create function public.criar_serie(p_contrato uuid, p_etapas jsonb, p_autor uuid, p_autor_nome text) returns void
language plpgsql set search_path = '' as $$
declare v_modulo uuid; v_base integer;
begin
  perform 1 from public.contratos where id = p_contrato for update;
  if not found then raise exception 'contrato_inexistente'; end if;
  select id into v_modulo from public.modulos where contrato_id = p_contrato and nome in ('Etapas recorrentes', 'Rotina mensal') order by (nome = 'Etapas recorrentes') desc, numero limit 1;
  if v_modulo is null then
    insert into public.modulos (contrato_id, numero, nome, descricao)
    select p_contrato, coalesce(max(numero), 0) + 1, 'Etapas recorrentes', 'Etapas que se repetem até o fim do contrato.' from public.modulos where contrato_id = p_contrato
    returning id into v_modulo;
  end if;
  select coalesce(max(numero), 0) into v_base from public.etapas where modulo_id = v_modulo;
  with novas as (
    insert into public.etapas (modulo_id, numero, nome, prazo, tipo, recorrencia, serie_id, responsavel_nome)
    select v_modulo, v_base + (row_number() over (order by e.prazo))::integer, e.nome, e.prazo, e.tipo, 'mensal', e.serie_id, e.responsavel_nome
    from jsonb_populate_recordset(null::public.etapas, p_etapas) e
    returning id, nome
  )
  insert into public.etapa_historico (etapa_id, autor_id, autor_nome, acao, valor_novo) select id, p_autor, p_autor_nome, 'criacao', nome from novas;
end $$;

create function public.editar_serie(p_serie uuid, p_nome text, p_tipo text, p_dia integer, p_autor uuid, p_autor_nome text) returns void
language plpgsql set search_path = '' as $$
declare r public.etapas%rowtype; n public.etapas%rowtype; v_abertas integer := 0;
begin
  if not exists (select 1 from public.etapas where serie_id = p_serie) then raise exception 'serie_inexistente'; end if;
  for r in select * from public.etapas where serie_id = p_serie and not concluida and prazo is not null order by id for update loop
    v_abertas := v_abertas + 1;
    update public.etapas set
      nome = case when p_nome is null then nome else p_nome || ' — ' || to_char(prazo, 'MM/YYYY') end,
      tipo = coalesce(p_tipo, tipo),
      prazo = case when p_dia is null then prazo else (date_trunc('month', prazo)::date + (p_dia - 1)) end
    where id = r.id returning * into n;
    insert into public.etapa_historico (etapa_id, autor_id, autor_nome, acao, campo, valor_anterior, valor_novo)
    select r.id, p_autor, p_autor_nome, 'edicao', x.campo, x.antes, x.depois
    from (values ('nome', r.nome, n.nome), ('tipo', r.tipo, n.tipo), ('prazo', r.prazo::text, n.prazo::text)) x(campo, antes, depois)
    where x.antes is distinct from x.depois;
  end loop;
  if v_abertas = 0 then raise exception 'sem_abertas'; end if;
end $$;

create function public.remover_serie(p_serie uuid, p_autor uuid, p_autor_nome text) returns jsonb
language plpgsql set search_path = '' as $$
declare v_removidas integer; v_mantidas integer;
begin
  perform 1 from public.etapas where serie_id = p_serie order by id for update;
  if not found then raise exception 'serie_inexistente'; end if;
  insert into public.etapa_historico (etapa_id, autor_id, autor_nome, acao, valor_anterior, motivo)
  select id, p_autor, p_autor_nome, 'arquivamento', nome, 'etapa recorrente removida' from public.etapas where serie_id = p_serie and not concluida;
  delete from public.etapas where serie_id = p_serie and not concluida;
  get diagnostics v_removidas = row_count;
  select count(*) into v_mantidas from public.etapas where serie_id = p_serie;
  return jsonb_build_object('removidas', v_removidas, 'mantidas', v_mantidas);
end $$;

revoke all on function public.criar_estrutura(uuid, jsonb), public.criar_serie(uuid, jsonb, uuid, text),
  public.editar_serie(uuid, text, text, integer, uuid, text), public.remover_serie(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.criar_estrutura(uuid, jsonb), public.criar_serie(uuid, jsonb, uuid, text),
  public.editar_serie(uuid, text, text, integer, uuid, text), public.remover_serie(uuid, uuid, text) to service_role;
