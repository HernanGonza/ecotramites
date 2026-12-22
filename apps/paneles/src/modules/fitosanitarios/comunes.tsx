import type { EstadoSolicitud } from '@botonera/shared';
import { etiquetasEstado } from '@botonera/shared';
import { cn } from '@/lib/utils';

export const RUTA = '/fitosanitarios/panel';

const tonos: Record<EstadoSolicitud, string> = {
  borrador: 'bg-muted text-muted-foreground',
  enviada: 'bg-secondary text-foreground',
  en_revision: 'bg-aviso/12 text-aviso',
  observada: 'bg-accent text-primary',
  aprobada: 'bg-ok/12 text-ok',
  pagada: 'bg-ok/12 text-ok',
  emitida: 'bg-primary text-white',
  rechazada: 'bg-destructive/10 text-destructive',
  vencida: 'bg-muted text-muted-foreground',
  cancelada: 'bg-muted text-muted-foreground',
};

/** En el panel, "enviada" es lo que espera a un técnico. */
const etiquetasPanel: Partial<Record<EstadoSolicitud, string>> = {
  enviada: 'Pendiente',
  aprobada: 'Aprobada',
};

/** Tipos de certificado y su color de etiqueta (todos salen de la paleta de la marca). */
export const TIPOS_CERTIFICADO = [
  { slug: 'expendedores', nombre: 'Expendedores', clase: 'bg-[color-mix(in_srgb,var(--primary)_14%,white)] text-primary' },
  { slug: 'transporte', nombre: 'Transporte', clase: 'bg-[color-mix(in_srgb,var(--oliva)_18%,white)] text-[var(--oliva)]' },
  { slug: 'asesores', nombre: 'Asesores técnicos', clase: 'bg-[color-mix(in_srgb,var(--rosa)_30%,white)] text-[var(--rosa-fuerte)]' },
  { slug: 'prestadores', nombre: 'Prestadores', clase: 'bg-[color-mix(in_srgb,var(--warning)_16%,white)] text-warning' },
] as const;

const etiquetaBase = 'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap';

export function EtiquetaTipo({ slug, nombre }: { slug: string; nombre: string }) {
  const t = TIPOS_CERTIFICADO.find((x) => x.slug === slug);
  return <span className={cn(etiquetaBase, t?.clase ?? 'bg-secondary text-secondary-foreground')}>{nombre}</span>;
}

/** Primera vez no lleva etiqueta: es lo común. Renovación y modificación se distinguen de un vistazo. */
export function EtiquetaClase({ clase }: { clase: 'alta' | 'renovacion' | 'modificacion' }) {
  if (clase === 'alta') return null;
  return (
    <span className={cn(etiquetaBase, clase === 'renovacion' ? 'bg-secondary text-secondary-foreground' : 'bg-accent text-accent-foreground')}>
      {clase === 'renovacion' ? 'Renovación' : 'Modificación'}
    </span>
  );
}

export function EstadoBadge({ estado, className }: { estado: EstadoSolicitud; className?: string }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap', tonos[estado], className)}>
      {etiquetasPanel[estado] ?? etiquetasEstado[estado]}
    </span>
  );
}

export const fecha = (iso: string | null) =>
  iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

export const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** "hace 3 h", para ver de un vistazo cuánto lleva esperando. */
export function hace(iso: string | null) {
  if (!iso) return '';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 60) return `hace ${Math.max(min, 1)} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
}
