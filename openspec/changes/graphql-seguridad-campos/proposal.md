## Why
El seguimiento público de un pedido permite acceder indirectamente a la lista de otros pedidos de la mesa mediante Mesa.pedidos, que no comprueba roles. La falla 30 requiere autorización por campo.

## What Changes
- Exigir personal autorizado en el resolver Mesa.pedidos antes de acceder a su loader.
- Mantener públicos pedido(id), mesa individual y los detalles del pedido conocido.
- Alinear las pruebas de N+1 previas con el nuevo contrato de roles, mediante una modificación explícita de la especificación aprobada y nuevos tests negativos.

## Capabilities
### New Capabilities
- `graphql-seguridad-campos`: autorización para la relación sensible.

## Impact
`src/graphql/resolvers/pedido.ts`, tests de seguridad y test de integración DataLoader. No modifica el SDL ni añade controles solo en el cliente. Coordinar con integrante 2.
