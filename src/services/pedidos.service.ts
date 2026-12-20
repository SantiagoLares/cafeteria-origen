import * as db from '../db';
import { calcularPrecio } from '../catalogo';
import {
  ESTADOS_PERMITIDOS,
  crearErrorHttp,
  esValorPermitido,
  parsearIdEntero,
  validarEnteroEnRango,
  validarIdEntero,
  validarTexto,
} from '../validacion';
import type {
  EstadoPedidoGql,
  Mesa,
  Pedido,
  PedidoConItems,
  PedidoItem,
  PedidoItemFila,
  Producto,
} from '../tipos';

/** Un renglón del pedido, tal como llega en el cuerpo de la petición. */
export interface ItemPedido {
  productoId: number;
  cantidad: number;
}

/** Pedido nuevo desde REST, tal como llega en el cuerpo de la petición. */
export interface NuevoPedido {
  mesa: string;
  cliente: string;
  items: ItemPedido[];
}

/** Pedido nuevo desde GraphQL (mesaId opcional para retirar en barra). */
export interface NuevoPedidoGraphql {
  mesaId?: number | null;
  items: ItemPedido[];
}

/** Id tal como llega en la URL (texto) o ya convertido. */
type Id = number | string;

export const MAX_ITEMS_PEDIDO = 20;
export const MAX_CANTIDAD_ITEM = 20;

/**
 * Crea un pedido desde la API REST a partir de una lista de items { productoId, cantidad }.
 * Total = suma de calcularPrecio(producto) x cantidad
 */
export async function crear({ mesa, cliente, items }: NuevoPedido): Promise<PedidoConItems | null> {
  const mesaValida = validarTexto(mesa, 'mesa', 1, 10);
  const clienteValido = validarTexto(cliente, 'cliente', 2, 40);

  if (!Array.isArray(items) || items.length === 0) {
    throw crearErrorHttp('El pedido debe incluir al menos un producto.', 400);
  }
  if (items.length > MAX_ITEMS_PEDIDO) {
    throw crearErrorHttp(`El pedido no puede superar los ${MAX_ITEMS_PEDIDO} productos.`, 400);
  }

  const filas: { productoId: number; cantidad: number; precioUnitario: number }[] = [];

  for (const item of items) {
    if (!item || typeof item !== 'object') {
      throw crearErrorHttp('Cada ítem del pedido debe ser un objeto válido.', 400);
    }

    const productoId = validarIdEntero(item.productoId, 'productoId');
    const cantidad = validarEnteroEnRango(item.cantidad, 'cantidad', 1, MAX_CANTIDAD_ITEM);

    const producto = await buscarProducto(productoId);
    if (!producto) {
      throw crearErrorHttp('El producto indicado no existe.', 404);
    }

    const precioUnitario = calcularPrecio(producto);
    filas.push({
      productoId: producto.id,
      cantidad,
      precioUnitario,
    });
  }

  const total = filas.reduce(
    (acc, f) => acc + f.precioUnitario * f.cantidad,
    0
  );

  const { rows } = await db.query<Pedido>(
    `INSERT INTO pedidos (mesa, cliente, estado, total)
     VALUES ($1, $2, 'PENDIENTE', $3)
     RETURNING *`,
    [mesaValida, clienteValido, total]
  );
  const pedido = rows[0];

  for (const fila of filas) {
    await db.query(
      `INSERT INTO pedido_items (pedido_id, producto_id, cantidad, precio_unitario)
       VALUES ($1, $2, $3, $4)`,
      [pedido.id, fila.productoId, fila.cantidad, fila.precioUnitario]
    );
  }

  return obtenerConItems(pedido.id);
}

/**
 * Crea un pedido desde GraphQL (mesaId opcional; null = retirar en barra).
 * Valida la existencia de la mesa y de todos los productos activos antes de
 * insertar filas para no dejar datos parciales ante un error.
 */
