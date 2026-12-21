import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';

// Ejecutar únicamente el analizador estático. Las muestras nunca se importan como aplicación.
function evaluar(preparar: (raiz: string) => void) {
  const raiz = mkdtempSync(join(tmpdir(), 'origen-check-'));
  try {
    for (const recurso of ['src', 'scripts', 'Dockerfile', 'docker-compose.yml']) {
      cpSync(recurso, join(raiz, recurso), { recursive: true });
    }
    preparar(raiz);
    const resultado = spawnSync(process.execPath, [
      '--import', pathToFileURL(require.resolve('tsx')).href, 'scripts/check-security.ts',
    ], { cwd: raiz, encoding: 'utf8', timeout: 15000 });
    if (resultado.error) throw resultado.error;
    expect(resultado.signal, resultado.stderr).toBeNull();
    return { salida: resultado.stdout.replace(/\x1b\[[0-9;]*m/g, ''), estado: resultado.status };
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
}

it('CA-14 · los controles se mantienen al retirar los routers legacy', () => {
  const r = evaluar(raiz => {
    for (const nombre of ['auth', 'debug', 'comentarios', 'reportes', 'productos', 'pedidos']) {
      rmSync(join(raiz, 'src/routes', nombre + '.routes.ts'), { force: true });
    }
  });
  for (const id of ['AUTH-11', 'AUTH-12', 'AUTH-14', 'AUTH-15', 'CMD-02', 'CMD-03', 'CFG-03', 'CFG-04',
    'CSRF-01', 'CSRF-04', 'VAL-04', 'VAL-05']) {
    expect.soft(r.salida).toContain('✔ ' + id);
  }
  expect(r.estado).toBe(0);
}, 20000);

it.each([
  ['AUTH-11', 'graphql/resolvers/sesion.ts', 'archivo ausente'],
  ['AUTH-12', 'graphql/resolvers/sesion.ts', 'archivo ausente'],
  ['CMD-03', 'services/conexion.service.ts', 'archivo ausente'],
  ['AUTH-14', 'graphql/resolvers/admin.ts', 'archivo ausente'],
  ['AUTH-14', 'graphql/resolvers/admin.ts', 'autorización solo en comentarios'],
  ['CMD-02', 'services/conexion.service.ts', 'shell deshabilitado solo en comentarios'],
  ['CFG-03', 'app.ts', 'montaje de diagnóstico'],
  ['CFG-04', 'graphql/schema.graphql', 'consulta de diagnóstico'],
])('CA-14 · fallo crítico %s en %s con %s', (id, relativo, caso) => {
  const r = evaluar(raiz => {
    const archivo = join(raiz, 'src', relativo);
    if (caso === 'archivo ausente') return rmSync(archivo);
    const fuente = readFileSync(archivo, 'utf8');
    const muestra = id === 'AUTH-14' ? fuente.replaceAll("exigirRol(ctx, 'admin');", "// exigirRol(ctx, 'admin');")
      : id === 'CMD-02' ? fuente.replace('shell: false,', '// shell: false,')
      : id === 'CFG-03' ? fuente + "\napp.use('/api/_diagnostico', debugRoutes);\n"
      : fuente + '\nextend type Query { diagnostico: String }\n';
    expect(muestra).not.toBe(fuente);
    writeFileSync(archivo, muestra);
  });
  expect(r.salida).toContain('✘ ' + id);
  expect(r.estado).toBe(1);
}, 20000);
