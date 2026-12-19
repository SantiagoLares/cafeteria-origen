import type { Rol, UsuarioSesion } from '../tipos';
import type { Contexto } from './contexto';
import { errorApi } from './errores';

/** Exige que haya sesión. Devuelve el usuario. */
export function exigirSesion(contexto: Contexto): UsuarioSesion {
  if (!contexto.usuario) {
    throw errorApi('UNAUTHENTICATED', 'Necesitás iniciar sesión.');
  }
  return contexto.usuario;
}

/** Exige sesión y que el rol sea uno de los indicados. Devuelve el usuario. */
export function exigirRol(contexto: Contexto, ...roles: Rol[]): UsuarioSesion {
  const usuario = exigirSesion(contexto);
  if (!roles.includes(usuario.rol)) {
    throw errorApi('FORBIDDEN', 'No tenés permisos para esta operación.');
  }
  return usuario;
}
