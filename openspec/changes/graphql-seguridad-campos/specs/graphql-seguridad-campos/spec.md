# Especificación: falla 30

## ADDED Requirements

### Requirement: Autorización de Mesa.pedidos

La API SHALL permitir Mesa.pedidos únicamente a BARISTA, MOZO y ADMIN, aplicando el control antes de leer la relación. No altera el SDL:

```graphql
type Mesa {
  id: ID!
  numero: Int!
  pedidos(estado: EstadoPedido, limite: Int, offset: Int): [Pedido!]!
}
type Query {
  pedido(id: ID!): Pedido
  pedidos(mesaId: Int, estado: EstadoPedido, limite: Int, offset: Int): [Pedido!]!
}
```

#### Scenario: CA-1 - Usuario anónimo
- **GIVEN** un pedido con mesa y otros pedidos asociados, y ausencia de sesión
- **WHEN** solicita la relación Mesa.pedidos desde el seguimiento público
- **THEN** devuelve UNAUTHENTICATED, ninguna lista privada y no invoca pedidosPorMesaId.

#### Scenario: CA-2 - Cliente autenticado
- **GIVEN** un usuario CLIENTE
- **WHEN** solicita la misma relación mediante campo directo, alias o fragmento
- **THEN** devuelve FORBIDDEN sin datos de la lista ni acceso al loader de la relación.

#### Scenario: CA-3 - Personal autorizado
- **GIVEN** una sesión BARISTA, MOZO o ADMIN y una mesa con pedidos
- **WHEN** solicita Mesa.pedidos usando filtro de estado y paginación válidos
- **THEN** obtiene solo los pedidos correspondientes y usa los loaders existentes.

#### Scenario: CA-4 - Seguimiento público conservado
- **GIVEN** un usuario anónimo que conoce un ID de pedido válido
- **WHEN** consulta id, estado, total, mesa con id/numero e ítems de ese pedido sin solicitar Mesa.pedidos
- **THEN** obtiene el pedido sin autenticación y sin errores.

#### Scenario: CA-5 - Regresión de N+1 y autoridad por petición
- **GIVEN** un usuario autorizado y 20 pedidos con sus mesas e ítems
- **WHEN** consulta el árbol que incluye Mesa.pedidos y luego un contexto anónimo solicita la relación protegida
- **THEN** la operación autorizada conserva el máximo de seis consultas SQL del test previo, y la anónima no recibe la lista ni datos de caché ajenos.

