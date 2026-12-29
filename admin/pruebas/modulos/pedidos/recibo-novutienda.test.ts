/**
 * RECIBO POR PEDIDO CONFIRMADO (clave `venta`), LADO SERVIDOR, NEGANDO PRIMERO.
 *
 * Emulador de Firestore. NovuTienda es un DOBLE inyectado en `crearConfirmarPedidoExterno`: nunca se abre la red.
 * Cada prueba afirma sobre los bytes que el doble recibió y sobre lo que quedó guardado. Datos inventados.
 *
 * Mutaciones comprobadas a mano (cada una debe hacer fallar algo de aquí): quitar la condición de la bandera
 * (bloque 1), aceptar precios o cliente del navegador (bloque 2), agrupar sin comparar precio o sumar el envío
 * (bloque 4), reescribir o decidir `parecidas` (bloque 5) y tratar la red caída como «falló» (bloque 8).
 */
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;

const registros: unknown[][] = [];
const requerir = createRequire(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'functions', 'package.json'));
const { logger } = requerir('firebase-functions') as typeof import('firebase-functions');
for (const nivel of ['warn', 'info', 'error', 'log', 'debug', 'write'] as const) {
  (logger as unknown as Record<string, unknown>)[nivel] = (...a: unknown[]) => { registros.push(a); };
}

const { initializeApp, getApps } = await import('firebase-admin/app');
if (!getApps().some((a) => a.name === '[DEFAULT]')) initializeApp({ projectId: PROYECTO });
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
const db = getFirestore();
const M = await import('../../../functions/src/modulos/pedidos/confirmarExterno.ts');
const R = await import('../../../functions/src/modulos/pedidos/recibo.ts');

const Q = await import('../../../functions/src/modulos/pedidos/pedidoDelQr.ts');
const G = await import('../../../functions/src/modulos/pedidos/alTurno.ts');

const V1 = randomUUID();
const V2 = randomUUID();
const T = 'recibo-prueba';
const AHORA = Date.UTC(2026, 11, 29, 15, 0, 0);
const VISTAS = '2026-12-29T15:00:00.123456Z';
const NOMBRE = 'Cliente Inventado';
const CELULAR = '70000000';

const h = {
  cuerpos: [] as string[],
  respuestas: [] as Array<{ estado: number; cuerpo: string } | Error>,
};
const json = (estado: number, cuerpo: unknown) => ({ estado, cuerpo: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) });
const RECIBO = { numero: 'R-12', ventaId: 'venta-1', unido: false, formaPago: 'qr', moneda: 'BOB', totalCentavos: 30_100 };
const exito = (recibo: unknown = RECIBO, extra: Record<string, unknown> = {}) =>
  json(200, { ok: true, operacionId: 'nc-wa_R1', repetida: false, recibo, ...extra });

const http = (async (_url: unknown, init?: RequestInit) => {
  h.cuerpos.push(String(init?.body ?? ''));
  const r = h.respuestas.length > 1 ? h.respuestas.shift()! : h.respuestas[0] ?? exito();
  if (r instanceof Error) throw r;
  return new Response(r.cuerpo === '' ? null : r.cuerpo, { status: r.estado });
}) as unknown as typeof fetch;

const callable = M.crearConfirmarPedidoExterno({
  leerSecreto: () => JSON.stringify({ [T]: { baseUrl: 'https://tienda.example.org/', firmaSecreto: 'FIRMA-DE-PRUEBA' } }),
  cuentaVigente: (async () => true) as never,
  db: () => db,
  http,
  dormir: async () => undefined,
  ahora: () => AHORA,
});
const auth = {
  uid: 'u-oper',
  token: {
    nc: { v: 1, t: { [T]: 'oper' } }, firebase: { sign_in_provider: 'password', identities: {} },
    email_verified: true, auth_time: Math.floor(Date.now() / 1000) - 60,
  },
};
const llamar = (extra: Record<string, unknown> = {}) => (callable as unknown as { run: (r: unknown) => Promise<unknown> })
  .run({ data: { tenantId: T, pedidoId: 'wa_R1', ...extra }, auth, rawRequest: {} });
const QR = { formaPago: 'qr' };

async function rechazo(p: Promise<unknown>): Promise<{ code: string; message: string; details?: Record<string, unknown> }> {
  try { await p; } catch (e) { return e as { code: string; message: string; details?: Record<string, unknown> }; }
  throw new Error('debía rechazar y devolvió');
}

const linea = (id: string, cantidad: number, precioCentavos: number, o: Record<string, unknown> = {}) => (
  { id, nombre: `Producto ${id}`, cantidad, precioCentavos, precio: precioCentavos / 100, moneda: 'BOB', externa: true, ...o });

