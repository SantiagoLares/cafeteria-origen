## Context

Base: commit d1be7b2. El esquema ya declara pedidos y cambiarEstadoPedido. La cola usa exigirRol, Zod y listarPaginado; el servicio REST cambiarEstado permite estados de la lista blanca sin comprobar transiciones. Se conserva la compatibilidad con estados históricos y no se recalculan importes.

## Goals / Non-Goals

- Consultar la cola y avanzar estados con permisos; conservar paginación y DataLoader por petición.
- Pantalla de barra y pedidos del panel vía cliente GraphQL, pruebas repetibles.
- No reescribir autenticación, catálogo, reportes ni clientes HTTP de otros responsables.

## Decisions

1. Mantener `Query.pedidos(mesaId, estado, limite, offset)`. Roles de lectura: barista, mozo y admin. Mutación: barista y admin; verificar permiso antes de leer/escribir. Validar ID positivo y estado con Zod, usar `errorApi` y convertir errores esperados del servicio.
2. En `pedidos.service.ts`, centralizar transiciones y normalizar las equivalencias de estados legacy ya usadas en pedido.ts. Persistir el estado canónico con SQL parametrizado y actualización condicional por estado anterior (o transacción con bloqueo), evitando carreras; ante conflicto rechazar transición. No modificar total, mesa ni ítems. No habilitar estados desconocidos. Si el endpoint REST antiguo sigue por integración, acordar su cierre, no confiar solo en controles del frontend.
3. `barra.html` y módulo JS propio consumen `Origen.consultar`. Una operación nombrada pide las dos listas (alias por estado, dentro del límite de alias y costo); usar tamaños acotados y paginar dentro de una sola operación por página para pedidos adicionales, sin ocultarlos. Respetar máximo 50, costo 1500 y profundidad 6. Mostrar ID, número de mesa o retiro, productos y cantidades; texto dinámico con textContent. Actualización inicial y cada 10 s, sin superponer peticiones; botones según estado y rol, conservar datos si falla operación. Los permisos siempre se aplican también en servidor. Panel: usar operaciones nombradas y variables en su sección, con listado sin ítems innecesarios, acordar cambios con integrante 5. Reutilizar sesión GraphQL del integrante 4 (yo/login/logout).
4. Para E2E, usar servidor HTTP real y DB de test separada; habilitar SDL y resolvers resetear/sembrar solo con NODE_ENV=test y configuración explícita de base de test verificada (fallar cerrado si no es aislada). No exponerlos ni ejecutar borrados contra una base normal. Reset limpia datos de prueba en orden seguro y sesiones de prueba; seed determinista/idempotente reutiliza inicialización con credenciales de prueba y sin datos personales. El fixture reinicia antes de cada recorrido. Ejecutar Playwright con proceso de prueba separado y URL localhost, sin reutilizar un servidor ajeno.
5. TDD: tras aprobar este documento, añadir tests nombrados CA-x y demostrar rojo real. Probar transición en unitarios y resolvers; permisos, estado inválido y conservación de datos. Los tests de UI y E2E se ejecutan con servidor real; mantener los tests del TP4 relacionados y justificar las migraciones. No cambiar tests para hacer pasar código incorrecto.

## Risks / Trade-offs

- Cambios simultáneos en admin.js, seguridad.ts, servidor.ts y package.json: acordar antes de modificar.
- El límite de costo puede rechazar una operación que solicite demasiados ítems: consulta mínima y paginación pequeña, no relajar protecciones para la UI.
- El login GraphQL aún depende del integrante 4; E2E completos esperan su integración. No sustituir por mocks para afirmar E2E reales.
- NODE_ENV=test no garantiza aislamiento por sí mismo; validar configuración y ausencia de rutas/mutaciones de reset en desarrollo y producción.
