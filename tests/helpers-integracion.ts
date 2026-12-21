import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect } from 'node:util';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, vi } from 'vitest';
import type { Rol } from '../src/tipos';

// Llamar antes de importar app o config. Cada archivo de Vitest usa su propia base.
export function aislarSubidas() {
  const raiz = mkdtempSync(join(tmpdir(), 'origen-imagenes-'));
  const uploads = join(raiz, 'uploads');
  mkdirSync(uploads);
  vi.stubEnv('UPLOADS_DIR', uploads);
  afterAll(() => {
    vi.unstubAllEnvs();
    rmSync(raiz, { recursive: true, force: true });
  });
  return { raiz, uploads };
}

export async function cookieSesionHttp(app: Express, rol: Rol) {
  const { USUARIOS_INICIALES } = await import('../src/inicializar');
  const cuenta = USUARIOS_INICIALES.find(u => u.rol === rol);
  if (!cuenta) throw new Error('Falta la cuenta de prueba');
  const r = await request(app).post('/graphql').send({
    query: 'mutation Acceso($u: String!, $p: String!) { login(usuario: $u, contrasena: $p) { rol } }',
    variables: { u: cuenta.username, p: cuenta.password },
  });
  const cookie = cookiesHttp(r.headers).find(c => c.startsWith('sid='));
  if (!cookie || r.body.data?.login?.rol !== rol.toUpperCase()) {
    throw new Error('No se estableció la sesión GraphQL de prueba');
  }
  return cookie;
}

export async function sesionHttp(app: Express, rol: Rol) {
  return (await cookieSesionHttp(app, rol)).split(';')[0];
}

export function cookiesHttp(headers: Record<string, unknown>): string[] {
  const cookies = headers['set-cookie'];
  return Array.isArray(cookies) ? cookies.map(String) : [];
}

export function capturarRegistros() {
  const espias = (['error', 'warn', 'info', 'log', 'debug'] as const)
    .map(canal => vi.spyOn(console, canal).mockImplementation(() => undefined));
  return () => inspect(espias.map(e => e.mock.calls), { depth: null, maxStringLength: null });
}

export const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
export const imagen = { nombre: 'prueba.png', contenidoBase64: png.toString('base64') };
export const pedirToken = 'X-Request-CSRF-Token';
export const consultaToken = 'query TokenImagen { yo { id rol } }';
