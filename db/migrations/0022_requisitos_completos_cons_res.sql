-- Consultores y reservas: la misma última barrera que fitosanitarios (0019): una solicitud incompleta no pasa a
-- "enviada" ni a "aprobada". Esquema `pagos`.

create or replace function pagos.cons_faltantes(p_id uuid, p_tipo text, p_datos jsonb)
returns text[]
language plpgsql
stable
as $$
declare
  cfg      jsonb;
  req      jsonb;
  faltan   text[] := '{}';
  clave    text;
  tipo_req text;
  v        text;
  oblig    boolean;
  digitos  text;
  pesos    int[] := array[5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  suma     int;
  resto    int;
  verif    int;
  tiene    boolean;
  malo     boolean;
begin
  select config -> 'solicitud' into cfg from pagos.modulos where slug = 'consultores';
  if cfg is null then
    raise exception 'Falta la configuración del módulo consultores (pagos.modulos)' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from jsonb_array_elements(cfg -> 'tipos') t where t ->> 'slug' = p_tipo) then
    raise exception 'El tipo de solicitud "%" no existe en la configuración', p_tipo using errcode = 'check_violation';
  end if;

  for req in
    select e from jsonb_array_elements(coalesce(cfg -> 'requisitosComunes', '[]'::jsonb)) e
    union all
    select e from jsonb_array_elements(
      coalesce((select t -> 'requisitos' from jsonb_array_elements(cfg -> 'tipos') t where t ->> 'slug' = p_tipo), '[]'::jsonb)
    ) e
  loop
    clave := req ->> 'clave';
    tipo_req := req ->> 'tipo';

    if tipo_req = 'documento' then
      oblig := case
        when coalesce((req ->> 'soloPoder')::boolean, false) then coalesce(p_datos ->> 'representa', '') = 'Presento en nombre del titular'
        else coalesce((req ->> 'obligatorio')::boolean, false)
      end;
      tiene := exists (
        select 1 from pagos.cons_documentos d where d.solicitud_id = p_id and d.requisito = clave and d.reemplazado_en is null
      );
      if oblig and not tiene then
        faltan := faltan || clave;
      elsif tiene and coalesce(req -> 'venceEn', 'false'::jsonb) not in ('false'::jsonb, 'null'::jsonb)
            and exists (select 1 from pagos.cons_documentos d
                         where d.solicitud_id = p_id and d.requisito = clave and d.reemplazado_en is null and d.vence_en is null) then
        faltan := faltan || clave;
      end if;
      continue;
    end if;

    -- Dato (texto, número, fecha, opción)
    v := btrim(coalesce(p_datos ->> clave, ''));
    oblig := coalesce((req ->> 'obligatorio')::boolean, false);
    if v = '' then
      if oblig then faltan := faltan || clave; end if;
      continue;
    end if;

    malo := false;
    if length(v) > 500 then
      malo := true;
    elsif tipo_req = 'numero' then
      malo := v !~ '^[+-]?([0-9]+([.,][0-9]*)?|[.,][0-9]+)([eE][+-]?[0-9]+)?$';
    elsif tipo_req = 'fecha' then
      if v !~ '^\d{4}-\d{2}-\d{2}$' then
        malo := true;
      else
        begin
          perform v::date;
        exception when others then
          malo := true;
        end;
      end if;
    elsif tipo_req = 'opcion' then
      malo := not exists (select 1 from jsonb_array_elements_text(coalesce(req -> 'opciones', '[]'::jsonb)) o where o = v);
    elsif tipo_req = 'texto' and req ->> 'formato' = 'dni-cuit' then
      digitos := regexp_replace(v, '\D', '', 'g');
      if length(digitos) in (7, 8) then
        malo := false;
      elsif length(digitos) = 11 then
        suma := 0;
        for i in 1..10 loop
          suma := suma + pesos[i] * substr(digitos, i, 1)::int;
        end loop;
        resto := 11 - (suma % 11);
        verif := case when resto = 11 then 0 when resto = 10 then 9 else resto end;
        malo := verif <> substr(digitos, 11, 1)::int;
      else
        malo := true;
      end if;
    elsif tipo_req = 'texto' and req ->> 'formato' = 'email' then
      malo := v !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$';
    end if;
    if malo then faltan := faltan || clave; end if;
  end loop;

  return faltan;
end;
$$;

create or replace function pagos.cons_exigir_completa()
returns trigger
language plpgsql
as $$
declare
  faltan text[];
begin
  faltan := pagos.cons_faltantes(new.id, new.tipo, new.datos);
  if coalesce(array_length(faltan, 1), 0) > 0 then
    raise exception 'La solicitud % está incompleta: faltan o son inválidos (%). No puede pasar a "%".',
      new.numero, array_to_string(faltan, ', '), new.estado
      using errcode = 'check_violation',
            hint = 'Completá todos los datos y documentos obligatorios antes de enviarla o aprobarla.';
  end if;
  return new;
end;
$$;

drop trigger if exists cons_solicitudes_completa_alta on pagos.cons_solicitudes;
create trigger cons_solicitudes_completa_alta
  before insert on pagos.cons_solicitudes
  for each row
  when (new.estado in ('enviada', 'aprobada'))
  execute function pagos.cons_exigir_completa();

drop trigger if exists cons_solicitudes_completa_estado on pagos.cons_solicitudes;
create trigger cons_solicitudes_completa_estado
  before update of estado on pagos.cons_solicitudes
  for each row
  when (new.estado in ('enviada', 'aprobada') and old.estado is distinct from new.estado)
  execute function pagos.cons_exigir_completa();

