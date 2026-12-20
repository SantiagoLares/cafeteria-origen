# Especificación: falla 27

## ADDED Requirements

### Requirement: Profundidad de campos de negocio

La API SHALL rechazar antes de ejecutar las operaciones cuyo camino de campos de negocio tenga profundidad superior a seis, con extensions.code TOO_MANY_REQUESTS. Se mantiene el contrato SDL existente:

```graphql
type Mesa {
  pedidos(estado: EstadoPedido, limite: Int, offset: Int): [Pedido!]!
}
type Pedido {
  mesa: Mesa
  items: [ItemPedido!]!
}
```

#### Scenario: CA-1 - Límite inclusive
- **GIVEN** el esquema y una selección válida con profundidad de seis campos, costo permitido y autorización suficiente
- **WHEN** se ejecuta la operación
- **THEN** la regla de profundidad la admite y no altera el resultado.

#### Scenario: CA-2 - Exceso antes de ejecución
- **GIVEN** una selección válida con profundidad mayor que seis
- **WHEN** la API valida la operación
- **THEN** retorna TOO_MANY_REQUESTS con mensaje en castellano y ningún resolver de negocio ni consulta SQL se ejecuta.

#### Scenario: CA-3 - Fragmentos y alias
- **GIVEN** selecciones equivalentes mediante fragmentos nombrados, inline y campos con alias
- **WHEN** se calcula su profundidad
- **THEN** se cuenta el camino expandido de campos y se aplica el mismo límite, sin posibilidad de eludirlo por fragmentación.

#### Scenario: CA-4 - Ciclos y múltiples ramas
- **GIVEN** un documento con fragmento cíclico, o con una rama válida corta y otra excesiva
- **WHEN** se valida
- **THEN** el ciclo se rechaza por validación GraphQL sin desbordamiento ni acceso a servicios y una rama excesiva rechaza la operación.

#### Scenario: CA-5 - Compatibilidad con controles existentes
- **GIVEN** introspección habilitada en desarrollo, deshabilitada en producción y regla de costo activa
- **WHEN** se prueban introspección estándar, operación mixta con rama de negocio profunda, y operación de costo excedido
- **THEN** introspección funciona solo donde está permitida, la rama de negocio profunda se rechaza y la protección de costo sigue activa.

