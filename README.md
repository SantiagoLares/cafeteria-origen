# ☕ Cafetería Origen — proyecto didáctico de Ciberseguridad

> Sitio web + API de una cafetería de especialidad **deliberadamente vulnerable**,
> para el práctico de **Redes y Seguridad (Programación IV)**.
>
> La historia es la de **Valentina**, que abrió una cafetería de especialidad y
> necesita ordenar los pedidos que hoy anota en un cuaderno.

El proyecto **funciona**: la web anda, la API responde, los pedidos se calculan
y los tests pasan. Sobre esa base hay **fallas de seguridad reales** (OWASP Top 10)
que los alumnos tienen que encontrar, observar, explicar y corregir.

---

## 1. Levantar el proyecto

Requisitos: **Docker Desktop** (o Docker Engine + Compose v2).

```bash
cd cafeteria-origen
docker compose up -d --build
```

| Qué | Dónde |
|---|---|
| Sitio web | http://localhost:8080 |
| Panel de administración | http://localhost:8080/admin.html |
| API | http://localhost:8080/graphql |
| Healthcheck | http://localhost:8080/api/salud |

> **Si el puerto 8080 está ocupado** (es muy común en máquinas con varios
> proyectos): `export APP_PORT=8090` (Linux/macOS) o `$env:APP_PORT=8090`
> (PowerShell) antes de `docker compose up -d`.

Otros comandos:

```bash
docker compose ps              # estado de los contenedores
docker compose logs -f app     # logs de la aplicación
docker compose restart app     # reiniciar tras editar código
docker compose down            # bajar los contenedores
docker compose down -v         # bajar TODO y borrar la base (volumen)
```

### Editar código

El código está **montado desde el host** (`./src`, `./tests`, `./scripts`), así que
se edita con el IDE y el contenedor toma los cambios al reiniciar:

```bash
docker compose restart app
```

### Correr los tests

Hay **dos baterías**, y conviene entender la diferencia:

| Comando | Qué mide | Al empezar | Al terminar |
|---|---|---|---|
| `npm test` | **Funcional**: el negocio (catálogo, pedidos, login, reportes) | ✔ en verde | ✔ en verde |
| `npm run test:seguridad` | **Seguridad**: comprueba que las fallas estén corregidas | ✘ en rojo | ✔ en verde |
| `npm run test:todo` | Las dos juntas | — | — |

```bash
docker compose exec app npm test              # tests funcionales
docker compose exec app npm run test:seguridad # batería de seguridad
docker compose exec app npm run test:todo      # todo junto
```

> **La batería funcional** describe el comportamiento del negocio. Debe quedar
> **en verde antes de las correcciones y en verde después** (los helpers ya
> buscan el token anti-CSRF si existe, así que el token no los rompe).
>
> **La batería de seguridad** (`tests/seguridad*.test.ts`) es la que comprueba que
> las vulnerabilidades estén **solucionadas**: al principio falla casi entera,
> porque el proyecto es vulnerable a propósito. Cada test que falla dice **qué
> corregir y en qué archivo**. Es la **rúbrica automática** del práctico.

### Correr la checklist de seguridad

```bash
docker compose exec app npm run check:security
```

Devuelve **1** mientras queden controles críticos sin cubrir. Es el **análisis
estático** que complementa a la batería: mira el código, no ejecuta ataques.
El objetivo es que termine en `✔` sin que se rompan los tests.

---

## 2. Usuarios de prueba

| Usuario | Contraseña | Rol | Qué sirve para |
|---|---|---|---|
| `admin` | `admin` | admin | Credencial **por defecto** (falla de configuración) |
| `valentina` | `origen2024` | admin | La dueña del negocio |
| `barista` | `cafe123` | barista | Usuario legítimo no administrador |
| `mozo` | `mozo123` | mozo | Personal de sala |
| `cliente` | `cliente` | cliente | Para probar la **escalada de privilegios** |

Las contraseñas se almacenan mediante hashes bcrypt. Las credenciales de prueba son exclusivamente para desarrollo local.

---

## 3. Estructura

