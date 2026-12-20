# Especificación: límite de costo y paginación opcional en consultas

## ADDED Requirements

### Requirement: Límite de costo por operación (falla 28)
Cada operación GraphQL es evaluada antes de ejecutarse por una regla de validación de costo en `src/graphql/seguridad.ts`. Los campos escalares y de objeto suman costo base, y los campos que devuelven listas multiplican el costo de su subárbol según el argumento `limite` literal o un factor por defecto. También se contabilizan los campos dentro de fragmentos nombrados y fragmentos inline. Si el costo total supera el máximo permitido (`COSTO_MAXIMO = 4000`), la operación se rechaza antes de ejecutar resolvers o consultas SQL con `extensions.code: TOO_MANY_REQUESTS` y un mensaje en castellano.

Códigos de error esperados: `TOO_MANY_REQUESTS`.

#### CA-1: una consulta legítima dentro del presupuesto se ejecuta normalmente
- **Dado** el servidor con las reglas de validación activas y el catálogo inicial
- **Cuando** se ejecuta una consulta habitual de catálogo (`productos`) o de un pedido con mesa, ítems y productos
- **Entonces** responde sin errores y devuelve los datos esperados

#### CA-2: una consulta costosa con listas anidadas se rechaza antes de consultar la base
- **Dado** el servidor con las reglas de validación activas
- **Cuando** se envía una consulta que anida listas más allá del costo máximo (por ejemplo `pedidos { mesa { pedidos { items { producto { id nombre precio } } } } }`)
- **Entonces** responde un error con `extensions.code` igual a `TOO_MANY_REQUESTS`, mensaje en castellano, sin `data` y sin ejecutar consultas SQL

#### CA-3: el costo dentro de fragmentos también se contabiliza
- **Dado** el servidor con las reglas de validación activas
- **Cuando** se envía una consulta que supera el costo máximo repartiendo selecciones de listas dentro de fragmentos nombrados (`fragment ...`) o fragmentos inline (`... on Tipo`)
- **Entonces** responde un error con `extensions.code` igual a `TOO_MANY_REQUESTS`

#### CA-4: `limite` incide en el costo estimado de la operación
- **Dado** una consulta con listas anidadas (`pedidos` -> `mesa` -> `pedidos`)
- **Cuando** se acota con `limite` pequeño (por ejemplo `limite: 5`) frente a pedir `limite: 50` en ambos niveles
- **Entonces** la consulta acotada dentro del presupuesto pasa la validación de costo, mientras que la versión con `limite: 50` en ambos niveles es rechazada con `extensions.code: TOO_MANY_REQUESTS`

### Requirement: Paginación opcional en listas (falla 28)
`Query.productos`, `Query.pedidos` y `Mesa.pedidos` aceptan los argumentos opcionales `limite: Int` y `offset: Int`. Si se omiten, se aplica `offset: 0` y un límite por defecto de `50`. Si `limite` no es un entero entre `1` y `50` inclusive, o si `offset` es menor que `0`, el servidor rechaza la operación con `extensions.code: BAD_USER_INPUT` y mensaje en castellano.

```graphql
type Mesa {
  id: ID!
  numero: Int!
  pedidos(estado: EstadoPedido, limite: Int, offset: Int): [Pedido!]!
}

type Query {
  productos(filtro: FiltroProductos, limite: Int, offset: Int): [Producto!]!
  pedidos(mesaId: Int, estado: EstadoPedido, limite: Int, offset: Int): [Pedido!]!
}
```

Códigos de error esperados: `BAD_USER_INPUT`.

#### CA-5: `productos` sin paginación mantiene el comportamiento actual
- **Dado** el catálogo inicial de 20 productos
- **Cuando** se consulta `productos` sin `limite` ni `offset`
- **Entonces** devuelve los 20 productos sin errores

#### CA-6: `productos` pagina con `limite` y `offset`
- **Dado** el catálogo inicial de 20 productos
- **Cuando** se consulta `productos(limite: 5, offset: 0)` y luego `productos(limite: 5, offset: 5)`
- **Entonces** cada consulta devuelve exactamente 5 productos y no hay IDs repetidos entre ambas páginas

#### CA-7: `productos` rechaza `limite` u `offset` fuera de rango
- **Dado** el catálogo inicial
- **Cuando** se consulta `productos` con `limite: 0`, `limite: -1`, `limite: 51` o `offset: -1`
- **Entonces** en todos los casos responde un error con `extensions.code` igual a `BAD_USER_INPUT` y mensaje en castellano

#### CA-8: `Mesa.pedidos` pagina respetando el filtro opcional de estado
- **Dado** una mesa con 6 pedidos en estado `PENDIENTE`
- **Cuando** se consulta `Mesa.pedidos(estado: PENDIENTE, limite: 2, offset: 2)` y también `Mesa.pedidos` sin argumentos de paginación
- **Entonces** la consulta paginada devuelve exactamente 2 pedidos correspondientes a la segunda página y la consulta sin argumentos devuelve los 6 pedidos (hasta el tope por defecto de 50)

#### CA-9: `Mesa.pedidos` rechaza `limite` u `offset` fuera de rango
- **Dado** un pedido asociado a una mesa existente
- **Cuando** se consulta `Mesa.pedidos` con `limite: 0`, `limite: 51` o `offset: -1`
- **Entonces** en cada caso responde un error con `extensions.code` igual a `BAD_USER_INPUT`

#### CA-10: `pedidos` pagina respetando los filtros opcionales
- **Dado** varios pedidos en la base y un usuario autorizado (`BARISTA`, `MOZO` o `ADMIN`)
- **Cuando** se consulta `pedidos(limite: 3, offset: 0)` y luego `pedidos(limite: 3, offset: 3)`
- **Entonces** cada consulta devuelve exactamente 3 pedidos en orden consistente sin superposición, y sin argumentos devuelve hasta 50 pedidos

#### CA-11: `pedidos` rechaza `limite` u `offset` fuera de rango
- **Dado** un usuario autorizado (`BARISTA`, `MOZO` o `ADMIN`)
- **Cuando** se consulta `pedidos` con `limite: 0`, `limite: -5`, `limite: 51` o `offset: -1`
- **Entonces** en cada caso responde un error con `extensions.code` igual a `BAD_USER_INPUT` y mensaje en castellano
