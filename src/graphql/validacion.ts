import { z, type ZodType } from 'zod';
import { errorApi } from './errores';

export const LIMITE_PAGINA_DEFECTO = 50;

/** Esquema reutilizable para los argumentos opcionales de paginación (falla 28). */
export const PaginacionSchema = z.object({
  limite: z
    .number('El límite debe ser un número entero.')
    .int('El límite debe ser un número entero.')
    .min(1, 'El límite debe estar entre 1 y 50.')
    .max(50, 'El límite debe estar entre 1 y 50.')
    .nullish(),
  offset: z
    .number('El desplazamiento debe ser un número entero.')
    .int('El desplazamiento debe ser un número entero.')
    .min(0, 'El desplazamiento no puede ser negativo.')
    .nullish(),
});

export interface Paginacion {
  limite: number;
  offset: number;
}

/** Valida con Zod. Si la entrada es inválida lanza BAD_USER_INPUT con un mensaje legible. */
export function validar<T>(esquema: ZodType<T>, dato: unknown): T {
  const resultado = esquema.safeParse(dato);
  if (!resultado.success) {
    throw errorApi('BAD_USER_INPUT', resultado.error.issues[0]?.message ?? 'La entrada es inválida.');
  }
  return resultado.data;
}

/** Valida `limite` (1..50, por defecto 50) y `offset` (>= 0, por defecto 0). */
export function validarPaginacion(dato: {
  limite?: number | null;
  offset?: number | null;
}): Paginacion {
  const { limite, offset } = validar(PaginacionSchema, dato);
  return {
    limite: limite ?? LIMITE_PAGINA_DEFECTO,
    offset: offset ?? 0,
  };
}
