## Context

La referencia es `17bcd13`. La consigna conserva una única escritura REST para imágenes y el healthcheck. Hoy `src/app.ts` monta siete routers del TP4, un emisor de token y el healthcheck. El panel ya migró las operaciones administrativas. Sus dos llamadas REST restantes son el token y la subida con la URL anterior. El recorrido de subida en `tests/e2e/admin.spec.ts` intercepta la escritura, por lo que no demuestra las validaciones reales del servidor.

## Goals / Non-Goals

- Dejar una única vía de negocio en `POST /graphql`, salvo imágenes y salud. Mantener la publicación estática del sitio y de imágenes en `/uploads`.
- Conservar los controles de seguridad previos y su evidencia observable. No cambiar reglas del dominio, permisos, política de sesiones ni operaciones de prueba aisladas.
- No intervenir en Docker, documentación final ni invalidación de sesiones por cambios de rol.

## Decisions

### Falla 32 y errores HTTP

Mantener `express.json({ limit: '100kb' })` de GraphQL antes de cualquier parser más permisivo. Se cuentan bytes del JSON completo en UTF-8, incluida la envoltura, variables y espacios, con un máximo inclusivo de 102 400 bytes. El tamaño de la imagen decodificada tiene otro límite.

Usar Supertest contra la aplicación real. Construir un mismo documento válido con relleno JSON legal y comprobar los bytes enviados, sin una segunda serialización. Probar una mutación observable con el mismo contexto autorizado a ambos lados del límite. Instrumentar la entrada del resolver antes de crear el servidor y verificar el control positivo. No usar únicamente el estado de la base como prueba de que no se ejecutó. La llamada directa a executeOperation omite Express.

El rechazo del parser ocurre antes de Apollo. Conservar HTTP 413 para exceso y 400 para JSON malformado. Se propone el código de transporte existente `BAD_REQUEST` en `errors[].extensions.code` con mensaje breve en castellano. Responder sin eco del contenido ni detalles técnicos. Tratar estos errores antes del manejador genérico que registra el error completo. No modificar las respuestas REST de imágenes. No elevar el límite GraphQL para admitir Base64.

### Contrato HTTP final

| Destino | Decisión |
| --- | --- |
| POST /graphql | Operaciones de negocio, CSRF de Apollo y límites vigentes |
| GET /api/salud | Conservar la respuesta mínima y la disponibilidad sin sesión |
| POST /api/admin/imagenes | Única escritura REST. JSON con nombre y contenidoBase64, respuesta con URL y bytes |
| /uploads y recursos del sitio | Conservar archivos estáticos, sin tratarlos como API de negocio |

Inventario de baja bajo `/api`. Cada combinación de método y ruta se comprueba con datos válidos y permisos suficientes.

| Grupo | Métodos y sufijos retirados |
| --- | --- |
| auth | POST login y logout, GET yo |
| productos | GET raíz, variedades y :id |
| pedidos | GET y POST raíz, GET :id, PATCH :id/estado |
| comentarios | GET y POST raíz, DELETE :id |
| reportes | GET facturacion, cantidad-vendida, mas-vendido, ticket-promedio y ventas-por-variedad |
| admin | GET usuarios, PUT usuarios/:id, POST productos, PUT y DELETE productos/:id, POST cambiar-contrasena, probar-conexion y subir-archivo |
| raíz | GET _diagnostico y GET csrf-token |

Eliminar montajes, imports y módulos de rutas obsoletos. Extraer el único manejador de imágenes o reducir el router a esa ruta. Acotar sesión, rol, parser de imágenes y CSRF al endpoint vigente. Quitar la exención del login REST. Las rutas retiradas deben alcanzar el 404 de Express sin redirecciones, alias ni bloqueos globales que oculten rutas vivas. Verificar el diagnóstico con ADMIN y sin sesión, también en el SDL y el panel. No sustituirlo por una consulta de infraestructura. El healthcheck no debe revelar configuración.

### Transporte CSRF de imágenes

La consigna nombra `/api/admin/imagenes`, mientras el cambio previo conservó temporalmente `/api/admin/subir-archivo`. Se reemplaza la URL y se conserva la garantía del CA-25 anterior. No mantener ambas rutas. Centralizar el transporte en `src/public/js/graphql.js`, único módulo con fetch. El panel solicita la subida mediante una función específica del cliente. Los archivos nunca se envían a Apollo.

Propuesta para revisión: antes de subir, el cliente usa una consulta nombrada de sesión `yo` por POST JSON con una cabecera explícita de solicitud de token. En esa petición autorizada reutilizar `emitirToken` y entregar el valor en la cabecera de respuesta `X-CSRF-Token`, con Cache-Control no-store. Mantener la cookie csrf HttpOnly, SameSite y Secure en producción. No crear campos de negocio ni otra URL. No exponer la cabecera a otros orígenes. El cliente conserva el valor solo durante la subida, reenvía la cookie y la cabecera y aborta si no obtiene token. No incluirlo en URL, registros ni almacenamiento persistente. Mantener `csrfPrevention` en Apollo. No exigir el token de imágenes a operaciones GraphQL ordinarias.

