import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as dominio from '../../src/catalogo';
import * as db from '../../src/db';
import type { ProductoInput } from '../../src/graphql/generated/tipos';
import { resolvers } from '../../src/graphql/resolvers';
import { crearServidor } from '../../src/graphql/servidor';
import * as catalogo from '../../src/services/catalogo.service';
import type { Producto, Rol } from '../../src/tipos';
import { contextoDe, ejecutar } from '../helpers-graphql';

const CAMPOS = 'id nombre descripcion tipo tamanio gramosCafe variedad { nombre } precio';
const DETALLE = `query Detalle($id: ID!) {
  productoAdmin(id: $id) { producto { ${CAMPOS} } precioBase precioPorGramo activo }
}`;
const ALTA = `mutation Alta($input: ProductoInput!) {
  crearProducto(input: $input) { ${CAMPOS} }
}`;
const EDICION = `mutation Edicion($id: ID!, $input: ProductoInput!) {
  actualizarProducto(id: $id, input: $input) { ${CAMPOS} }
}`;
const BAJA = 'mutation Baja($id: ID!) { eliminarProducto(id: $id) }';
const LISTA = 'query Activos { productos { id } }';
const cafe: ProductoInput = {
  nombre: "Café de Ana O'Neil", descripcion: "Edición 'especial'", tipo: 'EXPRESO',
  origen: 'Colombia', tamanio: 'Mediano', gramosCafe: 27, precioBase: 3100, precioPorGramo: 175,
};
const filtrado: ProductoInput = {
  ...cafe, tipo: 'FILTRADO', origen: 'Etiopía', tamanio: 'Taza grande', gramosCafe: 25,
};
const torta: ProductoInput = {
  nombre: "Tarta de O'Neil", descripcion: "Porción 'individual'", tipo: 'PASTELERIA',
  precioBase: 3200, precioPorGramo: 0,
};
const operaciones = [
  { campo: 'productoAdmin', consulta: DETALLE, servicio: 'obtener' },
  { campo: 'crearProducto', consulta: ALTA, servicio: 'crear' },
  { campo: 'actualizarProducto', consulta: EDICION, servicio: 'actualizar' },
  { campo: 'eliminarProducto', consulta: BAJA, servicio: 'eliminar' },
] as const;
const privados = ['precioBase', 'precioPorGramo', 'activo'] as const;
const sql = vi.mocked(db.query);
let servidor: ReturnType<typeof crearServidor>;
let original: Producto;
let duplicado: Producto;

async function filas() {
  return (await db.query<Producto>('SELECT * FROM productos ORDER BY id')).rows;
}

beforeAll(async () => {
  servidor = crearServidor({ produccion: false });
  await servidor.start();
});

beforeEach(async () => {
  await db.query('TRUNCATE pedido_items, pedidos, productos RESTART IDENTITY');
  original = await catalogo.crear(dominio.CATALOGO[0]);
  duplicado = await catalogo.crear(dominio.CATALOGO[1]);
  sql.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  sql.mockReset();
  vi.restoreAllMocks();
});
afterAll(async () => { await servidor.stop(); });

async function rechazado(
  consulta: string, variables: Record<string, unknown>, codigo: string,
  rol?: Rol, sinAcceso = false,
) {
  const antes = await filas();
  sql.mockClear();
  const r = await ejecutar(servidor, consulta, variables, contextoDe(rol));
  if (sinAcceso) expect(sql).not.toHaveBeenCalled();
  expect(await filas()).toEqual(antes);
  expect(r.errors?.[0]?.extensions).toEqual({ code: codigo });
  expect(r.data == null).toBe(true);
  expect(JSON.stringify(r)).not.toMatch(/postgres|23505|duplicate key|productos_nombre_key|stack|INSERT INTO|UPDATE productos/i);
}

function comprobarIdParametrizado(id: number, sentencia: RegExp) {
  expect(sql.mock.calls.some(([texto, params]) =>
    sentencia.test(texto) && /\bid\s*=\s*\$\d+/i.test(texto) &&
    params?.some(valor => String(valor) === String(id)),
  )).toBe(true);
}

