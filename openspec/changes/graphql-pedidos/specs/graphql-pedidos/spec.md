# Especificación: pedidos, mesas y carga sin N+1

## ADDED Requirements

### Requirement: Esquema de mesas y estados de pedido
La base de datos incluye la tabla `mesas` (`id`, `numero` único) y la columna opcional `mesa_id` en `pedidos` (clave foránea a `mesas`, nula cuando el pedido es para retirar en barra). Los pedidos utilizan los estados del esquema GraphQL (`PENDIENTE`, `EN_PREPARACION`, `LISTO`, `ENTREGADO`, `CANCELADO`), con valor inicial `PENDIENTE`.

```graphql
enum EstadoPedido { PENDIENTE EN_PREPARACION LISTO ENTREGADO CANCELADO }

type Mesa {
  id: ID!
  numero: Int!
  pedidos(estado: EstadoPedido): [Pedido!]!
}
```

#### CA-1: tabla de mesas y carga inicial idempotente
- **Dado** una base inicializada con `01-esquema.sql` y `inicializarBase()`
- **Cuando** se ejecuta `inicializarBase()` una o más veces
- **Entonces** la tabla `mesas` existe con números únicos y conserva las mesas iniciales sin duplicarlas

#### CA-2: columna `mesa_id` opcional y estado inicial `PENDIENTE`
- **Dado** el esquema de `01-esquema.sql`
- **Cuando** se inserta un pedido sin `mesa_id` ni `estado` explícito
- **Entonces** `mesa_id` queda en `NULL` y `estado` toma el valor `PENDIENTE`

### Requirement: Creación de pedidos (funcionalidad 4)
`Mutation.crearPedido` permite crear un pedido sin exigir sesión. Acepta `mesaId` opcional y entre 1 y 20 ítems, cada uno con `cantidad` entera entre 1 y 20. El subtotal de cada ítem y el total del pedido se calculan únicamente con `calcularPrecio()` de `src/catalogo.ts`. El pedido nace en estado `PENDIENTE`. Ante cualquier dato fuera de rango o una mesa o producto inexistente (o inactivo), responde con `extensions.code: BAD_USER_INPUT` y mensaje en castellano, sin crear registros parciales.

```graphql
input ItemPedidoInput {
  productoId: ID!
  cantidad: Int!
}

input NuevoPedidoInput {
  mesaId: Int
  items: [ItemPedidoInput!]!
}

type ItemPedido {
  producto: Producto!
  cantidad: Int!
  subtotal: Int!
}

type Pedido {
  id: ID!
  mesa: Mesa # null = para retirar en la barra
  estado: EstadoPedido!
  items: [ItemPedido!]!
  total: Int!
  creadoEn: String! # ISO 8601
}

type Mutation {
  crearPedido(input: NuevoPedidoInput!): Pedido!
}
```

Códigos de error esperados: `BAD_USER_INPUT`.

#### CA-3: crear pedido para barra sin sesión
- **Dado** el catálogo inicial y un contexto sin usuario autenticado
- **Cuando** se ejecuta `crearPedido` sin `mesaId` con 2 unidades de `Espresso Pocillo Colombia` (\$5740) y 1 unidad de `Muffin de chocolate` (\$2500)
- **Entonces** responde sin errores con `estado` igual a `PENDIENTE`, `mesa` igual a `null`, 2 ítems con subtotales `11480` y `2500`, `total` igual a `13980` y `creadoEn` en formato ISO 8601

#### CA-4: crear pedido asociado a una mesa existente
- **Dado** una mesa existente en la tabla `mesas` (por ejemplo mesa número 3)
- **Cuando** se ejecuta `crearPedido` con su `mesaId` y un ítem válido
- **Entonces** devuelve el pedido con `estado` igual a `PENDIENTE` y `mesa` con el `id` y `numero` de esa mesa

#### CA-5: subtotales y total salen de `calcularPrecio()`
- **Dado** el catálogo inicial
- **Cuando** se crea un pedido combinando `Espresso Mediano Colombia` (\$7360, cantidad 2), `Filtrado Pocillo Brasil` (\$4040, cantidad 1) y `Porción de torta selva negra` (\$4200, cantidad 3)
- **Entonces** los subtotales son `14720`, `4040` y `12600`, y `total` es `31360`

#### CA-6: lista de ítems vacía se rechaza
- **Dado** un input de pedido con `items: []`
- **Cuando** se ejecuta `crearPedido`
- **Entonces** responde un error con `extensions.code` igual a `BAD_USER_INPUT`, mensaje en castellano y no se guarda ningún pedido en la base

#### CA-7: más de 20 ítems se rechaza
- **Dado** un input de pedido con 21 ítems válidos
- **Cuando** se ejecuta `crearPedido`
- **Entonces** responde un error con `extensions.code` igual a `BAD_USER_INPUT` y no se guarda ningún pedido en la base

#### CA-8: cantidad fuera de rango se rechaza
- **Dado** un ítem con `cantidad` igual a `0`, `-2` o `21`
- **Cuando** se ejecuta `crearPedido`
- **Entonces** en cada caso responde un error con `extensions.code` igual a `BAD_USER_INPUT`

