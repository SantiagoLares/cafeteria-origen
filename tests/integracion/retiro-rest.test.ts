import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { buildSchema } from 'graphql';
import request from 'supertest';
import { beforeAll, expect, it, vi } from 'vitest';
import * as db from '../../src/db';
import { aislarSubidas, imagen, sesionHttp } from '../helpers-integracion';

const spawn = vi.hoisted(() => vi.fn(() => { throw new Error('Proceso bloqueado'); }));
vi.mock('child_process', () => ({ spawn }));
vi.mock('node:child_process', () => ({ spawn }));

const { uploads } = aislarSubidas();
let app: typeof import('../../src/app').default;
let sid: string;
const csrf = randomBytes(32).toString('hex');
beforeAll(async () => {
  app = (await import('../../src/app')).default;
  const { inicializarBase } = await import('../../src/inicializar');
  await inicializarBase();
  await db.query("INSERT INTO pedidos (estado,total) VALUES ('PENDIENTE',100)");
  await db.query("INSERT INTO comentarios (autor,texto,calificacion) VALUES ('Ana','Excelente',5)");
  sid = await sesionHttp(app, 'admin');
}, 30000);

const producto = { nombre: 'Torta de prueba', tipo: 'pasteleria', precio_base: 1200 };
const comentario = { autor: 'Ana', texto: 'Muy rico', calificacion: 5 };
const pedido = { mesa: '1', cliente: 'Ana', items: [{ productoId: 1, cantidad: 1 }] };
type Caso = [metodo: 'get' | 'post' | 'patch' | 'put' | 'delete', ruta: string, datos?: object];
const rutas: Caso[] = [
  ['get', 'auth/yo'], ['post', 'auth/login', { username: 'admin', password: 'admin' }],
  ['post', 'auth/logout'], ['get', 'csrf-token'],
  ['get', 'productos'], ['get', 'productos/variedades'], ['get', 'productos/1'],
  ['get', 'pedidos'], ['post', 'pedidos', pedido], ['get', 'pedidos/1'],
  ['patch', 'pedidos/1/estado', { estado: 'EN_PREPARACION' }],
  ['get', 'comentarios'], ['post', 'comentarios', comentario], ['delete', 'comentarios/1'],
  ['get', 'reportes/facturacion'], ['get', 'reportes/cantidad-vendida'],
  ['get', 'reportes/mas-vendido'], ['get', 'reportes/ticket-promedio'],
  ['get', 'reportes/ventas-por-variedad?variedad=Brasil'],
  ['get', 'admin/usuarios'], ['put', 'admin/usuarios/5', { rol: 'mozo' }],
  ['post', 'admin/productos', producto], ['put', 'admin/productos/1', producto],
  ['delete', 'admin/productos/1'], ['post', 'admin/cambiar-contrasena', { nueva: 'Otra clave 123' }],
  ['post', 'admin/probar-conexion', { host: 'localhost' }], ['post', 'admin/subir-archivo', imagen],
];

it.each(rutas)('CA-4 · %s /api/%s alcanza el 404 de ruta sin efectos', async (metodo, ruta, datos) => {
  const cookie = ruta.startsWith('auth/') ? await sesionHttp(app, 'admin') : sid;
  const peticion = request(app)[metodo]('/api/' + ruta)
    .set('Cookie', cookie + '; csrf=' + csrf).set('X-CSRF-Token', csrf);
  if (datos) peticion.send(datos);
  await db.query('BEGIN');
  try {
    vi.mocked(db.query).mockClear();
    spawn.mockClear();
    const r = await peticion;
    expect(r.status).toBe(404);
    expect(r.body).toEqual({ error: 'Ruta no encontrada.' });
    expect(r.headers.location).toBeUndefined();
    expect(r.headers['set-cookie']).toBeUndefined();
    expect(db.query).not.toHaveBeenCalled();
    expect(spawn).not.toHaveBeenCalled();
    expect(readdirSync(uploads)).toEqual([]);
  } finally {
    await db.query('ROLLBACK');
  }
});

it('CA-4 · app deja de importar routers retirados', () => {
  expect(readFileSync('src/app.ts', 'utf8')).not.toMatch(/['"].*routes\/(auth|productos|pedidos|comentarios|reportes|debug)\.routes/);
});

it.each([false, true])('CA-5 · diagnóstico ausente, ADMIN=%s', async admin => {
  const consulta = request(app).get('/api/_diagnostico');
  if (admin) consulta.set('Cookie', sid);
  const r = await consulta;
  expect(r.status).toBe(404);
  expect(r.body).toEqual({ error: 'Ruta no encontrada.' });
});

it('CA-5 · sin diagnóstico en las operaciones GraphQL', () => {
  const schema = buildSchema(readFileSync('src/graphql/schema.graphql', 'utf8'));
  for (const tipo of [schema.getQueryType(), schema.getMutationType()]) {
    expect(Object.keys(tipo!.getFields()).join(' ')).not.toMatch(/diagn[oó]stic|debug/i);
  }
});

it('CA-6 · salud pública sin configuración privada', async () => {
  const r = await request(app).get('/api/salud').expect(200);
  expect(r.body.ok).toBe(true);
  expect(Object.keys(r.body).every(k => ['ok', 'servicio', 'hora'].includes(k))).toBe(true);
  if (r.body.servicio) expect(r.body.servicio).toBe('cafeteria-origen');
  if (r.body.hora) expect(new Date(r.body.hora).toISOString()).toBe(r.body.hora);
});

it.each(['/', '/admin.html', '/barra.html', '/js/graphql.js'])('CA-6 · recurso público protegido %s', async ruta => {
  const r = await request(app).get(ruta).expect(200);
  expect(r.type).toMatch(ruta.endsWith('.js') ? /javascript/ : /html/);
  if (ruta === '/') expect(r.text).toContain('Origen');
  expect(r.headers['content-security-policy']).toContain('default-src');
  expect(r.headers['x-content-type-options']).toBe('nosniff');
  expect(r.headers['x-frame-options'] || r.headers['content-security-policy']).toMatch(/DENY|SAMEORIGIN|frame-ancestors/i);
  expect(r.headers['referrer-policy']).toBeTruthy();
});
