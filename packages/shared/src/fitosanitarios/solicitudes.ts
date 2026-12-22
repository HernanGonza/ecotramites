/**
 * Trámites con revisión técnica (requisito `revision`): la persona presenta una solicitud con
 * datos y documentos, sin cuenta, y los técnicos del área la aprueban, observan o rechazan en
 * su panel. La definición vive en `modulos.config.solicitud`; las reglas de validación están
 * acá para que el front y el back apliquen exactamente las mismas.
 */

import type { CertificadoVista } from './titulares.js';

/** `multiple`: casillas para tildar varias. `lista`: ítems repetibles (vehículos, drones, operarios), cada uno con sus `campos`. */
export type TipoRequisito = 'texto' | 'numero' | 'fecha' | 'opcion' | 'documento' | 'multiple' | 'lista';

export interface RequisitoSolicitud {
  /** Identificador estable: se usa como clave en `datos` y en los documentos. No cambiarla una vez usada. */
  clave: string;
  etiqueta: string;
  tipo: TipoRequisito;
  obligatorio: boolean;
  ayuda?: string;
  /** Abre una sección en el formulario con este título; vale para este dato y los que le siguen (el formulario no la valida). */
  seccion?: string;
  /** Solo para `opcion`. */
  opciones?: string[];
  /** Validación extra para `texto`. */
  formato?: 'dni-cuit' | 'email';
  /** Documento que vence (ej. VTV): al subirlo la persona carga la fecha de vencimiento. */
  venceEn?: boolean;
  /** Poder firmado: solo lo presenta quien no es el titular; no vence y no es obligatorio. */
  soloPoder?: boolean;
  /** Solo para `multiple`. */
  elecciones?: { valor: string; etiqueta: string }[];
  /** Solo para `lista`: qué se pide por cada ítem y cómo se llama ("Dron"). */
  campos?: RequisitoSolicitud[];
  item?: string;
  /** Solo para `lista`: desde esa fecha, al menos un ítem tiene que presentar el documento `clave` (curso del operario). */
  alMenosUno?: { clave: string; desde: string | null };
  /** Se pide solo si otro dato tiene ese valor (ej. drones solo si usa drones). */
  siDato?: { clave: string; valor: string };
  /** Solo en renovaciones (declaración jurada anual). */
  soloRenovacion?: boolean;
  /** Obligatorio solo si el titular es persona jurídica (CUIT que empieza con 3). */
  obligatorioSiJuridica?: boolean;
  /** Modelo para descargar, ruta relativa a la web pública. */
  plantilla?: string;
  /** Lo completa `expandirRequisitos`: a qué lista e ítem pertenece. */
  grupo?: { clave: string; id: string };
}

/** Cómo se traduce una solicitud en certificados: uno solo, uno por casilla tildada o uno por ítem de una lista. */
export type ReglaCertificados =
  | { por: 'solicitud'; slug: string; etiquetaClave: string }
  | { por: 'opcion'; clave: string; etiquetaClave: string }
  | { por: 'lista'; clave: string; slug: string; etiquetaClave: string };

/** Un certificado que va a salir de la solicitud. `slug` es el tipo de certificado y el concepto de su tasa. */
export interface ItemCertificado {
  slug: string;
  nombre: string;
  /** Id del ítem de la lista (vehículos). */
  item: string | null;
  etiqueta: string | null;
}

export const MAX_ITEMS = 30;

/** Ids de los ítems cargados en una lista (`datos[clave]` = "a1,b2"). */
export const idsDeLista = (datos: Record<string, string>, clave: string): string[] =>
  [...new Set((datos[clave] ?? '').split(',').filter((x) => /^[a-z0-9]{1,12}$/.test(x)))].slice(0, MAX_ITEMS);

export const elegidosDe = (datos: Record<string, string>, clave: string): string[] => (datos[clave] ?? '').split(',').filter(Boolean);

