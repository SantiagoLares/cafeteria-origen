## 1. Tests primero (rojo, después del PR de specs)
- [ ] 1.1 Tests de resolvers cola, filtros y roles (CA-1, CA-2).
- [ ] 1.2 Tests unitarios de transiciones y de resolver/service, errores y carrera (CA-3 a CA-7).
- [ ] 1.3 Tests de frontend/Playwright para carga, errores y panel (CA-8 a CA-10).
- [ ] 1.4 Tests de reset/seed y exclusión fuera de test (CA-11 y CA-12).
- [ ] 1.5 Dos tests Playwright con servidor real (CA-13 y CA-14); guardar evidencia roja antes de implementar cada parte.

## 2. Implementación (verde)
- [ ] 2.1 Conservar resolver existente de listado, implementar transición atómica en servicio y resolver de mutación (CA-1 a CA-7).
- [ ] 2.2 Implementar barra.html y JS; migrar sección pedidos del panel coordinando con administración (CA-8 a CA-10).
- [ ] 2.3 Extensión SDL exclusiva de test, reset/seed seguros y configuración Playwright; ejecutar E2E reales (CA-11 a CA-14).
- [ ] 2.4 Migrar tests de pedidos del TP4 aplicables, actualizar ejemplos README, registrar evidencia real y verificar codegen, typecheck, npm test, seguridad, check y E2E.
