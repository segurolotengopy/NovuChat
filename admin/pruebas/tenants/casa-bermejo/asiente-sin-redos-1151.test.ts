/**
 * REVISIÓN ÚNICA DE #1151, ronda 1 (bloqueo a): ReDoS en `VX_ASIENTO_COMPLETO`. La rama «deme/dame/ponme/pon <cantidad>(<cantidad>)?» dentro del grupo repetido era exponencial
 * (`'pon un un '.repeat(k)` multiplicaba el tiempo ×4 cada 20 caracteres). Se llega con pedido vacío y una oferta previa, así que cualquier cliente podía atascar el flujo.
 * Se prueba NEGANDO: el texto hecho para atascar responde rápido y devuelve «no es asentimiento»; los asentimientos reales siguen armando y los rechazos no.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cargarFuenteConDatos } from './datos-del-comercio';
import { RUTAS_COMUNES_E3 } from './librerias-comunes-e3';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '../../../../Flujos/clientes/casa-bermejo/src/lib');
const B = cargarFuenteConDatos<Record<string, (t: string) => any>>([join(RAIZ, '../../../../src/core/texto/utilidades-de-texto.js'), join(RAIZ, '../../../../src/modulos/venta-digital/carrito.js'), join(RAIZ, '../../../../src/modulos/venta-digital/montos-del-texto.js'), join(RAIZ, '../../../../src/core/texto/frase.js'), join(RAIZ, '../../../../src/modulos/venta-digital/datos-del-comercio.js'), ...RUTAS_COMUNES_E3, join(RAIZ, 'externo-base.js'), join(RAIZ, 'externo-motor.js'), join(RAIZ, 'externo-pedido.js'), join(RAIZ, 'externo-resolver.js'), join(RAIZ, 'externo-modelo.js')], ['vxAsiente: vxCz.asiente', 'vxSinConfirmacion']);

describe('vxAsiente: sin ReDoS y sin perder los asentimientos reales', () => {
  it('«pon un un » repetido 150 veces (y variantes) responde en menos de 50 ms y no es asentimiento', () => {
    for (const unidad of ['pon un un ', 'dame dos dos ', 'deme un un un ', 'ponme docena docena ']) {
      const t = unidad.repeat(150) + 'zzz';
      const ini = process.hrtime.bigint();
      const r = B['vxAsiente']!(t);
      const ms = Number(process.hrtime.bigint() - ini) / 1e6;
      expect(r, unidad).toBe(false);
      expect(ms, `${unidad}: ${ms} ms`).toBeLessThan(50);
    }
  });
  it('un texto de más de 60 caracteres normalizados nunca es asentimiento', () => {
    expect(B['vxAsiente']!('si '.repeat(30))).toBe(false);
    expect(B['vxAsiente']!('la quiero ' + 'x'.repeat(80))).toBe(false);
  });
  it('los asentimientos reales siguen siendo asentimiento', () => {
    for (const t of ['sí', 'si', 'sí, la quiero', 'dale', 'ok', 'la quiero', 'esa', 'deme dos', 'sí, deme dos', 'ponme una', 'quiero esa', 'la llevo']) expect(B['vxAsiente']!(t), t).toBe(true);
  });
  it('los rechazos y las preguntas no arman', () => {
    for (const t of ['no la quiero', 'esa no', 'eso es muy caro', 'bueno, gracias', 'claro que no', 'dame un rato', 'sí, pero después', 'hola', '¿la quiero?']) expect(B['vxAsiente']!(t), t).toBe(false);
  });
});

describe('vxSinConfirmacion: sin ReDoS (VX_COLA_CONFIRMA cúbica con corridas de espacios)', () => {
  it('«a» + 1500 espacios + «x» responde en menos de 50 ms, por llamada', () => {
    for (const t of ['a' + ' '.repeat(1500) + 'x', 'a' + ' '.repeat(4000) + 'ok', ' '.repeat(3000) + '¿ ' + ' '.repeat(3000)]) {
      const ini = process.hrtime.bigint();
      B['vxSinConfirmacion']!(t);
      const ms = Number(process.hrtime.bigint() - ini) / 1e6;
      expect(ms, `${ms} ms`).toBeLessThan(50);
    }
  });
  it('la conducta no cambia: se quita la cola de confirmación', () => {
    expect(B['vxSinConfirmacion']!('mi dirección es Av. Busch 123, está bien?')).toBe('mi dirección es Av. Busch 123');
    expect(B['vxSinConfirmacion']!('billetera, ok?')).toBe('billetera');
    expect(B['vxSinConfirmacion']!('¿correcto?')).toBe('');
    expect(B['vxSinConfirmacion']!('quiero una billetera')).toBe('quiero una billetera');
  });
});
