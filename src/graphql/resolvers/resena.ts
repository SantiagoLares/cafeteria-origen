import { z } from 'zod';
import * as comentarios from '../../services/comentarios.service';
import { parsearIdEntero } from '../../validacion';
import { exigirRol, exigirSesion } from '../autorizacion';
import { errorApi } from '../errores';
import type { Resolvers } from '../generated/tipos';
import { validar } from '../validacion';

/**
 * El texto se guarda tal cual: no se sanitiza en el servidor. El front lo
 * muestra con textContent (falla 6 del TP4). Los mensajes de error son fijos
 * y nunca repiten lo que escribió el usuario.
 */
const NuevaResenaSchema = z.object({
  texto: z
    .string()
    .min(1, 'La reseña no puede estar vacía.')
    .max(500, 'La reseña no puede superar los 500 caracteres.'),
  puntaje: z
    .number('El puntaje debe ser un número entero entre 1 y 5.')
    .int('El puntaje debe ser un número entero entre 1 y 5.')
    .min(1, 'El puntaje debe ser un número entero entre 1 y 5.')
    .max(5, 'El puntaje debe ser un número entero entre 1 y 5.'),
});

const IdResenaSchema = z
  .string()
  .transform((valor) => parsearIdEntero(valor))
  .pipe(
    z
      .number('El identificador de la reseña debe ser un entero positivo.')
      .int()
      .positive()
      .max(2147483647, 'El identificador de la reseña debe ser un entero positivo.'),
  );

export const resolversResena: Resolvers = {
  Query: {
    resenas: () => comentarios.listar(),
  },

  Mutation: {
    crearResena: async (_raiz, args, ctx) => {
      const usuario = exigirSesion(ctx);
      const { texto, puntaje } = validar(NuevaResenaSchema, args);

      return comentarios.crear({
        autor: usuario.nombre ?? usuario.username,
        texto,
        calificacion: puntaje,
      });
    },

    eliminarResena: async (_raiz, args, ctx) => {
      exigirRol(ctx, 'admin');
      const id = validar(IdResenaSchema, args.id);

      const eliminada = await comentarios.eliminar(id);
      if (!eliminada) {
        throw errorApi('NOT_FOUND', 'La reseña no existe.');
      }
      return true;
    },
  },

  Resena: {
    id: (c) => String(c.id),
    autor: (c) => c.autor ?? '',
    texto: (c) => c.texto ?? '',
    puntaje: (c) => c.calificacion ?? 0,
    creadaEn: (c) =>
      c.creado_en instanceof Date ? c.creado_en.toISOString() : new Date(c.creado_en).toISOString(),
  },
};
