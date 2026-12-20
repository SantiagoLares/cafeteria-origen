
import type { ApolloServer } from '@apollo/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as db from '../../src/db';
import type { Contexto } from '../../src/graphql/contexto';
import { crearServidor } from '../../src/graphql/servidor';
import { inicializarBase } from '../../src/inicializar';
import type { EstadoPedidoGql, Rol } from '../../src/tipos';
import { contextoDe, ejecutar } from '../helpers-graphql';

const CAMBIAR_ESTADO = `
  mutation CambiarEstadoPedido($id: ID!, $estado: EstadoPedido!) {
    cambiarEstadoPedido(id: $id, estado: $estado) {
      id
      estado
      total
      mesa { numero }
      items { cantidad subtotal }
    }
  }
`;

const COLA = `
  query Cola($estado: EstadoPedido, $limite: Int, $offset: Int) {
    pedidos(estado: $estado, limite: $limite, offset: $offset) {
      id
      estado
    }
  }
`;

interface PedidoDatos {
  id: string;
  estado: EstadoPedidoGql;
  total: number;
  mesa: { numero: number } | null;
  items: Array<{ cantidad: number; subtotal: number }>;
}

let servidor: ApolloServer<Contexto>;
let mesaId: number;
let productoId: number;

async function crearPedido(
  estado: string = 'PENDIENTE',
): Promise<string> {
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO pedidos (mesa_id, estado, total)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [mesaId, estado, 5000],
  );

  const id = rows[0].id;

  await db.query(
    `INSERT INTO pedido_items
       (pedido_id, producto_id, cantidad, precio_unitario)
     VALUES ($1, $2, $3, $4)`,
    [id, productoId, 2, 2500],
  );

  return String(id);
}

async function estadoGuardado(id: string): Promise<string> {
  const { rows } = await db.query<{ estado: string }>(
    'SELECT estado FROM pedidos WHERE id = $1',
    [Number(id)],
  );

  return rows[0].estado;
}

function cambiarEstado(
  id: string,
  estado: EstadoPedidoGql,
  rol?: Rol,
) {
  return ejecutar<{ cambiarEstadoPedido: PedidoDatos }>(
    servidor,
    CAMBIAR_ESTADO,
    { id, estado },
    contextoDe(rol),
  );
}

