# Sesión 2 en ChatGPT — Implementación con TDD

- Integrante: Santiago Lares (Integrante 3).
- Fecha: 20/12/2026.
- Asistente: ChatGPT.
- Rama: feat/barra-tdd.

Registro parcial de la conversación, resultados de terminal
y commits realizados durante la implementación.

## Fase ROJO

Se escribieron pruebas antes de implementar las transiciones
y los resolvers de la cola de pedidos.

Archivos:

- tests/unit/transiciones.test.ts
- tests/resolvers/cola.test.ts

Resultado real inicial:

    Test Files  1 failed (1)
    Tests  27 failed (27)

Error observado:

    TypeError: esTransicionValida is not a function

Commit:

    f4c5877 test: cola y transiciones de pedidos (rojo)

## Fase VERDE

Se implementaron las transiciones válidas y el comportamiento
de los resolvers y servicios asociados.

Resultado real:

    tests/unit/transiciones.test.ts (27 tests)
    tests/resolvers/cola.test.ts (24 tests)
    Test Files  2 passed (2)
    Tests  51 passed (51)

Commit:

    2eb021c feat: cola y transiciones de pedidos (verde)

## Entorno E2E

Se incorporaron pruebas para resetear y sembrar datos
exclusivamente en un entorno aislado.

Resultado inicial:

    Test Files  1 failed (1)
    Tests  1 failed | 4 passed (5)

Error observado:

    Cannot query field "resetear" on type "Mutation".

Después de implementar las mutaciones, se obtuvo:

    Test Files  1 passed (1)
    Tests  5 passed (5)

Commits:

    da69749 test: entorno aislado y mutaciones E2E (rojo)
    d21af0f feat: reset y seed en entorno E2E aislado (verde)
    c31e6fc feat: servidor HTTP aislado para pruebas E2E

## Frontend y Playwright

Se escribieron dos recorridos E2E:

- CA-13: el cliente arma y envía un pedido.
- CA-14: la barista prepara un pedido y lo marca como listo.

Se implementó la pantalla de barra con actualización
automática y se migró la sección de pedidos del panel
administrativo a GraphQL.

Commits:

    c5a8879 test: recorridos E2E de cliente y barista con Playwright (rojo)
    3dbf1ca feat: pantalla de barra con cola GraphQL y actualizacion automatica
    27d41cd test: ajustar timeout del reset y seed E2E
    1f87330 feat: migra pedidos del panel administrativo a GraphQL

## Resultados observados

- CA-13: aprobado.
- CA-14: pendiente de verificación completa.

El recorrido de la barista presentó un error en la
mutación login, dependencia correspondiente a la
implementación de sesiones GraphQL.

Error real observado:

    Cannot return null for non-nullable field Mutation.login.

No se reemplazó la autenticación real por una simulación
para obtener artificialmente un resultado exitoso.

## Reflexión

TDD permitió verificar las reglas de negocio antes de
implementar la solución y detectar problemas de integración.

Las sugerencias del asistente fueron aplicadas y verificadas
localmente por el integrante mediante VSCode, PowerShell,
Vitest, Playwright y Git.

