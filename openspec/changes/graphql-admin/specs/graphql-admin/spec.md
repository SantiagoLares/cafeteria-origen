# Especificación de administración (funcionalidad 9)

## ADDED Requirements

### Requirement: Autorización y errores

La API SHALL controlar cada operación administrativa y cada campo sensible antes de acceder a datos o ejecutar procesos.

#### Scenario: CA-1 - Permisos administrativos
- **GIVEN** una petición válida para usuarios, cambiarRol, cualquier reporte, probarConexion, productoAdmin o cualquiera de las tres mutaciones de producto
- **WHEN** se ejecuta sin sesión o como CLIENTE, MOZO o BARISTA, incluso con alias o fragmentos
- **THEN** cada operación devuelve UNAUTHENTICATED sin sesión y FORBIDDEN con rol insuficiente, sin acceder al servicio protegido ni producir efectos.

#### Scenario: CA-2 - Errores controlados
- **GIVEN** un ADMIN y una operación con ID inválido, ID válido ausente o un fallo inesperado del servicio
- **WHEN** se procesa cada caso
- **THEN** se informa BAD_USER_INPUT, NOT_FOUND o INTERNAL_SERVER_ERROR respectivamente en extensions.code, con mensaje en castellano y sin SQL, stack, contraseñas ni hashes. Un ID inválido no llega al servicio.

### Requirement: Usuarios y roles

La API SHALL limitar el listado y el cambio de roles a ADMIN y prohibir todo cambio de rol propio según la falla 19.

#### Scenario: CA-3 - Listado y datos personales
- **GIVEN** usuarios de los cuatro roles y una sesión ADMIN
- **WHEN** se consulta usuarios por páginas
- **THEN** se devuelven id, usuario, rol y nombre en orden de ID sin credenciales. Consultar nombre desde yo o login con otro rol da FORBIDDEN para ese campo. Las selecciones existentes sin nombre siguen funcionando.

#### Scenario: CA-4 - Cambio de rol ajeno
- **GIVEN** un ADMIN y otra cuenta existente
- **WHEN** se solicita cambiarRol con un rol válido
- **THEN** se actualiza únicamente el rol de la cuenta indicada con SQL fijo parametrizado y se devuelve el usuario con el enum correspondiente. El cambio persiste y los demás campos quedan intactos.

#### Scenario: CA-5 - Prohibición de cambio propio
- **GIVEN** un ADMIN único o uno entre varios administradores
- **WHEN** intenta cambiar su propio rol, incluso al mismo valor o mediante una representación equivalente de su ID
- **THEN** se devuelve FORBIDDEN sin escritura. Un usuario de cualquier otro rol tampoco puede modificar su rol.

#### Scenario: CA-6 - Protección de credenciales
- **GIVEN** un listado, cambio de rol o cambio de contraseña
- **WHEN** se inspeccionan respuestas de éxito y error y se intenta seleccionar password o hash en Usuario
- **THEN** el esquema rechaza esos campos y las respuestas y registros de la operación no incluyen secretos ni hashes.

### Requirement: Cambio de contraseña

La mutación cambiarContrasena SHALL actuar exclusivamente sobre la cuenta autenticada.

#### Scenario: CA-7 - Cambio propio para cada rol
- **GIVEN** una sesión válida de cualquiera de los cuatro roles y una segunda cuenta
- **WHEN** se envía una contraseña nueva válida diferente de la anterior
- **THEN** se devuelve true, se almacena un hash bcrypt, la clave nueva autentica, la anterior deja de autenticar y la segunda cuenta queda intacta.

#### Scenario: CA-8 - Rechazo de cambio inválido
- **GIVEN** una petición anónima o una sesión con clave de menos de 8 caracteres Unicode, compuesta solo por espacios o de más de 72 bytes UTF-8
- **WHEN** se invoca cambiarContrasena
- **THEN** se devuelve UNAUTHENTICATED o BAD_USER_INPUT respectivamente sin escritura. Se aceptan los límites de 8 caracteres y 72 bytes si se cumplen ambos requisitos. Se rechazan 7 caracteres aunque ocupen 8 bytes o más, y 73 bytes aunque haya menos de 72 caracteres. Se conserva la clave válida literalmente y el esquema rechaza un argumento de cuenta destino.

