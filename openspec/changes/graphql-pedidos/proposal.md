# Propuesta: pedidos, mesas y carga sin N+1

## Por qué
Hoy el flujo de pedidos vive en endpoints REST que no modelan las mesas como entidad, usan estados viejos en minúsculas (`abierto`, `preparando`) y obligan a consultas separadas o redundantes para mostrar cada pedido con su mesa, sus ítems y sus productos. Migrar la creación y consulta de pedidos a GraphQL con DataLoaders permite resolver todo el grafo de un pedido en una sola petición sin multiplicar consultas SQL (problema N+1).

## Qué cambia
- Esquema de base de datos (`docker/initdb/01-esquema.sql` y `src/inicializar.ts`): se crea la tabla `mesas`, se agrega la columna opcional `mesa_id` en `pedidos` y se adoptan los estados nuevos (`PENDIENTE`, `EN_PREPARACION`, `LISTO`, `ENTREGADO`, `CANCELADO`), con valor inicial `PENDIENTE`.
- Creación de pedidos (`Mutation.crearPedido`, funcionalidad 4): `mesaId` opcional (nulo para retirar en barra), entre 1 y 20 ítems, cantidad entera entre 1 y 20, precio y total calculados exclusivamente desde `calcularPrecio()`, estado inicial `PENDIENTE` y error `BAD_USER_INPUT` ante mesa o producto inexistente.
- Consulta de pedido por id (`Query.pedido`, funcionalidad 5): devuelve el pedido con estado, ítems, mesa y total sin exigir sesión; devuelve `null` si el id no existe o no es numérico.
- Carga en lote sin N+1 (funcionalidad 10): se agregan los DataLoaders `mesaPorId`, `itemsPorPedidoId` y `pedidosPorMesaId` en `src/graphql/loaders.ts` (junto al existente `productoPorId`) para que traer 20 pedidos con mesas, ítems y productos ejecute como máximo 6 consultas SQL.
- Resolvers de `Query.pedido`, `Mutation.crearPedido`, `Pedido`, `ItemPedido` y `Mesa` en `src/graphql/resolvers/pedido.ts`, con mappers tipados en `codegen.ts` (sin `any`).

## Qué no cambia
`calcularPrecio()` en `src/catalogo.ts`, el catálogo de productos, las sesiones y cookies, el formato de errores (`errorApi` / `formatearError`) y las rutas REST existentes de pedidos (que conservan las columnas `mesa` y `cliente` hasta terminar la migración del front).

## Fuera de alcance (lo hacen otros integrantes o cambios separados)
- `Query.pedidos`, `Mutation.cambiarEstadoPedido` y autorización de la cola de la barra (integrante 3, falla 30).
- Regla de costo máximo y paginación opcional en listas (cambio `graphql-seguridad-costo`, falla 28).
- Reseñas, sesión, panel de administración y migración del frontend.

## Impacto
Cambios en `docker/initdb/01-esquema.sql`, `src/inicializar.ts`, `src/tipos.ts`, `src/validacion.ts`, `src/services/pedidos.service.ts`, `src/graphql/loaders.ts`, `src/graphql/resolvers/pedido.ts`, `codegen.ts` y tipos regenerados en `src/graphql/generated/tipos.ts`.
