/**
 * COBRA AL GUARDAR (22/12/2026, opción A): las comprobaciones puras de `activacion.ts`.
 * Se escriben negando: cada caso malo debe dejar el QR en pausa con su motivo. Y se compara
 * contra `scripts/plataforma/activar-cobro-real.mjs`, que aplica las MISMAS cuatro
 * comprobaciones al encender a mano: se comparan las CONDICIONES y los CÓDIGOS, no las frases
 * (el script le habla a un operador; la consola, al comercio).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CAMBIO_DE_CUENTA_PAUSA, TEXTO_DE_MOTIVO, apagadoPorNovuChat, cambiaLaCuenta, hoyEnLaPaz, motivosDePausa,
  motivosParaNoActivar, textosDeMotivos,
} from '../../../functions/src/modulos/cobros/activacion.ts';

const HOY = '2026-12-22';
const AFIRMA_PAGO = /acreditad|verificad|recibimos tu pago|pago confirmado/i;
const SCRIPT = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../scripts/plataforma/activar-cobro-real.mjs'), 'utf8');

const venta = (c: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  motivosParaNoActivar({ documento: 'venta', cobroReal: { venceEl: '2027-06-30', montoFijo: null, ...c }, senaImporte: undefined, hoy: HOY, ...extra });
const agenda = (c: Record<string, unknown>, senaImporte: unknown) =>
  motivosParaNoActivar({ documento: 'agendamiento', cobroReal: { venceEl: '2027-06-30', montoFijo: null, ...c }, senaImporte, hoy: HOY });

describe('motivosParaNoActivar (devuelve códigos)', () => {
  it('un QR vigente de monto abierto, en venta: sin motivos', () => {
    expect(venta({})).toEqual([]);
  });
  it('QR vencido: en pausa; el día de hoy todavía vale', () => {
    expect(venta({ venceEl: '2026-12-21' })).toEqual(['vencido']);
    expect(venta({ venceEl: HOY })).toEqual([]);
  });
  it('venta con montoFijo: en pausa', () => {
    expect(venta({ montoFijo: 50 })).toEqual(['montoFijoVenta']);
  });
  it('agendamiento sin senaImporte (ausente, 0, decimal, texto): en pausa', () => {
    for (const s of [undefined, null, 0, 12.5, '50']) expect(agenda({}, s), String(s)).toEqual(['senaSinImporte']);
  });
  it('agendamiento con montoFijo distinto de la seña: en pausa; igual: activa', () => {
    expect(agenda({ montoFijo: 40 }, 50)).toEqual(['montoFijoDistinto']);
    expect(agenda({ montoFijo: 50 }, 50)).toEqual([]);
  });
  it('cada código tiene su texto para el comercio, de usted, sin nombres internos ni afirmar un pago', () => {
    const codigos = Object.keys(TEXTO_DE_MOTIVO);
    expect(codigos.sort()).toEqual(['cambioDeCuenta', 'montoFijoDistinto', 'montoFijoVenta', 'pausadoPorNovuChat', 'senaSinImporte', 'vencido']);
    for (const t of Object.values(TEXTO_DE_MOTIVO)) {
      expect(t).not.toMatch(AFIRMA_PAGO);
      expect(t).not.toMatch(/senaImporte|cargar-negocio|\.mjs|cobroReal|`/);
      expect(t).not.toMatch(/\b(tú|tu|vos|puedes|genera|carga)\b/i);
    }
    expect(TEXTO_DE_MOTIVO.senaSinImporte).toBe('Falta el importe de la seña. Cargue el importe de la seña en esta pantalla y vuelva a guardar el QR.');
  });
  it('textosDeMotivos traduce; un código desconocido no rompe y dice a quién escribir', () => {
    expect(textosDeMotivos(['vencido'])).toEqual([TEXTO_DE_MOTIVO.vencido]);
    const raro = textosDeMotivos(['inventado', 42, null]);
    expect(raro).toHaveLength(3);
    for (const t of raro) expect(t).toContain('Reclamos');
  });
});

describe('hoyEnLaPaz', () => {
  it('es UTC-4 fijo: a las 02:00 UTC todavía es el día anterior en La Paz', () => {
    expect(hoyEnLaPaz(Date.UTC(2026, 11, 22, 3, 59, 59))).toBe('2026-12-21');
    expect(hoyEnLaPaz(Date.UTC(2026, 11, 22, 4, 0, 0))).toBe('2026-12-22');
  });
});

describe('apagadoPorNovuChat', () => {
  const ts = (ms: number) => ({ toMillis: () => ms });
  it('sin marca ni apagadoEn: no', () => {
    expect(apagadoPorNovuChat(undefined)).toBe(false);
    expect(apagadoPorNovuChat(null)).toBe(false);
    expect(apagadoPorNovuChat({ activadoEn: ts(5) })).toBe(false);
    expect(apagadoPorNovuChat({ pausadoPorNovuChat: false })).toBe(false);
  });
  it('la marca en true pausa aunque no haya fechas', () => {
    expect(apagadoPorNovuChat({ pausadoPorNovuChat: true })).toBe(true);
    expect(apagadoPorNovuChat({ pausadoPorNovuChat: true, apagadoEn: ts(1), activadoEn: ts(9) })).toBe(true);
  });
  it('apagadoEn posterior, IGUAL a activadoEn, o sin activadoEn: sí', () => {
    expect(apagadoPorNovuChat({ apagadoEn: ts(10), activadoEn: ts(5) })).toBe(true);
    expect(apagadoPorNovuChat({ apagadoEn: ts(10), activadoEn: ts(10) })).toBe(true);
    expect(apagadoPorNovuChat({ apagadoEn: ts(10) })).toBe(true);
  });
  it('apagadoEn de un tipo inesperado: sí (ante la duda, pausa)', () => {
    for (const raro of ['ayer', 12345, {}, [], true]) {
      expect(apagadoPorNovuChat({ apagadoEn: raro, activadoEn: ts(99) }), String(raro)).toBe(true);
    }
    expect(apagadoPorNovuChat({ apagadoEn: ts(5), activadoEn: 'raro' })).toBe(true);
  });
  it('encendido de nuevo después de apagar, con la marca quitada: no', () => {
    expect(apagadoPorNovuChat({ apagadoEn: ts(5), activadoEn: ts(10), pausadoPorNovuChat: false })).toBe(false);
  });
});

describe('cambiaLaCuenta', () => {
  it('sin cobro previo: false', () => {
    expect(cambiaLaCuenta(undefined, { cuentas: ['1000000890'] })).toBe(false);
    expect(cambiaLaCuenta(null, { cuentas: ['1000000890'] })).toBe(false);
  });
  it('la misma cuenta, aunque venga con otro formato u orden: false', () => {
    expect(cambiaLaCuenta({ cuentas: ['1000000890'] }, { cuentas: ['1000000890'] })).toBe(false);
    expect(cambiaLaCuenta({ cuentas: ['100-000 0890'] }, { cuentas: ['1000000890'] })).toBe(false);
    expect(cambiaLaCuenta({ cuentas: ['2000000001', '1000000890'] }, { cuentas: ['1000000890', '2000000001', '2000000001'] })).toBe(false);
  });
  it('otra cuenta, una de más, una de menos, o sin cuentas legibles: true', () => {
    expect(cambiaLaCuenta({ cuentas: ['1000000890'] }, { cuentas: ['1000000891'] })).toBe(true);
    expect(cambiaLaCuenta({ cuentas: ['1000000890'] }, { cuentas: ['1000000890', '2000000001'] })).toBe(true);
    expect(cambiaLaCuenta({ cuentas: ['1000000890'] }, { cuentas: [] })).toBe(true);
    expect(cambiaLaCuenta({ cuentas: ['1000000890'] }, undefined)).toBe(true);
    expect(cambiaLaCuenta({}, { cuentas: ['1000000890'] })).toBe(true);
    expect(cambiaLaCuenta({ cuentas: 'raro' }, { cuentas: ['1000000890'] })).toBe(true);
  });
});

describe('motivosDePausa: la política de cambio de cuenta está en UNA constante', () => {
  const base = { documento: 'venta' as const, senaImporte: undefined, hoy: HOY };
  const nuevo = { venceEl: '2027-06-30', montoFijo: null, cuentas: ['1000000891'] };
  it('la constante vale true por ahora', () => { expect(CAMBIO_DE_CUENTA_PAUSA).toBe(true); });
  it('con la política en true: cambiar la cuenta de un cobro ACTIVO lo pausa', () => {
    const r = motivosDePausa({ ...base, cobroReal: nuevo, previo: { activo: true, cuentas: ['1000000890'] }, pausaPorCambioDeCuenta: true });
    expect(r).toEqual({ motivos: ['cambioDeCuenta'], cambiaCuenta: true });
  });
  it('con la política en false: el cambio se registra pero no pausa', () => {
    const r = motivosDePausa({ ...base, cobroReal: nuevo, previo: { activo: true, cuentas: ['1000000890'] }, pausaPorCambioDeCuenta: false });
    expect(r).toEqual({ motivos: [], cambiaCuenta: true });
  });
  it('sin pasar la política, rige la constante', () => {
    const r = motivosDePausa({ ...base, cobroReal: nuevo, previo: { activo: true, cuentas: ['1000000890'] } });
    expect(r.motivos.includes('cambioDeCuenta')).toBe(CAMBIO_DE_CUENTA_PAUSA);
  });
  for (const politica of [true, false]) {
    it(`política ${politica}: la MISMA cuenta, o un cobro previo que NUNCA cobró, o ninguno, no pausan por cambio`, () => {
      expect(motivosDePausa({ ...base, cobroReal: nuevo, previo: { activo: true, cuentas: ['1000000891'] }, pausaPorCambioDeCuenta: politica }).motivos).toEqual([]);
      expect(motivosDePausa({ ...base, cobroReal: nuevo, previo: { activo: false, cuentas: ['1000000890'] }, pausaPorCambioDeCuenta: politica }).motivos).toEqual([]);
      expect(motivosDePausa({ ...base, cobroReal: nuevo, previo: undefined, pausaPorCambioDeCuenta: politica })).toEqual({ motivos: [], cambiaCuenta: false });
    });
  }
  it('el rodeo de la pausa intermedia: un cobro que ALGUNA VEZ cobró y hoy está en pausa por otra causa también pausa al cambiar de cuenta', () => {
    // Cadena negada: seña en 0 -> se guarda el mismo QR (pausa por seña) -> se repone la seña -> QR de otra cuenta.
    const enPausaPorSena = { activo: false, cuentas: ['1000000890'], activadoEn: new Date('2026-12-01T12:00:00Z'), motivosPausa: ['senaSinImporte'] };
    expect(motivosDePausa({ ...base, cobroReal: nuevo, previo: enPausaPorSena, pausaPorCambioDeCuenta: true }))
      .toEqual({ motivos: ['cambioDeCuenta'], cambiaCuenta: true });
    // Un `activadoEn` de tipo raro también cuenta como «alguna vez cobró»: ante la duda, pausa.
    expect(motivosDePausa({ ...base, cobroReal: nuevo, previo: { activo: false, cuentas: ['1000000890'], activadoEn: 'raro' }, pausaPorCambioDeCuenta: true }).motivos)
      .toEqual(['cambioDeCuenta']);
    // La misma cuenta, tras esa pausa intermedia, vuelve a cobrar.
    expect(motivosDePausa({ ...base, cobroReal: nuevo, previo: { ...enPausaPorSena, cuentas: ['1000000891'] }, pausaPorCambioDeCuenta: true }).motivos)
      .toEqual([]);
    // Con la política apagada no pausa.
    expect(motivosDePausa({ ...base, cobroReal: nuevo, previo: enPausaPorSena, pausaPorCambioDeCuenta: false }).motivos).toEqual([]);
  });
  it('política true: un cobro que ya quedó en pausa por cambio de cuenta sigue en pausa al guardar lo mismo', () => {
    const r = motivosDePausa({ ...base, cobroReal: nuevo,
      previo: { activo: false, cuentas: ['1000000891'], motivosPausa: ['cambioDeCuenta'] }, pausaPorCambioDeCuenta: true });
    expect(r.motivos).toEqual(['cambioDeCuenta']);
    expect(motivosDePausa({ ...base, cobroReal: nuevo,
      previo: { activo: false, cuentas: ['1000000891'], motivosPausa: ['cambioDeCuenta'] }, pausaPorCambioDeCuenta: false }).motivos).toEqual([]);
  });
  it('se suman a los motivos de activación y a la pausa de NovuChat, en ese orden', () => {
    const r = motivosDePausa({ ...base, cobroReal: { ...nuevo, venceEl: '2020-01-01' },
      previo: { activo: true, cuentas: ['1000000890'], pausadoPorNovuChat: true }, pausaPorCambioDeCuenta: true });
    expect(r.motivos).toEqual(['vencido', 'pausadoPorNovuChat', 'cambioDeCuenta']);
  });
});

describe('equivalencia con activar-cobro-real.mjs (condiciones y códigos, no frases)', () => {
  it('el script contiene las mismas condiciones y los mismos códigos', () => {
    for (const fragmento of [
      "qr.venceEl < hoy", "motivar('vencido'",
      "documento === 'agendamiento' && !(Number.isInteger(importe) && importe > 0)", "motivar('senaSinImporte'",
      "documento === 'agendamiento' && typeof qr.montoFijo === 'number' && qr.montoFijo !== importe", "motivar('montoFijoDistinto'",
      "documento === 'venta' && typeof qr.montoFijo === 'number'", "motivar('montoFijoVenta'",
    ]) expect(SCRIPT, fragmento).toContain(fragmento);
  });
  it('el script y la función calculan "hoy" igual: La Paz, UTC-4 fijo', () => {
    expect(SCRIPT).toContain('new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10)');
  });
  it('`--apagar` escribe SIEMPRE la marca, y encender la quita; todo en una transacción', () => {
    expect(SCRIPT).toContain('pausadoPorNovuChat: true, apagadoEn: ahoraTs');
    expect(SCRIPT).toContain('pausadoPorNovuChat: false, activadoEn: ahoraTs, motivosPausa: []');
    expect(SCRIPT).toContain('db.runTransaction');
    expect(SCRIPT).not.toContain('Ya estaba ${APAGAR');   // apagar ya no sale sin escribir
  });
  it('el encabezado no dice que la función guarda el QR apagado', () => {
    expect(SCRIPT).not.toMatch(/guarda el QR \*\*apagado\*\*/);
  });
});

describe('listar-cobros-en-pausa.mjs es de solo lectura y no imprime datos sensibles', () => {
  const LISTAR = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../../../scripts/plataforma/listar-cobros-en-pausa.mjs'), 'utf8');
  const codigo = LISTAR.replace(/\/\*[\s\S]*?\*\//g, '');
  it('no escribe', () => {
    expect(codigo).not.toMatch(/\.(set|update|delete|add|create|runTransaction|batch)\(/);
  });
  it('no imprime la carga útil, las cuentas ni la ficha', () => {
    const impresiones = codigo.split('\n').filter((l) => l.includes('console.')).join('\n');
    expect(impresiones).not.toMatch(/qr\.cargaUtil\}|qr\.cuentas|qr\.ficha|qr\.nombreCuenta/);
  });
});
