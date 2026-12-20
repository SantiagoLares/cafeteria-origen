import { describe, expect, it } from 'vitest';
import { NuevoPedidoInputSchema } from '../../src/graphql/resolvers/pedido';
import { validar } from '../../src/graphql/validacion';

interface ErrorValidacion {
  code?: string;
  message?: string;
}

function errorDeValidacion(dato: unknown): ErrorValidacion {
  try {
    validar(NuevoPedidoInputSchema, dato);
  } catch (error) {
    const err = error as { message?: string; extensions?: { code?: string } };
    return { code: err.extensions?.code, message: err.message };
  }
  return {};
}

describe('Validación Zod de NuevoPedidoInput', () => {
  it('CA-3: acepta un pedido válido para barra sin mesaId', () => {
    const sinMesa = validar(NuevoPedidoInputSchema, {
      items: [
        { productoId: '1', cantidad: 2 },
        { productoId: '19', cantidad: 1 },
      ],
    });
    expect(sinMesa.mesaId ?? null).toBeNull();
    expect(sinMesa.items).toHaveLength(2);
    expect(sinMesa.items[0].cantidad).toBe(2);

    const conMesaNull = validar(NuevoPedidoInputSchema, {
      mesaId: null,
      items: [{ productoId: '1', cantidad: 1 }],
    });
    expect(conMesaNull.mesaId ?? null).toBeNull();
    expect(conMesaNull.items).toHaveLength(1);
  });

  it('CA-4: acepta mesaId positivo y los límites máximos de 20 ítems y cantidad 20', () => {
    const veinteItems = Array.from({ length: 20 }, (_, i) => ({
      productoId: String(i + 1),
      cantidad: 20,
    }));

    const resultado = validar(NuevoPedidoInputSchema, {
      mesaId: 3,
      items: veinteItems,
    });

    expect(resultado.mesaId).toBe(3);
    expect(resultado.items).toHaveLength(20);
    expect(resultado.items[0].cantidad).toBe(20);
  });

  it('CA-6: rechaza una lista de ítems vacía con BAD_USER_INPUT y mensaje en castellano', () => {
    const err = errorDeValidacion({ items: [] });

    expect(err.code).toBe('BAD_USER_INPUT');
    expect(err.message).toBeTruthy();
    expect(err.message).not.toMatch(/Too small|Invalid input|Expected array/i);
  });

  it('CA-7: rechaza un pedido con más de 20 ítems con BAD_USER_INPUT', () => {
    const veintiunItems = Array.from({ length: 21 }, () => ({
      productoId: '1',
      cantidad: 1,
    }));

    const err = errorDeValidacion({ items: veintiunItems });
    expect(err.code).toBe('BAD_USER_INPUT');
  });

  it('CA-8: rechaza cantidades fuera de rango o no enteras con BAD_USER_INPUT', () => {
    for (const cantidad of [0, -2, 21, 1.5]) {
      const err = errorDeValidacion({
        items: [{ productoId: '1', cantidad }],
      });
      expect(err.code).toBe('BAD_USER_INPUT');
    }
  });

  it('CA-9: rechaza mesaId no positivo o no entero con BAD_USER_INPUT', () => {
    for (const mesaId of [0, -1, 2.5]) {
      const err = errorDeValidacion({
        mesaId,
        items: [{ productoId: '1', cantidad: 1 }],
      });
      expect(err.code).toBe('BAD_USER_INPUT');
    }
  });

  it('CA-10: rechaza productoId no numérico o no positivo con BAD_USER_INPUT', () => {
    for (const productoId of ['abc', '0', '-5', '']) {
      const err = errorDeValidacion({
        items: [{ productoId, cantidad: 1 }],
      });
      expect(err.code).toBe('BAD_USER_INPUT');
    }
  });
});
