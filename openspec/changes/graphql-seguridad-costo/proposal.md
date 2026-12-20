# Propuesta: límite de costo y paginación opcional en consultas

## Por qué
En GraphQL una sola consulta puede combinar listas anidadas (`pedidos -> mesa -> pedidos -> items -> producto`) o repetir selecciones costosas hasta saturar la CPU, la memoria y la base de datos con una petición de pocos bytes (falla 28). Además, sin paginación en las listas principales, el tamaño de la respuesta crece sin cota a medida que aumentan los pedidos o los productos.

## Qué cambia
- Falla 28 — regla de costo máximo por operación: se agrega una `ValidationRule` en `src/graphql/seguridad.ts` que estima el costo de cada operación antes de ejecutarla y la rechaza con `extensions.code: TOO_MANY_REQUESTS` si supera el tope permitido.
- Falla 28 — paginación opcional en listas: se agregan los argumentos opcionales `limite: Int` (entero de 1 a 50) y `offset: Int` (entero mayor o igual a 0) en `Query.productos`, `Query.pedidos` y `Mesa.pedidos`. Los valores fuera de rango devuelven `extensions.code: BAD_USER_INPUT`.
- Documentación de la falla 28 en `SEGURIDAD-GRAPHQL.md`.

## Qué no cambia
Las consultas existentes que no envían `limite` ni `offset` siguen funcionando sin cambios en el cliente (usan `offset: 0` y un tope por defecto de `50` elementos por página). El formato de errores, la autenticación y el resto de los campos del esquema no se alteran.

## Fuera de alcance
Fallas 25 a 27 y 29 a 32 (otros integrantes).

## Impacto
Cambios en `src/graphql/schema.graphql`, `src/graphql/generated/tipos.ts` (`npm run codegen`), `src/graphql/seguridad.ts`, `src/graphql/validacion.ts`, `src/graphql/resolvers/producto.ts`, `src/graphql/resolvers/pedido.ts`, `src/services/pedidos.service.ts` (y coordinación con `src/graphql/resolvers/cola.ts` para `Query.pedidos`), además de `SEGURIDAD-GRAPHQL.md`.
