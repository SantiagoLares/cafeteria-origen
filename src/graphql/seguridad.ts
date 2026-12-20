import {
  GraphQLError,
  Kind,
  type FieldNode,
  type GraphQLFormattedError,
  type GraphQLNamedType,
  type GraphQLObjectType,
  type GraphQLOutputType,
  type GraphQLSchema,
  type OperationDefinitionNode,
  type SelectionSetNode,
  type ValidationContext,
  type ValidationRule,
} from 'graphql';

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

export const COSTO_MAXIMO = 1500;
export const FACTOR_LISTA_DEFECTO = 10;

function leerCodigoPublico(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const conExtensiones = error as { extensions?: Record<string, unknown> };
  const codigo = conExtensiones.extensions?.code;
  return typeof codigo === 'string' && CODIGOS_PUBLICOS.has(codigo) ? codigo : undefined;
}

/**
 * Apollo Server 4 envuelve los errores de ValidationRule en ValidationError
 * sobrescribiendo extensions.code con GRAPHQL_VALIDATION_FAILED y guardando el
 * GraphQLError original en originalError. Si ese error original ya traía un
 * código público propio (como TOO_MANY_REQUESTS), se respeta.
 */
function codigoDeErrorOriginal(original: unknown): string | undefined {
  if (!original || typeof original !== 'object' || !('originalError' in original)) {
    return undefined;
  }
  return leerCodigoPublico((original as { originalError?: unknown }).originalError);
}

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
  const codigo = codigoDeErrorOriginal(original) ?? formateado.extensions?.code;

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

interface TipoConCampos {
  getFields(): Record<string, { type: GraphQLOutputType }>;
}

interface TipoEnvuelto {
  ofType: GraphQLOutputType;
}

/**
 * Inspecciona tipos GraphQL sin usar `instanceof` entre módulos CJS/ESM
 * (Apollo Server 4 carga `graphql` en ESM mientras Vitest/tsx pueden cargarlo en CJS).
 */
function etiquetaTipo(tipo: unknown): string | undefined {
  if (!tipo || typeof tipo !== 'object') {
    return undefined;
  }
  const tag = (tipo as { [Symbol.toStringTag]?: unknown })[Symbol.toStringTag];
  return typeof tag === 'string' ? tag : undefined;
}

function esTipoConCampos(tipo: unknown): tipo is TipoConCampos {
  const tag = etiquetaTipo(tipo);
  return tag === 'GraphQLObjectType' || tag === 'GraphQLInterfaceType';
}

function desenvolverNoNulo(tipo: GraphQLOutputType): GraphQLOutputType {
  let actual: GraphQLOutputType = tipo;
  while (etiquetaTipo(actual) === 'GraphQLNonNull') {
    actual = (actual as unknown as TipoEnvuelto).ofType;
  }
  return actual;
}

function esTipoLista(tipo: GraphQLOutputType): boolean {
  return etiquetaTipo(desenvolverNoNulo(tipo)) === 'GraphQLList';
}

function obtenerTipoNombrado(tipo: GraphQLOutputType): GraphQLNamedType {
  let actual: GraphQLOutputType = tipo;
  while (etiquetaTipo(actual) === 'GraphQLNonNull' || etiquetaTipo(actual) === 'GraphQLList') {
    actual = (actual as unknown as TipoEnvuelto).ofType;
  }
  return actual as GraphQLNamedType;
}

function tipoRaizOperacion(
  esquema: GraphQLSchema,
  operacion: OperationDefinitionNode,
): GraphQLObjectType | null | undefined {
  switch (operacion.operation) {
    case 'query':
      return esquema.getQueryType();
    case 'mutation':
      return esquema.getMutationType();
    case 'subscription':
      return esquema.getSubscriptionType();
  }
}

function obtenerFactorLista(campo: FieldNode): number {
  const argLimite = campo.arguments?.find((arg) => arg.name.value === 'limite');
  if (argLimite?.value.kind === Kind.INT) {
    const valor = Number.parseInt(argLimite.value.value, 10);
    if (Number.isInteger(valor) && valor > 0) {
      return valor;
    }
  }
  if (argLimite?.value.kind === Kind.VARIABLE) {
    return 50;
  }
  return FACTOR_LISTA_DEFECTO;
}

