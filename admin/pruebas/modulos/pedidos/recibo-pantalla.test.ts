// @vitest-environment jsdom
/**
 * RECIBO POR PEDIDO, LA PANTALLA: monta la `Pedidos` real con Firestore y las callables sustituidos (sin red ni
 * emulador). Lo que se niega: que sin la bandera cambie algo, que haya una forma de pago marcada de antemano, que la
 * pantalla mande precios, que decida «parecidas» o precios por la persona y que las respuestas se pierdan o se crucen.
 * Los tipos DOM se declaran mínimos porque `admin/tsconfig.json` no trae `lib: dom`.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  datosDeConfirmacion, ESTADO_DE_VENTA_INICIAL, TEXTO_CONFIRMACION_INCIERTA, estadoTrasError, montoEnCentavos, textoDeAnulacionConRecibo, textoDelRecibo,
  TEXTO_ANULAR_CON_RECIBO, TEXTO_ANULAR_UNIDO,
} from '../../../web/src/modulos/pedidos/recibo';
import { Pedidos } from '../../../web/src/modulos/pedidos/Pedidos';

type Oyente = (s: unknown) => void;
const m = vi.hoisted(() => ({
  oyentes: new Map<string, (s: unknown) => void>(),
  llamadas: [] as Array<{ nombre: string; datos: Record<string, unknown> }>,
  resultados: [] as Array<unknown>,
}));

vi.mock('../../../web/src/core/lib/firebase', () => ({ db: {}, funciones: {} }));
vi.mock('../../../web/src/core/lib/contexto', () => ({ useSesion: () => ({ permisos: {} }) }));
vi.mock('../../../web/src/core/lib/sesion', () => ({ rolEn: () => 'admin' }));
vi.mock('../../../web/src/central/componentes/Pista', () => ({ Pista: () => null }));
vi.mock('../../../web/node_modules/react-router-dom', () => ({ useParams: () => ({ tenantId: 'comercio-uno' }) }));
vi.mock('firebase/firestore', async (original) => {
  const ruta = (...p: unknown[]) => ({ ruta: p.slice(1).join('/') });
  return {
    ...await original<Record<string, unknown>>(),
    collection: ruta, doc: ruta, query: (c: unknown) => c, orderBy: () => null, limit: () => null,
    getDoc: async () => ({ exists: () => false }),
    onSnapshot: (r: { ruta: string }, ok: Oyente) => { m.oyentes.set(r.ruta, ok); return () => { m.oyentes.delete(r.ruta); }; },
  };
});
vi.mock('firebase/functions', async (original) => ({
  ...await original<Record<string, unknown>>(),
  httpsCallable: (_f: unknown, nombre: string) => async (datos: Record<string, unknown>) => {
    m.llamadas.push({ nombre, datos });
    const r = m.resultados.shift();
    if (r instanceof Promise) await r;
    else if (r) throw r;
    return { data: {} };
  },
}));

interface El {
  textContent: string | null; checked?: boolean; disabled?: boolean; click(): void;
  querySelectorAll(s: string): ArrayLike<El>; innerHTML: string;
}
const g = globalThis as unknown as {
  document: { body: El; getElementById(id: string): El | null }; IS_REACT_ACT_ENVIRONMENT?: boolean;
  window: { confirm: (t: string) => boolean };
};
const desdeWeb = createRequire(join(dirname(fileURLToPath(import.meta.url)), '../../../web/package.json'));
const { createElement, act } = desdeWeb('react') as {
  createElement: (c: unknown, p?: unknown) => unknown; act: (f: () => unknown) => Promise<void>;
};
const { createRoot } = desdeWeb('react-dom/client') as { createRoot: (el: unknown) => { render(e: unknown): void; unmount(): void } };

let raiz: { render(e: unknown): void; unmount(): void };
const linea = (id: string) => ({ id, nombre: `Producto ${id}`, cantidad: 2, precio: 75.25, precioCentavos: 7_525, moneda: 'BOB', externa: true });
const base = (id: string, o: Record<string, unknown> = {}) => (
  { id, catalogo: 'externo', estado: 'recibido', moneda: 'BOB', total: 150.5, items: [linea('sku-1')], ...o });
const texto = () => g.document.body.textContent ?? '';
const todos = (s: string) => Array.from(g.document.body.querySelectorAll(s));
const botones = (t: string) => todos('button').filter((b) => b.textContent === t);
const radios = () => todos('input[type="radio"]');
const pulsar = (el: El) => act(async () => { el.click(); });

const pedidos = (lista: Array<Record<string, unknown>>) => act(async () => {
  m.oyentes.get('tenants/comercio-uno/pedidos')!({ docs: lista.map(({ id, ...d }) => ({ id, data: () => d })) });
});
const bandera = (valor: unknown) => act(async () => {
  m.oyentes.get('tenants/comercio-uno/config/pedidos')!({ data: () => (valor === undefined ? {} : { ventaANovuTienda: valor }) });
});
async function montar(valor: unknown, lista = [base('wa_A')]) {
  await pedidos(lista);
  await bandera(valor);
}

const parecida = (vistasHasta: string, ids: string[], total: number) => ({
  code: 'functions/failed-precondition', message: 'NovuTienda encontró ventas de caja parecidas.',
  details: {
    motivo: 'venta_parecida', vistasHasta, totalParecidas: total,
    parecidas: ids.map((v) => ({
      ventaId: v, numero: `C-${v}`, fecha: '2026-12-28T10:00:00Z', moneda: 'BOB', totalCentavos: 15_050, exacta: true, mismoTelefono: true,
      items: [{ nombre: 'Producto uno', cantidad: 2 }], totalItems: 1,
    })),
  },
});
const precio = {
  code: 'functions/failed-precondition', message: 'Hay precios del pedido muy distintos a los de lista.',
  details: {
    motivo: 'precio_fuera_de_rango', lineas: [
      { productoId: 'a', nombre: 'Mesa', enviadoCentavos: 100, listaCentavos: 505 },
      { productoId: 'b', nombre: 'Silla', enviadoCentavos: 200, listaCentavos: null },
    ],
  },
};

beforeEach(async () => {
  g.IS_REACT_ACT_ENVIRONMENT = true;
  m.oyentes.clear(); m.llamadas = []; m.resultados = [];
  g.document.body.innerHTML = '<div id="raiz"></div>';
  raiz = createRoot(g.document.getElementById('raiz'));
  await act(async () => { raiz.render(createElement(Pedidos)); });
});
afterEach(async () => { await act(async () => { raiz.unmount(); }); });

describe('1. sin la bandera la pantalla es la de hoy', () => {
  for (const [rotulo, valor] of [['ausente', undefined], ['false', false], ['texto', 'true'], ['1', 1]] as const) {
    it(`${rotulo}: un botón «Confirmar», sin formas de pago; se envía {tenantId, pedidoId}`, async () => {
      await montar(valor);
      expect(radios()).toHaveLength(0);
      expect(texto()).not.toMatch(/recibo|Forma de pago/i);
      await pulsar(botones('Confirmar')[0]!);
      expect(m.llamadas).toEqual([{ nombre: 'confirmarPedidoExterno', datos: { tenantId: 'comercio-uno', pedidoId: 'wa_A' } }]);
    });
  }
});

describe('2 y 3. forma de pago', () => {
  it('NIEGA: ninguna marcada y «Confirmar» deshabilitado hasta elegir; solo viaja la elegida', async () => {
    await montar(true);
    expect(radios()).toHaveLength(3);
    expect(radios().some((r) => r.checked)).toBe(false);
    expect(botones('Confirmar')[0]!.disabled).toBe(true);
    await pulsar(botones('Confirmar')[0]!);
    expect(m.llamadas).toEqual([]);
    await pulsar(radios()[2]!);
    await pulsar(botones('Confirmar')[0]!);
    expect(m.llamadas[0]!.datos).toEqual({ tenantId: 'comercio-uno', pedidoId: 'wa_A', formaPago: 'efectivo' });
  });
  it('dice que el envío no se suma y que el recibo no prueba el pago', async () => {
    await montar(true);
    expect(texto()).toContain('el envío no está incluido');
    expect(texto()).toContain('Total de productos: 150.50 BOB');
    expect(texto()).toContain('no prueba que el dinero haya entrado');
  });
});

describe('5, 6, 7 y 11. las preguntas', () => {
  it('parecidas: muestra la lista y el total; «ninguna» devuelve el ÚLTIMO vistasHasta, también tras aceptar precios', async () => {
    await montar(true);
    m.resultados = [parecida('2026-12-29T10:00:00Z', ['v1', 'v2', 'v3'], 5), parecida('2026-12-29T11:00:00.000001Z', ['v9'], 1), precio];
    await pulsar(radios()[0]!);
    await pulsar(botones('Confirmar')[0]!);
    expect(texto()).toContain('se muestran 3 de 5');
    expect(botones('Unir a esta venta')).toHaveLength(3);
    expect(botones('Confirmar')).toHaveLength(0);
    expect(m.llamadas).toHaveLength(1); // nunca se decide sola
    await pulsar(botones('Ninguna es esta compra')[0]!);
    expect(m.llamadas[1]!.datos['parecidas']).toEqual({ ninguna: true, vistasHasta: '2026-12-29T10:00:00Z' });
    expect(texto()).toContain('se muestran 1 de 1'); // el 409 nuevo reemplaza la lista y vuelve a preguntar
    expect(botones('Unir a esta venta')).toHaveLength(1);
    await pulsar(botones('Ninguna es esta compra')[0]!);
    expect(m.llamadas[2]!.datos['parecidas']).toEqual({ ninguna: true, vistasHasta: '2026-12-29T11:00:00.000001Z' });
    // Precio: por producto, enviado y de lista; nada sale hasta que la persona acepta.
    expect(texto()).toContain('precio del pedido: 1.00 BOB · precio de lista: 5.05 BOB');
    expect(texto()).toContain('precio del pedido: 2.00 BOB · sin precio de lista');
    expect(m.llamadas).toHaveLength(3);
    await pulsar(botones('Aceptar estos precios y confirmar')[0]!);
    expect(m.llamadas[3]!.datos).toEqual({
      tenantId: 'comercio-uno', pedidoId: 'wa_A', formaPago: 'qr', preciosAceptados: true,
      parecidas: { ninguna: true, vistasHasta: '2026-12-29T11:00:00.000001Z' },
    });
  });
  it('«No confirmar» ante los precios no envía nada', async () => {
    await montar(true);
    m.resultados = [precio];
    await pulsar(radios()[0]!);
    await pulsar(botones('Confirmar')[0]!);
    await pulsar(botones('No confirmar')[0]!);
    expect(m.llamadas).toHaveLength(1);
    await pulsar(botones('Confirmar')[0]!);
    expect(m.llamadas[1]!.datos).not.toHaveProperty('preciosAceptados');
  });
  it('unir: viaja la venta elegida; si no es unible, lo explica y deja volver a elegir', async () => {
    await montar(true);
    m.resultados = [parecida('2026-12-29T10:00:00Z', ['v1', 'v2'], 2),
      { code: 'functions/failed-precondition', message: 'Esa venta fue anulada. Elija de nuevo.', details: { motivo: 'venta_no_unible' } }];
    await pulsar(radios()[1]!);
    await pulsar(botones('Confirmar')[0]!);
    await pulsar(botones('Unir a esta venta')[1]!);
    expect(m.llamadas[1]!.datos['parecidas']).toEqual({ unirA: 'v2' });
    expect(texto()).toContain('Esa venta fue anulada');
    expect(botones('Unir a esta venta')).toHaveLength(2);
    await pulsar(botones('Ninguna es esta compra')[0]!);
    expect(m.llamadas[2]!.datos['parecidas']).toEqual({ ninguna: true, vistasHasta: '2026-12-29T10:00:00Z' });
  });
  it('la fila que pasa por «Confirmando…» no pierde la pregunta, y otro pedido no arrastra respuestas', async () => {
    await montar(true, [base('wa_A'), base('wa_B')]);
    m.resultados = [parecida('2026-12-29T10:00:00Z', ['v1'], 1)];
    await pulsar(radios()[0]!);
    await pulsar(botones('Confirmar')[0]!);
    await pedidos([base('wa_A', { estado: 'confirmando' }), base('wa_B')]);
    expect(botones('Unir a esta venta')).toHaveLength(0);
    await pedidos([base('wa_A'), base('wa_B')]);
    expect(botones('Unir a esta venta')).toHaveLength(1);
    expect(radios()[0]!.checked).toBe(true);
    expect(radios().slice(3).some((r) => r.checked)).toBe(false); // wa_B en blanco
    await pulsar(radios()[4]!);
    await pulsar(botones('Confirmar')[0]!);
    expect(m.llamadas[1]!.datos).toEqual({ tenantId: 'comercio-uno', pedidoId: 'wa_B', formaPago: 'transferencia' });
  });
  it('moneda no admitida: no ofrece reintentar; sin cotización o sin respuesta, sí', async () => {
    await montar(true);
    m.resultados = [{ code: 'functions/unavailable', message: 'Sin cotización.', details: { motivo: 'sin_cotizacion' } },
      { code: 'functions/failed-precondition', message: 'Moneda no admitida.', details: { motivo: 'moneda_no_admitida' } }];
    await pulsar(radios()[0]!);
    await pulsar(botones('Confirmar')[0]!);
    await pulsar(botones('Confirmar')[0]!);
    expect(botones('Confirmar')).toHaveLength(0);
    expect(texto()).toContain('Moneda no admitida.');
  });
});

describe('8. el navegador tampoco dice «falló» si no hubo respuesta', () => {
  it('tiempo agotado hacia la Function: resultado incierto y se conservan las respuestas', () => {
    const previo = { ...ESTADO_DE_VENTA_INICIAL, formaPago: 'qr' as const, preciosAceptados: true };
    const s = estadoTrasError(previo, { code: 'functions/deadline-exceeded', message: 'deadline-exceeded' });
    expect(s.mensaje).toContain('No se sabe si NovuTienda recibió la confirmación');
    expect(datosDeConfirmacion('t', 'p', s)).toEqual({ tenantId: 't', pedidoId: 'p', formaPago: 'qr', preciosAceptados: true });
    expect(datosDeConfirmacion('t', 'p', ESTADO_DE_VENTA_INICIAL)).toBeNull();
  });
});

describe('9, 10 y 14. recibo y anulación', () => {
  const recibo = { numero: 'R-12', ventaId: 'v', unido: false, formaPago: 'mixto', moneda: 'BOB', totalCentavos: 15_005 };
  it('muestra el recibo, la falta de recibo o que no se pudo leer; un pedido sin esos datos no cambia', () => {
    expect(textoDelRecibo({ estado: 'confirmado', recibo })).toBe('Recibo R-12 · 150.05 BOB · Mixto');
    expect(textoDelRecibo({ estado: 'confirmado', motivoSinRecibo: 'modulo-apagado' })).toContain('Sin recibo');
    expect(textoDelRecibo({ estado: 'confirmado', motivoSinRecibo: 'respuesta-no-legible' })).toContain('No se pudo leer');
    for (const p of [{ estado: 'confirmado' }, { estado: 'recibido', recibo }]) expect(textoDelRecibo(p)).toBeNull();
    expect(montoEnCentavos(5, 'ARS')).toBe('0.05 ARS');
    expect(montoEnCentavos(1.5, 'ARS')).toBe('—');
  });
  it('el texto de anular: unido no toca stock ni caja; propio devuelve stock y anula el recibo', async () => {
    expect(textoDeAnulacionConRecibo({ recibo: { ...recibo, unido: true } })).toBe(TEXTO_ANULAR_UNIDO);
    expect(TEXTO_ANULAR_UNIDO).toContain('ni el stock ni la venta de caja cambian');
    expect(textoDeAnulacionConRecibo({ recibo })).toBe(TEXTO_ANULAR_CON_RECIBO);
    expect(textoDeAnulacionConRecibo({})).toBeNull();
    const preguntado: string[] = [];
    g.window.confirm = (t) => { preguntado.push(t); return false; };
    await montar(true, [base('wa_A', { estado: 'confirmado', recibo: { ...recibo, unido: true } }), base('wa_B', { estado: 'confirmado' })]);
    await pulsar(botones('Anular pedido')[0]!);
    await pulsar(botones('Anular pedido')[1]!);
    expect(preguntado[0]).toBe(TEXTO_ANULAR_UNIDO);
    expect(preguntado[1]).toContain('NovuTienda devolverá el stock a la tienda');
    expect(preguntado[1]).not.toContain('recibo');
    expect(m.llamadas).toEqual([]);
  });
  it('NIEGA: ningún texto afirma que el dinero entró', async () => {
    const { readFileSync } = await import('node:fs');
    const carpeta = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    for (const f of ['web/src/modulos/pedidos/recibo.ts', 'web/src/modulos/pedidos/ConfirmarConRecibo.tsx', 'functions/src/modulos/pedidos/recibo.ts']) {
      expect(readFileSync(join(carpeta, f), 'utf8')).not.toMatch(/pago acreditado|pago verificado|recibimos (su|tu) pago/i);
    }
  });
});

/** jsdom: lo que hace falta del elemento con foco y de los atributos, sin `lib: dom`. */
const atributo = (e: El, n: string) => (e as unknown as { getAttribute(n: string): string | null }).getAttribute(n);
const conFoco = () => (g.document as unknown as { activeElement: El }).activeElement;
const hace = (ms: number) => { const en = Date.now() - ms; return { toMillis: () => en }; };

