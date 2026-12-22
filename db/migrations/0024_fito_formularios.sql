-- Fitosanitarios: los formularios definitivos (documentación del área, 2026).
--
-- Cuatro trámites: transporte, expendedores, asesores técnicos y prestadores de servicios (con o sin drones). Una
-- solicitud puede emitir varios certificados (uno por actividad tildada o por vehículo) y la tasa se suma.
-- Las listas (vehículos, drones, operarios) se guardan como claves planas: datos["drones"] = "a1,b2" y
-- datos["drones.a1.marca"]; los documentos usan la misma clave como `requisito`. No hay tablas nuevas.
--
-- La fecha límite para acreditar el curso de operario (180 días desde que se habilite) se carga cuando se conozca en
-- config -> solicitud -> tipos[prestadores] -> requisitos[operarios] -> alMenosUno -> desde  ('AAAA-MM-DD').
--
-- Toca public.tipos_fito_domi (catálogo de Ecodatos): agrega los tipos de certificado que falten.

do $$
begin
  if exists (select 1 from pagos.fito_solicitudes where tipo in ('comercio', 'vehiculo', 'deposito', 'fraccionamiento')) then
    raise exception 'Hay solicitudes del formulario anterior (de prueba). Limpiarlas primero con db/limpieza/limpiar-datos-de-prueba.sql';
  end if;
end $$;

insert into public.tipos_fito_domi (nombre)
select n.nombre
  from (values ('Vehículo', 'vehiculo'), ('Comercio', 'comercio'), ('Importación', 'importacion'), ('Depósito', 'deposito'), ('Distribución', 'distribucion'), ('Fraccionamiento', 'fraccionamiento'), ('Formulación', 'formulacion'), ('Fabricación', 'fabricacion'), ('Asesor técnico', 'asesor'), ('Prestador de servicios', 'prestador')) as n(nombre, slug)
 where not exists (
   select 1 from public.tipos_fito_domi t where translate(lower(btrim(t.nombre)), 'áéíóú', 'aeiou') like n.slug || '%'
 );