En imágenes, verificar sesión, ADMIN y coincidencia del token con la cookie mediante comparación segura. Probar cada control con los demás satisfechos cuando sea posible. Para aislar CSRF usar un ADMIN real y un archivo válido. Probar ausencia de sesión y rol con un par cookie/cabecera válido en un agente de prueba, sin reutilizar la cookie sid de ADMIN.

### Archivos y aislamiento

Conservar el límite JSON suficiente para 512 KiB codificados en Base64 (actualmente 1 MB), límite binario de 524 288 bytes, validación previa de longitud, Base64, nombre, extensión y firma PNG o JPEG. Mantener UUID, extensión permitida y creación exclusiva dentro del directorio configurado. La firma no equivale a una decodificación completa. No exigir multipart ni dependencias nuevas.

En Supertest configurar un directorio temporal propio antes de importar la aplicación, comparar su contenido antes y después de cada rechazo y retirar únicamente los recursos de prueba. Usar imágenes válidas y comprobar los bytes publicados. Playwright verifica el transporte del panel con la escritura interceptada. Actualizar su lista de rutas permitidas y el destino interceptado en el mismo ciclo de cambio de contrato.

### Evidencia heredada y checklist

Inventariar por nombre cada caso heredado en el PR. Registrar garantía, destino, criterio y motivo de cualquier retiro. Esta tabla indica dónde buscar equivalencias, sin dar por cubierta una aserción por coincidencia de nombres.

| Origen en tests/ | Evidencia que se debe contrastar |
| --- | --- |
| auth.test.ts | resolvers/sesion, integracion/sesion-http. Sin sesión, yo devuelve null según el contrato actual |
| productos.test.ts | resolvers/catalogo y admin-productos. Revisar filtros, precios completos, detalle y ausencias |
| pedidos.test.ts | resolvers/pedidos, cola y e2e/pedidos. Usar los roles actuales para listar y modificar |
| reportes.test.ts | resolvers/admin-reportes, e2e/admin y control HTTP de salud. Conservar sitio y panel, totales tras crear un pedido y autorización |
| seguridad-login.test.ts y seguridad-fuerza-bruta.test.ts | resolvers/sesion, seguridad/alias-login y unit/limite-intentos. Verificar también recuperación tras vencer el bloqueo |
| seguridad.test.ts | Revisar por separado SQL parametrizado, XSS, CSP y cabeceras, mínimos privilegios, validación de entradas, CSRF, imágenes, bcrypt, cookies, sesión, roles, comandos y errores. Reutilizar las suites anteriores, admin-cuentas, admin-usuarios, admin-conexion, resenas, unit/errores y las nuevas comprobaciones HTTP |

Reutilizar `tests/helpers-graphql.ts`, `tests/setup-db.ts`, Vitest, Supertest y Playwright. Para HTTP autenticado usar agente y login GraphQL. Retirar dependencias de `tests/helpers.ts` de rutas eliminadas solo tras migrar sus consumidores. Mantener los controles aplicables fuera de GraphQL en la capa donde tienen sentido. Un 404 no demuestra autorización, una denegación CSRF no demuestra validación de archivos y un mock del navegador no demuestra persistencia.

Adaptar `npm run test:seguridad` para incluir la evidencia de seguridad migrada y de las fallas 25 a 32, aun si reside en integración, resolvers o unitarias. Verificar la selección efectiva con la configuración Vitest. No copiar casos para cambiar de suite. Conservar `npm test` y `test:e2e`. Revisar los scripts legacy cuando ya no queden casos dependientes de REST.

En `scripts/check-security.ts` conservar identificadores y severidad de los controles aplicables. Revisar sesión y login en resolvers, contexto y middleware, roles en resolvers y servicios, conexión en su servicio, imágenes y CSRF en el transporte vigente, validación en Zod y servicios, CSP y parsers en app, límites y errores en servidor y seguridad GraphQL. Sustituir los controles de diagnóstico por comprobaciones de ausencia de montaje y operación en fuentes existentes. No depender de archivos borrados, comentarios o búsquedas globales que acepten una coincidencia ajena. Mantener los controles no afectados. Un archivo requerido ausente debe fallar y un fallo crítico debe conservar la salida no exitosa.

## Risks / Trade-offs

- Coordinar cliente, servidor y E2E para que la nueva URL y la entrega del token entren juntas. La separación por commits TDD no implica desplegar estados intermedios.
- Mantener el límite del body activo en todo momento. Si una protección ya está verde, registrar su cobertura de regresión. Solo las brechas reales generan un ciclo rojo y verde.
- Los controles estáticos orientan la revisión. Las pruebas HTTP y de resolvers verifican el comportamiento real.

## Open Questions

Confirmar en el PR el mecanismo de entrega del token y el código público para 413. Las dos rutas REST finales y el tamaño máximo provienen de la consigna y de AGENTS.md.
