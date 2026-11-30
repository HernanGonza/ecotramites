// Carga: la flor que respira, igual en todos los sistemas Eco. Estilos en tailwind.css de este paquete.
import flor from './logos/flor.svg';

export default function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <div role="status" className="cargando-eco">
      <img src={flor} alt="" width={56} height={56} />
      <span>{texto}</span>
    </div>
  );
}
