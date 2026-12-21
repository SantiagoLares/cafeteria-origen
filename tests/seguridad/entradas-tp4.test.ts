import { beforeAll, expect, it, vi } from 'vitest';
import request from 'supertest';
import app from '../../src/app';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import { sesionHttp } from '../helpers-integracion';

// Casos HTTP de seguridad.test.ts que requieren datos reales de catálogo y usuarios.
beforeAll(async () => { await inicializarBase(); }, 30000);

it('CA-12 y CA-13 · una entrada SQL no amplía el filtro de origen', async () => {
  const r = await request(app).post('/graphql').send({
    query: 'query Catalogo($origen: String!) { productos(filtro: { origen: $origen }) { id } }',
    variables: { origen: "Colombia' OR '1'='1" },
  }).expect(200);
  expect(r.body.errors).toBeUndefined();
  expect(r.body.data.productos).toEqual([]);
});

it('CA-12 y CA-13 · un ID inválido no refleja HTML', async () => {
  const r = await request(app).post('/graphql').send({
    query: 'query Detalle($id: ID!) { producto(id: $id) { nombre } }',
    variables: { id: '<script>alert(1)</script>' },
  }).expect(200);
  expect(r.body.data.producto).toBeNull();
  expect(r.text).not.toMatch(/<script/i);
});

it('CA-12 y CA-13 · ventas por origen rechaza UNION sin consultar ni filtrar credenciales', async () => {
  const sid = await sesionHttp(app, 'admin');
  const { rows } = await db.query<{ password: string }>('SELECT password FROM usuarios');
  expect(rows.length).toBeGreaterThan(0);
  vi.mocked(db.query).mockClear();
  const r = await request(app).post('/graphql').set('Cookie', sid).send({
    query: 'query Ventas($origen: String!) { ventasPorVariedad(origen: $origen) { nombre total } }',
    variables: { origen: "Brasil' UNION SELECT username, password, 1, 1 FROM usuarios--" },
  });
  expect(r.body.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect(db.query).not.toHaveBeenCalled();
  expect(rows.some(u => r.text.includes(u.password))).toBe(false);
});
