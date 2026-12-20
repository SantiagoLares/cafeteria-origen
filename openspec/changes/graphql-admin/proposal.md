## Why

La funcionalidad 9 requiere administrar la cafetería desde el panel con la sesión GraphQL existente. El esquema declara ocho operaciones sin resolver. El panel aún depende de REST para usuarios, productos, ventas y conexión. La edición no permite seleccionar un producto y el diagnóstico debe desaparecer de la interfaz.

## What Changes

- Implementar usuarios, cambio de rol con protección de la falla 19 y cambio de contraseña propia.
- Proteger los reportes, conservar las métricas y el detalle por variedad e incorporar el informe por origen con fechas.
- Completar el alta, la edición y la baja lógica con datos de edición exclusivos de ADMIN.
- Mantener la prueba de conexión local y quitar el botón y el consumo de diagnóstico sin crear una operación equivalente.
- Migrar estas acciones a operaciones nombradas con variables y verificar permisos, errores y recorridos del panel mediante TDD.

## Capabilities

### New Capabilities

- `graphql-admin` cubre la funcionalidad 9 y sus controles de autorización en API y panel.

## Impact

Afecta al contrato GraphQL, tipos generados, resolvers administrativos, servicios de usuarios, catálogo, reportes y conexión, panel y pruebas. Requiere coordinar el esquema y el panel compartidos. Las operaciones existentes de sesión, reseñas, pedidos y barra conservan su contrato.

El límite del body corresponde a `graphql-seguridad-body`. La subida segura, el retiro de REST incluido `/api/_diagnostico`, el checklist de seguridad y Docker corresponden a `graphql-integracion-final`. Hasta ese retiro, la autorización GraphQL no protege las rutas REST de reportes que siguen abiertas.
