## Why
Las consultas GraphQL pueden recorrer relaciones recursivas y consumir recursos aun cuando cada campo sea válido. La falla 27 requiere un límite de profundidad previo a la ejecución.

## What Changes
- Agregar regla de validación de profundidad máxima 6, compatible con fragmentos y reglas ya existentes.
- Rechazar operaciones excesivas antes de acceder a servicios y agregar cobertura de seguridad.

## Capabilities
### New Capabilities
- `graphql-seguridad-profundidad`: validación de profundidad de operaciones.

## Impact
`src/graphql/seguridad.ts`, `tests/seguridad/profundidad.test.ts` y documentación. No cambia SDL ni relaja costo, introspección o controles existentes.
