import { z } from 'zod';
import * as pedidos from '../../services/pedidos.service';
import { exigirRol } from '../autorizacion';
import type { Resolvers } from '../generated/tipos';
import { validar, validarPaginacion } from '../validacion';

const MesaIdOpcionalSchema = z
  .number('El identificador de mesa debe ser un número entero.')
  .int('El identificador de mesa debe ser un número entero.')
  .positive('El identificador de mesa debe ser positivo.')
  .nullish();

// Integrante 3: Query.pedidos y Mutation.cambiarEstadoPedido (cola de la barra).
// Falla 28 (integrante 2): paginación opcional y validación de rangos en Query.pedidos.
export const resolversCola: Resolvers = {
  Query: {
    pedidos: async (_raiz, args, ctx) => {
      exigirRol(ctx, 'barista', 'mozo', 'admin');
      const mesaId = validar(MesaIdOpcionalSchema, args.mesaId);
      const { limite, offset } = validarPaginacion(args);

      return pedidos.listarPaginado({
        mesaId: mesaId ?? null,
        estado: args.estado ?? null,
        limite,
        offset,
      });
    },
  },
};
