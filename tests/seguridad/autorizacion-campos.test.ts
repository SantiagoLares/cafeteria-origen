
import type { ApolloServer } from '@apollo/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as db from '../../src/db';
import type { Contexto } from '../../src/graphql/contexto';
import { crearServidor } from '../../src/graphql/servidor';
import { inicializarBase } from '../../src/inicializar';
import { contextoDe, ejecutar } from '../helpers-graphql';

const PEDIDOS_MESA = `
  query PedidosMesa($id: ID!) {
    pedido(id: $id) {
      id
      mesa {
        numero
        pedidos(estado: PENDIENTE, limite: 1, offset: 1) {
          id
          estado
        }
      }
    }
  }
`;

const PEDIDOS_ALIAS = `
  query PedidosAlias($id: ID!) {
    pedido(id: $id) {
      mesa {
        lista: pedidos(limite: 2) {
          id
        }
      }
    }
  }
`;

const PEDIDOS_FRAGMENTO = `
  query PedidosFragmento($id: ID!) {
    pedido(id: $id) {
      mesa {
        ...DetalleMesa
      }
    }
  }

  fragment DetalleMesa on Mesa {
    pedidos(limite: 2) {
      id
    }
  }
`;

const PEDIDO_PUBLICO = `
  query PedidoPublico($id: ID!) {
    pedido(id: $id) {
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
      }
    }
  }
`;

interface RespuestaMesa {
  pedido: {
    id: string;
    mesa: {
      numero: number;
      pedidos: Array<{
        id: string;
        estado: string;
      }>;
    } | null;
  } | null;
}

let servidor: ApolloServer<Contexto>;
let pedidoId: string;

describe('Falla 30: autorización por campo', () => {
  beforeAll(async () => {
    await inicializarBase();

    const mesas = await db.query<{ id: number }>(
      'SELECT id FROM mesas WHERE numero = $1',
      [1],
    );

    const mesaId = mesas.rows[0].id;

    const primero = await db.query<{ id: number }>(
      `INSERT INTO pedidos (mesa_id, estado, total)
       VALUES ($1, $2, $3) RETURNING id`,
      [mesaId, 'PENDIENTE', 2500],
    );

    pedidoId = String(primero.rows[0].id);

    await db.query(
      `INSERT INTO pedidos (mesa_id, estado, total)
       VALUES ($1, $2, $3), ($1, $4, $5)`,
      [mesaId, 'PENDIENTE', 5000, 'LISTO', 7500],
    );

    servidor = crearServidor({ produccion: false });
    await servidor.start();
  });

  afterAll(async () => {
    await servidor.stop();
  });

  it('CA-1: un anónimo no puede consultar otros pedidos de la mesa', async () => {
    const contexto = contextoDe();

    const loader = vi.spyOn(
      contexto.loaders.pedidosPorMesaId,
      'load',
    );

    const respuesta = await ejecutar<RespuestaMesa>(
      servidor,
      PEDIDOS_MESA,
      { id: pedidoId },
      contexto,
    );

    expect(respuesta.errors?.[0].extensions?.code)
      .toBe('UNAUTHENTICATED');

    expect(respuesta.data?.pedido?.mesa ?? null)
      .toBeNull();

    expect(loader).not.toHaveBeenCalled();
  });

  it.each([
    ['campo directo', PEDIDOS_MESA],
    ['alias', PEDIDOS_ALIAS],
    ['fragmento', PEDIDOS_FRAGMENTO],
  ])(
    'CA-2: un cliente no puede acceder mediante %s',
    async (_nombre, consulta) => {
      const contexto = contextoDe('cliente');

      const loader = vi.spyOn(
        contexto.loaders.pedidosPorMesaId,
        'load',
      );

      const respuesta = await ejecutar(
        servidor,
        consulta,
        { id: pedidoId },
        contexto,
      );

      expect(respuesta.errors?.[0].extensions?.code)
        .toBe('FORBIDDEN');

      expect(loader).not.toHaveBeenCalled();
    },
  );

  it.each(['barista', 'mozo', 'admin'] as const)(
    'CA-3: permite consultar pedidos de la mesa al rol %s',
    async (rol) => {
      const respuesta = await ejecutar<RespuestaMesa>(
        servidor,
        PEDIDOS_MESA,
        { id: pedidoId },
        contextoDe(rol),
      );

      expect(respuesta.errors).toBeUndefined();

      expect(respuesta.data?.pedido?.mesa?.pedidos)
        .toEqual([
          {
            id: pedidoId,
            estado: 'PENDIENTE',
          },
        ]);
    },
  );

  it('CA-4: mantiene disponible el seguimiento público', async () => {
    const respuesta = await ejecutar<{
      pedido: {
        id: string;
        estado: string;
        total: number;
      };
    }>(
      servidor,
      PEDIDO_PUBLICO,
      { id: pedidoId },
      contextoDe(),
    );

    expect(respuesta.errors).toBeUndefined();
    expect(respuesta.data?.pedido.id).toBe(pedidoId);
    expect(respuesta.data?.pedido.estado).toBe('PENDIENTE');
    expect(respuesta.data?.pedido.total).toBe(2500);
  });

  it('CA-5: una consulta autorizada no concede acceso a otra petición anónima', async () => {
    const autorizada = await ejecutar(
      servidor,
      PEDIDOS_MESA,
      { id: pedidoId },
      contextoDe('barista'),
    );

    expect(autorizada.errors).toBeUndefined();

    const anonima = await ejecutar(
      servidor,
      PEDIDOS_MESA,
      { id: pedidoId },
      contextoDe(),
    );

    expect(anonima.errors?.[0].extensions?.code)
      .toBe('UNAUTHENTICATED');
  });
});
