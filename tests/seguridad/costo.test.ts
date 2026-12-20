import type { ApolloServer } from '@apollo/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as db from '../../src/db';
import type { Contexto } from '../../src/graphql/contexto';
import { crearServidor } from '../../src/graphql/servidor';
import { inicializarBase } from '../../src/inicializar';
import { contextoDe, ejecutar } from '../helpers-graphql';

interface MesaFila {
  id: number;
  numero: number;
}

interface ProductoResumen {
  id: string;
  nombre: string;
  precio: number;
}

interface ProductoCatalogo extends ProductoResumen {
  tipo: string;
  descripcion: string | null;
  tamanio: string | null;
  gramosCafe: number | null;
  variedad: { nombre: string; descripcion: string } | null;
}

interface PedidoResumen {
  id: string;
  estado: string;
  mesa?: { id: string; numero: number } | null;
}

interface PedidoCompleto {
  id: string;
  estado: string;
  total: number;
  creadoEn: string;
  mesa: { id: string; numero: number } | null;
  items: Array<{
    cantidad: number;
    subtotal: number;
    producto: ProductoResumen;
  }>;
}

interface MesaPedidosRespuesta {
  pedido: {
    mesa: {
      pedidos: PedidoResumen[];
    } | null;
  } | null;
}

const MENSAJE_ZOD_O_GQL_EN_INGLES =
  /Too small|Too big|Invalid input|Expected|Unknown argument|Cannot return null/i;

const CREAR_PEDIDO = `
  mutation CrearPedido($input: NuevoPedidoInput!) {
    crearPedido(input: $input) {
      id
    }
  }`;

const CATALOGO_HABITUAL = `
  query CatalogoHabitual {
    productos {
      id
      tipo
      nombre
      descripcion
      tamanio
      gramosCafe
      precio
      variedad {
        nombre
        descripcion
      }
    }
  }`;

