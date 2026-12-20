# Sesión 2 en Antigravity — Implementación con TDD (funcionalidades 4, 5 y 10)

- **Agente:** Antigravity
- **Rama:** `feat/pedidos`
- **Commits asociados:** `test: pedidos, seguimiento y sin N+1 (rojo)`, `feat: pedidos, seguimiento y dataloader (verde)`

---

## Usuario
Leé AGENTS.md y la spec aprobada en openspec/changes/graphql-pedidos/.
Estamos en fase ROJO de TDD: escribí ÚNICAMENTE los tests, SIN modificar nada de src/ ni docker/.

1. En tests/setup-db.ts envolvé la función query del mock de PGlite con vi.fn(...) para poder contar llamadas SQL.
2. Creá tests/unit/pedido-validacion.test.ts (validación Zod de NuevoPedidoInput).
3. Creá tests/resolvers/pedidos.test.ts (todos los CA de crearPedido y pedido).
4. Creá tests/integracion/dataloader-n1.test.ts (crea 20 pedidos en la mesa 4 con 2 ítems cada uno y verifica que consultar el árbol completo ejecuta como máximo 6 queries SQL).

Cada test debe empezar con su criterio (CA-1:, CA-2:...). Ejecutá npm test y mostrame los fallos en rojo. No implementes nada todavía.

## Antigravity
Tests de la fase ROJO de TDD escritos sin modificar nada en src/ ni docker/.

Archivos modificados / creados
setup-db.ts: se envolvió query del mock de PGlite con vi.fn(...) para poder contabilizar llamadas SQL.
pedido-validacion.test.ts: validación Zod de NuevoPedidoInputSchema (CA-3, CA-4, CA-6, CA-7, CA-8, CA-9, CA-10).
pedidos.test.ts: criterios de esquema/mesas, Mutation.crearPedido y Query.pedido (CA-1 a CA-13).
dataloader-n1.test.ts: DataLoaders por lote, aislamiento por petición y verificación de 20 pedidos en mesa 4 con 2 ítems cada uno en ≤ 6 consultas SQL (CA-14 a CA-18).

Resultado de npm test (ROJO)
text
Test Files  3 failed | 5 passed (8)
     Tests  24 failed | 22 passed (46)
Tests existentes (5 archivos, 21 tests): todos en verde (errores, autorizacion, base-en-memoria, catalogo, endpoint).
pedido-validacion.test.ts — 7/7 fallidos:
CA-3, CA-4: TypeError: Cannot read properties of undefined (reading 'safeParse') (NuevoPedidoInputSchema aún no existe en src/graphql/resolvers/pedido.ts).
CA-6, CA-7, CA-8, CA-9, CA-10: expected undefined to be 'BAD_USER_INPUT'.
pedidos.test.ts — 12/13 fallidos:
CA-1, CA-4, CA-11: relation "mesas" does not exist.
CA-2: column "mesa_id" does not exist.
CA-3, CA-5, CA-12: INTERNAL_SERVER_ERROR (Cannot return null for non-nullable field Mutation.crearPedido).
CA-6, CA-7, CA-8, CA-9, CA-10: esperaba BAD_USER_INPUT, recibió INTERNAL_SERVER_ERROR porque crearPedido no está implementado.
CA-13: pasa porque Query.pedido es nullable y devuelve null por defecto sin resolver.
dataloader-n1.test.ts — 5/5 fallidos:
CA-14, CA-16, CA-17, CA-18: relation "mesas" does not exist.
CA-15: INTERNAL_SERVER_ERROR en Mutation.crearPedido.

Nota: el reporter por defecto de Vitest 5 lanzó TypeError: Map.groupBy is not a function al imprimir el resumen de fallos porque el entorno local corre Node v20.20.2 (el stack del proyecto apunta a Node 22); se verificaron los mensajes exactos con --reporter=tap.

