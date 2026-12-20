import type { GraphQLFormattedError, ValidationRule } from 'graphql';

/** Códigos que se pueden mostrar tal cual al cliente. Cualquier otro es un error interno. */
const CODIGOS_PUBLICOS = new Set<string>([
  'BAD_USER_INPUT',
  'NOT_FOUND',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'TOO_MANY_REQUESTS',
  'GRAPHQL_VALIDATION_FAILED',
  'BAD_REQUEST',
]);

/** Frases como «Did you mean "cambiarRol"?» que GraphQL agrega a algunos errores. */
const SUGERENCIA = /\s*Did you mean[^?]*\?/gi;

/**
 * Último filtro de todo error antes de salir al cliente (fallas 21 y 22 del TP4).
 * Un error esperado conserva su mensaje y su código; uno inesperado se reemplaza
 * por un mensaje genérico, sin stack ni detalle de SQL. El detalle queda en el log.
 * Con `ocultarSugerencias` (producción) también se quitan las sugerencias del
 * esquema de los mensajes (falla 31).
 */
export function formatearError(
  formateado: GraphQLFormattedError,
  original: unknown,
  ocultarSugerencias = false,
): GraphQLFormattedError {
  const codigo = formateado.extensions?.code;

  if (typeof codigo === 'string' && CODIGOS_PUBLICOS.has(codigo)) {
    return {
      message: ocultarSugerencias
        ? formateado.message.replace(SUGERENCIA, '')
        : formateado.message,
      locations: formateado.locations,
      path: formateado.path,
      extensions: { code: codigo },
    };
  }

  console.error('[graphql] error interno:', original);
  return {
    message: 'Error interno del servidor.',
    path: formateado.path,
    extensions: { code: 'INTERNAL_SERVER_ERROR' },
  };
}

/**
 * Reglas de validación que se aplican a cada operación antes de ejecutarla.
 * Cada integrante agrega la suya en su sección:
 */
export function reglasDeValidacion(): ValidationRule[] {
  return [
    // Falla 26, abuso de alias (integrante 4)

    // Falla 27, consultas profundas (integrante 3)

    // Falla 28, consultas costosas (integrante 2)
  ];
}