export const esJuridica = (identificador: string | undefined) => /^3\d{10}$/.test((identificador ?? '').replace(/\D/g, ''));

export const hoyArgentina = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

/**
 * Convierte la definición de un tipo en los requisitos concretos de UNA solicitud: saca lo que no corresponde y
 * agrega, por cada ítem de cada lista, sus campos con clave `lista.id.campo`. La misma regla está en Postgres (0024).
 */
export function expandirRequisitos(definicion: RequisitoSolicitud[], datos: Record<string, string>, renovacion: boolean): RequisitoSolicitud[] {
  const salida: RequisitoSolicitud[] = [];
  for (const r of definicion) {
    if (r.soloRenovacion && !renovacion) continue;
    if (r.siDato && datos[r.siDato.clave] !== r.siDato.valor) continue;
    if (r.tipo !== 'lista') {
      salida.push(r.obligatorioSiJuridica ? { ...r, obligatorio: esJuridica(datos.identificador) } : r);
      continue;
    }
    salida.push(r);
    idsDeLista(datos, r.clave).forEach((id, i) => {
      for (const c of r.campos ?? []) {
        salida.push({ ...c, clave: `${r.clave}.${id}.${c.clave}`, etiqueta: `${r.item} ${i + 1} · ${c.etiqueta}`, grupo: { clave: r.clave, id } });
      }
    });
  }
  return salida;
}

/** Los certificados que corresponden a lo que la persona cargó o tildó. */
export function itemsDeCertificado(tipo: { nombre: string; certificados: ReglaCertificados; requisitos: RequisitoSolicitud[] }, datos: Record<string, string>): ItemCertificado[] {
  const regla = tipo.certificados;
  if (regla.por === 'solicitud') {
    return [{ slug: regla.slug, nombre: tipo.nombre, item: null, etiqueta: datos[regla.etiquetaClave] || null }];
  }
  if (regla.por === 'opcion') {
    const elecciones = tipo.requisitos.find((r) => r.clave === regla.clave)?.elecciones ?? [];
    return elecciones
      .filter((e) => elegidosDe(datos, regla.clave).includes(e.valor))
      .map((e) => ({ slug: e.valor, nombre: e.etiqueta, item: null, etiqueta: datos[regla.etiquetaClave] || null }));
  }
  const lista = tipo.requisitos.find((r) => r.clave === regla.clave);
  return idsDeLista(datos, regla.clave).map((id, i) => {
    const etiqueta = datos[`${regla.clave}.${id}.${regla.etiquetaClave}`] || null;
    return { slug: regla.slug, nombre: `${lista?.item ?? tipo.nombre} ${etiqueta ?? i + 1}`, item: id, etiqueta };
  });
}

export interface TipoSolicitud {
  slug: string;
  nombre: string;
  descripcion?: string;
  /** "por cada actividad": acompaña a la tasa. */
  unidad?: string;
  requisitos: RequisitoSolicitud[];
  certificados: ReglaCertificados;
}

/** `modulos.config.solicitud` */
export interface ConfigSolicitud {
  /** Días que dura una aprobación sin pagar. */
  aprobacionDias: number;
  /** Requisitos que piden todos los tipos (van primero). */
  requisitosComunes: RequisitoSolicitud[];
  tipos: TipoSolicitud[];
}

export const estadosSolicitud = [
  'borrador', 'enviada', 'en_revision', 'observada', 'aprobada', 'pagada', 'emitida', 'rechazada', 'vencida', 'cancelada',
] as const;
export type EstadoSolicitud = (typeof estadosSolicitud)[number];

/** Estados en los que la persona puede cargar o corregir. */
export const estadosEditables: EstadoSolicitud[] = ['borrador', 'observada'];

/** Estados en los que la persona todavía puede cancelar: sin pagar. */
export const estadosCancelables: EstadoSolicitud[] = ['borrador', 'enviada', 'en_revision', 'observada', 'aprobada'];

