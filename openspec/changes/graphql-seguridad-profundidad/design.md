## Context
reglasDeValidacion() en seguridad.ts reserva una sección para la falla 27; Apollo consume esa función. El costo ya se calcula expandiendo fragmentos y se formatea el código público del error original.

## Goals / Non-Goals
Profundidad máxima 6 para operaciones de negocio independientemente de alias y fragmentos. No sustituir la regla de costo ni abrir introspección en producción.

## Decisions
- Definir profundidad como cantidad de campos de negocio en el camino desde raíz (campo raíz=1, hoja cuenta). Fragmentos nombrados e inline no añaden nivel por sí mismos; sí los campos que expanden. Examinar cada operación y el camino más profundo; alias no cambia profundidad.
- Usar ValidationRule de GraphQL antes de los resolvers, con recorrido acotado, protección de ciclos de fragmentos y corte temprano (GraphQL valida asimismo fragmentos cíclicos). Error en castellano con TOO_MANY_REQUESTS mediante el mecanismo existente de formatError. Validar incluso ramas condicionales conservadoramente.
- Mantener introspección desactivada en producción. Permitir la introspección estándar habilitada solo en desarrollo/test sin que el árbol de metadatos de __schema/__type falsee la profundidad de los campos de negocio; una operación mixta sigue validando su parte de negocio. __typename no permite saltarse límites.
- La prueba de N+1 actual usa un camino de seis campos contando hojas: debe seguir permitido, con contexto autorizado tras la falla 30.
- Tests de regresión con consultas pequeñas a fixtures propios/locales. Probar profundidad independientemente del costo con validación unitaria y ejecución cuando el costo lo permita. No ejecutar ataques ni registrar observaciones no efectuadas.

## Risks / Trade-offs
Definir el conteo evita límites ambiguos. Los ciclos deben rechazarse por validación estándar sin recursión infinita. Cambios compartidos en seguridad.ts deben coordinarse con integrante 4.
