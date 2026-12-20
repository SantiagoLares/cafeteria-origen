export {};

async function arrancarE2E(): Promise<void> {
  // Configuración exclusiva del proceso de pruebas.
  process.env.NODE_ENV = 'test';
  process.env.ORIGEN_E2E = '1';
  process.env.PORT = '4173';

  // Credenciales ficticias: no se utiliza PostgreSQL externo.
  process.env.DB_HOST = '127.0.0.1';
  process.env.DB_PORT = '1';
  process.env.DB_NAME = 'origen_e2e';
  process.env.DB_USER = 'e2e';
  process.env.DB_PASSWORD = 'e2e';

  // Importar después de configurar el entorno.
  const db = require('../src/db') as typeof import('../src/db');

  await db.activarBaseDePruebaAislada();

  if (!db.esBaseDePruebaAislada()) {
    throw new Error(
      'No se pudo verificar el aislamiento de la base E2E.',
    );
  }

  const app = (
    require('../src/app') as typeof import('../src/app')
  ).default;

  const servidor = app.listen(4173, '127.0.0.1', () => {
    console.log('[e2e] Base PostgreSQL aislada en memoria.');
    console.log('[e2e] Servidor: http://127.0.0.1:4173');
    console.log('[e2e] Mutaciones resetear y sembrar habilitadas.');
  });

  servidor.on('error', (err: Error) => {
    console.error('[e2e] Error del servidor:', err.message);
    process.exit(1);
  });
}

arrancarE2E().catch((err: unknown) => {
  console.error('[e2e] Error de inicialización:', err);
  process.exit(1);
});