import { NavLink, Outlet } from 'react-router-dom';
import { LogOut } from '@botonera/marca/iconos';
import Logo from '@botonera/marca/Logo';
import Pie from '@botonera/marca/Pie';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { confirmar } from '@/lib/alertas';
import { useSesion, useUsuario } from './sesion';
import { inicioEcotramites } from './ingreso';

const secciones = [
  { ruta: '/', nombre: 'Módulos' },
  { ruta: '/mantenimiento', nombre: 'Mantenimiento y avisos' },
  { ruta: '/estado', nombre: 'Estado' },
  { ruta: '/auditoria', nombre: 'Auditoría' },
  { ruta: '/accesos', nombre: 'Accesos' },
];

export default function Layout() {
  const usuario = useUsuario();
  const { salir } = useSesion();
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="eco-cabecera">
        <div className="flex w-full flex-wrap items-center gap-4 py-2">
          <Logo />
          <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-secondary-foreground">Administración del sistema</span>
          <div className="ml-auto flex items-center gap-3">
            <a href={inicioEcotramites} className="group text-sm whitespace-nowrap text-primary">← <span className="group-hover:underline">Inicio</span></a>
            <div className="eco-usuario">
              <b>{usuario.nombre ?? usuario.email}</b>
              <small>Administrador técnico</small>
            </div>
            <Button
              variant="outline"
              onClick={async () => (await confirmar({ titulo: '¿Salir?', texto: 'Para volver deberás ingresar nuevamente.', boton: 'Salir', icono: 'question' })) && salir()}
            >
              <LogOut />
              Cerrar sesión
            </Button>
          </div>
        </div>
        <nav className="flex w-full gap-1 overflow-x-auto pb-2">
          {secciones.map((x) => (
            <NavLink key={x.ruta} to={x.ruta} end className={({ isActive }) => cn('rounded-full px-3 py-1.5 text-sm whitespace-nowrap', isActive ? 'bg-secondary font-medium text-foreground' : 'text-muted-foreground hover:text-foreground')}>{x.nombre}</NavLink>
          ))}
        </nav>
      </header>
      <main className="w-full flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
        <Outlet />
      </main>
      <Pie />
    </div>
  );
}
