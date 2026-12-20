
import type { ApolloServer } from '@apollo/server';
import { getIntrospectionQuery } from 'graphql';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as db from '../../src/db';
import type { Contexto } from '../../src/graphql/contexto';
import { crearServidor } from '../../src/graphql/servidor';
import { inicializarBase } from '../../src/inicializar';
import { contextoDe, ejecutar } from '../helpers-graphql';

let servidor: ApolloServer<Contexto>;
let pedidoId: string;

const PROFUNDIDAD_6 = `
  query ProfundidadPermitida($id: ID!) {
    pedido(id: $id) {
      mesa {
        pedidos(limite: 1) {
          mesa {
            pedidos(limite: 1) {
              id
            }
          }
        }
      }
    }
  }
`;

const PROFUNDIDAD_7 = `
  query ProfundidadExcedida($id: ID!) {
    pedido(id: $id) {
      mesa {
        pedidos(limite: 1) {
          mesa {
            pedidos(limite: 1) {
              mesa {
                numero
              }
            }
          }
        }
      }
    }
  }
`;

describe('Falla 27: límite de profundidad GraphQL', () => {
  beforeAll(async () => {
    await inicializarBase();

    const mesas = await db.query<{ id: number }>(
      'SELECT id FROM mesas WHERE numero = $1',
      [1],
    );

    const pedidos = await db.query<{ id: number }>(
      `INSERT INTO pedidos (mesa_id, estado, total)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [mesas.rows[0].id, 'PENDIENTE', 2500],
    );

    pedidoId = String(pedidos.rows[0].id);

    servidor = crearServidor({ produccion: false });
    await servidor.start();
  });

  afterAll(async () => {
    await servidor.stop();
  });

  it('CA-1: permite exactamente seis niveles', async () => {
    const respuesta = await ejecutar(
      servidor,
      PROFUNDIDAD_6,
      { id: pedidoId },
      contextoDe('barista'),
    );

    expect(respuesta.errors).toBeUndefined();
    expect(respuesta.data).toBeDefined();
  });

  it('CA-2: rechaza siete niveles antes de consultar la base', async () => {
    vi.mocked(db.query).mockClear();

    const respuesta = await ejecutar(
      servidor,
      PROFUNDIDAD_7,
      { id: pedidoId },
      contextoDe('barista'),
    );

    expect(respuesta.errors?.[0].extensions?.code)
      .toBe('TOO_MANY_REQUESTS');

    expect(db.query).not.toHaveBeenCalled();
  });

  it('CA-3: controla la profundidad dentro de fragmentos nombrados', async () => {
    const consulta = `
      query ProfundidadFragmento($id: ID!) {
        pedido(id: $id) {
          mesa {
            ...PedidosMesa
          }
        }
      }

      fragment PedidosMesa on Mesa {
        pedidos(limite: 1) {
          mesa {
            pedidos(limite: 1) {
              mesa {
                numero
              }
            }
          }
        }
      }
    `;

    const respuesta = await ejecutar(
      servidor,
      consulta,
      { id: pedidoId },
      contextoDe('barista'),
    );

    expect(respuesta.errors?.[0].extensions?.code)
      .toBe('TOO_MANY_REQUESTS');
  });

  it('CA-3: los alias y fragmentos inline no evitan el límite', async () => {
    const consulta = `
      query ProfundidadAlias($id: ID!) {
        resultado: pedido(id: $id) {
          mesa {
            ... on Mesa {
              cola: pedidos(limite: 1) {
                mesa {
                  lista: pedidos(limite: 1) {
                    mesa {
                      numero
                    }
                  }
                }
              }
            }
          }
        }
      }
    `;

    const respuesta = await ejecutar(
      servidor,
      consulta,
      { id: pedidoId },
      contextoDe('barista'),
    );

    expect(respuesta.errors?.[0].extensions?.code)
      .toBe('TOO_MANY_REQUESTS');
  });

  it('CA-4: rechaza fragmentos cíclicos', async () => {
    const consulta = `
      query FragmentoCiclico($id: ID!) {
        pedido(id: $id) {
          ...Ciclo
        }
      }

      fragment Ciclo on Pedido {
        id
        ...Ciclo
      }
    `;

    vi.mocked(db.query).mockClear();

    const respuesta = await ejecutar(
      servidor,
      consulta,
      { id: pedidoId },
      contextoDe('barista'),
    );

    expect(respuesta.errors).toBeDefined();
    expect(db.query).not.toHaveBeenCalled();
  });

  it('CA-4: una rama profunda rechaza toda la operación', async () => {
    const consulta = `
      query Ramas($id: ID!) {
        pedido(id: $id) {
          id
          estado
          mesa {
            pedidos(limite: 1) {
              mesa {
                pedidos(limite: 1) {
                  mesa {
                    numero
                  }
                }
              }
            }
          }
        }
      }
    `;

    const respuesta = await ejecutar(
      servidor,
      consulta,
      { id: pedidoId },
      contextoDe('barista'),
    );

    expect(respuesta.errors?.[0].extensions?.code)
      .toBe('TOO_MANY_REQUESTS');
  });

  it('CA-5: conserva la introspección habilitada en desarrollo', async () => {
    const respuesta = await ejecutar(
      servidor,
      getIntrospectionQuery(),
      {},
      contextoDe(),
    );

    expect(respuesta.errors).toBeUndefined();
    expect(respuesta.data).toBeDefined();
  });
});
