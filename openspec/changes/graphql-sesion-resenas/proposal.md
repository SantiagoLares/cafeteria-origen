## Why

El sitio y el panel todavía inician sesión y publican reseñas por REST (`/api/auth/*` y `/api/comentarios`). La consigna pide que toda la funcionalidad pase a `POST /graphql` y define las funcionalidades 7 (reseñas) y 8 (sesión). Además, `barra.html` ya usa `login`, `logout` y `yo` por GraphQL, pero esos resolvers todavía no existen.

## What Changes

- Implementar `Mutation.login`, `Mutation.logout` y `Query.yo` sobre la misma sesión con cookie del TP4 (`src/middleware/sesion.ts`).
- Implementar `Query.resenas`, `Mutation.crearResena` (usuario logueado) y `Mutation.eliminarResena` (ADMIN, ya declarada en el esquema del grupo para reemplazar `DELETE /api/comentarios/:id`).
- Agregar al contexto de GraphQL la IP de la petición y las operaciones para abrir y cerrar la sesión.
- Front: nuevo `public/js/resenas.js` (sale de `app.js`) y login del panel (`admin.js`) por `Origen.consultar`.
- Migrar los tests funcionales de autenticación del TP4 (`tests/auth.test.ts`) a GraphQL.

## Capabilities

### New Capabilities
- `graphql-sesion-resenas`: sesión (login, logout, yo) y reseñas (listar, crear, eliminar) por GraphQL.

## Impact

`src/graphql/resolvers/sesion.ts`, `src/graphql/resolvers/resena.ts`, `src/graphql/contexto.ts`, `src/app.ts` (contexto con `res`), `codegen.ts` (mappers de `Usuario` y `Resena`), `tests/helpers-graphql.ts`, `src/public/js/resenas.js`, `src/public/js/app.js`, `src/public/js/admin.js`, `src/public/index.html`. No cambia el SDL. Las rutas REST `auth.routes.ts` y `comentarios.routes.ts` se eliminan cuando el integrante 5 adapte `check:security`, que hoy las analiza.
