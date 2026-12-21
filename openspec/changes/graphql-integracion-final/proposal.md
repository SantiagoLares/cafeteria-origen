## Why

La migración funcional está en GraphQL, pero los routers del TP4 aún ofrecen accesos paralelos. Los reportes REST siguen abiertos y el diagnóstico todavía existe. El parser de GraphQL ya limita el JSON a 100 KB. Falta demostrar el rechazo antes de ejecutar resolvers y asegurar una respuesta compatible con el cliente.

La consigna del TP final (páginas 2, 8 y 10) fija las excepciones HTTP, la protección del body y la continuidad de las pruebas. Este cambio reúne la falla 32 y la integración final. Sustituye la planificación separada de `graphql-seguridad-body` y no requiere otro OpenSpec.

## What Changes

- Verificar el límite existente y completar solo las garantías HTTP faltantes.
- Retirar las rutas migradas y el diagnóstico, sin recrearlo en GraphQL.
- Conservar `GET /api/salud` y trasladar la subida a `POST /api/admin/imagenes`, con sesión ADMIN, CSRF y validaciones del TP4. El token se entrega sin una tercera ruta REST.
- Adaptar el cliente y las comprobaciones de seguridad al contrato final.
- Vincular cada prueba heredada con evidencia vigente, migrar las brechas y justificar las sustituciones en el PR.

## Capabilities

### New Capabilities

- `graphql-integracion-final` cubre los límites HTTP, las excepciones REST y la comprobación de las protecciones tras retirar los routers anteriores.

## Impact

Cambios futuros en montaje y errores HTTP, middleware CSRF, rutas, cliente web, checklist, selección de suites y pruebas. Se reutilizan servicios, esquema de negocio, autorización y base de pruebas aislada. La URL anterior de subida y el endpoint de token dejan de ser públicos. El panel y su prueba de integración deben migrar con ellos.

Quedan fuera Docker, documentación final e invalidación de sesiones por cambios de rol. Se conserva el cierre de sesión existente. La implementación requiere aprobación previa en PR.
