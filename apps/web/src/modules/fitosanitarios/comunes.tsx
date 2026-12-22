import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowLeft } from '@botonera/marca/iconos';
import { cn } from '@/lib/utils';
import Marco from '../../components/Marco';

export const Kicker = ({ children }: { children: ReactNode }) => (
  <span className="text-xs font-semibold text-primary">{children}</span>
);

/** Estructura común de las pantallas del trámite: volver, título y contenido. */
export function Pagina({ titulo, bajada, volver, children }: { titulo: ReactNode; bajada?: ReactNode; volver?: () => void; children: ReactNode }) {
  const navigate = useNavigate();
  const raiz = '/pagar/fitosanitarios';
  // Vuelve a la pantalla que está encima de esta (no recorre el historial): la del trámite, o la lista de trámites.
  const enLaRaiz = useLocation().pathname.replace(/\/$/, '') === raiz && !volver;
  const atras = () => {
    if (volver) volver();
    else if (enLaRaiz) navigate('/');
    else navigate(raiz);
  };
  return (
    <Marco>
      <main className="w-full px-4 py-6 sm:px-6 lg:px-10">
        <button type="button" onClick={atras} className="group mb-3 inline-flex cursor-pointer items-center gap-1.5 text-sm text-primary">
          <ArrowLeft className="size-4" />
          <span className="group-hover:underline">{enLaRaiz ? 'Volver a elegir trámite' : 'Volver'}</span>
        </button>
        <header className="mb-6">
          <Kicker>Fitosanitarios y domisanitarios</Kicker>
          <h1 className="mt-2 text-3xl leading-tight font-medium tracking-tight text-foreground sm:text-4xl">{titulo}</h1>
          {bajada && <p className="mt-2 text-muted-foreground">{bajada}</p>}
        </header>
        {children}
      </main>
    </Marco>
  );
}

/** Tarjeta de cada paso, con transición al cambiar. */
export function Tarjeta({ children, k, className }: { children: ReactNode; k: string; className?: string }) {
  return (
    <motion.section
      key={k}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ type: 'spring', stiffness: 300, damping: 26 }}
      className={cn(
        'rounded-2xl border border-border bg-card p-5 sm:p-8',
        className,
      )}
    >
      {children}
    </motion.section>
  );
}

export function Pasos({ nombres, actual }: { nombres: string[]; actual: number }) {
  return (
    <ol className="eco-pasos" aria-label="Pasos del trámite">
      {nombres.map((nombre, i) => (
        <li key={nombre} aria-current={i === actual ? 'step' : undefined} className={i < actual ? 'hecho' : i === actual ? 'actual' : undefined}>
          {nombre}
        </li>
      ))}
    </ol>
  );
}

export function Aviso({ tono = 'error', children }: { tono?: 'error' | 'info' | 'ok'; children: ReactNode }) {
  return (
    <p
      role={tono === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-lg px-4 py-3 text-sm',
        tono === 'error' && 'bg-destructive/8 text-destructive',
        tono === 'info' && 'bg-secondary text-foreground',
        tono === 'ok' && 'bg-ok/10 text-ok',
      )}
    >
      {children}
    </p>
  );
}
