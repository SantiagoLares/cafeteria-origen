## Why

El personal necesita una cola de pedidos en GraphQL y transiciones controladas. La funcionalidad 6 del TP final exige conservar los servicios y las defensas del TP4. Actualmente `Query.pedidos` ya está implementado con autorización y paginación, pero falta la mutación de estado y el frontend de la barra.

## What Changes

- Completar `Mutation.cambiarEstadoPedido` con permisos y máquina de estados, sin duplicar `Query.pedidos`.
- Migrar la sección de pedidos del panel y crear `barra.html`, con actualización cada 10 segundos.
- Agregar reset/seed exclusivos de un entorno de pruebas aislado y dos recorridos Playwright contra la API real.
- Escribir tests antes de implementar; documentar operaciones y conservar el comportamiento anterior aplicable.

## Capabilities

### New Capabilities
- `graphql-barra`: cola del personal, transiciones y pantalla; soporte de pruebas E2E.

## Impact

`src/graphql/resolvers/cola.ts`, servicios de pedidos, esquema adicional exclusivo de test, creación del servidor, módulos del frontend y tests. Coordinación con integrantes 2 (DataLoader, carrito), 4 (sesión GraphQL) y 5 (panel compartido). No elimina rutas de otros módulos ni migra la lógica de precios.
