# REST vs. GraphQL en Cafetería Origen

Comparación de qué ganamos y qué perdimos al migrar la API de Cafetería Origen de REST (`/api/*`) a GraphQL (`POST /graphql`).

## Qué ganamos

- **Menos peticiones y sin overfetching:** cada pantalla pide exactamente los campos que necesita. El menú público consulta solo `id`, `nombre`, `tipo`, `tamanio`, `precio`, `descripcion` y `variedad.nombre`, sin traer `precio_base`, `precio_por_gramo` ni `gramosCafe`.
- **Contrato único tipado:** `src/graphql/schema.graphql` es la única fuente de verdad y GraphQL Code Generator tipa los resolvers de punta a punta sin `any`.
- **Relaciones sin N+1:** con `DataLoader` por petición (`mesaPorId`, `itemsPorPedidoId`, `productoPorId`, `pedidosPorMesaId`), traer 20 pedidos con sus mesas, ítems y productos ejecuta una cantidad acotada de consultas SQL en lugar de una consulta por fila.

## Qué perdimos (y cómo lo compensamos)

### 1. Caché HTTP
En REST, `GET /api/productos` se cachea directo en navegador, proxies y CDNs con `ETag` o `Cache-Control`. En GraphQL toda la API entra por `POST /graphql`, que HTTP no cachea por defecto. Para recuperarlo en producción habría que usar *persisted queries* por `GET` o una caché normalizada en el cliente.

### 2. Códigos de estado HTTP
En REST cada error se expresa en el status HTTP (`400`, `401`, `403`, `404`, `429`, `500`), lo que simplifica logs y alertas. En GraphQL casi todo responde `200 OK` y los errores viajan en `errors[].extensions.code`. Por eso el cliente (`public/js/graphql.js`) revisa siempre `cuerpo.errors` y el servidor filtra todo en `formatearError`.

### 3. Subida de archivos
REST maneja archivos binarios o Base64 de manera directa; subir archivos por GraphQL agranda la superficie de ataque y complica las validaciones de tamaño y firma binaria. Por eso la subida de imágenes del panel quedó como única ruta REST con las validaciones del TP4.

### 4. Nuevas amenazas específicas de GraphQL
Migrar obligó a sumar defensas que en REST no existían: cerrar introspección y sugerencias en producción (fallas 25 y 31), limitar costo y paginación (falla 28), tope de profundidad y permisos por campo (fallas 27 y 30), límite de alias y batching (fallas 26 y 29) y límite de 100 KB en el body (falla 32).

## Medición con DevTools: pantalla de pedidos (antes y después)

Medido en `http://localhost:8080` desde DevTools → pestaña **Network** (filtro `Fetch/XHR`). Todas las llamadas salen desde el único cliente `graphql.js:12` contra `POST /graphql` con status `200`:

| Acción en la pantalla de pedidos | REST (TP4) | GraphQL (TP Final — medido en DevTools) |
|---|---|---|
| Enviar un pedido desde el carrito | **2 peticiones:** `GET /api/csrf-token` + `POST /api/pedidos` | **1 petición:** `POST /graphql` (`CrearPedido`) — `1.0 kB`, `23 ms`, status `200` |
| Consultar el detalle de un pedido (estado, mesa, ítems y productos) | **1 a 3 peticiones:** `GET /api/pedidos/:id` (+ llamadas extra si se requiere detalle de producto o mesa) | **1 petición:** `POST /graphql` (`Pedido`, resuelto con `DataLoader`) — `1.2 kB`, `26 ms`, status `200` |
| Cargar / filtrar el menú para armar el pedido | `GET /api/productos` (objeto completo con campos internos de precio) | **1 petición:** `POST /graphql` (`Productos`, solo los 7 campos visibles) — `1.1 kB`, `25 ms`, status `200` |

> **Observación práctica de DevTools:** en la pestaña Network todas las peticiones aparecen con el mismo nombre (`graphql`) y status `200`. A diferencia de REST —donde se distingue a simple vista `/api/productos` de `/api/pedidos` y un `201` de un `400`—, para depurar en GraphQL hay que abrir **Payload** y **Response** de cada llamada.