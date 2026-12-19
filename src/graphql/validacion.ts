import type { ZodType } from 'zod';
import { errorApi } from './errores';

/** Valida con Zod. Si la entrada es inválida lanza BAD_USER_INPUT con un mensaje legible. */
export function validar<T>(esquema: ZodType<T>, dato: unknown): T {
  const resultado = esquema.safeParse(dato);
  if (!resultado.success) {
    throw errorApi('BAD_USER_INPUT', resultado.error.issues[0]?.message ?? 'La entrada es inválida.');
  }
  return resultado.data;
}
