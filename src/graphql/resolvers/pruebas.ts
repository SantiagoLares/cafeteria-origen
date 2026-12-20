import * as db from '../../db';
import { inicializarBase } from '../../inicializar';
import { sesiones } from '../../middleware/sesion';
import { errorApi } from '../errores';

/**
 * Impide ejecutar operaciones destructivas fuera
 * de una base de pruebas aislada.
 */
function exigirEntornoAislado(): void {
  if (
    process.env.NODE_ENV !== 'test' ||
    !db.esBaseDePruebaAislada()
  ) {
    throw errorApi(
      'FORBIDDEN',
      'Operación exclusiva del entorno de pruebas aislado.',
    );
  }
}

export const resolversPruebas = {
  Mutation: {
    resetear: async (): Promise<boolean> => {
      exigirEntornoAislado();

      await db.query(`
        TRUNCATE TABLE
          pedido_items,
          pedidos,
          comentarios,
          productos,
          mesas,
          usuarios
        RESTART IDENTITY
      `);

      sesiones.clear();

      return true;
    },

    sembrar: async (): Promise<boolean> => {
      exigirEntornoAislado();

      await inicializarBase();

      return true;
    },
  },
};