const PEDIDO_HABITUAL = `
  query PedidoHabitual($id: ID!) {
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

const CONSULTA_ANIDADA_COSTOSA = `
  query ConsultaAnidadaCostosa {
    pedidos {
      mesa {
        pedidos {
          items {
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

const CONSULTA_COSTOSA_FRAGMENTO_NOMBRADO = `
  fragment DetalleProducto on Producto {
    id
    nombre
    precio
  }

  fragment ItemsConProducto on Pedido {
    items {
      producto {
        ...DetalleProducto
      }
    }
  }

  fragment MesaConPedidos on Mesa {
    pedidos {
      ...ItemsConProducto
    }
  }

  query CostosaConFragmentoNombrado {
    pedidos {
      mesa {
        ...MesaConPedidos
      }
    }
  }`;

const CONSULTA_COSTOSA_FRAGMENTO_INLINE = `
  query CostosaConFragmentoInline {
    pedidos {
      ... on Pedido {
        mesa {
          ... on Mesa {
            pedidos {
              ... on Pedido {
                items {
                  ... on ItemPedido {
                    producto {
                      ... on Producto {
                        id
                        nombre
                        precio
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }`;

const PEDIDOS_ANIDADOS_ACOTADOS = `
  query PedidosAnidadosAcotados {
    pedidos(limite: 5) {
      id
      mesa {
        id
        numero
        pedidos(limite: 5) {
          id
          estado
          total
        }
      }
    }
  }`;

const PEDIDOS_ANIDADOS_EXCEDIDOS = `
  query PedidosAnidadosExcedidos {
    pedidos(limite: 50) {
      id
      mesa {
        id
        numero
        pedidos(limite: 50) {
          id
          estado
          total
        }
      }
    }
  }`;

const PRODUCTOS_SIN_PAGINACION = `
  query ProductosSinPaginacion {
    productos {
      id
      nombre
      precio
    }
  }`;

const PRODUCTOS_PAGINADOS = `
  query ProductosPaginados($limite: Int, $offset: Int) {
    productos(limite: $limite, offset: $offset) {
      id
      nombre
      precio
    }
  }`;

const MESA_PEDIDOS_SIN_PAGINACION = `
  query MesaPedidosSinPaginacion($id: ID!) {
    pedido(id: $id) {
      mesa {
        pedidos {
          id
          estado
        }
      }
    }
  }`;

const MESA_PEDIDOS_PAGINADOS = `
  query MesaPedidosPaginados($id: ID!, $estado: EstadoPedido, $limite: Int, $offset: Int) {
    pedido(id: $id) {
      mesa {
        pedidos(estado: $estado, limite: $limite, offset: $offset) {
          id
          estado
        }
      }
    }
  }`;

const PEDIDOS_SIN_PAGINACION = `
  query PedidosSinPaginacion($mesaId: Int, $estado: EstadoPedido) {
    pedidos(mesaId: $mesaId, estado: $estado) {
      id
      estado
      mesa {
        id
        numero
      }
    }
  }`;

const PEDIDOS_PAGINADOS = `
  query PedidosPaginados($mesaId: Int, $estado: EstadoPedido, $limite: Int, $offset: Int) {
    pedidos(mesaId: $mesaId, estado: $estado, limite: $limite, offset: $offset) {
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
let pedidoBaseId = '';

async function buscarMesa(numero: number): Promise<MesaFila> {
  const { rows } = await db.query<MesaFila>(
    'SELECT id, numero FROM mesas WHERE numero = $1',
    [numero],
  );
  expect(rows[0]).toBeDefined();
  return rows[0];
}

async function crearPedidoPrueba(mesaId: number | null): Promise<string> {
  const r = await ejecutar<{ crearPedido: { id: string } }>(
    servidor,
    CREAR_PEDIDO,
    {
      input: {
        mesaId,
        items: [{ productoId: productosIds[0], cantidad: 1 }],
      },
    },
    contextoDe(),
  );
  expect(r.errors).toBeUndefined();
  const id = r.data?.crearPedido.id;
  expect(id).toBeDefined();
  return id as string;
}

describe('Falla 28: límite de costo y paginación opcional en consultas', () => {
  beforeAll(async () => {
    await inicializarBase();
    servidor = crearServidor({ produccion: false });
    await servidor.start();

    const { rows } = await db.query<{ id: number }>(
      'SELECT id FROM productos WHERE activo = true ORDER BY id LIMIT 3',
    );
    productosIds = rows.map((p) => String(p.id));

    const mesa1 = await buscarMesa(1);
    pedidoBaseId = await crearPedidoPrueba(mesa1.id);
  });

  afterAll(async () => {
    await servidor.stop();
  });

  describe('Límite de costo por operación', () => {
    it('CA-1: una consulta legítima dentro del presupuesto se ejecuta normalmente', async () => {
      const catalogo = await ejecutar<{ productos: ProductoCatalogo[] }>(
        servidor,
        CATALOGO_HABITUAL,
        {},
        contextoDe(),
      );
      expect(catalogo.errors).toBeUndefined();
      expect(catalogo.data?.productos).toHaveLength(20);

      const pedido = await ejecutar<{ pedido: PedidoCompleto | null }>(
        servidor,
        PEDIDO_HABITUAL,
        { id: pedidoBaseId },
        contextoDe(),
      );
      expect(pedido.errors).toBeUndefined();
      expect(pedido.data?.pedido?.id).toBe(pedidoBaseId);
      expect(pedido.data?.pedido?.mesa?.numero).toBe(1);
      expect(pedido.data?.pedido?.items).toHaveLength(1);
    });

    it('CA-2: una consulta costosa con listas anidadas se rechaza antes de consultar la base', async () => {
      const queryMock = vi.mocked(db.query);
      queryMock.mockClear();

      const r = await ejecutar(
        servidor,
        CONSULTA_ANIDADA_COSTOSA,
        {},
        contextoDe('admin'),
      );

      expect(r.errors?.[0].extensions?.code).toBe('TOO_MANY_REQUESTS');
      expect(r.errors?.[0].message).toBeTruthy();
      expect(r.errors?.[0].message).toMatch(/costo/i);
      expect(r.data).toBeUndefined();
      expect(queryMock.mock.calls).toHaveLength(0);
    });

    it('CA-3: el costo dentro de fragmentos también se contabiliza', async () => {
      const queryMock = vi.mocked(db.query);

      for (const consulta of [
        CONSULTA_COSTOSA_FRAGMENTO_NOMBRADO,
        CONSULTA_COSTOSA_FRAGMENTO_INLINE,
      ]) {
        queryMock.mockClear();
        const r = await ejecutar(servidor, consulta, {}, contextoDe('admin'));

        expect(r.errors?.[0].extensions?.code).toBe('TOO_MANY_REQUESTS');
        expect(r.errors?.[0].message).toBeTruthy();
        expect(r.errors?.[0].message).toMatch(/costo/i);
        expect(r.data).toBeUndefined();
        expect(queryMock.mock.calls).toHaveLength(0);
      }
    });

    it('CA-4: limite incide en el costo estimado de la operación', async () => {
      const acotada = await ejecutar<{ pedidos: PedidoResumen[] }>(
        servidor,
        PEDIDOS_ANIDADOS_ACOTADOS,
        {},
        contextoDe('barista'),
      );
      expect(acotada.errors).toBeUndefined();
      expect(Array.isArray(acotada.data?.pedidos)).toBe(true);

      const queryMock = vi.mocked(db.query);
      queryMock.mockClear();

      const excedida = await ejecutar(
        servidor,
        PEDIDOS_ANIDADOS_EXCEDIDOS,
        {},
        contextoDe('barista'),
      );
      expect(excedida.errors?.[0].extensions?.code).toBe('TOO_MANY_REQUESTS');
      expect(excedida.errors?.[0].message).toBeTruthy();
      expect(excedida.errors?.[0].message).toMatch(/costo/i);
      expect(excedida.data).toBeUndefined();
      expect(queryMock.mock.calls).toHaveLength(0);
    });
  });

  describe('Paginación opcional en listas', () => {
    it('CA-5: productos sin paginación mantiene el comportamiento actual', async () => {
      const r = await ejecutar<{ productos: ProductoResumen[] }>(
        servidor,
        PRODUCTOS_SIN_PAGINACION,
        {},
        contextoDe(),
      );

      expect(r.errors).toBeUndefined();
      expect(r.data?.productos).toHaveLength(20);
    });

    it('CA-6: productos pagina con limite y offset', async () => {
      const todos = await ejecutar<{ productos: ProductoResumen[] }>(
        servidor,
        PRODUCTOS_SIN_PAGINACION,
        {},
        contextoDe(),
      );
      expect(todos.errors).toBeUndefined();

      const pagina1 = await ejecutar<{ productos: ProductoResumen[] }>(
        servidor,
        PRODUCTOS_PAGINADOS,
        { limite: 5, offset: 0 },
        contextoDe(),
      );
      const pagina2 = await ejecutar<{ productos: ProductoResumen[] }>(
        servidor,
        PRODUCTOS_PAGINADOS,
        { limite: 5, offset: 5 },
        contextoDe(),
      );

      expect(pagina1.errors).toBeUndefined();
      expect(pagina2.errors).toBeUndefined();
      expect(pagina1.data?.productos).toHaveLength(5);
      expect(pagina2.data?.productos).toHaveLength(5);

      const ids1 = (pagina1.data?.productos ?? []).map((p) => p.id);
      const ids2 = (pagina2.data?.productos ?? []).map((p) => p.id);
      const idsTodos = (todos.data?.productos ?? []).map((p) => p.id);

      expect(new Set([...ids1, ...ids2]).size).toBe(10);
      expect(ids1).toEqual(idsTodos.slice(0, 5));
      expect(ids2).toEqual(idsTodos.slice(5, 10));
    });

    it('CA-7: productos rechaza limite u offset fuera de rango', async () => {
      const casosInvalidos: Array<Record<string, number>> = [
        { limite: 0 },
        { limite: -1 },
        { limite: 51 },
        { offset: -1 },
      ];

      for (const variables of casosInvalidos) {
        const r = await ejecutar<{ productos: ProductoResumen[] }>(
          servidor,
          PRODUCTOS_PAGINADOS,
          variables,
          contextoDe(),
        );

        expect(r.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
        expect(r.errors?.[0].message).toBeTruthy();
        expect(r.errors?.[0].message).not.toMatch(MENSAJE_ZOD_O_GQL_EN_INGLES);
      }
    });

    it('CA-8: Mesa.pedidos pagina respetando el filtro opcional de estado', async () => {
      const mesa7 = await buscarMesa(7);
      const idsCreados: string[] = [];

      for (let i = 0; i < 6; i += 1) {
        idsCreados.push(await crearPedidoPrueba(mesa7.id));
      }

      const sinPaginacion = await ejecutar<MesaPedidosRespuesta>(
        servidor,
        MESA_PEDIDOS_SIN_PAGINACION,
        { id: idsCreados[0] },
        contextoDe('barista'),
      );
      expect(sinPaginacion.errors).toBeUndefined();
      const todos = sinPaginacion.data?.pedido?.mesa?.pedidos ?? [];
      expect(todos).toHaveLength(6);

      const segundaPagina = await ejecutar<MesaPedidosRespuesta>(
        servidor,
        MESA_PEDIDOS_PAGINADOS,
        { id: idsCreados[0], estado: 'PENDIENTE', limite: 2, offset: 2 },
        contextoDe('barista'),
      );
      expect(segundaPagina.errors).toBeUndefined();
      const pagina = segundaPagina.data?.pedido?.mesa?.pedidos ?? [];
      expect(pagina).toHaveLength(2);
      expect(pagina).toEqual(todos.slice(2, 4));
      expect(pagina.every((p) => p.estado === 'PENDIENTE')).toBe(true);

      const otroEstado = await ejecutar<MesaPedidosRespuesta>(
        servidor,
        MESA_PEDIDOS_PAGINADOS,
        { id: idsCreados[0], estado: 'LISTO', limite: 2, offset: 0 },
        contextoDe('barista'),
      );
      expect(otroEstado.errors).toBeUndefined();
      expect(otroEstado.data?.pedido?.mesa?.pedidos).toEqual([]);
    });

    it('CA-9: Mesa.pedidos rechaza limite u offset fuera de rango', async () => {
      const casosInvalidos: Array<Record<string, number>> = [
        { limite: 0 },
        { limite: -1 },
        { limite: 51 },
        { offset: -1 },
      ];

      for (const paginacion of casosInvalidos) {
        const r = await ejecutar<MesaPedidosRespuesta>(
          servidor,
          MESA_PEDIDOS_PAGINADOS,
          { id: pedidoBaseId, ...paginacion },
          contextoDe('barista'),
        );

        expect(r.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
        expect(r.errors?.[0].message).toBeTruthy();
        expect(r.errors?.[0].message).not.toMatch(MENSAJE_ZOD_O_GQL_EN_INGLES);
      }
    });

    it('CA-10: pedidos pagina respetando los filtros opcionales', async () => {
      const mesa8 = await buscarMesa(8);
      const mesa9 = await buscarMesa(9);

      for (let i = 0; i < 6; i += 1) {
        await crearPedidoPrueba(mesa8.id);
      }
      const pedidoListoId = await crearPedidoPrueba(mesa9.id);
      await db.query('UPDATE pedidos SET estado = $1 WHERE id = $2', [
        'LISTO',
        Number(pedidoListoId),
      ]);

      const pagina1 = await ejecutar<{ pedidos: PedidoResumen[] }>(
        servidor,
        PEDIDOS_PAGINADOS,
        { limite: 3, offset: 0 },
        contextoDe('barista'),
      );
      const pagina2 = await ejecutar<{ pedidos: PedidoResumen[] }>(
        servidor,
        PEDIDOS_PAGINADOS,
        { limite: 3, offset: 3 },
        contextoDe('barista'),
      );

      expect(pagina1.errors).toBeUndefined();
      expect(pagina2.errors).toBeUndefined();
      expect(pagina1.data?.pedidos).toHaveLength(3);
      expect(pagina2.data?.pedidos).toHaveLength(3);

      const ids1 = (pagina1.data?.pedidos ?? []).map((p) => p.id);
      const ids2 = (pagina2.data?.pedidos ?? []).map((p) => p.id);
      expect(new Set([...ids1, ...ids2]).size).toBe(6);

      const sinPaginacion = await ejecutar<{ pedidos: PedidoResumen[] }>(
        servidor,
        PEDIDOS_SIN_PAGINACION,
        {},
        contextoDe('mozo'),
      );
      expect(sinPaginacion.errors).toBeUndefined();
      const todos = sinPaginacion.data?.pedidos ?? [];
      expect(todos.length).toBeGreaterThanOrEqual(6);
      expect(todos.length).toBeLessThanOrEqual(50);
      expect(todos.slice(0, 6).map((p) => p.id)).toEqual([...ids1, ...ids2]);

      const todosMesa8 = await ejecutar<{ pedidos: PedidoResumen[] }>(
        servidor,
        PEDIDOS_SIN_PAGINACION,
        { mesaId: mesa8.id, estado: 'PENDIENTE' },
        contextoDe('admin'),
      );
      expect(todosMesa8.errors).toBeUndefined();
      expect(todosMesa8.data?.pedidos).toHaveLength(6);

      const filtradosPaginados = await ejecutar<{ pedidos: PedidoResumen[] }>(
        servidor,
        PEDIDOS_PAGINADOS,
        { mesaId: mesa8.id, estado: 'PENDIENTE', limite: 2, offset: 2 },
        contextoDe('admin'),
      );
      expect(filtradosPaginados.errors).toBeUndefined();
      const listaFiltrada = filtradosPaginados.data?.pedidos ?? [];
      expect(listaFiltrada).toHaveLength(2);
      expect(listaFiltrada.map((p) => p.id)).toEqual(
        (todosMesa8.data?.pedidos ?? []).slice(2, 4).map((p) => p.id),
      );
      expect(
        listaFiltrada.every(
          (p) => p.estado === 'PENDIENTE' && p.mesa?.id === String(mesa8.id),
        ),
      ).toBe(true);

      const idsExtra: number[] = [];
      try {
        for (let i = 0; i < 55; i += 1) {
          const { rows } = await db.query<{ id: number }>(
            'INSERT INTO pedidos (total) VALUES ($1) RETURNING id',
            [0],
          );
          idsExtra.push(rows[0].id);
        }

        const topePorDefecto = await ejecutar<{ pedidos: PedidoResumen[] }>(
          servidor,
          PEDIDOS_SIN_PAGINACION,
          {},
          contextoDe('admin'),
        );
        expect(topePorDefecto.errors).toBeUndefined();
        expect(topePorDefecto.data?.pedidos).toHaveLength(50);
      } finally {
        if (idsExtra.length > 0) {
          await db.query('DELETE FROM pedidos WHERE id = ANY($1::int[])', [idsExtra]);
        }
      }
    });

    it('CA-11: pedidos rechaza limite u offset fuera de rango', async () => {
      const casosInvalidos: Array<Record<string, number>> = [
        { limite: 0 },
        { limite: -5 },
        { limite: 51 },
        { offset: -1 },
      ];

      for (const variables of casosInvalidos) {
        const r = await ejecutar<{ pedidos: PedidoResumen[] }>(
          servidor,
          PEDIDOS_PAGINADOS,
          variables,
          contextoDe('barista'),
        );

        expect(r.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
        expect(r.errors?.[0].message).toBeTruthy();
        expect(r.errors?.[0].message).not.toMatch(MENSAJE_ZOD_O_GQL_EN_INGLES);
      }
    });
  });
});
