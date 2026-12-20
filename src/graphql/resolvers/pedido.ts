
import { z } from 'zod';
import * as pedidos from '../../services/pedidos.service';
import type { ErrorHttp } from '../../tipos';
import { parsearIdEntero } from '../../validacion';
import { exigirRol } from '../autorizacion';
import { errorApi } from '../errores';
import type { EstadoPedido, Resolvers } from '../generated/tipos';
import { validar, validarPaginacion } from '../validacion';

const ESTADOS_VALIDOS = new Set<EstadoPedido>([
  'PENDIENTE',
  'EN_PREPARACION',
  'LISTO',
  'ENTREGADO',
  'CANCELADO',
]);

const ESTADOS_LEGACY: Record<string, EstadoPedido> = {
  abierto: 'PENDIENTE',
  preparando: 'EN_PREPARACION',
  listo: 'LISTO',
  entregado: 'ENTREGADO',
  cancelado: 'CANCELADO',
};

function normalizarEstado(estado: string): EstadoPedido {
  if (ESTADOS_VALIDOS.has(estado as EstadoPedido)) {
    return estado as EstadoPedido;
  }

  return ESTADOS_LEGACY[estado.toLowerCase()] ?? 'PENDIENTE';
}

function formatearFechaIso(fecha: Date | string): string {
  return fecha instanceof Date
    ? fecha.toISOString()
    : new Date(fecha).toISOString();
}

const ProductoIdSchema = z
  .union(
    [z.number(), z.string()],
    'El identificador del producto debe ser un entero positivo.',
  )
  .transform((valor) => parsearIdEntero(valor))
  .pipe(
    z.number('El identificador del producto debe ser un entero positivo.'),
  );

const ItemPedidoInputSchema = z.object({
  productoId: ProductoIdSchema,

  cantidad: z
    .number('La cantidad debe ser un número entero.')
    .int('La cantidad debe ser un número entero.')
    .min(1, 'La cantidad mínima por ítem es 1.')
    .max(20, 'La cantidad máxima por ítem es 20.'),
});

export const NuevoPedidoInputSchema = z.object({
  mesaId: z
    .number('El identificador de mesa debe ser un número entero.')
    .int('El identificador de mesa debe ser un número entero.')
    .positive('El identificador de mesa debe ser positivo.')
    .nullish(),

  items: z
    .array(ItemPedidoInputSchema, 'Los ítems del pedido deben ser una lista.')
    .min(1, 'El pedido debe incluir al menos un ítem.')
    .max(20, 'El pedido no puede superar los 20 ítems.'),
});

export const NuevoPedidoSchema = NuevoPedidoInputSchema;

export const resolversPedido: Resolvers = {
  Query: {
    // Se conserva el seguimiento público de un pedido por ID.
    pedido: async (_raiz, { id }) => pedidos.obtenerPorId(id),
  },

  Mutation: {
    crearPedido: async (_raiz, { input }) => {
      const datos = validar(NuevoPedidoInputSchema, input);

      try {
        return await pedidos.crearPedido({
          mesaId: datos.mesaId ?? null,
          items: datos.items,
        });
      } catch (err) {
        const httpErr = err as ErrorHttp;

        if (
          typeof httpErr.status === 'number' &&
          httpErr.status >= 400 &&
          httpErr.status < 500
        ) {
          throw errorApi('BAD_USER_INPUT', httpErr.message);
        }

        throw err;
      }
    },
  },

  Pedido: {
    id: (p) => String(p.id),

    mesa: (p, _args, ctx) =>
      p.mesa_id != null
        ? ctx.loaders.mesaPorId.load(p.mesa_id)
        : null,

    estado: (p) => normalizarEstado(p.estado),

    items: (p, _args, ctx) =>
      ctx.loaders.itemsPorPedidoId.load(p.id),

    total: (p) => Number(p.total),

    creadoEn: (p) => formatearFechaIso(p.creado_en),
  },

  ItemPedido: {
    producto: async (item, _args, ctx) => {
      const producto = await ctx.loaders.productoPorId.load(
        item.producto_id,
      );

      if (!producto) {
        throw errorApi(
          'NOT_FOUND',
          'El producto del ítem no existe.',
        );
      }

      return producto;
    },

    cantidad: (item) => item.cantidad,

    subtotal: (item) =>
      Number(item.precio_unitario) * item.cantidad,
  },

  Mesa: {
    id: (m) => String(m.id),

    numero: (m) => m.numero,

    pedidos: async (mesa, args, ctx) => {
      // Falla 30: autorización por campo.
      // Solo el personal puede consultar todos los pedidos de una mesa.
      // El control se realiza antes de acceder al DataLoader.
      exigirRol(ctx, 'barista', 'mozo', 'admin');

      const { limite, offset } = validarPaginacion(args);

      const lista = await ctx.loaders.pedidosPorMesaId.load(
        mesa.id,
      );

      const filtrada = args.estado
        ? lista.filter(
            (p) => normalizarEstado(p.estado) === args.estado,
          )
        : lista;

      return filtrada.slice(offset, offset + limite);
    },
  },
};
