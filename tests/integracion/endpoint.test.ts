import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { inicializarBase } from '../../src/inicializar';

describe('POST /graphql', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  it('CA-1: responde consultas con 200 y datos', async () => {
    const res = await request(app)
      .post('/graphql')
      .send({ query: 'query Productos { productos { id } }' });

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.productos)).toBe(true);
  });

  it('CA-2: no acepta mutaciones por GET', async () => {
    const res = await request(app)
      .get('/graphql')
      .set('apollo-require-preflight', 'true')
      .query({ query: 'mutation Salir { logout }' });

    expect(res.status).toBe(405);
  });
});
