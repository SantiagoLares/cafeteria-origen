# Tareas: sesión y reseñas (funcionalidades 7 y 8)

Cada tarea nombra el test que la cubre. Orden: spec, test en rojo, feat en verde.

## 1. Tests primero (rojo)
- [ ] 1.1 Tests de resolvers de sesión: `tests/resolvers/sesion.test.ts` (CA-1 a CA-5, CA-7).
- [ ] 1.2 Tests de resolvers de reseñas: `tests/resolvers/resenas.test.ts` (CA-8 a CA-13).
- [ ] 1.3 Test de integración HTTP de la cookie: `tests/integracion/sesion-http.test.ts` (CA-6).
- [ ] 1.4 Agregar `ip` y `sesion` al contexto de prueba en `tests/helpers-graphql.ts`.

## 2. Implementación (verde)
- [ ] 2.1 `contexto.ts` con `ip` y `sesion`; `app.ts` pasa `res` al contexto (CA-5, CA-6).
- [ ] 2.2 Mappers de `Usuario` y `Resena` en `codegen.ts` y `npm run codegen`.
- [ ] 2.3 `resolvers/sesion.ts`: `login`, `logout`, `yo` y tipo `Usuario` (CA-1 a CA-7).
- [ ] 2.4 `resolvers/resena.ts`: `resenas`, `crearResena`, `eliminarResena` y tipo `Resena` con Zod (CA-8 a CA-13).

## 3. Front
- [ ] 3.1 `public/js/resenas.js`, sacar las reseñas de `app.js` y ajustar `index.html` (CA-14).
- [ ] 3.2 Login, logout y sesión del panel en `admin.js` (CA-15).

## 4. Documentación
- [ ] 4.1 Ejemplos de `login`, `logout`, `yo`, `resenas`, `crearResena` y `eliminarResena` en el README.
- [ ] 4.2 Justificar en el PR el reemplazo de `tests/auth.test.ts` por los tests de GraphQL.
