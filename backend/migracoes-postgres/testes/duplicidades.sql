-- Só leitura. Rodar antes da migração 11; lista o que impediria os índices únicos. Nada é apagado.
-- Tratamento sugerido, caso apareça algo (com cópia do banco antes):
--   documentos: mover as versões para o documento mais antigo, renumerando, e só então remover o documento vazio;
--   links: revogar (preencher revogado_em) todos menos o mais novo.
select contrato_id, tipo, count(*) as total, array_agg(id order by criado_em) as documentos
from public.documentos where tipo in ('minuta', 'contrato_pdf', 'assinado') group by contrato_id, tipo having count(*) > 1;
select contrato_id, count(*) as total, array_agg(id order by criado_em) as links
from public.links_empresa where revogado_em is null and desativado_em is null group by contrato_id having count(*) > 1;
