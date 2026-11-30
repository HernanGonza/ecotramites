-- Fitosanitarios: una solicitud NO puede pasar a "enviada" ni a "aprobada" si no están todos los datos y documentos obligatorios.
--
-- Es la ÚLTIMA barrera, la que no depende de ningún código: aunque el formulario, la API del solicitante y el panel del técnico fallaran
-- (o alguien escribiera directo en la base), Postgres rechaza el cambio de estado con un error. Las otras tres barreras son:
--   1) el formulario (el botón queda deshabilitado), 2) la API al enviar, 3) la API del panel al aprobar (y su botón).
--
-- Las reglas son las mismas que `requisitosPendientes` de packages/shared (los requisitos salen de pagos.modulos.config):
--   - requisitos comunes + los del tipo de la solicitud;
--   - dato obligatorio vacío, o con formato inválido (número, fecha, opción, DNI/CUIT con dígito verificador, mail) → falta;
--   - documento obligatorio sin archivo vigente (no reemplazado) → falta; un `soloPoder` es obligatorio solo si presenta en nombre del titular;
--   - documento que pide vencimiento (`venceEn`) y no lo tiene cargado → falta.
-- Solo valida el CAMBIO a esos estados: no toca solicitudes ya existentes ni el resto de las transiciones.
-- Esquema `pagos` (propio de la botonera): no toca nada de Ecodatos.

create or replace function pagos.fito_faltantes(p_id uuid, p_tipo text, p_datos jsonb)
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
  select config -> 'solicitud' into cfg from pagos.modulos where slug = 'fitosanitarios';
  if cfg is null then
    raise exception 'Falta la configuración del módulo fitosanitarios (pagos.modulos)' using errcode = 'check_violation';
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
        select 1 from pagos.fito_documentos d where d.solicitud_id = p_id and d.requisito = clave and d.reemplazado_en is null
      );
      if oblig and not tiene then
        faltan := faltan || clave;
      elsif tiene and coalesce(req -> 'venceEn', 'false'::jsonb) not in ('false'::jsonb, 'null'::jsonb)
            and exists (select 1 from pagos.fito_documentos d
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

create or replace function pagos.fito_exigir_completa()
returns trigger
language plpgsql
as $$
declare
  faltan text[];
begin
  faltan := pagos.fito_faltantes(new.id, new.tipo, new.datos);
  if coalesce(array_length(faltan, 1), 0) > 0 then
    raise exception 'La solicitud % está incompleta: faltan o son inválidos (%). No puede pasar a "%".',
      new.numero, array_to_string(faltan, ', '), new.estado
      using errcode = 'check_violation',
            hint = 'Completá todos los datos y documentos obligatorios antes de enviarla o aprobarla.';
  end if;
  return new;
end;
$$;

drop trigger if exists fito_solicitudes_completa_alta on pagos.fito_solicitudes;
create trigger fito_solicitudes_completa_alta
  before insert on pagos.fito_solicitudes
  for each row
  when (new.estado in ('enviada', 'aprobada'))
  execute function pagos.fito_exigir_completa();

drop trigger if exists fito_solicitudes_completa_estado on pagos.fito_solicitudes;
create trigger fito_solicitudes_completa_estado
  before update of estado on pagos.fito_solicitudes
  for each row
  when (new.estado in ('enviada', 'aprobada') and old.estado is distinct from new.estado)
  execute function pagos.fito_exigir_completa();
