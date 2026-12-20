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

export const PROFUNDIDAD_MAXIMA = 6;

interface NivelSeleccion {
  seleccion: SelectionSetNode;
  profundidad: number;
}

/**
 * Comprueba la profundidad de los campos de una operación.
 * Los fragmentos no agregan niveles; sus campos sí.
 */
function superaProfundidad(
  contexto: ValidationContext,
  seleccion: SelectionSetNode,
  maximo: number,
): boolean {
  const pendientes: NivelSeleccion[] = [
    {
      seleccion,
      profundidad: 0,
    },
  ];

  const fragmentosVisitados = new Set<string>();

  while (pendientes.length > 0) {
    const actual = pendientes.pop();

    if (!actual) {
      break;
    }

    for (const nodo of actual.seleccion.selections) {
      if (nodo.kind === Kind.FIELD) {
        const nombre = nodo.name.value;

        // Conserva la introspección permitida en desarrollo.
        // Su habilitación se controla por separado.
        if (
          actual.profundidad === 0 &&
          (nombre === '__schema' || nombre === '__type')
        ) {
          continue;
        }

        const profundidad = actual.profundidad + 1;

        if (profundidad > maximo) {
          return true;
        }

        if (nodo.selectionSet) {
          pendientes.push({
            seleccion: nodo.selectionSet,
            profundidad,
          });
        }
      } else if (nodo.kind === Kind.INLINE_FRAGMENT) {
        pendientes.push({
          seleccion: nodo.selectionSet,
          profundidad: actual.profundidad,
        });
      } else if (nodo.kind === Kind.FRAGMENT_SPREAD) {
        const nombre = nodo.name.value;

        const clave = `${nombre}:${actual.profundidad}`;

        if (fragmentosVisitados.has(clave)) {
          continue;
        }

        fragmentosVisitados.add(clave);

        const fragmento = contexto.getFragment(nombre);

        if (fragmento) {
          pendientes.push({
            seleccion: fragmento.selectionSet,
            profundidad: actual.profundidad,
          });
        }
      }
    }
  }

  return false;
}

/** Falla 27: limita la profundidad antes de ejecutar resolvers. */
export function reglaProfundidadMaxima(
  maximo = PROFUNDIDAD_MAXIMA,
): ValidationRule {
  return (contexto) => ({
    OperationDefinition(operacion) {
      if (
        superaProfundidad(
          contexto,
          operacion.selectionSet,
          maximo,
        )
      ) {
        contexto.reportError(
          new GraphQLError(
            `La consulta supera la profundidad máxima permitida de ${maximo} niveles.`,
            {
              nodes: operacion,
              extensions: {
                code: 'TOO_MANY_REQUESTS',
              },
            },
          ),
        );
      }
    },
  });
}

export const MAXIMO_ALIAS = 10;

/**
 * Falla 26: limita la cantidad de campos con alias de un documento
 * (operaciones y fragmentos). Sin este límite, una sola petición podría traer
 * cien `login` con alias. Se rechaza en la validación, antes de ejecutar nada.
 */
export function reglaAliasMaximo(maximo = MAXIMO_ALIAS): ValidationRule {
  return (contexto) => {
    let cantidad = 0;
    return {
      Field(campo) {
        if (campo.alias) {
          cantidad += 1;
        }
      },
      Document: {
        leave(documento) {
          if (cantidad > maximo) {
            contexto.reportError(
              new GraphQLError(
                `La consulta supera el máximo de ${maximo} alias por operación.`,
                { nodes: documento, extensions: { code: 'TOO_MANY_REQUESTS' } },
              ),
            );
          }
        },
      },
    };
  };
}

interface OpcionesLimite {
  maximo: number;
  ventanaMs: number;
  ahora?: () => number;
}

interface RegistroIntentos {
  intentos: number;
  reiniciaEn: number;
}

/**
 * Contador de intentos por clave (la IP) dentro de una ventana de tiempo.
 * Falla 12 del TP4 en GraphQL: se cuenta cada intento de login, no cada
 * petición HTTP, porque una petición puede traer varios `login` con alias.
 */
export class LimiteIntentos {
  private readonly registros = new Map<string, RegistroIntentos>();
  private readonly maximo: number;
  private readonly ventanaMs: number;
  private readonly ahora: () => number;

  constructor({ maximo, ventanaMs, ahora = Date.now }: OpcionesLimite) {
    this.maximo = maximo;
    this.ventanaMs = ventanaMs;
    this.ahora = ahora;
  }

  /**
   * Reserva un intento ANTES de verificar la contraseña (así varias peticiones
   * en paralelo no pasan todas el control). Devuelve false si ya no quedan.
   */
  registrarIntento(clave: string): boolean {
    const ahora = this.ahora();
    let registro = this.registros.get(clave);
    if (!registro || ahora >= registro.reiniciaEn) {
      registro = { intentos: 0, reiniciaEn: ahora + this.ventanaMs };
      this.registros.set(clave, registro);
    }
    if (registro.intentos >= this.maximo) {
      return false;
    }
    registro.intentos += 1;
    return true;
  }

  /** Devuelve el intento reservado por un login correcto: esos no cuentan. */
  descontar(clave: string): void {
    const registro = this.registros.get(clave);
    if (registro && registro.intentos > 0) {
      registro.intentos -= 1;
    }
  }

  reiniciar(): void {
    this.registros.clear();
  }
}

/** Igual que el TP4: 5 intentos fallidos por IP cada 15 minutos. */
export const limiteLogin = new LimiteIntentos({ maximo: 5, ventanaMs: 15 * 60 * 1000 });

/**
 * Reglas de validación que se aplican a cada operación antes de ejecutarla.
 * Cada integrante agrega la suya en su sección:
 */
export function reglasDeValidacion(): ValidationRule[] {
  return [
    // Falla 26, abuso de alias (integrante 4)
    reglaAliasMaximo(),

    // Falla 28, consultas costosas (integrante 2)
    reglaCostoMaximo(),

    // Falla 27, consultas profundas (integrante 3)
    reglaProfundidadMaxima(),
  ];
}
