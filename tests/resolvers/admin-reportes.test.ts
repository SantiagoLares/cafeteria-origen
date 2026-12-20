import { inspect } from 'node:util';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as db from '../../src/db';
import { crearServidor } from '../../src/graphql/servidor';
import { contextoDe, ejecutar } from '../helpers-graphql';

const detalle = `query Ventas($origen: String!, $limite: Int, $offset: Int) {
  ventasPorVariedad(origen: $origen, limite: $limite, offset: $offset) {
    origen nombre unidades total
  }
}`;
const agregado = `query Origenes($desde: String, $hasta: String) {
  reportePorOrigen(desde: $desde, hasta: $hasta) { origen unidades facturado }
}`;

const reportes = [
  {
    campo: 'facturacion', consulta: 'query Facturacion { facturacion { facturado pedidos } }',
    variables: {}, vacio: { facturado: 0, pedidos: 0 },
  },
  {
    campo: 'cantidadVendidaPorTipo',
    consulta: 'query Cantidades { cantidadVendidaPorTipo { tipo unidades } }',
    variables: {}, vacio: [],
  },
  {
    campo: 'productoMasVendido',
    consulta: 'query MasVendido { productoMasVendido { id nombre tipo unidades } }',
    variables: {}, vacio: null,
  },
  {
    campo: 'ticketPromedio', consulta: 'query Ticket { ticketPromedio { promedio } }',
    variables: {}, vacio: { promedio: 0 },
  },
  {
    campo: 'ventasPorVariedad', consulta: detalle, variables: { origen: 'Brasil' }, vacio: [],
  },
  {
    campo: 'reportePorOrigen', consulta: agregado, variables: {}, vacio: [],
  },
] as const;

let servidor: ReturnType<typeof crearServidor>;
const sql = vi.mocked(db.query);

beforeAll(async () => {
  servidor = crearServidor({ produccion: false });
  await servidor.start();
});

beforeEach(async () => {
  await db.query('TRUNCATE pedido_items, pedidos, productos');
  await db.query(`INSERT INTO productos (id, nombre, tipo, variedad, precio_base) VALUES
    (20, 'Zulu', 'espresso', 'Brasil', 50),
    (10, 'Filtro', 'filtrado', 'Colombia', 201),
    (30, 'Alba', 'espresso', 'Brasil', 20),
    (40, 'Torta', 'pasteleria', NULL, 40)`);
  sql.mockClear();
});

afterEach(() => {
  sql.mockReset();
  vi.restoreAllMocks();
});
afterAll(async () => { await servidor.stop(); });

// El 1 y 2 de marzo en Buenos Aires abarcan [01T03:00Z, 03T03:00Z).
async function cargarVentas(cantidad = 6) {
  const ventas = [
    ['PENDIENTE', '2026-03-01T02:59:59.999Z', 20, 2, 50],
    ['CANCELADO', '2026-03-01T03:00:00Z', 10, 1, 201],
    ['EN_PREPARACION', '2026-03-01T22:00:00Z', 30, 3, 20],
    ['LISTO', '2026-03-03T02:59:59.999Z', 20, 1, 90],
    ['ENTREGADO', '2026-03-02T15:00:00Z', 40, 1, 40],
    ['CANCELADO', '2026-03-03T03:00:00Z', 30, 2, 10],
  ] as const;
  for (const [i, [estado, fecha, producto, unidades, precio]] of ventas.slice(0, cantidad).entries()) {
    await db.query('INSERT INTO pedidos (id, estado, creado_en, total) VALUES ($1,$2,$3,$4)',
      [i + 1, estado, fecha, unidades * precio]);
    await db.query(`INSERT INTO pedido_items (pedido_id, producto_id, cantidad, precio_unitario)
      VALUES ($1,$2,$3,$4)`, [i + 1, producto, unidades, precio]);
  }
  await db.query('UPDATE productos SET precio_base = $1', [9999]);
  sql.mockClear();
}

