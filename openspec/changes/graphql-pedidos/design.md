# Diseño: pedidos, mesas y carga sin N+1

## Base de datos y estados
En `docker/initdb/01-esquema.sql`:
- Se agrega la tabla `mesas`:
  ```sql
  CREATE TABLE IF NOT EXISTS mesas (
      id     SERIAL PRIMARY KEY,
      numero INTEGER NOT NULL UNIQUE
  );
  ```
- En `pedidos` se agrega `mesa_id INTEGER REFERENCES mesas(id)` (nullable: `NULL` representa un pedido para retirar en la barra) y se actualiza el valor por defecto de `estado` a `'PENDIENTE'` (estados válidos en GraphQL: `PENDIENTE`, `EN_PREPARACION`, `LISTO`, `ENTREGADO`, `CANCELADO`). Se conservan las columnas `mesa` y `cliente` para no romper las rutas REST existentes.
- Se agrega el índice `idx_pedidos_mesa_id ON pedidos(mesa_id)` para acelerar las lecturas por mesa y el loader `pedidosPorMesaId`.
- En `src/inicializar.ts`, `inicializarBase()` carga mesas iniciales (del 1 al 10) con `INSERT INTO mesas (numero) VALUES ($1) ON CONFLICT (numero) DO NOTHING` para que la base esté lista tanto en Docker como en PGlite.

## Estructura de tipos y mappers
- En `src/tipos.ts` se agregan:
  - `EstadoPedidoGql = 'PENDIENTE' | 'EN_PREPARACION' | 'LISTO' | 'ENTREGADO' | 'CANCELADO'`
  - `Mesa` (`{ id: number; numero: number }`)
  - Campo `mesa_id: number | null` en `Pedido`
  - Fila `PedidoItemFila` (`id`, `pedido_id`, `producto_id`, `cantidad`, `precio_unitario`)
- En `codegen.ts` se registran los mappers `Pedido`, `ItemPedido` y `Mesa` apuntando a `src/tipos.ts` y se regenera `src/graphql/generated/tipos.ts` con `npm run codegen`, evitando cualquier `any` en resolvers.

## Servicio y resolvers delgados
- `src/services/pedidos.service.ts` concentra todo el SQL parametrizado:
  - `crearPedido({ mesaId, items })`:
    1. Si `mesaId` viene definido, verifica que la mesa exista en `mesas`; si no existe, lanza error de entrada inválida.
    2. Busca en una sola consulta parametrizada (`SELECT * FROM productos WHERE id = ANY($1::int[]) AND activo = true`) todos los productos referenciados; si alguno falta o está inactivo, falla antes de insertar nada.
    3. Calcula el precio unitario de cada ítem con `calcularPrecio(producto)` de `src/catalogo.ts` y suma `precioUnitario * cantidad` para obtener `total`.
    4. Inserta el pedido con `mesa_id`, `estado = 'PENDIENTE'` y `total`, e inserta las filas correspondientes en `pedido_items` (con `precio_unitario` calculado).
    5. Devuelve la fila `Pedido` recién creada.
  - `obtenerPorId(id)`: valida con `parsearIdEntero`; si no es entero positivo o no existe la fila, devuelve `null`.
  - Funciones de lectura en lote para los DataLoaders (siempre con `ANY($1::int[])`): `obtenerMesasPorIds`, `obtenerItemsPorPedidoIds`, `obtenerPedidosPorMesaIds`.
