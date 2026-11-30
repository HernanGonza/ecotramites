// Sin pantalla de ingreso propia: se va al ingreso único de ECOtrámites y se vuelve acá.
import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { inicioEcotramites } from './ingreso';
import { useSesion } from './sesion';

export default function Login() {
  const { estado } = useSesion();
  const salir = estado.tipo === 'sin-sesion';
  useEffect(() => {
    if (salir) window.location.replace(`${inicioEcotramites.replace(/\/+$/, '')}/login?volver=administracion`);
  }, [salir]);
  return estado.tipo === 'lista' || estado.tipo === 'sin-permiso' ? <Navigate to="/" replace /> : null;
}