async function sembrar(o: { bandera?: unknown; pedido?: Record<string, unknown> } = {}) {
  await db.recursiveDelete(db.doc(`tenants/${T}`));
  await db.doc(`tenants/${T}`).set({ nombre: T, estado: 'activo', modulos: ['productos', 'pedidos'] });
  await db.doc(`tenants/${T}/config/pedidos`).set({
    catalogoExterno: { activo: true, monedas: ['BOB', 'ARS'] },
    ...('bandera' in o ? (o.bandera === undefined ? {} : { ventaANovuTienda: o.bandera }) : { ventaANovuTienda: true }),
  });
  await db.doc(`tenants/${T}/pedidos/wa_R1`).set({
    origen: 'whatsapp', catalogo: 'externo', estado: 'recibido', moneda: 'BOB', total: 301, costoEnvio: 25,
    contacto: { nombre: NOMBRE, celular: CELULAR },
    items: [linea('sku-1', 2, 7_525), linea('sku-2', 1, 15_050)],
    ...o.pedido,
  });
}
const pedido = async () => (await db.doc(`tenants/${T}/pedidos/wa_R1`).get()).data()!;
const enviado = (n = 0) => JSON.parse(h.cuerpos[n]!) as Record<string, unknown> & { venta?: Record<string, unknown> };
const sigueRecibido = async () => {
  const p = await pedido();
  expect(p['estado']).toBe('recibido');
  for (const k of ['confirmandoEn', 'confirmandoPor', 'recibo', 'motivoSinRecibo', 'ultimoRechazo', 'confirmacionIncierta', 'decisionesDeVenta']) {
    expect(p).not.toHaveProperty(k);
  }
};

beforeEach(() => { h.cuerpos = []; h.respuestas = [exito()]; registros.length = 0; });

describe('1. la bandera: solo `true` exacto', () => {
  const HOY = JSON.stringify({ pedidoId: 'wa_R1', items: [{ productoId: 'sku-1', cantidad: 2 }, { productoId: 'sku-2', cantidad: 1 }], confirmadoEn: new Date(AHORA).toISOString() });
  for (const [rotulo, bandera] of [['ausente', undefined], ['false', false], ['texto', 'true'], ['1', 1], ['null', null], ['objeto', {}]] as const) {
    it(`${rotulo}: el cuerpo es byte a byte el de hoy, no se guarda nada del recibo y la respuesta es la de siempre`, async () => {
      await sembrar({ bandera });
      expect(await llamar()).toEqual({ pedidoId: 'wa_R1', estado: 'confirmado', yaConfirmado: false });
      expect(h.cuerpos).toEqual([HOY]);
      const p = await pedido();
      expect(p).not.toHaveProperty('recibo'); expect(p).not.toHaveProperty('motivoSinRecibo');
    });
    it(`${rotulo}: las claves del recibo se rechazan como cualquier clave ajena`, async () => {
      await sembrar({ bandera });
      for (const extra of [QR, { preciosAceptados: true }, { parecidas: { unirA: V1 } }]) {
        const e = await rechazo(llamar(extra));
        expect(e.code).toBe('invalid-argument'); expect(e.message).toBe(M.MENSAJES.invalido);
      }
      expect(h.cuerpos).toEqual([]); await sigueRecibido();
    });
  }
  it('sin la bandera, la red caída y el 500 responden exactamente como hoy', async () => {
    await sembrar({ bandera: false }); h.respuestas = [new Error('sin red')];
    expect(await rechazo(llamar())).toMatchObject({ code: 'unavailable', message: M.MENSAJES.noDisponible });
    h.respuestas = [json(500, '')];
    expect(await rechazo(llamar())).toMatchObject({ code: 'internal', message: M.MENSAJES.rechazado });
  });
  it('sin la bandera, un 409 con `error: venta-parecida` sigue siendo un rechazo de inventario', async () => {
    await sembrar({ bandera: false }); h.respuestas = [json(409, { ok: false, error: 'venta-parecida' })];
    expect((await rechazo(llamar())).details).toEqual({ motivo: 'inventario_rechazo' });
  });
});