describe('Funcionalidad 6: cola de la barra', () => {
  beforeAll(async () => {
    await inicializarBase();

    const mesas = await db.query<{ id: number }>(
      'SELECT id FROM mesas WHERE numero = $1',
      [1],
    );

    const productos = await db.query<{ id: number }>(
      'SELECT id FROM productos WHERE activo = true ORDER BY id LIMIT 1',
    );

    mesaId = mesas.rows[0].id;
    productoId = productos.rows[0].id;

    servidor = crearServidor({ produccion: false });
    await servidor.start();
  });

  beforeEach(async () => {
    await db.query('DELETE FROM pedidos');
  });

  afterAll(async () => {
    await servidor.stop();
  });

  it.each(['barista', 'mozo', 'admin'] as const)(
    'CA-1: permite consultar la cola al rol %s y respeta paginación',
    async (rol) => {
      const primero = await crearPedido();
      const segundo = await crearPedido();
      await crearPedido('LISTO');

      const respuesta = await ejecutar<{
        pedidos: Array<{ id: string; estado: string }>;
      }>(
        servidor,
        COLA,
        { estado: 'PENDIENTE', limite: 1, offset: 1 },
        contextoDe(rol),
      );

      expect(respuesta.errors).toBeUndefined();
      expect(respuesta.data?.pedidos).toEqual([
        { id: primero, estado: 'PENDIENTE' },
      ]);

      expect(primero).not.toBe(segundo);
    },
  );

  it('CA-2: rechaza consultar la cola sin sesión o como cliente', async () => {
    const anonimo = await ejecutar(
      servidor,
      COLA,
      {},
      contextoDe(),
    );

    const cliente = await ejecutar(
      servidor,
      COLA,
      {},
      contextoDe('cliente'),
    );

    expect(anonimo.errors?.[0].extensions?.code)
      .toBe('UNAUTHENTICATED');

    expect(cliente.errors?.[0].extensions?.code)
      .toBe('FORBIDDEN');
  });

  it.each(['barista', 'admin'] as const)(
    'CA-3: %s puede completar todas las transiciones válidas',
    async (rol) => {
      const id = await crearPedido();

      const estados = [
        'EN_PREPARACION',
        'LISTO',
        'ENTREGADO',
      ] as const;

      for (const estado of estados) {
        const respuesta = await cambiarEstado(id, estado, rol);

        expect(respuesta.errors).toBeUndefined();
        expect(respuesta.data?.cambiarEstadoPedido).toEqual({
          id,
          estado,
          total: 5000,
          mesa: { numero: 1 },
          items: [{ cantidad: 2, subtotal: 5000 }],
        });

        expect(await estadoGuardado(id)).toBe(estado);
      }
    },
  );

  it('CA-4: permite cancelar únicamente desde PENDIENTE', async () => {
    const id = await crearPedido();

    const respuesta = await cambiarEstado(
      id,
      'CANCELADO',
      'barista',
    );

    expect(respuesta.errors).toBeUndefined();
    expect(await estadoGuardado(id)).toBe('CANCELADO');

    const posterior = await cambiarEstado(
      id,
      'EN_PREPARACION',
      'barista',
    );

    expect(posterior.errors?.[0].extensions?.code)
      .toBe('BAD_USER_INPUT');

    expect(await estadoGuardado(id)).toBe('CANCELADO');
  });

  const transicionesInvalidas: Array<
    [EstadoPedidoGql, EstadoPedidoGql]
  > = [
    ['PENDIENTE', 'PENDIENTE'],
    ['PENDIENTE', 'LISTO'],
    ['PENDIENTE', 'ENTREGADO'],
    ['EN_PREPARACION', 'PENDIENTE'],
    ['EN_PREPARACION', 'CANCELADO'],
    ['EN_PREPARACION', 'ENTREGADO'],
    ['LISTO', 'EN_PREPARACION'],
    ['LISTO', 'CANCELADO'],
    ['ENTREGADO', 'PENDIENTE'],
    ['ENTREGADO', 'CANCELADO'],
    ['CANCELADO', 'PENDIENTE'],
  ];

  it.each(transicionesInvalidas)(
    'CA-5: rechaza transición inválida de %s a %s',
    async (origen, destino) => {
      const id = await crearPedido(origen);

      const respuesta = await cambiarEstado(
        id,
        destino,
        'admin',
      );

      expect(respuesta.errors?.[0].extensions?.code)
        .toBe('BAD_USER_INPUT');

      expect(await estadoGuardado(id)).toBe(origen);
    },
  );

  it('CA-6: rechaza identificadores inválidos', async () => {
    for (const id of ['abc', '0', '-1']) {
      const respuesta = await cambiarEstado(
        id,
        'EN_PREPARACION',
        'admin',
      );

      expect(respuesta.errors?.[0].extensions?.code)
        .toBe('BAD_USER_INPUT');
    }
  });

  it('CA-6: devuelve NOT_FOUND si el pedido no existe', async () => {
    const respuesta = await cambiarEstado(
      '999999',
      'EN_PREPARACION',
      'admin',
    );

    expect(respuesta.errors?.[0].extensions?.code)
      .toBe('NOT_FOUND');
  });

  it.each(['cliente', 'mozo'] as const)(
    'CA-6: rechaza cambios de estado del rol %s',
    async (rol) => {
      const id = await crearPedido();

      const respuesta = await cambiarEstado(
        id,
        'EN_PREPARACION',
        rol,
      );

      expect(respuesta.errors?.[0].extensions?.code)
        .toBe('FORBIDDEN');

      expect(await estadoGuardado(id)).toBe('PENDIENTE');
    },
  );

  it('CA-6: rechaza cambios sin sesión', async () => {
    const id = await crearPedido();

    const respuesta = await cambiarEstado(
      id,
      'EN_PREPARACION',
    );

    expect(respuesta.errors?.[0].extensions?.code)
      .toBe('UNAUTHENTICATED');

    expect(await estadoGuardado(id)).toBe('PENDIENTE');
  });

  it('CA-7: evita transiciones concurrentes incompatibles', async () => {
    const id = await crearPedido('abierto');

    const resultados = await Promise.all([
      cambiarEstado(id, 'EN_PREPARACION', 'barista'),
      cambiarEstado(id, 'CANCELADO', 'admin'),
    ]);

    const exitosos = resultados.filter(
      (r) => !r.errors?.length,
    );

    const fallidos = resultados.filter(
      (r) => r.errors?.length,
    );

    expect(exitosos).toHaveLength(1);
    expect(fallidos).toHaveLength(1);

    expect(fallidos[0].errors?.[0].extensions?.code)
      .toBe('BAD_USER_INPUT');

    expect(await estadoGuardado(id))
      .toBe(exitosos[0].data?.cambiarEstadoPedido.estado);
  });
});
