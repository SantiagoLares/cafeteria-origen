## Context

El esquema en `src/graphql/schema.graphql` es la fuente del contrato. El índice ya combina `resolversAdmin`. Codegen mapea Usuario a UsuarioSesion y Producto a ProductoConPrecio. El panel comparte sesión y pedidos con otros cambios.

## Goals / Non-Goals

- Completar administración y sus pruebas sin alterar la sesión, el catálogo público ni los permisos de pedidos.
- Mantener la subida existente intacta. Quedan fuera los routers REST, la falla 32, Docker y `check:security`. Retirar únicamente la interfaz y el consumo de diagnóstico en este cambio.

## Decisions

### Contrato SDL de administración

Fragmento consolidado para revisión. Al integrarlo se fusionan los campos de Query, Mutation y Usuario con los existentes. Los tipos compartidos se muestran como referencia. Los argumentos opcionales de usuarios preservan las consultas sin argumentos. Todas las operaciones nuevas requieren ADMIN salvo cambiarContrasena. La consulta pública productos conserva sus permisos.

```graphql
enum Rol { ADMIN BARISTA MOZO CLIENTE }

enum TipoProducto { EXPRESO FILTRADO PASTELERIA }

type Variedad {
  nombre: String!
  descripcion: String!
}

type Producto {
  id: ID!
  tipo: TipoProducto!
  nombre: String!
  descripcion: String
  tamanio: String
  gramosCafe: Int
  variedad: Variedad
  precio: Int! # resultado de calcularPrecio(), en pesos
}

type Usuario {
  id: ID!
  usuario: String!
  rol: Rol!
  nombre: String # ADMIN
}

type ReporteOrigen {
  origen: String!
  unidades: Int!
  facturado: Int!
}

input FiltroProductos {
  tipo: TipoProducto
  origen: String
  texto: String
  precioMax: Int
}

input ProductoInput {
  nombre: String!
  tipo: TipoProducto!
  origen: String
  tamanio: String
  gramosCafe: Int
  precioBase: Int!
  precioPorGramo: Int!
  descripcion: String
  activo: Boolean
}

type ProductoAdmin {
  producto: Producto!
  precioBase: Int!
  precioPorGramo: Int!
  activo: Boolean!
}

type Facturacion {
  facturado: Int!
  pedidos: Int!
}

type CantidadVendidaPorTipo {
  tipo: TipoProducto!
  unidades: Int!
}

type ProductoMasVendido {
  id: ID!
  nombre: String!
  tipo: TipoProducto!
  unidades: Int!
}

type TicketPromedio {
  promedio: Float!
}

type VentaPorVariedad {
  origen: String!
  nombre: String!
  unidades: Int!
  total: Int!
}

type Query {
  productos(filtro: FiltroProductos, limite: Int, offset: Int): [Producto!]!
  usuarios(limite: Int, offset: Int): [Usuario!]!
  productoAdmin(id: ID!): ProductoAdmin!
  reportePorOrigen(desde: String, hasta: String): [ReporteOrigen!]!
  facturacion: Facturacion!
  cantidadVendidaPorTipo: [CantidadVendidaPorTipo!]!
  productoMasVendido: ProductoMasVendido
  ticketPromedio: TicketPromedio!
  ventasPorVariedad(origen: String!, limite: Int, offset: Int): [VentaPorVariedad!]!
}

type Mutation {
  cambiarRol(usuarioId: ID!, rol: Rol!): Usuario! # ADMIN
  cambiarContrasena(nueva: String!): Boolean! # usuario logueado
  probarConexion(host: String!): Boolean! # ADMIN
  crearProducto(input: ProductoInput!): Producto! # ADMIN
  actualizarProducto(id: ID!, input: ProductoInput!): Producto! # ADMIN
  eliminarProducto(id: ID!): Boolean! # ADMIN
}
```

### Autorización y errores

Usar `exigirRol(ctx, 'admin')` en cada operación administrativa y en los campos sensibles de edición. Para `cambiarContrasena`, usar `exigirSesion(ctx)`. Tras la validación del documento por GraphQL, autorizar antes de validar argumentos de negocio o llamar a servicios. Usar Zod con `validar`, `validarPaginacion` y `errorApi`. Validar IDs como enteros positivos dentro del rango de la base. Mapear ausencias a NOT_FOUND, entradas inválidas y nombres duplicados a BAD_USER_INPUT. Conservar el formateador de errores internos.

### Usuarios y credenciales

Mantener `usuarios`, `cambiarRol(usuarioId, rol)` y `cambiarContrasena(nueva)`. Incorporar argumentos opcionales limite y offset en usuarios, con orden por ID. Seleccionar únicamente columnas necesarias y mapear username a usuario y roles internos al enum existente. Comparar el ID normalizado con el de la sesión antes de escribir. La actualización de rol tiene columnas fijas, valores parametrizados y una proyección segura. No pasar objetos arbitrarios a actualizar().

Para conservar la columna Nombre agregar solo `Usuario.nombre` nullable, con autorización ADMIN en el resolver del campo, incluso desde yo o login. No solicitarlo en operaciones compartidas.

