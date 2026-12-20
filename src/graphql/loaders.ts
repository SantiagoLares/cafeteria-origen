import DataLoader from 'dataloader';
import { calcularPrecio } from '../catalogo';
import * as db from '../db';
import * as pedidosService from '../services/pedidos.service';
import type { Mesa, Pedido, PedidoItemFila, Producto, ProductoConPrecio } from '../tipos';

/**
 * Los loaders agrupan muchas lecturas en una sola consulta SQL (evita el N+1).
 * Se crean uno por petición, así su caché no se mezcla entre usuarios.
 */
export function crearLoaders() {
  return {
    productoPorId: new DataLoader<number, ProductoConPrecio | null>(async (ids) => {
      const { rows } = await db.query<Producto>(
        'SELECT * FROM productos WHERE id = ANY($1::int[])',
        [[...ids]],
      );
      const porId = new Map<number, ProductoConPrecio>(
        rows.map((p) => [p.id, { ...p, precio: calcularPrecio(p) }]),
      );
      return ids.map((id) => porId.get(id) ?? null);
    }),

    mesaPorId: new DataLoader<number, Mesa | null>(async (ids) => {
      const rows = await pedidosService.obtenerMesasPorIds(ids);
      const porId = new Map<number, Mesa>(rows.map((m) => [m.id, m]));
      return ids.map((id) => porId.get(id) ?? null);
    }),

    itemsPorPedidoId: new DataLoader<number, PedidoItemFila[]>(async (pedidoIds) => {
      const rows = await pedidosService.obtenerItemsPorPedidoIds(pedidoIds);
      const porPedido = new Map<number, PedidoItemFila[]>();
      for (const item of rows) {
        const lista = porPedido.get(item.pedido_id);
        if (lista) {
          lista.push(item);
        } else {
          porPedido.set(item.pedido_id, [item]);
        }
      }
      return pedidoIds.map((id) => porPedido.get(id) ?? []);
    }),

    pedidosPorMesaId: new DataLoader<number, Pedido[]>(async (mesaIds) => {
      const rows = await pedidosService.obtenerPedidosPorMesaIds(mesaIds);
      const porMesa = new Map<number, Pedido[]>();
      for (const pedido of rows) {
        if (pedido.mesa_id === null) continue;
        const lista = porMesa.get(pedido.mesa_id);
        if (lista) {
          lista.push(pedido);
        } else {
          porMesa.set(pedido.mesa_id, [pedido]);
        }
      }
      return mesaIds.map((id) => porMesa.get(id) ?? []);
    }),
  };
}

export type Loaders = ReturnType<typeof crearLoaders>;
