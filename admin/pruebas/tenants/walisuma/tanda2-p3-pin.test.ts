/**
 * WALISUMA, TANDA 2, P3 (19/12/2026): el pin de GPS sirve como dirección de entrega, y «¿Dónde pago?» pide el QR. Decisión de Andres (botón, 19/12/2026): opción por comercio,
 * encendida solo en Walisuma (`opcionesComunes.entrega.pinReemplazaDireccion`). Sin la opción la conducta es la de siempre. Mensajes por conversación: 0 más (el QR reemplaza la
 * petición de la dirección). Avisos: los de siempre (un envío bajo Bs 500 avisa UNA vez para cotizar el envío). Jamás «pago acreditado» ni «pago verificado».
 * Se prueba NEGANDO: con el QR abierto no se repite, el recojo sigue igual, sin la opción no hay QR, y «¿Dónde pago?» con la entrega incompleta no lo emite.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';
import type { Mundo } from '../../lib/n8n-de-mentira';
import { ANA, hablar, crear, mTexto, modelo, panelOk, textos } from './mundo';
import { configBaseDeLosDatos } from './datos-del-comercio';

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const DOPP = { id: 'dopp-kit-walnut', nombre: 'Dopp kit Walnut', descripcion: 'Neceser de cuero.', area: 'Accesorios · Dopp kits', precio: 325, moneda: 'BOB', activo: true };
const panel = () => panelOk({ catalogo: [{ ...DOPP }] });
const PIN = { type: 'location', location: { latitude: -17.78, longitude: -63.18, name: 'Casa', address: 'Equipetrol' } };
const ENVIO_SCZ = { modo: 'Envío en Santa Cruz', ciudad: 'Santa Cruz', nombre: 'Carla Ficticia Rojas', telefono: '70000001' };
const hayQr = (t: ReturnType<typeof hablar>) => t.mensajes.some((x) => x.tipo === 'image');
const cuerpo = (t: ReturnType<typeof hablar>) => textos(t).join(' ');
const sinPagoAcreditado = (t: ReturnType<typeof hablar>) => expect(cuerpo(t)).not.toMatch(/pago (acreditado|verificado)|recibimos (tu|su) pago/i);
const OPCIONES_APAGADAS = JSON.stringify({ ...JSON.parse(configBaseDeLosDatos()['opcionesComunes']!), entrega: { pinReemplazaDireccion: false } });
const OPCIONES_SIN_CLAVE = (() => { const o = JSON.parse(configBaseDeLosDatos()['opcionesComunes']!); delete o.entrega; return JSON.stringify(o); })();

/** El modelo contesta lo que diga `resp` (se puede cambiar entre turnos). */
function mundo(base?: Record<string, unknown>): { m: Mundo; di: (r: J) => void } {
  let resp: J = modelo('Con gusto.');
  const m = crear({ panel: panel(), modeloDice: () => resp, ...(base ? { base } : {}) });
  return { m, di: (r) => { resp = r; } };
}
const PIDE = { lineas: [{ id: 'dopp-kit-walnut', cantidad: 1 }] };

