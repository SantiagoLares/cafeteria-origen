import path from 'path';
import express, { type RequestHandler } from 'express';
import { expressMiddleware } from '@apollo/server/express4';
import helmet from 'helmet';
import config from './config';
import { rutaNoEncontrada, manejadorErrores } from './middleware/errores';
import adminRoutes from './routes/admin.routes';
import { emitirToken } from './middleware/csrf';
import { crearContexto } from './graphql/contexto';
import { crearServidor } from './graphql/servidor';

const app = express();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  }),
);
// --- GraphQL ----------------------------------------------------------------
// El middleware de Apollo se crea recién cuando el servidor terminó de
// arrancar, así `app` se sigue exportando de forma sincrónica (los tests
// importan `app` tal cual).
const apollo = crearServidor({
  produccion: config.nodeEnv === 'production',
  pruebas: process.env.ORIGEN_E2E === '1',
});
const arranqueApollo = apollo.start();
arranqueApollo.catch((err) => console.error('[graphql] no se pudo iniciar Apollo:', err));

let manejadorGraphql: RequestHandler | undefined;
app.use('/graphql', express.json({ limit: '100kb' }), async (req, res, next) => {
  try {
    await arranqueApollo;
    manejadorGraphql ??= expressMiddleware(apollo, {
      context: async ({ req: peticion, res: respuesta }) => {
        const contexto = crearContexto(peticion, respuesta);
        if (peticion.method === 'POST' && peticion.is('application/json') &&
            peticion.get('X-Request-CSRF-Token') === '1' && contexto.usuario?.rol === 'admin') {
          respuesta.set('X-CSRF-Token', emitirToken(peticion, respuesta));
          respuesta.set('Cache-Control', 'no-store');
        }
        return contexto;
      },
    });
    await manejadorGraphql(req, res, next);
  } catch (err) {
    next(err);
  }
});

// El parser rechaza el JSON antes de Apollo. Su error puede incluir el cuerpo original.
const errorGraphql: express.ErrorRequestHandler = (err, _req, res, next) => {
  if (err.status !== 400 && err.status !== 413) return next(err);
  const message = err.status === 413 ? 'El cuerpo supera el límite de 100 KB.' : 'Solicitud JSON inválida.';
  res.status(err.status).json({ errors: [{ message, extensions: { code: 'BAD_REQUEST' } }] });
};
app.use('/graphql', errorGraphql);

// Archivos subidos por el panel de administración.
app.use('/uploads', express.static(config.uploadsDir));

// Sitio web estático
app.use(express.static(path.join(__dirname, 'public')));

// --- API --------------------------------------------------------------------
app.get('/api/salud', (req, res) => {
  res.json({ ok: true, servicio: 'cafeteria-origen', hora: new Date().toISOString() });
});

app.use('/api/admin', adminRoutes);

app.use('/api', rutaNoEncontrada);

app.use(manejadorErrores);

export default app;
