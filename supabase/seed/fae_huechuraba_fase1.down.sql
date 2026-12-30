-- ============================================================================
-- Deshace fae_huechuraba_fase1.sql con lo que había en la base al medir.
-- OJO: pisa lo que se haya editado después.
-- ============================================================================

begin;

delete from public.buildings where id = 'economia-porteria-santaclara';

delete from public.buildings where id = 'economia-modulo-servicios';

delete from public.buildings where id = 'economia-porteria-rinconada';

delete from public.buildings where id = 'economia-zocalo';

delete from public.buildings where id = 'economia-cubo';

delete from public.buildings where id = 'economia-barra';

update public.faculties
set polygon = '{"type":"Polygon","coordinates":[[[-70.6128535,-33.3943754],[-70.6136567,-33.393674],[-70.6129,-33.3916369],[-70.6118879,-33.3918857],[-70.611865,-33.3928583],[-70.6118726,-33.3930592],[-70.6119834,-33.3932696],[-70.6121744,-33.3935056],[-70.6125448,-33.3939903],[-70.6128045,-33.394408],[-70.6128535,-33.3943754]]]}'::jsonb
where id = 'economia';

commit;
