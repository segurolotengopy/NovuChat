/**
 * Control de vencimientos (`plataforma/vencimientos.ts`). Escrito negando: lo que NO avisa pesa tanto como lo que sí.
 * Todas las fechas son relativas a `AHORA`, nunca fijas.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  armarCorreoVencimientos, controlarVencimientos, crearPing, DIA_MS, diaLaPaz, esLunesLaPaz, evaluarVencimientos,
  finDelDiaLaPaz, type DatosDeTenant,
} from '../../functions/src/plataforma/vencimientos.ts';

const aqui = dirname(fileURLToPath(import.meta.url));
// Un miércoles a las 12:00 de La Paz (16:00 UTC).
const AHORA = Date.UTC(2031, 2, 5, 16, 0, 0);
const MEDIA_ID = '9'.repeat(15);

/** Tenant con un media ID escrito hace `hace` días. */
const conQr = (id: string, hace: number, extra: Partial<DatosDeTenant> = {}): DatosDeTenant => ({
  id, venta: { mediaIdQr: MEDIA_ID, escritoEnMs: AHORA - hace * DIA_MS }, ...extra,
});
/** `aaaa-mm-dd` (La Paz) del día que queda a `dias` días de AHORA. */
const fechaEn = (dias: number): string => diaLaPaz(AHORA + dias * DIA_MS);
const conBanco = (id: string, venceEl: unknown, doc: 'venta' | 'agendamiento' = 'venta'): DatosDeTenant =>
  doc === 'venta' ? { id, venta: { cobroReal: { activo: true, venceEl } } } : { id, agendamiento: { cobroReal: { venceEl } } };

describe('QR de WhatsApp (30 días desde la escritura)', () => {
  it('avisa a 6 días y en el borde de 7 días', () => {
    const r = evaluarVencimientos([conQr('a-uno', 24), conQr('a-dos', 23)], AHORA);
    expect(r.map((v) => [v.tenantId, v.estado, v.dias])).toEqual([['a-uno', 'por_vencer', 6], ['a-dos', 'por_vencer', 7]]);
  });
  it('avisa si venció hace 1 día', () => {
    const r = evaluarVencimientos([conQr('a-uno', 31)], AHORA);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ estado: 'vencido', dias: -1, tipo: 'qr_whatsapp' });
  });
  it('avisa si no hay fecha de escritura ni auditoría', () => {
    const r = evaluarVencimientos([{ id: 'a-uno', venta: { mediaIdQr: MEDIA_ID } }], AHORA);
    expect(r[0]).toMatchObject({ estado: 'fecha_desconocida', dias: null });
  });
  it('usa la auditoría cuando falta la fecha de escritura', () => {
    const t: DatosDeTenant = { id: 'a-uno', venta: { mediaIdQr: MEDIA_ID, auditoriaMs: AHORA - 25 * DIA_MS } };
    expect(evaluarVencimientos([t], AHORA)[0]).toMatchObject({ estado: 'por_vencer', dias: 5 });
  });
  it('NO avisa a 20 días ni a 8 días', () => {
    expect(evaluarVencimientos([conQr('a-uno', 10), conQr('a-dos', 22)], AHORA)).toEqual([]);
  });
  it('NO avisa si el media ID está vacío, aunque la fecha sea vieja', () => {
    const t: DatosDeTenant = { id: 'a-uno', venta: { mediaIdQr: '', escritoEnMs: AHORA - 90 * DIA_MS } };
    expect(evaluarVencimientos([t, { id: 'a-dos', venta: {} }, { id: 'a-tres' }], AHORA)).toEqual([]);
  });
  it('NO avisa de un tenant dado de baja, aunque esté vencido', () => {
    expect(evaluarVencimientos([conQr('a-uno', 90, { estado: 'dado_de_baja' })], AHORA)).toEqual([]);
  });
});

