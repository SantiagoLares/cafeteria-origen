import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import request from 'supertest';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import {
  aislarSubidas, capturarRegistros, consultaToken, cookiesHttp, cookieSesionHttp, imagen, pedirToken, png, sesionHttp,
} from '../helpers-integracion';

const { raiz, uploads } = aislarSubidas();
const ruta = '/api/admin/imagenes';
const maximo = 512 * 1024;
const token = randomBytes(32).toString('hex');
let app: typeof import('../../src/app').default;
let admin: string;

beforeAll(async () => {
  vi.stubEnv('SESSION_SECRET', randomBytes(32).toString('hex'));
  vi.stubEnv('NODE_ENV', 'production');
  app = (await import('../../src/app')).default;
  const { inicializarBase } = await import('../../src/inicializar');
  await inicializarBase();
  admin = await sesionHttp(app, 'admin');
  writeFileSync(join(uploads, imagen.nombre), png);
}, 30000);
afterEach(() => { vi.restoreAllMocks(); });

function subir(sid: string, datos: object, cookie = token, cabecera = token) {
  const cookies = [sid, cookie && 'csrf=' + cookie].filter(Boolean);
  const req = request(app).post(ruta).set('Cookie', cookies.join('; '));
  if (cabecera) req.set('X-CSRF-Token', cabecera);
  return req.send(datos);
}

function archivos() {
  return readdirSync(raiz, { recursive: true, withFileTypes: true })
    .filter(f => f.isFile()).map(f => {
      const archivo = join(f.parentPath, f.name);
      return [archivo, readFileSync(archivo)];
    });
}

async function rechazar(req: request.Test, estado: number) {
  const antes = archivos();
  const r = await req;
  expect(archivos()).toEqual(antes);
  expect(r.text).not.toContain(raiz);
  expect(r.text).not.toContain(JSON.stringify(raiz).slice(1, -1));
  expect(r.body.url).toBeUndefined();
  expect(r.status).toBe(estado);
}

it('CA-13 · la sesión en producción agrega Secure', async () => {
  expect(await cookieSesionHttp(app, 'admin')).toMatch(/;\s*Secure\b/i);
});

it.each([null, 'cliente', 'mozo', 'barista'] as const)('CA-7 · con CSRF válido, rol %s', async rol => {
  const sid = rol ? await sesionHttp(app, rol) : '';
  await rechazar(subir(sid, imagen), rol ? 403 : 401);
});

it.each([
  ['sin cookie', '', token], ['sin cabecera', token, ''], ['distinto', token, randomBytes(32).toString('hex')],
])('CA-8 · ADMIN con CSRF %s', async (_, cookie, cabecera) => {
  await rechazar(subir(admin, imagen, cookie, cabecera), 403);
});

it('CA-8 · yo ordinario y emisión explícita de un par utilizable sin registrar el token', async () => {
  const registros = capturarRegistros();
  const yo = () => request(app).post('/graphql').set('Cookie', admin);
  const normal = await yo().send({ query: consultaToken }).expect(200);
  expect(normal.body.data.yo.rol).toBe('ADMIN');
  expect(normal.headers['x-csrf-token']).toBeUndefined();
  const r = await yo().set(pedirToken, '1').send({ query: consultaToken }).expect(200);
  expect(r.body.data.yo.rol).toBe('ADMIN');
  const valor = r.headers['x-csrf-token'];
  expect(valor).toBeTruthy();
  expect(r.headers['cache-control']).toMatch(/no-store/i);
  expect(r.headers['access-control-expose-headers'] ?? '').not.toMatch(/x-csrf-token|\*/i);
  const cookie = cookiesHttp(r.headers).find(c => c.startsWith('csrf='));
  expect(cookie?.split(';')[0]).toBe('csrf=' + valor);
  for (const atributo of [/HttpOnly/i, /SameSite=(Lax|Strict)/i, /Secure/i]) expect(cookie).toMatch(atributo);
  expect(r.text).not.toContain(valor);
  await subir(admin, imagen, valor, valor).expect(200);
  expect(registros().includes(valor)).toBe(false);
});

// PNG con un bloque auxiliar válido antes de IEND.
function pngDe(bytes: number) {
  const bloque = Buffer.alloc(bytes - png.length);
  bloque.writeUInt32BE(bloque.length - 12);
  bloque.write('paDd', 4, 'ascii');
  bloque.writeUInt32BE(crc32(bloque.subarray(4, -4)), bloque.length - 4);
  return Buffer.concat([png.subarray(0, -12), bloque, png.subarray(-12)]);
}

// JPEG gris 1x1, tablas DC y AC de un símbolo.
const jpeg = Buffer.from('ffd8ffdb004300' + '01'.repeat(64) + 'ffc0000b080001000101011100'
  + 'ffc400140001' + '00'.repeat(16) + 'ffc400141001' + '00'.repeat(16)
  + 'ffda0008010100003f003fffd9', 'hex');

it.each(['png', 'jpg', 'jpeg'])('CA-9 · %s publicado con UUID distinto en cada envío', async ext => {
  const publicados = new Map<string, Buffer>();
  for (const bytes of ext === 'png' ? [png, pngDe(maximo)] : [jpeg, jpeg]) {
    const datos = { nombre: 'prueba.' + ext, contenidoBase64: bytes.toString('base64') };
    if (bytes.length === maximo) expect(Buffer.byteLength(JSON.stringify(datos))).toBeGreaterThan(102400);
    const r = await subir(admin, datos).expect(200);
    expect(r.body.bytes).toBe(bytes.length);
    expect(r.body.url).toMatch(/^\/uploads\/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\.(png|jpe?g)$/i);
    publicados.set(r.body.url, bytes);
  }
  expect(publicados.size).toBe(2);
  for (const [url, bytes] of publicados) {
    const r = await request(app).get(url).expect(200);
    expect(r.body.equals(bytes)).toBe(true);
  }
  expect(readFileSync(join(uploads, imagen.nombre))).toEqual(png);
});

it.each(['', ' ', '../prueba.png', 'dir/a.png', 'dir\\a.png', 'x..png', 'a\0.png',
  'a'.repeat(252) + '.png', 'a.html', 'a.exe', 'a.jpg'])('CA-10 · nombre o firma inválidos %s', async nombre => {
  await rechazar(subir(admin, { ...imagen, nombre }), 400);
});

it.each([
  { nombre: imagen.nombre }, { contenidoBase64: imagen.contenidoBase64 },
  { ...imagen, contenidoBase64: '' }, { ...imagen, contenidoBase64: imagen.contenidoBase64 + '!!!!' },
  { ...imagen, contenidoBase64: jpeg.toString('base64') },
])('CA-10 · faltantes, Base64 o firma PNG inválidos %#', async datos => {
  await rechazar(subir(admin, datos), 400);
});

it.each([1, 2])('CA-10 · exceso de %i bytes con control binario y codificado', async extra => {
  const contenidoBase64 = pngDe(maximo + extra).toString('base64');
  expect(contenidoBase64.length > Math.ceil(maximo / 3) * 4).toBe(extra === 2);
  await rechazar(subir(admin, { ...imagen, contenidoBase64 }), 413);
});
