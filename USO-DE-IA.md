# Uso de IA: bitácora

Una entrada por cada vez que el agente devolvió algo que había que corregir o mirar con cuidado.
Mínimo 5 entradas en el grupo, y al menos 2 sobre las fallas 25 a 32. Se completa con lo que de verdad pasó: no se inventan entradas.

## Entrada <número>: <título corto>
- **Integrante:**
- **Qué se le pidió al agente:**
- **Qué devolvió:**
- **Qué estaba mal o era inseguro:**
- **Cómo se detectó** (con qué test o en qué revisión):
- **Cómo se corrigió** (y en qué commit):

---

## Entradas del integrante 1

### Entrada 1: plan inicial hecho sin haber visto el repositorio
- **Integrante:** 1
- **Qué se le pidió al agente:** armar el reparto del TP y los primeros pasos a partir de la consigna.
- **Qué devolvió:** un plan general, un AGENTS.md genérico y un primer paso que mandaba correr `npm ci` y `npm test` en la máquina local.
- **Qué estaba mal o era inseguro:** se escribió sin ver el código. Los tests del TP4 usan `node:test` y necesitan PostgreSQL, así que no corrían sin Docker, y la consigna pide que `npm test` funcione sin Docker. Además el esquema de la consigna no coincidía con la base: `mesa` es texto y no una tabla, los estados son otros, `cliente` es obligatorio, y los límites eran 50 ítems y 100 unidades en lugar de 20.
- **Cómo se detectó:** al subir el repositorio, el agente leyó el código, corrió `npm run check:security` (37 de 37 en verde) y comparó la consigna con los servicios.
- **Cómo se corrigió:** se reescribió AGENTS.md con una tabla de equivalencias entre la base y el esquema, se pasó a Vitest con una base PostgreSQL en memoria (commit "test: configura Vitest con base de datos en memoria") y se avisó al grupo de las diferencias para repartirlas.

### Entrada 2: base del servidor sin la protección de la falla 25 (introspección)
- **Integrante:** 1
- **Qué se le pidió al agente:** montar Apollo Server en /graphql aplicando SDD y TDD.
- **Qué devolvió:** un servidor base que, a propósito, todavía no desactivaba la introspección ni la página de pruebas, para poder mostrar el ciclo spec, test en rojo y código en verde de la falla 25.
- **Qué estaba mal o era inseguro:** con esa versión cualquiera podía descargar el esquema completo con `__schema`, incluidas las operaciones de administración. Si se hubiera desplegado así, la falla quedaba abierta.
- **Cómo se detectó:** el test CA-1 de `tests/seguridad/introspeccion.test.ts` falló en rojo antes de implementar la corrección.
- **Cómo se corrigió:** `introspection: !produccion` y `ApolloServerPluginLandingPageDisabled()` en `crearServidor` (commit "feat: desactiva introspección y sugerencias de error en producción"). Los tests quedaron en verde.

### Entrada 3: la falla 31 (sugerencias en los errores) y una solución frágil
- **Integrante:** 1
- **Qué se le pidió al agente:** que los errores no revelen el esquema.
- **Qué devolvió:** un `formatearError` que, en producción, quita del mensaje las frases «Did you mean …?» con una expresión regular.
- **Qué estaba mal o era inseguro:** sin ese filtro, el mensaje `Did you mean "nombre"?` permite reconstruir el esquema aunque la introspección esté cerrada. Además, filtrar texto con una regex es frágil: si cambia el idioma o el formato del mensaje de la librería, la protección deja de funcionar sin avisar.
- **Cómo se detectó:** el test CA-3 de `tests/seguridad/sugerencias.test.ts` falló en rojo, y el test CA-4 sirve de control porque verifica que fuera de producción las sugerencias siguen apareciendo.
- **Cómo se corrigió:** se agregó el parámetro `ocultarSugerencias`, que se activa en producción. La fragilidad de la regex quedó anotada en SEGURIDAD-GRAPHQL.md como algo a mejorar con una opción nativa del servidor.

### Entrada 4: código entregado sin poder ejecutarlo
- **Integrante:** 1
- **Qué se le pidió al agente:** los archivos de cada paso para copiar en el repositorio.
- **Qué devolvió:** archivos de código, tests y specs de los pasos 2 a 11, de los cuales solo pudo comprobar que la sintaxis era válida.
- **Qué estaba mal o era inseguro:** el agente no tenía red para instalar dependencias, así que no corrió los tests ni el typecheck. Podía haber errores de tipos o de integración sin detectar.
- **Cómo se detectó:** el integrante ejecutó `npm test`, `npm run typecheck` y `npm run check:security` en cada paso.
- **Cómo se corrigió:** no hizo falta: todo pasó sin cambios. Queda anotado para que la verificación no quede librada al agente.