create or replace function pagos.res_faltantes(p_id uuid, p_tipo text, p_datos jsonb)
returns text[]
language plpgsql
stable
as $$
declare
  cfg      jsonb;
  req      jsonb;
  faltan   text[] := '{}';
  clave    text;
  tipo_req text;
  v        text;
  oblig    boolean;
  digitos  text;
  pesos    int[] := array[5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  suma     int;
  resto    int;
  verif    int;
  tiene    boolean;
  malo     boolean;
begin
  select config -> 'solicitud' into cfg from pagos.modulos where slug = 'reservas';
  if cfg is null then
    raise exception 'Falta la configuración del módulo reservas (pagos.modulos)' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from jsonb_array_elements(cfg -> 'tipos') t where t ->> 'slug' = p_tipo) then
    raise exception 'El tipo de solicitud "%" no existe en la configuración', p_tipo using errcode = 'check_violation';
  end if;

  for req in
    select e from jsonb_array_elements(coalesce(cfg -> 'requisitosComunes', '[]'::jsonb)) e
    union all
    select e from jsonb_array_elements(
      coalesce((select t -> 'requisitos' from jsonb_array_elements(cfg -> 'tipos') t where t ->> 'slug' = p_tipo), '[]'::jsonb)
    ) e
  loop
    clave := req ->> 'clave';
    tipo_req := req ->> 'tipo';

    if tipo_req = 'documento' then
      oblig := case
        when coalesce((req ->> 'soloPoder')::boolean, false) then coalesce(p_datos ->> 'representa', '') = 'Presento en nombre del titular'
        else coalesce((req ->> 'obligatorio')::boolean, false)
      end;
      tiene := exists (
        select 1 from pagos.res_documentos d where d.solicitud_id = p_id and d.requisito = clave and d.reemplazado_en is null
      );
      if oblig and not tiene then
        faltan := faltan || clave;
      elsif tiene and coalesce(req -> 'venceEn', 'false'::jsonb) not in ('false'::jsonb, 'null'::jsonb)
            and exists (select 1 from pagos.res_documentos d
                         where d.solicitud_id = p_id and d.requisito = clave and d.reemplazado_en is null and d.vence_en is null) then
        faltan := faltan || clave;
      end if;
      continue;
    end if;

    -- Dato (texto, número, fecha, opción)
    v := btrim(coalesce(p_datos ->> clave, ''));
    oblig := coalesce((req ->> 'obligatorio')::boolean, false);
    if v = '' then
      if oblig then faltan := faltan || clave; end if;
      continue;
    end if;

    malo := false;
    if length(v) > 500 then
      malo := true;
    elsif tipo_req = 'numero' then
      malo := v !~ '^[+-]?([0-9]+([.,][0-9]*)?|[.,][0-9]+)([eE][+-]?[0-9]+)?$';
    elsif tipo_req = 'fecha' then
      if v !~ '^\d{4}-\d{2}-\d{2}$' then
        malo := true;
      else
        begin
          perform v::date;
        exception when others then
          malo := true;
        end;
      end if;
    elsif tipo_req = 'opcion' then
      malo := not exists (select 1 from jsonb_array_elements_text(coalesce(req -> 'opciones', '[]'::jsonb)) o where o = v);
    elsif tipo_req = 'texto' and req ->> 'formato' = 'dni-cuit' then
      digitos := regexp_replace(v, '\D', '', 'g');
      if length(digitos) in (7, 8) then
        malo := false;
      elsif length(digitos) = 11 then
        suma := 0;
        for i in 1..10 loop
          suma := suma + pesos[i] * substr(digitos, i, 1)::int;
        end loop;
        resto := 11 - (suma % 11);
        verif := case when resto = 11 then 0 when resto = 10 then 9 else resto end;
        malo := verif <> substr(digitos, 11, 1)::int;
      else
        malo := true;
      end if;
    elsif tipo_req = 'texto' and req ->> 'formato' = 'email' then
      malo := v !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$';
    end if;
    if malo then faltan := faltan || clave; end if;
  end loop;

  return faltan;
end;
$$;

create or replace function pagos.res_exigir_completa()
returns trigger
language plpgsql
as $$
declare
  faltan text[];
begin
  faltan := pagos.res_faltantes(new.id, new.tipo, new.datos);
  if coalesce(array_length(faltan, 1), 0) > 0 then
    raise exception 'La solicitud % está incompleta: faltan o son inválidos (%). No puede pasar a "%".',
      new.numero, array_to_string(faltan, ', '), new.estado
      using errcode = 'check_violation',
            hint = 'Completá todos los datos y documentos obligatorios antes de enviarla o aprobarla.';
  end if;
  return new;
end;
$$;

drop trigger if exists res_solicitudes_completa_alta on pagos.res_solicitudes;
create trigger res_solicitudes_completa_alta
  before insert on pagos.res_solicitudes
  for each row
  when (new.estado in ('enviada', 'aprobada'))
  execute function pagos.res_exigir_completa();

drop trigger if exists res_solicitudes_completa_estado on pagos.res_solicitudes;
create trigger res_solicitudes_completa_estado
  before update of estado on pagos.res_solicitudes
  for each row
  when (new.estado in ('enviada', 'aprobada') and old.estado is distinct from new.estado)
  execute function pagos.res_exigir_completa();