update pagos.modulos
   set config = jsonb_set(jsonb_set(jsonb_set(config,
         '{monto,conceptos}', $json${
 "vehiculo": "certificado-vehiculo",
 "comercio": "certificado-comercio",
 "importacion": "certificado-importacion",
 "deposito": "certificado-deposito",
 "distribucion": "certificado-distribucion",
 "fraccionamiento": "certificado-fraccionamiento",
 "formulacion": "certificado-formulacion",
 "fabricacion": "certificado-fabricacion",
 "asesor": "certificado-asesor",
 "prestador": "certificado-prestador"
}$json$::jsonb),
         '{solicitud,requisitosComunes}', $json$[
 {
  "clave": "identificador",
  "etiqueta": "DNI o CUIT del titular",
  "tipo": "texto",
  "obligatorio": true,
  "formato": "dni-cuit",
  "ayuda": "Solo números, sin guiones."
 },
 {
  "clave": "titular",
  "etiqueta": "Nombre y apellido o razón social",
  "tipo": "texto",
  "obligatorio": true
 },
 {
  "clave": "telefono",
  "etiqueta": "Teléfono celular",
  "tipo": "texto",
  "obligatorio": true
 },
 {
  "clave": "domicilio",
  "etiqueta": "Domicilio legal",
  "tipo": "texto",
  "obligatorio": true,
  "ayuda": "Calle, número, código postal, localidad y provincia."
 },
 {
  "clave": "representa",
  "etiqueta": "¿Quién presenta la solicitud?",
  "tipo": "opcion",
  "opciones": [
   "Soy el titular",
   "Presento en nombre del titular"
  ],
  "obligatorio": true
 },
 {
  "clave": "poder",
  "etiqueta": "Poder firmado (si presentás en nombre del titular)",
  "tipo": "documento",
  "obligatorio": false,
  "soloPoder": true,
  "ayuda": "PDF firmado que acredite que podés actuar en nombre del titular. No hace falta escribano y no vence."
 },
 {
  "clave": "declaracion",
  "etiqueta": "Declaro que los datos son verdaderos y que cumplo la normativa vigente",
  "tipo": "opcion",
  "opciones": [
   "Acepto"
  ],
  "obligatorio": true
 }
]$json$::jsonb),
         '{solicitud,tipos}', $json$[
 {
  "slug": "transporte",
  "nombre": "Transporte",
  "descripcion": "Vehículos que transportan productos fitosanitarios o domisanitarios.",
  "unidad": "por cada vehículo",
  "certificados": {
   "por": "lista",
   "clave": "vehiculos",
   "slug": "vehiculo",
   "etiquetaClave": "dominio"
  },
  "requisitos": [
   {
    "clave": "asesor-tecnico",
    "etiqueta": "Asesor técnico (nombre, matrícula y N.º de registro)",
    "tipo": "texto",
    "obligatorio": true
   },
   {
    "clave": "responsable-administrativo",
    "etiqueta": "Responsable administrativo",
    "tipo": "texto",
    "obligatorio": true
   },
   {
    "clave": "dni",
    "etiqueta": "DNI (ambos lados)",
    "tipo": "documento",
    "obligatorio": true
   },
   {
    "clave": "licencia",
    "etiqueta": "Licencia de conducir vigente (ambos lados)",
    "tipo": "documento",
    "obligatorio": true,
    "venceEn": true
   },
   {
    "clave": "constancia-arca",
    "etiqueta": "Constancia de CUIT ARCA, actividad transporte",
    "tipo": "documento",
    "obligatorio": false,
    "ayuda": "Solo si la tenés (por ejemplo, camiones)."
   },
   {
    "clave": "nota-asesor",
    "etiqueta": "Nota de asignación y aceptación del asesor técnico",
    "tipo": "documento",
    "obligatorio": true,
    "ayuda": "Firmada por la empresa y el profesional, certificada ante escribano o juez de paz.",
    "plantilla": "plantillas/nota-vinculacion.docx"
   },
   {
    "clave": "vehiculos",
    "etiqueta": "Vehículos",
    "tipo": "lista",
    "item": "Vehículo",
    "campos": [
     {
      "clave": "dominio",
      "etiqueta": "Dominio (patente)",
      "tipo": "texto",
      "obligatorio": true
     },
     {
      "clave": "marca-modelo",
      "etiqueta": "Marca y modelo",
      "tipo": "texto",
      "obligatorio": true
     },
     {
      "clave": "cedula",
      "etiqueta": "Cédula verde (ambos lados)",
      "tipo": "documento",
      "obligatorio": true
     },
     {
      "clave": "seguro",
      "etiqueta": "Seguro o póliza",
      "tipo": "documento",
      "obligatorio": true,
      "venceEn": true
     },
     {
      "clave": "vtv",
      "etiqueta": "VTV",
      "tipo": "documento",
      "obligatorio": true,
      "venceEn": true,
      "ayuda": "Cargá también la fecha de vencimiento de la VTV."
     },
     {
      "clave": "autorizacion",
      "etiqueta": "Autorización de manejo",
      "tipo": "documento",
      "obligatorio": false,
      "ayuda": "Si no sos el titular del vehículo."
     }
    ],
    "obligatorio": true
   }
  ]
 },
 {
  "slug": "expendedores",
  "nombre": "Expendedores",
  "descripcion": "Comercio, importación, depósito, distribución, fraccionamiento, formulación y fabricación.",
  "unidad": "por cada actividad",
  "certificados": {
   "por": "opcion",
   "clave": "actividades",
   "etiquetaClave": "direccion-local"
  },
  "requisitos": [
   {
    "clave": "actividades",
    "etiqueta": "Actividades del establecimiento",
    "tipo": "multiple",
    "elecciones": [
     {
      "valor": "comercio",
      "etiqueta": "Comercio/Venta"
     },
     {
      "valor": "importacion",
      "etiqueta": "Importación"
     },
     {
      "valor": "deposito",
      "etiqueta": "Depósito"
     },
     {
      "valor": "distribucion",
      "etiqueta": "Distribución"
     },
     {
      "valor": "fraccionamiento",
      "etiqueta": "Fraccionamiento"
     },
     {
      "valor": "formulacion",
      "etiqueta": "Formulación"
     },
     {
      "valor": "fabricacion",
      "etiqueta": "Fabricación"
     }
    ],
    "obligatorio": true,
    "ayuda": "Tildá todas las que correspondan: se emite un certificado por cada una."
   },
   {
    "clave": "direccion-local",
    "etiqueta": "Domicilio comercial",
    "tipo": "texto",
    "obligatorio": true
   },
   {
    "clave": "responsable-administrativo",
    "etiqueta": "Responsable administrativo",
    "tipo": "texto",
    "obligatorio": true
   },
   {
    "clave": "asesor-tecnico",
    "etiqueta": "Asesor técnico (nombre, matrícula y N.º de registro)",
    "tipo": "texto",
    "obligatorio": true
   },
   {
    "clave": "registro-municipal",
    "etiqueta": "Registro o habilitación municipal N.º",
    "tipo": "texto",
    "obligatorio": true
   },
   {
    "clave": "equipamiento",
    "etiqueta": "Equipamiento e instalaciones del establecimiento",
    "tipo": "texto",
    "obligatorio": true
   },
   {
    "clave": "observaciones",
    "etiqueta": "Observaciones",
    "tipo": "texto",
    "obligatorio": false
   },
   {
    "clave": "habilitacion-municipal",
    "etiqueta": "Habilitación municipal",
    "tipo": "documento",
    "obligatorio": true
   },
   {
    "clave": "constancia-arca",
    "etiqueta": "Constancia de inscripción en ARCA",
    "tipo": "documento",
    "obligatorio": true
   },
   {
    "clave": "constancia-atm",
    "etiqueta": "Constancia de Rentas de Misiones (ATM)",
    "tipo": "documento",
    "obligatorio": true
   },
   {
    "clave": "nota-asesor",
    "etiqueta": "Nota de asignación y aceptación del asesor técnico",
    "tipo": "documento",
    "obligatorio": true,
    "ayuda": "Firmada por la empresa y el profesional, certificada ante escribano o juez de paz.",
    "plantilla": "plantillas/nota-vinculacion.docx"
   }
  ]
 },
 {
  "slug": "asesores",
  "nombre": "Asesores técnicos",
  "descripcion": "Profesionales que actúan como asesores técnicos.",
  "certificados": {
   "por": "solicitud",
   "slug": "asesor",
   "etiquetaClave": "matricula"
  },
  "requisitos": [
   {
    "clave": "edad",
    "etiqueta": "Edad",
    "tipo": "numero",
    "obligatorio": true
   },
   {
    "clave": "titulo",
    "etiqueta": "Título académico habilitante",
    "tipo": "texto",
    "obligatorio": true
   },
   {
    "clave": "especializacion",
    "etiqueta": "Especialización o capacitación adicional",
    "tipo": "texto",
    "obligatorio": false,
    "ayuda": "Solo la relacionada con fitosanitarios y domisanitarios."
   },
   {
    "clave": "matricula",
    "etiqueta": "Matrícula profesional",
    "tipo": "texto",
    "obligatorio": true
   },
   {
    "clave": "ambito",
    "etiqueta": "Ámbito de actuación",
    "tipo": "texto",
    "obligatorio": true,
    "ayuda": "Campo, desinfección domiciliaria, dirección técnica en industria o comercio, etc."
   },
   {
    "clave": "dni",
    "etiqueta": "Copia del DNI",
    "tipo": "documento",
    "obligatorio": true
   },
   {
    "clave": "titulo-copia",
    "etiqueta": "Copia del título profesional",
    "tipo": "documento",
    "obligatorio": true
   },
   {
    "clave": "constancia-matricula",
    "etiqueta": "Constancia de matrícula profesional vigente",
    "tipo": "documento",
    "obligatorio": true
   },
   {
    "clave": "nota-asesor",
    "etiqueta": "Nota de asignación y aceptación del asesor técnico",
    "tipo": "documento",
    "obligatorio": true,
    "ayuda": "Firmada por la empresa y el profesional, certificada ante escribano o juez de paz.",
    "plantilla": "plantillas/nota-vinculacion.docx"
   }
  ]
 },
 {
  "slug": "prestadores",
  "nombre": "Prestadores de servicios",
  "descripcion": "Aplicaciones y servicios a terceros o en predio propio, con o sin drones.",
  "certificados": {
   "por": "solicitud",
   "slug": "prestador",
   "etiquetaClave": "titular"
  },
  "requisitos": [
   {
    "clave": "email-contacto",
    "etiqueta": "Correo de la casa central",
    "tipo": "texto",
    "obligatorio": false,
    "formato": "email"
   },
   {
    "clave": "sucursal",
    "etiqueta": "Sucursal: domicilio, correo y celular",
    "tipo": "texto",
    "obligatorio": false
   },
   {
    "clave": "responsable-administrativo",
    "etiqueta": "Responsable legal o administrativo",
    "tipo": "texto",
    "obligatorio": true
   },
   {
    "clave": "ambito",
    "etiqueta": "Ámbito de actividad",
    "tipo": "multiple",
    "elecciones": [
     {
      "valor": "agricola",
      "etiqueta": "Campo agrícola"
     },
     {
      "valor": "forestal",
      "etiqueta": "Campo forestal"
     },
     {
      "valor": "desinfeccion",
      "etiqueta": "Desinfección domiciliaria"
     },
     {
      "valor": "otro",
      "etiqueta": "Otro"
     }
    ],
    "obligatorio": true
   },
   {
    "clave": "ambito-otro",
    "etiqueta": "Si marcaste \"Otro\", cuál",
    "tipo": "texto",
    "obligatorio": false
   },
   {
    "clave": "modalidad",
    "etiqueta": "Modalidad",
    "tipo": "opcion",
    "opciones": [
     "Servicios a terceros",
     "Predio propio o bajo su administración"
    ],
    "obligatorio": true
   },
   {
    "clave": "equipamiento",
    "etiqueta": "Equipamiento e instalaciones",
    "tipo": "texto",
    "obligatorio": true
   },
   {
    "clave": "asesor-tecnico",
    "etiqueta": "Asesor técnico (nombre, matrícula y N.º de registro)",
    "tipo": "texto",
    "obligatorio": true
   },
   {
    "clave": "observaciones",
    "etiqueta": "Observaciones",
    "tipo": "texto",
    "obligatorio": false
   },
   {
    "clave": "solicitud-firmada",
    "etiqueta": "Solicitud firmada por el solicitante y el asesor técnico",
    "tipo": "documento",
    "obligatorio": true,
    "ayuda": "El asesor tiene que estar habilitado y con la matrícula al día."
   },
   {
    "clave": "constancia-arca",
    "etiqueta": "Constancia de inscripción en ARCA",
    "tipo": "documento",
    "obligatorio": true
   },
   {
    "clave": "dni",
    "etiqueta": "DNI del titular o apoderado",
    "tipo": "documento",
    "obligatorio": true
   },
   {
    "clave": "acta-constitucion",
    "etiqueta": "Acta de constitución",
    "tipo": "documento",
    "obligatorio": false,
    "obligatorioSiJuridica": true,
    "ayuda": "Obligatoria para personas jurídicas."
   },
   {
    "clave": "certificado-domicilio",
    "etiqueta": "Certificado de domicilio en Misiones",
    "tipo": "documento",
    "obligatorio": true,
    "ayuda": "Las empresas radicadas fuera de la provincia presentan la certificación de escribano o juez de paz."
   },
   {
    "clave": "habilitacion-municipal",
    "etiqueta": "Habilitación municipal",
    "tipo": "documento",
    "obligatorio": true
   },
   {
    "clave": "constancia-atm",
    "etiqueta": "Constancia de Rentas de Misiones (ATM)",
    "tipo": "documento",
    "obligatorio": true
   },
   {
    "clave": "nota-asesor",
    "etiqueta": "Nota de asignación y aceptación del asesor técnico",
    "tipo": "documento",
    "obligatorio": true,
    "ayuda": "Firmada por la empresa y el profesional, certificada ante escribano o juez de paz.",
    "plantilla": "plantillas/nota-vinculacion.docx"
   },
   {
    "clave": "anac",
    "etiqueta": "Documentación de ANAC (registro digital, autorización operacional u otra)",
    "tipo": "documento",
    "obligatorio": false,
    "ayuda": "Solo si ANAC la exige según la categoría y el tipo de operación (Res. 550/2025)."
   },
   {
    "clave": "ddjj-anual",
    "etiqueta": "Declaración jurada anual de aplicaciones",
    "tipo": "documento",
    "obligatorio": true,
    "soloRenovacion": true
   },
   {
    "clave": "usa-drones",
    "etiqueta": "¿Aplica con drones?",
    "tipo": "opcion",
    "opciones": [
     "Sí",
     "No"
    ],
    "obligatorio": true
   },
   {
    "clave": "drones",
    "etiqueta": "Drones",
    "tipo": "lista",
    "item": "Dron",
    "campos": [
     {
      "clave": "marca",
      "etiqueta": "Marca",
      "tipo": "texto",
      "obligatorio": true
     },
     {
      "clave": "modelo",
      "etiqueta": "Modelo",
      "tipo": "texto",
      "obligatorio": true
     },
     {
      "clave": "tipo",
      "etiqueta": "Tipo",
      "tipo": "texto",
      "obligatorio": true
     },
     {
      "clave": "serie",
      "etiqueta": "Número de serie",
      "tipo": "texto",
      "obligatorio": true
     },
     {
      "clave": "peso",
      "etiqueta": "Peso máximo de despegue",
      "tipo": "texto",
      "obligatorio": true
     },
     {
      "clave": "tanque",
      "etiqueta": "Capacidad del tanque de aplicación",
      "tipo": "texto",
      "obligatorio": true
     },
     {
      "clave": "anac",
      "etiqueta": "Matrícula o identificación ANAC",
      "tipo": "texto",
      "obligatorio": false
     }
    ],
    "obligatorio": true,
    "siDato": {
     "clave": "usa-drones",
     "valor": "Sí"
    }
   },
   {
    "clave": "operarios",
    "etiqueta": "Operarios",
    "tipo": "lista",
    "item": "Operario",
    "campos": [
     {
      "clave": "nombre",
      "etiqueta": "Nombre y apellido",
      "tipo": "texto",
      "obligatorio": true
     },
     {
      "clave": "dni",
      "etiqueta": "DNI",
      "tipo": "texto",
      "obligatorio": true,
      "formato": "dni-cuit"
     },
     {
      "clave": "mayor",
      "etiqueta": "Es mayor de 18 años",
      "tipo": "opcion",
      "opciones": [
       "Sí"
      ],
      "obligatorio": true
     },
     {
      "clave": "curso",
      "etiqueta": "Certificado del curso de operario con drones",
      "tipo": "documento",
      "obligatorio": false,
      "venceEn": true,
      "ayuda": "Dura 2 años. Podés inscribirte sin él: hay 180 días desde que se habilite el curso para presentarlo y, si no, el certificado vence."
     },
     {
      "clave": "licencia-anac",
      "etiqueta": "Licencia o certificado ANAC (número)",
      "tipo": "texto",
      "obligatorio": false
     },
     {
      "clave": "licencia-anac-vence",
      "etiqueta": "Vencimiento de la licencia ANAC",
      "tipo": "fecha",
      "obligatorio": false
     }
    ],
    "obligatorio": true,
    "siDato": {
     "clave": "usa-drones",
     "valor": "Sí"
    },
    "alMenosUno": {
     "clave": "curso",
     "desde": null
    }
   }
  ]
 }
]$json$::jsonb)
 where slug = 'fitosanitarios';

