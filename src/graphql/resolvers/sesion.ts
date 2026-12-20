import { z } from 'zod';
import * as usuarios from '../../services/usuarios.service';
import type { Rol as RolBase, UsuarioSesion } from '../../tipos';
import { exigirRol } from '../autorizacion';
import type { Contexto } from '../contexto';
import { errorApi } from '../errores';
import type { Resolvers, Rol } from '../generated/tipos';
import { limiteLogin } from '../seguridad';
import { validar } from '../validacion';

/** Mensaje único para cualquier login fallido (falla 17 del TP4: sin enumeración de usuarios). */
const MENSAJE_LOGIN_FALLIDO = 'Usuario o contraseña incorrectos.';

const ROLES: Record<RolBase, Rol> = {
  admin: 'ADMIN',
  barista: 'BARISTA',
  mozo: 'MOZO',
  cliente: 'CLIENTE',
};

// Solo el resultado exacto de login usa la identidad recién autenticada.
// Los demás campos siguen autorizándose con la sesión de la petición.
const loginPorContexto = new WeakMap<Contexto, UsuarioSesion>();

const LoginSchema = z.object({
  usuario: z.string().min(1, 'Falta usuario o contraseña.'),
  contrasena: z.string().min(1, 'Falta usuario o contraseña.'),
});

export const resolversSesion: Resolvers = {
  Query: {
    yo: (_raiz, _args, ctx) => ctx.usuario,
  },

  Mutation: {
    login: async (_raiz, args, ctx) => {
      const { usuario, contrasena } = validar(LoginSchema, args);

      // Falla 12: el intento se cuenta acá, una vez por cada `login` que se
      // ejecuta (también con alias), y antes de tocar la base o bcrypt.
      if (!limiteLogin.registrarIntento(ctx.ip)) {
        throw errorApi(
          'TOO_MANY_REQUESTS',
          'Demasiados intentos de inicio de sesión. Probá de nuevo en unos minutos.',
        );
      }

      const encontrado = await usuarios.autenticar(usuario, contrasena);
      if (!encontrado) {
        throw errorApi('UNAUTHENTICATED', MENSAJE_LOGIN_FALLIDO);
      }

      // Los logins correctos no cuentan como intento fallido.
      limiteLogin.descontar(ctx.ip);

      const deSesion = {
        id: encontrado.id,
        username: encontrado.username,
        rol: encontrado.rol,
        nombre: encontrado.nombre,
      };
      ctx.sesion.iniciar(deSesion);
      loginPorContexto.set(ctx, deSesion);
      return deSesion;
    },

    logout: (_raiz, _args, ctx) => {
      ctx.sesion.cerrar();
      return true;
    },
  },

  Usuario: {
    nombre: (u, _args, ctx) => {
      const identidad = loginPorContexto.get(ctx);
      exigirRol(identidad === u ? { ...ctx, usuario: identidad } : ctx, 'admin');
      return u.nombre;
    },
    id: (u) => String(u.id),
    usuario: (u) => u.username,
    rol: (u) => ROLES[u.rol],
  },
};
