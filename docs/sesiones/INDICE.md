# Sesiones del agente (Claude Code)

La consigna pide 3 sesiones. Las tres etapas se hicieron dentro de una misma sesión larga, y cada una está identificada por los commits.

| Tipo | Qué incluye | Commits | Enlace o archivo |
|---|---|---|---|
| Especificación | Specs de las funcionalidades 1, 2 y 3 y de las fallas 25 y 31 | `spec: …` | <LINK> |
| Implementación con TDD | Tests en rojo y código en verde de endpoint, catálogo y precio | `test: …`, `feat: …` | <LINK> |
| Seguridad | Fallas 25 y 31 y su reflexión | `feat: desactiva introspección…`, `docs: documenta las fallas 25 y 31…` | <LINK> |

| Especificación (Integrante 2 — Antigravity) | Specs de pedidos, DataLoader y falla 28 | `spec: pedidos, seguimiento y dataloader`, `spec: límite de costo y paginación (falla 28)` | [integrante-2-spec.md](./integrante-2-spec.md) |
| Implementación con TDD (Integrante 2 — Antigravity) | Tests en rojo y código en verde de pedidos, seguimiento y DataLoader | `test: pedidos, seguimiento y sin N+1 (rojo)`, `feat: pedidos, seguimiento y dataloader (verde)` | [integrante-2-tdd.md](./integrante-2-tdd.md) |
| Seguridad (Integrante 2 — Antigravity) | Tests en rojo y corrección de la falla 28 (costo y paginación) | `test: límite de costo y paginación (rojo)`, `feat: límite de costo y paginación en GraphQL (verde)` | [integrante-2-seguridad.md](./integrante-2-seguridad.md) |
## Integrante 3 — Santiago Lares (ChatGPT)

Las tres etapas se realizaron en una misma conversación de ChatGPT.
Los archivos contienen registros parciales y evidencia de ejecución.

| Tipo | Contenido | Archivo |
|---|---|---|
| Especificación | Funcionalidad 6 y fallas 27 y 30 | [integrante-3-spec.md](./integrante-3-spec.md) |
| Implementación TDD | Cola, transiciones, frontend y E2E | [integrante-3-tdd.md](./integrante-3-tdd.md) |
| Seguridad | Profundidad y autorización por campo | [integrante-3-seguridad.md](./integrante-3-seguridad.md) |

## Integrante 4 — Sesión y reseñas (Claude Code)

Las tres etapas se hicieron en una misma sesión de Claude Code, exportada y convertida a Markdown (sin resultados crudos de herramientas ni datos personales). Cada etapa se identifica por sus commits.

| Tipo | Contenido | Commits | Archivo |
|---|---|---|---|
| Especificación | Funcionalidades 7 y 8, fallas 26 y 29, CSRF y límite de login | `spec: sesión, reseñas y fallas 26 y 29` | [integrante-4-sesion.md](./integrante-4-sesion.md) |
| Implementación con TDD | Tests en rojo, resolvers de sesión y reseñas en verde, front de reseñas y login del panel | `test: … (rojo)`, `feat: sesión, reseñas, alias, batching y límite de login (verde)`, `feat: migra reseñas y login del panel a GraphQL` | [integrante-4-sesion.md](./integrante-4-sesion.md) |
| Seguridad | Fallas 26 (alias) y 29 (batching), límite de login por intento y CSRF | `feat: … (verde)`, `docs: documenta fallas 26 y 29…` | [integrante-4-sesion.md](./integrante-4-sesion.md) |
