/**
 * Titulares, objetos registrados y certificados (apps/api/src/modules/fitosanitarios/docs/titulares-y-certificados.md).
 * El registro vive en Ecodatos; las definiciones de estado están en SQL (`fito_estado_*`) y acá
 * solo se nombran los valores que devuelve.
 */

/** `reemplazado`: un certificado más nuevo (por una modificación) ocupa su lugar y conserva el mismo vencimiento. */
export type EstadoCertificado = 'vigente' | 'por_comenzar' | 'vencido' | 'revocado' | 'reemplazado';
export type EstadoObjeto = 'vigente' | 'vencido' | 'revocado' | 'sin_certificado';

/** Reglas de renovación (`modulos.config.renovacion`). */
export interface ConfigRenovacion {
  /** Se puede renovar desde tantos días antes del vencimiento. */
  anticipacionDias: number;
  /** ...y hasta tantos días después. Pasado ese plazo se empieza de nuevo (alta). */
  graciaDias: number;
  validezMeses: number;
  avisosDias: number[];
}

export const renovacionPorDefecto: ConfigRenovacion = { anticipacionDias: 30, graciaDias: 30, validezMeses: 12, avisosDias: [30, 7] };

/** Un certificado emitido, tal como se muestra (historial). */
export interface CertificadoVista {
  id: string;
  numero: string;
  vigenteDesde: string;
  venceEn: string;
  emitidoEn: string;
  estado: EstadoCertificado;
  diasParaVencer: number;
  renovadoDe: string | null;
  codigoVerificacion: string;
  revocadoEn: string | null;
  revocadoMotivo: string | null;
  /** "Depósito · Av. X 123": solo al listar los certificados de una solicitud. */
  detalle?: string;
}

/** Un objeto registrado (vehículo, local, depósito…) con su estado actual. */
export interface ObjetoVista {
  id: string;
  nroRegistro: number | null;
  tipoNombre: string | null;
  /** Patente de un vehículo, dirección de un local… */
  etiqueta: string | null;
  fechaRegistro: string;
  venceEn: string | null;
  estado: EstadoObjeto;
  diasParaVencer: number | null;
  vtvVenceEn: string | null;
  vtvVencida: boolean;
  /** Certificado actual: el último de la cadena de renovaciones, si no fue revocado. */
  certificadoActualId: string | null;
  /** Se puede renovar hoy (dentro de la ventana y sin renovación en curso). */
  puedeRenovar: boolean;
  /** Por qué no (si no se puede). */
  motivoNoRenovar: string | null;
  renovacionEnCurso: string | null;
  /** Se pueden agregar drones o acreditar el curso (solo prestadores con certificado vigente). */
  puedeModificar: boolean;
  motivoNoModificar: string | null;
  modificacionEnCurso: string | null;
  certificados: CertificadoVista[];
}

export interface VinculoVista {
  id: number;
  email: string;
  aprobadoEn: string;
  aprobadoPor: string | null;
  bajaSolicitadaEn: string | null;
  bajaSolicitadaPor: string | null;
  bajaEn: string | null;
  bajaPor: string | null;
  bajaMotivo: string | null;
}

export interface TitularResumen {
  id: string;
  tipoPersona: 'fisica' | 'juridica';
  dni: string | null;
  cuit: string | null;
  nombre: string;
  objetos: number;
  vigentes: number;
  proximoVencimiento: string | null;
}

export interface TitularFicha extends Omit<TitularResumen, 'objetos' | 'vigentes' | 'proximoVencimiento'> {
  telefono: string | null;
  domicilio: string | null;
  creadoEn: string;
  objetos: ObjetoVista[];
  vinculos: VinculoVista[];
  solicitudes: { id: string; numero: string; tipo: string; tipoSolicitud: 'alta' | 'renovacion' | 'modificacion'; estado: string; enviadaEn: string | null; /** Tasa a pagar: solo en las aprobadas, en el tablero de la persona. */ importeCentavos?: number | null }[];
}

export interface TitularesResponse {
  filas: TitularResumen[];
}

/** Lo que ve el tablero de la persona: los titulares de los que es representante. */
export interface MisTitularesResponse {
  email: string;
  titulares: (Omit<TitularFicha, 'vinculos' | 'solicitudes'> & {
    misSolicitudes: TitularFicha['solicitudes'];
    /** Los otros representantes, con el mail parcialmente oculto. */
    representantes: { id: number; email: string; soyYo: boolean; bajaSolicitada: boolean }[];
  })[];
  /** Solicitudes de ese mail todavía sin titular (aún sin aprobar). */
  solicitudesSinTitular: TitularFicha['solicitudes'];
}

/** Un bloque de datos del certificado en la página del QR (ej. "Dron 1"). */
export interface SeccionVerificacion {
  titulo: string | null;
  filas: { etiqueta: string; valor: string }[];
}

/**
 * GET /api/fitosanitarios/verificar/:codigo — pública, sin sesión: la abre quien escanea el QR (por ejemplo un técnico
 * en un control). Solo existe para certificados emitidos. Trae la información completa del certificado.
 */
export interface VerificacionPublica {
  numero: string;
  estado: EstadoCertificado;
  tipoNombre: string | null;
  etiqueta: string | null;
  vigenteDesde: string;
  venceEn: string;
  emitidoEn: string;
  titular: string;
  /** DNI o CUIT del titular. */
  titularIdentificador: string | null;
  titularDomicilio: string | null;
  /** Solo vehículos. */
  vtvVenceEn: string | null;
  /** Todos los datos del trámite: generales, y uno por ítem (drones, operarios, vehículos). */
  secciones: SeccionVerificacion[];
  revocadoMotivo: string | null;
  /** Certificado que lo reemplazó (si fue modificado) o al que reemplaza. */
  reemplazadoPor: { numero: string; codigo: string } | null;
  reemplaza: string | null;
}

export interface RenovacionResponse {
  /** Solicitudes de renovación creadas (una por certificado). */
  solicitudes: { numero: string; certificadoId: string; estado: string; requiereRevision: boolean }[];
}
