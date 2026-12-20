# Tareas: límite de login, alias, batching y CSRF

Cada tarea nombra el test que la cubre. Orden: spec, test en rojo, feat en verde.

## 1. Tests primero (rojo)
- [ ] 1.1 Tests unitarios de `LimiteIntentos`: `tests/unit/limite-intentos.test.ts` (CA-1 a CA-3).
- [ ] 1.2 Tests de límite de login y alias: `tests/seguridad/alias-login.test.ts` (CA-1 a CA-6).
- [ ] 1.3 Tests HTTP de batching y CSRF: `tests/integracion/csrf-batching.test.ts` (CA-7 a CA-9).

## 2. Implementación (verde)
- [ ] 2.1 `LimiteIntentos` y `limiteLogin` en `seguridad.ts`; usarlo en el resolver `login` (CA-1 a CA-4).
- [ ] 2.2 `reglaAliasMaximo` en `reglasDeValidacion()` (CA-5, CA-6).
- [ ] 2.3 `allowBatchedHttpRequests: false` en `servidor.ts` (CA-7).

## 3. Documentación
- [ ] 3.1 Fallas 26 y 29 en `SEGURIDAD-GRAPHQL.md` (qué es, cómo se observó, cómo se corrigió, qué test la cubre, qué cambiaría en un proyecto real).
