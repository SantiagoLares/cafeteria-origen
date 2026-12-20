import type { Resolvers } from '../generated/tipos';
import { resolversAdmin } from './admin';
import { resolversCola } from './cola';
import { resolversPedido } from './pedido';
import { resolversProducto } from './producto';
import { resolversProductoAdmin } from './productoAdmin';
import { resolversResena } from './resena';
import { resolversSesion } from './sesion';

/** Une los resolvers de cada archivo: los campos de un mismo tipo se mezclan. */
function combinar(...partes: Resolvers[]): Resolvers {
  const resultado: Record<string, object> = {};
  for (const parte of partes) {
    for (const [tipo, campos] of Object.entries(parte)) {
      if (campos && typeof campos === 'object') {
        resultado[tipo] = { ...resultado[tipo], ...campos };
      }
    }
  }
  return resultado as unknown as Resolvers;
}

export const resolvers: Resolvers = combinar(
  resolversProducto,
  resolversProductoAdmin,
  resolversPedido,
  resolversCola,
  resolversSesion,
  resolversResena,
  resolversAdmin,
);
