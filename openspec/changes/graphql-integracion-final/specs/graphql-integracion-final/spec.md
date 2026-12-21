# Integración final y seguridad HTTP

## ADDED Requirements

### Requirement: Límite HTTP de GraphQL (falla 32)

La aplicación SHALL limitar el body JSON de POST /graphql a 100 KB (102 400 bytes) antes de Apollo, independientemente del límite de imágenes.

#### Scenario: CA-1 - Límite inclusivo en bytes
- **Dado** un POST JSON válido y autorizado con contenido UTF-8 multibyte y tamaño total medido sobre los bytes enviados
- **Cuando** se envían variantes de 102 399 y 102 400 bytes
- **Entonces** cada solicitud obtiene HTTP 200, el dato esperado y una ejecución del resolver observado.

#### Scenario: CA-2 - Rechazo antes de ejecutar
- **Dado** el mismo documento válido del control positivo y un contador de ejecuciones reiniciado
- **Cuando** el body mide 102 401 bytes o supera ampliamente el máximo
- **Entonces** se devuelve HTTP 413, el resolver no se invoca, no hay escrituras ni efectos de negocio y el cliente recibe un mensaje en castellano con errors[].extensions.code igual a BAD_REQUEST.

#### Scenario: CA-3 - Errores del parser sin datos internos
- **Dado** un cuerpo malformado bajo el límite y otro excesivo, ambos con un marcador privado
- **Cuando** Express los rechaza
- **Entonces** se distinguen HTTP 400 y 413, sin invocar resolvers ni incluir el marcador, body, credenciales, SQL o stack en la respuesta o los registros. El JSON de error de GraphQL se puede leer con el cliente compartido.

### Requirement: Retiro de REST y diagnóstico

La API SHALL conservar solamente GET /api/salud y POST /api/admin/imagenes como excepciones REST. Las operaciones migradas continúan por GraphQL y los recursos estáticos siguen disponibles.

#### Scenario: CA-4 - Rutas migradas fuera de servicio
- **Dado** el inventario de métodos y rutas del diseño, con recursos existentes y credenciales, permisos y token válidos cuando correspondan
- **Cuando** se solicita cada endpoint retirado, incluidas las URL anteriores de subida y token
- **Entonces** responde 404 de ruta inexistente sin redirigir ni ejecutar acciones. No se aceptan 401, 403, un 404 de entidad inexistente ni errores de validación como evidencia de retiro. Los routers e imports obsoletos ya no se montan.

#### Scenario: CA-5 - Eliminación del diagnóstico
- **Dado** un visitante y un ADMIN autenticado
- **Cuando** consultan GET /api/_diagnostico y se revisan el SDL y los flujos del panel
- **Entonces** ambos reciben 404 sin secretos, no existe consulta ni mutación equivalente y el panel no ofrece ni solicita diagnóstico.

#### Scenario: CA-6 - Salud y sitio conservados
- **Dado** un cliente sin sesión
- **Cuando** consulta GET /api/salud y abre el sitio, el panel y la barra
- **Entonces** salud devuelve 200 con ok verdadero sin datos internos y las páginas y sus recursos siguen disponibles con las cabeceras de seguridad del TP4.

### Requirement: Subida segura de imágenes

La aplicación SHALL aceptar imágenes exclusivamente por POST /api/admin/imagenes con sesión ADMIN, token CSRF y validaciones del TP4. La autorización y el control CSRF son independientes de los de GraphQL.

#### Scenario: CA-7 - Autorización efectiva de la subida
- **Dado** una imagen válida y un par cookie y token CSRF coincidente
- **Cuando** se intenta subir sin sesión o con sesión CLIENTE, MOZO o BARISTA
- **Entonces** se rechaza con 401 sin sesión o 403 con rol insuficiente y no se escribe ningún archivo.

#### Scenario: CA-8 - Token CSRF sin endpoint REST adicional
- **Dado** un ADMIN autenticado por GraphQL y una imagen válida
- **Cuando** el cliente obtiene el token mediante el transporte acordado y prueba la subida sin cookie CSRF, sin token, con token diferente y con el par correcto
- **Entonces** los tres primeros intentos reciben 403 sin escrituras y solo el último puede guardar la imagen. La cookie conserva HttpOnly, SameSite y Secure en producción. El token no viaja por URL ni se registra. Una operación GraphQL ordinaria sigue bajo csrfPrevention sin requerir el token de imágenes.