### Requirement: Reportes de ventas

La API SHALL reservar cada reporte a ADMIN, validar filtros y consultar las ventas mediante SQL parametrizado. Todos los reportes incluyen pedidos de cualquier estado, incluso CANCELADO.

#### Scenario: CA-9 - Métricas del panel
- **GIVEN** dos pedidos, uno PENDIENTE y otro CANCELADO, con totales 100 y 201 y productos de dos tipos con 2 y 1 unidades respectivamente
- **WHEN** un ADMIN consulta facturacion, cantidadVendidaPorTipo, productoMasVendido y ticketPromedio
- **THEN** obtiene facturado 301, dos pedidos, las cantidades por tipo, el producto con dos unidades y promedio 150,50. En empate gana el menor ID.

#### Scenario: CA-10 - Sin ventas
- **GIVEN** una base sin pedidos
- **WHEN** un ADMIN solicita las métricas y reportes
- **THEN** facturación, cantidad de pedidos y promedio son cero, el más vendido es null y las listas están vacías.

#### Scenario: CA-11 - Detalle por variedad
- **GIVEN** ventas de varios productos y orígenes
- **WHEN** un ADMIN consulta ventasPorVariedad con un origen permitido y luego uno ajeno a la lista
- **THEN** la primera respuesta agrupa por producto con origen, nombre, unidades y total histórico, ordenada por nombre e ID. La segunda da BAD_USER_INPUT sin consultar la base.

#### Scenario: CA-12 - Agregado por origen y fechas
- **GIVEN** ventas antes, dentro y después del intervalo, con y sin origen y precios de catálogo modificados
- **WHEN** se consulta reportePorOrigen sin fechas, con un solo extremo y con ambos extremos
- **THEN** se suma por origen la cantidad y el importe histórico de los ítems con origen. Se incluyen ambos días completos de Buenos Aires y se excluye el inicio del día siguiente. Un extremo omitido no restringe ese lado.

#### Scenario: CA-13 - Fechas inválidas
- **GIVEN** fechas inexistentes, formatos distintos de YYYY-MM-DD o desde posterior a hasta
- **WHEN** un ADMIN solicita el agregado
- **THEN** se devuelve BAD_USER_INPUT antes de consultar ventas. Se admite un intervalo de un único día.

### Requirement: Prueba de conexión

La API SHALL comprobar exclusivamente hosts locales permitidos sin invocar un shell.

#### Scenario: CA-14 - Ejecución acotada
- **GIVEN** un ADMIN y localhost o 127.0.0.1
- **WHEN** se invoca probarConexion
- **THEN** el servicio usa un ejecutable fijo con argumentos separados, shell deshabilitado y límite de 10 segundos. Devuelve true al terminar correctamente, false ante salida no exitosa o timeout y error interno controlado si no puede iniciar. No expone salida ni comando.

#### Scenario: CA-15 - Host rechazado
- **GIVEN** un host vacío, externo o con caracteres adicionales
- **WHEN** un ADMIN solicita probarConexion
- **THEN** se devuelve BAD_USER_INPUT sin crear procesos.

### Requirement: Administración de productos

La API SHALL proteger los datos de edición, calcular precios solo con calcularPrecio() y conservar la baja lógica.

#### Scenario: CA-16 - Detalle privado de edición
- **GIVEN** un producto activo
- **WHEN** un ADMIN pide productoAdmin y un visitante consulta el catálogo público
- **THEN** solo el ADMIN obtiene los valores originales de precioBase, precioPorGramo y activo. Los campos administrativos verifican el rol individualmente y no existen en Producto público.