describe.each(operaciones)('$campo', ({ campo, consulta, servicio }) => {
  it.each([undefined, 'cliente', 'mozo', 'barista'] as const)(
    'CA-1: deniega el acceso de %s antes del servicio incluso con alias',
    async rol => {
      const espia = vi.spyOn(catalogo, servicio);
      await rechazado(consulta.replace(campo, 'accion: ' + campo), { id: original.id, input: cafe },
        rol ? 'FORBIDDEN' : 'UNAUTHENTICATED', rol, true);
      expect(espia).not.toHaveBeenCalled();
    },
  );

  it('CA-2: oculta el fallo de base y conserva el catálogo', async () => {
    const antes = await filas();
    sql.mockClear().mockRejectedValueOnce(new Error('SELECT * FROM productos detalle_privado'));
    const r = await ejecutar(servidor, consulta, { id: original.id, input: cafe }, contextoDe('admin'));
    expect(sql).toHaveBeenCalled();
    expect(r.errors?.[0]?.extensions).toEqual({ code: 'INTERNAL_SERVER_ERROR' });
    expect(r.errors?.[0]?.message).toBe('Error interno del servidor.');
    expect(r.data).toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/stack|SELECT|detalle_privado/i);
    expect(await filas()).toEqual(antes);
  });

  if (campo !== 'crearProducto') {
    it.each(['0', '-1', '1.5', '1abc', '2147483648'])('CA-2: ID inválido %s sin acceso a datos', async id => {
      const espia = vi.spyOn(catalogo, servicio);
      await rechazado(consulta, { id, input: cafe }, 'BAD_USER_INPUT', 'admin', true);
      expect(espia).not.toHaveBeenCalled();
    });

    it('CA-2: producto inexistente', () =>
      rechazado(consulta, { id: '99999', input: cafe }, 'NOT_FOUND', 'admin'));
  }
});

describe('CA-16 · edición privada', () => {
  it('CA-16: ADMIN obtiene los importes originales con el ID parametrizado', async () => {
    const r = await ejecutar(servidor, DETALLE, { id: original.id }, contextoDe('admin'));
    expect(r.errors).toBeUndefined();
    expect(r.data?.productoAdmin).toEqual({
      producto: expect.objectContaining({ id: String(original.id), precio: dominio.calcularPrecio(original) }),
      precioBase: Number(original.precio_base), precioPorGramo: Number(original.precio_por_gramo), activo: true,
    });
    comprobarIdParametrizado(original.id, /SELECT/i);
  });

  it.each(privados)('CA-16: Producto público no declara %s', async campo => {
    await rechazado(`query Publico { productos { id ${campo} } }`, {}, 'GRAPHQL_VALIDATION_FAILED', undefined, true);
  });

  // Aislar el campo de la autorización de Query.productoAdmin.
  describe.each(privados)('ProductoAdmin.%s', campo => {
    it.each([undefined, 'cliente', 'mozo', 'barista'] as const)(
      'CA-16: el propio campo rechaza el acceso de %s', async rol => {
        const resolver: unknown = resolvers['ProductoAdmin']?.[campo];
        if (typeof resolver !== 'function') throw new Error(`Falta el resolver de ProductoAdmin.${campo}`);
        const padre = {
          producto: { ...original, precio: dominio.calcularPrecio(original) },
          precioBase: Number(original.precio_base), precioPorGramo: Number(original.precio_por_gramo),
          activo: true,
        };
        await expect(Promise.resolve().then(() => resolver(padre, {}, contextoDe(rol))))
          .rejects.toMatchObject({ extensions: { code: rol ? 'FORBIDDEN' : 'UNAUTHENTICATED' } });
      },
    );
  });
});

