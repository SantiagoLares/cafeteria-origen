import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { inicializarBase } from '../../src/inicializar';

const LOGIN = `
  mutation Login($usuario: String!, $contrasena: String!) {
    login(usuario: $usuario, contrasena: $contrasena) { usuario rol }
  }
`;
const YO = 'query Yo { yo { usuario rol } }';
const LOGOUT = 'mutation Logout { logout }';

/** Devuelve la cookie `sid` completa (con sus atributos) de una respuesta. */
function cookieSesion(headers: Record<string, unknown>): string {
  const setCookie = headers['set-cookie'];
  const lista = Array.isArray(setCookie) ? (setCookie as string[]) : [];
  const sid = lista.find((c) => c.startsWith('sid='));
  if (!sid) throw new Error('La respuesta no setea la cookie sid');
  return sid;
}

function idDeSesion(cookie: string): string {
  return cookie.split(';')[0].slice('sid='.length);
}

describe('Sesión con cookie por POST /graphql', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  it('CA-6: la cookie de sesión funciona de punta a punta y el logout la invalida', async () => {
    const agente = request.agent(app);

    const login = await agente
      .post('/graphql')
      .send({ query: LOGIN, variables: { usuario: 'barista', contrasena: 'cafe123' } });

    expect(login.status).toBe(200);
    expect(login.body.data.login).toEqual({ usuario: 'barista', rol: 'BARISTA' });

    const cookie = cookieSesion(login.headers);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const id = idDeSesion(cookie);
    expect(id).toMatch(/^[a-f0-9]{64}$/);

    const yo = await agente.post('/graphql').send({ query: YO });
    expect(yo.body.data.yo).toEqual({ usuario: 'barista', rol: 'BARISTA' });

    const logout = await agente.post('/graphql').send({ query: LOGOUT });
    expect(logout.body.data.logout).toBe(true);

    // La cookie vieja (copiada o robada) ya no sirve después del logout.
    const conCookieVieja = await request(app)
      .post('/graphql')
      .set('Cookie', `sid=${id}`)
      .send({ query: YO });
    expect(conCookieVieja.body.data.yo).toBeNull();

    // Un login nuevo genera un id distinto.
    const otroLogin = await request(app)
      .post('/graphql')
      .send({ query: LOGIN, variables: { usuario: 'barista', contrasena: 'cafe123' } });
    expect(idDeSesion(cookieSesion(otroLogin.headers))).not.toBe(id);
  });
});