-- Tasa anual: $100.000 por certificado (a confirmar a comienzo de 2027; se cambia desde el panel de Recaudaciones).
insert into pagos.tarifas (modulo_slug, concepto, valor, vigente_desde, creado_por)
select 'fitosanitarios', 'certificado-' || s, to_jsonb(10000000), date '2026-12-01', 'migracion-0024'
  from unnest(array['vehiculo', 'comercio', 'importacion', 'deposito', 'distribucion', 'fraccionamiento', 'formulacion', 'fabricacion', 'asesor', 'prestador']) s
on conflict (modulo_slug, concepto, vigente_desde) do nothing;

-- Última barrera de "solicitud completa" (reemplaza a la de 0019): las mismas reglas que `expandirRequisitos` y
-- `requisitosPendientes` de packages/shared.
drop function if exists pagos.fito_faltantes(uuid, text, jsonb);

create or replace function pagos.fito_faltantes(p_id uuid, p_tipo text, p_datos jsonb, p_renovacion boolean)
returns text[]
language plpgsql
stable
as $$
declare
  cfg      jsonb;
  def      jsonb;
  reqs     jsonb := '[]'::jsonb;
  req      jsonb;
  campo    jsonb;
  ids      text[];
  id_item  text;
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
  select t -> 'requisitos' into def from jsonb_array_elements(cfg -> 'tipos') t where t ->> 'slug' = p_tipo;
  if def is null then
    raise exception 'El tipo de solicitud "%" no existe en la configuración', p_tipo using errcode = 'check_violation';
  end if;

  -- 1) Expandir: sacar lo que no corresponde y abrir cada lista en los campos de cada ítem.
  for req in select e from jsonb_array_elements(coalesce(cfg -> 'requisitosComunes', '[]'::jsonb) || def) e loop
    if coalesce((req ->> 'soloRenovacion')::boolean, false) and not p_renovacion then continue; end if;
    if req ? 'siDato' and coalesce(p_datos ->> (req -> 'siDato' ->> 'clave'), '') <> (req -> 'siDato' ->> 'valor') then continue; end if;
    if req ->> 'tipo' <> 'lista' then
      reqs := reqs || jsonb_build_array(req);
      continue;
    end if;

    clave := req ->> 'clave';
    select coalesce(array_agg(x order by o), '{}') into ids
      from (select x, min(o) as o from unnest(string_to_array(coalesce(p_datos ->> clave, ''), ',')) with ordinality u(x, o)
             where x ~ '^[a-z0-9]{1,12}$' group by x) s;
    if cardinality(ids) = 0 then
      if coalesce((req ->> 'obligatorio')::boolean, false) then faltan := faltan || clave; end if;
      continue;
    end if;
    if req -> 'alMenosUno' ->> 'desde' is not null
       and (now() at time zone 'America/Argentina/Buenos_Aires')::date >= (req -> 'alMenosUno' ->> 'desde')::date
       and not exists (
         select 1 from pagos.fito_documentos d, unnest(ids) i
          where d.solicitud_id = p_id and d.reemplazado_en is null
            and d.requisito = clave || '.' || i || '.' || (req -> 'alMenosUno' ->> 'clave')) then
      faltan := faltan || clave;
    end if;
    foreach id_item in array ids loop
      for campo in select e from jsonb_array_elements(req -> 'campos') e loop
        reqs := reqs || jsonb_build_array(campo || jsonb_build_object('clave', clave || '.' || id_item || '.' || (campo ->> 'clave')));
      end loop;
    end loop;
  end loop;

  -- 2) Controlar cada requisito.
  for req in select e from jsonb_array_elements(reqs) e loop
    clave := req ->> 'clave';
    tipo_req := req ->> 'tipo';

    if tipo_req = 'documento' then
      oblig := case
        when coalesce((req ->> 'soloPoder')::boolean, false) then coalesce(p_datos ->> 'representa', '') = 'Presento en nombre del titular'
        when coalesce((req ->> 'obligatorioSiJuridica')::boolean, false) then regexp_replace(coalesce(p_datos ->> 'identificador', ''), '\D', '', 'g') ~ '^3\d{10}$'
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

    -- Dato (texto, número, fecha, opción, casillas)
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
    elsif tipo_req = 'multiple' then
      malo := exists (
        select 1 from unnest(string_to_array(v, ',')) x
         where not exists (select 1 from jsonb_array_elements(coalesce(req -> 'elecciones', '[]'::jsonb)) e where e ->> 'valor' = x));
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
  faltan := pagos.fito_faltantes(new.id, new.tipo, new.datos, new.tipo_solicitud = 'renovacion');
  if coalesce(array_length(faltan, 1), 0) > 0 then
    raise exception 'La solicitud % está incompleta: faltan o son inválidos (%). No puede pasar a "%".',
      new.numero, array_to_string(faltan, ', '), new.estado
      using errcode = 'check_violation',
            hint = 'Completá todos los datos y documentos obligatorios antes de enviarla o aprobarla.';
  end if;
  return new;
end;
$$;
