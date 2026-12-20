import { describe, expect, it } from 'vitest';
import { LimiteIntentos } from '../../src/graphql/seguridad';

function crearLimite() {
  let ahora = 0;
  const limite = new LimiteIntentos({ maximo: 5, ventanaMs: 1000, ahora: () => ahora });
  return {
    limite,
    avanzar: (ms: number) => {
      ahora += ms;
    },
  };
}

describe('LimiteIntentos', () => {
  it('CA-1: permite 5 intentos y bloquea el sexto', () => {
    const { limite } = crearLimite();

    for (let i = 0; i < 5; i++) {
      expect(limite.registrarIntento('1.1.1.1')).toBe(true);
    }
    expect(limite.registrarIntento('1.1.1.1')).toBe(false);
  });

  it('CA-2: sigue bloqueado mientras dure la ventana y se libera al vencer', () => {
    const { limite, avanzar } = crearLimite();
    for (let i = 0; i < 5; i++) limite.registrarIntento('1.1.1.1');

    avanzar(999);
    expect(limite.registrarIntento('1.1.1.1')).toBe(false);

    avanzar(2);
    expect(limite.registrarIntento('1.1.1.1')).toBe(true);
  });

  it('CA-3: descontar devuelve el intento de un login correcto', () => {
    const { limite } = crearLimite();

    for (let i = 0; i < 20; i++) {
      expect(limite.registrarIntento('1.1.1.1')).toBe(true);
      limite.descontar('1.1.1.1');
    }
  });

  it('CA-3: cada clave tiene su propio contador', () => {
    const { limite } = crearLimite();
    for (let i = 0; i < 5; i++) limite.registrarIntento('1.1.1.1');

    expect(limite.registrarIntento('1.1.1.1')).toBe(false);
    expect(limite.registrarIntento('2.2.2.2')).toBe(true);
  });

  it('CA-1: reiniciar borra todos los contadores', () => {
    const { limite } = crearLimite();
    for (let i = 0; i < 5; i++) limite.registrarIntento('1.1.1.1');

    limite.reiniciar();

    expect(limite.registrarIntento('1.1.1.1')).toBe(true);
  });
});
