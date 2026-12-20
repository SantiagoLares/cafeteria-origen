import type { ApolloServer } from '@apollo/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as db from '../../src/db';
import type { Contexto } from '../../src/graphql/contexto';
import { crearServidor } from '../../src/graphql/servidor';
import { inicializarBase } from '../../src/inicializar';
import { contextoDe, ejecutar } from '../helpers-graphql';

interface MesaDatos {
  id: string;
  numero: number;
}

interface ItemPedidoDatos {
  cantidad: number;
  subtotal: number;
  producto: {
    id: string;
    nombre: string;
    precio: number;
  };
}

interface PedidoDatos {
  id: string;
  estado: string;
  total: number;
  creadoEn: string;
  mesa: MesaDatos | null;
  items: ItemPedidoDatos[];
}

interface MesaFila {
  id: number;
  numero: number;
}

const ISO_8601_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

const CREAR_PEDIDO = `
  mutation CrearPedido($input: NuevoPedidoInput!) {
    crearPedido(input: $input) {
      id
      estado
      total
      creadoEn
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
  }`;

const OBTENER_PEDIDO = `
  query Pedido($id: ID!) {
    pedido(id: $id) {
      id
      estado
      total
      creadoEn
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
  }`;

let servidor: ApolloServer<Contexto>;
const productosPorNombre = new Map<string, string>();

function idProducto(nombre: string): string {
  const id = productosPorNombre.get(nombre);
  if (!id) {
    throw new Error(`Producto inicial no encontrado en la base: ${nombre}`);
  }
  return id;
}

async function contarPedidos(): Promise<number> {
  const { rows } = await db.query<{ n: number | string | bigint }>(
    'SELECT COUNT(*) AS n FROM pedidos',
  );
  return Number(rows[0].n);
}

async function contarItems(): Promise<number> {
  const { rows } = await db.query<{ n: number | string | bigint }>(
    'SELECT COUNT(*) AS n FROM pedido_items',
  );
  return Number(rows[0].n);
}

async function buscarMesaPorNumero(numero: number): Promise<MesaFila> {
  const { rows } = await db.query<MesaFila>(
    'SELECT id, numero FROM mesas WHERE numero = $1',
    [numero],
  );
  expect(rows[0]).toBeDefined();
  return rows[0];
}

