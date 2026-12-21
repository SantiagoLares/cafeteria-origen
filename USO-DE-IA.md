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


---

## Entradas del integrante 3 — Santiago Lares

### Entrada 5: formato de escenarios OpenSpec

- **Integrante:** 3.
- **Qué se le pidió al agente:** generar las especificaciones de barra y de las fallas 27 y 30.
- **Qué devolvió:** especificaciones con escenarios y criterios de aceptación redactados en castellano.
- **Qué estaba mal:** OpenSpec no reconocía los pasos de los escenarios porque no utilizaban las palabras clave requeridas.
- **Cómo se detectó:** al ejecutar `openspec validate --strict`.
- **Cómo se corrigió:** se utilizaron las palabras clave GIVEN, WHEN y THEN. Las especificaciones pasaron la validación.
- **Commit:** `3ce9cac`.

### Entrada 6: regresiones de permisos al corregir la falla 30

- **Integrante:** 3.
- **Qué se le pidió al agente:** implementar autorización por campo sin romper las funcionalidades anteriores.
- **Qué devolvió:** la autorización del resolver Mesa.pedidos mediante exigirRol.
- **Qué requería revisión:** algunos tests anteriores de costo y DataLoader utilizaban contextos anónimos para consultar un campo que el nuevo contrato consideraba protegido.
- **Cómo se detectó:** al revisar las pruebas de integración y seguridad.
- **Cómo se corrigió:** se adaptaron los contextos a un usuario barista autorizado, manteniendo las aserciones originales. Las pruebas de seguridad específicas siguieron comprobando el rechazo de clientes y anónimos.
- **Commits:** `3fad55e` y `46209cb`.

### Entrada 7: tiempo máximo insuficiente en la prueba de reset y seed

- **Integrante:** 3.
- **Qué se le pidió al agente:** implementar el entorno aislado para E2E con pruebas repetibles.
- **Qué devolvió:** tests de resetear y sembrar utilizando PostgreSQL en memoria y la configuración de tiempo predeterminada.
- **Qué estaba mal:** el CA-11 podía superar los cinco segundos al ejecutarse junto con otras pruebas, debido a la carga de los datos y al hashing bcrypt.
- **Cómo se detectó:** Vitest informó un TestTimeoutError después de 5027 ms.
- **Cómo se corrigió:** se amplió exclusivamente el timeout del CA-11 a 15000 ms sin cambiar las comprobaciones.
- **Commit:** `27d41cd`.

### Entrada 8: falso positivo del checklist de seguridad

- **Integrante:** 3.
- **Qué se le pidió al agente:** preparar un servidor HTTP aislado para ejecutar Playwright.
- **Qué devolvió:** una inicialización de PGlite mediante instancia.exec(esquema).
- **Qué requería revisión:** el checklist CMD-01 interpretaba cualquier llamada a exec como ejecución de comandos del sistema operativo.
- **Cómo se detectó:** npm run check:security informó un control crítico faltante y señaló src/db.ts.
- **Cómo se corrigió:** se acotó la excepción a la instrucción conocida de inicialización SQL en PGlite, manteniendo la inspección del resto del archivo.
- **Resultado:** 37 de 37 controles críticos aprobados.
- **Commit:** `b3121fe`.

## Entradas del integrante 4

### Entrada 9: criterio de aceptación imposible para el abuso de alias (falla 26)
- **Integrante:** 4
- **Qué se le pidió al agente (Claude Code):** especificar el límite de login contado por intento y la falla 26.
- **Qué devolvió:** un CA-4 que decía que, con 6 `login` con alias y contraseña incorrecta en una sola operación, los 5 primeros responden `UNAUTHENTICATED` y el sexto `TOO_MANY_REQUESTS`.
- **Qué estaba mal:** GraphQL ejecuta las mutaciones en serie y corta en el primer error de un campo no nulo (`login: Usuario!`). Los alias siguientes nunca se ejecutan, así que ese criterio no se podía cumplir y el test habría quedado rojo para siempre (o alguien lo habría «arreglado» cambiando el test).
- **Cómo se detectó:** en la revisión de la spec, antes de escribir el test, contrastándola con cómo ejecuta graphql-js las mutaciones.
- **Cómo se corrigió:** se reescribió la spec (CA-4: un login con alias junto a uno correcto también cuenta; CA-4b: los alias que no se ejecutan no suman intentos) antes del commit de tests en rojo. La reflexión de la falla 26 explica por qué igual se limitan los alias.

