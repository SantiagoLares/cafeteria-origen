import type { ApolloServer } from '@apollo/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NOTAS_ORIGEN } from '../../src/catalogo';
import type { Contexto } from '../../src/graphql/contexto';
import { crearServidor } from '../../src/graphql/servidor';
import { inicializarBase } from '../../src/inicializar';
import { ejecutar } from '../helpers-graphql';

interface ProductoDatos {
  id: string;
  nombre: string;
  tipo: string;
  precio: number;
  tamanio: string | null;
  gramosCafe: number | null;
  variedad: { nombre: string; descripcion: string } | null;
}

const PRODUCTOS = `
  query Productos($filtro: FiltroProductos) {
    productos(filtro: $filtro) {
      id nombre tipo precio tamanio gramosCafe variedad { nombre descripcion }
    }
  }`;

const PRODUCTO = `
  query Producto($id: ID!) {
    producto(id: $id) { id nombre precio }
  }`;

let servidor: ApolloServer<Contexto>;

async function listar(filtro?: Record<string, unknown>) {
  return ejecutar<{ productos: ProductoDatos[] }>(servidor, PRODUCTOS, { filtro });
}

describe('Catálogo y precio (resolvers)', () => {
  beforeAll(async () => {
    await inicializarBase();
    servidor = crearServidor({ produccion: false });
    await servidor.start();
  });

  afterAll(async () => {
    await servidor.stop();
  });

  it('CA-8: sin filtro devuelve los 20 productos', async () => {
    const r = await listar();
    expect(r.errors).toBeUndefined();
    expect(r.data?.productos).toHaveLength(20);
  });

  it('CA-9: filtra por tipo', async () => {
    const r = await listar({ tipo: 'EXPRESO' });
    expect(r.data?.productos).toHaveLength(9);
    expect(r.data?.productos.every((p) => p.tipo === 'EXPRESO')).toBe(true);
  });

  it('CA-10: filtra por origen', async () => {
    const r = await listar({ origen: 'Colombia' });
    expect(r.data?.productos).toHaveLength(6);
    expect(r.data?.productos.every((p) => p.variedad?.nombre === 'Colombia')).toBe(true);
  });

  it('CA-11: filtra por texto', async () => {
    const r = await listar({ texto: 'muffin' });
    expect(r.data?.productos.map((p) => p.nombre)).toEqual(['Muffin de chocolate']);
  });

  it('CA-12: filtra por precio máximo', async () => {
    const r = await listar({ precioMax: 4100 });
    const nombres = (r.data?.productos ?? []).map((p) => p.nombre).sort();
    expect(nombres).toEqual(['Filtrado Pocillo Brasil', 'Muffin de chocolate']);
    expect(r.data?.productos.every((p) => p.precio <= 4100)).toBe(true);
  });

  it('CA-13: un origen inexistente devuelve una lista vacía', async () => {
    const r = await listar({ origen: 'Narnia' });
    expect(r.errors).toBeUndefined();
    expect(r.data?.productos).toEqual([]);
  });

  it("CA-14: una inyección SQL en el texto no hace daño", async () => {
    const ataque = await listar({ texto: "' OR 1=1 --" });
    expect(ataque.data?.productos).toEqual([]);

    const despues = await listar();
    expect(despues.data?.productos).toHaveLength(20);
  });

  it('CA-15: un precio máximo negativo es BAD_USER_INPUT', async () => {
    const r = await listar({ precioMax: -5 });
    expect(r.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
  });

  it('CA-16: producto devuelve el producto pedido por id', async () => {
    const todos = await listar();
    const esperado = todos.data?.productos.find((p) => p.nombre === 'Espresso Mediano Colombia');
    expect(esperado).toBeDefined();

    const r = await ejecutar<{ producto: ProductoDatos }>(servidor, PRODUCTO, { id: esperado?.id });
    expect(r.data?.producto.nombre).toBe('Espresso Mediano Colombia');
  });

  it('CA-17: un producto inexistente o un id no numérico devuelve null', async () => {
    for (const id of ['99999', 'abc']) {
      const r = await ejecutar<{ producto: ProductoDatos | null }>(servidor, PRODUCTO, { id });
      expect(r.errors).toBeUndefined();
      expect(r.data?.producto).toBeNull();
    }
  });

  it('CA-18: el expreso mediano de Colombia vale 7360', async () => {
    const r = await listar();
    const producto = r.data?.productos.find((p) => p.nombre === 'Espresso Mediano Colombia');
    expect(producto?.precio).toBe(7360);
  });

  it('CA-19: se respeta la tabla de precios del catálogo', async () => {
    const r = await listar();
    const precios = new Map((r.data?.productos ?? []).map((p) => [p.nombre, p.precio]));

    expect(precios.get('Espresso Pocillo Brasil')).toBe(5020);
    expect(precios.get('Espresso Taza grande Etiopía')).toBe(11140);
    expect(precios.get('Filtrado Pocillo Brasil')).toBe(4040);
    expect(precios.get('Filtrado Taza grande Etiopía')).toBe(9200);
    expect(precios.get('Muffin de chocolate')).toBe(2500);
    expect(precios.get('Porción de torta selva negra')).toBe(4200);
  });

  it('CA-20: el café trae su variedad y la pastelería trae null', async () => {
    const r = await listar();
    const cafe = r.data?.productos.find((p) => p.nombre === 'Espresso Mediano Colombia');
    expect(cafe?.variedad).toEqual({ nombre: 'Colombia', descripcion: NOTAS_ORIGEN.Colombia });
    expect(cafe?.tamanio).toBe('Mediano');
    expect(cafe?.gramosCafe).toBe(27);

    const dulces = await listar({ tipo: 'PASTELERIA' });
    for (const p of dulces.data?.productos ?? []) {
      expect(p.variedad).toBeNull();
      expect(p.tamanio).toBeNull();
      expect(p.gramosCafe).toBeNull();
    }
  });
});
