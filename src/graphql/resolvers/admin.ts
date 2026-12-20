import * as usuarios from '../../services/usuarios.service';
import { exigirRol } from '../autorizacion';
import type { Resolvers } from '../generated/tipos';
import { validarPaginacion } from '../validacion';

export const resolversAdmin: Resolvers = {
  Query: {
    usuarios: (_raiz, args, ctx) => {
      exigirRol(ctx, 'admin');
      return usuarios.listar(validarPaginacion(args));
    },
  },
};
