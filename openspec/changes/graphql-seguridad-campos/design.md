## Context
Query.pedidos exige barista, mozo o admin; el campo Mesa.pedidos solo valida paginación y carga pedidosPorMesaId. La consulta pública pedido(id) es un requisito independiente de la consigna.

## Goals / Non-Goals
Cerrar la exposición de pedidos ajenos al navegar desde una query pública. Mantener acceso al pedido cuyo ID se conoce, sin convertir todas las relaciones en privadas ni eliminar DataLoader.

## Decisions
- En resolver Mesa.pedidos llamar exigirRol(ctx, 'barista', 'mozo', 'admin') antes de validar/cargar la lista. Reutilizar errores UNAUTHENTICATED y FORBIDDEN. Mantener filtro, paginación, carga por lote y caché por petición.
- No usar controles solo en Query.pedidos: la comprobación por campo aplica a todas las rutas, alias y fragmentos. No filtrar datos protegidos en errores. El campo no nulo puede producir propagación de null a la mesa; seguir el contrato de GraphQL sin cambiar nulabilidad para ocultar el error.
- Revisar también otras nuevas relaciones sensibles al integrar módulos; las operaciones administrativas conservan su rol propio.
- Incompatibilidad detectada: tests/integracion/dataloader-n1.test.ts CA-16 y CA-17 ejecutan Mesa.pedidos con contextoDe() anónimo. Su objetivo es medir lotes, no conceder acceso público. La especificación graphql-pedidos no impone acceso anónimo a esa relación, pero sí al seguimiento individual. Este cambio corrige explícitamente ese supuesto: conservar métricas y aserciones originales, ejecutar solamente la lectura protegida con contextoDe('barista') o equivalente de helper existente según su firma. Tras aprobación, hacer la adaptación justificada en commit separado, no debilitar los tests; añadir casos negativos primero y comprobar que fallan antes de implementar. Las pruebas de seguimiento público se conservan intactas. Revisar demás pruebas relacionadas y coordinar con integrante 2.
- Probar que la autorización bloquea antes de llamar al loader, incluyendo fragmentos/alias y contextos separados; no automatizar observaciones de ataques fuera de tests locales.

## Risks / Trade-offs
Cambiar contexto de tests sin documentar la nueva regla violaría TDD; por ello este documento registra la corrección contractual y requiere revisión previa. La lista de pedidos protegida no debe salir de caché de otra petición.
