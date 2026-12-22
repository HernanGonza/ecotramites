import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Loader2, LogIn } from '@botonera/marca/iconos';
import Ingreso from '@botonera/marca/Ingreso';
import { Button } from '@/components/ui/button';
import { FloatingInput } from '@/components/watermelon/floating-input';
import { otrosPaneles } from './otros';
import IngresoPortal, { useFormasDeIngreso } from './IngresoPortal';
import { supabaseConfigurado, useSesion } from './sesion';

/** Evita ir y venir sin fin si el otro panel no reconoce la sesión (p. ej. en desarrollo, con otro puerto). */
function yaSeIntento(destino: string) {
  try {
    const anterior = Number(sessionStorage.getItem(`ecotramites.volver.${destino}`) ?? 0);
    sessionStorage.setItem(`ecotramites.volver.${destino}`, String(Date.now()));
    return Date.now() - anterior < 15_000;
  } catch {
    return false;
  }
}

const campo = 'h-12 text-base';

export default function Login() {
  const { estado, entrar } = useSesion();
  const navigate = useNavigate();
  const desde = (useLocation().state as { desde?: string } | null)?.desde ?? '/';
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const formas = useFormasDeIngreso();

  // Quien venía de Recaudaciones o Administración vuelve allí (solo esas dos direcciones, nunca una cualquiera).
  const volver = new URLSearchParams(useLocation().search).get('volver');
  const destino = volver === 'recaudaciones' || volver === 'administracion' ? volver : null;

  if (estado.tipo === 'lista') {
    if (destino && !yaSeIntento(destino)) {
      window.location.replace(otrosPaneles[destino]);
      return null;
    }
    return <Navigate to={destino ? '/' : desde} replace />;
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError('');
    setOcupado(true);
    try {
      await entrar(email.trim(), clave);
      navigate(desde, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setOcupado(false);
    }
  }

  return (
    <Ingreso
      frase={<>Trámites y pagos en <span>un solo lugar</span>.</>}
      detalle="Panel del personal del Ministerio de Ecología para revisar solicitudes y emitir certificados."
    >
      <div>
        <h2>{formas?.loginEcodatos === false ? 'Ingresá desde ECOportal' : 'Ingresar'}</h2>
        <p className="mt-1 text-sm text-muted-foreground">Los accesos salen de tus áreas en Ecodatos.</p>
      </div>

      {!supabaseConfigurado && (
        <p className="eco-aviso text-sm">Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en el .env.</p>
      )}

      <IngresoPortal formas={formas} />
      {formas?.loginEcodatos !== false && (
        <form className="flex flex-col gap-4" onSubmit={enviar}>
          <FloatingInput label="Correo electrónico" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={campo} />
          <FloatingInput label="Contraseña" type="password" autoComplete="current-password" required value={clave} onChange={(e) => setClave(e.target.value)} className={campo} />
          {error && <p role="alert" className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
          <Button type="submit" size="lg" className="h-11" disabled={ocupado || !supabaseConfigurado}>
            {ocupado ? <Loader2 className="animate-spin" /> : <LogIn />}
            Ingresar
          </Button>
        </form>
      )}
      {formas?.loginEcodatos !== false && <p className="text-xs text-muted-foreground">La contraseña de Ecodatos se recupera desde Ecodatos.</p>}
    </Ingreso>
  );
}