describe.each([
  { campo: 'crearProducto', consulta: ALTA, criterio: 'CA-17' },
  { campo: 'actualizarProducto', consulta: EDICION, criterio: 'CA-18' },
])('$criterio · $campo', ({ campo, consulta }) => {
  const alta = campo === 'crearProducto';
  it.each([cafe, filtrado, torta, { ...cafe, tamanio: 'Pocillo', gramosCafe: 18, origen: 'Brasil' }])(
    'CA-17 y CA-18: persiste $tipo con precio del dominio y SQL parametrizado', async input => {
      const calcular = vi.spyOn(dominio, 'calcularPrecio');
      const r = await ejecutar<Record<string, { id: string }>>(
        servidor, consulta, { id: original.id, input }, contextoDe('admin'),
      );
      expect(r.errors).toBeUndefined();
      expect(calcular).toHaveBeenCalled();
      const id = Number(r.data?.[campo].id);
      const escritura = sql.mock.calls.find(([texto]) =>
        alta ? /INSERT INTO productos/i.test(texto) : /UPDATE productos/i.test(texto));
      expect(escritura?.[0]).toMatch(/\$\d+/);
      expect(escritura?.[0]).not.toContain(input.nombre);
      expect(escritura?.[0]).not.toContain(input.descripcion);
      expect(escritura?.[1]).toEqual(expect.arrayContaining([input.nombre, input.descripcion]));
      if (!alta) {
        expect(id).toBe(original.id);
        comprobarIdParametrizado(id, /UPDATE productos/i);
      }
      const productos = await filas();
      expect(productos).toHaveLength(alta ? 3 : 2);
      expect(productos).toContainEqual(duplicado);
      if (alta) expect(productos).toContainEqual(original);
      const producto = productos.find(p => p.id === id);
      if (!producto) throw new Error('No se encontró el producto devuelto');
      expect(producto).toMatchObject({
        nombre: input.nombre, descripcion: input.descripcion, activo: true,
        tipo: input.tipo === 'EXPRESO' ? 'espresso' : input.tipo.toLowerCase(),
        variedad: input.origen ?? null, tamano: input.tamanio ?? null, gramos: input.gramosCafe ?? null,
      });
      expect(Number(producto.precio_base)).toBe(input.precioBase);
      expect(Number(producto.precio_por_gramo)).toBe(input.precioPorGramo);
      expect(r.data?.[campo]).toEqual({
        id: String(id), nombre: input.nombre, tipo: input.tipo, descripcion: input.descripcion,
        tamanio: input.tamanio ?? null, gramosCafe: input.gramosCafe ?? null,
        variedad: input.origen ? { nombre: input.origen } : null, precio: dominio.calcularPrecio(producto),
      });
      const lista = await ejecutar(servidor, LISTA);
      expect(lista.data?.productos).toContainEqual({ id: String(id) });
    },
  );

  it('CA-19: nombre duplicado sin detalles de PostgreSQL', () =>
    rechazado(consulta, { id: original.id, input: { ...cafe, nombre: duplicado.nombre } },
      'BAD_USER_INPUT', 'admin'));

  it.each([
    { nombre: '' }, { nombre: '   ' }, { activo: false },
    { precioBase: -1 }, { precioPorGramo: -1 },
    { precioBase: 100_000_000 }, { precioPorGramo: 100_000_000 },
    { gramosCafe: 36, tamanio: 'Taza grande', precioPorGramo: 99_999_999 },
    { origen: null }, { origen: 'Origen desconocido' },
    { tamanio: null }, { tamanio: 'Gigante' },
    { gramosCafe: null }, { gramosCafe: 0 }, { gramosCafe: -1 },
    { ...torta, origen: 'Brasil' }, { ...torta, tamanio: 'Pocillo' }, { ...torta, gramosCafe: 12 },
    { ...filtrado, origen: null }, { ...filtrado, gramosCafe: 0 }, { ...filtrado, tamanio: 'Mini' },
  ])('CA-19: rechaza %j sin alterar filas', cambios => {
    const base = 'tipo' in cambios && cambios.tipo === 'PASTELERIA' ? torta : cafe;
    return rechazado(consulta, { id: original.id, input: { ...base, ...cambios } }, 'BAD_USER_INPUT', 'admin');
  });
});

describe('CA-20 · baja lógica', () => {
  it('CA-20: desactiva sin borrar el producto ni alterar el pedido y sus importes históricos', async () => {
    await db.query('INSERT INTO pedidos (id, total) VALUES ($1, $2)', [1, 600]);
    await db.query(`INSERT INTO pedido_items (pedido_id, producto_id, cantidad, precio_unitario)
      VALUES ($1, $2, $3, $4)`, [1, original.id, 2, 300]);
    const historial = async () => (await db.query(
      'SELECT p.*, i.producto_id, i.cantidad, i.precio_unitario FROM pedidos p JOIN pedido_items i ON i.pedido_id = p.id',
    )).rows;
    const antes = await historial();
    sql.mockClear();
    const r = await ejecutar(servidor, BAJA, { id: original.id }, contextoDe('admin'));
    expect(r.errors).toBeUndefined();
    expect(r.data?.eliminarProducto).toBe(true);
    comprobarIdParametrizado(original.id, /UPDATE productos/i);
    expect(await filas()).toEqual([{ ...original, activo: false }, duplicado]);
    expect(await historial()).toEqual(antes);
    const lista = await ejecutar(servidor, LISTA);
    expect(lista.data?.productos).toEqual([{ id: String(duplicado.id) }]);
  });

  it.each([
    ['detalle', DETALLE, undefined],
    ['segunda baja', BAJA, undefined],
    ['edición sin activo', EDICION, cafe],
    ['reactivación explícita', EDICION, { ...cafe, activo: true }],
  ] as const)('CA-20: un inactivo es inexistente para %s', async (_caso, consulta, input) => {
    await db.query('UPDATE productos SET activo = false WHERE id = $1', [original.id]);
    await rechazado(consulta, { id: original.id, input }, 'NOT_FOUND', 'admin');
  });
});
