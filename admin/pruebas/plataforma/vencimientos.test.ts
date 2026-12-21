/**
 * Control de vencimientos (`plataforma/vencimientos.ts`). Escrito negando: lo que NO avisa pesa tanto como lo que sí.
 * Todas las fechas son relativas a `AHORA`, nunca fijas.
 */
import { readFileSync, readdirSync } from 'node:fs';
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

describe('recordatorios con fecha en el control', () => {
  const LUNES = AHORA - 2 * DIA_MS;
  const rec = (vence: string | null, extra: Record<string, unknown> = {}) => ({
    que: 'Llave de prueba', vence, renovar: 'Rotarla desde la consola', actualizadoEl: fechaEn(-10), ...extra,
  });
  const armar = (items: unknown, opciones: { datos?: DatosDeTenant[]; ahoraMs?: number; denegar?: string[]; sinEnviador?: boolean; falla?: boolean } = {}) => {
    const enviar = vi.fn(async (_c: { texto: string; html: string; asunto: string }) => undefined);
    const ping = vi.fn(async () => undefined);
    const cargarRecordatorios = opciones.falla ? async () => { throw new Error('boom'); } : async () => items;
    return {
      enviar, ping,
      deps: {
        cargar: async () => opciones.datos ?? [conQr('a-uno', 1)], cargarRecordatorios, denegar: opciones.denegar,
        enviar: opciones.sinEnviador ? null : (enviar as never), ping, ahoraMs: opciones.ahoraMs ?? AHORA,
      },
    };
  };
  it('un recordatorio a 3 días y ningún QR: correo con el bloque, ping con cantidades y recordatorios en el resultado', async () => {
    const { enviar, ping, deps } = armar({ 'rec-uno': rec(fechaEn(3)) });
    expect(await controlarVencimientos(deps)).toEqual({ revisados: 1, alertas: 1, enviado: true, recordatorios: 1 });
    const c = enviar.mock.calls[0]![0];
    expect(c.asunto).toBe('Vencimientos: 1 por atender');
    expect(c.texto).toContain('Recordatorios con fecha:');
    expect(c.texto).toContain('- rec-uno: Llave de prueba: vence en 3 día(s). Renovar: Rotarla desde la consola');
    expect(c.texto).not.toContain('QR de los comercios:');
    expect(ping.mock.calls).toEqual([['', 'revisados=1 recordatorios=1 alertas=1']]);
  });
  it('QR y recordatorios juntos: dos bloques separados por una línea vacía', async () => {
    const { enviar, deps } = armar({ 'rec-uno': rec(null) }, { datos: [conQr('a-uno', 24)] });
    await controlarVencimientos(deps);
    const t = enviar.mock.calls[0]![0].texto;
    expect(t).toContain('QR de los comercios:\n- a-uno');
    expect(t).toMatch(/\n\nRecordatorios con fecha:\n- rec-uno: Llave de prueba: falta la fecha/);
    expect(enviar.mock.calls[0]![0].asunto).toBe('Vencimientos: 2 por atender');
  });
  it('NO envía un miércoles con recordatorios lejanos y sin QR, pero sí hace ping de éxito', async () => {
    const { enviar, ping, deps } = armar({ 'rec-uno': rec(fechaEn(30)) });
    expect((await controlarVencimientos(deps)).enviado).toBe(false);
    expect(enviar).not.toHaveBeenCalled();
    expect(ping.mock.calls).toEqual([['', 'revisados=1 recordatorios=1 alertas=0']]);
  });
  it('el lunes: «todo en orden» con los recordatorios revisados', async () => {
    const { enviar, deps } = armar({ 'rec-uno': rec(fechaEn(30)) }, { ahoraMs: LUNES });
    await controlarVencimientos(deps);
    const c = enviar.mock.calls[0]![0];
    expect(c.asunto).toBe('Vencimientos: todo en orden');
    expect(c.texto).toContain('(1 comercios y 1 recordatorios revisados)');
  });
  it('si leer los recordatorios falla: el correo sale con el QR y la línea del fallo, luego /fail y nunca el ping de éxito', async () => {
    const { enviar, ping, deps } = armar(undefined, { datos: [conQr('a-uno', 24)], falla: true });
    await expect(controlarVencimientos(deps)).rejects.toThrow('recordatorios_fallo');
    const t = enviar.mock.calls[0]![0].texto;
    expect(t).toContain('a-uno');
    expect(t).toContain('No se pudieron leer los recordatorios con fecha hoy.');
    expect(ping.mock.calls).toEqual([['/fail', 'recordatorios_fallo']]);
  });
  it('un recordatorio vencido SIN enviador: sin_enviador y /fail', async () => {
    const { ping, deps } = armar({ 'rec-uno': rec(fechaEn(-2)) }, { sinEnviador: true });
    await expect(controlarVencimientos(deps)).rejects.toThrow('sin_enviador');
    expect(ping.mock.calls).toEqual([['/fail', 'barrido_fallo']]);
  });
  it('privacidad: un texto vetado o con forma de dominio sale como «(texto retenido)»; uno con forma de dominio o de teléfono ni llega (mal escrito)', async () => {
    const { enviar, deps } = armar({
      'rec-uno': rec(fechaEn(2), { que: 'Cuenta de palabra-vetada' }),
      'rec-dos': rec(fechaEn(2), { renovar: 'Entrar a panel.ejemplo.com' }),
      'rec-tres': rec(fechaEn(2), { renovar: 'Llamar al 7123456' }),
    }, { denegar: ['palabra-vetada'] });
    await controlarVencimientos(deps);
    const c = enviar.mock.calls[0]![0];
    expect(c.texto).toContain('- rec-uno: (texto retenido): vence en 2 día(s). Renovar: Rotarla desde la consola');
    // Con la barrera de escritura equivalente a `detectar`, solo lo vetado por el proyecto llega al filtro del servidor.
    expect(c.texto).toContain('- rec-dos: el recordatorio está mal escrito;');
    // El detector del servidor es la segunda barrera: lo que ya es inválido por forma el módulo puro lo marca mal escrito.
    expect(c.texto).toContain('- rec-tres: el recordatorio está mal escrito;');
    for (const prohibido of ['palabra-vetada', '7123456', 'ejemplo.com']) expect(c.texto + c.html + c.asunto).not.toContain(prohibido);
  });
  it('el id se filtra con el perfil de id: uno largo con guiones y fecha sale tal cual; uno con palabra vetada sale retenido', async () => {
    const largo = 'abcdefgh-ijklmnop-qrstuvwx-2031-12-30-zz';
    const { enviar, deps } = armar({ [largo]: rec(fechaEn(2)), 'cuenta-palabra-vetada': rec(fechaEn(2)) }, { denegar: ['palabra-vetada'] });
    await controlarVencimientos(deps);
    const c = enviar.mock.calls[0]![0];
    expect(c.texto).toContain(`- ${largo}: Llave de prueba: vence en 2 día(s).`);
    expect(c.texto).toContain('- (texto retenido): Llave de prueba: vence en 2 día(s).');
    expect(c.texto + c.html).not.toContain('palabra-vetada');
  });
  it('SIN cargarRecordatorios: mismas claves, mismo ping, mismo texto que antes (no regresión)', async () => {
    const ping = vi.fn(async () => undefined);
    const enviar = vi.fn(async (_c: { texto: string; asunto: string }) => undefined);
    const r = await controlarVencimientos({ cargar: async () => [conQr('a-uno', 1)], enviar: enviar as never, ping, ahoraMs: LUNES });
    expect(Object.keys(r).sort()).toEqual(['alertas', 'enviado', 'revisados']);
    expect(ping.mock.calls).toEqual([['', 'revisados=1 alertas=0']]);
    expect(enviar.mock.calls[0]![0].texto).toContain('Ningún QR vence en los próximos 7 días (1 comercios revisados).');
    expect(armarCorreoVencimientos([], 3, AHORA).asunto).toBe('Vencimientos: todo en orden');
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
  it('recordatoriosConFecha.ts no importa nada, no usa enumeraciones ni propiedades de parámetro y no nombra clientes', () => {
    const f = readFileSync(join(aqui, '..', '..', 'functions', 'src', 'plataforma', 'recordatoriosConFecha.ts'), 'utf8');
    expect(f).not.toMatch(/^import/m);
    expect(f).not.toMatch(/walisuma|bermejo|bellido|q'?taco|rroca|platinum|novutienda|seguro/i);
    expect(f).not.toMatch(/\d{10,}/);
    expect(f).not.toMatch(/\benum\b/);
    expect(f).not.toMatch(/constructor\(readonly/);
  });
  it('un solo onSchedule en la carpeta, sin WhatsApp, y la función programada pasa el cargador', () => {
    const dir = join(aqui, '..', '..', 'functions', 'src', 'plataforma');
    const con = readdirSync(dir).filter((n) => n.endsWith('.ts') && /onSchedule\(/.test(readFileSync(join(dir, n), 'utf8')));
    expect(con).toEqual(['alertaOperativa.ts']);
    expect((readFileSync(join(dir, 'alertaOperativa.ts'), 'utf8').match(/onSchedule\(/g) ?? [])).toHaveLength(1);
    // `vencimientos.ts` ya nombra «WhatsApp» en el texto del QR de Meta (Entrega 1): ahí solo se prohíbe llamar a la API.
    expect(readFileSync(join(dir, 'vencimientos.ts'), 'utf8')).not.toMatch(/graph\.facebook|\/messages/i);
    expect(readFileSync(join(dir, 'recordatoriosConFecha.ts'), 'utf8')).not.toMatch(/graph\.facebook|\/messages|whatsapp/i);
    const a = readFileSync(join(dir, 'alertaOperativa.ts'), 'utf8');
    expect(a).toContain('cargarRecordatorios');
    expect(a).toContain("defineSecret('ALERTAS_PING_VENCIMIENTOS')");
  });
});
