## Why

Con el login en GraphQL, el límite de intentos del TP4 (`express-rate-limit` sobre `/api/auth/login`, falla 12) deja de servir: cuenta peticiones HTTP, y una sola petición a `/graphql` puede traer muchos `login` con alias (falla 26) o un arreglo de operaciones (falla 29). Además `/graphql` queda fuera del middleware CSRF de `/api`, así que la protección CSRF (falla 8) depende de `csrfPrevention` de Apollo y de la cookie `SameSite`.

## What Changes

- Límite de login contado por intento (cada ejecución del resolver `login`), no por petición HTTP: 5 intentos fallidos por IP cada 15 minutos, igual que el TP4.
- Regla de validación con un máximo de 10 alias por operación (falla 26).
- Batching deshabilitado de forma explícita (`allowBatchedHttpRequests: false`, falla 29).
- Tests de `csrfPrevention` y de la cookie `SameSite` contra `POST /graphql` (falla 8).
- Reflexión de las fallas 26 y 29 en `SEGURIDAD-GRAPHQL.md`.

## Capabilities

### New Capabilities
- `graphql-seguridad-sesion`: límite de login por intento, alias, batching y CSRF en GraphQL.

## Impact

`src/graphql/seguridad.ts`, `src/graphql/servidor.ts`, `src/graphql/resolvers/sesion.ts` y tests en `tests/seguridad/` y `tests/integracion/`. No cambia el SDL ni relaja las reglas de costo, profundidad, introspección ni sugerencias.
