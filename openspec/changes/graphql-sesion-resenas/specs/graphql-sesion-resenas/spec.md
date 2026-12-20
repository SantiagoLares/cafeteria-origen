# Especificación: sesión y reseñas (funcionalidades 7 y 8)

## ADDED Requirements

### Requirement: Sesión con cookie (funcionalidad 8)

`login` y `logout` SHALL usar la misma sesión con cookie del TP4. `yo` devuelve el usuario actual o `null`. El mensaje de error del login es el mismo si falla el usuario o la contraseña (falla 17 del TP4).

```graphql
type Usuario {
  id: ID!
  usuario: String!
  rol: Rol!
}

type Query {
  yo: Usuario
}

type Mutation {
  login(usuario: String!, contrasena: String!): Usuario!
  logout: Boolean!
}
```

Códigos de error: `BAD_USER_INPUT` (usuario o contraseña vacíos), `UNAUTHENTICATED` (credenciales incorrectas), `TOO_MANY_REQUESTS` (límite de intentos, ver `graphql-seguridad-sesion`).

#### Scenario: CA-1 - Login correcto
- **GIVEN** un usuario existente con contraseña conocida
- **WHEN** ejecuta `login` con esas credenciales
- **THEN** devuelve `{ id, usuario, rol }` con el rol en mayúsculas y abre una sesión nueva en el servidor

#### Scenario: CA-2 - Mismo mensaje para usuario inexistente y contraseña incorrecta
- **GIVEN** un usuario existente
- **WHEN** se intenta `login` con una contraseña incorrecta y, por separado, con un usuario inexistente
- **THEN** ambas respuestas traen `UNAUTHENTICATED` con el mismo `message`, que no incluye lo que escribió el usuario, y no se abre sesión

#### Scenario: CA-3 - Credenciales vacías
- **GIVEN** el servidor
- **WHEN** se ejecuta `login` con `usuario` o `contrasena` vacíos
- **THEN** responde `BAD_USER_INPUT` sin consultar la base

#### Scenario: CA-4 - yo con y sin sesión
- **GIVEN** un contexto anónimo y un contexto con sesión
- **WHEN** consultan `yo`
- **THEN** el anónimo recibe `null` sin errores y el logueado recibe su `{ id, usuario, rol }`

#### Scenario: CA-5 - Logout
- **GIVEN** una sesión abierta
- **WHEN** ejecuta `logout`
- **THEN** devuelve `true`, la sesión se borra del servidor y la cookie se elimina; sin sesión también devuelve `true`

#### Scenario: CA-6 - Cookie de punta a punta por HTTP
- **GIVEN** la app Express con `POST /graphql`
- **WHEN** se hace `login` por HTTP
- **THEN** la respuesta setea la cookie `sid` con `HttpOnly` y `SameSite=Lax`, con un id aleatorio de 64 caracteres hexadecimales; con esa cookie `yo` devuelve el usuario, después de `logout` la misma cookie ya no sirve (`yo` devuelve `null`) y un segundo login genera un id distinto

#### Scenario: CA-7 - Login no inyectable
- **GIVEN** el servidor
- **WHEN** se ejecuta `login` con `' OR 1=1 --` o `admin'--` como usuario
- **THEN** responde `UNAUTHENTICATED` y no queda sesión abierta (`yo` es `null`)

### Requirement: Reseñas (funcionalidad 7)

`resenas` SHALL ser pública. `crearResena` exige sesión, un texto de entre 1 y 500 caracteres y un puntaje entero entre 1 y 5. El texto se guarda tal cual y se escapa al mostrarlo (falla 6 del TP4). `eliminarResena` es solo para ADMIN.

```graphql
type Resena {
  id: ID!
  autor: String!
  texto: String!
  puntaje: Int!
  creadaEn: String!
}

type Query {
  resenas: [Resena!]!
}

type Mutation {
  crearResena(texto: String!, puntaje: Int!): Resena!   # usuario logueado
  eliminarResena(id: ID!): Boolean!                    # ADMIN
}
```

Códigos de error: `UNAUTHENTICATED` (sin sesión), `FORBIDDEN` (rol insuficiente), `BAD_USER_INPUT` (texto vacío o de más de 500 caracteres, puntaje fuera de 1..5, id inválido), `NOT_FOUND` (reseña inexistente).

#### Scenario: CA-8 - Listado público
- **GIVEN** reseñas guardadas
- **WHEN** un anónimo consulta `resenas`
- **THEN** recibe todas, de la más nueva a la más vieja, con `autor`, `texto`, `puntaje` y `creadaEn` en ISO 8601

#### Scenario: CA-9 - Crear reseña con sesión
- **GIVEN** un usuario logueado
- **WHEN** ejecuta `crearResena` con texto válido y puntaje 1..5
- **THEN** devuelve la reseña con el autor tomado de la sesión, y el texto queda guardado exactamente igual, aunque contenga HTML como `<script>`

#### Scenario: CA-10 - Crear reseña sin sesión
- **GIVEN** un contexto anónimo
- **WHEN** ejecuta `crearResena`
- **THEN** responde `UNAUTHENTICATED` y no se guarda nada

#### Scenario: CA-11 - Validación del texto y el puntaje
- **GIVEN** un usuario logueado
- **WHEN** ejecuta `crearResena` con texto vacío, con 501 caracteres, con puntaje 0, 6 o 4.5
- **THEN** responde `BAD_USER_INPUT` con un mensaje en castellano que no refleja la entrada, y no se guarda nada; con exactamente 1 y 500 caracteres se acepta

#### Scenario: CA-12 - Eliminar reseña como ADMIN
- **GIVEN** una reseña existente y un ADMIN
- **WHEN** ejecuta `eliminarResena`
- **THEN** devuelve `true` y la reseña deja de aparecer en `resenas`

#### Scenario: CA-13 - Eliminar reseña: permisos, id inválido e inexistente
- **GIVEN** una reseña existente
- **WHEN** un anónimo, un CLIENTE o un BARISTA ejecutan `eliminarResena`, o un ADMIN lo hace con id `abc` o con un id que no existe
- **THEN** responde `UNAUTHENTICATED`, `FORBIDDEN`, `BAD_USER_INPUT` o `NOT_FOUND` respectivamente, y la reseña no se borra

### Requirement: Front de reseñas y login del panel

El sitio y el panel SHALL hablar solo con `/graphql` mediante `Origen.consultar`, con operaciones nombradas y valores en `variables`.

#### Scenario: CA-14 - Reseñas en el sitio
- **GIVEN** el sitio público
- **WHEN** carga la sección de reseñas o se envía el formulario
- **THEN** `resenas.js` usa `Resenas` (solo `autor texto puntaje`) y `CrearResena`, muestra los textos y los errores con `textContent`, y si la publicación falla conserva lo escrito

#### Scenario: CA-15 - Login del panel
- **GIVEN** el panel de administración
- **WHEN** se abre, se inicia sesión o se cierra
- **THEN** `admin.js` usa `SesionPanel`, `LoginPanel` y `LogoutPanel` por `Origen.consultar`, sin `fetch` a `/api/auth`
