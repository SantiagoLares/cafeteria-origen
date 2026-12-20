# Especificación: límite de login, alias, batching y CSRF (fallas 26, 29, 12 y 8)

## ADDED Requirements

### Requirement: Límite de intentos de login contado por intento (falla 12 del TP4)

El servidor SHALL contar cada ejecución de `login`, no cada petición HTTP. Después de 5 intentos fallidos desde la misma IP en 15 minutos, todo `login` desde esa IP responde `TOO_MANY_REQUESTS` sin verificar la contraseña. Los logins correctos no suman intentos.

Códigos de error: `TOO_MANY_REQUESTS`.

#### Scenario: CA-1 - Bloqueo después de 5 fallidos
- **GIVEN** una IP sin intentos previos
- **WHEN** hace 5 `login` con contraseña incorrecta y luego un sexto
- **THEN** los 5 primeros responden `UNAUTHENTICATED` y el sexto `TOO_MANY_REQUESTS` con mensaje en castellano

#### Scenario: CA-2 - Bloqueado aunque la contraseña sea correcta
- **GIVEN** una IP bloqueada
- **WHEN** intenta `login` con la contraseña correcta
- **THEN** responde `TOO_MANY_REQUESTS`, no abre sesión y no consulta la base

#### Scenario: CA-3 - Los logins correctos no cuentan y otra IP no se bloquea
- **GIVEN** una IP que hizo 4 fallidos y varios logins correctos
- **WHEN** hace un login correcto más
- **THEN** sigue entrando; y otra IP distinta puede iniciar sesión aunque la primera esté bloqueada

#### Scenario: CA-4 - Cada login con alias es un intento
- **GIVEN** una IP con 4 intentos fallidos
- **WHEN** manda una sola operación con `ok: login(<correcto>)` y `mal: login(<incorrecto>)`
- **THEN** `mal` cuenta como el quinto fallido (`UNAUTHENTICATED`) aunque viaje en la misma petición que un login correcto, y el siguiente `login` responde `TOO_MANY_REQUESTS`

#### Scenario: CA-4b - Los alias que no se ejecutan no cuentan
- **GIVEN** una IP sin intentos previos
- **WHEN** manda una sola operación con 6 `login` con alias y contraseña incorrecta (dentro del límite de alias)
- **THEN** GraphQL ejecuta las mutaciones en serie y corta en el primer error de un campo no nulo (`Usuario!`): responde `UNAUTHENTICATED` y suma un solo intento

### Requirement: Límite de alias por operación (falla 26)

Cada operación SHALL tener como máximo 10 campos con alias, contando los de los fragmentos. Si los supera se rechaza en la validación, antes de ejecutar resolvers, con `TOO_MANY_REQUESTS`.

#### Scenario: CA-5 - Hasta 10 alias se aceptan
- **GIVEN** el servidor con las reglas de validación activas
- **WHEN** se envía una consulta con 10 alias
- **THEN** responde sin errores

#### Scenario: CA-6 - Cien login con alias se rechazan sin ejecutarse
- **GIVEN** el servidor
- **WHEN** se envía una mutación con 100 `login` con alias (o 11 alias dentro de un fragmento)
- **THEN** responde `TOO_MANY_REQUESTS` sin `data`, sin consultar la base y sin sumar intentos de login

### Requirement: Batching deshabilitado (falla 29)

`POST /graphql` SHALL rechazar un arreglo de operaciones en el body.

#### Scenario: CA-7 - Arreglo de operaciones rechazado
- **GIVEN** la app Express
- **WHEN** se envía un arreglo con varias operaciones (por ejemplo 10 `login` fallidos)
- **THEN** responde HTTP 400, no ejecuta ninguna operación y no suma intentos de login

### Requirement: CSRF en GraphQL (falla 8 del TP4)

`POST /graphql` SHALL rechazar las peticiones que un formulario de otro sitio puede mandar sin preflight, y la cookie de sesión SHALL mantener `SameSite`.

#### Scenario: CA-8 - Peticiones simples rechazadas
- **GIVEN** la app Express
- **WHEN** llega una mutación con `Content-Type: text/plain` o `application/x-www-form-urlencoded`, o un `GET` sin header propio
- **THEN** responde HTTP 400 y no ejecuta la operación

#### Scenario: CA-9 - Peticiones JSON aceptadas
- **GIVEN** la app Express
- **WHEN** llega una operación con `Content-Type: application/json`
- **THEN** se ejecuta normalmente
