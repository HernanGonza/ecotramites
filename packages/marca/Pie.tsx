import type { ReactNode } from 'react';
import firma from './logos/misiones.svg';

/** Pie con patrón de flores y la firma de Misiones sobre placa clara. */
export default function Pie({ children }: { children?: ReactNode }) {
  return (
    <footer className="eco-pie print:hidden">
      <div className="eco-pie__patron" />
      <div className="eco-pie__contenido">
        <div>
          <p>
            <strong>ECOtrámites</strong> · Ministerio de Ecología y Recursos Naturales Renovables de Misiones
          </p>
          {children}
        </div>
        <img className="eco-pie__firma" src={firma} alt="Misiones, Gobierno de la Provincia" />
      </div>
    </footer>
  );
}
