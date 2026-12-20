# Propuesta: introspección y sugerencias en producción

## Por qué
GraphQL publica su propio esquema. En producción eso le regala a un atacante el mapa completo de la API, incluidas las operaciones de administración, y los mensajes de error con sugerencias («¿Quisiste decir cambiarRol?») revelan operaciones ocultas.

## Qué cambia
- Falla 25: con `NODE_ENV=production` la introspección queda desactivada y no hay Sandbox ni Playground.
- Falla 31: con `NODE_ENV=production` los mensajes de error no llevan sugerencias del esquema.

## Fuera de alcance
Fallas 26 a 30 y 32 (otros integrantes).