```
cafeteria-origen/
├── docker-compose.yml          # app + base de datos, red propia (10.89.0.0/24)
├── Dockerfile
├── tsconfig.json               # configuración de TypeScript
├── docker/initdb/              # esquema SQL + usuario de mínimos privilegios
├── src/
│   ├── server.ts               # arranque
│   ├── app.ts                  # Express, middlewares, rutas
│   ├── config.ts               # configuración  ← secretos hardcodeados (falla)
│   ├── db.ts                   # pool de PostgreSQL
│   ├── catalogo.ts             # catálogo y cálculo de precios
│   ├── inicializar.ts          # carga inicial de datos
│   ├── tipos.ts                # tipos compartidos (filas de la base, sesión)
│   ├── middleware/             # sesión, auth, errores
│   ├── services/               # lógica de negocio  ← inyecciones SQL
│   ├── routes/                 # endpoints REST
│   └── public/                 # el sitio web (HTML + CSS + JS)
├── tests/                      # tests funcionales (npm test)
│   ├── productos.test.ts
│   ├── pedidos.test.ts
│   ├── auth.test.ts
│   ├── reportes.test.ts
│   ├── seguridad.test.ts            # batería de seguridad (npm run test:seguridad)
│   ├── seguridad-login.test.ts      # (aislada: usa el rate limiter)
│   └── seguridad-fuerza-bruta.test.ts
└── scripts/check-security.ts   # checklist de seguridad (npm run check:security)
```

---

## 4. API REST original (referencia histórica)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/productos?tipo=&variedad=&q=` | Catálogo con filtros |
| GET | `/api/productos/variedades` | Orígenes disponibles |
| GET | `/api/productos/:id` | Un producto |
| POST | `/api/pedidos` | Crear pedido (devuelve el total) |
| GET | `/api/pedidos?mesa=` | Pedidos de todas las mesas |
| GET | `/api/pedidos/:id` | Pedido con sus items |
| PATCH | `/api/pedidos/:id/estado` | Cambiar estado |
| GET | `/api/reportes/facturacion` | Total facturado |
| GET | `/api/reportes/cantidad-vendida` | Unidades por tipo |
| GET | `/api/reportes/mas-vendido` | Producto más vendido |
| GET | `/api/reportes/ticket-promedio` | Ticket promedio |
| GET | `/api/reportes/ventas-por-variedad?variedad=` | Ventas por origen |
| GET | `/api/comentarios` · POST `/api/comentarios` | Reseñas |
| POST | `/api/auth/login` · `/api/auth/logout` · GET `/api/auth/yo` | Sesión |
| — | `/api/admin/*` | Panel (usuarios, productos, conexión, subida de archivos) |
| GET | `/api/_diagnostico` | Diagnóstico del servidor |

### Reglas de negocio

`total de un pedido = Σ (calcularPrecio(producto) × cantidad)`
`calcularPrecio = gramos × precioPorGramo + precioBase`

Precio por gramo: Brasil 140 · Colombia 180 · Etiopía 240.
Precio base: espresso 2500 · filtrado 3200 · muffin 2500 · torta 4200.

El catálogo son **20 productos**: 9 espressos + 9 filtrados + 2 de pastelería.

---

## 5. Vulnerabilidades originales del TP4 (referencia histórica)

Están alineadas con las planillas de seguridad del apunte y con OWASP Top 10.
La tabla es un resumen; el **inventario detallado con archivo y línea** está en
[`VULNERABILIDADES.md`](VULNERABILIDADES.md).

