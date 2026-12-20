import type { ApolloServer } from '@apollo/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as db from '../../src/db';
import type { Contexto } from '../../src/graphql/contexto';
import { crearServidor } from '../../src/graphql/servidor';
import type { Rol } from '../../src/tipos';
import { contextoDe, ejecutar } from '../helpers-graphql';

const RESENAS = 'query Resenas { resenas { id autor texto puntaje creadaEn } }';

const CREAR = `
  mutation CrearResena($texto: String!, $puntaje: Int!) {
    crearResena(texto: $texto, puntaje: $puntaje) { id autor texto puntaje creadaEn }
  }
`;

const ELIMINAR = 'mutation EliminarResena($id: ID!) { eliminarResena(id: $id) }';

interface ResenaGql {
  id: string;
  autor: string;
  texto: string;
  puntaje: number;
  creadaEn: string;
}

let servidor: ApolloServer<Contexto>;

async function insertarResena(autor: string, texto: string, calificacion: number): Promise<string> {
  const { rows } = await db.query<{ id: number }>(
    'INSERT INTO comentarios (autor, texto, calificacion) VALUES ($1, $2, $3) RETURNING id',
    [autor, texto, calificacion],
  );
  return String(rows[0].id);
}

async function cantidadResenas(): Promise<number> {
  const { rows } = await db.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM comentarios');
  return rows[0].n;
}

describe('Funcionalidad 7: reseñas', () => {
  beforeAll(async () => {
    servidor = crearServidor({ produccion: false });
    await servidor.start();
  });

  beforeEach(async () => {
    await db.query('DELETE FROM comentarios');
  });

  afterAll(async () => {
    await servidor.stop();
  });

  it('CA-8: un anónimo lista las reseñas de la más nueva a la más vieja', async () => {
    const vieja = await insertarResena('Ana', 'Muy rico', 5);
    const nueva = await insertarResena('Beto', 'Lento', 2);

    const respuesta = await ejecutar<{ resenas: ResenaGql[] }>(servidor, RESENAS, {}, contextoDe());

    expect(respuesta.errors).toBeUndefined();
    const resenas = respuesta.data?.resenas ?? [];
    expect(resenas.map((r) => r.id)).toEqual([nueva, vieja]);
    expect(resenas[0]).toMatchObject({ autor: 'Beto', texto: 'Lento', puntaje: 2 });
    expect(new Date(resenas[0].creadaEn).toISOString()).toBe(resenas[0].creadaEn);
  });

  it('CA-9: un usuario logueado crea una reseña con el autor de la sesión y el texto tal cual', async () => {
    const texto = '<script>alert("hola")</script> ¡Excelente café!';

    const respuesta = await ejecutar<{ crearResena: ResenaGql }>(
      servidor,
      CREAR,
      { texto, puntaje: 5 },
      contextoDe('cliente'),
    );

    expect(respuesta.errors).toBeUndefined();
    expect(respuesta.data?.crearResena).toMatchObject({ autor: 'cliente', texto, puntaje: 5 });

    const { rows } = await db.query<{ texto: string; calificacion: number }>(
      'SELECT texto, calificacion FROM comentarios WHERE id = $1',
      [Number(respuesta.data?.crearResena.id)],
    );
    expect(rows[0]).toEqual({ texto, calificacion: 5 });
  });

  it('CA-10: sin sesión responde UNAUTHENTICATED y no guarda nada', async () => {
    const respuesta = await ejecutar(servidor, CREAR, { texto: 'Hola', puntaje: 4 }, contextoDe());

    expect(respuesta.errors?.[0].extensions?.code).toBe('UNAUTHENTICATED');
    expect(await cantidadResenas()).toBe(0);
  });

  it.each([
    ['vacío', '', 4],
    ['de 501 caracteres', 'x'.repeat(501), 4],
    ['con puntaje 0', 'Bien', 0],
    ['con puntaje 6', 'Bien', 6],
  ])('CA-11: rechaza un texto o puntaje inválido (%s) con BAD_USER_INPUT', async (_caso, texto, puntaje) => {
    const respuesta = await ejecutar(servidor, CREAR, { texto, puntaje }, contextoDe('cliente'));

    expect(respuesta.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    expect(await cantidadResenas()).toBe(0);
  });

  it('CA-11: un puntaje no entero (4.5) se rechaza con BAD_USER_INPUT', async () => {
    const respuesta = await ejecutar(servidor, CREAR, { texto: 'Bien', puntaje: 4.5 }, contextoDe('cliente'));

    expect(respuesta.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    expect(await cantidadResenas()).toBe(0);
  });

  it('CA-11: el mensaje de error no refleja la entrada', async () => {
    const texto = '<img src=x onerror=alert(1)>'.repeat(20);

    const respuesta = await ejecutar(servidor, CREAR, { texto, puntaje: 9 }, contextoDe('cliente'));

    expect(respuesta.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    expect(respuesta.errors?.[0].message).not.toMatch(/<img|onerror/i);
  });

  it.each([1, 500])('CA-11: acepta un texto de exactamente %i caracteres', async (largo) => {
    const respuesta = await ejecutar<{ crearResena: ResenaGql }>(
      servidor,
      CREAR,
      { texto: 'a'.repeat(largo), puntaje: 3 },
      contextoDe('cliente'),
    );

    expect(respuesta.errors).toBeUndefined();
    expect(respuesta.data?.crearResena.texto).toHaveLength(largo);
  });

  it('CA-12: un ADMIN elimina una reseña y deja de aparecer en el listado', async () => {
    const id = await insertarResena('Ana', 'Spam', 1);

    const respuesta = await ejecutar<{ eliminarResena: boolean }>(servidor, ELIMINAR, { id }, contextoDe('admin'));

    expect(respuesta.errors).toBeUndefined();
    expect(respuesta.data?.eliminarResena).toBe(true);

    const listado = await ejecutar<{ resenas: ResenaGql[] }>(servidor, RESENAS, {}, contextoDe());
    expect(listado.data?.resenas).toEqual([]);
  });

  it.each([
    [undefined, 'UNAUTHENTICATED'],
    ['cliente', 'FORBIDDEN'],
    ['barista', 'FORBIDDEN'],
  ] as Array<[Rol | undefined, string]>)('CA-13: el rol %s no puede eliminar reseñas (%s)', async (rol, codigo) => {
    const id = await insertarResena('Ana', 'Rico', 5);

    const respuesta = await ejecutar(servidor, ELIMINAR, { id }, contextoDe(rol));

    expect(respuesta.errors?.[0].extensions?.code).toBe(codigo);
    expect(await cantidadResenas()).toBe(1);
  });

  it('CA-13: un id inválido responde BAD_USER_INPUT', async () => {
    await insertarResena('Ana', 'Rico', 5);

    for (const id of ['abc', '0', '-1']) {
      const respuesta = await ejecutar(servidor, ELIMINAR, { id }, contextoDe('admin'));
      expect(respuesta.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    }
    expect(await cantidadResenas()).toBe(1);
  });

  it('CA-13: una reseña inexistente responde NOT_FOUND', async () => {
    const respuesta = await ejecutar(servidor, ELIMINAR, { id: '999999' }, contextoDe('admin'));

    expect(respuesta.errors?.[0].extensions?.code).toBe('NOT_FOUND');
  });
});
