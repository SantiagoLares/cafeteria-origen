import * as db from '../db';
import {
  VARIEDADES_PERMITIDAS,
  crearErrorHttp,
  esValorPermitido,
} from '../validacion';
import type { Numerico, TipoProducto } from '../tipos';

export interface Facturacion {
  facturado: Numerico;
  pedidos: Numerico;
}

export interface ProductoMasVendido {
  id: number;
  nombre: string;
  tipo: TipoProducto;
  unidades: Numerico;
}

export interface VentaPorVariedad {
  variedad: string;
  nombre: string;
  unidades: Numerico;
  total: Numerico;
}


/** Facturación total: suma de los totales de todos los pedidos. */
export async function facturacion(): Promise<Facturacion> {
  const { rows } = await db.query<Facturacion>(
    'SELECT COALESCE(SUM(total), 0) AS facturado, COUNT(*) AS pedidos FROM pedidos'
  );
  return rows[0];
}

/** Cantidad vendida por producto, agrupada por tipo. */
export async function cantidadVendidaPorTipo(): Promise<Record<string, number>> {
  const { rows } = await db.query<{ tipo: string; unidades: Numerico }>(
    `SELECT pr.tipo, SUM(pi.cantidad) AS unidades
       FROM pedido_items pi
       JOIN productos pr ON pr.id = pi.producto_id
      GROUP BY pr.tipo
      ORDER BY unidades DESC`
  );
  const resultado: Record<string, number> = {};
  for (const fila of rows) {
    resultado[fila.tipo] = Number(fila.unidades);
  }
  return resultado;
}

/** Producto más vendido. */
export async function masVendido(): Promise<ProductoMasVendido | null> {
  const { rows } = await db.query<ProductoMasVendido>(
    `SELECT pr.id, pr.nombre, pr.tipo, SUM(pi.cantidad) AS unidades
       FROM pedido_items pi
       JOIN productos pr ON pr.id = pi.producto_id
      GROUP BY pr.id, pr.nombre, pr.tipo
      ORDER BY unidades DESC, pr.id ASC
      LIMIT 1`
  );
  return rows[0] || null;
}

/** Ventas por origen (variedad) usando lista blanca y consulta parametrizada. */
export async function ventasPorVariedad(
  variedad: string,
  pagina?: { limite: number; offset: number },
): Promise<VentaPorVariedad[]> {
  if (!esValorPermitido(variedad, VARIEDADES_PERMITIDAS)) {
    throw crearErrorHttp('Origen no permitido.', 400);
  }

  const { rows } = await db.query<VentaPorVariedad>(
    `SELECT pr.variedad, pr.nombre, SUM(pi.cantidad) AS unidades,
            SUM(pi.cantidad * pi.precio_unitario) AS total
       FROM pedido_items pi
       JOIN productos pr ON pr.id = pi.producto_id
      WHERE pr.variedad = $1
      GROUP BY pr.id, pr.variedad, pr.nombre
      ORDER BY pr.nombre, pr.id
      LIMIT $2 OFFSET $3`,
    [variedad, pagina?.limite ?? null, pagina?.offset ?? 0]
  );
  return rows;
}

/** Ticket promedio por pedido. */
export async function ticketPromedio(decimales?: number): Promise<{ promedio: Numerico }> {
  const { rows } = await db.query<{ promedio: Numerico }>(
    `SELECT COALESCE(ROUND(AVG(total), $1::int), AVG(total), 0) AS promedio FROM pedidos`,
    [decimales ?? null]
  );
  return rows[0];
}

/** Los límites son medianoches locales. El día posterior a hasta queda excluido. */
export async function reportePorOrigen(desde?: string | null, hasta?: string | null) {
  const { rows } = await db.query<{ origen: string; unidades: Numerico; facturado: Numerico }>(
    `SELECT pr.variedad AS origen, SUM(pi.cantidad) AS unidades,
            SUM(pi.cantidad * pi.precio_unitario) AS facturado
       FROM pedido_items pi
       JOIN productos pr ON pr.id = pi.producto_id
       JOIN pedidos p ON p.id = pi.pedido_id
      WHERE pr.variedad IS NOT NULL
        AND ($1::date IS NULL OR p.creado_en >= ($1::date::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'))
        AND ($2::date IS NULL OR p.creado_en < (($2::date + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'))
      GROUP BY pr.variedad
      ORDER BY pr.variedad`,
    [desde ?? null, hasta ?? null],
  );
  return rows.map(({ origen, unidades, facturado }) => ({
    origen, unidades: Number(unidades), facturado: Number(facturado),
  }));
}
