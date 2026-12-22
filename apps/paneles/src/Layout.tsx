import { NavLink, Outlet } from 'react-router-dom';
import { LogOut } from '@botonera/marca/iconos';
import Logo from '@botonera/marca/Logo';
import Pie from '@botonera/marca/Pie';
import { Button } from '@/components/ui/button';
import { confirmar } from '@/lib/alertas';
import { cn } from '@/lib/utils';
import { BadgePendientes, usePendientes } from './pendientes';
import { useSesion, useYo } from './sesion';

export default function Layout() {
  const { usuario, modulos } = useYo();
  const { salir } = useSesion();
  const { pendientes } = usePendientes();
  const nombre = usuario.nombre ?? usuario.email;

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="eco-cabecera">
        <div className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 py-2">
          <NavLink to="/" aria-label="Inicio">
            <Logo />
          </NavLink>
          <nav className="order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
            {modulos.map((m) => (
              <NavLink
                key={m.slug}
                to={`/${m.slug}`}
                className={({ isActive }) =>
                  cn(
                    'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm whitespace-nowrap',
                    isActive ? 'bg-secondary font-semibold text-primary' : 'text-muted-foreground hover:text-foreground',
                  )
                }
              >
                {m.nombre}
                <BadgePendientes n={pendientes[m.slug]} />
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <div className="eco-usuario">
              <b>{nombre}</b>
              <small>{usuario.esAdmin ? 'Administración' : usuario.email}</small>
            </div>
            <Button
              variant="outline"
              onClick={async () => (await confirmar({ titulo: '¿Salir de ECOtrámites?', texto: 'Para volver deberás ingresar nuevamente.', boton: 'Salir', icono: 'question' })) && salir()}
            >
              <LogOut />
              Cerrar sesión
            </Button>
          </div>
        </div>
      </header>
      <main className="w-full flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
        <Outlet />
      </main>
      <Pie />
    </div>
  );
}
