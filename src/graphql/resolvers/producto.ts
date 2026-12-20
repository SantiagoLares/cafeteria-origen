import { z } from 'zod';
import { NOTAS_ORIGEN } from '../../catalogo';
import * as catalogo from '../../services/catalogo.service';
import type { TipoProducto as TipoDb } from '../../tipos';
import type { Resolvers, TipoProducto as TipoGql } from '../generated/tipos';
import { validar, validarPaginacion } from '../validacion';

/** El esquema usa EXPRESO / FILTRADO / PASTELERIA; la base guarda espresso / filtrado / pasteleria. */
export const TIPO_A_DB: Record<TipoGql, TipoDb> = {
  EXPRESO: 'espresso',
  FILTRADO: 'filtrado',
  PASTELERIA: 'pasteleria',
};

export const TIPO_A_GQL: Record<TipoDb, TipoGql> = {
  espresso: 'EXPRESO',
  filtrado: 'FILTRADO',
  pasteleria: 'PASTELERIA',
};

const FiltroSchema = z
  .object({
    tipo: z.string().nullish(),
    origen: z.string().max(40, 'El origen es demasiado largo.').nullish(),
    texto: z.string().max(100, 'El texto de búsqueda es demasiado largo.').nullish(),
    precioMax: z
      .number()
      .int('El precio máximo debe ser un número entero.')
      .min(0, 'El precio máximo no puede ser negativo.')
      .nullish(),
  })
  .nullish();

export const resolversProducto: Resolvers = {
  Query: {
    productos: async (_raiz, args) => {
      const filtro = validar(FiltroSchema, args.filtro) ?? {};
      const { limite, offset } = validarPaginacion(args);

      // Los filtros llegan como parámetros al servicio: nunca se arma SQL con ellos.
      const lista = await catalogo.listar({
        tipo: filtro.tipo ? TIPO_A_DB[filtro.tipo as TipoGql] : undefined,
        variedad: filtro.origen ?? undefined,
        q: filtro.texto ?? undefined,
      });

      // El precio sale de calcularPrecio() dentro del servicio; acá solo se compara.
      const precioMax = filtro.precioMax;
      const filtrada =
        typeof precioMax === 'number' ? lista.filter((p) => p.precio <= precioMax) : lista;
      return filtrada.slice(offset, offset + limite);
    },

    producto: async (_raiz, { id }) => catalogo.obtener(id),
  },

  Producto: {
    tipo: (p) => TIPO_A_GQL[p.tipo],
    tamanio: (p) => p.tamano,
    gramosCafe: (p) => p.gramos,
    variedad: (p) =>
      p.variedad ? { nombre: p.variedad, descripcion: NOTAS_ORIGEN[p.variedad] } : null,
    precio: (p) => p.precio,
  },
};
