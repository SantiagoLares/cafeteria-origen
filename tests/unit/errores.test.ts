import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorApi } from '../../src/graphql/errores';
import { formatearError } from '../../src/graphql/seguridad';

describe('formatearError', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('CA-3: un error esperado conserva su mensaje y su código', () => {
    const original = errorApi('NOT_FOUND', 'El producto no existe');
    const resultado = formatearError(original.toJSON(), original);

    expect(resultado.message).toBe('El producto no existe');
    expect(resultado.extensions?.code).toBe('NOT_FOUND');
  });

  it('CA-4: un error inesperado no filtra SQL ni stack', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const original = new Error('relation "productos" does not exist');
    const resultado = formatearError(
      {
        message: original.message,
        extensions: { code: 'INTERNAL_SERVER_ERROR', stacktrace: ['at consulta (db.ts:10)'] },
      },
      original,
    );

    expect(resultado.message).toBe('Error interno del servidor.');
    expect(resultado.extensions?.code).toBe('INTERNAL_SERVER_ERROR');
    const texto = JSON.stringify(resultado);
    expect(texto).not.toContain('productos');
    expect(texto).not.toContain('stacktrace');
    expect(texto).not.toContain('db.ts');
  });
});