describe('3. un `confirmando` abandonado', () => {
  it('con la bandera, el botón aparece al cumplirse los 2 minutos, sin recargar', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      await montar(true, [base('wa_A', { estado: 'confirmando', confirmandoEn: hace(60_000) })]);
      expect(botones('Confirmar')).toHaveLength(0);
      await act(async () => { vi.advanceTimersByTime(61_000); });
      expect(botones('Confirmar')).toHaveLength(1);
      expect(radios()).toHaveLength(3);
    } finally { vi.useRealTimers(); }
  });
  it('NIEGA: sin la bandera no aparece, por viejo que sea', async () => {
    await montar(false, [base('wa_A', { estado: 'confirmando', confirmandoEn: hace(3_600_000) })]);
    expect(botones('Confirmar')).toHaveLength(0);
    expect(texto()).toContain('Confirmando…');
  });
  it('el mensaje se sigue viendo mientras el pedido está «Confirmando…»', async () => {
    await montar(true);
    m.resultados = [{ code: 'functions/unavailable', message: 'Espere dos minutos.', details: { motivo: 'resultado_incierto' } }];
    await pulsar(radios()[0]!);
    await pulsar(botones('Confirmar')[0]!);
    await pedidos([base('wa_A', { estado: 'confirmando', confirmandoEn: hace(1_000) })]);
    expect(radios()).toHaveLength(0);
    expect(texto()).toContain('Espere dos minutos.');
  });
  it('la marca guardada en el pedido se avisa al recargar; sin la bandera, no', async () => {
    await montar(true, [base('wa_A', { confirmacionIncierta: true })]);
    expect(texto()).toContain(TEXTO_CONFIRMACION_INCIERTA);
    await bandera(false);
    expect(texto()).not.toContain(TEXTO_CONFIRMACION_INCIERTA);
  });
});

