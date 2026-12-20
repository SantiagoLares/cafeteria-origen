# Tareas: pedidos, mesas y carga sin N+1

Cada tarea nombra el test que la cubre. Orden: spec, test en rojo, feat en verde.

## 1. Base de datos y estados
- [ ] 1.1 Agregar tabla `mesas`, columna `mesa_id` e índice en `docker/initdb/01-esquema.sql`, actualizar estado por defecto a `PENDIENTE` y cargar mesas iniciales en `src/inicializar.ts`. Test: `tests/resolvers/pedidos.test.ts` (CA-1, CA-2).
- [ ] 1.2 Actualizar tipos en `src/tipos.ts`, registrar mappers `Pedido`, `ItemPedido` y `Mesa` en `codegen.ts` y regenerar `src/graphql/generated/tipos.ts` con `npm run codegen`.

## 2. Creación de pedidos (funcionalidad 4)
- [ ] 2.1 Implementar `crearPedido` en `src/services/pedidos.service.ts` usando `calcularPrecio()`, validando existencia de mesa y productos activos, y guardando estado inicial `PENDIENTE`. Test: `tests/resolvers/pedidos.test.ts` (CA-3, CA-4, CA-5, CA-9, CA-10).
- [ ] 2.2 Implementar `Mutation.crearPedido` y resolvers de `Pedido` e `ItemPedido` en `src/graphql/resolvers/pedido.ts` con validación Zod (1 a 20 ítems, cantidad entera 1 a 20, `mesaId` opcional). Test: `tests/resolvers/pedidos.test.ts` (CA-3 a CA-10).

## 3. Consulta de pedido (funcionalidad 5)
- [ ] 3.1 Implementar `obtenerPorId` en `src/services/pedidos.service.ts` y `Query.pedido` en `src/graphql/resolvers/pedido.ts` sin exigir sesión, devolviendo `null` si el id no existe o no es numérico. Test: `tests/resolvers/pedidos.test.ts` (CA-11, CA-12, CA-13).

## 4. DataLoaders sin N+1 (funcionalidad 10)
- [ ] 4.1 Implementar consultas en lote en `src/services/pedidos.service.ts` y los DataLoaders `mesaPorId`, `itemsPorPedidoId` y `pedidosPorMesaId` en `src/graphql/loaders.ts`. Test: `tests/unit/loaders.test.ts` (CA-14, CA-15, CA-16, CA-18).
- [ ] 4.2 Conectar `Pedido.mesa`, `Pedido.items`, `ItemPedido.producto` y `Mesa.pedidos(estado)` a los DataLoaders y verificar que traer 20 pedidos con mesas, ítems y productos ejecuta como máximo 6 consultas SQL. Test: `tests/resolvers/pedidos-loaders.test.ts` (CA-16, CA-17, CA-18).
