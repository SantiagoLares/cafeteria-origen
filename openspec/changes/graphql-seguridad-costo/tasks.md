# Tareas: límite de costo y paginación opcional en consultas

Cada tarea nombra el test que la cubre. Orden: spec, test en rojo, feat en verde.

## 1. Regla de costo máximo por operación (falla 28)
- [ ] 1.1 Implementar `reglaCostoMaximo` (incluyendo multiplicadores de listas, `limite` literal y expansión de fragmentos) y registrarla en `reglasDeValidacion()` en `src/graphql/seguridad.ts` devolviendo `TOO_MANY_REQUESTS`. Test: `tests/seguridad/costo.test.ts` (CA-1, CA-2, CA-3, CA-4).

## 2. Paginación opcional en listas (falla 28)
- [ ] 2.1 Agregar `limite: Int` y `offset: Int` en `Query.productos`, `Query.pedidos` y `Mesa.pedidos` en `src/graphql/schema.graphql` y regenerar tipos con `npm run codegen`.
- [ ] 2.2 Agregar `validarPaginacion` (Zod: `limite` 1..50, `offset` >= 0, `BAD_USER_INPUT` fuera de rango) en `src/graphql/validacion.ts` y aplicarla en `Query.productos`. Test: `tests/seguridad/paginacion.test.ts` (CA-5, CA-6, CA-7).
- [ ] 2.3 Aplicar `validarPaginacion` en `Mesa.pedidos` (`src/graphql/resolvers/pedido.ts`). Test: `tests/seguridad/paginacion.test.ts` (CA-8, CA-9).
- [ ] 2.4 Soportar `limite` y `offset` parametrizados en `src/services/pedidos.service.ts` y validar paginación en `Query.pedidos` (coordinado con `src/graphql/resolvers/cola.ts`). Test: `tests/seguridad/paginacion.test.ts` (CA-10, CA-11).

## 3. Documentación de seguridad
- [ ] 3.1 Documentar la falla 28 en `SEGURIDAD-GRAPHQL.md` (qué es, cómo se observó en `localhost`, cómo se corrigió, qué test la cubre y qué cambiaría en un proyecto real).
