# Especificación: el esquema no se filtra en producción

## ADDED Requirements

### Requirement: Introspección cerrada en producción (falla 25)
Cualquiera puede descargar el esquema completo con `__schema`. En producción la introspección está desactivada y no hay Sandbox ni Playground.

#### CA-1: en producción la introspección se rechaza
- **Dado** un servidor creado con `produccion: true`
- **Cuando** se ejecuta `{ __schema { types { name } } }`
- **Entonces** la respuesta trae un error y no trae `data.__schema`

#### CA-2: fuera de producción la introspección funciona
- **Dado** un servidor creado con `produccion: false`
- **Cuando** se ejecuta `{ __schema { types { name } } }`
- **Entonces** la respuesta incluye el tipo `Producto`

### Requirement: Mensajes sin sugerencias en producción (falla 31)
Las sugerencias del tipo «¿Quisiste decir cambiarRol?» revelan operaciones ocultas. En producción los mensajes de error no las incluyen.

#### CA-3: en producción no hay sugerencias
- **Dado** un servidor creado con `produccion: true`
- **Cuando** se consulta un campo con un error de tipeo (`productos { nombr }`)
- **Entonces** hay un error `GRAPHQL_VALIDATION_FAILED` y su mensaje no contiene «Did you mean»

#### CA-4: fuera de producción las sugerencias siguen (control)
- **Dado** un servidor creado con `produccion: false`
- **Cuando** se consulta el mismo campo con error de tipeo
- **Entonces** el mensaje sí contiene «Did you mean»
