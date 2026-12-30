-- ============================================================================
-- Deshace 20261229000000_outdoor_elements.sql.
--
-- OJO: se pierden todos los elementos exteriores. Edificios, áreas y rutas no
-- se tocan, y el cliente sigue funcionando: el patio se ve sin decoración.
-- ============================================================================

drop table if exists public.outdoor_elements;
alter table public.buildings drop column if exists roof_style;
