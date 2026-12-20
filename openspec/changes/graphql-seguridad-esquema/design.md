# Diseño: introspección y sugerencias en producción

- `crearServidor({ produccion })` recibe si corre en producción (`config.nodeEnv === 'production'`).
- Falla 25: `introspection: !produccion` y `ApolloServerPluginLandingPageDisabled()`, para que no se sirva ninguna página de pruebas.
- Falla 31: `formatearError(formateado, original, ocultarSugerencias)`; con `ocultarSugerencias` se quitan las frases «Did you mean …?» del mensaje. El mensaje conserva el resto del error.
- Fuera de producción todo queda como está, para poder trabajar y observar la falla a mano.

## Riesgos
Si alguien arranca con otro valor de `NODE_ENV` en el servidor real, las protecciones se apagan. Por eso la decisión se toma en un único lugar, `app.ts`.
