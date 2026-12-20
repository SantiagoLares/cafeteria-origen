# Seguridad en GraphQL: fallas 25 a 32

Una reflexión por falla. Formato: qué es, cómo se observó, cómo se corrigió y qué test la cubre.
Todo se observó contra `localhost`, sin scripts que automaticen ataques.

## Falla 25: introspección abierta en producción
**Responsable:** integrante 1

**Qué es.** GraphQL puede describir su propio esquema con `__schema` y `__type`. Si queda abierta en producción, cualquiera descarga el mapa completo de la API, incluidas las operaciones de administración (`cambiarRol`, `probarConexion`), y sabe exactamente qué atacar.

**Cómo se observó.** Con la app en desarrollo (`NODE_ENV=development`):
```
curl -s -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d "{\"query\":\"{ __schema { mutationType { fields { name } } } }\"}"
```
Resultado: 
{
    "data": {
        "__schema": {
            "mutationType": {
                "fields": [
                    {
                        "name": "login"
                    },
                    {
                        "name": "logout"
                    },
                    {
                        "name": "crearPedido"
                    },
                    {
                        "name": "cambiarEstadoPedido"
                    },
                    {
                        "name": "crearResena"
                    },
                    {
                        "name": "eliminarResena"
                    },
                    {
                        "name": "cambiarRol"
                    },
                    {
                        "name": "cambiarContrasena"
                    },
                    {
                        "name": "probarConexion"
                    },
                    {
                        "name": "crearProducto"
                    },
                    {
                        "name": "actualizarProducto"
                    },
                    {
                        "name": "eliminarProducto"
                    }
                ]
            }
        }
    }
}

**Cómo se corrigió.** `crearServidor` recibe `produccion` y configura `introspection: !produccion`. Además se desactiva la página de pruebas con `ApolloServerPluginLandingPageDisabled()`, para que no haya Sandbox ni Playground.

**Qué test la cubre.** `tests/seguridad/introspeccion.test.ts` (CA-1 y CA-2).

**Qué cambiaría en un proyecto real.** La introspección sirve para trabajar, así que la dejaría solo en desarrollo y publicaría el esquema para los clientes legítimos por otro canal (un archivo versionado). Y no dependería únicamente de `NODE_ENV`: revisaría en el despliegue que de verdad valga `production`.

## Falla 26: abuso de alias
**Responsable:** integrante 4

**Qué es.** Un alias permite pedir el mismo campo varias veces en una sola operación (`a1: login(...) a2: login(...)`). En REST el límite de intentos del TP4 (`express-rate-limit` sobre `/api/auth/login`) contaba peticiones HTTP; en GraphQL una sola petición puede traer cien `login` con alias, así que ese contador se esquiva.

**Cómo se observó.** Con los tests en rojo (`test: sesión, reseñas, alias, batching y CSRF (rojo)`): una mutación con 100 `login` con alias pasaba la validación y llegaba a ejecutarse, y no había ningún contador de intentos en GraphQL. Para reproducirlo en `localhost` (con el servidor corriendo):
```
curl -s -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d "{\"query\":\"mutation M { a: login(usuario: \\\"barista\\\", contrasena: \\\"x1\\\") { id } b: login(usuario: \\\"barista\\\", contrasena: \\\"x2\\\") { id } }\"}"
```
Al revisarlo apareció un detalle: GraphQL ejecuta las mutaciones en serie y, como `login` devuelve `Usuario!` (no nulo), corta en el primer login fallido. Con este esquema el ataque rinde un intento por petición, pero alcanza con mezclar logins correctos y fallidos, o con que algún día el campo pase a ser nullable, para que vuelva a rendir muchos. Por eso igual se limita.

**Cómo se corrigió.** Dos capas en `src/graphql/seguridad.ts`:
- `reglaAliasMaximo(10)`: regla de validación que cuenta los campos con alias de todo el documento (también dentro de fragmentos) y rechaza con `TOO_MANY_REQUESTS` antes de ejecutar resolvers.
- `LimiteIntentos` / `limiteLogin`: el resolver `login` reserva un intento por cada ejecución (no por petición HTTP) antes de tocar la base o bcrypt. Con 5 fallidos por IP en 15 minutos responde `TOO_MANY_REQUESTS`, aunque la contraseña sea correcta. Los logins correctos devuelven su intento, como `skipSuccessfulRequests` del TP4.

**Qué test la cubre.** `tests/seguridad/alias-login.test.ts` (CA-1 a CA-6) y `tests/unit/limite-intentos.test.ts`.

**Qué cambiaría en un proyecto real.** El contador vive en memoria: se pierde al reiniciar y no se comparte entre réplicas, así que lo llevaría a Redis. Contaría también por cuenta (no solo por IP), para frenar a un atacante que rota IPs contra un mismo usuario, y le daría a cada campo un costo propio en lugar de un tope fijo de alias.