export async function crearPedido({ mesaId, items }: NuevoPedidoGraphql): Promise<Pedido> {
  if (!Array.isArray(items) || items.length === 0) {
    throw crearErrorHttp('El pedido debe incluir al menos un ítem.', 400);
  }
  if (items.length > MAX_ITEMS_PEDIDO) {
    throw crearErrorHttp(`El pedido no puede superar los ${MAX_ITEMS_PEDIDO} ítems.`, 400);
  }

  const itemsValidados = items.map((item) => ({
    productoId: validarIdEntero(item.productoId, 'productoId'),
    cantidad: validarEnteroEnRango(item.cantidad, 'cantidad', 1, MAX_CANTIDAD_ITEM),
  }));

  let mesaIdValido: number | null = null;
  if (mesaId != null) {
    mesaIdValido = validarIdEntero(mesaId, 'mesaId');
    const { rows: mesas } = await db.query<Mesa>(
      'SELECT id, numero FROM mesas WHERE id = $1',
      [mesaIdValido]
    );
    if (!mesas[0]) {
      throw crearErrorHttp('La mesa indicada no existe.', 400);
    }
  }

  const idsUnicos = [...new Set(itemsValidados.map((i) => i.productoId))];
  const { rows: productos } = await db.query<Producto>(
    'SELECT * FROM productos WHERE id = ANY($1::int[]) AND activo = true',
    [idsUnicos]
  );
  const productosPorId = new Map<number, Producto>(productos.map((p) => [p.id, p]));

  const filas: { productoId: number; cantidad: number; precioUnitario: number }[] = [];
  for (const item of itemsValidados) {
    const producto = productosPorId.get(item.productoId);
    if (!producto) {
      throw crearErrorHttp('El producto indicado no existe o no está disponible.', 400);
    }
    filas.push({
      productoId: producto.id,
      cantidad: item.cantidad,
      precioUnitario: calcularPrecio(producto),
    });
  }

  const total = filas.reduce(
    (acc, fila) => acc + fila.precioUnitario * fila.cantidad,
    0
  );

  const { rows: pedidosCreados } = await db.query<Pedido>(
    `INSERT INTO pedidos (mesa_id, estado, total)
     VALUES ($1, 'PENDIENTE', $2)
     RETURNING *`,
    [mesaIdValido, total]
  );
  const pedido = pedidosCreados[0];

  for (const fila of filas) {
    await db.query(
      `INSERT INTO pedido_items (pedido_id, producto_id, cantidad, precio_unitario)
       VALUES ($1, $2, $3, $4)`,
      [pedido.id, fila.productoId, fila.cantidad, fila.precioUnitario]
    );
  }

  return pedido;
}

/** Busca un producto activo por id (helper interno). */
async function buscarProducto(productoId: number): Promise<Producto | null> {
  const { rows } = await db.query<Producto>(
    'SELECT * FROM productos WHERE id = $1 AND activo = true',
    [productoId]
  );
  return rows[0] || null;
}

/** Devuelve una fila de pedido por id, o null si el id no es válido o no existe. */
export async function obtenerPorId(id: Id): Promise<Pedido | null> {
  const idValido = parsearIdEntero(id);
  if (idValido === null) return null;

  const { rows } = await db.query<Pedido>(
    'SELECT * FROM pedidos WHERE id = $1',
    [idValido]
  );
  return rows[0] ?? null;
}

/** Filtros y paginación para consultar la cola de pedidos desde GraphQL. */
export interface FiltrosPedidosPaginados {
  mesaId?: number | null;
  estado?: EstadoPedidoGql | null;
  limite: number;
  offset: number;
}

const ESTADOS_A_LEGACY: Record<EstadoPedidoGql, string> = {
  PENDIENTE: 'abierto',
  EN_PREPARACION: 'preparando',
  LISTO: 'listo',
  ENTREGADO: 'entregado',
  CANCELADO: 'cancelado',
};

/** Lista pedidos con filtros opcionales y paginación parametrizada (orden id DESC). */
export async function listarPaginado({
  mesaId,
  estado,
  limite,
  offset,
}: FiltrosPedidosPaginados): Promise<Pedido[]> {
  const condiciones: string[] = [];
  const valores: unknown[] = [];

  if (mesaId != null) {
    const mesaIdValido = validarIdEntero(mesaId, 'mesaId');
    valores.push(mesaIdValido);
    condiciones.push('mesa_id = $' + valores.length);
  }

  if (estado != null) {
    const legacy = ESTADOS_A_LEGACY[estado];
    valores.push(estado, legacy);
    const idxEstado = valores.length - 1;
    const idxLegacy = valores.length;
    condiciones.push('(estado = $' + idxEstado + ' OR LOWER(estado) = $' + idxLegacy + ')');
  }

  const where = condiciones.length > 0 ? ' WHERE ' + condiciones.join(' AND ') : '';
  valores.push(limite);
  const idxLimite = valores.length;
  valores.push(offset);
  const idxOffset = valores.length;

  const sql =
    'SELECT * FROM pedidos' +
    where +
    ' ORDER BY id DESC LIMIT $' +
    idxLimite +
    ' OFFSET $' +
    idxOffset;

  const { rows } = await db.query<Pedido>(sql, valores);
  return rows;
}

/** Lista pedidos (con filtro opcional por mesa, parametrizado). */
export async function listar(mesa?: string): Promise<Pedido[]> {
  if (typeof mesa === 'string' && mesa.trim() !== '') {
    const { rows } = await db.query<Pedido>(
      'SELECT * FROM pedidos WHERE mesa = $1 ORDER BY id DESC',
      [mesa.trim()]
    );
    return rows;
  }

  const { rows } = await db.query<Pedido>('SELECT * FROM pedidos ORDER BY id DESC');
  return rows;
}

/** Devuelve un pedido con sus items (usado por la API REST). */
export async function obtenerConItems(id: Id): Promise<PedidoConItems | null> {
  const idValido = parsearIdEntero(id);
  if (idValido === null) return null;

  const { rows: pedidos } = await db.query<Pedido>(
    'SELECT * FROM pedidos WHERE id = $1',
    [idValido]
  );
  const pedido = pedidos[0];
  if (!pedido) return null;

  const { rows: items } = await db.query<PedidoItem>(
    `SELECT pi.*, pr.nombre AS producto_nombre
       FROM pedido_items pi
       JOIN productos pr ON pr.id = pi.producto_id
      WHERE pi.pedido_id = $1`,
    [idValido]
  );

  return { ...pedido, items };
}