describe('Pedidos y mesas (resolvers)', () => {
  beforeAll(async () => {
    await inicializarBase();
    servidor = crearServidor({ produccion: false });
    await servidor.start();

    const { rows } = await db.query<{ id: number; nombre: string }>(
      'SELECT id, nombre FROM productos',
    );
    for (const fila of rows) {
      productosPorNombre.set(fila.nombre, String(fila.id));
    }
  });

  afterAll(async () => {
    await servidor.stop();
  });

  it('CA-1: tabla de mesas y carga inicial idempotente', async () => {
    const { rows: antes } = await db.query<MesaFila>(
      'SELECT id, numero FROM mesas ORDER BY numero',
    );
    expect(antes.length).toBeGreaterThanOrEqual(10);
    expect(new Set(antes.map((m) => m.numero)).size).toBe(antes.length);

    await inicializarBase();

    const { rows: despues } = await db.query<MesaFila>(
      'SELECT id, numero FROM mesas ORDER BY numero',
    );
    expect(despues).toEqual(antes);
  });

  it('CA-2: columna mesa_id opcional y estado inicial PENDIENTE', async () => {
    const { rows } = await db.query<{ id: number; mesa_id: number | null; estado: string }>(
      'INSERT INTO pedidos (total) VALUES ($1) RETURNING id, mesa_id, estado',
      [0],
    );
    const insertado = rows[0];
    try {
      expect(insertado.mesa_id).toBeNull();
      expect(insertado.estado).toBe('PENDIENTE');
    } finally {
      await db.query('DELETE FROM pedidos WHERE id = $1', [insertado.id]);
    }
  });

  it('CA-3: crear pedido para barra sin sesión', async () => {
    const r = await ejecutar<{ crearPedido: PedidoDatos }>(
      servidor,
      CREAR_PEDIDO,
      {
        input: {
          items: [
            { productoId: idProducto('Espresso Pocillo Colombia'), cantidad: 2 },
            { productoId: idProducto('Muffin de chocolate'), cantidad: 1 },
          ],
        },
      },
      contextoDe(),
    );

    expect(r.errors).toBeUndefined();
    const pedido = r.data?.crearPedido;
    expect(pedido).toBeDefined();
    expect(pedido?.estado).toBe('PENDIENTE');
    expect(pedido?.mesa).toBeNull();
    expect(pedido?.items).toHaveLength(2);
    expect(pedido?.items.map((i) => i.subtotal)).toEqual([11480, 2500]);
    expect(pedido?.total).toBe(13980);
    expect(pedido?.creadoEn).toMatch(ISO_8601_UTC);
  });

  it('CA-4: crear pedido asociado a una mesa existente', async () => {
    const mesa3 = await buscarMesaPorNumero(3);

    const r = await ejecutar<{ crearPedido: PedidoDatos }>(
      servidor,
      CREAR_PEDIDO,
      {
        input: {
          mesaId: mesa3.id,
          items: [{ productoId: idProducto('Muffin de chocolate'), cantidad: 1 }],
        },
      },
      contextoDe(),
    );

    expect(r.errors).toBeUndefined();
    expect(r.data?.crearPedido.estado).toBe('PENDIENTE');
    expect(r.data?.crearPedido.mesa).toEqual({
      id: String(mesa3.id),
      numero: 3,
    });
  });

  it('CA-5: subtotales y total salen de calcularPrecio()', async () => {
    const r = await ejecutar<{ crearPedido: PedidoDatos }>(
      servidor,
      CREAR_PEDIDO,
      {
        input: {
          items: [
            { productoId: idProducto('Espresso Mediano Colombia'), cantidad: 2 },
            { productoId: idProducto('Filtrado Pocillo Brasil'), cantidad: 1 },
            { productoId: idProducto('Porción de torta selva negra'), cantidad: 3 },
          ],
        },
      },
      contextoDe(),
    );

    expect(r.errors).toBeUndefined();
    expect(r.data?.crearPedido.items.map((i) => i.subtotal)).toEqual([14720, 4040, 12600]);
    expect(r.data?.crearPedido.total).toBe(31360);
  });

  it('CA-6: lista de ítems vacía se rechaza', async () => {
    const pedidosAntes = await contarPedidos();

    const r = await ejecutar<{ crearPedido: PedidoDatos }>(
      servidor,
      CREAR_PEDIDO,
      { input: { items: [] } },
      contextoDe(),
    );

    expect(r.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    expect(r.errors?.[0].message).toBeTruthy();
    expect(r.errors?.[0].message).not.toMatch(/Too small|Invalid input|Expected array/i);
    expect(await contarPedidos()).toBe(pedidosAntes);
  });

  it('CA-7: más de 20 ítems se rechaza', async () => {
    const pedidosAntes = await contarPedidos();
    const productoValido = idProducto('Muffin de chocolate');
    const items = Array.from({ length: 21 }, () => ({
      productoId: productoValido,
      cantidad: 1,
    }));

    const r = await ejecutar<{ crearPedido: PedidoDatos }>(
      servidor,
      CREAR_PEDIDO,
      { input: { items } },
      contextoDe(),
    );

    expect(r.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    expect(await contarPedidos()).toBe(pedidosAntes);
  });

  it('CA-8: cantidad fuera de rango se rechaza', async () => {
    const productoValido = idProducto('Muffin de chocolate');

    for (const cantidad of [0, -2, 21]) {
      const r = await ejecutar<{ crearPedido: PedidoDatos }>(
        servidor,
        CREAR_PEDIDO,
        { input: { items: [{ productoId: productoValido, cantidad }] } },
        contextoDe(),
      );
      expect(r.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    }
  });

  it('CA-9: mesa inexistente o inválida se rechaza', async () => {
    const pedidosAntes = await contarPedidos();
    const productoValido = idProducto('Muffin de chocolate');

    for (const mesaId of [99999, 0, -1]) {
      const r = await ejecutar<{ crearPedido: PedidoDatos }>(
        servidor,
        CREAR_PEDIDO,
        {
          input: {
            mesaId,
            items: [{ productoId: productoValido, cantidad: 1 }],
          },
        },
        contextoDe(),
      );
      expect(r.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    }

    expect(await contarPedidos()).toBe(pedidosAntes);
  });

  it('CA-10: producto inexistente, inactivo o id inválido se rechaza sin datos parciales', async () => {
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO productos (nombre, tipo, precio_base, precio_por_gramo, activo)
       VALUES ($1, 'pasteleria', 1500, 0, false)
       RETURNING id`,
      ['Producto Desactivado CA-10'],
    );
    const idInactivo = String(rows[0].id);

    const pedidosAntes = await contarPedidos();
    const itemsAntes = await contarItems();
    const productoValido = idProducto('Muffin de chocolate');

    for (const productoInvalido of ['99999', idInactivo, 'abc']) {
      const r = await ejecutar<{ crearPedido: PedidoDatos }>(
        servidor,
        CREAR_PEDIDO,
        {
          input: {
            items: [
              { productoId: productoValido, cantidad: 1 },
              { productoId: productoInvalido, cantidad: 1 },
            ],
          },
        },
        contextoDe(),
      );
      expect(r.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    }

    expect(await contarPedidos()).toBe(pedidosAntes);
    expect(await contarItems()).toBe(itemsAntes);
  });

  it('CA-11: consultar un pedido existente con mesa sin sesión', async () => {
    const mesa3 = await buscarMesaPorNumero(3);
    const idEspresso = idProducto('Espresso Pocillo Colombia');
    const idMuffin = idProducto('Muffin de chocolate');

    const creado = await ejecutar<{ crearPedido: PedidoDatos }>(
      servidor,
      CREAR_PEDIDO,
      {
        input: {
          mesaId: mesa3.id,
          items: [
            { productoId: idEspresso, cantidad: 2 },
            { productoId: idMuffin, cantidad: 1 },
          ],
        },
      },
      contextoDe(),
    );
    expect(creado.errors).toBeUndefined();
    const pedidoId = creado.data?.crearPedido.id;
    expect(pedidoId).toBeDefined();

    const r = await ejecutar<{ pedido: PedidoDatos | null }>(
      servidor,
      OBTENER_PEDIDO,
      { id: pedidoId },
      contextoDe(),
    );

    expect(r.errors).toBeUndefined();
    expect(r.data?.pedido).toEqual({
      id: pedidoId,
      estado: 'PENDIENTE',
      mesa: { id: String(mesa3.id), numero: 3 },
      items: [
        {
          producto: { id: idEspresso, nombre: 'Espresso Pocillo Colombia', precio: 5740 },
          cantidad: 2,
          subtotal: 11480,
        },
        {
          producto: { id: idMuffin, nombre: 'Muffin de chocolate', precio: 2500 },
          cantidad: 1,
          subtotal: 2500,
        },
      ],
      total: 13980,
      creadoEn: creado.data?.crearPedido.creadoEn,
    });
  });

  it('CA-12: consultar un pedido de barra sin sesión', async () => {
    const creado = await ejecutar<{ crearPedido: PedidoDatos }>(
      servidor,
      CREAR_PEDIDO,
      {
        input: {
          items: [{ productoId: idProducto('Muffin de chocolate'), cantidad: 2 }],
        },
      },
      contextoDe(),
    );
    expect(creado.errors).toBeUndefined();
    const pedidoId = creado.data?.crearPedido.id;
    expect(pedidoId).toBeDefined();

    const r = await ejecutar<{ pedido: PedidoDatos | null }>(
      servidor,
      OBTENER_PEDIDO,
      { id: pedidoId },
      contextoDe(),
    );

    expect(r.errors).toBeUndefined();
    expect(r.data?.pedido?.mesa).toBeNull();
    expect(r.data?.pedido?.estado).toBe('PENDIENTE');
    expect(r.data?.pedido?.total).toBe(5000);
    expect(r.data?.pedido?.items).toHaveLength(1);
    expect(r.data?.pedido?.creadoEn).toMatch(ISO_8601_UTC);
  });

  it('CA-13: pedido inexistente o id no numérico devuelve null', async () => {
    for (const id of ['99999', 'abc', '-1']) {
      const r = await ejecutar<{ pedido: PedidoDatos | null }>(
        servidor,
        OBTENER_PEDIDO,
        { id },
        contextoDe(),
      );
      expect(r.errors).toBeUndefined();
      expect(r.data?.pedido).toBeNull();
    }
  });
});
