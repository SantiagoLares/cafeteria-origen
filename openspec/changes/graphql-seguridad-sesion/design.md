## Context

Base: commit d43314e. `seguridad.ts` ya tiene las reglas de costo (falla 28) y profundidad (falla 27), y deja un lugar para la de alias. `servidor.ts` ya activa `csrfPrevention: true`. Apollo Server 4 rechaza los arreglos de operaciones por defecto, pero no está escrito en la configuración ni cubierto por un test.

## Goals / Non-Goals

- Goals: que ninguna forma de meter muchos `login` en una petición (alias, batching, varias peticiones) esquive el límite de 5 intentos fallidos; CSRF cubierto con tests.
- Non-Goals: no se cambia el límite de tamaño del body (falla 32, integrante 5) ni el resto de las reglas.

## Decisions

1. **Límite de login por intento.** Clase `LimiteIntentos` en `seguridad.ts` (contador en memoria por clave = IP, ventana de 15 minutos, máximo 5). El resolver `login` llama a `registrarIntento(ip)` **antes** de verificar la contraseña: si ya hay 5 fallidos responde `TOO_MANY_REQUESTS` sin tocar la base ni bcrypt. Si el login es correcto, `descontar(ip)` devuelve el intento (los correctos no cuentan, como `skipSuccessfulRequests` del TP4). Reservar el intento antes de verificar evita que varias peticiones en paralelo pasen todas el control. Como GraphQL ejecuta las mutaciones en serie, cada alias de `login` es un intento.
2. **Alias (falla 26).** `reglaAliasMaximo(10)`: cuenta los campos con alias de todo el documento (operaciones y fragmentos) y, si pasa de 10, rechaza la operación en la validación con `TOO_MANY_REQUESTS`, antes de ejecutar resolvers. 10 alcanza para el front (la barra usa 2) y deja el abuso fuera.
3. **Batching (falla 29).** `allowBatchedHttpRequests: false` explícito en `crearServidor`. Un arreglo en el body responde HTTP 400 y no ejecuta ninguna operación. Así se cumple también el máximo de 5 operaciones por petición de `AGENTS.md`.
4. **CSRF (falla 8).** Se mantiene `csrfPrevention: true`: Apollo rechaza con 400 las peticiones «simples» (por ejemplo `Content-Type: text/plain` o `GET` sin header propio), que son las que un formulario de otro sitio puede mandar. La cookie `sid` sigue con `SameSite=Lax` y `HttpOnly`.

## Risks / Trade-offs

- El contador vive en memoria: se pierde al reiniciar y no se comparte entre réplicas. En un proyecto real iría a Redis o a la base.
- Contar por IP puede bloquear a varios clientes detrás de la misma IP; contar solo por cuenta permitiría probar una contraseña contra muchas cuentas. Se mantiene el criterio del TP4 (por IP).
- El test de batching pasa desde el principio porque Apollo 4 ya lo deshabilita por defecto: el test sirve para que nadie lo active sin darse cuenta.