describe('4 y 9. la decisión conservada y la accesibilidad', () => {
  it('muestra a qué recibo se unirá, o «ninguna», con «Cambiar»', async () => {
    await montar(true);
    m.resultados = [parecida('2026-12-29T10:00:00Z', ['v1', 'v2'], 2), precio, precio];
    await pulsar(radios()[0]!);
    await pulsar(botones('Confirmar')[0]!);
    await pulsar(botones('Unir a esta venta')[1]!);
    expect(texto()).toContain('Se unirá al recibo C-v2.');
    await pulsar(botones('Cambiar')[0]!);
    expect(m.llamadas).toHaveLength(2); // cambiar no envía
    expect(texto()).not.toContain('Se unirá al recibo');
    await pulsar(botones('Ninguna es esta compra')[0]!);
    expect(m.llamadas[2]!.datos['parecidas']).toEqual({ ninguna: true, vistasHasta: '2026-12-29T10:00:00Z' });
    expect(texto()).toContain('Ninguna de las ventas mostradas es esta compra.');
    expect(botones('Cambiar')).toHaveLength(1);
  });
  it('dice por qué está deshabilitado, nombra cada recibo y lleva el foco a la pregunta', async () => {
    await montar(true);
    expect(texto()).toContain('Elija una forma de pago para confirmar.');
    expect(atributo(botones('Confirmar')[0]!, 'aria-describedby')).toBe('falta-forma-de-pago-wa_A');
    m.resultados = [parecida('2026-12-29T10:00:00Z', ['v1'], 1)];
    await pulsar(radios()[0]!);
    expect(texto()).not.toContain('Elija una forma de pago para confirmar.');
    await pulsar(botones('Confirmar')[0]!);
    expect(atributo(botones('Unir a esta venta')[0]!, 'aria-label')).toBe('Unir a esta venta: recibo C-v1');
    expect(atributo(conFoco(), 'aria-label')).toBe('Ventas de caja parecidas');
  });
  it('una venta marcada `sinUnir` se ve, sin botón para unirla', async () => {
    await montar(true);
    const r = parecida('2026-12-29T10:00:00Z', ['v1', 'v2'], 2);
    (r.details.parecidas[0] as Record<string, unknown>)['sinUnir'] = true;
    m.resultados = [r];
    await pulsar(radios()[0]!);
    await pulsar(botones('Confirmar')[0]!);
    expect(texto()).toContain('C-v1');
    expect(botones('Unir a esta venta')).toHaveLength(1);
    expect(atributo(botones('Unir a esta venta')[0]!, 'aria-label')).toBe('Unir a esta venta: recibo C-v2');
  });
  it('mientras envía, los botones quedan bloqueados: un segundo toque no llama', async () => {
    await montar(true);
    let soltar = () => undefined as void;
    m.resultados = [parecida('2026-12-29T10:00:00Z', ['v1'], 1), new Promise<void>((ok) => { soltar = () => ok(); })];
    await pulsar(radios()[0]!);
    await pulsar(botones('Confirmar')[0]!);
    await pulsar(botones('Ninguna es esta compra')[0]!);
    for (const b of [...botones('Ninguna es esta compra'), ...botones('Unir a esta venta')]) expect(b.disabled).toBe(true);
    await pulsar(botones('Ninguna es esta compra')[0]!);
    await pulsar(botones('Unir a esta venta')[0]!);
    expect(m.llamadas).toHaveLength(2);
    await act(async () => { soltar(); });
  });
});
