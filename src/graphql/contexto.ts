import type { Request } from 'express';
import { obtenerSesion } from '../middleware/sesion';
import type { UsuarioSesion } from '../tipos';
import { crearLoaders, type Loaders } from './loaders';

/** Lo que reciben todos los resolvers: el usuario de la sesión y los loaders. */
export interface Contexto {
  usuario: UsuarioSesion | null;
  loaders: Loaders;
}

export function crearContexto(req: Request): Contexto {
  const sesion = obtenerSesion(req);
  return { usuario: sesion ? sesion.usuario : null, loaders: crearLoaders() };
}
