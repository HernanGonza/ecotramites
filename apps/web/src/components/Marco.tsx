import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import AvisoPublico from './AvisoPublico';
import AvisoCookies from './AvisoCookies';
import AvisoSesion from './AvisoSesion';
import Logo from '@botonera/marca/Logo';
import Pie from '@botonera/marca/Pie';

/** Encabezado y pie comunes a la botonera y a todos los trámites. */
export default function Marco({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-background font-marca text-foreground">
      <AvisoPublico />
      <AvisoCookies />
      <header className="eco-cabecera print:hidden">
        <Link to="/" aria-label="Inicio: pagos y trámites">
          <Logo />
        </Link>
        <span className="text-right text-sm leading-tight text-muted-foreground">
          Pagos y trámites
          <span className="hidden sm:block">Ministerio de Ecología y RNR</span>
        </span>
      </header>

      <div className="flex-1">{children}</div>
      <AvisoSesion />

      <Pie>
        <p>
          <a href="https://ecologia.misiones.gob.ar" className="underline underline-offset-2" style={{ color: 'var(--rosa)' }}>
            ecologia.misiones.gob.ar
          </a>
          {' · '}
          <Link to="/cookies" className="underline underline-offset-2" style={{ color: '#fff' }}>
            Cookies y sesión
          </Link>
        </p>
      </Pie>
    </div>
  );
}