describe('2. el servidor arma todo desde el pedido guardado', () => {
  it('NIEGA: precios, total, moneda, cliente o claves de más desde el navegador; nada sale', async () => {
    await sembrar();
    for (const extra of [
      { precios: [] }, { totalCentavos: 1 }, { moneda: 'ARS' }, { cliente: { nombre: 'Otro' } }, { venta: {} },
      { formaPago: 'credito' }, { formaPago: 'mixto' }, { formaPago: '' }, { formaPago: null },
      { preciosAceptados: false }, { preciosAceptados: 'true' },
      { parecidas: {} }, { parecidas: 'v' }, { parecidas: null }, { parecidas: { unirA: '' } }, { parecidas: { unirA: 7 } },
      { parecidas: { unirA: 'v', totalCentavos: 1 } }, { parecidas: { unirA: 'v', ninguna: true, vistasHasta: VISTAS } },
      { parecidas: { ninguna: true } }, { parecidas: { ninguna: false, vistasHasta: VISTAS } },
      { parecidas: { ninguna: true, vistasHasta: 'ayer' } }, { parecidas: { ninguna: true, vistasHasta: '2026-12-29' } },
    ]) {
      const e = await rechazo(llamar({ ...QR, ...extra }));
      expect(e.code, JSON.stringify(extra)).toBe('invalid-argument');
    }
    expect(h.cuerpos).toEqual([]); await sigueRecibido();
  });
  it('`venta` sale del pedido: formaPago, moneda, precios, total, cliente y nada más', async () => {
    await sembrar();
    await llamar(QR);
    expect(enviado().venta).toEqual({
      formaPago: 'qr', moneda: 'BOB',
      precios: [{ productoId: 'sku-1', precioCentavos: 7_525 }, { productoId: 'sku-2', precioCentavos: 15_050 }],
      totalCentavos: 30_100, cliente: { nombre: NOMBRE, celular: CELULAR },
    });
  });
  it('el cliente: solo lo válido del pedido; sin nada válido no hay clave', async () => {
    await sembrar({ pedido: { contacto: { nombre: '  ', celular: CELULAR } } });
    await llamar(QR);
    expect(enviado().venta!['cliente']).toEqual({ celular: CELULAR });
    h.cuerpos = [];
    await sembrar({ pedido: { contacto: { nombre: 'x'.repeat(81), celular: '123' } } });
    await llamar(QR);
    expect(enviado().venta).not.toHaveProperty('cliente');
  });
});

describe('3. sin forma de pago no se confirma', () => {
  it('NIEGA: no llama, no reclama el pedido', async () => {
    await sembrar();
    for (const extra of [{}, { preciosAceptados: true }]) {
      expect(await rechazo(llamar(extra))).toMatchObject({ code: 'invalid-argument', message: R.MENSAJES_DE_VENTA.faltaFormaDePago });
    }
    expect(h.cuerpos).toEqual([]); await sigueRecibido();
  });
  it('las tres formas viajan tal cual', async () => {
    for (const formaPago of ['qr', 'transferencia', 'efectivo']) {
      h.cuerpos = []; await sembrar(); await llamar({ formaPago });
      expect(enviado().venta!['formaPago']).toBe(formaPago);
    }
  });
});

describe('4. dinero', () => {
  it('centavos enteros, sin el envío, y la moneda ARS se respeta', async () => {
    await sembrar({ pedido: { moneda: 'ARS', costoEnvio: 999, items: [linea('a', 3, 10, { moneda: 'ARS' }), linea('b', 7, 20, { moneda: 'ARS' })] } });
    await llamar(QR);
    expect(enviado().venta).toMatchObject({ moneda: 'ARS', totalCentavos: 170 });
  });
  it('NIEGA: USD, moneda desconocida o mezclada: no sale nada y el pedido no cambia', async () => {
    for (const cambio of [
      { moneda: 'USD', items: [linea('a', 1, 100, { moneda: 'USD' })] },
      { moneda: 'XXX' }, { moneda: null }, { items: [linea('a', 1, 100), linea('b', 1, 100, { moneda: 'ARS' })] },
    ]) {
      await sembrar({ pedido: cambio });
      expect(await rechazo(llamar(QR))).toMatchObject({ code: 'failed-precondition', message: R.MENSAJES_DE_VENTA.moneda });
      await sigueRecibido();
    }
    expect(h.cuerpos).toEqual([]);
  });
  it('un producto repetido con el mismo precio se agrupa en `items` y en `precios`', async () => {
    await sembrar({ pedido: { items: [linea('a', 1, 500), linea('b', 1, 100), linea('a', 2, 500)] } });
    await llamar(QR);
    expect(enviado()['items']).toEqual([{ productoId: 'a', cantidad: 3 }, { productoId: 'b', cantidad: 1 }]);
    expect(enviado().venta).toMatchObject({ precios: [{ productoId: 'a', precioCentavos: 500 }, { productoId: 'b', precioCentavos: 100 }], totalCentavos: 1_600 });
  });
  it('NIEGA: el mismo producto con precios distintos no se envía: error claro y el pedido no cambia', async () => {
    await sembrar({ pedido: { items: [linea('a', 1, 500), linea('a', 1, 501)] } });
    expect(await rechazo(llamar(QR))).toMatchObject({ code: 'failed-precondition', message: R.MENSAJES_DE_VENTA.preciosDistintos });
    expect(h.cuerpos).toEqual([]); await sigueRecibido();
  });
  it('NIEGA: sin precio en centavos, con decimales, cero o con un total fuera del tope', async () => {
    for (const items of [
      [linea('a', 1, 100, { precioCentavos: null })], [linea('a', 1, 0)], [linea('a', 1, 100.5)],
      [linea('a', 1_000_000, 10_000_000_000)], [linea('a', 1, 10_000_000_001)],
    ]) {
      await sembrar({ pedido: { items } });
      expect((await rechazo(llamar(QR))).message).toBe(R.MENSAJES_DE_VENTA.sinPrecios);
      await sigueRecibido();
    }
    expect(h.cuerpos).toEqual([]);
  });
});