#### CA-9: mesa inexistente o inválida se rechaza
- **Dado** un `mesaId` que no existe en `mesas` (por ejemplo `99999`) o no positivo (`0`, `-1`)
- **Cuando** se ejecuta `crearPedido`
- **Entonces** responde un error con `extensions.code` igual a `BAD_USER_INPUT` y no se guarda el pedido

#### CA-10: producto inexistente, inactivo o id inválido se rechaza sin datos parciales
- **Dado** un pedido con un primer ítem válido y un segundo ítem con `productoId` inexistente (`"99999"`), de un producto con `activo = false` o no numérico (`"abc"`)
- **Cuando** se ejecuta `crearPedido`
- **Entonces** responde un error con `extensions.code` igual a `BAD_USER_INPUT` y no queda guardado ni el pedido ni ningún ítem

### Requirement: Consulta de pedido por id (funcionalidad 5)
`Query.pedido(id)` devuelve el pedido con su estado, ítems (producto, cantidad y subtotal), mesa y total sin exigir sesión. Si el id no existe o no es un entero positivo válido, devuelve `null` sin errores.

```graphql
type Query {
  pedido(id: ID!): Pedido
}
```

#### CA-11: consultar un pedido existente con mesa sin sesión
- **Dado** un pedido previamente creado para una mesa existente y un contexto sin sesión
- **Cuando** se consulta `pedido(id)` pidiendo `id`, `estado`, `mesa { id numero }`, `items { producto { id nombre precio } cantidad subtotal }`, `total` y `creadoEn`
- **Entonces** devuelve el pedido completo con sus datos exactos y sin errores

#### CA-12: consultar un pedido de barra sin sesión
- **Dado** un pedido creado sin `mesaId`
- **Cuando** se consulta `pedido(id)`
- **Entonces** devuelve `mesa` en `null` y el resto de los campos completos

#### CA-13: pedido inexistente o id no numérico devuelve `null`
- **Dado** la base inicializada
- **Cuando** se consulta `pedido(id: "99999")`, `pedido(id: "abc")` o `pedido(id: "-1")`
- **Entonces** en todos los casos responde `data.pedido` igual a `null` y sin errores

### Requirement: Carga en lote sin N+1 (funcionalidad 10)
Los campos relacionales (`Pedido.mesa`, `Pedido.items`, `ItemPedido.producto` y `Mesa.pedidos`) resuelven sus lecturas mediante DataLoaders creados por petición (`mesaPorId`, `itemsPorPedidoId`, `pedidosPorMesaId` y `productoPorId`) usando consultas parametrizadas con `ANY($1::int[])`. Traer 20 pedidos con sus mesas, ítems y productos debe ejecutar como máximo 6 consultas SQL.

```graphql
type Mesa {
  id: ID!
  numero: Int!
  pedidos(estado: EstadoPedido): [Pedido!]!
}

type Pedido {
  id: ID!
  mesa: Mesa
  estado: EstadoPedido!
  items: [ItemPedido!]!
  total: Int!
  creadoEn: String!
}
```

#### CA-14: `mesaPorId` agrupa lecturas en una consulta SQL
- **Dado** varias mesas existentes en la base y un conjunto de loaders nuevo
- **Cuando** se solicita `mesaPorId.load` para varios IDs existentes y un ID inexistente en el mismo tick
- **Entonces** se ejecuta una sola consulta SQL a `mesas` y se devuelven las mesas en el orden pedido, con `null` para el ID inexistente

#### CA-15: `itemsPorPedidoId` agrupa ítems en una consulta SQL
- **Dado** varios pedidos con ítems y un pedido sin ítems
- **Cuando** se solicita `itemsPorPedidoId.load` para todos sus IDs en el mismo tick
- **Entonces** se ejecuta una sola consulta SQL a `pedido_items` y cada pedido recibe su lista de ítems (`[]` si no tiene)

#### CA-16: `pedidosPorMesaId` agrupa pedidos por mesa y filtra por estado
- **Dado** varias mesas con pedidos en distintos estados y una mesa sin pedidos
- **Cuando** se solicita `pedidosPorMesaId.load` para todas las mesas en el mismo tick, y se consulta `Mesa.pedidos(estado: PENDIENTE)`
- **Entonces** la carga de pedidos por mesa ejecuta una sola consulta SQL, la mesa sin pedidos devuelve `[]` y el argumento `estado` devuelve solo los pedidos en ese estado

#### CA-17: traer 20 pedidos con mesas, ítems y productos hace como máximo 6 consultas SQL
- **Dado** 20 pedidos cargados en la base con sus mesas, múltiples ítems y productos distintos
- **Cuando** se consultan los 20 pedidos solicitando `id`, `estado`, `total`, `mesa { id numero }` e `items { cantidad subtotal producto { id nombre precio } }` en una operación GraphQL
- **Entonces** devuelve los 20 pedidos completos y el total de llamadas a `db.query` durante la operación es menor o igual a 6

#### CA-18: la caché de los loaders no se comparte entre peticiones
- **Dado** dos contextos independientes creados para dos peticiones distintas
- **Cuando** se carga un pedido o mesa en la primera petición, se modifica en la base y se vuelve a consultar en la segunda petición
- **Entonces** la segunda petición lee el dato actualizado de la base y no el valor cacheado de la primera