#### Scenario: CA-9 - Imágenes válidas y límites independientes
- **Dado** un ADMIN con CSRF válido y archivos PNG, JPG y JPEG de prueba
- **Cuando** sube imágenes válidas, incluida una de 524 288 bytes decodificados cuyo JSON supera 100 KB, y repite un nombre original
- **Entonces** se obtiene 200 con bytes y URL bajo /uploads, cada nombre generado es un UUID distinto con extensión permitida, no se sobrescriben archivos y los bytes recuperados coinciden con los enviados.

#### Scenario: CA-10 - Rechazo de imágenes inválidas
- **Dado** un ADMIN y un token válido en un directorio aislado
- **Cuando** se envían datos faltantes, nombres inválidos o con rutas, extensión no permitida, Base64 inválido o vacío, firma incompatible o un archivo de 524 289 bytes
- **Entonces** los datos inválidos reciben 400 y el exceso 413. Se verifican los límites codificado y decodificado sin crear, sobrescribir ni publicar archivos ni revelar rutas internas.

#### Scenario: CA-11 - Transporte del cliente administrativo
- **Dado** el recorrido de subida del panel conservado desde graphql-admin
- **Cuando** un ADMIN selecciona un archivo y lo envía
- **Entonces** el cliente compartido envía nombre, contenidoBase64 y X-CSRF-Token a POST /api/admin/imagenes. No envía el archivo a GraphQL ni llama a rutas retiradas. Los demás flujos siguen usando Origen.consultar con operaciones nombradas y variables.

### Requirement: Continuidad de la batería de seguridad

El proyecto SHALL conservar la evidencia funcional y de seguridad del TP4 y las protecciones GraphQL. Cada sustitución debe ser trazable en el PR.

#### Scenario: CA-12 - Equivalencia de pruebas heredadas
- **Dado** el inventario individual de pruebas funcionales y de seguridad REST
- **Cuando** se compara cada garantía con la cobertura actual
- **Entonces** cada caso tiene una prueba vigente identificada, una migración para la brecha o una justificación explícita de su sustitución en el PR. Se conservan las aserciones aplicables y no quedan suites activas que dependan de rutas retiradas salvo las pruebas de ausencia.

#### Scenario: CA-13 - Correcciones previas y fallas 25 a 32
- **Dado** el conjunto de pruebas seleccionado para seguridad
- **Cuando** se revisa su cobertura y se ejecuta npm run test:seguridad durante la implementación
- **Entonces** se mantienen las garantías del TP4, incluidas SQL parametrizada, validaciones, XSS, CSP, CSRF, cookies, bcrypt, autenticación, límite de login, autorización, imágenes, ejecución segura y errores. Se ejecutan casos identificables de introspección, alias, profundidad, costo, batching, campos sensibles, sugerencias y tamaño HTTP. Se conservan profundidad 6, 10 alias, costo 1500, páginas de hasta 50 y batching deshabilitado.

#### Scenario: CA-14 - Checklist adaptado sin falsos positivos
- **Dado** el checklist sobre los destinos reales de cada control y muestras aisladas con una protección crítica ausente o su archivo requerido faltante
- **Cuando** se evalúan las muestras y el proyecto integrado
- **Entonces** las muestras señalan el control incumplido y un fallo crítico produce salida no exitosa. El proyecto integrado supera npm run check:security sin depender de archivos retirados ni omitir, degradar o desactivar controles para conseguirlo.

#### Scenario: CA-15 - Integración de extremo a extremo
- **Dado** el servidor de pruebas aislado y la migración de rutas terminada
- **Cuando** se ejecutan typecheck, las suites funcionales, de seguridad y E2E y el checklist
- **Entonces** todas las verificaciones pasan, el pedido del cliente llega a barra, se conservan sesión, reseñas, catálogo y administración y no aparecen consumidores de las antiguas rutas de negocio.
