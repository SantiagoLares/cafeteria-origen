## 1. Tests (tras aprobación del contrato)
- [x] 1.1 Añadir pruebas de seguridad CA-1 y CA-2 con acceso al loader observado; demostrar rojo.
- [ ] 1.2 Añadir CA-3, CA-4 y CA-5; preservar seguimiento público y pruebas de rendimiento. Adaptar de forma explícita y separada los contextos de CA-16/CA-17 de DataLoader según design.md, con revisión del integrante 2; no modificar sus aserciones.

## 2. Implementación
- [x] 2.1 Añadir autorización al resolver Mesa.pedidos antes de cualquier lectura protegida (CA-1 a CA-5).
- [x] 2.2 Ejecutar tests de seguridad, integración y regresión completos; documentar la observación manual local, corrección, prueba y reflexión en SEGURIDAD-GRAPHQL.md.
