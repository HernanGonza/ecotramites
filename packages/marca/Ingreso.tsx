import type { ReactNode } from 'react';
import Logo from './Logo';
import flor from './logos/flor.svg';

/** Pantalla de ingreso: panel verde con patrón a la izquierda y el formulario a la derecha. */
export default function Ingreso({ sistema = 'trámites', frase, detalle, children }: { sistema?: string; frase: ReactNode; detalle: string; children: ReactNode }) {
  return (
    <main className="eco-ingreso">
      <div className="eco-ingreso__panel">
        <img src={flor} alt="" className="eco-flor-entrada" />
        <div>
          <p className="eco-ingreso__etiqueta">Ecología Misiones · ECO{sistema}</p>
          <h1 className="eco-ingreso__titulo">{frase}</h1>
          <p className="eco-ingreso__texto">{detalle}</p>
        </div>
      </div>
      <div className="eco-ingreso__columna">
        <div className="eco-ingreso__form">
          <Logo nombre={sistema} grande />
          {children}
        </div>
      </div>
    </main>
  );
}