const candidata = (id: string, o: Record<string, unknown> = {}) => ({
  ventaId: id, numero: `C-${id}`, fecha: '2026-12-28T10:00:00Z', moneda: 'BOB', totalCentavos: 30_100, exacta: true, mismoTelefono: false,
  items: [{ productoId: 'sku-1', nombre: 'Producto uno', cantidad: 2 }], totalItems: 2, ...o,
});
const parecida409 = (o: Record<string, unknown> = {}) => json(409, {
  ok: false, error: 'venta-parecida', vistasHasta: VISTAS, totalParecidas: 5, parecidas: [candidata('v1'), candidata('v2'), candidata('v3')], ...o,
});

describe('5. ventas parecidas', () => {
  it('una venta cuyo `ventaId` no sirve para `unirA` se muestra, pero no se ofrece para unir', async () => {
    const uuid = randomUUID();
    await sembrar(); h.respuestas = [parecida409({ parecidas: [candidata('v1'), candidata(uuid)] })];
    const lista = (await rechazo(llamar(QR))).details!['parecidas'] as Array<Record<string, unknown>>;
    expect(lista.map((c) => [c['ventaId'], c['sinUnir']])).toEqual([['v1', true], [uuid, undefined]]);
  });
  it('devuelve la lista (hasta 3 y el total) y no confirma, no guarda rechazo ni une sola', async () => {
    await sembrar(); h.respuestas = [parecida409({ parecidas: ['1', '2', '3', '4'].map((n) => candidata(`v${n}`, { mismoTelefono: true })) })];
    const e = await rechazo(llamar(QR));
    expect(e.code).toBe('failed-precondition');
    expect(e.details).toMatchObject({ motivo: 'venta_parecida', vistasHasta: VISTAS, totalParecidas: 5 });
    expect(e.details!['parecidas']).toHaveLength(3);
    expect(h.cuerpos).toHaveLength(1); // ni siquiera con «mismo teléfono» se decide por la persona
    expect(enviado().venta).not.toHaveProperty('parecidas');
    await sigueRecibido();
  });
  it('«ninguna» y «unir» viajan exactamente como llegaron', async () => {
    for (const parecidas of [{ ninguna: true, vistasHasta: VISTAS }, { unirA: V2 }]) {
      h.cuerpos = []; await sembrar(); h.respuestas = [exito()];
      await llamar({ ...QR, parecidas });
      expect(enviado().venta!['parecidas']).toEqual(parecidas);
    }
  });
  it('una respuesta que no se puede leer entera no muestra lista a medias ni guarda un rechazo', async () => {
    for (const mala of [{ vistasHasta: 'x' }, { parecidas: [] }, { parecidas: [candidata('v1'), { ventaId: 'v2' }] }]) {
      await sembrar(); h.respuestas = [parecida409(mala)];
      const e = await rechazo(llamar(QR));
      expect(e.details).toEqual({ motivo: 'respuesta_ilegible' });
      await sigueRecibido();
    }
  });
});

describe('6. precio fuera de rango', () => {
  it('devuelve por producto el enviado y el de lista (o null), solo de este pedido', async () => {
    await sembrar();
    h.respuestas = [json(409, { ok: false, error: 'precio-fuera-de-rango', lineas: [
      { productoId: 'sku-1', enviadoCentavos: 7_525, listaCentavos: 20_000 }, { productoId: 'sku-2', enviadoCentavos: 15_050, listaCentavos: null },
    ] })];
    const e = await rechazo(llamar(QR));
    expect(e.details).toEqual({ motivo: 'precio_fuera_de_rango', lineas: [
      { productoId: 'sku-1', nombre: 'Producto sku-1', enviadoCentavos: 7_525, listaCentavos: 20_000 },
      { productoId: 'sku-2', nombre: 'Producto sku-2', enviadoCentavos: 15_050, listaCentavos: null },
    ] });
    expect(enviado().venta).not.toHaveProperty('preciosAceptados');
    await sigueRecibido();
  });
  it('NIEGA: un producto que no es del pedido hace ilegible la respuesta', async () => {
    await sembrar();
    h.respuestas = [json(409, { ok: false, error: 'precio-fuera-de-rango', lineas: [{ productoId: 'ajeno', enviadoCentavos: 1, listaCentavos: 2 }] })];
    expect((await rechazo(llamar(QR))).details).toEqual({ motivo: 'respuesta_ilegible' });
  });
  it('`preciosAceptados: true` viaja solo cuando la persona lo manda, junto a lo ya respondido', async () => {
    await sembrar();
    await llamar({ ...QR, preciosAceptados: true, parecidas: { ninguna: true, vistasHasta: VISTAS } });
    expect(enviado().venta).toMatchObject({ preciosAceptados: true, parecidas: { ninguna: true, vistasHasta: VISTAS } });
  });
});

