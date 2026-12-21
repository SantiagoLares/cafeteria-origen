import { readFileSync, readdirSync } from 'node:fs';
import request from 'supertest';
import { beforeAll, expect, it, vi } from 'vitest';
import * as db from '../../src/db';
import { inicializarBase, USUARIOS_INICIALES } from '../../src/inicializar';
import { cookiesHttp, sesionHttp } from '../helpers-integracion';

// CA-12/13. auth y seguridad-login → sesion + sesion-http. Roles y comandos →
// admin-cuentas, admin-usuarios y admin-conexion. Pedidos → pedidos, cola y E2E.
// Los privilegios de PostgreSQL siguen en seguridad.test.ts: PGlite no representa el rol de despliegue.
let app: typeof import('../../src/app').default;
let admin: string;
let ahora = Date.now();
beforeAll(async () => {
  // El limitador captura Date.now al construirse. Adelantar solo su reloj, sin dormir ni tocar timers.
  const reloj = Date.now;
  try {
    Date.now = () => ahora;
    await import('../../src/graphql/seguridad');
  } finally {
    Date.now = reloj;
  }
  app = (await import('../../src/app')).default;
  await inicializarBase();
  admin = await sesionHttp(app, 'admin');
}, 30000);

function consultar(query: string, variables: object = {}, sid = '') {
  const req = request(app).post('/graphql');
  if (sid) req.set('Cookie', sid);
  return req.send({ query, variables });
}

it('CA-12 · productos: conserva los tres orígenes y exactamente dos productos de pastelería', async () => {
  const r = await consultar('query Oferta { productos(limite: 50) { nombre } dulces: productos(filtro: { tipo: PASTELERIA }) { nombre } }');
  expect(r.body.errors).toBeUndefined();
  expect(r.body.data.productos).toEqual(expect.arrayContaining([
    { nombre: 'Espresso Pocillo Brasil' }, { nombre: 'Espresso Pocillo Colombia' },
    { nombre: 'Filtrado Taza grande Etiopía' },
  ]));
  expect(r.body.data.dulces).toHaveLength(2);
  expect(r.body.data.dulces).toEqual(expect.arrayContaining([
    { nombre: 'Muffin de chocolate' }, { nombre: 'Porción de torta selva negra' },
  ]));
});

it('CA-12 · reportes: facturación aumenta exactamente el importe del pedido nuevo', async () => {
  const leer = async () => {
    const r = await consultar('query Totales { facturacion { facturado pedidos } }', {}, admin);
    expect(r.body.errors).toBeUndefined();
    return r.body.data.facturacion;
  };
  const antes = await leer();
  const oferta = await consultar('query Brasil { productos(filtro: { texto: "Espresso Pocillo Brasil" }) { id } }');
  expect(oferta.body.data.productos).toHaveLength(1);
  const r = await consultar(
    'mutation Comprar($id: ID!) { crearPedido(input: {items: [{productoId: $id, cantidad: 2}]}) { total } }',
    { id: oferta.body.data.productos[0].id },
  );
  expect(r.body.errors).toBeUndefined();
  const total = r.body.data.crearPedido.total;
  expect(total).toBe(5020 * 2);
  expect(await leer()).toEqual({ pedidos: antes.pedidos + 1, facturado: antes.facturado + total });
});

it.each([
  ['mesa', 'query Cola($valor: Int) { pedidos(mesaId: $valor) { id } }', '1 OR 1=1'],
  ['cantidad', 'mutation Pedido($valor: Int!) { crearPedido(input: {items: [{productoId: "1", cantidad: $valor}]}) { id } }', 'dos'],
])('CA-13 · seguridad: %s no numérica se rechaza antes de SQL', async (_, query, valor) => {
  vi.mocked(db.query).mockClear();
  const r = await consultar(query, { valor }, admin);
  expect(r.body.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect(db.query).not.toHaveBeenCalled();
});

it('CA-13 · seguridad: todas las cuentas iniciales usan bcrypt', async () => {
  const { rows } = await db.query<{ password: string }>('SELECT password FROM usuarios');
  expect(rows.length).toBeGreaterThanOrEqual(USUARIOS_INICIALES.length);
  expect(rows.every(u => /^\$2[aby]\$\d\d\$/.test(u.password))).toBe(true);
});

it('CA-13 · seguridad y fuerza bruta: login sin eco HTML, recuperable al vencer el bloqueo', async () => {
  const login = (usuario: string) => consultar(
    'mutation Acceso($u: String!) { login(usuario: $u, contrasena: "admin") { rol } }', { u: usuario },
  );
  for (let i = 0; i < 5; i++) {
    const r = await login('<img src=x>');
    expect(r.body.errors).toHaveLength(1);
    expect(r.text).not.toMatch(/<img/i);
  }
  expect((await login('admin')).body.errors[0].extensions.code).toBe('TOO_MANY_REQUESTS');
  ahora += 15 * 60 * 1000 + 1;
  const r = await login('admin');
  expect(r.body.data.login.rol).toBe('ADMIN');
  expect(cookiesHttp(r.headers).some(c => c.startsWith('sid='))).toBe(true);
});

it('CA-11, CA-13 y CA-15 · cliente compartido, sin consumidores REST retirados ni innerHTML inseguro', () => {
  const dir = 'src/public/js/';
  for (const archivo of readdirSync(dir).filter(n => n.endsWith('.js'))) {
    const js = readFileSync(dir + archivo, 'utf8');
    expect.soft(js.match(/\.innerHTML\s*=/g), archivo).toBeNull();
    if (archivo !== 'graphql.js') expect.soft(js.match(/\bfetch\s*\(/g), archivo).toBeNull();
    const rutas = js.match(/\/api\/[\w/-]+/g) ?? [];
    expect.soft(rutas.filter(r => !['/api/salud', '/api/admin/imagenes'].includes(r)), archivo).toEqual([]);
  }
});
