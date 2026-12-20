import type { ApolloServer } from '@apollo/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as db from '../../src/db';
import type { Contexto } from '../../src/graphql/contexto';
import { crearLoaders } from '../../src/graphql/loaders';
import { crearServidor } from '../../src/graphql/servidor';
import { inicializarBase } from '../../src/inicializar';
import { contextoDe, ejecutar } from '../helpers-graphql';

interface MesaFila {
  id: number;
  numero: number;
}

interface PedidoCreado {
  id: string;
}

interface ItemArbol {
  cantidad: number;
  subtotal: number;
  producto: {
    id: string;
    nombre: string;
    precio: number;
  };
}

interface PedidoArbol {
  id: string;
  estado: string;
  total: number;
  mesa: { id: string; numero: number } | null;
  items: ItemArbol[];
}

interface ArbolMesaRespuesta {
  pedido: {
    id: string;
    mesa: {
      id: string;
      numero: number;
      pedidos: PedidoArbol[];
    } | null;
  } | null;
}

interface PedidosFiltradosRespuesta {
  pedido: {
    mesa: {
      pedidos: Array<{ id: string; estado: string }>;
    } | null;
  } | null;
}

interface PedidoSimpleRespuesta {
  pedido: {
    id: string;
    estado: string;
    mesa: { id: string; numero: number } | null;
  } | null;
}

const CREAR_PEDIDO = `
  mutation CrearPedido($input: NuevoPedidoInput!) {
    crearPedido(input: $input) {
      id
    }
  }`;

const ARBOL_MESA = `
  query ArbolMesa($id: ID!) {
    pedido(id: $id) {
      id
      mesa {
        id
        numero
        pedidos {
          id
          estado
          total
          mesa {
            id
            numero
          }
          items {
            cantidad
            subtotal
            producto {
              id
              nombre
              precio
            }
          }
        }
      }
    }
  }`;

const PEDIDOS_MESA_POR_ESTADO = `
  query PedidosMesaPorEstado($id: ID!, $estado: EstadoPedido) {
    pedido(id: $id) {
      mesa {
        pedidos(estado: $estado) {
          id
          estado
        }
      }
    }
  }`;

const PEDIDO_SIMPLE = `
  query PedidoSimple($id: ID!) {
    pedido(id: $id) {
      id
      estado
      mesa {
        id
        numero
      }
    }
  }`;

let servidor: ApolloServer<Contexto>;
let productosIds: string[] = [];

async function buscarMesa(numero: number): Promise<MesaFila> {
  const { rows } = await db.query<MesaFila>(
    'SELECT id, numero FROM mesas WHERE numero = $1',
    [numero],
  );
  expect(rows[0]).toBeDefined();
  return rows[0];
}

async function crearPedidoPrueba(
  mesaId: number | null,
  items: Array<{ productoId: string; cantidad: number }>,
): Promise<string> {
  const r = await ejecutar<{ crearPedido: PedidoCreado }>(
    servidor,
    CREAR_PEDIDO,
    { input: { mesaId, items } },
    contextoDe(),
  );
  expect(r.errors).toBeUndefined();
  const id = r.data?.crearPedido.id;
  expect(id).toBeDefined();
  return id as string;
}

