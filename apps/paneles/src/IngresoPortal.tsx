// Botón para entrar desde ECOportal (solo aparece si la API lo tiene configurado).
import { useEffect, useState } from 'react';
import { formasDeIngreso } from './sesion';

type Formas = Awaited<ReturnType<typeof formasDeIngreso>>;

export function useFormasDeIngreso() {
  const [formas, setFormas] = useState<Formas | null>(null);
  useEffect(() => {
    void formasDeIngreso().then(setFormas);
  }, []);
  return formas;
}

export default function IngresoPortal({ formas }: { formas: Formas | null }) {
  if (!formas?.portalUrl) return null;
  return (
    <a
      href={`${formas.portalUrl.replace(/\/+$/, '')}/?volver=ecotramites`}
      className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-verde-600 text-sm font-medium text-white hover:bg-verde-700 focus-visible:ring-3 focus-visible:ring-rosa-600/35 focus-visible:outline-none"
    >
      Ingresar con ECOportal
    </a>
  );
}