### Entrada 10: tests de login que fallaban por tiempo, no por lógica
- **Integrante:** 4
- **Qué se le pidió al agente:** poner en verde los tests de la falla 12 en GraphQL.
- **Qué devolvió:** la implementación de `limiteLogin`; los tests pasaban solos (1,7 a 3,2 s) pero `npm run test:seguridad` marcaba 3 fallas.
- **Qué estaba mal:** las fallas eran timeouts de 5 s: cada login verifica bcrypt con costo 12 y, corriendo en paralelo con los demás archivos de seguridad, varios logins seguidos superan el tiempo por defecto de Vitest.
- **Cómo se detectó:** corriendo el archivo solo y con `--reporter=verbose` para ver la duración de cada test.
- **Cómo se corrigió:** se amplió el tiempo máximo del bloque a 30 s, sin tocar ninguna aserción, en un commit aparte. No se bajó el costo de bcrypt, que es una corrección del TP4.

### Entrada 11: el formulario de reseñas pedía el nombre del autor
- **Integrante:** 4
- **Qué se le pidió al agente:** migrar las reseñas del sitio a `crearResena`.
- **Qué estaba mal:** el formulario del TP4 dejaba escribir cualquier nombre de autor. En el esquema, `crearResena(texto, puntaje)` exige sesión, así que el autor tiene que salir de la sesión y no de un campo que el cliente controla.
- **Cómo se detectó:** comparando el formulario de `index.html` con el SDL de la consigna.
- **Cómo se corrigió:** el resolver toma el autor de la sesión, se quitó el campo «Tu nombre» y `resenas.js` muestra el aviso cuando no hay sesión. Se probó a mano en el navegador: sin sesión muestra el error y conserva el texto; con sesión publica y el HTML del texto se ve escapado (`&lt;b&gt;`).

### Herramienta utilizada y revisión humana

Se utilizó ChatGPT como asistente de programación, debido a que la extensión Codex de VS Code informó que se había alcanzado el límite de uso.

El integrante ejecutó los comandos, verificó los resultados de las pruebas, revisó los cambios y realizó los commits desde su instalación local.

El PR de las especificaciones fue integrado por el propio integrante, sin revisión de otro compañero en ese momento. No se atribuye una aprobación externa inexistente.

## Entradas del integrante 5 — Juan Ramírez

### Entrada 12: propuesta de migración del diagnóstico a GraphQL

- **Integrante:** 5.
- **Qué se le pidió al agente (Codex):** analizar el repositorio y preparar un plan de migración del módulo administrativo.
- **Qué devolvió:** un análisis de las operaciones pendientes que incluía la posibilidad de migrar la funcionalidad de diagnóstico a GraphQL.
- **Qué estaba mal o era inseguro:** conservar el diagnóstico podía mantener una superficie innecesaria de exposición de información interna del servidor.
- **Cómo se detectó:** mediante la revisión del análisis y su comparación con la consigna, antes de implementar.
- **Cómo se corrigió:** se especificó la eliminación del diagnóstico, tanto del panel como del servidor, sin crear una operación GraphQL equivalente.
- **Commits:** `b08a46d`, `17bcd13` y `13cfd9c`.

### Entrada 13: política de contraseñas insuficientemente definida

- **Integrante:** 5.
- **Qué se le pidió al agente:** elaborar las especificaciones OpenSpec de administración.
- **Qué devolvió:** una propuesta que permitía contraseñas de entre 1 y 72 bytes.
- **Qué estaba mal o era inseguro:** permitía contraseñas demasiado cortas y no diferenciaba adecuadamente la cantidad de caracteres de la cantidad de bytes utilizados por bcrypt.
- **Cómo se detectó:** durante la revisión humana de la especificación, antes de escribir los tests.
- **Cómo se corrigió:** se estableció un mínimo de 8 caracteres, un máximo de 72 bytes UTF-8 y el rechazo de contraseñas compuestas únicamente por espacios. Se incorporaron pruebas con caracteres Unicode y se verificó que no se modificara el valor literal de la contraseña.
- **Commits:** `b08a46d`, `6031106` y `e710168`.

### Entrada 14: navegación incorrecta en una prueba E2E

- **Integrante:** 5.
- **Qué se le pidió al agente:** preparar las pruebas Playwright y migrar el panel administrativo a GraphQL.
- **Qué devolvió:** las pruebas del panel y una implementación que separaba la gestión de usuarios de la configuración de la cuenta personal.
- **Qué estaba mal:** la prueba de limpieza de datos al cerrar sesión intentaba completar el campo de contraseña sin navegar previamente a la pestaña Cuenta.
- **Cómo se detectó:** al ejecutar Playwright, 19 de los 20 casos pasaron y el restante falló por timeout al buscar el campo.
- **Cómo se corrigió:** se agregó manualmente la navegación a la pestaña correspondiente, sin eliminar ni modificar las aserciones de seguridad. Los 20 casos administrativos quedaron en verde.
- **Commit:** `8afbef0`.

