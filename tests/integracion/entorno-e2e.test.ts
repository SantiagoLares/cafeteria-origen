import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import * as db from '../../src/db';
import { crearServidor } from '../../src/graphql/servidor';
import { inicializarBase } from '../../src/inicializar';
import { ejecutar } from '../helpers-graphql';

const RESETEAR = `
  mutation Resetear {
    resetear
  }
`;

const SEMBRAR = `
  mutation Sembrar {
    sembrar
  }
`;

const baseAislada = (
  db as typeof db & {
    esBaseDePruebaAislada: () => boolean;
  }
).esBaseDePruebaAislada;

async function cantidad(
  tabla:
    | 'pedidos'
    | 'pedido_items'
    | 'productos'
    | 'usuarios'
    | 'mesas'
    | 'comentarios',
): Promise<number> {
  const { rows } = await db.query<{ cantidad: number }>(
    `SELECT COUNT(*)::int AS cantidad FROM ${tabla}`,
  );

  return rows[0].cantidad;
}

describe('Entorno aislado para pruebas E2E', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.mocked(baseAislada).mockReturnValue(true);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('CA-11: resetea los datos de un recorrido anterior y siembra datos repetibles', async () => {
    const opciones = {
      produccion: false,
      pruebas: true,
    };

    const servidor = crearServidor(opciones);
    await servidor.start();

    try {
      await inicializarBase();

      const productosIniciales = await cantidad('productos');
      const usuariosIniciales = await cantidad('usuarios');
      const mesasIniciales = await cantidad('mesas');

      const { rows: productos } = await db.query<{ id: number }>(
        'SELECT id FROM productos ORDER BY id LIMIT 1',
      );

      const { rows: pedidos } = await db.query<{ id: number }>(
        `INSERT INTO pedidos (estado, total)
         VALUES ('PENDIENTE', 2500)
         RETURNING id`,
      );

      await db.query(
        `INSERT INTO pedido_items
          (pedido_id, producto_id, cantidad, precio_unitario)
         VALUES ($1, $2, $3, $4)`,
        [pedidos[0].id, productos[0].id, 1, 2500],
      );

      await db.query(
        `INSERT INTO comentarios (autor, texto, calificacion)
         VALUES ($1, $2, $3)`,
        ['Prueba', 'Comentario temporal', 5],
      );

      const reset = await ejecutar<{ resetear: boolean }>(
        servidor,
        RESETEAR,
      );

      expect(reset.errors).toBeUndefined();
      expect(reset.data?.resetear).toBe(true);

      expect(await cantidad('pedidos')).toBe(0);
      expect(await cantidad('pedido_items')).toBe(0);
      expect(await cantidad('comentarios')).toBe(0);
      expect(await cantidad('productos')).toBe(0);
      expect(await cantidad('usuarios')).toBe(0);
      expect(await cantidad('mesas')).toBe(0);

      // Sembrar dos veces no debe duplicar registros.
      for (let intento = 0; intento < 2; intento++) {
        const seed = await ejecutar<{ sembrar: boolean }>(
          servidor,
          SEMBRAR,
        );

        expect(seed.errors).toBeUndefined();
        expect(seed.data?.sembrar).toBe(true);
      }

      expect(await cantidad('productos'))
        .toBe(productosIniciales);

      expect(await cantidad('usuarios'))
        .toBe(usuariosIniciales);

      expect(await cantidad('mesas'))
        .toBe(mesasIniciales);

      expect(await cantidad('pedidos')).toBe(0);

      const { rows: baristas } = await db.query(
        "SELECT id FROM usuarios WHERE rol = 'barista'",
      );

      expect(baristas.length).toBeGreaterThan(0);
    } finally {
      await servidor.stop();
    }
  }, 15000);

  it.each([
    {
      entorno: 'development',
      produccion: false,
      pruebas: true,
      aislada: true,
    },
    {
      entorno: 'production',
      produccion: true,
      pruebas: true,
      aislada: true,
    },
    {
      entorno: 'test',
      produccion: false,
      pruebas: true,
      aislada: false,
    },
    {
      entorno: 'test',
      produccion: false,
      pruebas: false,
      aislada: true,
    },
  ])(
    'CA-12: no expone mutaciones destructivas con $entorno, pruebas=$pruebas, aislada=$aislada',
    async ({ entorno, produccion, pruebas, aislada }) => {
      vi.stubEnv('NODE_ENV', entorno);
      vi.mocked(baseAislada).mockReturnValue(aislada);

      const opciones = {
        produccion,
        pruebas,
      };

      const servidor = crearServidor(opciones);
      await servidor.start();

      try {
        vi.mocked(db.query).mockClear();

        for (const operacion of [RESETEAR, SEMBRAR]) {
          const respuesta = await ejecutar(
            servidor,
            operacion,
          );

          expect(respuesta.errors?.[0].extensions?.code)
            .toBe('GRAPHQL_VALIDATION_FAILED');
        }

        expect(db.query).not.toHaveBeenCalled();
      } finally {
        await servidor.stop();
      }
    },
  );
});