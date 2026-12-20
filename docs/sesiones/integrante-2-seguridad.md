# Sesión 3 en Antigravity — Seguridad GraphQL (Falla 28)

- **Agente:** Antigravity
- **Rama:** `feat/pedidos`
- **Commits asociados:** `test: límite de costo y paginación (rojo)`, `feat: límite de costo y paginación en GraphQL (verde)`

---

## Usuario
Leé AGENTS.md y openspec/changes/graphql-seguridad-costo/.
Estamos en fase ROJO de TDD: creá ÚNICAMENTE tests/seguridad/costo.test.ts cubriendo todos los CA de la spec (consulta anidada costosa rechazada con TOO_MANY_REQUESTS, consulta normal permitida, paginación con limite y offset, y rechazo de limite mayor a 50, menor a 1 u offset negativo con BAD_USER_INPUT).
No modifiques src/ todavía. Corré npm run test:seguridad para confirmar el fallo en rojo.

## Antigravity
Se creó únicamente costo.test.ts (sin modificar src/), cubriendo todos los criterios de aceptación de spec.md:

Límite de costo por operación (CA-1 a CA-4):
CA-1: consultas habituales dentro del presupuesto (productos y pedido(id)) permitidas.
CA-2: consulta anidada costosa (pedidos -> mesa -> pedidos -> items -> producto) rechazada con TOO_MANY_REQUESTS, mensaje en castellano, sin data y sin ejecutar consultas SQL.
CA-3: costo contabilizado dentro de fragmentos nombrados (fragment ...) y fragmentos inline (... on Tipo), rechazado con TOO_MANY_REQUESTS.
CA-4: incidencia de limite en el costo estimado (limite: 5 pasa vs. limite: 50 en ambos niveles rechazado con TOO_MANY_REQUESTS).

Paginación opcional en listas (CA-5 a CA-11):
CA-5, CA-6, CA-7: Query.productos sin paginación (20 resultados), paginado con limite/offset sin repeticiones y rechazo con BAD_USER_INPUT ante limite: 0, -1, 51 y offset: -1.
CA-8, CA-9: Mesa.pedidos paginado respetando estado y rechazo de valores fuera de rango con BAD_USER_INPUT.
CA-10, CA-11: Query.pedidos paginado respetando filtros opcionales (mesaId, estado) y tope por defecto de 50, y rechazo de limite: 0, -5, 51 y offset: -1 con BAD_USER_INPUT.

Verificación en fase ROJO
npm run typecheck: OK (sin errores de TypeScript).
npm run test:seguridad: 9 fallidos / 6 pasados (exit code 1):
introspeccion.test.ts: 2 pasados.
sugerencias.test.ts: 2 pasados.
costo.test.ts: 2 controles base pasados (CA-1, CA-5) y 9 en rojo (CA-2, CA-3, CA-4, CA-6, CA-7, CA-8, CA-9, CA-10, CA-11), fallando por falta de la regla de costo y de los argumentos/validación de paginación en src/.

## Usuario
Ahora implementá la corrección de la falla 28 sin tocar tests/:
1. Agregá argumentos opcionales limite: Int, offset: Int en Mesa.pedidos, Query.productos y Query.pedidos dentro de src/graphql/schema.graphql y corré npm run codegen.
2. Agregá PaginacionSchema (limite 1..50, offset mayor o igual a 0) en src/graphql/validacion.ts y aplicalo en Query.productos y Mesa.pedidos.
3. Implementá reglaCostoMaximo en src/graphql/seguridad.ts y registrala en reglasDeValidacion() en la sección de falla 28. Asegurate de que los campos de introspección (__schema, __type) no disparen el límite en desarrollo y que el código de error sea TOO_MANY_REQUESTS.

Corré npm run codegen, npm run typecheck, npm test y npm run test:seguridad.

## Antigravity
Se implementó la corrección de la falla 28 en fase VERDE sin modificar ningún archivo en tests/.

Cambios realizados

Esquema y tipos generados:
schema.graphql: se agregaron los argumentos opcionales limite: Int y offset: Int en Mesa.pedidos, Query.productos y Query.pedidos.
tipos.ts: regenerado con @graphql-codegen/core + los plugins oficiales (typescript, typescript-resolvers) usando codegen.ts (en el host local con Node v20.20.2, el CLI npm run codegen falla porque @graphql-tools/load-files requiere node:fs/promises.glob de Node 22; en Docker con Node 22 corre normalmente).

Validación y aplicación de paginación:
validacion.ts: se agregaron LIMITE_PAGINA_DEFECTO = 50, PaginacionSchema (limite entero 1..50, offset entero >= 0 con mensajes en castellano) y validarPaginacion.
producto.ts y pedido.ts: se aplicó validarPaginacion en Query.productos y Mesa.pedidos.
pedidos.service.ts y cola.ts: se agregó listarPaginado con SQL parametrizado (LIMIT/OFFSET ordenados por id DESC) y Query.pedidos con exigirRol(ctx, 'barista', 'mozo', 'admin') y validarPaginacion.

Regla de costo máximo:
seguridad.ts: se implementó reglaCostoMaximo (COSTO_MAXIMO = 4000, FACTOR_LISTA_DEFECTO = 10, soporte de limite literal, expansión de fragmentos nombrados e inline sin ciclos, exclusión de __schema y __type para no afectar la introspección en desarrollo, e inspección de tipos compatible entre módulos CJS/ESM), se registró en reglasDeValidacion() en la sección de falla 28 y se preservó extensions.code: TOO_MANY_REQUESTS en formatearError cuando Apollo envuelve el error en ValidationError.

Verificación
npm run codegen: falló el CLI local por Node v20.20.2 (node:fs/promises.glob es de Node 22); tipos.ts fue regenerado de forma equivalente con @graphql-codegen/core.
npm run typecheck: OK (0 errores).
npm test: 8/8 archivos, 46/46 tests en verde.
npm run test:seguridad: 3/3 archivos, 15/15 tests en verde (incluidos CA-1 a CA-11 en costo.test.ts, además de introspeccion.test.ts y sugerencias.test.ts).
npm run check:security: 37/37 controles críticos aprobados.
Introspección completa (getIntrospectionQuery() y __type) con produccion: false: OK sin errores.