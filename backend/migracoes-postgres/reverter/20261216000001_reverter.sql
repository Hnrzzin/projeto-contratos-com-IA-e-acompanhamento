-- Reverte a migração 1 (APAGA as tabelas e os dados). Só no projeto de testes.
-- Rode antes reverter/20261216000002_reverter.sql.
drop table if exists public.registro_acessos, public.links_empresa, public.documento_versoes, public.documentos,
  public.atribuicoes, public.etapas, public.modulos, public.valores_contrato, public.contratos,
  public.empresas, public.funcionarios, public.setores, public.profiles cascade;
drop sequence if exists public.contratos_numero_seq;
drop schema if exists privado cascade;
