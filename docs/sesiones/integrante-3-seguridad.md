# Sesión 3 en ChatGPT — Seguridad GraphQL

- Integrante: Santiago Lares (Integrante 3).
- Fecha: 20/12/2026.
- Asistente: ChatGPT.
- Rama: feat/barra-tdd.

Registro parcial de la conversación y evidencia de
las pruebas de seguridad ejecutadas localmente.

## Falla 27 — Profundidad de consultas

Se escribieron pruebas para verificar:

- Profundidad máxima inclusiva de seis niveles.
- Rechazo de consultas que superan el límite.
- Control de fragmentos y alias.
- Compatibilidad con las reglas existentes.

Resultado inicial:

    Tests  4 failed | 3 passed (7)

Después de implementar la regla de profundidad:

    7 tests aprobados.

Evidencia de la comprobación manual:

    La consulta supera la profundidad máxima permitida de 6 niveles.
    extensions.code: TOO_MANY_REQUESTS

Commits:

    1ebd4fb test: falla 27 limite de profundidad (rojo)
    b781092 feat: falla 27 limite de profundidad GraphQL (verde)

## Falla 30 — Autorización por campo

Se escribieron pruebas para comprobar el acceso a
Mesa.pedidos según los permisos del usuario.

Resultado inicial:

    Tests  5 failed | 4 passed (9)

Se agregó autorización al resolver antes del acceso al
DataLoader.

El acceso anónimo devuelve UNAUTHENTICATED.
Un cliente sin permiso recibe FORBIDDEN.
Los roles autorizados conservan acceso al campo.

También se preservó el seguimiento público de pedidos.

Se adaptaron los contextos de pruebas existentes de
DataLoader y costo al nuevo contrato de autorización,
sin modificar sus aserciones.

Commits:

    edcb9cd test: falla 30 autorizacion por campo (rojo)
    3fad55e test: adapta contextos autorizados al contrato de seguridad 30
    46209cb feat: falla 30 autorizacion por campo (verde)

## Falso positivo del análisis estático

El script check-security.ts detectó la llamada exec()
de PGlite como una posible ejecución de comandos.

Se identificó que la llamada ejecutaba el esquema SQL
local y no un comando del sistema operativo.

Se aplicó una excepción específica para esa invocación,
sin desactivar el control CMD-01.

Commit:

    b3121fe fix: corrige falso positivo CMD-01 en inicializacion PGlite

Resultado real:

    Todos los controles críticos están cubiertos (37/37).
    3 control(es) recomendado(s) pendientes.

## Verificaciones

- npm run codegen: correcto.
- npm run typecheck: correcto.
- npm test: 102 pruebas aprobadas.
- npm run test:seguridad: 31 pruebas aprobadas.
- npm run check:security: 37/37 controles críticos.

## Reflexión

GraphQL requiere controles de seguridad tanto sobre
la estructura de las consultas como sobre los permisos
de acceso a campos individuales.

La profundidad máxima reduce el riesgo de consultas
excesivamente anidadas.

La autorización en el resolver impide acceder a datos
protegidos mediante campos relacionados, alias o fragmentos.

El análisis estático complementa las pruebas automatizadas,
pero no constituye por sí solo una garantía de seguridad.

