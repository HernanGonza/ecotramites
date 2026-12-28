// A donde vuelve el contribuyente desde el checkout del banco. NO confirma nada: solo muestra el estado
// que tiene nuestra base (la confirmación la hace el aviso del banco, reconfirmado con el banco).
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CircleAlert, CircleCheck, Clock, Download, Eye, Printer } from '@botonera/marca/iconos';
import { Button } from '@/components/ui/button';
import Marco from '../components/Marco';

interface CertificadoPagado {
  id: string;
  numero: string;
  solicitud: string;
  venceEn: string;
  detalle: string;
}

const fechaCorta = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Imprime un PDF sin sacar a la persona de la página: lo carga en un marco invisible y llama a imprimir. */
function imprimirPdf(url: string) {
  const marco = document.createElement('iframe');
  marco.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  marco.onload = () => {
    marco.contentWindow?.focus();
    marco.contentWindow?.print();
  };
  marco.src = url;
  document.body.appendChild(marco);
  setTimeout(() => marco.remove(), 5 * 60_000);
}

type Estado = 'consultando' | 'pendiente' | 'pagada' | 'rechazada' | 'en_revision' | 'desconocida';
const API = import.meta.env.VITE_API_BASE ?? '/api';
const INTENTOS = 20; // cada 3 s: hasta un minuto esperando que el banco confirme

