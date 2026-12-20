import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { limiteLogin } from '../../src/graphql/seguridad';
import { inicializarBase } from '../../src/inicializar';

const LOGIN_MALO = {
  query: 'mutation Login($usuario: String!, $contrasena: String!) { login(usuario: $usuario, contrasena: $contrasena) { id } }',
  variables: { usuario: 'barista', contrasena: 'clave-equivocada' },
};

const LOGIN_BUENO = {
  query: LOGIN_MALO.query,
  variables: { usuario: 'barista', contrasena: 'cafe123' },
};

describe('Falla 29: batching deshabilitado', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  beforeEach(() => {
    limiteLogin.reiniciar();
  });

  it('CA-7: un arreglo de operaciones responde 400 y no ejecuta ninguna', async () => {
    const lote = Array.from({ length: 10 }, () => LOGIN_MALO);

    const res = await request(app).post('/graphql').send(lote);

    expect(res.status).toBe(400);
    expect(Array.isArray(res.body)).toBe(false);

    // Ninguno de los 10 logins se ejecutó: no sumaron intentos fallidos.
    for (let i = 0; i < 4; i++) {
      await request(app).post('/graphql').send(LOGIN_MALO);
    }
    const correcto = await request(app).post('/graphql').send(LOGIN_BUENO);
    expect(correcto.body.errors).toBeUndefined();
    expect(correcto.body.data.login.id).toMatch(/^\d+$/);
  });
});

describe('Falla 8 en GraphQL: CSRF', () => {
  beforeEach(() => {
    limiteLogin.reiniciar();
  });

  it.each(['text/plain', 'application/x-www-form-urlencoded'])(
    'CA-8: una mutación con Content-Type %s responde 400 y no se ejecuta',
    async (tipo) => {
      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', tipo)
        .send(JSON.stringify(LOGIN_BUENO));

      expect(res.status).toBe(400);
      expect(res.headers['set-cookie'] ?? []).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^sid=/)]),
      );
    },
  );

  it('CA-8: un GET sin header propio responde 400', async () => {
    const res = await request(app).get('/graphql').query({ query: 'query Yo { yo { id } }' });

    expect(res.status).toBe(400);
  });

  it('CA-9: una operación con Content-Type application/json se ejecuta', async () => {
    const res = await request(app)
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .send(LOGIN_BUENO);

    expect(res.status).toBe(200);
    expect(res.body.data.login.id).toMatch(/^\d+$/);
  });
});