function calcularCostoCampo(
  contexto: ValidationContext,
  esquema: GraphQLSchema,
  tipoPadre: GraphQLNamedType | null | undefined,
  campo: FieldNode,
  fragmentosVisitados: ReadonlySet<string>,
): number {
  const nombreCampo = campo.name.value;

  // La introspección se controla aparte (falla 25); no debe disparar el límite
  // de costo cuando está habilitada en desarrollo.
  if (nombreCampo === '__schema' || nombreCampo === '__type') {
    return 0;
  }
  if (nombreCampo === '__typename') {
    return 1;
  }

  const definicionCampo = esTipoConCampos(tipoPadre)
    ? tipoPadre.getFields()[nombreCampo]
    : undefined;

  if (!definicionCampo) {
    return 1;
  }

  const tipoSalida = definicionCampo.type;
  const tipoNombrado = obtenerTipoNombrado(tipoSalida);
  const costoHijos = campo.selectionSet
    ? calcularCostoSeleccion(
        contexto,
        esquema,
        tipoNombrado,
        campo.selectionSet,
        fragmentosVisitados,
      )
    : 0;

  if (esTipoLista(tipoSalida)) {
    const factor = obtenerFactorLista(campo);
    return 1 + factor * (costoHijos > 0 ? costoHijos : 1);
  }

  return 1 + costoHijos;
}

function calcularCostoSeleccion(
  contexto: ValidationContext,
  esquema: GraphQLSchema,
  tipoPadre: GraphQLNamedType | null | undefined,
  seleccion: SelectionSetNode,
  fragmentosVisitados: ReadonlySet<string>,
): number {
  let total = 0;

  for (const nodo of seleccion.selections) {
    if (nodo.kind === Kind.FIELD) {
      total += calcularCostoCampo(contexto, esquema, tipoPadre, nodo, fragmentosVisitados);
    } else if (nodo.kind === Kind.INLINE_FRAGMENT) {
      const tipoFragmento = nodo.typeCondition
        ? esquema.getType(nodo.typeCondition.name.value)
        : tipoPadre;
      total += calcularCostoSeleccion(
        contexto,
        esquema,
        tipoFragmento,
        nodo.selectionSet,
        fragmentosVisitados,
      );
    } else if (nodo.kind === Kind.FRAGMENT_SPREAD) {
      const nombreFragmento = nodo.name.value;
      if (fragmentosVisitados.has(nombreFragmento)) {
        continue;
      }
      const fragmento = contexto.getFragment(nombreFragmento);
      if (!fragmento) {
        continue;
      }
      const tipoFragmento = esquema.getType(fragmento.typeCondition.name.value);
      const nuevosVisitados = new Set(fragmentosVisitados);
      nuevosVisitados.add(nombreFragmento);
      total += calcularCostoSeleccion(
        contexto,
        esquema,
        tipoFragmento,
        fragmento.selectionSet,
        nuevosVisitados,
      );
    }
  }

  return total;
}

/**
 * Estima el costo de cada operación antes de ejecutarla (falla 28).
 * Rechaza con TOO_MANY_REQUESTS cualquier operación que supere `costoMaximo`.
 */
export function reglaCostoMaximo(costoMaximo = COSTO_MAXIMO): ValidationRule {
  return (contexto) => ({
    OperationDefinition(operacion) {
      const esquema = contexto.getSchema();
      const tipoRaiz = tipoRaizOperacion(esquema, operacion);
      if (!tipoRaiz) {
        return;
      }

      const costo = calcularCostoSeleccion(
        contexto,
        esquema,
        tipoRaiz,
        operacion.selectionSet,
        new Set(),
      );

      if (costo > costoMaximo) {
        contexto.reportError(
          new GraphQLError('La consulta supera el costo máximo permitido.', {
            nodes: operacion,
            extensions: { code: 'TOO_MANY_REQUESTS' },
          }),
        );
      }
    },
  });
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
    reglaCostoMaximo(),
  ];
}
