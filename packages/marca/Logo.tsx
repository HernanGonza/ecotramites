import flor from './logos/flor.svg';

/** Flor del Lapacho + "ECO" en verde + nombre del sistema. */
export default function Logo({ nombre = 'trámites', grande = false }: { nombre?: string; grande?: boolean }) {
  return (
    <span className={`eco-logo${grande ? ' eco-logo--grande' : ''}`}>
      <img src={flor} alt="" />
      <span className="eco-logo__nombre">
        <b>ECO</b>
        {nombre}
      </span>
    </span>
  );
}