describe('Walisuma P3: el pin cuenta como dirección (con la opción encendida)', () => {
  it('el dato de Walisuma enciende la opción', () => {
    expect(JSON.parse(configBaseDeLosDatos()['opcionesComunes']!).entrega).toEqual({ pinReemplazaDireccion: true });
  });
  it('GUION: Dopp kit Walnut Bs 325, envío a Santa Cruz, pin y datos → el QR sale en el turno en que llegan los datos; 1 solo aviso, con el GPS', () => {
    const { m, di } = mundo();
    di(modelo('Con gusto, el Dopp kit Walnut.', { ...PIDE, entrega: {} }));
    const t0 = hablar(m, ANA, mTexto('Quiero el Dopp kit Walnut'));
    expect(hayQr(t0)).toBe(false);
    const t1 = hablar(m, ANA, PIN); // el pin llega antes que el resto: aún no hay QR
    expect(hayQr(t1)).toBe(false);
    di(modelo('Gracias.', { ...PIDE, entrega: ENVIO_SCZ })); // sin dirección escrita: el pin la reemplaza
    const t2 = hablar(m, ANA, mTexto('Envío a Santa Cruz, soy Carla Ficticia Rojas, mi celular 70000001'));
    expect(hayQr(t2)).toBe(true);
    expect(t2.mensajes.some((x) => (x.payload['interactive'] as J | undefined)?.type === 'location_request_message')).toBe(false);
    expect(t2.avisos).toHaveLength(1);
    expect(JSON.stringify(t2.avisos[0]?.payload)).toMatch(/-17\.78|maps|ubicaci/i);
    const qr = t2.llamadas.ingesta.find((x: J) => x['evento'] === 'qr_enviado') as J;
    expect(qr['monto']).toBe(325);
    expect(qr['entrega']['ubicacion']).toEqual({ lat: -17.78, lng: -63.18 });
    sinPagoAcreditado(t2);
  });
  it('el pin como ÚLTIMO dato: completa la entrega y el QR sale sin pedir «pagar»', () => {
    const { m, di } = mundo();
    di(modelo('Con gusto.', { ...PIDE, entrega: ENVIO_SCZ }));
    const t1 = hablar(m, ANA, mTexto('Dopp kit Walnut, envío a Santa Cruz, Carla Ficticia Rojas, 70000001'));
    expect(hayQr(t1)).toBe(false); // falta el pin (la dirección o el pin)
    const t2 = hablar(m, ANA, PIN);
    expect(hayQr(t2)).toBe(true);
    expect(t2.registro.map((r) => r.nodo)).not.toContain('Conversar con el modelo');
    expect(t2.avisos).toHaveLength(1);
    sinPagoAcreditado(t2);
  });
  it('«¿Dónde pago?» con la entrega completa (pin incluido) y sin QR abierto → sale el QR', () => {
    const { m, di } = mundo();
    di(modelo('Con gusto.', { ...PIDE, entrega: ENVIO_SCZ }));
    hablar(m, ANA, PIN);
    // «Todavía no quiero pagar»: la entrega queda completa pero el QR «solo» no sale (el cliente lo frenó). La pregunta por el lugar del pago, sí lo pide.
    const t0 = hablar(m, ANA, mTexto('Dopp kit Walnut para Santa Cruz, todavía no quiero pagar'));
    expect(hayQr(t0)).toBe(false);
    const t = hablar(m, ANA, mTexto('¿Dónde pago?'));
    expect(hayQr(t)).toBe(true);
    expect(t.avisos).toHaveLength(1);
    sinPagoAcreditado(t);
  });
  it('NEGADO: con el QR ya abierto, «¿Dónde pago?» no lo repite (qr_pendiente)', () => {
    const { m, di } = mundo();
    di(modelo('Con gusto.', { ...PIDE, entrega: ENVIO_SCZ }));
    hablar(m, ANA, PIN);
    const t1 = hablar(m, ANA, mTexto('Dopp kit Walnut para Santa Cruz'));
    expect(hayQr(t1)).toBe(true);
    const t2 = hablar(m, ANA, mTexto('¿Dónde pago?'));
    expect(hayQr(t2)).toBe(false);
    expect(t2.llamadas.ingesta.filter((x: J) => x['evento'] === 'qr_enviado')).toHaveLength(0);
    expect(cuerpo(t2)).toMatch(/QR/);
    sinPagoAcreditado(t2);
  });
  it('NEGADO: «¿Dónde pago?» con la entrega INCOMPLETA no emite el QR', () => {
    const { m, di } = mundo();
    di(modelo('Con gusto.', { ...PIDE, entrega: { modo: 'Envío en Santa Cruz', ciudad: 'Santa Cruz' } }));
    const t = hablar(m, ANA, mTexto('¿Dónde pago? Quiero el Dopp kit Walnut para Santa Cruz'));
    expect(hayQr(t)).toBe(false);
    sinPagoAcreditado(t);
  });
  it('NEGADO: un envío CON dirección escrita y SIN pin sigue pidiendo la ubicación (no emite el QR)', () => {
    const { m, di } = mundo();
    di(modelo('Con gusto.', { ...PIDE, entrega: { ...ENVIO_SCZ, direccion: 'Av. San Martín 123, Equipetrol' } }));
    const t = hablar(m, ANA, mTexto('Dopp kit Walnut para Santa Cruz, Av. San Martín 123'));
    expect(hayQr(t)).toBe(false);
    expect((t.mensajes[0]?.payload['interactive'] as J | undefined)?.type).toBe('location_request_message');
  });
  it('NEGADO: el recojo sin pin sale como hoy (el QR sin pedir ubicación)', () => {
    const { m, di } = mundo();
    di(modelo('Con gusto.', { ...PIDE, entrega: { modo: 'Recojo en tienda', ciudad: 'La Paz', nombre: 'Carla Ficticia Rojas', telefono: '70000001' } }));
    const t = hablar(m, ANA, mTexto('Dopp kit Walnut, recojo en La Paz'));
    expect(hayQr(t)).toBe(true);
    expect(t.mensajes.some((x) => (x.payload['interactive'] as J | undefined)?.type === 'location_request_message')).toBe(false);
  });
  it('NEGADO: un pin sin pedido no emite nada (solo se agradece)', () => {
    const { m } = mundo();
    const t = hablar(m, ANA, PIN);
    expect(hayQr(t)).toBe(false);
    expect(t.mensajes).toHaveLength(1);
  });
});

