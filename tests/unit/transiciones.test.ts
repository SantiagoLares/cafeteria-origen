
import { describe, expect, it } from 'vitest';
import { esTransicionValida } from '../../src/services/pedidos.service';
import type { EstadoPedidoGql } from '../../src/tipos';

describe('Transiciones de estados de pedidos', () => {
  const estados: EstadoPedidoGql[] = [
    'PENDIENTE',
    'EN_PREPARACION',
    'LISTO',
    'ENTREGADO',
    'CANCELADO',
  ];

  const permitidas = new Set([
    'PENDIENTE:EN_PREPARACION',
    'EN_PREPARACION:LISTO',
    'LISTO:ENTREGADO',
    'PENDIENTE:CANCELADO',
  ]);

  const combinaciones = estados.flatMap((origen) =>
    estados.map((destino) => ({
      origen,
      destino,
      esperado: permitidas.has(`${origen}:${destino}`),
    })),
  );

  it.each(combinaciones)(
    'CA-3/CA-4/CA-5: $origen → $destino = $esperado',
    ({ origen, destino, esperado }) => {
      expect(esTransicionValida(origen, destino))
        .toBe(esperado);
    },
  );

  it('CA-7: acepta el estado histórico abierto como PENDIENTE', () => {
    expect(esTransicionValida('abierto', 'EN_PREPARACION'))
      .toBe(true);

    expect(esTransicionValida('abierto', 'LISTO'))
      .toBe(false);
  });

  it('CA-5: rechaza estados desconocidos', () => {
    expect(esTransicionValida('DESCONOCIDO', 'EN_PREPARACION'))
      .toBe(false);
  });
});
