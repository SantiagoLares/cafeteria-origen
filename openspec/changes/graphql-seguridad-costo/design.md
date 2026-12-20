# Diseño: límite de costo y paginación opcional en consultas

## Regla de costo máximo (`src/graphql/seguridad.ts`)
Se implementa `reglaCostoMaximo(costoMaximo = COSTO_MAXIMO): ValidationRule` usando únicamente `graphql` (sin dependencias externas) y se registra en `reglasDeValidacion()`.

### Modelo de cálculo de costo
Al validar cada `OperationDefinition` del AST, se recorre su `SelectionSet` conociendo el tipo de salida de cada campo desde el esquema (`context.getSchema()`):
- **Campo escalar u objeto simple** (ej. `id`, `nombre`, `mesa`, `producto`, `variedad`): costo propio `1` más el costo de sus hijos.
- **Campo que devuelve una lista** (`isListType(getNullableType(fieldDef.type))`, como `productos`, `pedidos`, `Mesa.pedidos`, `Pedido.items`, `resenas`, `usuarios`, `reportePorOrigen`):
  - Si recibe un argumento literal `limite` (nodo `IntValue` entero positivo), usa ese valor como factor multiplicador del subárbol (`factor = valorLimite`).
  - Si no recibe `limite` (o viene por variable), usa `FACTOR_LISTA_DEFECTO = 10`.
  - Costo del campo lista = `1 + factor * costoDeSusHijos` (si no tiene hijos o costoDeSusHijos es 0, `1 + factor`).
- **Fragmentos**: se expanden tanto `FragmentSpread` (buscándolos con `context.getFragment(nombre)` y llevando un conjunto de visitados para evitar ciclos) como `InlineFragment`, de modo que no se pueda evadir el límite escondiendo selecciones dentro de fragmentos.
- **Tope por operación**: `COSTO_MAXIMO = 4000`.
  - Consultas legítimas quedan holgadamente dentro del presupuesto: catálogo completo (`productos` con 9 campos = `91`), `productos(limite: 50)` (= `451`), `pedido(id)` completo (= `125`), `pedidos(limite: 20)` con mesa, ítems y producto (= `1341` a `2561`), `pedidos(limite: 50)` con mesa, ítems y producto (= `3351`).
  - Consultas abusivas se bloquean de inmediato: ciclos de listas como `pedidos -> mesa -> pedidos -> items -> producto` superan `4000` (desde `4221` en 2 niveles hasta `51221` en 3 niveles), `pedidos(limite: 50) -> mesa -> pedidos(limite: 50)` llega a `5101`, y repetir decenas de listas en la misma operación también excede `4000`.

### Respuesta ante exceso de costo
Cuando el costo acumulado de la operación supera `costoMaximo`, la regla reporta un `GraphQLError` con:
- mensaje en castellano: `'La consulta supera el costo máximo permitido.'`
- `extensions: { code: 'TOO_MANY_REQUESTS' }`

Como `TOO_MANY_REQUESTS` ya está incluido en `CODIGOS_PUBLICOS` de `formatearError` y la regla corre en la fase de validación de Apollo Server, la operación se rechaza antes de invocar ningún resolver ni ejecutar ninguna consulta SQL.

## Paginación opcional (`limite` y `offset`)
### Contrato SDL (`src/graphql/schema.graphql`)
Se agregan argumentos opcionales `limite: Int` y `offset: Int` en:
- `Query.productos(filtro: FiltroProductos, limite: Int, offset: Int): [Producto!]!`
- `Query.pedidos(mesaId: Int, estado: EstadoPedido, limite: Int, offset: Int): [Pedido!]!`
- `Mesa.pedidos(estado: EstadoPedido, limite: Int, offset: Int): [Pedido!]!`

Después de actualizar el esquema se ejecuta `npm run codegen` para regenerar `src/graphql/generated/tipos.ts`.

### Validación centralizada (`src/graphql/validacion.ts`)
Se define un helper reutilizable `validarPaginacion({ limite, offset })` con Zod:
- `limite`: entero entre `1` y `50` (`z.number().int().min(1).max(50)`), opcional; por defecto `50` (`LIMITE_PAGINA_DEFECTO = 50`).
- `offset`: entero mayor o igual a `0` (`z.number().int().min(0)`), opcional; por defecto `0`.
- Cualquier valor fuera de rango (`limite <= 0`, `limite > 50`, `offset < 0`) dispara `errorApi('BAD_USER_INPUT', ...)` con mensaje en castellano.

### Aplicación en resolvers y servicios
- `Query.productos` (`src/graphql/resolvers/producto.ts`): valida paginación con `validarPaginacion`, aplica los filtros (incluido `precioMax` sobre el precio de `calcularPrecio()`) sobre el orden determinista del servicio (`tipo, variedad NULLS FIRST, id`) y recorta `[offset, offset + limite]`.
- `Mesa.pedidos` (`src/graphql/resolvers/pedido.ts`): valida paginación con `validarPaginacion`, carga los pedidos de la mesa vía `ctx.loaders.pedidosPorMesaId.load(mesa.id)` (ordenados por `id DESC`), filtra por `estado` si corresponde y recorta `[offset, offset + limite]`.
- `Query.pedidos` (`src/services/pedidos.service.ts` y `src/graphql/resolvers/cola.ts`): `pedidos.service.ts` expone listado parametrizado con `LIMIT $n OFFSET $m` (orden `id DESC`) y `validarPaginacion` valida los argumentos en el resolver antes de consultar la base (coordinando con el integrante 3, dueño de `cola.ts`, para mantener `exigirRol` en el mismo resolver).

## Riesgos
- **Límite por variable**: durante la validación estática no se conocen los valores de variables GraphQL (`limite: $n`), por lo que la regla de costo usa `FACTOR_LISTA_DEFECTO = 10`; el riesgo queda acotado porque en ejecución Zod rechaza cualquier `limite > 50` con `BAD_USER_INPUT` y la profundidad máxima (falla 27, integrante 3) frena el anidamiento profundo.
- **Sin paginación explícita**: imponer `limite` por defecto en `50` evita respuestas ilimitadas sin romper clientes actuales (el catálogo inicial tiene 20 productos).
- **Documentación**: registrar la falla 28 en `SEGURIDAD-GRAPHQL.md` con observación manual en `localhost`, corrección, test y reflexión.
