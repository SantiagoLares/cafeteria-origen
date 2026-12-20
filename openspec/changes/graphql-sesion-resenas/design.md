## Context

Base: commit d43314e. El esquema ya declara `login`, `logout`, `yo`, `resenas`, `crearResena` y `eliminarResena`, pero `resolvers/sesion.ts` y `resolvers/resena.ts` están vacíos. La sesión del TP4 vive en `src/middleware/sesion.ts` (id aleatorio, regeneración en el login, cookie HttpOnly + SameSite=Lax + Secure en producción, vencimiento por inactividad y absoluto). Las reseñas se guardan en la tabla `comentarios` (`autor`, `texto`, `calificacion`, `creado_en`) con `comentarios.service.ts`, que ya usa SQL parametrizado.

## Goals / Non-Goals

- Goals: funcionalidades 7 y 8 por GraphQL, reutilizando los servicios y la sesión del TP4; front de reseñas y login del panel migrados.
- Non-Goals: no se cambia el SDL, ni la tabla `comentarios`, ni se agrega un login nuevo al sitio público. No se tocan usuarios, roles ni reportes (integrante 5).

## Decisions

1. **Contexto.** `crearContexto(req, res)` agrega `ip` (de `req.ip`) y `sesion: { iniciar(usuario), cerrar() }`. `iniciar` llama a `crearSesion` (regenera el id y setea la cookie) y `cerrar` llama a `destruirSesion` y borra la cookie `sid`. Los resolvers no reciben `req`/`res` directamente: así se prueban con `executeOperation` pasando un contexto falso.
2. **Mappers.** `Usuario` → `UsuarioSesion` y `Resena` → `Comentario` en `codegen.ts`. Resolvers de tipo: `Usuario.id` = `String(id)`, `Usuario.usuario` = `username`, `Usuario.rol` = rol en mayúsculas (`admin` → `ADMIN`). `Resena.puntaje` = `calificacion`, `Resena.creadaEn` = ISO 8601.
3. **login.** Valida con Zod que `usuario` y `contrasena` no estén vacíos (`BAD_USER_INPUT`). Registra el intento en el límite de login (ver `graphql-seguridad-sesion`), llama a `usuarios.autenticar()` (consulta parametrizada + bcrypt) y, si falla, lanza `UNAUTHENTICATED` con el mismo mensaje para usuario inexistente o contraseña incorrecta, sin reflejar la entrada. Si está bien, abre la sesión y devuelve el usuario.
4. **logout.** Cierra la sesión en el servidor y borra la cookie. Devuelve `true` aunque no hubiera sesión (igual que el `POST /api/auth/logout` del TP4).
5. **yo.** Devuelve `ctx.usuario` o `null`; nunca lanza error.
6. **resenas.** Pública. Devuelve todas las reseñas, de la más nueva a la más vieja (`comentarios.listar()`).
7. **crearResena.** `exigirSesion`. Zod: `texto` entre 1 y 500 caracteres, `puntaje` entero entre 1 y 5. El autor sale de la sesión (`nombre`, o `username` si no tiene). El texto se guarda tal cual (sin sanitizar en el servidor) y el front lo muestra con `textContent` (falla 6 del TP4). Los mensajes de error son fijos y no reflejan la entrada.
8. **eliminarResena.** `exigirRol(ADMIN)`; `id` entero positivo (`BAD_USER_INPUT`); si no existe, `NOT_FOUND`. Devuelve `true`.
9. **Front.** `resenas.js` usa las operaciones `Resenas`, `SesionResenas` y `CrearResena`, con valores siempre en `variables`. Pide solo `autor texto puntaje`. Si no hay sesión muestra el aviso y no borra lo escrito. El campo «Tu nombre» del formulario se quita porque el autor sale de la sesión. `admin.js` usa `LoginPanel`, `LogoutPanel` y `SesionPanel`.

## Risks / Trade-offs

- El sitio público no tiene formulario de login: un cliente necesita iniciar sesión en el panel para publicar una reseña. Se deja así para no inventar una pantalla que la consigna no pide; se consulta al grupo.
- `Contexto` suma campos obligatorios: se actualiza `tests/helpers-graphql.ts` para que los tests de los otros integrantes sigan compilando (sin cambiar sus aserciones).
- Mientras existan las rutas REST de auth y comentarios, hay dos puertas al mismo dominio. Se cierran cuando `check:security` deje de depender de ellas.
