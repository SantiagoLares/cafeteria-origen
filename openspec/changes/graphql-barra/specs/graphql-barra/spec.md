# Especificación: cola de la barra (funcionalidad 6)

## ADDED Requirements

### Requirement: Consulta de la cola

La API SHALL permitir a BARISTA, MOZO y ADMIN consultar pedidos con los filtros y paginación existentes; responder UNAUTHENTICATED sin sesión y FORBIDDEN a CLIENTE.
```graphql
type Query {
  pedidos(mesaId: Int, estado: EstadoPedido, limite: Int, offset: Int): [Pedido!]!
}
```

#### Scenario: CA-1 - Consulta autorizada por estado
- **GIVEN** pedidos de varios estados y personal autenticado de cada rol permitido
- **WHEN** consulta pedidos con estado y paginación válidos
- **THEN** devuelve exclusivamente los pedidos de ese estado respetando filtros, límite, offset y relaciones.

#### Scenario: CA-2 - Rechazo a usuarios sin permiso
- **GIVEN** un contexto anónimo o de CLIENTE
- **WHEN** consulta pedidos
- **THEN** responde UNAUTHENTICATED o FORBIDDEN respectivamente, sin devolver la cola.

### Requirement: Transiciones de estado

La API SHALL permitir solo PENDIENTE → EN_PREPARACION → LISTO → ENTREGADO y PENDIENTE → CANCELADO, únicamente a BARISTA y ADMIN. El estado persistido debe ser canónico. IDs no válidos y transición inválida: BAD_USER_INPUT; ID válido que no existe: NOT_FOUND.

```graphql
enum EstadoPedido { PENDIENTE EN_PREPARACION LISTO ENTREGADO CANCELADO }
type Mutation {
  cambiarEstadoPedido(id: ID!, estado: EstadoPedido!): Pedido!
}
```

#### Scenario: CA-3 - Secuencia válida de preparación
- **GIVEN** un pedido PENDIENTE y BARISTA o ADMIN
- **WHEN** se ejecuta cada transición permitida en orden
- **THEN** cada respuesta y la base reflejan el nuevo estado sin alterar mesa, ítems ni total.

#### Scenario: CA-4 - Cancelación válida
- **GIVEN** un pedido PENDIENTE y personal autorizado
- **WHEN** cambia a CANCELADO
- **THEN** persiste CANCELADO y ninguna transición posterior es válida.

#### Scenario: CA-5 - Saltos, retrocesos y estados terminales
- **GIVEN** pedidos en cada estado
- **WHEN** se intenta un salto, repetición, retroceso, cancelación fuera de PENDIENTE o salida de un estado terminal
- **THEN** devuelve BAD_USER_INPUT y la base no cambia.

#### Scenario: CA-6 - Validación, ausencia y permisos
- **GIVEN** un ID inválido, un ID válido inexistente o un rol sin autorización
- **WHEN** se invoca la mutación
- **THEN** devuelve respectivamente BAD_USER_INPUT, NOT_FOUND, UNAUTHENTICATED (anónimo) o FORBIDDEN (CLIENTE y MOZO), sin cambiar datos.

#### Scenario: CA-7 - Escrituras concurrentes y datos históricos
- **GIVEN** un pedido con estado histórico equivalente a PENDIENTE y dos peticiones que intentan cambios incompatibles
- **WHEN** se ejecutan concurrentemente
- **THEN** solo una transición puede ganar; la otra devuelve BAD_USER_INPUT, no queda una transición inválida ni se modifican otros campos.

### Requirement: Pantalla de barra y panel

El frontend SHALL utilizar un único cliente GraphQL, operaciones nombradas y variables. barra.html muestra PENDIENTE y EN_PREPARACION, ítems y mesa o retiro, en una consulta GraphQL por carga/página, actualizada cada 10 segundos.

#### Scenario: CA-8 - Cola visible y actualizada
- **GIVEN** una sesión de barista y pedidos pendientes, en preparación y listos
- **WHEN** abre barra.html y transcurren intervalos de 10 segundos
- **THEN** visualiza solo las dos listas activas y los nombres/cantidades de ítems y mesa o retiro; cada actualización usa una operación nombrada para ambas listas, con paginación segura si hay más pedidos.

#### Scenario: CA-9 - Avanzar y manejar errores
- **GIVEN** un pedido visible y una sesión autorizada
- **WHEN** avanza su estado o una petición falla
- **THEN** el estado visible coincide con el servidor, LISTO sale de la cola activa; ante error se muestra mensaje mediante textContent y se conservan los datos. MOZO no dispone de botones de cambio y el servidor rechaza intentos no autorizados.

#### Scenario: CA-10 - Panel migrado
- **GIVEN** un usuario autorizado en el panel
- **WHEN** abre pedidos o cambia un estado válido
- **THEN** la sección usa Origen.consultar con variables, sin llamadas REST de pedidos; mantiene filtros y mensajes seguros.

### Requirement: Entorno E2E aislado

El servidor SHALL exponer las mutaciones siguientes exclusivamente en NODE_ENV=test con base de prueba aislada verificada; deben estar ausentes del esquema utilizado en producción y desarrollo.

```graphql
# Extensión del esquema exclusivamente en test
extend type Mutation {
  resetear: Boolean!
  sembrar: Boolean!
}
```

#### Scenario: CA-11 - Reset y datos repetibles
- **GIVEN** el servidor en modo test con DB aislada y datos de un recorrido previo
- **WHEN** ejecuta resetear y sembrar antes de cada prueba
- **THEN** obtiene un catálogo, mesas y usuarios de prueba conocidos, sin pedidos residuales ni duplicados; las mutaciones devuelven true.

#### Scenario: CA-12 - Exclusión fuera de test
- **GIVEN** un servidor de desarrollo o producción
- **WHEN** se intenta invocar resetear o sembrar
- **THEN** las operaciones no existen en su esquema, devuelven GRAPHQL_VALIDATION_FAILED y no acceden a la base. La configuración test sin aislamiento verificable no permite resetear (el servidor falla cerrado).

#### Scenario: CA-13 - E2E del cliente
- **GIVEN** una base de prueba reseteada y sembrada y el menú real
- **WHEN** el cliente selecciona productos y envía un pedido desde el carrito
- **THEN** se crea PENDIENTE, se muestra confirmación y el total/estado puede comprobarse en la API real.

#### Scenario: CA-14 - E2E de la barista
- **GIVEN** una base de prueba reseteada y sembrada y un pedido PENDIENTE creado por la API
- **WHEN** la barista inicia sesión, abre la cola y avanza a EN_PREPARACION y LISTO
- **THEN** la pantalla refleja los cambios, el pedido deja la cola activa al llegar a LISTO y la API confirma su estado.