export default function PagoRetorno() {
  const [q] = useSearchParams();
  const ref = q.get('ref') ?? '';
  const cancelado = q.get('r') === 'cancelado';
  const [estado, setEstado] = useState<Estado>('consultando');
  const [modulo, setModulo] = useState('');
  // undefined: todavía no se pidieron; null: no se pudieron mostrar (sesión vencida, otro módulo): queda el texto de siempre.
  const [certificados, setCertificados] = useState<CertificadoPagado[] | null | undefined>(undefined);

  useEffect(() => {
    const anterior = document.title;
    document.title = 'Estado del pago · Pagos y trámites';
    return () => {
      document.title = anterior;
    };
  }, []);

  useEffect(() => {
    if (!ref) return setEstado('desconocida');
    let vivo = true;
    let n = 0;
    async function consultar() {
      try {
        const r = await fetch(`${API}/pagos/orden/${encodeURIComponent(ref)}/estado`);
        if (!vivo) return;
        if (r.status === 404) return setEstado('desconocida');
        const { estado: e, modulo: m } = (await r.json()) as { estado: string; modulo?: string | null };
        if (e === 'pagada') {
          setModulo(m ?? '');
          return setEstado('pagada');
        }
        if (e === 'rechazada' || e === 'anulada' || e === 'vencida') return setEstado('rechazada');
        if (e === 'en_revision') return setEstado('en_revision');
        setEstado('pendiente');
      } catch {
        setEstado('pendiente');
      }
      if (vivo && ++n < INTENTOS) setTimeout(consultar, 3000);
    }
    consultar();
    return () => {
      vivo = false;
    };
  }, [ref]);

  // Con el pago confirmado, se muestran los certificados que acaba de pagar para verlos, descargarlos o imprimirlos.
  useEffect(() => {
    if (estado !== 'pagada' || modulo !== 'fitosanitarios') return;
    let vivo = true;
    fetch(`${API}/fitosanitarios/pago/${encodeURIComponent(ref)}/certificados`, { credentials: 'same-origin' })
      .then(async (r) => {
        const lista = r.ok ? ((await r.json()) as { certificados: CertificadoPagado[] }).certificados : [];
        if (vivo) setCertificados(lista.length ? lista : null);
      })
      .catch(() => vivo && setCertificados(null));
    return () => {
      vivo = false;
    };
  }, [estado, modulo, ref]);

  const urlPdf = (id: string, descargar = false) => `${API}/fitosanitarios/pago/${encodeURIComponent(ref)}/certificados/${id}/pdf${descargar ? '?descargar=1' : ''}`;

  const ver = (() => {
    if (estado === 'pagada') {
      const uno = certificados?.length === 1;
      const texto = certificados?.length
        ? uno
          ? 'Tu pago fue confirmado. Este es tu certificado: podés verlo, descargarlo o imprimirlo ahora. También te lo enviamos por mail y lo encontrás entrando con tu mail a "Mis certificados".'
          : 'Tu pago fue confirmado. Estos son tus certificados: podés verlos, descargarlos o imprimirlos ahora. También te los enviamos por mail y los encontrás entrando con tu mail a "Mis certificados".'
        : 'Tu pago fue confirmado. Te enviamos un mail con el certificado; también podés descargarlo entrando con tu mail a "Mis certificados" del trámite.';
      return { Icono: CircleCheck, titulo: 'Recibimos tu pago', texto };
    }
    if (estado === 'en_revision') return { Icono: Clock, titulo: 'Su pago está en revisión', texto: 'El banco informó un movimiento que todavía no pudimos completar de forma automática. No vuelva a pagar: Recaudaciones lo va a revisar.' };
    if (estado === 'rechazada' || (cancelado && estado !== 'consultando' && estado !== 'pendiente')) return { Icono: CircleAlert, titulo: 'El pago no se completó', texto: 'El banco no confirmó ningún cobro. Puede volver a intentarlo entrando a su solicitud con su correo. Si se le descontó el importe, no pague de nuevo y comuníquese con Recaudaciones.' };
    if (estado === 'desconocida') return { Icono: CircleAlert, titulo: 'No encontramos ese pago', texto: 'Revisá el enlace o entrá a tu solicitud con tu mail para ver cómo quedó.' };
    return {
      Icono: Clock,
      titulo: cancelado ? 'Cancelaste el pago' : 'Estamos confirmando tu pago',
      texto: cancelado
        ? 'Si no completaste el pago, no se hizo ningún cobro. Podés volver a intentarlo entrando a tu solicitud con tu mail.'
        : 'El banco nos tiene que confirmar el pago. Puede demorar unos minutos: no hace falta que hagas nada más. Cuando se confirme te llega un mail y lo ves en tu solicitud.',
    };
  })();

  // Con certificados: el mensaje a la izquierda y la lista a la derecha (en pantallas anchas). Sin lista, todo centrado.
  const conLista = !!certificados && certificados.length > 0;

  return (
    <Marco>
      <main className="w-full px-6 py-8 sm:px-10 lg:px-16 lg:py-12">
        <div className={conLista ? 'grid items-center gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16' : 'mx-auto max-w-2xl'}>
          <div className={`flex flex-col items-center text-center ${conLista ? 'lg:items-start lg:text-left' : ''}`}>
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
              <ver.Icono className="size-6" aria-hidden="true" />
            </span>
            <h1 role="status" className="mt-3 text-2xl leading-tight font-medium tracking-tight text-foreground sm:text-3xl">{ver.titulo}</h1>
            <p className="mt-2 text-muted-foreground">{ver.texto}</p>
            <Button asChild className="mt-5 rounded-lg">
              <Link to="/">Volver al inicio</Link>
            </Button>
          </div>
          {conLista && (
            <ul className="grid w-full content-start gap-4 text-left [grid-template-columns:repeat(auto-fill,minmax(20rem,1fr))]" aria-label="Certificados de este pago">
              {certificados.map((c) => (
                <li key={c.id} className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-sm">
                  <p className="font-medium text-foreground">{c.numero}</p>
                  <p className="text-sm text-muted-foreground">
                    Solicitud {c.solicitud} · vigente hasta el {fechaCorta(c.venceEn)}
                    {c.detalle ? ` · ${c.detalle}` : ''}
                  </p>
                  <div className="mt-auto flex flex-wrap justify-center gap-2 pt-4">
                    <Button asChild size="sm" className="rounded-lg">
                      <a href={urlPdf(c.id)} target="_blank" rel="noopener">
                        <Eye className="size-4" /> Ver
                      </a>
                    </Button>
                    <Button asChild size="sm" variant="outline" className="rounded-lg">
                      <a href={urlPdf(c.id, true)} download={`${c.numero}.pdf`}>
                        <Download className="size-4" /> Descargar
                      </a>
                    </Button>
                    <Button size="sm" variant="outline" className="rounded-lg" onClick={() => imprimirPdf(urlPdf(c.id))}>
                      <Printer className="size-4" /> Imprimir
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </Marco>
  );
}
