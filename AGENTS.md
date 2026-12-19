# Cafetería Origen: reglas para el agente

## Proyecto
Migración de la API REST a GraphQL (`POST /graphql`) sin perder las correcciones de seguridad del TP4.

## Stack
- Actual: Node 22, TypeScript strict, Express 4, PostgreSQL 16, tsx, Docker.
- Se agrega: Apollo Server 4, graphql 16, GraphQL Code Generator, Zod, DataLoader, Vitest, Supertest, Playwright. Versiones fijas en `package.json`.

## Orden de trabajo (SDD y TDD)
1. `spec: <funcionalidad>`: especificación, plan y tareas, aprobadas en un PR.
2. `test: <funcionalidad> (rojo)`: tests de los criterios, fallando.
3. `feat: <funcionalidad> (verde)`: implementación que los pone en verde.
4. `refactor: <funcionalidad>`, si hace falta.
- No implementar sin especificación aprobada.
- Nunca modificar un test para que pase. Si un test está mal, primero se corrige la especificación, en un commit propio.
- Cada test nombra su criterio (`CA-1`, `CA-2`...).

## Arquitectura
- `src/graphql/schema.graphql` es la única fuente de verdad; `npm run codegen` regenera los tipos.
- `src/graphql/resolvers/` (un archivo por tipo), `contexto.ts`, `loaders.ts`, `seguridad.ts`.
- Resolvers delgados: validan (Zod), controlan el rol y llaman a `src/services/`.
- El precio sale solo de `calcularPrecio()` en `src/catalogo.ts`. No recalcular en la API ni en el front.
- Sin `any` en código nuevo.

## Equivalencias entre el código actual y el esquema
| Código y base | GraphQL |
|---|---|
| `tipo`: espresso, filtrado, pasteleria | `EXPRESO`, `FILTRADO`, `PASTELERIA` |
| `variedad` + `NOTAS_ORIGEN` | `Variedad { nombre descripcion }` |
| `tamano`, `gramos` | `tamanio`, `gramosCafe` |
| filtros `variedad`, `q` | `origen`, `texto` |

## Seguridad
- SQL siempre parametrizado.
- Mantener las correcciones del TP4 (sesión, cookies, bcrypt, límite de login, CSP, subida de imágenes).
- `/graphql` queda fuera del middleware CSRF de `/api`: usar `csrfPrevention` de Apollo.
- Autorización en el resolver de cada campo sensible.
- Introspección y sugerencias desactivadas en producción.
- Profundidad máxima 6, máximo 5 operaciones por petición, body máximo 100 KB.
- Errores con `extensions.code`, mensaje en castellano, sin stack ni SQL.