describe('DataLoaders y prevención de N+1', () => {
  beforeAll(async () => {
    await inicializarBase();
    servidor = crearServidor({ produccion: false });
    await servidor.start();

    const { rows } = await db.query<{ id: number }>(
      'SELECT id FROM productos WHERE activo = true ORDER BY id LIMIT 6',
    );
    productosIds = rows.map((p) => String(p.id));
  });

  afterAll(async () => {
    await servidor.stop();
  });

  it('CA-14: mesaPorId agrupa lecturas en una consulta SQL', async () => {
    const mesa1 = await buscarMesa(1);
    const mesa2 = await buscarMesa(2);
    const mesa3 = await buscarMesa(3);
    const loaders = crearLoaders();
    const queryMock = vi.mocked(db.query);

    queryMock.mockClear();
    const resultado = await Promise.all([
      loaders.mesaPorId.load(mesa1.id),
      loaders.mesaPorId.load(99999),
      loaders.mesaPorId.load(mesa3.id),
      loaders.mesaPorId.load(mesa2.id),
    ]);

    expect(queryMock.mock.calls).toHaveLength(1);
    expect(String(queryMock.mock.calls[0][0])).toContain('mesas');
    expect(resultado).toEqual([mesa1, null, mesa3, mesa2]);
  });

  it('CA-15: itemsPorPedidoId agrupa ítems en una consulta SQL', async () => {
    const pedido1Id = Number(
      await crearPedidoPrueba(null, [
        { productoId: productosIds[0], cantidad: 1 },
        { productoId: productosIds[1], cantidad: 2 },
      ]),
    );
    const pedido2Id = Number(
      await crearPedidoPrueba(null, [{ productoId: productosIds[2], cantidad: 1 }]),
    );
    const { rows } = await db.query<{ id: number }>(
      'INSERT INTO pedidos (total) VALUES ($1) RETURNING id',
      [0],
    );
    const pedidoSinItemsId = rows[0].id;

    const loaders = crearLoaders();
    const queryMock = vi.mocked(db.query);

    queryMock.mockClear();
    const [items1, itemsVacio, items2] = await Promise.all([
      loaders.itemsPorPedidoId.load(pedido1Id),
      loaders.itemsPorPedidoId.load(pedidoSinItemsId),
      loaders.itemsPorPedidoId.load(pedido2Id),
    ]);

    expect(queryMock.mock.calls).toHaveLength(1);
    expect(String(queryMock.mock.calls[0][0])).toContain('pedido_items');
    expect(items1).toHaveLength(2);
    expect(itemsVacio).toEqual([]);
    expect(items2).toHaveLength(1);
  });

  it('CA-16: pedidosPorMesaId agrupa pedidos por mesa y filtra por estado', async () => {
    const mesa1 = await buscarMesa(1);
    const mesa2 = await buscarMesa(2);
    const mesa5 = await buscarMesa(5);

    const pedidoPendienteId = await crearPedidoPrueba(mesa1.id, [
      { productoId: productosIds[0], cantidad: 1 },
    ]);
    const pedidoListoId = await crearPedidoPrueba(mesa1.id, [
      { productoId: productosIds[1], cantidad: 1 },
    ]);
    await db.query('UPDATE pedidos SET estado = $1 WHERE id = $2', ['LISTO', Number(pedidoListoId)]);
    await crearPedidoPrueba(mesa2.id, [{ productoId: productosIds[2], cantidad: 1 }]);

    const loaders = crearLoaders();
    const queryMock = vi.mocked(db.query);

    queryMock.mockClear();
    const [pedidosMesa1, pedidosMesa2, pedidosMesa5] = await Promise.all([
      loaders.pedidosPorMesaId.load(mesa1.id),
      loaders.pedidosPorMesaId.load(mesa2.id),
      loaders.pedidosPorMesaId.load(mesa5.id),
    ]);

    expect(queryMock.mock.calls).toHaveLength(1);
    expect(pedidosMesa1).toHaveLength(2);
    expect(pedidosMesa2).toHaveLength(1);
    expect(pedidosMesa5).toEqual([]);

    const filtrados = await ejecutar<PedidosFiltradosRespuesta>(
      servidor,
      PEDIDOS_MESA_POR_ESTADO,
      { id: pedidoPendienteId, estado: 'PENDIENTE' },
      contextoDe('barista'),
    );
    expect(filtrados.errors).toBeUndefined();
    expect(filtrados.data?.pedido?.mesa?.pedidos).toEqual([
      { id: pedidoPendienteId, estado: 'PENDIENTE' },
    ]);
  });

  it('CA-17: traer 20 pedidos en mesa 4 con 2 ítems cada uno ejecuta como máximo 6 consultas SQL', async () => {
    const mesa4 = await buscarMesa(4);
    const idsCreados: string[] = [];

    for (let i = 0; i < 20; i += 1) {
      const productoA = productosIds[i % productosIds.length];
      const productoB = productosIds[(i + 1) % productosIds.length];
      const id = await crearPedidoPrueba(mesa4.id, [
        { productoId: productoA, cantidad: 1 },
        { productoId: productoB, cantidad: 2 },
      ]);
      idsCreados.push(id);
    }

    const queryMock = vi.mocked(db.query);
    queryMock.mockClear();

    const r = await ejecutar<ArbolMesaRespuesta>(
      servidor,
      ARBOL_MESA,
      { id: idsCreados[0] },
      contextoDe('barista'),
    );

    const cantidadQueries = queryMock.mock.calls.length;

    expect(r.errors).toBeUndefined();
    expect(r.data?.pedido?.mesa?.numero).toBe(4);
    const pedidos = r.data?.pedido?.mesa?.pedidos ?? [];
    expect(pedidos).toHaveLength(20);

    for (const pedido of pedidos) {
      expect(pedido.mesa).toEqual({ id: String(mesa4.id), numero: 4 });
      expect(pedido.items).toHaveLength(2);
      const sumaSubtotales = pedido.items.reduce((acc, item) => acc + item.subtotal, 0);
      expect(pedido.total).toBe(sumaSubtotales);
      for (const item of pedido.items) {
        expect(item.producto.id).toBeTruthy();
        expect(item.producto.nombre).toBeTruthy();
        expect(item.producto.precio).toBeGreaterThan(0);
        expect(item.subtotal).toBe(item.producto.precio * item.cantidad);
      }
    }

    expect(cantidadQueries).toBeGreaterThan(0);
    expect(cantidadQueries).toBeLessThanOrEqual(6);
  });

  it('CA-18: la caché de los loaders no se comparte entre peticiones', async () => {
    const mesa6 = await buscarMesa(6);
    const pedidoId = await crearPedidoPrueba(mesa6.id, [
      { productoId: productosIds[0], cantidad: 1 },
    ]);

    const primera = await ejecutar<PedidoSimpleRespuesta>(
      servidor,
      PEDIDO_SIMPLE,
      { id: pedidoId },
      contextoDe(),
    );
    expect(primera.errors).toBeUndefined();
    expect(primera.data?.pedido?.estado).toBe('PENDIENTE');
    expect(primera.data?.pedido?.mesa?.numero).toBe(6);

    try {
      await db.query('UPDATE pedidos SET estado = $1 WHERE id = $2', [
        'EN_PREPARACION',
        Number(pedidoId),
      ]);
      await db.query('UPDATE mesas SET numero = $1 WHERE id = $2', [60, mesa6.id]);

      const segunda = await ejecutar<PedidoSimpleRespuesta>(
        servidor,
        PEDIDO_SIMPLE,
        { id: pedidoId },
        contextoDe(),
      );
      expect(segunda.errors).toBeUndefined();
      expect(segunda.data?.pedido?.estado).toBe('EN_PREPARACION');
      expect(segunda.data?.pedido?.mesa?.numero).toBe(60);
    } finally {
      await db.query('UPDATE mesas SET numero = $1 WHERE id = $2', [6, mesa6.id]);
    }
  });
});
