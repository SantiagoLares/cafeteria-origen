import { z } from 'zod';
import * as catalogo from '../../services/catalogo.service';
import type { DatosProducto } from '../../tipos';
import { parsearIdEntero, VARIEDADES_PERMITIDAS } from '../../validacion';
import { exigirRol } from '../autorizacion';
import { errorApi } from '../errores';
import type { ProductoInput, Resolvers } from '../generated/tipos';
import { validar } from '../validacion';
import { TIPO_A_DB } from './producto';

const idInvalido = 'ID de producto inválido.';
const IdProducto = z.string().transform(parsearIdEntero)
  .pipe(z.number(idInvalido).max(2_147_483_647, idInvalido));

// NUMERIC(10,2) admite ocho cifras enteras. El SDL recibe pesos enteros.
const Importe = z.number().int().min(0, 'El importe no puede ser negativo.')
  .max(99_999_999, 'El importe supera el máximo permitido.');
const DatosComunes = z.object({
  nombre: z.string().trim().min(1, 'El nombre es obligatorio.'),
  descripcion: z.string().nullish(),
  precioBase: Importe,
  precioPorGramo: Importe,
  activo: z.literal(true, 'Para dar de baja un producto usá eliminarProducto.').nullish(),
});
const SinCafe = z.null('La pastelería no admite datos de café.').optional();
const EntradaProducto = z.discriminatedUnion('tipo', [
  DatosComunes.extend({
    tipo: z.enum(['EXPRESO', 'FILTRADO']),
    origen: z.enum(VARIEDADES_PERMITIDAS, 'Origen no permitido.'),
    tamanio: z.enum(['Pocillo', 'Mediano', 'Taza grande'], 'Tamaño no permitido.'),
    gramosCafe: z.number('Faltan los gramos de café.').int().positive('Los gramos deben ser positivos.'),
  }),
  DatosComunes.extend({
    tipo: z.literal('PASTELERIA'),
    origen: SinCafe,
    tamanio: SinCafe,
    gramosCafe: SinCafe,
    precioPorGramo: z.literal(0, 'La pastelería no admite precio por gramo.'),
  }),
]).transform((p): DatosProducto => ({
  nombre: p.nombre,
  tipo: TIPO_A_DB[p.tipo],
  variedad: p.origen ?? null,
  tamano: p.tamanio ?? null,
  gramos: p.gramosCafe ?? null,
  precio_base: p.precioBase,
  precio_por_gramo: p.precioPorGramo,
  descripcion: p.descripcion ?? '',
}));

function exigirProductoActivo<T extends { activo: boolean }>(producto: T | null): T {
  if (!producto?.activo) throw errorApi('NOT_FOUND', 'Producto no encontrado.');
  return producto;
}

async function guardar(input: ProductoInput, id?: number) {
  const datos = validar(EntradaProducto, input);
  try {
    return exigirProductoActivo(await catalogo.guardarConPrecio(datos, id));
  } catch (error) {
    if (error instanceof catalogo.ProductoInvalido) throw errorApi('BAD_USER_INPUT', error.message);
    throw error;
  }
}

export const resolversProductoAdmin: Resolvers = {
  Query: {
    productoAdmin: async (_raiz, { id }, ctx) => {
      exigirRol(ctx, 'admin');
      const producto = exigirProductoActivo(await catalogo.obtener(validar(IdProducto, id)));
      return {
        producto, activo: producto.activo,
        precioBase: Number(producto.precio_base),
        precioPorGramo: Number(producto.precio_por_gramo),
      };
    },
  },
  ProductoAdmin: {
    precioBase: (p, _args, ctx) => {
      exigirRol(ctx, 'admin');
      return p.precioBase;
    },
    precioPorGramo: (p, _args, ctx) => {
      exigirRol(ctx, 'admin');
      return p.precioPorGramo;
    },
    activo: (p, _args, ctx) => {
      exigirRol(ctx, 'admin');
      return p.activo;
    },
  },
  Mutation: {
    crearProducto: (_raiz, { input }, ctx) => {
      exigirRol(ctx, 'admin');
      return guardar(input);
    },
    actualizarProducto: (_raiz, { id, input }, ctx) => {
      exigirRol(ctx, 'admin');
      return guardar(input, validar(IdProducto, id));
    },
    eliminarProducto: async (_raiz, { id }, ctx) => {
      exigirRol(ctx, 'admin');
      const producto = await catalogo.eliminar(validar(IdProducto, id));
      if (!producto) throw errorApi('NOT_FOUND', 'Producto no encontrado.');
      return true;
    },
  },
};