- `src/graphql/resolvers/pedido.ts` mantiene resolvers delgados:
  - `Mutation.crearPedido`: valida `args.input` con Zod mediante `validar(...)`:
    - `mesaId`: `z.number().int().positive().nullish()`
    - `items`: `z.array(ItemPedidoInputSchema).min(1).max(20)`
    - `productoId`: entero positivo parseable (cadena numérica o número)
    - `cantidad`: `z.number().int().min(1).max(20)`
    Convierte los errores de mesa o producto inexistente en `errorApi('BAD_USER_INPUT', ...)`. No exige sesión.
  - `Query.pedido`: delega en `pedidos.obtenerPorId(id)`. No exige sesión y devuelve `null` ante id inexistente o no numérico.
  - `Pedido`:
    - `mesa`: si `pedido.mesa_id != null`, usa `ctx.loaders.mesaPorId.load(pedido.mesa_id)`; si no, `null`.
    - `items`: `ctx.loaders.itemsPorPedidoId.load(pedido.id)`.
    - `estado`: normaliza el estado almacenado al enum `EstadoPedido`.
    - `total`: convierte `NUMERIC` de PostgreSQL a entero (`Number(pedido.total)`).
    - `creadoEn`: convierte `creado_en` a cadena ISO 8601 (`toISOString()`).
  - `ItemPedido`:
    - `producto`: `ctx.loaders.productoPorId.load(item.producto_id)`.
    - `cantidad`: `item.cantidad`.
    - `subtotal`: `Number(item.precio_unitario) * item.cantidad`.
  - `Mesa`:
    - `pedidos`: carga `ctx.loaders.pedidosPorMesaId.load(mesa.id)` y, si viene `args.estado`, filtra en memoria por ese estado. (La autorización de acceso por rol sobre `Mesa.pedidos` corresponde a la falla 30 del integrante 3.)

## DataLoaders y presupuesto SQL (funcionalidad 10)
En `src/graphql/loaders.ts`, `crearLoaders()` instancia un conjunto nuevo por petición (invocado desde `crearContexto` en `src/graphql/contexto.ts`):
- `productoPorId`: ya existente (`SELECT * FROM productos WHERE id = ANY($1::int[])`).
- `mesaPorId`: `DataLoader<number, Mesa | null>` sobre `SELECT id, numero FROM mesas WHERE id = ANY($1::int[])`, devolviendo `ids.map(id => porId.get(id) ?? null)`.
- `itemsPorPedidoId`: `DataLoader<number, PedidoItemFila[]>` sobre `SELECT id, pedido_id, producto_id, cantidad, precio_unitario FROM pedido_items WHERE pedido_id = ANY($1::int[]) ORDER BY id`, agrupando en un `Map<number, PedidoItemFila[]>` y devolviendo `ids.map(id => porPedido.get(id) ?? [])`.
- `pedidosPorMesaId`: `DataLoader<number, Pedido[]>` sobre `SELECT * FROM pedidos WHERE mesa_id = ANY($1::int[]) ORDER BY id DESC`, agrupando por `mesa_id` y devolviendo `ids.map(id => porMesa.get(id) ?? [])`.

Para traer 20 pedidos con sus mesas, ítems y productos:
1. 1 consulta para listar los pedidos (o el pedido raíz + `pedidosPorMesaId`).
2. 1 consulta en lote de `mesaPorId`.
3. 1 consulta en lote de `itemsPorPedidoId`.
4. 1 consulta en lote de `productoPorId`.
Total: 4 a 5 consultas SQL, siempre por debajo del tope de 6 consultas exigido por la especificación.

## Errores y códigos
- Validación de `NuevoPedidoInput` (cantidad de ítems, rango de `cantidad`, `mesaId` inválido, `productoId` no numérico): `BAD_USER_INPUT`.
- Mesa inexistente o producto inexistente/inactivo en `crearPedido`: `BAD_USER_INPUT`.
- `Query.pedido` con id inexistente o no numérico: devuelve `null` sin error.
- Cualquier falla inesperada de base de datos pasa por `formatearError` y responde `INTERNAL_SERVER_ERROR` sin filtrar SQL ni stack.

## Riesgos de seguridad
- Inyección SQL: todas las consultas en `pedidos.service.ts` y `loaders.ts` usan parámetros `$1, $2...` y `ANY($1::int[])`, nunca concatenación.
- Manipulación de precios: el cliente solo envía `productoId` y `cantidad`; el precio unitario y el total se calculan en el servidor con `calcularPrecio()`.
- Validación de entrada: Zod impone los límites de 1 a 20 ítems y 1 a 20 unidades por ítem en el servidor (mantiene la corrección del TP4).
- Aislamiento de caché: `crearLoaders()` se ejecuta una vez por petición en `crearContexto`, evitando fugas o datos obsoletos entre usuarios.
- Atomicidad: validar mesa y todos los productos antes de ejecutar los `INSERT` impide dejar pedidos huérfanos o incompletos si un ítem es inválido.
