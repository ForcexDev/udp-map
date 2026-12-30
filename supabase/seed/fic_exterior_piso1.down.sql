-- ============================================================================
-- Deshace fic_exterior_piso1.sql con las geometrías leídas de la base el
-- 2026-12-29. OJO: borra la bodega, las zonas nuevas y todos los elementos
-- exteriores de la FIC, también los que se hayan editado después.
-- ============================================================================

begin;

delete from public.outdoor_elements where faculty_id = 'ingenieria';
delete from public.areas
  where faculty_id = 'ingenieria' and building_id is null
    and name in ('Explanada', 'Patio techado', 'Pasaje sur');
delete from public.areas
  where building_id = 'ingenieria-e441' and floor = 1
    and name in ('Cofradía', 'Bicicletero', 'IEEE');
delete from public.buildings where id = 'ingenieria-bodega';

update public.areas set name = 'Patio', polygon = '{"type":"Polygon","coordinates":[[[-70.6615096,-33.4529593],[-70.66107402734052,-33.45289224748614],[-70.6610461,-33.4530498],[-70.6614801,-33.4531345],[-70.6615096,-33.4529593]]]}'::jsonb
  where id = 'a44470b7-7959-4240-9ca0-eec7eea2f9f3';
update public.buildings set footprint = '{"type":"Polygon","coordinates":[[[-70.66107798015511,-33.452722158505445],[-70.6610482714442,-33.45285405290307],[-70.66112938545605,-33.4528681377078],[-70.6611590170016,-33.45273469899643],[-70.66107798015511,-33.452722158505445]]]}'::jsonb
  where id = 'ingenieria-e441';
update public.buildings set footprint = '{"type":"Polygon","coordinates":[[[-70.6615096,-33.4529593],[-70.66124134285852,-33.452918020994005],[-70.66128354242998,-33.452721115854395],[-70.6615424,-33.4527626],[-70.6615096,-33.4529593]]]}'::jsonb
  where id = 'ingenieria-nucleo-de-astronomia-y-caea';

update public.buildings set roof_style = null where faculty_id = 'ingenieria';

commit;