describe('7. venta no unible, cotización y moneda', () => {
  it('explica los cuatro motivos y no guarda rechazo', async () => {
    for (const motivo of ['inexistente', 'anulada', 'ya-unida', 'no-coincide'] as const) {
      await sembrar(); h.respuestas = [json(409, { ok: false, error: 'venta-no-unible', motivo })];
      const e = await rechazo(llamar({ ...QR, parecidas: { unirA: V1 } }));
      expect(e.message).toBe(R.MENSAJES_DE_VENTA.noUnible[motivo]);
      expect(e.details).toEqual({ motivo: 'venta_no_unible', motivoNoUnible: motivo });
      await sigueRecibido();
    }
  });
  it('503 sin_cotizacion: se reintenta y el pedido no cambia', async () => {
    await sembrar(); h.respuestas = [json(503, { ok: false, error: 'sin_cotizacion' })];
    expect(await rechazo(llamar(QR))).toMatchObject({ code: 'unavailable', details: { motivo: 'sin_cotizacion' } });
    expect(new Set(h.cuerpos).size).toBe(1); expect(h.cuerpos.length).toBe(M.MAX_INTENTOS);
    await sigueRecibido();
  });
  it('400 moneda-no-admitida: definitivo, una sola llamada', async () => {
    await sembrar(); h.respuestas = [json(400, { ok: false, error: 'moneda-no-admitida' })];
    expect(await rechazo(llamar(QR))).toMatchObject({ code: 'failed-precondition', details: { motivo: 'moneda_no_admitida' } });
    expect(h.cuerpos).toHaveLength(1); await sigueRecibido();
  });
  it('el 409 de stock sigue como siempre, con `venta`', async () => {
    await sembrar(); h.respuestas = [json(409, { ok: false, error: 'stock-insuficiente', faltantes: [{ productoId: 'sku-1', pedido: 2, disponible: 0 }] })];
    expect((await rechazo(llamar(QR))).details).toMatchObject({ motivo: 'stock_insuficiente' });
    expect((await pedido())['ultimoRechazo']).toMatchObject({ motivo: 'stock_insuficiente' });
  });
});

describe('8. resultado incierto', () => {
  for (const [rotulo, fallo] of [['red caída', new Error('red')], ['tiempo agotado', new DOMException('t', 'TimeoutError')], ['502', json(502, '')], ['500', json(500, '')]] as const) {
    it(`${rotulo}: no dice «falló»; el reintento usa el mismo pedidoId y la respuesta «repetida» es éxito`, async () => {
      await sembrar(); h.respuestas = [fallo as never];
      const e = await rechazo(llamar(QR));
      expect(e).toMatchObject({ code: 'unavailable', message: R.MENSAJES_DE_VENTA.incierto, details: { motivo: 'resultado_incierto' } });
      const incierto = await pedido();
      expect(incierto['estado']).toBe('recibido'); expect(incierto['confirmacionIncierta']).toBe(true);
      h.respuestas = [exito(RECIBO, { repetida: true })];
      expect(await llamar(QR)).toMatchObject({ estado: 'confirmado' });
      expect(h.cuerpos.map((c) => (JSON.parse(c) as { pedidoId: string }).pedidoId)).toEqual(['wa_R1', 'wa_R1']);
      expect((await pedido())['recibo']).toEqual(RECIBO);
    });
  }
});

describe('9. lo que se guarda del 200', () => {
  it('el recibo validado, con exactamente sus seis campos; `credito` y `mixto` valen', async () => {
    for (const formaPago of ['credito', 'mixto']) {
      await sembrar(); h.respuestas = [exito({ ...RECIBO, formaPago, unido: true, extra: 'no se guarda' })];
      await llamar(QR);
      expect((await pedido())['recibo']).toEqual({ ...RECIBO, formaPago, unido: true });
      expect(await pedido()).not.toHaveProperty('motivoSinRecibo');
    }
  });
  it('`recibo: null`: queda confirmado con su motivo', async () => {
    for (const motivoSinRecibo of R.MOTIVOS_SIN_RECIBO) {
      await sembrar(); h.respuestas = [exito(null, { motivoSinRecibo })];
      await llamar(QR);
      const p = await pedido();
      expect(p['estado']).toBe('confirmado'); expect(p['motivoSinRecibo']).toBe(motivoSinRecibo); expect(p).not.toHaveProperty('recibo');
    }
  });
  it('una respuesta mal formada confirma igual y no inventa un recibo', async () => {
    for (const mala of [
      json(200, ''), json(200, 'no es json'), json(200, []), json(200, { ok: true }), exito('R-1'), exito(null, { motivoSinRecibo: 'otro' }),
      exito({ ...RECIBO, numero: undefined }), exito({ ...RECIBO, unido: 'no' }), exito({ ...RECIBO, formaPago: 'cheque' }),
      exito({ ...RECIBO, totalCentavos: 1.5 }), exito({ ...RECIBO, moneda: 'bolivianos' }), exito({ ...RECIBO, ventaId: '' }),
    ]) {
      await sembrar(); h.respuestas = [mala];
      expect(await llamar(QR)).toMatchObject({ estado: 'confirmado' });
      const p = await pedido();
      expect(p['motivoSinRecibo'], mala.cuerpo).toBe(R.RECIBO_NO_LEGIBLE); expect(p).not.toHaveProperty('recibo');
    }
  });
});

