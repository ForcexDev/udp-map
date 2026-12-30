-- =============================================================================
-- Reversión de `supabase/seed/fotos_facultades_y_areas.sql`.
-- Elimina únicamente las filas locales (`/places/%` y `/portada-%`) sembradas
-- en `place_photos`, preservando las fotos subidas por admins a Storage.
-- =============================================================================

begin;

delete from public.place_photos
where url like '/places/%'
   or url like '/portada-%';

commit;