describe('QR bancario (venceEl hasta las 23:59:59 de La Paz)', () => {
  it('avisa a 6 y a 7 días, en venta y en agendamiento', () => {
    const r = evaluarVencimientos([
      conBanco('b-uno', fechaEn(6)), conBanco('b-dos', fechaEn(7), 'agendamiento'),
    ], AHORA);
    expect(r.map((v) => [v.tenantId, v.documento, v.estado])).toEqual([
      ['b-uno', 'venta', 'por_vencer'], ['b-dos', 'agendamiento', 'por_vencer'],
    ]);
  });
  it('el día de hoy sigue vigente hasta el final del día; ayer ya venció', () => {
    const hoy = evaluarVencimientos([conBanco('b-uno', fechaEn(0))], AHORA);
    expect(hoy[0]).toMatchObject({ estado: 'por_vencer', dias: 0 });
    const ayer = evaluarVencimientos([conBanco('b-uno', fechaEn(-1))], AHORA);
    expect(ayer[0]).toMatchObject({ estado: 'vencido' });
  });
  it('avisa con «2026-13-01» y con venceEl vacío si hay cobro real', () => {
    const r = evaluarVencimientos([conBanco('b-uno', '2026-13-01'), conBanco('b-dos', ''), conBanco('b-tres', undefined)], AHORA);
    expect(r.map((v) => v.estado)).toEqual(['fecha_invalida', 'fecha_invalida', 'fecha_invalida']);
  });
  it('rechaza fechas que no existen (30 de febrero) y formatos raros', () => {
    for (const f of ['2026-02-30', '26-01-01', '2026/01/01', 'mañana', 20260101, null]) expect(finDelDiaLaPaz(f)).toBeNull();
    expect(finDelDiaLaPaz('2026-12-31')).toBe(Date.UTC(2027, 0, 1, 3, 59, 59));
  });
  it('NO avisa a 8 días, a 20 días, sin cobro real ni de un tenant de baja', () => {
    expect(evaluarVencimientos([
      conBanco('b-uno', fechaEn(8)), conBanco('b-dos', fechaEn(20)),
      { id: 'b-tres', venta: {} }, { id: 'b-cuatro', venta: { cobroReal: null } },
      { ...conBanco('b-cinco', fechaEn(1)), estado: 'dado_de_baja' },
    ], AHORA)).toEqual([]);
  });
});

describe('cobro real apagado', () => {
  it('NO avisa si cobroReal.activo es false, aunque esté vencido o mal escrito; sí si está activo', () => {
    const apagado = (venceEl: unknown): DatosDeTenant => ({ id: 'b-uno', venta: { cobroReal: { activo: false, venceEl } } });
    expect(evaluarVencimientos([apagado(fechaEn(-3)), apagado('2026-13-01'), apagado('')], AHORA)).toEqual([]);
    expect(evaluarVencimientos([conBanco('b-dos', fechaEn(-3))], AHORA)).toHaveLength(1);
  });
});

describe('correo y privacidad', () => {
  it('lleva el id y los días, y nunca el media ID', () => {
    const a = evaluarVencimientos([conQr('a-uno', 24)], AHORA);
    const c = armarCorreoVencimientos(a, 3, AHORA);
    expect(c.texto).toContain('a-uno');
    expect(c.texto).toContain('6 día');
    expect(c.texto + c.html + c.asunto).not.toContain(MEDIA_ID);
    expect(c.idempotencia).toBe(`vencimientos:${diaLaPaz(AHORA)}`);
  });
  it('el miércoles es miércoles y el lunes es lunes (La Paz)', () => {
    expect(esLunesLaPaz(AHORA)).toBe(false);
    expect(esLunesLaPaz(AHORA - 2 * DIA_MS)).toBe(true);
    // Lunes 00:30 de La Paz = 04:30 UTC; el domingo 23:30 de La Paz ya es lunes en UTC.
    expect(esLunesLaPaz(Date.UTC(2031, 2, 3, 4, 30))).toBe(true);
    expect(esLunesLaPaz(Date.UTC(2031, 2, 3, 3, 30))).toBe(false);
  });
});

