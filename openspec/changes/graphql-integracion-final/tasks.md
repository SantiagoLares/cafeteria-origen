## 1. Revisión y trazabilidad

- [ ] 1.1 Revisar y aprobar en PR propuesta, diseño, escenarios y tareas. Confirmar el transporte CSRF y el código de 413 antes de implementar (CA-2, CA-8).
- [ ] 1.2 Inventariar en el PR cada prueba de los siete archivos legacy y sus helpers. Vincular cada garantía a archivo y caso vigente o brecha concreta. Identificar la cobertura de las fallas 25 a 32 por comando (CA-12, CA-13).
- [ ] 1.3 Conservar las pruebas ya verdes. Cada caso adicional nombra su CA-n. Para cada brecha comprobar el fallo esperado en un commit test antes del commit feat correspondiente. Refactorizar después si hace falta. Si un test contradice el contrato, corregir primero la especificación en un commit propio. No retirar una defensa para provocar un fallo.

## 2. Falla 32 y errores HTTP

- [x] 2.1 CA-1 y CA-2. Añadir una única batería HTTP con Supertest en `tests/integracion` o ampliar `endpoint.test.ts`. Medir bytes UTF-8, comparar los dos tamaños admitidos con el exceso mínimo y uno grande y comprobar el contador del resolver y la ausencia de escrituras. Incluir esta misma prueba en la selección de seguridad.
- [x] 2.2 CA-2 y CA-3. Verificar los errores 400 y 413 y la ausencia de datos privados en JSON y logs. Confirmar qué parte ya pasa con el parser de 100 KB.
- [x] 2.3 CA-1 a CA-3. Completar solo las brechas del manejo de errores antes de Apollo. Repetir el bloque junto con los casos existentes de endpoint y csrf-batching. Conservar el orden de parsers.

## 3. Excepciones y migración de imágenes

- [x] 3.1 CA-6. Reutilizar la comprobación de salud y páginas de `tests/reportes.test.ts`, cabeceras de `tests/seguridad.test.ts` y recorridos E2E. Migrar solo aserciones faltantes a Supertest.
- [x] 3.2 CA-7 y CA-8. Preparar en `tests/seguridad` agentes HTTP con login GraphQL y directorio temporal. Aislar sesión, rol, emisión, cookie y coincidencia de token con un archivo válido. Reutilizar `sesion-http.test.ts` y `csrf-batching.test.ts` para lo ya cubierto.
- [x] 3.3 CA-7 y CA-8. Implementar la entrega del token acordada y proteger exclusivamente la nueva ruta de imágenes con los helpers existentes. Verificar los rechazos sin escrituras y la independencia del CSRF de Apollo.
- [x] 3.4 CA-9 y CA-10. Trasladar los casos de archivos de `tests/seguridad.test.ts` y completar límites, firmas, extensiones, nombres, Base64, escritura exclusiva y recuperación de bytes. Probar el límite decodificado con cadenas que compartan longitud Base64.
- [x] 3.5 CA-9 y CA-10. Reutilizar el manejador validado del TP4 en la nueva ruta. Corregir solo faltantes demostrados y comprobar limpieza del directorio aislado.
- [x] 3.6 CA-11. Migrar el caso de subida y la lista de excepciones de `tests/e2e/admin.spec.ts` al contrato aprobado. Mantener las comprobaciones de método, token, contenido, feedback y ausencia de REST obsoleto. Confirmar que el cliente anterior incumple la nueva URL.
- [x] 3.7 CA-8 y CA-11. Centralizar el envío en `src/public/js/graphql.js`, conectar el panel y comprobar el intercambio completo. No duplicar el recorrido existente ni subir archivos reales desde Playwright.

## 4. Checklist y sustitución de pruebas

- [x] 4.1 CA-14. Contrastar cada control de `scripts/check-security.ts` con su ubicación final. Verificar mediante muestras aisladas en `tests/unit` los controles modificados, el archivo faltante y la salida crítica sin editar protecciones reales.
- [x] 4.2 CA-14. Adaptar las reglas por área del diseño antes de retirar sus archivos de referencia. Preparar las comprobaciones de ausencia de diagnóstico y rutas junto con su retirada. Conservar los controles no afectados y volver a comprobar las muestras.
- [x] 4.3 CA-12. Contrastar auth, productos, pedidos y reportes con los casos de sesión, catálogo, pedidos, cola y administración. Migrar las aserciones pendientes a los archivos equivalentes usando `helpers-graphql.ts` y PGlite.
- [x] 4.4 CA-12 y CA-13. Revisar los tres archivos legacy de seguridad por garantía. Cubrir solo brechas. Reutilizar `tests/seguridad`, `tests/unit`, `tests/integracion` y `tests/resolvers`. Para la prueba de conexión usar procesos simulados.
- [x] 4.5 CA-13. Asegurar que la selección de `test:seguridad` incluya las pruebas pertinentes ya ubicadas en otras suites, en especial batching, autorización y falla 32. Verificar la lista efectiva sin duplicar archivos.

## 5. Retiro y verificación conjunta

- [x] 5.1 CA-4 y CA-5. Agregar pruebas HTTP parametrizadas del inventario retirado en `tests/integracion`, con una sesión ADMIN y precondiciones válidas. Simular procesos y aislar subidas durante el rojo. Reutilizar el caso E2E de diagnóstico y comprobar ausencia en el esquema.
- [x] 5.2 CA-4 a CA-6 y CA-14. Retirar montajes, routers, alias, ruta de token y exenciones obsoletas. Conservar salud, imágenes y estáticos. Completar los controles de ausencia del checklist. Verificar 404 de ruta y ausencia de efectos.
- [ ] 5.3 CA-11 a CA-13. Retirar referencias heredadas de clientes, helpers y scripts solo después de verificar cada reemplazo. Registrar en el PR toda prueba sustituida o retirada y su justificación. Revisar que ningún 404 sustituya una comprobación de seguridad.
- [x] 5.4 CA-15. En la futura fase de implementación ejecutar `npm run typecheck`, `npm test`, `npm run test:seguridad`, `npm run check:security`, `npm run test:e2e` y `git diff --check`. Contrastar resultados con la matriz de cobertura y verificar el alcance del diff.