export const etiquetasEstado: Record<EstadoSolicitud, string> = {
  borrador: 'En preparación',
  enviada: 'Enviada, espera revisión',
  en_revision: 'En revisión',
  observada: 'Con observaciones',
  aprobada: 'Aprobada, falta el pago',
  pagada: 'Pagada',
  emitida: 'Certificado emitido',
  rechazada: 'Rechazada',
  vencida: 'Vencida',
  cancelada: 'Cancelada',
};

/** Formatos de documento aceptados y su tamaño máximo. */
export const formatosDocumento: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
};
export const maxBytesDocumento = 10 * 1024 * 1024;

/** Todos los requisitos de un tipo: los comunes y después los propios. */
export function requisitosDeTipo(config: ConfigSolicitud, tipo: TipoSolicitud): RequisitoSolicitud[] {
  return [...config.requisitosComunes, ...tipo.requisitos];
}

/** CUIT/CUIL con dígito verificador. */
export function cuitValido(cuit: string): boolean {
  if (!/^\d{11}$/.test(cuit)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((s, p, i) => s + p * Number(cuit[i]), 0);
  const resto = 11 - (suma % 11);
  const verificador = resto === 11 ? 0 : resto === 10 ? 9 : resto;
  return verificador === Number(cuit[10]);
}

/** Error del valor de un requisito de datos (no documento), o null si está bien. Vacío = sin error. */
export function errorDeValor(req: RequisitoSolicitud, valor: string | undefined): string | null {
  const v = (valor ?? '').trim();
  if (!v) return null;
  if (v.length > 500) return 'Es demasiado largo.';
  switch (req.tipo) {
    case 'numero':
      return Number.isFinite(Number(v.replace(',', '.'))) ? null : 'Tiene que ser un número.';
    case 'fecha':
      return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? null : 'La fecha no es válida.';
    case 'opcion':
      return req.opciones?.includes(v) ? null : 'Elegí una de las opciones.';
    case 'multiple':
      return v.split(',').every((x) => req.elecciones?.some((e) => e.valor === x)) ? null : 'Elegí entre las opciones.';
    case 'lista':
      return /^[a-z0-9]{1,12}(,[a-z0-9]{1,12})*$/.test(v) && v.split(',').length <= MAX_ITEMS ? null : `Podés cargar hasta ${MAX_ITEMS}.`;
    case 'texto':
      if (req.formato === 'dni-cuit') {
        const d = v.replace(/\D/g, '');
        if (d.length === 7 || d.length === 8) return null;
        if (d.length === 11) return cuitValido(d) ? null : 'El CUIT no es válido: revisá los números.';
        return 'Ingresá un DNI (7 u 8 números) o un CUIT (11 números).';
      }
      if (req.formato === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : 'El mail no es válido.';
      return null;
    default:
      return null;
  }
}

/** Respuesta de `representa` cuando quien presenta no es el titular: obliga a subir el poder firmado. */
export const REPRESENTA_EN_NOMBRE = 'Presento en nombre del titular';
export const REPRESENTA_TITULAR = 'Soy el titular';

/** Un requisito `soloPoder` es obligatorio únicamente si la persona dijo que presenta en nombre del titular. */
export const exigeElPoder = (datos: Record<string, string>) => datos.representa === REPRESENTA_EN_NOMBRE;

/**
 * Requisitos obligatorios que faltan o tienen errores. Si la lista está vacía, se puede enviar.
 * `documentos` son las claves de requisito que tienen un documento vigente; `sinVencimiento`, las
 * de esos que piden fecha de vencimiento (`venceEn`) y todavía no la tienen.
 */
export function requisitosPendientes(
  requisitos: RequisitoSolicitud[],
  datos: Record<string, string>,
  documentos: Set<string> | string[],
  sinVencimiento: Set<string> | string[] = [],
): string[] {
  const conDocumento = documentos instanceof Set ? documentos : new Set(documentos);
  const sinFecha = sinVencimiento instanceof Set ? sinVencimiento : new Set(sinVencimiento);
  return requisitos
    .filter((r) => {
      if (r.tipo === 'documento') {
        const obligatorio = r.soloPoder ? exigeElPoder(datos) : r.obligatorio;
        if (obligatorio && !conDocumento.has(r.clave)) return true;
        return !!r.venceEn && conDocumento.has(r.clave) && sinFecha.has(r.clave);
      }
      const v = (datos[r.clave] ?? '').trim();
      return (r.obligatorio && !v) || errorDeValor(r, v) !== null || faltaEnLaLista(r, datos, conDocumento);
    })
    .map((r) => r.clave);
}

/** Pasada la fecha límite, al menos un ítem de la lista tiene que haber presentado el documento. */
const faltaEnLaLista = (r: RequisitoSolicitud, datos: Record<string, string>, documentos: Set<string>) =>
  r.tipo === 'lista' && !!r.alMenosUno?.desde && hoyArgentina() >= r.alMenosUno.desde &&
  !idsDeLista(datos, r.clave).some((id) => documentos.has(`${r.clave}.${id}.${r.alMenosUno!.clave}`));

/** Lo mismo que requisitosPendientes, pero con un mensaje claro para cada requisito (se muestra tal cual en pantalla). */
export function mensajesPendientes(
  requisitos: RequisitoSolicitud[],
  datos: Record<string, string>,
  documentos: Set<string> | string[],
  sinVencimiento: Set<string> | string[] = [],
): { clave: string; mensaje: string }[] {
  const conDocumento = documentos instanceof Set ? documentos : new Set(documentos);
  const pend = new Set(requisitosPendientes(requisitos, datos, conDocumento, sinVencimiento));
  return requisitos
    .filter((r) => pend.has(r.clave))
    .map((r) => {
      if (r.tipo === 'documento') {
        return {
          clave: r.clave,
          mensaje: conDocumento.has(r.clave)
            ? `Indicá la fecha de vencimiento de "${r.etiqueta}".`
            : `Tenés que subir el documento "${r.etiqueta}".`,
        };
      }
      const v = (datos[r.clave] ?? '').trim();
      if (!v && r.tipo === 'lista') return { clave: r.clave, mensaje: `Agregá al menos un ítem en "${r.etiqueta}".` };
      if (!v && r.tipo === 'multiple') return { clave: r.clave, mensaje: `Tildá al menos una opción en "${r.etiqueta}".` };
      if (!v) return { clave: r.clave, mensaje: `El campo "${r.etiqueta}" tiene que estar completo.` };
      if (faltaEnLaLista(r, datos, conDocumento)) {
        return { clave: r.clave, mensaje: `En "${r.etiqueta}" al menos uno tiene que presentar el certificado del curso.` };
      }
      return { clave: r.clave, mensaje: `"${r.etiqueta}": ${errorDeValor(r, v) ?? 'el valor no es válido.'}` };
    });
}

export interface DocumentoSolicitud {
  id: number;
  requisito: string;
  nombre: string;
  tipoMime: string;
  bytes: number;
  subidoEn: string;
  /** Vencimiento cargado (solo requisitos con `venceEn`), AAAA-MM-DD. */
  venceEn: string | null;
}

export interface ObservacionSolicitud {
  id: number;
  /** Null: observación general, no de un requisito. */
  requisito: string | null;
  texto: string;
  autor: string | null;
  creadaEn: string;
  resuelta: boolean;
}

export interface HistorialSolicitud {
  estado: EstadoSolicitud;
  anterior: EstadoSolicitud | null;
  actor: 'solicitante' | 'tecnico' | 'sistema';
  actorNombre: string | null;
  /** Solo en el panel. */
  actorEmail?: string | null;
  nota: string | null;
  fecha: string;
}

/** Tipo de solicitud tal como lo ve la persona: requisitos ya combinados e importe vigente. */
export interface TipoSolicitudPublico {
  slug: string;
  nombre: string;
  descripcion: string | null;
  unidad: string | null;
  requisitos: RequisitoSolicitud[];
  /** Tasa de cada certificado. Null si la tarifa todavía no está cargada. */
  importeCentavos: number | null;
}

/** GET /api/fitosanitarios/solicitudes/:token */
export interface SolicitudPublica {
  numero: string;
  estado: EstadoSolicitud;
  email: string;
  /** `tipo.requisitos` viene ya expandido para los datos cargados. */
  tipo: TipoSolicitudPublico;
  /** La definición sin expandir: el formulario la expande a medida que se agregan ítems. */
  definicion: RequisitoSolicitud[];
  /** Un renglón por certificado que va a salir, con su tasa. */
  lineas: { nombre: string; importeCentavos: number | null }[];
  /** Total a pagar. Null si falta alguna tarifa o no hay nada elegido. */
  importeCentavos: number | null;
  certificados: CertificadoVista[];
  datos: Record<string, string>;
  documentos: DocumentoSolicitud[];
  observaciones: ObservacionSolicitud[];
  historial: HistorialSolicitud[];
  /** Claves de requisitos que faltan o tienen errores. */
  pendientes: string[];
  puedeEditar: boolean;
  tipoSolicitud: 'alta' | 'renovacion' | 'modificacion';
  /** Certificado que renueva (solo renovaciones). */
  renuevaCertificadoId: string | null;
  modificaCertificadoId: string | null;
  /** Certificado emitido por esta solicitud (null hasta que se paga). */
  certificadoId: string | null;
  enviadaEn: string | null;
  aprobacionVence: string | null;
  motivoRechazo: string | null;
}

/** Fila del listado del panel. */
export interface SolicitudResumenPanel {
  id: string;
  numero: string;
  tipo: string;
  tipoNombre: string;
  estado: EstadoSolicitud;
  titular: string | null;
  identificador: string | null;
  email: string;
  enviadaEn: string | null;
  actualizadaEn: string;
  revisorNombre: string | null;
  tomadaEn: string | null;
  observacionesAbiertas: number;
  tipoSolicitud: 'alta' | 'renovacion' | 'modificacion';
  titularId: string | null;
}

export interface SolicitudesPanelResponse {
  total: number;
  porEstado: Partial<Record<EstadoSolicitud, number>>;
  /** Solicitudes nuevas (enviadas, que ningún técnico tomó) de cada lista: lo que muestra el badge de las pestañas. */
  pendientesPorClase: Record<'alta' | 'renovacion' | 'modificacion', number>;
  filas: SolicitudResumenPanel[];
}

/** Detalle en el panel: lo mismo que ve la persona, más la revisión y los enlaces a documentos. */
export interface PersonaRevision {
  nombre: string | null;
  email: string | null;
  fecha: string;
}

export interface SolicitudPanel extends Omit<SolicitudPublica, 'documentos' | 'puedeEditar'> {
  /** En un alta sin aprobar: el DNI o CUIT ya está registrado. Aprobar le da a este correo acceso a ese titular. */
  titularExistente: { id: string; nombre: string; correos: string[] } | null;
  id: string;
  revisorNombre: string | null;
  /** Quién la tomó y quién la aprobó o rechazó, con fecha y hora. El detalle de cada paso está en `historial`. */
  tomada: PersonaRevision | null;
  resuelta: PersonaRevision | null;
  documentos: (DocumentoSolicitud & { url: string; reemplazado: boolean })[];
  titularId: string | null;
  /** Qué acciones admite el estado actual (y el permiso del usuario). */
  acciones: ('tomar' | 'aprobar' | 'observar' | 'rechazar')[];
}
