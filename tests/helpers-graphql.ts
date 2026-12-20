import type { ApolloServer } from '@apollo/server';
import type { Contexto } from '../src/graphql/contexto';
import { crearLoaders } from '../src/graphql/loaders';
import type { Rol } from '../src/tipos';

export interface RespuestaGraphql<T> {
  data?: T | null;
  errors?: ReadonlyArray<{
    message: string;
    path?: ReadonlyArray<string | number>;
    extensions?: { code?: string };
  }>;
}

/**
 * Contexto de prueba: sin rol es un anónimo.
 * `ip` y `sesion` son valores neutros: los tests de sesión los reemplazan.
 */
export function contextoDe(rol?: Rol): Contexto {
  const usuario = rol ? { id: 1, username: rol, rol, nombre: rol } : null;
  return {
    usuario,
    loaders: crearLoaders(),
    ip: '127.0.0.1',
    sesion: {
      iniciar: () => undefined,
      cerrar: () => undefined,
    },
  };
}

/** Ejecuta una operación contra el servidor sin pasar por HTTP. */
export async function ejecutar<T = Record<string, unknown>>(
  servidor: ApolloServer<Contexto>,
  query: string,
  variables: Record<string, unknown> = {},
  contextValue: Contexto = contextoDe(),
): Promise<RespuestaGraphql<T>> {
  const respuesta = await servidor.executeOperation({ query, variables }, { contextValue });
  if (respuesta.body.kind !== 'single') {
    throw new Error('Se esperaba una respuesta simple');
  }
  return respuesta.body.singleResult as unknown as RespuestaGraphql<T>;
}
