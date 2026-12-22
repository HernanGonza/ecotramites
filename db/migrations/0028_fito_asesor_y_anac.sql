-- Ajustes a los formularios de fitosanitarios:
--   1) "Asesor técnico (nombre, matrícula y N.º de registro)" (un solo texto) pasa a una sección con tres campos obligatorios,
--      en los tres formularios que lo tienen (expendedores, transporte, prestadores). Van al final de los datos, así la sección
--      no se mezcla con otros campos.
--   2) Prestadores con drones: la matrícula o identificación ANAC de cada dron es obligatoria y cada dron lleva su documentación
--      de ANAC (obligatoria). Se saca la documentación de ANAC general, que era opcional.
-- Solo cambia `pagos.modulos.config`: las reglas de Postgres (fito_faltantes) leen de ahí.
do $$
declare
  cfg   jsonb;
  tipos jsonb := '[]'::jsonb;
  t     jsonb;
  reqs  jsonb;
  p     int;
begin
  select config into cfg from pagos.modulos where slug = 'fitosanitarios';
  if cfg is null then return; end if;

  for t in select e from jsonb_array_elements(cfg -> 'solicitud' -> 'tipos') e loop
    reqs := t -> 'requisitos';

    -- 1) Asesor técnico en tres campos
    if exists (select 1 from jsonb_array_elements(reqs) r where r ->> 'clave' = 'asesor-tecnico') then
      select coalesce(jsonb_agg(r order by o), '[]'::jsonb) into reqs
        from jsonb_array_elements(reqs) with ordinality x(r, o) where r ->> 'clave' <> 'asesor-tecnico';
      -- posición del último dato que no es documento ni lista
      select coalesce(max(o), 0) into p
        from jsonb_array_elements(reqs) with ordinality x(r, o) where r ->> 'tipo' not in ('documento', 'lista');
      reqs := (select coalesce(jsonb_agg(r order by o), '[]'::jsonb) from jsonb_array_elements(reqs) with ordinality x(r, o) where o <= p)
           || jsonb_build_array(
                '{"clave":"asesor-nombre","etiqueta":"Nombre y apellido del asesor técnico","tipo":"texto","obligatorio":true,"seccion":"Asesor técnico"}'::jsonb,
                '{"clave":"asesor-matricula","etiqueta":"Matrícula del asesor técnico","tipo":"texto","obligatorio":true}'::jsonb,
                '{"clave":"asesor-registro","etiqueta":"N.º de registro del asesor técnico","tipo":"texto","obligatorio":true}'::jsonb)
           || (select coalesce(jsonb_agg(r order by o), '[]'::jsonb) from jsonb_array_elements(reqs) with ordinality x(r, o) where o > p);
    end if;

    -- 2) ANAC por dron (solo prestadores)
    if t ->> 'slug' = 'prestadores' then
      select coalesce(jsonb_agg(
               case when r ->> 'clave' = 'drones' then
                 jsonb_set(r, '{campos}', (
                   select coalesce(jsonb_agg(
                            case when c ->> 'clave' = 'anac' then c || '{"obligatorio":true}'::jsonb else c end order by k), '[]'::jsonb)
                     from jsonb_array_elements(r -> 'campos') with ordinality z(c, k)
                    where c ->> 'clave' <> 'anac-doc')
                   || '{"clave":"anac-doc","etiqueta":"Documentación de ANAC del dron","tipo":"documento","obligatorio":true,"ayuda":"Registro digital, autorización operacional u otra que ANAC exija para este equipo."}'::jsonb)
               else r end order by o), '[]'::jsonb) into reqs
        from jsonb_array_elements(reqs) with ordinality x(r, o)
       where r ->> 'clave' <> 'anac';
    end if;

    tipos := tipos || jsonb_build_array(jsonb_set(t, '{requisitos}', reqs));
  end loop;

  update pagos.modulos set config = jsonb_set(config, '{solicitud,tipos}', tipos) where slug = 'fitosanitarios';
end $$;