describe('12. los registros no llevan nombre, celular, precios ni secretos', () => {
  it('en éxito, preguntas y fallos', async () => {
    for (const r of [exito(), parecida409(), json(409, { ok: false, error: 'precio-fuera-de-rango', lineas: [] }), new Error(`${NOMBRE} ${CELULAR}`), json(400, '')]) {
      await sembrar(); h.respuestas = [r as never];
      await llamar(QR).catch(() => undefined);
    }
    const texto = JSON.stringify(registros);
    expect(registros.length).toBeGreaterThan(0);
    for (const v of [NOMBRE, CELULAR, '7525', '30100', 'FIRMA-DE-PRUEBA', 'tienda.example', T]) expect(texto).not.toContain(v);
  });
});

const stock409 = json(409, { ok: false, error: 'stock-insuficiente', faltantes: [{ productoId: 'sku-1', pedido: 2, disponible: 0 }] });
const precio409 = json(409, { ok: false, error: 'precio-fuera-de-rango', lineas: [{ productoId: 'sku-1', enviadoCentavos: 7_525, listaCentavos: null }] });
/** Deja el pedido como lo deja un envío sin respuesta. */
async function dejarIncierto() {
  await sembrar(); h.respuestas = [new Error('red')];
  await rechazo(llamar(QR));
  expect((await pedido())['confirmacionIncierta']).toBe(true);
}