## Falla 27: consultas profundas
**Responsable:** integrante 3 — Santiago Lares.

**Qué es.** GraphQL permite solicitar relaciones anidadas. Sin un límite de profundidad, una operación puede recorrer sucesivamente pedidos y mesas, aumentando el consumo de recursos del servidor.

**Cómo se observó.** Durante la fase roja, la consulta de siete niveles no era rechazada. Fallaron cuatro de los siete tests de profundidad.

Después de implementar la protección, se realizó una comprobación manual contra el servidor aislado en `http://127.0.0.1:4173/graphql`, utilizando el siguiente documento GraphQL:

    query ProfundidadExcedida($id: ID!) {
      pedido(id: $id) {
        mesa {
          pedidos(limite: 1) {
            mesa {
              pedidos(limite: 1) {
                mesa {
                  numero
                }
              }
            }
          }
        }
      }
    }

Resultado observado:

    {
      "errors": [{
        "message": "La consulta supera la profundidad máxima permitida de 6 niveles.",
        "extensions": {
          "code": "TOO_MANY_REQUESTS"
        }
      }]
    }

**Cómo se corrigió.** En `src/graphql/seguridad.ts` se agregó `reglaProfundidadMaxima`, con un límite de seis niveles. La regla analiza el AST de la operación antes de ejecutar los resolvers, contempla fragmentos y alias y conserva las validaciones de costo e introspección existentes.

**Qué tests la cubren.** `tests/seguridad/profundidad.test.ts`: siete tests aprobados, correspondientes a los criterios CA-1 a CA-5.

**Evidencia TDD.**
- Rojo: `1ebd4fb`.
- Verde: `b781092`.

**Qué cambiaría en un proyecto real.** Complementaría el límite de profundidad con límites de complejidad, paginación, monitoreo y límites de frecuencia. Una consulta poco profunda también puede consumir muchos recursos.

## Falla 28: consultas costosas
**Responsable:** integrante 2

**Qué es.** En GraphQL el cliente elige qué campos y relaciones pedir. Sin un límite de complejidad ni un tope de paginación, una sola consulta con listas anidadas (`pedido -> mesa -> pedidos -> mesa -> pedidos -> items`) o con un `limite` excesivo puede agotar la CPU, la memoria y la base de datos (DoS).

**Cómo se observó.** Con la app corriendo en `http://localhost:8080/graphql`:

1. Consulta anidada costosa (sin `limite`, costo estimado `3123 > 1500`):
```bash
curl -s -X POST http://localhost:8080/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"query Costosa { pedido(id: \"1\") { mesa { pedidos { mesa { pedidos { items { producto { id nombre } } } } } } } }"}'

**Cómo se corrigió.** Se implementó reglaCostoMaximo en src/graphql/seguridad.ts (tope COSTO_MAXIMO = 1500, multiplicador por defecto 10 y worst-case 50 si limite llega como variable GraphQL), que rechaza con TOO_MANY_REQUESTS en fase de validación. Además se agregó PaginacionSchema con Zod en src/graphql/validacion.ts (limite entre 1 y 50, offset >= 0, rechazando fuera de rango con BAD_USER_INPUT) aplicada a los listados.

**Qué test la cubre.** tests/seguridad/costo.test.ts (CA-1 a CA-4).

**Qué cambiaría en un proyecto real.** Usaría análisis de complejidad con resolución real de variables y pesos por campo definidos en el esquema (por ejemplo graphql-query-complexity), además de paginación por cursor (Relay Connections) en lugar de OFFSET, porque un OFFSET alto degrada las consultas en PostgreSQL.

## Falla 29: batching sin límite
**Responsable:** integrante 4

**Qué es.** Apollo puede aceptar un arreglo de operaciones en un solo POST (`[{query...}, {query...}, ...]`). Sin límite, un arreglo de 500 operaciones multiplica el trabajo del servidor y, como cada elemento es una operación aparte, esquiva los límites que se aplican por operación (alias, costo, profundidad).

**Cómo se observó.** Apollo Server 4 trae el batching apagado por defecto, así que en este proyecto la falla no estaba abierta: el test `CA-7` pasó ya en el commit en rojo. Para verla hay que activarlo a mano (`allowBatchedHttpRequests: true` en `crearServidor`) y mandar un arreglo:
```
curl -s -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d "[{\"query\":\"query A { yo { id } }\"},{\"query\":\"query B { yo { id } }\"}]"
```
Con la opción activada responde un arreglo con un resultado por operación; con la corrección responde 400.

**Cómo se corrigió.** `allowBatchedHttpRequests: false` escrito explícitamente en `src/graphql/servidor.ts`, para que nadie lo active sin darse cuenta (el valor por defecto podría cambiar en otra versión). Así también se cumple el «máximo 5 operaciones por petición» de `AGENTS.md`.

**Qué test la cubre.** `tests/integracion/csrf-batching.test.ts` (CA-7): un arreglo de 10 `login` fallidos responde 400, no ejecuta ninguno y no suma intentos.

**Qué cambiaría en un proyecto real.** Si un cliente necesitara batching (por ejemplo, para reducir viajes con mala señal), lo habilitaría con un tope chico de operaciones por petición y aplicaría el costo, los alias y el límite de login sobre el lote completo, no operación por operación.

## Falla 30: autorización por campo ausente
**Responsable:** integrante 3 — Santiago Lares.

**Qué es.** Autorizar únicamente los resolvers raíz no garantiza que todos los campos de una respuesta estén protegidos. El seguimiento público de un pedido permitía acceder indirectamente a otros pedidos de la misma mesa mediante `Mesa.pedidos`.

**Cómo se observó.** En la fase roja de TDD fallaron cinco de los nueve tests de autorización por campo.

En el servidor aislado local se creó un pedido asociado a la mesa 1 y se comprobó la consulta del campo protegido sin autenticación:

    query PedidosMesa($id: ID!) {
      pedido(id: $id) {
        id
        mesa {
          numero
          pedidos(limite: 1) {
            id
            estado
          }
        }
      }
    }

Después de la corrección, el acceso anónimo se rechazó con `UNAUTHENTICATED`. Asimismo, se verificó que el seguimiento público del pedido continuara disponible.

Resultado real del seguimiento público:

    {
      "data": {
        "pedido": {
          "id": "1",
          "estado": "PENDIENTE",
          "total": 5020,
          "mesa": {
            "numero": 1
          }
        }
      }
    }

**Cómo se corrigió.** En `src/graphql/resolvers/pedido.ts` se agregó `exigirRol(ctx, 'barista', 'mozo', 'admin')` dentro del resolver `Mesa.pedidos`, antes de consultar el DataLoader.

Los usuarios anónimos reciben `UNAUTHENTICATED`, los clientes reciben `FORBIDDEN` y el personal autorizado conserva el acceso. El seguimiento público de un pedido individual no fue eliminado.

**Qué tests la cubren.** `tests/seguridad/autorizacion-campos.test.ts`: nueve tests aprobados, correspondientes a los criterios CA-1 a CA-5. Se verifica también que un acceso rechazado no consulte el DataLoader.

Se adaptaron los contextos de las pruebas anteriores de costo y N+1 para utilizar un rol autorizado, sin modificar sus aserciones.

**Evidencia TDD.**
- Rojo: `edcb9cd`.
- Adecuación de contextos: `3fad55e`.
- Verde: `46209cb`.

**Qué cambiaría en un proyecto real.** Centralizaría las políticas de autorización y revisaría cada relación que permita acceder a información sensible. Incorporaría controles por propietario del recurso cuando correspondiera, además de los permisos por rol.

## Falla 31: mensajes que filtran el esquema
**Responsable:** integrante 1

**Qué es.** Cuando una consulta tiene un error de tipeo, GraphQL ayuda con sugerencias del tipo «Did you mean "cambiarRol"?». Con eso un atacante puede reconstruir el esquema aunque la introspección esté cerrada: prueba nombres y el servidor le confirma los que existen.

**Cómo se observó.** Con la app en desarrollo:
```
curl -s -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d "{\"query\":\"{ productos { nombr } }\"}"
```
Resultado: 
{
    "errors": [
        {
            "message": "Cannot query field \"nombr\" on type \"Producto\". Did you mean \"nombre\"?",
            "locations": [
                {
                    "line": 1,
                    "column": 15
                }
            ],
            "extensions": {
                "code": "GRAPHQL_VALIDATION_FAILED"
            }
        }
    ]
}

**Cómo se corrigió.** `formatearError` recibe `ocultarSugerencias`. En producción quita las frases «Did you mean …?» del mensaje y conserva el resto del error. `crearServidor` le pasa `produccion`.

**Qué test la cubre.** `tests/seguridad/sugerencias.test.ts` (CA-3 y CA-4).

**Qué cambiaría en un proyecto real.** Quitar las sugerencias dificulta el reconocimiento, pero no reemplaza el control de acceso: la protección de verdad es que cada resolver exija el rol. Además usaría una opción nativa del servidor, si la versión la ofrece, en lugar de filtrar el texto del mensaje con una expresión regular, que es frágil si cambia el idioma o el formato del mensaje.

## Falla 32: tamaño de petición sin límite
**Responsable:** integrante 5 (completar). El límite de 100 KB ya está puesto en `app.ts` al montar `/graphql`; falta su test y su reflexión.
