## 1. Revisión previa

- [ ] 1.1 Coordinar los puntos compartidos de catálogo y panel y obtener aprobación del PR de especificación antes de implementar.
- [ ] 1.2 Acordar el orden de cambios del SDL y Codegen. Conservar las pruebas existentes y vincular cada prueba nueva con su CA-n.

En cada bloque, separar los commits test (rojo), feat (verde) y refactor si corresponde. Ejecutar primero la prueba y comprobar el motivo del fallo. Mantener las regresiones que ya pasan. Si un criterio es incorrecto, corregir primero la especificación en un commit propio. Para cada ampliación del SDL regenerar tipos con npm run codegen y verificar TypeScript strict sin any.

## 2. Ciclos independientes por operación

Completar rojo y verde de una sola operación antes de comenzar la siguiente. En cada rojo incluir CA-1 para permisos ADMIN o CA-8 para sesión propia y CA-2 para los errores aplicables. Comprobar con contextoDe y ejecutar que el rechazo ocurre antes del servicio. En cada verde usar exigirRol(ctx, 'admin') también en campos sensibles, salvo cambiarContrasena que usa exigirSesion(ctx). Validar con Zod y los helpers existentes. Conservar las pruebas anteriores.

### 2.1 usuarios (CA-3, CA-6 y CA-21)

- [x] 2.1.1 Rojo. Probar permisos, errores y listado paginado y autorización de Usuario.nombre, incluso desde yo y login.
- [x] 2.1.2 Verde. Implementar únicamente usuarios con su autorización y verificar los casos anteriores.

### 2.2 cambiarRol (CA-4 a CA-6)

- [x] 2.2.1 Rojo. Probar permisos, errores y rol ajeno, prohibición de cambio propio y persistencia sin exponer credenciales.
- [x] 2.2.2 Verde. Implementar únicamente cambiarRol con su autorización y verificar los casos anteriores.

### 2.3 cambiarContrasena (CA-6 a CA-8)

- [x] 2.3.1 Rojo. Probar permisos, errores y cuatro roles, cuenta propia, bcrypt, 7/8 caracteres y 72/73 bytes con Unicode.
- [x] 2.3.2 Verde. Implementar únicamente cambiarContrasena con su autorización y verificar los casos anteriores.

### 2.4 facturacion (CA-9 y CA-10)

- [x] 2.4.1 Rojo. Probar permisos, errores y total y cantidad, todos los estados y base vacía.
- [x] 2.4.2 Verde. Implementar únicamente facturacion con su autorización y verificar los casos anteriores.

### 2.5 cantidadVendidaPorTipo (CA-9 y CA-10)

- [x] 2.5.1 Rojo. Probar permisos, errores y unidades agrupadas, todos los estados y base vacía.
- [x] 2.5.2 Verde. Implementar únicamente cantidadVendidaPorTipo con su autorización y verificar los casos anteriores.

### 2.6 productoMasVendido (CA-9 y CA-10)

- [x] 2.6.1 Rojo. Probar permisos, errores y empate y resultado null, todos los estados y base vacía.
- [x] 2.6.2 Verde. Implementar únicamente productoMasVendido con su autorización y verificar los casos anteriores.

### 2.7 ticketPromedio (CA-9 y CA-10)

- [x] 2.7.1 Rojo. Probar permisos, errores y promedio y redondeo, todos los estados y base vacía.
- [x] 2.7.2 Verde. Implementar únicamente ticketPromedio con su autorización y verificar los casos anteriores.

### 2.8 ventasPorVariedad (CA-10, CA-11 y CA-21)

- [x] 2.8.1 Rojo. Probar permisos, errores y detalle histórico, lista permitida y paginación.
- [x] 2.8.2 Verde. Implementar únicamente ventasPorVariedad con su autorización y verificar los casos anteriores.

### 2.9 reportePorOrigen (CA-10, CA-12 y CA-13)

- [x] 2.9.1 Rojo. Probar permisos, errores y agregación, fechas y límites diarios.
- [x] 2.9.2 Verde. Implementar únicamente reportePorOrigen con su autorización y verificar los casos anteriores.

### 2.10 probarConexion (CA-14 y CA-15)

- [x] 2.10.1 Rojo. Probar permisos, errores y hosts, argumentos, timeout y resultados con proceso simulado.
- [x] 2.10.2 Verde. Implementar únicamente probarConexion con su autorización y verificar los casos anteriores.

### 2.11 productoAdmin (CA-16 y CA-20)

- [x] 2.11.1 Rojo. Probar permisos, errores y datos originales y autorización por campo.
- [x] 2.11.2 Verde. Implementar únicamente productoAdmin con su autorización y verificar los casos anteriores.

### 2.12 crearProducto (CA-17 y CA-19)

- [x] 2.12.1 Rojo. Probar permisos, errores y alta, validaciones, duplicados y precio del dominio.
- [x] 2.12.2 Verde. Implementar únicamente crearProducto con su autorización y verificar los casos anteriores.

### 2.13 actualizarProducto (CA-18 a CA-20)

- [x] 2.13.1 Rojo. Probar permisos, errores y edición, precio, errores y conservación del estado activo.
- [x] 2.13.2 Verde. Implementar únicamente actualizarProducto con su autorización y verificar los casos anteriores.

### 2.14 eliminarProducto (CA-20)

- [x] 2.14.1 Rojo. Probar permisos, errores y baja lógica, historial y rechazo de nuevas escrituras.
- [x] 2.14.2 Verde. Implementar únicamente eliminarProducto con su autorización y verificar los casos anteriores.

## 3. Panel administrativo (CA-21 a CA-25)

- [x] 3.1 Rojo. Preparar recorridos Playwright por sección y casos de error. Contrastar las solicitudes con los límites reales y comprobar paginación en resolvers.
- [x] 3.2 Verde. Migrar por sección a Origen.consultar, completar Editar, retirar diagnóstico del panel y verificar estado, permisos y regresiones.

## 4. Verificación

- [x] 4.1 Contrastar CA-1 a CA-25 con las pruebas migradas de seguridad administrativa. Conservar la cobertura REST hasta la integración final.
- [x] 4.2 Ejecutar typecheck, suites Vitest funcionales y de seguridad y Playwright en entorno aislado. Revisar el diff compartido sin cambiar sesiones ni controles globales.