#### Scenario: CA-17 - Alta de productos
- **GIVEN** datos válidos de EXPRESO, FILTRADO o PASTELERIA
- **WHEN** un ADMIN crea cada producto
- **THEN** se persisten los campos equivalentes de la base, el producto queda activo y la respuesta incluye ID y precio de calcularPrecio(). El producto aparece en el catálogo activo.

#### Scenario: CA-18 - Actualización completa
- **GIVEN** un producto activo
- **WHEN** un ADMIN cambia nombre, descripción, tipo y datos de precio con valores válidos omitiendo activo
- **THEN** se conserva el ID y el estado activo, se persisten los valores y se devuelve el precio de calcularPrecio() sin recalcularlo en el panel.

#### Scenario: CA-19 - Datos de producto inválidos
- **GIVEN** un nombre vacío o duplicado, importes negativos, activo=false, un café con origen ausente o no permitido, un café con tamaño ausente o distinto de Pocillo, Mediano y Taza grande, un café con gramos ausentes, iguales a cero o negativos, o una pastelería con datos de café
- **WHEN** se intenta crear o actualizar
- **THEN** se devuelve BAD_USER_INPUT sin alterar el catálogo. El conflicto de unicidad no revela detalles de PostgreSQL.

#### Scenario: CA-20 - Baja lógica irreversible desde edición
- **GIVEN** un producto activo referenciado por un pedido
- **WHEN** un ADMIN lo elimina y luego repite la baja o intenta editarlo con activo omitido o true
- **THEN** la primera baja devuelve true y marca la fila inactiva. Desaparece de la lista activa y se conserva el historial. Las escrituras posteriores y productoAdmin devuelven NOT_FOUND sin reactivarlo.

### Requirement: Panel administrativo

El panel SHALL usar el cliente GraphQL compartido para las operaciones migradas y preservar las funciones existentes de otros integrantes.

#### Scenario: CA-21 - Operaciones y límites
- **GIVEN** un ADMIN con más de 50 usuarios, productos o filas de detalle
- **WHEN** navega por las listas y usa las acciones migradas
- **THEN** Origen.consultar envía operaciones nombradas con variables, sin lotes, profundidad máxima 6, hasta 10 alias y costo máximo 1500. Se puede alcanzar la siguiente página. Las listas paginadas usan por defecto 50 y offset 0 y rechazan límites fuera de 1..50 u offset negativo con BAD_USER_INPUT.

#### Scenario: CA-22 - Flujo de productos
- **GIVEN** un ADMIN en Productos
- **WHEN** crea, selecciona Editar, modifica, guarda y elimina un producto
- **THEN** el formulario carga el ID y los valores originales, la edición modifica la misma fila, se muestra el precio recibido y la baja retira la fila tras confirmación del servidor.

#### Scenario: CA-23 - Resumen, usuarios y herramientas
- **GIVEN** un ADMIN en el panel
- **WHEN** consulta resumen, reportes y detalle por variedad, cambia un rol ajeno, su contraseña y prueba la conexión
- **THEN** se muestran métricas y resultados GraphQL, se impide seleccionar el rol propio y se informa el resultado booleano de conexión. No hay botón ni petición de diagnóstico ni operación GraphQL equivalente.

#### Scenario: CA-24 - Errores y contenido dinámico
- **GIVEN** datos visibles, filtros, página y una edición en curso
- **WHEN** falla una consulta o mutación o se reciben textos con marcado
- **THEN** la pantalla mantiene los últimos datos confirmados, filtros, página y edición, revierte selecciones fallidas y usa textContent para mensajes y datos. Las contraseñas nunca se vuelcan en mensajes.

#### Scenario: CA-25 - Permisos y regresiones
- **GIVEN** sesiones de los cuatro roles
- **WHEN** se abre el panel, se cambia de usuario y se recorren los flujos existentes
- **THEN** solo ADMIN carga secciones administrativas. El cambio de contraseña propia sigue disponible para usuarios autenticados. Al salir se limpian datos privados. Se conservan login, yo, logout, reseñas, pedidos y barra con sus permisos actuales y la subida existente queda intacta.
