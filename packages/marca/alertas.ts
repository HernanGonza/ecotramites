/**
 * Avisos y confirmaciones de todas las apps (SweetAlert2), con el formato de la librería de componentes
 * (plantilla-eco: ejemplos-react/feedback.js). Los estilos están en alertas.css.
 */
import Swal, { type SweetAlertIcon } from 'sweetalert2';
import './alertas.css';

const clases = (peligro = false) => ({
  popup: 'eco-swal',
  confirmButton: peligro ? 'swal2-confirm swal-peligro' : 'swal2-confirm',
  cancelButton: 'swal2-cancel',
});

/** Para los casos que necesitan opciones propias de SweetAlert. */
export const swal = Swal.mixin({ buttonsStyling: false, reverseButtons: true, customClass: clases() });

/** Opciones de una pregunta: ícono, colores y botones según sea destructiva o no. */
export const opcionesDePregunta = (peligro = false, icono: SweetAlertIcon = 'question') => ({
  icon: peligro ? ('warning' as const) : icono,
  iconColor: peligro ? 'var(--destructive)' : 'var(--primary)',
  showCancelButton: true,
  focusCancel: peligro,
  customClass: clases(peligro),
});

interface Confirmacion {
  titulo: string;
  texto: string;
  boton: string;
  /** Rojo, para acciones que no tienen vuelta atrás. */
  peligro?: boolean;
  icono?: SweetAlertIcon;
}

/** Pregunta antes de actuar. Devuelve true si la persona confirma. */
export async function confirmar({ titulo, texto, boton, peligro, icono }: Confirmacion): Promise<boolean> {
  const r = await swal.fire({ ...opcionesDePregunta(peligro, icono), title: titulo, text: texto, confirmButtonText: boton, cancelButtonText: 'Cancelar' });
  return r.isConfirmed;
}

/** Pide un texto (ej. el motivo de una revocación). Devuelve null si cancela o lo deja vacío. */
export async function pedirTexto(titulo: string, boton: string, { peligro = false } = {}): Promise<string | null> {
  const r = await swal.fire({
    title: titulo,
    input: 'textarea',
    inputAttributes: { 'aria-label': titulo, maxlength: '500' },
    showCancelButton: true,
    confirmButtonText: boton,
    cancelButtonText: 'Cancelar',
    customClass: clases(peligro),
    inputValidator: (v) => (v.trim() ? undefined : 'Escribí el motivo.'),
  });
  return r.isConfirmed ? String(r.value).trim() : null;
}

const toast = Swal.mixin({
  toast: true,
  position: 'bottom',
  showConfirmButton: false,
  timer: 3200,
  timerProgressBar: true,
  customClass: { popup: 'eco-toast' },
});

export const avisoExito = (titulo: string) => toast.fire({ icon: 'success', title: titulo });

export const avisoError = (titulo: string, texto?: string) =>
  swal.fire({ icon: 'error', iconColor: 'var(--destructive)', title: titulo, text: texto, confirmButtonText: 'Entendido' });

/** Mientras se procesa una acción (por ejemplo, mientras sale el mail). Lo reemplaza el aviso siguiente. */
export const cargando = (titulo: string) => {
  void swal.fire({ title: titulo, allowOutsideClick: false, allowEscapeKey: false, showConfirmButton: false, didOpen: () => Swal.showLoading() });
};
