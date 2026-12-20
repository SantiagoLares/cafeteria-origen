# Sesión 1 en Antigravity — Especificaciones (SDD)

- **Agente:** Antigravity
- **Rama:** `feat/pedidos`
- **Commits asociados:** `spec: pedidos, seguimiento y dataloader`, `spec: límite de costo y paginación (falla 28)`

---

## Usuario
Leé AGENTS.md, src/graphql/schema.graphql, openspec/changes/graphql-base-catalogo/ y openspec/changes/graphql-seguridad-esquema/ para seguir exactamente el mismo formato OpenSpec del proyecto.

Soy el Integrante 2 (rama feat/pedidos). NO escribas código ni tests todavía. Solo creá las dos especificaciones OpenSpec:

1. openspec/changes/graphql-pedidos/ (proposal.md, design.md, tasks.md y specs/graphql-pedidos/spec.md):
   - Funcionalidad 4 (Mutation.crearPedido): mesaId opcional, entre 1 y 20 ítems, cantidad entera entre 1 y 20, total desde calcularPrecio(), estado inicial PENDIENTE, mesa o producto inexistente devuelve BAD_USER_INPUT.
   - Funcionalidad 5 (Query.pedido): devuelve el pedido con estado, ítems, mesa y total sin exigir sesión; inexistente o id no numérico devuelve null.
   - Funcionalidad 10 (sin N+1): DataLoaders mesaPorId, itemsPorPedidoId y pedidosPorMesaId; traer 20 pedidos con mesas, ítems y productos debe hacer como máximo 6 consultas SQL.
   - Tabla mesas en 01-esquema.sql, columna mesa_id en pedidos y estados nuevos (PENDIENTE, EN_PREPARACION, LISTO, ENTREGADO, CANCELADO).

2. openspec/changes/graphql-seguridad-costo/ (proposal.md, design.md, tasks.md y specs/graphql-seguridad-costo/spec.md):
   - Falla 28: regla de costo máximo por operación (rechaza con TOO_MANY_REQUESTS) y paginación opcional (limite de 1 a 50, offset mayor o igual a 0; fuera de rango devuelve BAD_USER_INPUT) en productos, pedidos y Mesa.pedidos.

Incluí criterios numerados (CA-1, CA-2...) en formato Dado/Cuando/Entonces, fragmentos SDL, códigos extensions.code, diseño y tareas con el test que cubre cada una.

## Antigravity
Se crearon las dos especificaciones OpenSpec siguiendo el formato de graphql-base-catalogo y graphql-seguridad-esquema, sin modificar código ni tests:

1. openspec/changes/graphql-pedidos/
proposal.md: alcance de las funcionalidades 4, 5 y 10 más la migración de esquema (mesas, pedidos.mesa_id y estados nuevos).
design.md: cambios en 01-esquema.sql e inicializar.ts, mappers en codegen.ts, servicio pedidos.service.ts con calcularPrecio(), resolvers delgados con Zod y DataLoaders por petición (mesaPorId, itemsPorPedidoId, pedidosPorMesaId y productoPorId) para mantener el tope de ≤ 6 consultas SQL.
specs/graphql-pedidos/spec.md: 18 criterios (CA-1 a CA-18) en formato Dado/Cuando/Entonces, fragmentos SDL y códigos extensions.code (BAD_USER_INPUT).
tasks.md: plan de tareas numeradas con el archivo de test y los criterios que cubre cada una (tests/resolvers/pedidos.test.ts, tests/unit/loaders.test.ts, tests/resolvers/pedidos-loaders.test.ts).
2. openspec/changes/graphql-seguridad-costo/
proposal.md: alcance de la falla 28 (regla de costo máximo y paginación opcional en productos, pedidos y Mesa.pedidos).
design.md: modelo de cálculo de reglaCostoMaximo (COSTO_MAXIMO = 4000, multiplicador por listas y expansión de fragmentos, rechazo previo a la ejecución con TOO_MANY_REQUESTS), contrato SDL con limite/offset opcionales y validarPaginacion con Zod (limite 1..50, offset ≥ 0, BAD_USER_INPUT fuera de rango).
specs/graphql-seguridad-costo/spec.md: 11 criterios (CA-1 a CA-11) en formato Dado/Cuando/Entonces, fragmentos SDL y códigos TOO_MANY_REQUESTS y BAD_USER_INPUT.
tasks.md: plan de tareas vinculadas a tests/seguridad/costo.test.ts, tests/seguridad/paginacion.test.ts y la documentación de la falla 28 en SEGURIDAD-GRAPHQL.md.