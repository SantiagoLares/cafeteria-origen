# Tareas: base GraphQL, catálogo y precio

Cada tarea nombra el test que la cubre. Orden: spec, test en rojo, feat en verde.

## 1. Base (funcionalidad 1)
- [ ] 1.1 `errorApi` y `formatearError` conservan código y mensaje esperados y ocultan los inesperados. Test: `tests/unit/errores.test.ts` (CA-3, CA-4).
- [ ] 1.2 `exigirSesion` y `exigirRol`. Test: `tests/unit/autorizacion.test.ts` (CA-5, CA-6, CA-7).
- [ ] 1.3 Montar Apollo en `POST /graphql` con contexto de sesión. Test: `tests/integracion/endpoint.test.ts` (CA-1, CA-2).

## 2. Catálogo (funcionalidad 2)
- [ ] 2.1 `productos(filtro)` por tipo, origen, texto y precio máximo. Test: `tests/resolvers/catalogo.test.ts` (CA-8 a CA-15).
- [ ] 2.2 `producto(id)` devuelve el producto o null. Test: `tests/resolvers/catalogo.test.ts` (CA-16, CA-17).

## 3. Precio (funcionalidad 3)
- [ ] 3.1 `precio` sale de `calcularPrecio()` en todo el catálogo. Test: `tests/resolvers/catalogo.test.ts` (CA-18, CA-19).
- [ ] 3.2 `variedad` con su descripción y null en pastelería. Test: `tests/resolvers/catalogo.test.ts` (CA-20).