La contraseña se cambia por ID de sesión con el hash bcrypt existente. Devolver solo confirmación. No registrar argumentos sensibles ni retornar filas con credenciales. La ruta admin.routes.ts solo exige que nueva tenga valor, usuarios.service.ts la hashea sin comprobar longitud y el formulario solo exige presencia. El mínimo del login valida el acceso, no el cambio. Para cambiarContrasena exigir al menos 8 caracteres (puntos de código Unicode) y como máximo 72 bytes UTF-8 por el límite de bcrypt. Rechazar claves compuestas solo por espacios y conservar literalmente las válidas. Mantener el login existente.

### Reportes

Conservar `reportePorOrigen(desde, hasta)` con origen, unidades y facturado. Incorporar los siguientes campos adicionales de Query, todos exclusivos de ADMIN.

| Campo | Resultado |
| --- | --- |
| facturacion | facturado y pedidos |
| cantidadVendidaPorTipo | lista de tipo y unidades |
| productoMasVendido | id, nombre, tipo y unidades, o null |
| ticketPromedio | promedio numérico con decimales |
| ventasPorVariedad(origen, limite, offset) | origen, nombre, unidades y total por producto |

Pedir las métricas juntas en una operación nombrada para reutilizarlas en Resumen y Reportes. Mantener el detalle separado del agregado por origen. Usar la lista de variedades del dominio. Agrupar con SQL parametrizado, convertir valores NUMERIC a números y usar importes históricos del pedido o sus ítems. No reconstruir ventas con precios actuales.

Conservar todos los estados, incluidos PENDIENTE, EN_PREPARACION, LISTO, ENTREGADO, CANCELADO y valores históricos. En `src/services/reportes.service.ts`, facturación y promedio leen pedidos sin filtrar estado. Las otras tres consultas leen ítems y productos sin filtrar por estado del pedido. `tests/reportes.test.ts` comprueba el incremento al crear un pedido, que `src/services/pedidos.service.ts` inserta como PENDIENTE. La suite existente no distingue cancelados ni cubre cada estado por separado. Aplicar la misma regla al agregado por origen.

Para el agregado excluir productos sin origen. Usar fechas de calendario YYYY-MM-DD en America/Argentina/Buenos_Aires, desde el inicio del primer día hasta el inicio exclusivo del día posterior a hasta. Aceptar extremos omitidos. Ordenar el detalle por nombre e ID y resolver empates de ventas por ID ascendente. Redondear el promedio a dos decimales.

### Productos

Reutilizar `productos` paginado para la tabla de activos. Incorporar `productoAdmin(id)` para cargar un producto activo con un tipo separado que contenga el Producto público, precioBase, precioPorGramo y activo. Proteger la consulta y los campos administrativos. No agregar datos de edición a Producto. Conservar los tres nombres y retornos de mutaciones del SDL.

Mapear EXPRESO a espresso, FILTRADO a filtrado y PASTELERIA a pasteleria. Traducir origen, tamanio y gramosCafe a variedad, tamano y gramos. Coordinar la reutilización de conversiones con catálogo. El servicio devuelve ProductoConPrecio usando únicamente `calcularPrecio()`. Validar rangos compatibles con almacenamiento y salida GraphQL antes de persistir.

Crear activos, rechazar activo=false en altas y ediciones y reservar la baja a eliminarProducto. Actualizar o desactivar solo filas activas con condición en la propia escritura. Una fila inactiva se trata como ausente para estas operaciones. No modificar lecturas históricas de pedidos.

### Conexión y panel

Extraer la comprobación a un servicio con lista exacta localhost y 127.0.0.1, ejecutable fijo, argumentos separados, shell deshabilitado y tiempo máximo de 10 segundos. No devolver el comando ni sus salidas. Aislar la ejecución en pruebas.

Usar `Origen.consultar`, operaciones nombradas, variables y textContent. Cargar únicamente secciones autorizadas. Mantener el estado anterior hasta confirmar éxito, revertir selecciones fallidas y limpiar datos privados al cerrar sesión. No borrar el formulario de edición por un error. Respetar profundidad 6, máximo 10 alias, costo 1500, páginas de 1 a 50 con offset no negativo y batching deshabilitado. No cambiar las reglas compartidas.

## Risks / Trade-offs

- La sesión almacena una copia del rol. Un cambio en PostgreSQL puede dejar permisos antiguos vigentes. Proponer al responsable de sesión invalidar las sesiones del usuario afectado al confirmar el cambio y verificar la siguiente petición HTTP. Esta propuesta requiere revisión conjunta y queda fuera de la implementación actual.
- Los endpoints REST antiguos siguen disponibles hasta la integración final. No considerar cerrada la exposición global de reportes o hashes por completar este cambio. Coordinar su retirada antes del despliegue.
- Los tests REST no se eliminan para conseguir una suite verde. Migrar sus garantías a pruebas GraphQL y coordinar su retiro posterior.

## Open Questions

Queda pendiente coordinar con el responsable de sesión la invalidación de sesiones tras un cambio de rol.
