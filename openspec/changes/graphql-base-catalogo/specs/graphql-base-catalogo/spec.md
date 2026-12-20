# Especificación: API GraphQL base, catálogo y precio

## ADDED Requirements

### Requirement: Un único endpoint GraphQL (funcionalidad 1)
Toda la API vive en `POST /graphql`. Las mutaciones nunca se aceptan por `GET`. Un error esperado lleva `extensions.code` y un mensaje en castellano; un error inesperado responde `INTERNAL_SERVER_ERROR` con un mensaje genérico, sin stack ni SQL. Las operaciones sensibles usan `exigirRol`.

Códigos: `BAD_USER_INPUT`, `NOT_FOUND`, `UNAUTHENTICATED`, `FORBIDDEN`, `TOO_MANY_REQUESTS`, `INTERNAL_SERVER_ERROR`.

#### CA-1: el endpoint responde consultas
- **Dado** el servidor levantado
- **Cuando** se hace `POST /graphql` con `{ productos { id } }`
- **Entonces** responde 200 y `data.productos` es una lista

#### CA-2: las mutaciones no se aceptan por GET
- **Dado** el servidor levantado
- **Cuando** se hace `GET /graphql?query=mutation { logout }`
- **Entonces** responde 405 y la mutación no se ejecuta

#### CA-3: un error esperado conserva código y mensaje
- **Dado** un error creado con `errorApi('NOT_FOUND', 'El producto no existe')`
- **Cuando** pasa por `formatearError`
- **Entonces** conserva el mensaje y `extensions.code` es `NOT_FOUND`

#### CA-4: un error inesperado no filtra nada
- **Dado** un error interno cuyo mensaje trae detalle de SQL y un stack
- **Cuando** pasa por `formatearError`
- **Entonces** el mensaje es `Error interno del servidor.`, el código es `INTERNAL_SERVER_ERROR` y la respuesta no incluye el SQL ni el stack

#### CA-5: sin sesión se rechaza
- **Dado** un contexto sin usuario
- **Cuando** se llama a `exigirRol(contexto, 'admin')`
- **Entonces** lanza un error con código `UNAUTHENTICATED`

#### CA-6: con rol insuficiente se rechaza
- **Dado** un contexto con un usuario `cliente`
- **Cuando** se llama a `exigirRol(contexto, 'admin')`
- **Entonces** lanza un error con código `FORBIDDEN`

#### CA-7: con el rol permitido se continúa
- **Dado** un contexto con un usuario `barista`
- **Cuando** se llama a `exigirRol(contexto, 'barista', 'admin')`
- **Entonces** devuelve el usuario de la sesión

### Requirement: Catálogo con filtros (funcionalidad 2)
`productos(filtro)` filtra por tipo, origen, texto y precio máximo, siempre con consultas parametrizadas. `producto(id)` devuelve `null` si el producto no existe.

```graphql
input FiltroProductos { tipo: TipoProducto origen: String texto: String precioMax: Int }
type Query {
  productos(filtro: FiltroProductos): [Producto!]!
  producto(id: ID!): Producto
}
```

#### CA-8: sin filtro devuelve todo el catálogo
- **Dado** el catálogo inicial
- **Cuando** se consulta `productos` sin filtro
- **Entonces** devuelve 20 productos

#### CA-9: filtra por tipo
- **Dado** el catálogo inicial
- **Cuando** se consulta `productos(filtro: { tipo: EXPRESO })`
- **Entonces** devuelve 9 productos y todos son `EXPRESO`

#### CA-10: filtra por origen
- **Dado** el catálogo inicial
- **Cuando** se consulta con `origen: "Colombia"`
- **Entonces** devuelve 6 productos, todos con variedad Colombia

#### CA-11: filtra por texto
- **Dado** el catálogo inicial
- **Cuando** se consulta con `texto: "muffin"`
- **Entonces** devuelve 1 producto: `Muffin de chocolate`

#### CA-12: filtra por precio máximo
- **Dado** el catálogo inicial
- **Cuando** se consulta con `precioMax: 4100`
- **Entonces** devuelve `Filtrado Pocillo Brasil` y `Muffin de chocolate`, y ninguno supera 4100

#### CA-13: un origen inexistente devuelve una lista vacía
- **Dado** el catálogo inicial
- **Cuando** se consulta con `origen: "Narnia"`
- **Entonces** devuelve una lista vacía y no hay errores

#### CA-14: una inyección SQL en el texto no hace daño
- **Dado** el catálogo inicial
- **Cuando** se consulta con `texto: "' OR 1=1 --"`
- **Entonces** devuelve una lista vacía y una consulta posterior sigue devolviendo 20 productos

#### CA-15: un precio máximo negativo se rechaza
- **Dado** el catálogo inicial
- **Cuando** se consulta con `precioMax: -5`
- **Entonces** responde un error con código `BAD_USER_INPUT`

#### CA-16: producto por id
- **Dado** un producto existente
- **Cuando** se consulta `producto(id)` con su id
- **Entonces** devuelve ese producto

#### CA-17: producto inexistente
- **Dado** el catálogo inicial
- **Cuando** se consulta `producto(id: "99999")` o con un id no numérico
- **Entonces** devuelve `null` y no hay errores

### Requirement: Precio del dominio (funcionalidad 3)
`Producto.precio` sale de `calcularPrecio()`: gramos por precio del gramo más precio base. Ni la API ni el front lo recalculan.

#### CA-18: el expreso mediano de Colombia vale 7360
- **Dado** el catálogo inicial
- **Cuando** se consulta `Espresso Mediano Colombia`
- **Entonces** su `precio` es 7360

#### CA-19: se respeta la tabla de precios del catálogo
- **Dado** el catálogo inicial
- **Cuando** se consultan todos los productos
- **Entonces** `Espresso Pocillo Brasil` vale 5020, `Espresso Taza grande Etiopía` 11140, `Filtrado Pocillo Brasil` 4040, `Filtrado Taza grande Etiopía` 9200, `Muffin de chocolate` 2500 y `Porción de torta selva negra` 4200

#### CA-20: variedad y pastelería
- **Dado** el catálogo inicial
- **Cuando** se consulta un café de Colombia y un producto de pastelería
- **Entonces** el café trae `variedad.nombre` "Colombia" con la descripción de sus notas, y la pastelería trae `variedad`, `tamanio` y `gramosCafe` en `null`