async function consultar(consulta: string, variables: Record<string, unknown> = {}) {
  const r = await ejecutar(servidor, consulta, variables, contextoDe('admin'));
  expect(r.errors).toBeUndefined();
  return r.data;
}

async function entradaInvalida(consulta: string, variables: Record<string, unknown>) {
  const r = await ejecutar(servidor, consulta, variables, contextoDe('admin'));
  expect(r.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
  expect(r.data).toBeNull();
  expect(sql).not.toHaveBeenCalled();
}

describe.each(reportes)('$campo', ({ campo, consulta, variables, vacio }) => {
  it.each([undefined, 'cliente', 'mozo', 'barista'] as const)(
    'CA-1: bloquea el acceso de %s antes de consultar ventas',
    async rol => {
      const conAlias = consulta.replace(campo, 'informe: ' + campo);
      const r = await ejecutar(servidor, conAlias, variables, contextoDe(rol));
      expect(r.errors?.[0]).toMatchObject({
        path: ['informe'], extensions: { code: rol ? 'FORBIDDEN' : 'UNAUTHENTICATED' },
      });
      expect(r.data?.informe == null).toBe(true);
      expect(sql).not.toHaveBeenCalled();
    },
  );

  it('CA-2: devuelve un error seguro ante un fallo real de acceso a datos', async () => {
    const registro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    sql.mockRejectedValueOnce(new Error('SELECT password FROM usuarios secreto_interno'));
    const r = await ejecutar(servidor, consulta, variables, contextoDe('admin'));
    expect(r.errors?.[0]?.extensions).toEqual({ code: 'INTERNAL_SERVER_ERROR' });
    expect(r.errors?.[0]?.message).toBe('Error interno del servidor.');
    expect(sql).toHaveBeenCalled();
    expect(r.data?.[campo] == null).toBe(true);
    expect(inspect([r, registro.mock.calls], { depth: null })).not.toMatch(/SELECT|secreto_interno|stack/i);
  });

  it('CA-10: devuelve el resultado previsto sin pedidos', async () => {
    const datos = await consultar(consulta, variables);
    expect(datos?.[campo]).toEqual(vacio);
  });
});

describe('Métricas de administración', () => {
  it.each([
    [2, 301, 150.50, 2, 0, '20', 'Zulu', 2],
    [6, 511, 85.17, 8, 1, '30', 'Alba', 5],
  ] as const)('CA-9: contabiliza %i pedidos incluidos los cancelados', async (
    cantidad, facturado, promedio, expresos, tortas, id, nombre, unidades,
  ) => {
    await cargarVentas(cantidad);
    const datos = await consultar(`query Resumen {
      facturacion { facturado pedidos }
      cantidadVendidaPorTipo { tipo unidades }
      productoMasVendido { id nombre tipo unidades }
      ticketPromedio { promedio }
    }`);
    expect(datos?.facturacion).toEqual({ facturado, pedidos: cantidad });
    expect(datos?.ticketPromedio).toEqual({ promedio });
    expect(datos?.productoMasVendido).toEqual({ id, nombre, tipo: 'EXPRESO', unidades });
    const tipos = [
      { tipo: 'EXPRESO', unidades: expresos }, { tipo: 'FILTRADO', unidades: 1 },
    ];
    if (tortas) tipos.push({ tipo: 'PASTELERIA', unidades: tortas });
    expect(datos?.cantidadVendidaPorTipo).toHaveLength(tipos.length);
    expect(datos?.cantidadVendidaPorTipo).toEqual(expect.arrayContaining(tipos));
  });

  it('CA-9: en empate gana el menor ID aunque se haya vendido después', async () => {
    await cargarVentas(2);
    await db.query('UPDATE pedido_items SET cantidad = 2 WHERE producto_id = $1', [10]);
    await db.query('UPDATE pedidos SET total = 402 WHERE id = $1', [2]);
    const datos = await consultar(reportes[2].consulta);
    expect(datos?.productoMasVendido).toEqual({ id: '10', nombre: 'Filtro', tipo: 'FILTRADO', unidades: 2 });
  });
});

describe('ventasPorVariedad', () => {
  it('CA-11: filtra con parámetros y agrupa por producto en orden de nombre con precios históricos', async () => {
    await cargarVentas();
    const datos = await consultar(detalle, { origen: 'Brasil' });
    expect(datos?.ventasPorVariedad).toEqual([
      { origen: 'Brasil', nombre: 'Alba', unidades: 5, total: 80 },
      { origen: 'Brasil', nombre: 'Zulu', unidades: 3, total: 190 },
    ]);
    expect(sql.mock.calls.some(([texto, params]) =>
      /\$\d+/.test(texto) && !texto.includes('Brasil') && params?.includes('Brasil'))).toBe(true);
  });

  it.each(['', 'Desconocido', "Brasil' OR '1'='1"])('CA-11: rechaza origen %j', origen =>
    entradaInvalida(detalle, { origen }));

  it.each([[0, 0], [51, 0], [1, -1]])('CA-21: rechaza limite %i y offset %i', (limite, offset) =>
    entradaInvalida(detalle, { origen: 'Brasil', limite, offset }));

  it('CA-21: pagina 52 productos sin omisiones y respeta los límites 1 y 50', async () => {
    await db.query(`INSERT INTO productos (id, nombre, tipo, variedad)
      SELECT 100 + n, 'Cafe ' || n, 'filtrado', 'Brasil' FROM generate_series(10,61) AS n`);
    await db.query('INSERT INTO pedidos (id, total) VALUES (1, 52)');
    await db.query(`INSERT INTO pedido_items (pedido_id, producto_id, cantidad, precio_unitario)
      SELECT 1, id, 1, 1 FROM productos WHERE id >= 110`);
    const filas = Array.from({ length: 52 }, (_, i) =>
      ({ origen: 'Brasil', nombre: 'Cafe ' + (i + 10), unidades: 1, total: 1 }));
    const primera = await consultar(detalle, { origen: 'Brasil' });
    expect(primera?.ventasPorVariedad).toEqual(filas.slice(0, 50));
    const segunda = await consultar(detalle, { origen: 'Brasil', limite: 50, offset: 50 });
    expect(segunda?.ventasPorVariedad).toEqual(filas.slice(50));
    const una = await consultar(detalle, { origen: 'Brasil', limite: 1, offset: 1 });
    expect(una?.ventasPorVariedad).toEqual(filas.slice(1, 2));
  });
});

describe('reportePorOrigen', () => {
  const desde = '2026-03-01';
  const hasta = '2026-03-02';
  const colombia = { origen: 'Colombia', unidades: 1, facturado: 201 };
  it.each([
    [{}, 8, 270],
    [{ desde }, 6, 170],
    [{ hasta }, 6, 250],
    [{ desde, hasta }, 4, 150],
    [{ desde, hasta: desde }, 3, 60],
  ] as const)('CA-12 y CA-13: días completos de Buenos Aires con filtros %j', async (
    filtros, unidades, facturado,
  ) => {
    await cargarVentas();
    const datos = await consultar(agregado, filtros);
    expect(datos?.reportePorOrigen).toHaveLength(2);
    expect(datos?.reportePorOrigen).toEqual(expect.arrayContaining([
      colombia, { origen: 'Brasil', unidades, facturado },
    ]));
    const extremos = Object.keys(filtros).length;
    if (extremos) {
      expect(sql.mock.calls.some(([texto, params]) =>
        /\$\d+/.test(texto) && !texto.includes('2026-03-') && (params?.length ?? 0) >= extremos,
      )).toBe(true);
    }
  });

  it.each([
    { desde: '2026-02-29' }, { hasta: '2026-04-31' }, { desde: '01/03/2026' },
    { hasta: '2026-3-1' }, { desde: hasta, hasta: desde },
  ])('CA-13: rechaza fechas inválidas %j sin consultar la base', filtros =>
    entradaInvalida(agregado, filtros));
});
