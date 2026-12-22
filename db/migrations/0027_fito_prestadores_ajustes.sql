-- Ajustes al formulario de prestadores de servicios (fitosanitarios):
--   1) Ámbito de actividad: se agrega "Campo ganadero".
--   2) Cada dron lleva una foto del equipo (obligatoria).
--   3) La documentación de ANAC solo se pide si contestó que aplica con drones.
-- Cambia solo la configuración (`pagos.modulos.config`): las reglas de validación de Postgres leen de ahí.
update pagos.modulos
   set config = jsonb_set(config, '{solicitud,tipos}', (
     select jsonb_agg(
              case when t ->> 'slug' = 'prestadores' then
                jsonb_set(t, '{requisitos}', (
                  select jsonb_agg(
                           case r ->> 'clave'
                             when 'ambito' then
                               case when r -> 'elecciones' @> '[{"valor":"ganadero"}]'::jsonb then r
                                    else jsonb_set(r, '{elecciones}',
                                           jsonb_build_array(r -> 'elecciones' -> 0, '{"valor":"ganadero","etiqueta":"Campo ganadero"}'::jsonb)
                                           || (select coalesce(jsonb_agg(e order by k), '[]'::jsonb)
                                                 from jsonb_array_elements(r -> 'elecciones') with ordinality z(e, k) where k > 1))
                               end
                             when 'anac' then
                               r || '{"siDato":{"clave":"usa-drones","valor":"Sí"}}'::jsonb
                             when 'drones' then
                               case when exists (select 1 from jsonb_array_elements(r -> 'campos') c where c ->> 'clave' = 'foto') then r
                                    else jsonb_set(r, '{campos}', (r -> 'campos') ||
                                           '{"clave":"foto","etiqueta":"Foto del equipo","tipo":"documento","obligatorio":true,"ayuda":"Una foto donde se vea el dron completo."}'::jsonb)
                               end
                             else r
                           end order by ord)
                    from jsonb_array_elements(t -> 'requisitos') with ordinality x(r, ord)))
              else t end order by o)
       from jsonb_array_elements(config -> 'solicitud' -> 'tipos') with ordinality y(t, o)))
 where slug = 'fitosanitarios';
