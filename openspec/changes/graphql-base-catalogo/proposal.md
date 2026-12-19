# Propuesta: base GraphQL, catálogo y precio

## Por qué
La web de Origen es lenta con mala señal: cada pantalla encadena varias llamadas REST y todas reciben el mismo objeto completo. Se migra la API a GraphQL para que cada pantalla pida solo los campos que necesita, en una sola llamada.

## Qué cambia
- Se monta Apollo Server 4 sobre el Express existente en `POST /graphql` (funcionalidad 1).
- Se publica el catálogo con filtros: `productos(filtro)` y `producto(id)` (funcionalidad 2).
- El precio de cada producto sale de `calcularPrecio()` (funcionalidad 3).
- Se crean el contexto (usuario de la sesión), el formato de errores y el helper de roles que usan los demás integrantes.

## Qué no cambia
La base de datos, `services/`, `calcularPrecio()`, el middleware de sesión y la cookie `sid`. GraphQL es otra puerta al mismo dominio.

## Fuera de alcance (lo hacen otros integrantes)
Pedidos, cola de la barra, reseñas, sesión, administración y sus fallas de seguridad.

## Impacto
Archivos nuevos en `src/graphql/`, cambio en `src/app.ts` para montar `/graphql`. Las rutas REST de productos siguen hasta que el front migre.