describe('13. un resultado incierto no se cierra por un carrito nuevo', () => {
  it('ni reemplazo, ni carrito nuevo, ni `cobro_cancelado` lo cierran; el pedido nuevo se crea aparte y el anterior se reconfirma', async () => {
    await dejarIncierto();
    expect(await Q.cerrarPedidoWa(T, 'R1', 'reemplazado')).toBe(false);
    expect(await Q.cerrarPedidoWa(T, 'R1', 'cancelado')).toBe(false);
    const nuevo = await Q.crearPedidoWa({
      tenantId: T, ficha: { modulos: ['productos', 'pedidos'] } as never, referencia: 'R2', referenciaAnterior: 'R1', telefono: '59170000009',
      montoQr: 10, lineas: [{ externa: true, id: 'sku-9', nombre: 'Otro', cantidad: 1, precioCentavos: 1000, moneda: 'BOB' }],
      entrega: 'retiro', facturacion: null,
    });
    expect(nuevo).toMatchObject({ resultado: 'creado', id: 'wa_R2' });
    await G.despuesDelTurnoPedidos({
      tenantId: T, ficha: { modulos: ['pedidos'] } as never, evento: 'cobro_cancelado', efectoDeCobro: 'cancelado', referencia: undefined,
      referenciaAnterior: 'R1', telefono: '59170000009', monto: undefined, lineas: undefined, entrega: undefined, facturacion: undefined,
    });
    expect((await pedido())['estado']).toBe('recibido');
    expect((await db.doc(`tenants/${T}/pedidos/wa_R2`).get()).get('estado')).toBe('recibido');
    h.respuestas = [exito(RECIBO, { repetida: true })];
    expect(await llamar(QR)).toMatchObject({ estado: 'confirmado' });
    expect(await pedido()).not.toHaveProperty('confirmacionIncierta');
  });
  it('un `cat_` del carrito web incierto tampoco: `reemplaza` desde el chat no lo cierra; sin la marca, sí', async () => {
    const cat = `cat_${'a1'.repeat(12)}`;
    const ref = db.doc(`tenants/${T}/pedidos/${cat}`);
    const delCarrito = async () => {
      await sembrar();
      await ref.set({ ...(await pedido()), origen: 'catalogo-web', conversacionId: 'wa_59170000009' });
    };
    const desdeElChat = (referencia: string) => Q.crearPedidoWa({
      tenantId: T, ficha: { modulos: ['productos', 'pedidos'] } as never, referencia, reemplaza: cat, telefono: '59170000009',
      montoQr: 10, lineas: [{ externa: true, id: 'sku-9', nombre: 'Otro', cantidad: 1, precioCentavos: 1000, moneda: 'BOB' }],
      entrega: 'retiro', facturacion: null,
    });
    await delCarrito();
    h.respuestas = [new Error('red')];
    await rechazo(llamar({ pedidoId: cat, ...QR }));
    expect((await ref.get()).get('confirmacionIncierta')).toBe(true);
    expect(await desdeElChat('R2')).toMatchObject({ resultado: 'creado' });
    expect((await ref.get()).get('estado')).toBe('recibido');
    expect(await Q.reemplazarPedidoCatalogo(T, cat, '59170000009', 'wa_R2')).toBe(false);
    await delCarrito();
    expect(await desdeElChat('R3')).toMatchObject({ resultado: 'creado' });
    expect((await ref.get()).get('estado')).toBe('reemplazado');
  });
  it('control: sin la marca, el pedido sí se reemplaza', async () => {
    await sembrar();
    expect(await Q.cerrarPedidoWa(T, 'R1', 'reemplazado')).toBe(true);
  });
  it('NIEGA: 429, 503, 400, 401, red, un 409 ilegible u otro de inventario conservan la marca', async () => {
    for (const r of [json(429, ''), json(400, ''), json(401, ''), new Error('red'),
      json(409, 'no es json'), json(409, { error: 'otra-cosa' }), parecida409({ vistasHasta: 'x' })]) {
      await dejarIncierto(); h.respuestas = [r as never];
      await rechazo(llamar(QR));
      expect((await pedido())['confirmacionIncierta'], JSON.stringify(r)).toBe(true);
    }
  });
  it('un 409 legible que solo responde sin registro la borra', async () => {
    for (const r of [stock409, parecida409(), precio409, json(409, { error: 'venta-no-unible', motivo: 'anulada' }), json(409, { error: 'pedido-anulado' })]) {
      await dejarIncierto(); h.respuestas = [r];
      await rechazo(llamar(QR));
      expect(await pedido(), r.cuerpo).not.toHaveProperty('confirmacionIncierta');
    }
  });
  it('`moneda-no-admitida` y `sin_cotizacion` también la borran: prueban que no estaba registrado', async () => {
    for (const r of [json(400, { ok: false, error: 'moneda-no-admitida' }), json(503, { ok: false, error: 'sin_cotizacion' })]) {
      await dejarIncierto(); h.respuestas = [r];
      await rechazo(llamar(QR));
      expect(await pedido(), r.cuerpo).not.toHaveProperty('confirmacionIncierta');
    }
  });
  it('un 429 o 503 que no es `sin_cotizacion` es incierto: un intento anterior pudo llegar', async () => {
    for (const r of [json(429, ''), json(503, ''), json(503, { error: 'no_configurado' })]) {
      await sembrar(); h.respuestas = [r];
      expect(await rechazo(llamar(QR))).toMatchObject({ message: R.MENSAJES_DE_VENTA.incierto, details: { motivo: 'resultado_incierto' } });
      expect((await pedido())['confirmacionIncierta']).toBe(true);
    }
  });
  it('retomar un `confirmando` abandonado lo marca, aunque después responda 400', async () => {
    await sembrar({ pedido: { estado: 'confirmando', confirmandoPor: 'u-otro', confirmandoEn: Timestamp.fromMillis(AHORA - 3 * 60_000) } });
    h.respuestas = [json(400, '')];
    await rechazo(llamar(QR));
    expect(await pedido()).toMatchObject({ estado: 'recibido', confirmacionIncierta: true });
  });
  it('200 pero la escritura final cae: lo dice, queda `confirmando` y no se cierra', async () => {
    await sembrar();
    let n = 0;
    const caida = M.crearConfirmarPedidoExterno({
      leerSecreto: () => JSON.stringify({ [T]: { baseUrl: 'https://tienda.example.org/', firmaSecreto: 'FIRMA-DE-PRUEBA' } }),
      cuentaVigente: (async () => true) as never, http, dormir: async () => undefined, ahora: () => AHORA,
      db: () => ({
        doc: (r: string) => db.doc(r),
        runTransaction: (f: never) => ((n += 1) === 1 ? db.runTransaction(f) : Promise.reject(new Error('caida'))),
      }) as never,
    });
    const e = await rechazo((caida as unknown as { run: (r: unknown) => Promise<unknown> }).run({ data: { tenantId: T, pedidoId: 'wa_R1', ...QR }, auth, rawRequest: {} }));
    expect(e).toMatchObject({ code: 'unavailable', message: R.MENSAJES_DE_VENTA.inciertoAlGuardar, details: { motivo: 'resultado_incierto' } });
    expect((await pedido())['estado']).toBe('confirmando');
    expect(await Q.cerrarPedidoWa(T, 'R1', 'cancelado')).toBe(false);
  });
});