| # | Falla | Dónde | Control del checklist |
|---|---|---|---|
| 1 | **Inyección SQL** en el login | `services/usuarios.service.ts` | SQLI-01/02 |
| 2 | **Inyección SQL** en los filtros del catálogo | `services/catalogo.service.ts` | SQLI-01/02 |
| 3 | **Inyección SQL** en el filtro por mesa | `services/pedidos.service.ts` | SQLI-01/02 |
| 4 | **Inyección SQL** en el reporte por origen | `services/reportes.service.ts` | SQLI-01/02 |
| 5 | **XSS reflejado** en el buscador y en los mensajes de error | `public/js/app.js`, `routes/` | XSS-01/02 |
| 6 | **XSS almacenado** en las reseñas | `public/js/app.js` | XSS-01/02 |
| 7 | **XSS de DOM** en el panel | `public/js/admin.js` | XSS-01 |
| 8 | **CSRF** en todos los formularios que cambian estado | `routes/` | CSRF-01/02 |
| 9 | **Validación débil**: cantidades negativas, sin límites | `services/pedidos.service.ts` | VAL-01/02/03 |
| 10 | **Subida de archivos sin restricciones** (ni extensión, ni MIME, ni tamaño) | `routes/admin.routes.ts` | VAL-04/05 |
| 11 | **Contraseñas en texto plano** | `services/usuarios.service.ts`, `inicializar.ts` | AUTH-01/02/03 |
| 12 | **Sin protección contra fuerza bruta** | `routes/auth.routes.ts` | AUTH-04 |
| 13 | **Cookie de sesión sin HttpOnly/Secure/SameSite** | `middleware/sesion.ts` | AUTH-05/06 |
| 14 | **ID de sesión predecible** (contador) | `middleware/sesion.ts` | AUTH-07/08 |
| 15 | **Sesiones que nunca expiran** | `middleware/sesion.ts` | AUTH-09/10 |
| 16 | **Logout que no invalida la sesión en el servidor** | `routes/auth.routes.ts` | AUTH-11 |
| 17 | **Enumeración de usuarios** en el login | `routes/auth.routes.ts` | AUTH-12 |
| 18 | **Autorización ausente**: cualquier usuario entra al panel | `routes/admin.routes.ts` | AUTH-14 |
| 19 | **Escalada de privilegios**: cualquiera se cambia el rol a admin | `routes/admin.routes.ts` | AUTH-15 |
| 20 | **Inyección de comandos** en "probar conexión" | `routes/admin.routes.ts` | CMD-01/02/03 |
| 21 | **Exposición de secretos** por `/api/_diagnostico` | `routes/debug.routes.ts` | CFG-03/04 |
| 22 | **Stack traces al cliente** | `middleware/errores.ts` | VAL-06 |
| 23 | **Sin cabeceras de seguridad** (helmet, CSP) | `app.ts` | XSS-03 / CFG-01 |
| 24 | **Base de datos sin contraseña y con el superusuario** | `docker-compose.yml` | SQLI-03/05 |

Los detalle de cada falla, cómo observarlas **sin automatizar** y cómo
corregirlas están en:

- **[`VULNERABILIDADES.md`](VULNERABILIDADES.md)** — **catálogo completo** con la
  ubicación exacta (archivo y línea) de las 28 fallas, por qué ocurre cada una,
  cómo se observa a mano y qué control del checklist cubre.
- **[`GUIA-PRACTICA.md`](GUIA-PRACTICA.md)** — para los alumnos.


Cada falla de la tabla tiene además **un test que la detecta** en
`npm run test:seguridad`. El mapeo falla → test está en
[`VULNERABILIDADES.md`](VULNERABILIDADES.md) (columna *Test que la detecta*).

---

## 6. Reglas de la práctica

El apunte es explícito: **se observa y se defiende, no se automatiza**.

- Todo se hace **contra la instalación local** (`localhost`). Nunca contra sistemas ajenos.
- **No se escriben scripts que automatiquen ataques** (ni de fuerza bruta, ni de CSRF).
  La observación es manual, desde la interfaz.
- Cada práctica va acompañada de una **reflexión**: ¿qué habría que cambiar en un
  proyecto real para que esto no pasara?

---

## 7. Entregables del alumno