/** Cambia el estado de un pedido validando el valor contra la lista blanca. */
export async function cambiarEstado(id: Id, estado: string): Promise<Pedido | null> {
  const idValido = parsearIdEntero(id);
  if (idValido === null) return null;

  if (!esValorPermitido(estado, ESTADOS_PERMITIDOS)) {
    throw crearErrorHttp('Estado de pedido no permitido.', 400);
  }

  const { rows } = await db.query<Pedido>(
    'UPDATE pedidos SET estado = $1 WHERE id = $2 RETURNING *',
    [estado, idValido]
  );
  return rows[0] || null;
}

/** Lectura en lote de mesas por IDs (DataLoader mesaPorId). */
export async function obtenerMesasPorIds(ids: readonly number[]): Promise<Mesa[]> {
  if (ids.length === 0) return [];
  const { rows } = await db.query<Mesa>(
    'SELECT id, numero FROM mesas WHERE id = ANY($1::int[])',
    [[...ids]]
  );
  return rows;
}

/** Lectura en lote de ítems agrupables por pedido_id (DataLoader itemsPorPedidoId). */
export async function obtenerItemsPorPedidoIds(
  pedidoIds: readonly number[]
): Promise<PedidoItemFila[]> {
  if (pedidoIds.length === 0) return [];
  const { rows } = await db.query<PedidoItemFila>(
    `SELECT id, pedido_id, producto_id, cantidad, precio_unitario
       FROM pedido_items
      WHERE pedido_id = ANY($1::int[])
      ORDER BY id`,
    [[...pedidoIds]]
  );
  return rows;
}

/** Lectura en lote de pedidos agrupables por mesa_id (DataLoader pedidosPorMesaId). */
export async function obtenerPedidosPorMesaIds(
  mesaIds: readonly number[]
): Promise<Pedido[]> {
  if (mesaIds.length === 0) return [];
  const { rows } = await db.query<Pedido>(
    `SELECT *
       FROM pedidos
      WHERE mesa_id = ANY($1::int[])
      ORDER BY id DESC`,
    [[...mesaIds]]
  );
  return rows;
}


/** Transiciones permitidas por la funcionalidad 6. */
const TRANSICIONES_PEDIDO: Record<
  EstadoPedidoGql,
  readonly EstadoPedidoGql[]
> = {
  PENDIENTE: ['EN_PREPARACION', 'CANCELADO'],
  EN_PREPARACION: ['LISTO'],
  LISTO: ['ENTREGADO'],
  ENTREGADO: [],
  CANCELADO: [],
};

/** Convierte estados históricos al formato canónico de GraphQL. */
function normalizarEstadoPedido(
  estado: string,
): EstadoPedidoGql | null {
  if (esValorPermitido(estado, ESTADOS_PERMITIDOS)) {
    return estado;
  }

  const estadoLegacy = estado.toLowerCase();

  return ESTADOS_PERMITIDOS.find(
    (canonico) => ESTADOS_A_LEGACY[canonico] === estadoLegacy,
  ) ?? null;
}

/** Valida una transición sin realizar operaciones de base de datos. */
export function esTransicionValida(
  origen: string,
  destino: EstadoPedidoGql,
): boolean {
  const estadoActual = normalizarEstadoPedido(origen);

  if (estadoActual === null) {
    return false;
  }

  return TRANSICIONES_PEDIDO[estadoActual].includes(destino);
}

/**
 * Cambia el estado de un pedido desde GraphQL.
 * La actualización condicional evita transiciones concurrentes inválidas.
 */
export async function cambiarEstadoGraphql(
  id: Id,
  estado: EstadoPedidoGql,
): Promise<Pedido> {
  const idValido = validarIdEntero(id, 'id');

  if (idValido > 2147483647) {
    throw crearErrorHttp('El identificador del pedido no es válido.', 400);
  }

  if (!esValorPermitido(estado, ESTADOS_PERMITIDOS)) {
    throw crearErrorHttp('Estado de pedido no permitido.', 400);
  }

  const pedido = await obtenerPorId(idValido);

  if (!pedido) {
    throw crearErrorHttp('El pedido no existe.', 404);
  }

  if (!esTransicionValida(pedido.estado, estado)) {
    throw crearErrorHttp(
      'La transición de estado solicitada no está permitida.',
      400,
    );
  }

  const { rows } = await db.query<Pedido>(
    `UPDATE pedidos
        SET estado = $1
      WHERE id = $2
        AND estado = $3
      RETURNING *`,
    [estado, idValido, pedido.estado],
  );

  if (!rows[0]) {
    throw crearErrorHttp(
      'El estado del pedido cambió. Actualizá los datos e intentá nuevamente.',
      400,
    );
  }

  return rows[0];
}
