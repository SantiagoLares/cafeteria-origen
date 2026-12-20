import { z } from 'zod';
import * as usuarios from '../../services/usuarios.service';
import type { Rol as RolBase } from '../../tipos';
import { parsearIdEntero } from '../../validacion';
import { exigirRol, exigirSesion } from '../autorizacion';
import { errorApi } from '../errores';
import type { Resolvers, Rol } from '../generated/tipos';
import { validar, validarPaginacion } from '../validacion';

const rolesBase: Record<Rol, RolBase> = {
  ADMIN: 'admin',
  BARISTA: 'barista',
  MOZO: 'mozo',
  CLIENTE: 'cliente',
};

const CambioRolSchema = z.object({
  usuarioId: z.string().transform(parsearIdEntero)
    .pipe(z.number('ID de usuario inválido.').max(2147483647, 'ID de usuario inválido.')),
  rol: z.enum(['ADMIN', 'BARISTA', 'MOZO', 'CLIENTE'], 'Rol inválido.'),
});

const ContrasenaSchema = z.string()
  .refine(clave => Array.from(clave).length >= 8, 'La contraseña debe tener al menos 8 caracteres.')
  .refine(clave => /\S/u.test(clave), 'La contraseña no puede contener solo espacios.')
  .refine(clave => Buffer.byteLength(clave, 'utf8') <= 72, 'La contraseña supera los 72 bytes UTF-8.');

export const resolversAdmin: Resolvers = {
  Query: {
    usuarios: (_raiz, args, ctx) => {
      exigirRol(ctx, 'admin');
      return usuarios.listar(validarPaginacion(args));
    },
  },
  Mutation: {
    cambiarRol: async (_raiz, args, ctx) => {
      const admin = exigirRol(ctx, 'admin');
      const { usuarioId, rol } = validar(CambioRolSchema, args);
      if (usuarioId === admin.id) {
        throw errorApi('FORBIDDEN', 'No podés modificar tu propio rol.');
      }
      const usuario = await usuarios.cambiarRol(usuarioId, rolesBase[rol]);
      if (!usuario) throw errorApi('NOT_FOUND', 'Usuario no encontrado.');
      return usuario;
    },
    cambiarContrasena: async (_raiz, { nueva }, ctx) => {
      const usuario = exigirSesion(ctx);
      const clave = validar(ContrasenaSchema, nueva);
      const actualizado = await usuarios.cambiarPassword(usuario.id, clave);
      if (!actualizado) throw errorApi('NOT_FOUND', 'Usuario no encontrado.');
      return true;
    },
  },
};
