import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowRight, Search } from '@botonera/marca/iconos';
import flor from '@botonera/marca/logos/flor-lapacho.svg';
import Icono from '../components/Icono';
import Marco from '../components/Marco';
import { modulosMenu } from '../modules/registry';
import { useEstadoPublico } from '../lib/estado-publico';
import { Mantenimiento } from '../lib/modulos-activos';

export default function Home() {
  const [busqueda, setBusqueda] = useState('');
  const { activos, mantenimiento } = useEstadoPublico();
  const grupos = useMemo(() => {
    const q = busqueda.trim().toLocaleLowerCase('es-AR');
    const visibles = modulosMenu.filter((modulo) => (!activos || activos.has(modulo.slug)) &&
      (!q || `${modulo.nombre} ${modulo.descripcion} ${modulo.categoria}`.toLocaleLowerCase('es-AR').includes(q)),
    );
    return [...new Set(visibles.map((modulo) => modulo.categoria))].map((categoria) => ({
      categoria,
      modulos: visibles.filter((modulo) => modulo.categoria === categoria),
    }));
  }, [busqueda, activos]);

  if (mantenimiento) return <Mantenimiento mensaje={mantenimiento.mensaje} />;

  return (
    <Marco>
      <section className="relative overflow-hidden bg-linear-to-br from-verde-600 via-verde-600 to-verde-900 text-white">
        {/* Flores del key visual en la esquina (Brandbook, pág. 17). */}
        <div className="pointer-events-none absolute -top-6 -right-4 hidden h-40 w-48 opacity-90 sm:block" aria-hidden="true">
          <img src={flor} alt="" className="absolute top-0 right-10 size-28" />
          <img src={flor} alt="" className="absolute top-20 right-0 size-14" />
          <img src={flor} alt="" className="absolute top-24 right-28 size-10" />
        </div>
        <div className="relative px-4 py-12 sm:px-6 sm:py-16 lg:px-10">
          <span className="text-xs font-medium text-rosa-300">Ministerio de Ecología</span>
          <h1 className="mt-2 text-3xl font-medium tracking-tight sm:text-5xl">Pagos y trámites</h1>
          <p className="mt-2 max-w-xl text-white/80">Elegí el trámite que necesitás realizar y pagalo en línea.</p>
          <label className="relative mt-6 block max-w-xl">
            <span className="sr-only">Buscar un trámite</span>
            <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              placeholder="Buscar un trámite…"
              value={busqueda}
              onChange={(event) => setBusqueda(event.target.value)}
              className="w-full py-3.5 pr-4 pl-12 text-base shadow-lg"
              style={{ borderRadius: 'var(--radius-pildora)', background: 'var(--card)' }}
            />
          </label>
        </div>
      </section>

      <main className="px-4 py-8 sm:px-6 lg:px-10">
        {!grupos.length && <p className="text-center text-muted-foreground">No encontramos trámites con esa búsqueda.</p>}
        <div className="flex flex-col gap-10">
          {grupos.map((grupo) => (
            <section key={grupo.categoria}>
              <h2 className="mb-4 text-lg">{grupo.categoria}</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {grupo.modulos.map((modulo, i) => (
                  <motion.div
                    key={modulo.slug}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ type: 'spring', stiffness: 300, damping: 24, delay: i * 0.05 }}
                  >
                    <Link to={`/pagar/${modulo.slug}`} className="eco-tarjeta group flex h-full flex-col gap-1.5 p-5">
                      <span className="mb-1 text-primary" aria-hidden="true">
                        <Icono nombre={modulo.icono} size={40} />
                      </span>
                      <strong className="text-lg leading-snug text-foreground">{modulo.nombre}</strong>
                      <span className="text-muted-foreground">{modulo.descripcion}</span>
                      <span className="mt-auto inline-flex items-center gap-1 pt-3 text-sm font-semibold text-primary">
                        Ingresar al trámite
                        <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </Link>
                  </motion.div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
    </Marco>
  );
}
