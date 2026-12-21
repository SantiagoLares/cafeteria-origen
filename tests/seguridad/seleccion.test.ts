import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { expect, it } from 'vitest';

it('CA-13 · test:seguridad selecciona TP4 y fallas 25 a 32 sin duplicar suites', () => {
  const paquete = JSON.parse(readFileSync('package.json', 'utf8'));
  const [cli, accion, ...filtros] = paquete.scripts['test:seguridad'].trim().split(/\s+/);
  expect([cli, accion]).toEqual(['vitest', 'run']);
  // list --filesOnly aplica los filtros y la configuración sin recolectar ni ejecutar casos.
  const vitest = join(dirname(require.resolve('vitest/package.json')), 'vitest.mjs');
  const lista = spawnSync(process.execPath, [vitest, 'list', '--filesOnly', ...filtros, '--json'],
  { encoding: 'utf8', timeout: 15000 });
  expect(lista.status, lista.stderr).toBe(0);
  const archivos: { file: string }[] = JSON.parse(lista.stdout);
  const rutas = archivos.map(({ file }) => relative('tests', file).replaceAll('\\', '/'));
  expect(new Set(rutas).size).toBe(rutas.length);
  const evidencia = [
    'seguridad/introspeccion', 'seguridad/alias-login', 'seguridad/profundidad', 'seguridad/costo',
    'integracion/csrf-batching', 'seguridad/autorizacion-campos', 'seguridad/sugerencias', 'integracion/body-http',
    'seguridad/imagenes', 'seguridad/garantias-tp4', 'integracion/sesion-http', 'integracion/retiro-rest',
    'resolvers/sesion', 'resolvers/catalogo', 'resolvers/pedidos', 'resolvers/cola', 'resolvers/resenas',
    'resolvers/admin-cuentas', 'resolvers/admin-usuarios', 'resolvers/admin-conexion',
    'resolvers/admin-reportes', 'resolvers/admin-productos', 'unit/errores', 'unit/limite-intentos',
  ];
  expect(evidencia.filter(base => !rutas.includes(base + '.test.ts'))).toEqual([]);
}, 20000);
