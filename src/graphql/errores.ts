import { GraphQLError } from 'graphql';

export type CodigoError =
  | 'BAD_USER_INPUT'
  | 'NOT_FOUND'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'TOO_MANY_REQUESTS'
  | 'INTERNAL_SERVER_ERROR';

/** Error esperado de la API: lleva un código en extensions.code y un mensaje en castellano. */
export function errorApi(codigo: CodigoError, mensaje: string): GraphQLError {
  return new GraphQLError(mensaje, { extensions: { code: codigo } });
}
