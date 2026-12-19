import { describe, expect, it } from 'vitest';
import { exigirRol } from '../../src/graphql/autorizacion';
import { contextoDe } from '../helpers-graphql';

function codigoDelError(accion: () => unknown): string | undefined {
  try {
    accion();
  } catch (error) {
    const extensions = (error as { extensions?: { code?: string } }).extensions;
    return extensions?.code;
  }
  return undefined;
}

describe('exigirRol', () => {
  it('CA-5: sin sesión lanza UNAUTHENTICATED', () => {
    expect(codigoDelError(() => exigirRol(contextoDe(), 'admin'))).toBe('UNAUTHENTICATED');
  });

  it('CA-6: con un rol insuficiente lanza FORBIDDEN', () => {
    expect(codigoDelError(() => exigirRol(contextoDe('cliente'), 'admin'))).toBe('FORBIDDEN');
  });

  it('CA-7: con el rol permitido devuelve el usuario de la sesión', () => {
    const usuario = exigirRol(contextoDe('barista'), 'barista', 'admin');
    expect(usuario.rol).toBe('barista');
  });
});
