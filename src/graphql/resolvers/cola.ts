
import { z } from 'zod';
import * as pedidos from '../../services/pedidos.service';
import type { ErrorHttp } from '../../tipos';
import {
  ESTADOS_PERMITIDOS,
  parsearIdEntero,
} from '../../validacion';
import { exigirRol } from '../autorizacion';
import { errorApi } from '../errores';
import type { Resolvers } from '../generated/tipos';
import { validar, validarPaginacion } from '../validacion';

const MesaIdOpcionalSchema = z
  .number('El identificador de mesa debe ser un número entero.')
  .int('El identificador de mesa debe ser un número entero.')
  .positive('El identificador de mesa debe ser positivo.')
  .nullish();

const CambioEstadoSchema = z.object({
  id: z
    .string()
    .transform((valor) => parsearIdEntero(valor))
    .pipe(
      z
        .number('El identificador del pedido debe ser un entero positivo.')
        .int()
        .positive()
        .max(2147483647),
    ),

  estado: z.enum(
    ESTADOS_PERMITIDOS,
    'Estado de pedido no permitido.',
  ),
});

export const resolversCola: Resolvers = {
  Query: {
    pedidos: async (_raiz, args, ctx) => {
      exigirRol(ctx, 'barista', 'mozo', 'admin');

      const mesaId = validar(
        MesaIdOpcionalSchema,
        args.mesaId,
      );

      const { limite, offset } = validarPaginacion(args);

      return pedidos.listarPaginado({
        mesaId: mesaId ?? null,
        estado: args.estado ?? null,
        limite,
        offset,
      });
    },
  },

  Mutation: {
    cambiarEstadoPedido: async (_raiz, args, ctx) => {
      // Solo BARISTA y ADMIN pueden modificar estados.
      exigirRol(ctx, 'barista', 'admin');

      const datos = validar(CambioEstadoSchema, args);

      try {
        const pedido = await pedidos.cambiarEstadoGraphql(
          datos.id,
          datos.estado,
        );

        // Evita utilizar una lista anterior al cambio de estado.
        if (pedido.mesa_id != null) {
          ctx.loaders.pedidosPorMesaId.clear(pedido.mesa_id);
        }

        return pedido;
      } catch (err) {
        const error = err as ErrorHttp;

        if (error.status === 400) {
          throw errorApi('BAD_USER_INPUT', error.message);
        }

        if (error.status === 404) {
          throw errorApi('NOT_FOUND', error.message);
        }

        throw err;
      }
    },
  },
};