describe.each([['la opción apagada', OPCIONES_APAGADAS], ['la clave ausente', OPCIONES_SIN_CLAVE]])('Walisuma P3: con %s la conducta es la de hoy', (_n, opciones) => {
  it('NEGADO: pin como último dato, sin dirección escrita → no hay QR', () => {
    const { m, di } = mundo({ opcionesComunes: opciones });
    di(modelo('Con gusto.', { ...PIDE, entrega: ENVIO_SCZ }));
    hablar(m, ANA, mTexto('Dopp kit Walnut, envío a Santa Cruz, Carla Ficticia Rojas, 70000001'));
    const t = hablar(m, ANA, PIN);
    expect(hayQr(t)).toBe(false);
  });
  it('NEGADO: «¿Dónde pago?» con la entrega completa no emite el QR por sí sola', () => {
    const { m, di } = mundo({ opcionesComunes: opciones });
    di(modelo('Con gusto.', { ...PIDE, entrega: { ...ENVIO_SCZ, direccion: 'Av. San Martín 123, Equipetrol' } }));
    hablar(m, ANA, PIN);
    const t0 = hablar(m, ANA, mTexto('Dopp kit Walnut para Santa Cruz, todavía no quiero pagar'));
    expect(hayQr(t0)).toBe(false);
    const t = hablar(m, ANA, mTexto('¿Dónde pago?'));
    expect(hayQr(t)).toBe(false);
  });
});

describe('Casa Bermejo no cambia de conducta con P3', () => {
  const leer = (r: string) => readFileSync(join(RAIZ_REPO, r), 'utf8');
  it('NEGADO: Bermejo incluye `entrega.js` y `pedido-de-venta.js`, pero no `piezas-de-venta.js` ni `motor.js`: nunca llama a `peCrearEntrega` ni a `pedCrear` (sin opción, la conducta de siempre)', () => {
    const construir = leer('Flujos/clientes/casa-bermejo/construir.mjs');
    expect(construir).toMatch(/pedidos\/entrega\.js/);
    expect(construir).not.toMatch(/venta-digital\/piezas-de-venta\.js/);
    expect(construir).not.toMatch(/venta-digital\/motor\.js/);
    for (const j of ['casa-bermejo.json', 'casa-bermejo.prueba.json']) {
      const codigo = leer(`Flujos/clientes/casa-bermejo/${j}`);
      expect(codigo.match(/(?<!function )\b(peCrearEntrega|pedCrear)\(/g) ?? [], j).toEqual([]);
      // Bermejo incluye la pieza `entrega.js` (que define la opción, apagada por omisión), pero ninguna de las dos formas que la ENCIENDEN:
      // el lector de la capa de venta y una clave `pinReemplazaDireccion` en sus opciones.
      expect(codigo, j).not.toMatch(/vdPinReemplazaDireccion/);
      // También la forma escapada dentro del JSON del flujo («\\"pinReemplazaDireccion\\":true»; observación de la revisión, ronda 1).
      expect(codigo, j).not.toMatch(/pinReemplazaDireccion\\?['"]?\s*:\s*true/);
    }
  });
  it('NEGADO: el detector de «encendida» reconoce también la forma escapada dentro de un JSON de flujo', () => {
    const detector = /pinReemplazaDireccion\\?['"]?\s*:\s*true/;
    for (const f of ['pinReemplazaDireccion: true', '"pinReemplazaDireccion":true', JSON.stringify({ code: JSON.stringify({ pinReemplazaDireccion: true }) })]) expect(f, f).toMatch(detector);
    expect('pinReemplazaDireccion: false').not.toMatch(detector);
  });
  it('NEGADO: sin `opciones` (como lo usa cualquier otro comercio), un pin NO reemplaza la dirección; con la opción apagada tampoco; encendida, sí', () => {
    const M = cargarFuente<Record<string, Fn>>(['Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/pedidos/entrega.js'], ['peCrearEntrega']);
    const norm = (t: unknown): string => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const base = { norm, frase: (k: string) => k, entregaDeFicha: (v: J) => v, paraMemoria: (t: string) => t, nombraTienda: () => true };
    const entrega = { modo: 'Envío en Santa Cruz', ciudad: 'Santa Cruz', direccion: '', nombre: 'Carla Ficticia Rojas', telefono: '70000001', ubicacion: { lat: -17.78, lng: -63.18 } };
    expect(M['peCrearEntrega']!(base).faltaEntrega(entrega)).toEqual(['faltaDireccion']);
    expect(M['peCrearEntrega']!({ ...base, opciones: () => undefined }).faltaEntrega(entrega)).toEqual(['faltaDireccion']);
    expect(M['peCrearEntrega']!({ ...base, opciones: () => ({ pinReemplazaDireccion: false }) }).faltaEntrega(entrega)).toEqual(['faltaDireccion']);
    expect(M['peCrearEntrega']!({ ...base, opciones: () => ({ pinReemplazaDireccion: 'si' }) }).faltaEntrega(entrega)).toEqual(['faltaDireccion']);
    const con = M['peCrearEntrega']!({ ...base, opciones: () => ({ pinReemplazaDireccion: true }) });
    expect(con.faltaEntrega(entrega)).toEqual([]);
    expect(con.faltaEntrega({ ...entrega, ubicacion: null })).toEqual(['faltaDireccion']); // sin pin, la dirección se pide igual
  });
});
