# Diseño: base GraphQL, catálogo y precio

## Estructura
- `src/graphql/schema.graphql`: contrato (única fuente de verdad).
- `src/graphql/servidor.ts`: crea el `ApolloServer` (`crearServidor`).
- `src/graphql/contexto.ts`: usuario de la sesión (`obtenerSesion`) y loaders, uno por petición.
- `src/graphql/errores.ts`: `errorApi(codigo, mensaje)`.
- `src/graphql/autorizacion.ts`: `exigirSesion` y `exigirRol`.
- `src/graphql/validacion.ts`: `validar(esquemaZod, dato)`; un error de Zod pasa a `BAD_USER_INPUT`.
- `src/graphql/seguridad.ts`: `formatearError` y las reglas de validación (profundidad, costo, alias).
- `src/graphql/resolvers/`: un archivo por dueño; `index.ts` los combina.

## Resolvers delgados
Validan la entrada, controlan el rol y llaman a `services/`. `Query.productos` usa `catalogo.listar` y `Query.producto` usa `catalogo.obtener`. El precio llega de `calcularPrecio()` dentro del servicio: ni la API ni el front lo recalculan.

## Traducciones entre la base y el esquema
| Base | GraphQL |
|---|---|
| `tipo` espresso, filtrado, pasteleria | `EXPRESO`, `FILTRADO`, `PASTELERIA` |
| `tamano`, `gramos` | `tamanio`, `gramosCafe` |
| `variedad` (texto) | `Variedad { nombre, descripcion }`, con `NOTAS_ORIGEN` |
| filtros `variedad`, `q` | `origen`, `texto` |

`precioMax` se aplica sobre el precio ya calculado, porque el precio no es una columna.

## Errores
Los resolvers lanzan `errorApi(...)`. `formatError` deja pasar solo los códigos conocidos con su mensaje; cualquier otro error responde `INTERNAL_SERVER_ERROR` con un mensaje genérico, sin stack ni SQL.

## Riesgos de seguridad
- Inyección SQL: los filtros viajan como parámetros del servicio, nunca concatenados (falla 2 del TP4).
- Autorización: el helper `exigirRol` se usa en cada resolver sensible, no solo en la query raíz.
- Mutaciones por GET: Apollo las rechaza con 405.
- Introspección y sugerencias: se tratan en el cambio `graphql-seguridad-esquema` (fallas 25 y 31).