describe('controlarVencimientos', () => {
  const LUNES = AHORA - 2 * DIA_MS;
  const armar = (datos: DatosDeTenant[], ahoraMs = AHORA) => {
    const enviar = vi.fn(async () => undefined);
    const ping = vi.fn(async () => undefined);
    return { enviar, ping, deps: { cargar: async () => datos, enviar, ping, ahoraMs } };
  };
  it('con algo a vencer: un correo y ping de éxito solo con cantidades', async () => {
    const { enviar, ping, deps } = armar([conQr('a-uno', 24), conQr('a-dos', 1)]);
    expect(await controlarVencimientos(deps)).toEqual({ revisados: 2, alertas: 1, enviado: true });
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(ping).toHaveBeenCalledWith('', 'revisados=2 alertas=1');
  });
  it('NO envía un día que no es lunes si todo está en orden, pero sí el ping', async () => {
    const { enviar, ping, deps } = armar([conQr('a-uno', 1)]);
    expect((await controlarVencimientos(deps)).enviado).toBe(false);
    expect(enviar).not.toHaveBeenCalled();
    expect(ping).toHaveBeenCalledWith('', 'revisados=1 alertas=0');
  });
  it('el lunes envía «todo en orden»', async () => {
    const { enviar, deps } = armar([conQr('a-uno', 1)], LUNES);
    expect((await controlarVencimientos(deps)).enviado).toBe(true);
    expect((enviar.mock.calls[0] as unknown as [{ asunto: string }])[0].asunto).toBe('Vencimientos: todo en orden');
  });
  it('sin enviador y sin alertas: revisa y hace ping de éxito', async () => {
    const ping = vi.fn(async () => undefined);
    const r = await controlarVencimientos({ cargar: async () => [conQr('a-uno', 1)], enviar: null, ping, ahoraMs: AHORA });
    expect(r.enviado).toBe(false);
    expect(ping).toHaveBeenCalledWith('', 'revisados=1 alertas=0');
  });
  it('con alertas y SIN enviador: /fail y nunca ping de éxito', async () => {
    const ping = vi.fn(async () => undefined);
    await expect(controlarVencimientos({ cargar: async () => [conQr('a-uno', 24)], enviar: null, ping, ahoraMs: AHORA })).rejects.toThrow('sin_enviador');
    expect(ping.mock.calls).toEqual([['/fail', 'barrido_fallo']]);
  });
  it('si el envío del correo falla: /fail y nunca ping de éxito', async () => {
    const ping = vi.fn(async () => undefined);
    const enviar = vi.fn(async () => { throw new Error('resend_500'); });
    await expect(controlarVencimientos({ cargar: async () => [conQr('a-uno', 24)], enviar, ping, ahoraMs: AHORA })).rejects.toThrow('resend_500');
    expect(ping.mock.calls).toEqual([['/fail', 'barrido_fallo']]);
  });
  it('si el barrido lanza: ping /fail sin ping de éxito, y relanza', async () => {
    const ping = vi.fn(async () => undefined);
    const deps = { cargar: async () => { throw new Error('boom con datos 123'); }, enviar: null, ping, ahoraMs: AHORA };
    await expect(controlarVencimientos(deps)).rejects.toThrow('boom');
    expect(ping).toHaveBeenCalledTimes(1);
    expect(ping).toHaveBeenCalledWith('/fail', 'barrido_fallo');
  });
});

describe('ping de Healthchecks', () => {
  it('NO hace ping si el secreto no empieza por https://hc-ping.com/', async () => {
    for (const v of ['PENDIENTE-DE-CARGAR', '', 'http://hc-ping.com/x', 'https://otro.example/hc-ping.com/x', 'https://hc-ping.com/', ' https://hc-ping.com.malo.example/x']) {
      expect(crearPing(v, vi.fn() as unknown as typeof fetch), v).toBeNull();
    }
  });
  it('con un valor válido llama a la URL y a /fail, y un error de red no lanza', async () => {
    const f = vi.fn(async () => new Response('ok'));
    const p = crearPing('https://hc-ping.com/clave-de-prueba/', f as unknown as typeof fetch)!;
    await p('', 'x=1');
    await p('/fail', 'y');
    expect(f.mock.calls.map((c) => (c as unknown as [string])[0])).toEqual([
      'https://hc-ping.com/clave-de-prueba', 'https://hc-ping.com/clave-de-prueba/fail',
    ]);
    const roto = crearPing('https://hc-ping.com/k', (async () => { throw new Error('red'); }) as unknown as typeof fetch)!;
    await expect(roto('', 'x')).resolves.toBeUndefined();
  });
});

describe('fuente', () => {
  it('ningún nombre de cliente, ni media ID, ni importa de un módulo', () => {
    const f = readFileSync(join(aqui, '..', '..', 'functions', 'src', 'plataforma', 'vencimientos.ts'), 'utf8');
    expect(f).not.toMatch(/walisuma|bermejo|bellido|q'?taco|rroca|platinum|novutienda|seguro/i);
    expect(f).not.toMatch(/from '\.\.\/modulos\//);
    expect(f).not.toMatch(/\d{10,}/);
  });
  it('la función programada declara el secreto del ping y envuelve el barrido en su propio try', () => {
    const f = readFileSync(join(aqui, '..', '..', 'functions', 'src', 'plataforma', 'alertaOperativa.ts'), 'utf8');
    expect(f).toContain("defineSecret('ALERTAS_PING_VENCIMIENTOS')");
    expect(f).toContain('VENCIMIENTOS_FALLO');
  });
});
