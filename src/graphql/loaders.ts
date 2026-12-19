import DataLoader from 'dataloader';
import * as db from '../db';
import { calcularPrecio } from '../catalogo';
import type { Producto, ProductoConPrecio } from '../tipos';

/**
 * Los loaders agrupan muchas lecturas en una sola consulta SQL (evita el N+1).
 * Se crean uno por petición, así su caché no se mezcla entre usuarios.
 * Integrante 2: agregá acá los loaders de pedidos y mesas.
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
  };
}

export type Loaders = ReturnType<typeof crearLoaders>;
