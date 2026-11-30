import type { Request, Response, Router } from 'express';

export interface UsuarioSSO {
  id: string;
  activo: boolean;
  rol?: string;
  email?: string;
}
export interface AlmacenJti {
  marcarUsado(jti: string, expira: number, ahora: number): Promise<boolean>;
}
export type Verificar = (token: string, opciones: { use: 'acceso' | 'login' }) => Promise<{ ok: boolean; motivo?: string; usuario?: UsuarioSSO }>;
export function crearVerificador(config: {
  issuer: string;
  audience: string;
  jwksUrl: string;
  jtiStore?: AlmacenJti;
  permitirHttp?: boolean;
  buscarUsuarioPorCorreo?: (email: string, contexto: { use: 'acceso' | 'login'; name?: string }) => Promise<UsuarioSSO | null>;
}): Verificar;
export function crearRutasSSO(opciones: {
  verificar: Verificar;
  abrirSesion: (req: Request, res: Response, usuario: UsuarioSSO) => Promise<void>;
  inicioUrl?: string;
  portalUrl: string;
  origenPortal?: string;
  alFallar?: (info: { ruta: string; motivo: string }) => void;
}): Router;