Copiar el link del repositorio en [`Documento de Google Sheet`](https://docs.google.com/spreadsheets/d/1pDqMmQXn5BgECrv8xF_jXD2uE_Iyz9xq38HmnOxnvBU/edit?gid=0#gid=0)


Herramienta de specs: OpenSpec (o la que haya elegido el grupo).
Levantar: docker compose up -d --build, y el endpoint POST http://localhost:8080/graphql.
Tests: npm test (sin Docker), npm run test:seguridad, npm run check:security.
Esquema: src/graphql/schema.graphql y npm run codegen.
Ejemplo:
query Productos { productos(filtro: { origen: "Colombia", precioMax: 8000 }) { nombre precio } }

## API GraphQL (TP Final)

La API vive en `POST /graphql` (Apollo Server 4 sobre Express). Las especificaciones se escriben con **OpenSpec** en `openspec/changes/`.

### Levantar
    docker compose up -d --build
Endpoint: http://localhost:8080/graphql. Sitio: http://localhost:8080.

### Tests
| Comando | Qué corre |
|---|---|
| `npm test` | Unitarios, resolvers e integración. No necesita Docker (PostgreSQL en memoria) |
| `npm run test:seguridad` | Batería de seguridad, incluidas las fallas 25 a 32 |
| `npm run check:security` | Revisión estática del código |
| `npm run test:e2e` | Recorridos de punta a punta con Playwright |

### Esquema
El contrato está en `src/graphql/schema.graphql`. Después de editarlo: `npm run codegen`.

Esquema final (copia de `src/graphql/schema.graphql`; ese archivo es la única fuente de verdad):

```graphql
enum TipoProducto { EXPRESO FILTRADO PASTELERIA }
enum EstadoPedido { PENDIENTE EN_PREPARACION LISTO ENTREGADO CANCELADO }
enum Rol { ADMIN BARISTA MOZO CLIENTE }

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

type ProductoAdmin {
  producto: Producto!
  precioBase: Int!
  precioPorGramo: Int!
  activo: Boolean!
}

type ItemPedido {
  producto: Producto!
  cantidad: Int!
  subtotal: Int!
}

type Mesa {
  id: ID!
  numero: Int!
  pedidos(estado: EstadoPedido, limite: Int, offset: Int): [Pedido!]!
}

type Pedido {
  id: ID!
  mesa: Mesa # null = para retirar en la barra
  estado: EstadoPedido!
  items: [ItemPedido!]!
  total: Int!
  creadoEn: String! # ISO 8601
}

type Resena {
  id: ID!
  autor: String!
  texto: String!
  puntaje: Int!
  creadaEn: String!
}

type Usuario {
  id: ID!
  usuario: String!
  rol: Rol!
  nombre: String # ADMIN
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

input ItemPedidoInput {
  productoId: ID!
  cantidad: Int!
}

input NuevoPedidoInput {
  mesaId: Int
  items: [ItemPedidoInput!]!
}

# Lo que usa el panel de administración para crear y editar productos.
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

type Query {
  productos(filtro: FiltroProductos, limite: Int, offset: Int): [Producto!]!
  producto(id: ID!): Producto
  productoAdmin(id: ID!): ProductoAdmin! # ADMIN
  pedido(id: ID!): Pedido
  pedidos(mesaId: Int, estado: EstadoPedido, limite: Int, offset: Int): [Pedido!]! # BARISTA, MOZO, ADMIN
  resenas: [Resena!]!
  reportePorOrigen(desde: String, hasta: String): [ReporteOrigen!]! # ADMIN
  usuarios(limite: Int, offset: Int): [Usuario!]! # ADMIN
  yo: Usuario
  facturacion: Facturacion! # ADMIN
  cantidadVendidaPorTipo: [CantidadVendidaPorTipo!]! # ADMIN
  productoMasVendido: ProductoMasVendido # ADMIN
  ticketPromedio: TicketPromedio! # ADMIN
  ventasPorVariedad(origen: String!, limite: Int, offset: Int): [VentaPorVariedad!]! # ADMIN
}

type Mutation {
  login(usuario: String!, contrasena: String!): Usuario!
  logout: Boolean!
  crearPedido(input: NuevoPedidoInput!): Pedido!
  cambiarEstadoPedido(id: ID!, estado: EstadoPedido!): Pedido! # BARISTA, ADMIN
  crearResena(texto: String!, puntaje: Int!): Resena! # usuario logueado
  eliminarResena(id: ID!): Boolean! # ADMIN
  cambiarRol(usuarioId: ID!, rol: Rol!): Usuario! # ADMIN
  cambiarContrasena(nueva: String!): Boolean! # usuario logueado
  probarConexion(host: String!): Boolean! # ADMIN
  crearProducto(input: ProductoInput!): Producto! # ADMIN
  actualizarProducto(id: ID!, input: ProductoInput!): Producto! # ADMIN
  eliminarProducto(id: ID!): Boolean! # ADMIN
}
```

Con `NODE_ENV=test` y la base aislada de los E2E se agrega `src/graphql/schema.test.graphql`, que no está en el esquema de producción:

```graphql
extend type Mutation {
  resetear: Boolean!
  sembrar: Boolean!
}
```

### Ejemplos
Consulta del catálogo:

    query Productos {
      productos(filtro: { origen: "Colombia", precioMax: 8000 }) { nombre tipo precio variedad { nombre } }
    }

Un producto por id:

    query Producto { producto(id: "5") { nombre precio } }

Crear un pedido:

    mutation CrearPedido($input: NuevoPedidoInput!) {
      crearPedido(input: $input) {
        id
        estado
        total
        mesa { numero }
      }
    }

Seguir un pedido por id:

    query Pedido($id: ID!) {
      pedido(id: $id) {
        id
        estado
        total
        mesa { numero }
        items { cantidad subtotal producto { nombre } }
      }
    }

(Cada integrante agrega acá un ejemplo de sus operaciones.)

### Sesión y reseñas — Integrante 4

Iniciar sesión (deja la cookie `sid`, HttpOnly y SameSite=Lax). Máximo 5 intentos fallidos por IP cada 15 minutos, contados por cada `login` que se ejecuta:

    mutation Login($usuario: String!, $contrasena: String!) {
      login(usuario: $usuario, contrasena: $contrasena) { id usuario rol }
    }

Usuario actual (`null` si no hay sesión) y cierre de sesión:

    query Yo { yo { id usuario rol } }

    mutation Logout { logout }

Reseñas (lectura pública; crear exige sesión, texto de 1 a 500 caracteres y puntaje de 1 a 5; eliminar exige ADMIN):

    query Resenas { resenas { id autor texto puntaje creadaEn } }

    mutation CrearResena($texto: String!, $puntaje: Int!) {
      crearResena(texto: $texto, puntaje: $puntaje) { id autor texto puntaje }
    }

    mutation EliminarResena($id: ID!) { eliminarResena(id: $id) }

Límites de seguridad: como máximo 10 alias por operación (falla 26) y sin batching: un arreglo de operaciones responde 400 (falla 29). Toda petición tiene que ir con `Content-Type: application/json` (`csrfPrevention`).

### Documentación del TP
- `SEGURIDAD-GRAPHQL.md`: reflexión de las fallas 25 a 32
- `REST-VS-GRAPHQL.md`: qué se ganó y qué se perdió
- `USO-DE-IA.md`: bitácora del uso de agentes
- `docs/sesiones/`: sesiones exportadas del agente
- Video: <PEGAR EL LINK>


### Cola de pedidos y pantalla de barra — Integrante 3

Acceso a la pantalla de barra: `/barra.html`.

Los roles ADMIN, BARISTA y MOZO pueden consultar la cola. Solo ADMIN y BARISTA pueden modificar los estados.

Transiciones permitidas:

- PENDIENTE → EN_PREPARACION.
- EN_PREPARACION → LISTO.
- LISTO → ENTREGADO.
- PENDIENTE → CANCELADO.

Ejemplo de consulta:

```graphql
query ColaBarra($offset: Int!) {
  pendientes: pedidos(
    estado: PENDIENTE,
    limite: 10,
    offset: $offset
  ) {
    id
    estado
    mesa { numero }
    items { cantidad producto { nombre } }
  }

  preparando: pedidos(
    estado: EN_PREPARACION,
    limite: 10,
    offset: $offset
  ) {
    id
    estado
    mesa { numero }
    items { cantidad producto { nombre } }
  }
}
```

Ejemplo de cambio de estado:

```graphql
mutation CambiarEstado($id: ID!, $estado: EstadoPedido!) {
  cambiarEstadoPedido(id: $id, estado: $estado) {
    id
    estado
  }
}
```

### Pruebas E2E

Instalar las dependencias y Chromium:

```bash
npm ci
npx playwright install chromium
```

Ejecutar:

```bash
npm run test:e2e
```

Playwright inicia automáticamente un servidor aislado en http://127.0.0.1:4173, con PostgreSQL en memoria mediante PGlite.

No requiere Docker ni utiliza la base de datos habitual de la aplicación.

Antes de cada recorrido se ejecutan las mutaciones resetear y sembrar. Estas operaciones están disponibles exclusivamente en modo test con una base aislada verificada.

Para iniciar manualmente este servidor:

```bash
npm run start:e2e
```

Resultado de las verificaciones del integrante 3:

| Verificación | Resultado |
|---|---|
| TypeScript | Sin errores |
| GraphQL Code Generator | Correcto |
| Tests funcionales | 102/102 |
| Tests de seguridad | 31/31 |
| Checklist crítico | 37/37 |
| E2E CA-13: cliente | Aprobado |
| E2E CA-14: barista | Pendiente de la integración del login GraphQL |

### Administración — Integrante 5

Las operaciones administrativas se migraron a GraphQL utilizando OpenSpec, SDD y TDD.

| Operación | Autorización |
|---|---|
| `usuarios` | ADMIN |
| `cambiarRol` | ADMIN, excepto sobre su propia cuenta |
| `cambiarContrasena` | Usuario autenticado, sobre su propia cuenta |
| `productoAdmin` | ADMIN |
| `crearProducto` | ADMIN |
| `actualizarProducto` | ADMIN |
| `eliminarProducto` | ADMIN |
| `facturacion` | ADMIN |
| `cantidadVendidaPorTipo` | ADMIN |
| `productoMasVendido` | ADMIN |
| `ticketPromedio` | ADMIN |
| `ventasPorVariedad` | ADMIN |
| `reportePorOrigen` | ADMIN |
| `probarConexion` | ADMIN |

#### Ejemplos de operaciones

Listado paginado de usuarios:

```graphql
query Usuarios($limite: Int!, $offset: Int!) {
  usuarios(limite: $limite, offset: $offset) {
    id
    usuario
    nombre
    rol
  }
}
```

Cambio de rol:

```graphql
mutation CambiarRol($id: ID!, $rol: Rol!) {
  cambiarRol(usuarioId: $id, rol: $rol) {
    id
    usuario
    rol
  }
}
```

Reporte por origen:

```graphql
query ReportePorOrigen($desde: String, $hasta: String) {
  reportePorOrigen(desde: $desde, hasta: $hasta) {
    origen
    unidades
    facturado
  }
}
```

Prueba de conexión:

```graphql
mutation ProbarConexion($host: String!) {
  probarConexion(host: $host)
}
```

Los únicos hosts permitidos son `localhost` y `127.0.0.1`. El proceso se ejecuta sin shell y con un timeout de 10 segundos.

### Integración final

La API de negocio funciona mediante `POST /graphql`. Las únicas excepciones REST son:

| Método | Ruta | Finalidad |
|---|---|---|
| GET | `/api/salud` | Estado del servicio |
| POST | `/api/admin/imagenes` | Subida de imágenes protegida mediante sesión, rol ADMIN y CSRF |

Los endpoints REST anteriores y la ruta de diagnóstico fueron retirados. Las tablas REST de las secciones anteriores se conservan únicamente como referencia histórica.

El cuerpo HTTP de GraphQL está limitado a 100 KiB (102400 bytes). Las solicitudes que exceden ese límite se rechazan antes de ejecutar los resolvers.

### Docker y actualización de la base de datos

La imagen utiliza Node.js 22, instalación reproducible mediante `npm ci`, soporte para las pruebas y ejecución con un usuario sin privilegios de root.

Si se reutiliza un volumen del TP4, puede faltar la tabla `mesas` o la columna `mesa_id`. En un entorno de desarrollo cuyos datos puedan descartarse, se puede reinicializar la base:

```bash
docker compose down -v
docker compose up -d --build
```

**Advertencia:** `docker compose down -v` elimina los datos persistidos de PostgreSQL. Si deben conservarse, corresponde realizar una migración del esquema.

### Verificaciones finales — Integrante 5

| Verificación | Resultado |
|---|---|
| Tests funcionales | 444/444 |
| Tests de seguridad | 487/487 |
| Checklist crítico | 38/38 |
| Tests E2E | 22/22 |
| Privilegios de PostgreSQL | 1/1 |
| TypeScript | Sin errores |
| Construcción y ejecución de Docker | Correcta |
| Ejecución del contenedor sin root | Verificada |

Las suites funcionales y de seguridad comparten casos, por lo que sus cantidades no deben sumarse como pruebas independientes.

Los tests funcionales, de seguridad y de privilegios fueron verificados dentro de Docker. Los recorridos E2E se ejecutaron localmente.

```bash
docker compose exec app npm test -- --maxWorkers=1
docker compose exec app npm run test:seguridad -- --maxWorkers=1
docker compose exec app npm run test:privilegios
docker compose exec app npm run check:security
docker compose exec app npm run typecheck
```

Quedan como recomendaciones no críticas la comprobación adicional de Origin/Referer y la sustitución de las credenciales de prueba en un entorno productivo.

La invalidación de sesiones activas después de modificar el rol de un usuario queda pendiente de coordinación con el módulo de sesión.