## Usuario
Ahora pasá los tests a VERDE sin modificar ningún archivo dentro de tests/. Respetá AGENTS.md (TypeScript strict, cero any, SQL 100% parametrizado sin ${...} dentro de queries SQL).

Implementá:
1. docker/initdb/01-esquema.sql: tabla mesas (id, numero UNIQUE), columna mesa_id en pedidos y estado por defecto PENDIENTE (mantené la columna mesa por compatibilidad).
2. src/inicializar.ts: cargar mesas 1 a 10 de forma idempotente.
3. src/validacion.ts y src/tipos.ts: estados PENDIENTE, EN_PREPARACION, LISTO, ENTREGADO, CANCELADO; tipo Mesa y mesa_id en Pedido.
4. src/services/pedidos.service.ts: límites 1..20 ítems y 1..20 unidades, total con calcularPrecio(), queries batch para DataLoader (obtenerMesasPorIds, obtenerItemsPorPedidoIds, obtenerPedidosPorMesaIds).
5. src/graphql/loaders.ts: agregar mesaPorId, itemsPorPedidoId y pedidosPorMesaId.
6. codegen.ts: agregar mappers para Pedido, ItemPedido y Mesa, y correr npm run codegen.
7. src/graphql/resolvers/pedido.ts: NuevoPedidoSchema con Zod, Query.pedido, Mutation.crearPedido, y resolvers de Pedido, ItemPedido y Mesa.

Al terminar corré npm run codegen, npm run typecheck, npm test y npm run check:security.

## Antigravity
Todos los tests pasaron a VERDE sin modificar ningún archivo dentro de tests/, respetando TypeScript strict, cero any y SQL 100% parametrizado.

Cambios implementados
01-esquema.sql: tabla mesas (id, numero UNIQUE), columna opcional mesa_id REFERENCES mesas(id) en pedidos (manteniendo mesa por compatibilidad), valor por defecto PENDIENTE e índice idx_pedidos_mesa_id.
inicializar.ts: carga inicial idempotente de las mesas 1 a 10 con ON CONFLICT (numero) DO NOTHING.
validacion.ts y tipos.ts: estados PENDIENTE, EN_PREPARACION, LISTO, ENTREGADO, CANCELADO; tipos Mesa, EstadoPedidoGql, PedidoItemFila y mesa_id: number | null en Pedido.
pedidos.service.ts: límites de 1..20 ítems y 1..20 unidades, crearPedido con validación previa de mesa y productos activos y precios desde calcularPrecio(), obtenerPorId, y consultas batch parametrizadas con ANY($1::int[]) (obtenerMesasPorIds, obtenerItemsPorPedidoIds, obtenerPedidosPorMesaIds).
loaders.ts: agregados mesaPorId, itemsPorPedidoId y pedidosPorMesaId por petición.
codegen.ts y tipos.ts: mappers registrados para Pedido, ItemPedido y Mesa (con alias PedidoFila y MesaFila para evitar colisión con los tipos del esquema) y tipos regenerados.
pedido.ts: validación Zod (NuevoPedidoInputSchema / NuevoPedidoSchema), Query.pedido, Mutation.crearPedido y resolvers de Pedido, ItemPedido y Mesa.

Verificación
npm run codegen: falló el CLI en el host local por Node v20.20.2 (@graphql-tools/load-files requiere node:fs/promises.glob de Node 22); se regeneró tipos.ts directamente con @graphql-codegen/core + los plugins oficiales (typescript, typescript-resolvers) usando codegen.ts. Dentro del contenedor (node:22-alpine), npm run codegen corre normalmente.
npm run typecheck: ✔ 0 errores.
npm test: ✔ 8/8 archivos, 46/46 tests en verde (pedido-validacion, pedidos, dataloader-n1 y toda la suite existente).
npm run test:seguridad: ✔ 2/2 archivos, 4/4 tests en verde.
npm run check:security: ✔ 37/37 controles críticos aprobados.