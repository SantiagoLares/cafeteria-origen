import type { Request, Response } from 'express';
import { crearSesion, destruirSesion, obtenerSesion } from '../middleware/sesion';
import type { UsuarioSesion } from '../tipos';
import { crearLoaders, type Loaders } from './loaders';

/** Abre y cierra la sesión con cookie del TP4 sin darle `req`/`res` a los resolvers. */
export interface ControlSesion {
  iniciar(usuario: UsuarioSesion): void;
  cerrar(): void;
}

/** Lo que reciben todos los resolvers: el usuario de la sesión, los loaders, la IP y la sesión. */
export interface Contexto {
  usuario: UsuarioSesion | null;
  loaders: Loaders;
  /** IP de la petición: clave del límite de intentos de login. */
  ip: string;
  sesion: ControlSesion;
}

export function crearContexto(req: Request, res: Response): Contexto {
  const sesion = obtenerSesion(req);
  return {
    usuario: sesion ? sesion.usuario : null,
    loaders: crearLoaders(),
    ip: req.ip ?? 'desconocida',
    sesion: {
      // Regenera el id de sesión y setea la cookie HttpOnly + SameSite (TP4).
      iniciar: (usuario) => {
        crearSesion(req, res, usuario);
      },
      // Borra la sesión del servidor, no solo la cookie del navegador.
      cerrar: () => {
        destruirSesion(req);
        res.clearCookie('sid', { path: '/' });
      },
    },
  };
}