describe('14. unir, decisiones y lecturas', () => {
  it('NIEGA: `unirA` sin forma de UUID no sale', async () => {
    await sembrar();
    for (const unirA of ['v1', `${V1}x`, 'x'.repeat(36), ' ' + V1]) {
      expect((await rechazo(llamar({ ...QR, parecidas: { unirA } }))).code, unirA).toBe('invalid-argument');
    }
    expect(h.cuerpos).toEqual([]);
  });
  it('con `unirA` no viaja el cliente; con «ninguna», sí', async () => {
    await sembrar(); await llamar({ ...QR, parecidas: { unirA: V1 } });
    expect(enviado().venta).not.toHaveProperty('cliente');
    expect(JSON.stringify(enviado())).not.toContain(CELULAR);
    h.cuerpos = []; await sembrar(); await llamar({ ...QR, parecidas: { ninguna: true, vistasHasta: VISTAS } });
    expect(enviado().venta!['cliente']).toBeDefined();
  });
  it('guarda lo que decidió la persona, sin datos personales', async () => {
    await sembrar(); await llamar({ formaPago: 'efectivo', preciosAceptados: true, parecidas: { ninguna: true, vistasHasta: VISTAS } });
    expect((await pedido())['decisionesDeVenta']).toEqual({ formaPago: 'efectivo', preciosAceptados: true, ninguna: true });
    await sembrar(); await llamar({ ...QR, parecidas: { unirA: V1 } });
    expect((await pedido())['decisionesDeVenta']).toEqual({ formaPago: 'qr' });
    await sembrar({ bandera: false }); await llamar();
    expect(await pedido()).not.toHaveProperty('decisionesDeVenta');
  });
  it('un 409 que no es JSON es `respuesta_ilegible` y no guarda rechazo', async () => {
    for (const cuerpo of ['<html>', '', '[]', '{"error":"stock-insuficiente",']) {
      await sembrar(); h.respuestas = [json(409, cuerpo)];
      expect((await rechazo(llamar(QR))).details, cuerpo).toEqual({ motivo: 'respuesta_ilegible' });
      await sigueRecibido();
    }
  });
  it('NIEGA: `vistasHasta` con zona distinta de UTC, del navegador o de NovuTienda', async () => {
    await sembrar();
    const otra = '2026-12-29T11:00:00-04:00';
    expect((await rechazo(llamar({ ...QR, parecidas: { ninguna: true, vistasHasta: otra } }))).code).toBe('invalid-argument');
    expect(h.cuerpos).toEqual([]);
    h.respuestas = [parecida409({ vistasHasta: otra })];
    expect((await rechazo(llamar(QR))).details).toEqual({ motivo: 'respuesta_ilegible' });
  });
  it('NIEGA: un `listaCentavos` inválido hace ilegible la respuesta', async () => {
    for (const listaCentavos of [-1, 1.5, '100', undefined, {}]) {
      await sembrar(); h.respuestas = [json(409, { error: 'precio-fuera-de-rango', lineas: [{ productoId: 'sku-1', enviadoCentavos: 1, listaCentavos }] })];
      expect((await rechazo(llamar(QR))).details, String(listaCentavos)).toEqual({ motivo: 'respuesta_ilegible' });
    }
  });
});

describe('15. lectura acotada de la respuesta', () => {
  const PARTE = 4096;
  const destino = { url: 'https://tienda.example.org/x', urlAnular: 'https://tienda.example.org/y', firmaSecreto: 'FIRMA-DE-PRUEBA' };
  async function leer(estado: number, leerCuerpos: boolean) {
    let partes = 0; let cancelado = false;
    /** Un cuerpo nuevo por intento (429 y 503 se reintentan); `partes` cuenta las del último. */
    const flujo = () => {
      partes = 0;
      return new ReadableStream<Uint8Array>({
        pull(c) { partes += 1; if (partes > 100) c.close(); else c.enqueue(new Uint8Array(PARTE).fill(97)); },
        cancel() { cancelado = true; },
      }, { highWaterMark: 0 });
    };
    const r = await M.llamarANovuTienda(destino, '{}', {
      http: (async () => new Response(flujo(), { status: estado })) as unknown as typeof fetch, dormir: async () => undefined, ahora: () => AHORA,
    }, { leerCuerpos });
    return { crudo: (r as { crudo?: string }).crudo ?? '', partes, cancelado };
  }
  it('con `venta` corta a 16 KB y suelta el resto, en 200, 400, 409 y 503', async () => {
    for (const estado of [200, 400, 409]) {
      const r = await leer(estado, true);
      expect(r.crudo.length, String(estado)).toBe(16 * 1024);
      expect(r.partes).toBe(4); expect(r.cancelado).toBe(true);
    }
    expect((await leer(503, true)).crudo.length).toBe(16 * 1024);
  });
  it('sin `venta` el 409 se lee como antes (entero y luego cortado)', async () => {
    expect((await leer(409, false)).partes).toBeGreaterThan(100);
  });
});