### Entrada 15: manejo incompleto del límite HTTP (falla 32)

- **Integrante:** 5.
- **Qué se le pidió al agente:** analizar y completar la protección contra cuerpos HTTP excesivamente grandes en GraphQL.
- **Qué devolvió:** un análisis que confirmó la existencia de un parser limitado a 100 KB, pero identificó la falta de pruebas HTTP específicas y de un tratamiento uniforme de sus errores.
- **Qué estaba mal o era inseguro:** limitar el tamaño no era suficiente para garantizar respuestas seguras. Los errores del parser podían presentar un formato diferente al contrato GraphQL y registrar información innecesaria del cuerpo recibido.
- **Cómo se detectó:** mediante los casos de Supertest de `tests/integracion/body-http.test.ts`, que comprobaron los límites en bytes, los códigos HTTP, la ausencia de escrituras y la no exposición de información.
- **Cómo se corrigió:** se conservó el límite de 102400 bytes y se completó el manejo de errores HTTP 400 y 413 antes de Apollo, evitando la exposición del cuerpo y detalles internos. Se incorporaron estas pruebas a la batería de seguridad.
- **Commits:** `17b513b`, `9b18769` y `13cfd9c`.

### Entrada 16: error en la selección automática de pruebas de seguridad

- **Integrante:** 5.
- **Qué se le pidió al agente:** verificar que el comando `test:seguridad` incluyera las pruebas migradas del TP4 y las correspondientes a las fallas 25 a 32.
- **Qué devolvió:** una prueba que utilizaba el comando `vitest list` con salida JSON para inspeccionar los archivos seleccionados.
- **Qué estaba mal:** la ubicación del argumento `--json` provocaba que Vitest interpretara el siguiente directorio como destino de salida, generando un error EISDIR.
- **Cómo se detectó:** durante la ejecución local de `tests/seguridad/seleccion.test.ts`.
- **Cómo se corrigió:** se desplazó manualmente `--json` al final de los argumentos. La prueba pasó a fallar por el motivo esperado: faltaban archivos en la selección de seguridad. Posteriormente se corrigió el script de `package.json` y la prueba quedó en verde.
- **Commits:** `9b18769` y `13cfd9c`.

### Entrada 17: reutilización de un volumen PostgreSQL desactualizado

- **Integrante:** 5.
- **Qué se le pidió al asistente (ChatGPT):** adaptar y verificar la ejecución del proyecto final mediante Docker.
- **Qué devolvió:** una propuesta de Dockerfile con instalación reproducible, dependencias necesarias para las pruebas, soporte para ping y ejecución sin privilegios de root.
- **Qué requería revisión:** aunque ambos contenedores estaban saludables, PostgreSQL reutilizaba el volumen del TP4, cuyo esquema no contenía la tabla mesas.
- **Cómo se detectó:** mediante los logs de la aplicación, la inspección de las tablas existentes y los mensajes de inicialización de PostgreSQL.
- **Cómo se corrigió:** se reinicializó el volumen local de desarrollo, cuyos datos podían descartarse. Se verificaron las seis tablas, la carga inicial, la consulta GraphQL real y los privilegios del usuario de base de datos. Se documentó la advertencia sobre pérdida de datos en el README.
- **Commit de infraestructura:** `e9a31de`.

### Herramientas utilizadas y revisión humana

Se utilizaron Codex mediante la extensión de Visual Studio Code y ChatGPT como asistente para revisar especificaciones, interpretar resultados, analizar diferencias y preparar comandos.

El integrante ejecutó las pruebas localmente, revisó los cambios, realizó correcciones manuales y gestionó los commits y pull requests.

Los ciclos TDD del backend se agruparon en cinco bloques funcionales: usuarios, cuentas, reportes, conexión y productos. Cada bloque mantuvo commits separados de pruebas en rojo e implementación en verde. Esta agrupación difiere del plan original, que proponía un ciclo independiente por operación.

La especificación administrativa fue integrada mediante el PR 20 antes de comenzar su implementación. La especificación de integración final se implementó localmente antes de su aprobación formal, dejando dicha revisión pendiente para el PR final.

La invalidación de sesiones activas después de modificar un rol quedó pendiente de coordinación con el módulo de sesión.

Las verificaciones finales incluyeron 444 pruebas funcionales, 487 pruebas de seguridad, 22 recorridos E2E, 38 controles críticos del checklist y una prueba de privilegios sobre PostgreSQL real. Las suites funcionales y de seguridad comparten casos.