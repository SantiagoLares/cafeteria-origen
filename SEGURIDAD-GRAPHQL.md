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
**Responsable:** integrante 4 (completar)

## Falla 27: consultas profundas
**Responsable:** integrante 3 (completar)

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
**Responsable:** integrante 4 (completar)

## Falla 30: autorización por campo ausente
**Responsable:** integrante 3 (completar)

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
