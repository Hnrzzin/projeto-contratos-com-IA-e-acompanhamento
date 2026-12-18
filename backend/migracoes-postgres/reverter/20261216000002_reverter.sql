-- Reverte a migração 2 (acesso). Dados não são apagados.
drop view if exists public.contratos_funcionario;
drop view if exists public.modulos_funcionario;
drop trigger if exists etapas_restringe_update on public.etapas;
drop policy if exists adm_total on public.profiles;
drop policy if exists adm_total on public.setores;
drop policy if exists adm_total on public.funcionarios;
drop policy if exists adm_total on public.empresas;
drop policy if exists adm_total on public.contratos;
drop policy if exists adm_total on public.valores_contrato;
drop policy if exists adm_total on public.modulos;
drop policy if exists adm_total on public.etapas;
drop policy if exists adm_total on public.atribuicoes;
drop policy if exists adm_total on public.documentos;
drop policy if exists adm_total on public.documento_versoes;
drop policy if exists adm_total on public.links_empresa;
drop policy if exists adm_le on public.registro_acessos;
drop policy if exists proprio_perfil on public.profiles;
drop policy if exists proprio_cadastro on public.funcionarios;
drop policy if exists proprias_atribuicoes on public.atribuicoes;
drop policy if exists etapas_atribuidas_le on public.etapas;
drop policy if exists etapas_atribuidas_conclui on public.etapas;
drop function if exists privado.restringe_update_etapa();
drop function if exists privado.funcionario_atual();
drop function if exists privado.eh_adm();
-- A RLS continua ligada: sem política, só a chave de serviço (backend) lê e grava.
-- Quem está logado perde também os privilégios concedidos pela migração 2.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
