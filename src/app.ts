import path from 'path';
import express, { type RequestHandler } from 'express';
import { expressMiddleware } from '@apollo/server/express4';
import helmet from 'helmet';
import config from './config';
import { rutaNoEncontrada, manejadorErrores } from './middleware/errores';
import authRoutes from './routes/auth.routes';
import productosRoutes from './routes/productos.routes';
import pedidosRoutes from './routes/pedidos.routes';
import reportesRoutes from './routes/reportes.routes';
import comentariosRoutes from './routes/comentarios.routes';
import adminRoutes from './routes/admin.routes';
import debugRoutes from './routes/debug.routes';
import { emitirToken, verificarCsrf } from './middleware/csrf';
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
// Va ANTES del express.json() global: así el límite de 100 KB de /graphql
// (falla 32) se aplica en lugar del de 1 MB.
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
      context: async ({ req: peticion, res: respuesta }) => crearContexto(peticion, respuesta),
    });
    await manejadorGraphql(req, res, next);
  } catch (err) {
    next(err);
  }
});

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.get('/api/csrf-token', (req, res) => {
  res.json({ csrfToken: emitirToken(req, res) });
});
app.use('/api', verificarCsrf);

// Archivos subidos por el panel de administración.
app.use('/uploads', express.static(config.uploadsDir));

// Sitio web estático
app.use(express.static(path.join(__dirname, 'public')));

// --- API --------------------------------------------------------------------
app.get('/api/salud', (req, res) => {
  res.json({ ok: true, servicio: 'cafeteria-origen', hora: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/productos', productosRoutes);
app.use('/api/pedidos', pedidosRoutes);
app.use('/api/reportes', reportesRoutes);
app.use('/api/comentarios', comentariosRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/_diagnostico', debugRoutes);

app.use('/api', rutaNoEncontrada);

app.use(manejadorErrores);

export default app;
