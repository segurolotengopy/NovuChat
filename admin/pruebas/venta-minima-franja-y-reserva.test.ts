/**
 * Dos reglas de la venta mínima (29/12/2026), corridas sobre el JSON VERSIONADO:
 *   1. FRANJA DE SOLO DELIVERY (dato `franjasSoloDelivery`): dentro de ella no se toma un pedido para recoger en el local, venga por texto, botón o carta web;
 *      se ofrece delivery o recoger desde el fin de la franja. Sin el dato, o fuera de la franja, todo como antes. 0 mensajes agregados.
 *   2. CANCELAR UNA RESERVA YA ENVIADA: se pasa con recepción (un aviso y el botón), sin afirmar que quedó cancelada. Con un borrador, se descarta como siempre.
 *
 * Reloj: lunes 05/10/2026 10:00 en La Paz (`AHORA`); cada turno puede adelantarlo.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { J } from './lib/flujo';
import type { ResultadoTurno } from './lib/n8n-de-mentira';
import {
  AHORA, AV1, CARPETA_PRUEBAS, PHONE_ID, QTACO, botonesDe, crear, entrega, estadoDe, idDeBoton, panel, texto, boton, cobrosAbiertos, verificarEnCopia, type Mundial,
} from './lib/venta-minima-mundo';

const FRANJA = '10:00-12:00';
const DATOS = JSON.parse(readFileSync(join(CARPETA_PRUEBAS, '../scripts/datos/venta-minima/qtaco.json'), 'utf8')) as J;
const PIDE_RECOJO = /desde las 12:00/;
const OFRECE_RECOGER_AHORA = /para recoger en el local\?|o recoger en el local|o para recoger\./i;

const mundo = (config: J = { franjasSoloDelivery: FRANJA }, doblesExtra: Parameters<typeof crear>[3] = {}): Mundial => crear({}, QTACO, config, doblesExtra);
const manda = (w: Mundial, m: J, avanzarMin = 0): ResultadoTurno => w.mundo.turno(entrega('59100000011', m), avanzarMin ? { avanzarMin } : {});
const EXTRAE = (w: Mundial, x: J): void => { w.estado.extraccion = { direccion: '', referencia: '', nombre: '', quiereHablar: false, ...x }; };
const DOS_TACOS = [{ producto: 'tacos de birria', cantidad: 4, forma: 'unidad', detalle: '' }];
const todo = (t: ResultadoTurno): string => t.mensajes.map((m) => m.cuerpo + ' ' + botonesDe(m).map((b) => b.title).join(' | ')).join('\n');
const tieneBoton = (t: ResultadoTurno, titulo: string): boolean => t.mensajes.some((m) => botonesDe(m).some((b) => b.title === titulo));

describe('franja de solo delivery', () => {
  it('el dato está en la configuración del comercio y llega a «Config base» de los JSON', () => {
    expect(DATOS['configBase']['franjasSoloDelivery']).toBe(FRANJA);
    const cb = QTACO.nodes.find((n) => n.name === 'Config base')!.parameters as J;
    expect((cb['assignments']['assignments'] as J[]).find((a) => a['name'] === 'franjasSoloDelivery')?.['value']).toBe(FRANJA);
  });

  it('a las 10:00, «para recoger» no se acepta: UN mensaje que ofrece delivery ahora o recoger desde las 12:00 y pide los datos', () => {
    const w = mundo();
    EXTRAE(w, { lineas: DOS_TACOS, entrega: 'recojo' });
    const t = manda(w, texto('quiero 4 tacos de birria para recoger'));
    expect(t.mensajes).toHaveLength(1);
    expect(todo(t)).toMatch(PIDE_RECOJO);
    expect(todo(t)).toContain('por delivery');
    expect(todo(t)).not.toMatch(OFRECE_RECOGER_AHORA);
    expect(tieneBoton(t, 'Recoger en el local')).toBe(false);
    expect(tieneBoton(t, 'Confirmar pedido')).toBe(false);
    expect(estadoDe(w)['entrega']['entrega']).toBe('delivery');
  });

  it('a las 11:59 sigue la franja; a las 12:00 se vuelve a ofrecer recoger, sin ninguna nota', () => {
    const antes = mundo();
    EXTRAE(antes, { lineas: DOS_TACOS });
    expect(todo(manda(antes, texto('quiero 4 tacos de birria'), 119))).toMatch(PIDE_RECOJO);
    const despues = mundo();
    EXTRAE(despues, { lineas: DOS_TACOS });
    const t = manda(despues, texto('quiero 4 tacos de birria'), 120);
    expect(tieneBoton(t, 'Recoger en el local')).toBe(true);
    expect(todo(t)).not.toMatch(PIDE_RECOJO);
  });

  it('sin el dato, a las 10:00 todo es como antes: la pregunta con los dos botones', () => {
    const w = mundo({ franjasSoloDelivery: '' });
    EXTRAE(w, { lineas: DOS_TACOS });
    const t = manda(w, texto('quiero 4 tacos de birria'));
    expect(t.mensajes).toHaveLength(1);
    expect(tieneBoton(t, 'Recoger en el local')).toBe(true);
    expect(todo(t)).not.toMatch(PIDE_RECOJO);
  });

  it('un botón «Recoger en el local» de antes de la franja no elige recojo', () => {
    const w = mundo({ franjasSoloDelivery: '10:05-12:00' });
    EXTRAE(w, { lineas: DOS_TACOS });
    const pregunta = manda(w, texto('quiero 4 tacos de birria'));
    const t = manda(w, boton(idDeBoton(pregunta, 'Recoger en el local'), 'Recoger en el local'), 10);
    expect(t.mensajes).toHaveLength(1);
    expect(todo(t)).toMatch(PIDE_RECOJO);
    expect(estadoDe(w)['entrega']['entrega']).toBe('delivery');
  });

  it('un resumen con recojo hecho antes de la franja no se confirma dentro de ella: sin QR', () => {
    const w = mundo({ franjasSoloDelivery: '10:05-12:00' });
    EXTRAE(w, { lineas: DOS_TACOS, entrega: 'recojo' });
    const resumen = manda(w, texto('quiero 4 tacos de birria para recoger'));
    const t = manda(w, boton(idDeBoton(resumen, 'Confirmar pedido'), 'Confirmar pedido'), 10);
    expect(cobrosAbiertos(w)).toHaveLength(0);
    expect(t.avisos).toHaveLength(0);
    expect(todo(t)).toMatch(PIDE_RECOJO);
  });

  it('«prefiero recoger» con el delivery a medias tampoco lo cambia', () => {
    const w = mundo();
    EXTRAE(w, { lineas: DOS_TACOS });
    manda(w, texto('quiero 4 tacos de birria'));
    const t = manda(w, texto('prefiero recoger'), 1);
    expect(t.mensajes).toHaveLength(1);
    expect(todo(t)).toMatch(PIDE_RECOJO);
    expect(todo(t)).not.toContain('cambié tu pedido a recojo');
    expect(estadoDe(w)['entrega']['entrega']).toBe('delivery');
  });

  it('la carta web con «recoger» (retiro) se convierte en delivery y lo dice', () => {
    const w = mundo();
    const t = w.mundo.turno({
      headers: { 'x-novuchat-numero': PHONE_ID, 'x-novuchat-timestamp': String(AHORA), 'x-novuchat-signature': `sha256=${'0'.repeat(64)}` },
      body: {
        tipo: 'carrito', tenantId: 'qtaco', telefono: '59100000011', accion: 'responder', pedidoId: 'p-100', conversacionId: 'c-100', ventanaAbierta: true,
        items: [{ id: 'birria3', nombre: 'Tacos de Birria (orden de 3)', cantidad: 2, subtotal: 110 }], total: 110, moneda: 'Bs', entrega: 'retiro', costoEnvio: 0,
      },
    }, { via: 'Carrito del catálogo' });
    expect(t.mensajes).toHaveLength(1);
    expect(todo(t)).toMatch(PIDE_RECOJO);
    expect(todo(t)).not.toContain('Confirmar pedido');
    expect(estadoDe(w)['entrega']['entrega']).toBe('delivery');
  });

  it('la consulta de delivery dice desde cuándo se recoge', () => {
    const t = manda(mundo(), texto('hacen delivery?'));
    expect(t.mensajes[0]!.cuerpo).toBe('Sí, hacemos delivery. Puedes recoger en el local desde las 12:00.');
  });

  it('un comercio sin recojo o sin delivery no cambia con el dato puesto', () => {
    const sinDelivery = { ...panel(), venta: { aceptaDelivery: false, aceptaRetiroEnLocal: true } };
    const w = mundo(undefined, { 'Traer configuración': () => ({ statusCode: 200, body: sinDelivery }) });
    EXTRAE(w, { lineas: DOS_TACOS });
    const t = manda(w, texto('quiero 4 tacos de birria'));
    expect(tieneBoton(t, 'Confirmar pedido')).toBe(true);
    expect(todo(t)).not.toMatch(PIDE_RECOJO);
  });

  it('los textos de la promoción del comercio no ofrecen recoger en la franja', () => {
    const c = DATOS['configBase'] as J;
    for (const clave of ['campanaPedidoMensaje', 'campanaPedidoEntrega']) {
      expect(String(c[clave]), clave).toMatch(/[Dd]esde las 12:00/);
      expect(String(c[clave]), clave).not.toContain('para recoger en el local o envío');
      expect(String(c[clave]), clave).not.toContain('o para recoger directamente');
    }
  });
});

describe('franja: una extracción vacía también lo explica', () => {
  const vacio = (w: Mundial): ResultadoTurno => { EXTRAE(w, { lineas: [] }); return manda(w, texto('mmm ya'), 10); };

  it('sin datos de entrega: el recojo de antes de la franja pasa a delivery y lo dice', () => {
    const w = mundo({ franjasSoloDelivery: '10:05-12:00' });
    EXTRAE(w, { lineas: DOS_TACOS, entrega: 'recojo' });
    manda(w, texto('quiero 4 tacos de birria para recoger'));
    const t = vacio(w);
    expect(t.mensajes).toHaveLength(1);
    expect(todo(t)).toMatch(PIDE_RECOJO);
    expect(estadoDe(w)['entrega']['entrega']).toBe('delivery');
  });

  it('con dirección y ubicación ya dadas: sale el resumen de delivery con la explicación', () => {
    const w = mundo({ franjasSoloDelivery: '10:05-12:00' });
    EXTRAE(w, { lineas: DOS_TACOS, entrega: 'delivery', direccion: 'Calle Sucre 12' });
    manda(w, texto('4 tacos de birria a Calle Sucre 12'));
    manda(w, { type: 'location', location: { latitude: -17.78, longitude: -63.18 } });
    EXTRAE(w, { lineas: [], entrega: 'recojo' });
    manda(w, texto('mejor paso a recoger'), 1);
    expect(estadoDe(w)['entrega']['entrega']).toBe('recojo');
    const t = vacio(w);
    expect(t.mensajes).toHaveLength(1);
    expect(todo(t)).toMatch(PIDE_RECOJO);
    expect(tieneBoton(t, 'Confirmar pedido')).toBe(true);
    expect(estadoDe(w)['entrega']['entrega']).toBe('delivery');
  });
});

describe('franja: el constructor rechaza un valor mal escrito', () => {
  const con = (valor: string) => verificarEnCopia((vm) => {
    const ruta = join(vm, '../../../admin/scripts/datos/venta-minima/qtaco.json');
    const d = JSON.parse(readFileSync(ruta, 'utf8')) as J;
    d['configBase']['franjasSoloDelivery'] = valor;
    writeFileSync(ruta, JSON.stringify(d));
  });
  it.each(['10-12', '10:00 a 12:00', '12:00-10:00', '10:00-12:00,', '10:00-11:00,11:00-12:00', '10:00-12:00,11:00-13:00'])('«%s» falla', (valor) => {
    const r = con(valor);
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toContain('franjasSoloDelivery');
  });
  it('dos tramos separados y bien escritos no dan ese error', () => {
    const r = con('10:00-11:00,15:00-16:00');
    expect(r.stdout + r.stderr).not.toContain('datos no válidos');
  });
});

const RESERVA = { personas: 4, fecha: '2026-10-09', hora: '20:00', zona: 'salón', nombre: 'Carlos Pérez', celebracion: '', requerimiento: '' };
const NO_AFIRMA = /cancelad[ao]|cancel[eé]\b|anulad[ao]|anul[eé]\b|borr[eé]/i;
const conReserva = (config: J = {}): { w: Mundial; resumen: ResultadoTurno } => {
  const w = mundo({ franjasSoloDelivery: '', ...config });
  manda(w, texto('quiero reservar una mesa'));
  w.estado.extraccion = { ...RESERVA };
  return { w, resumen: manda(w, texto('somos 4 el viernes a las 8 de la noche en el salón'), 1) };
};
const conRecepcion = (t: ResultadoTurno): void => {
  expect(t.mensajes).toHaveLength(1);
  expect(t.mensajes[0]!.cuerpo).toContain('Para cancelar tu reserva, toca «Escribir al local»');
  expect(t.mensajes[0]!.payload['interactive']?.type).toBe('cta_url');
  expect(t.mensajes[0]!.cuerpo).not.toMatch(NO_AFIRMA);
};

describe('cancelar una reserva ya enviada', () => {
  it('pasa con recepción: un aviso, el botón y sin decir que quedó cancelada', () => {
    const { w, resumen } = conReserva();
    manda(w, boton(idDeBoton(resumen, 'Reservar'), 'Reservar'), 1);
    const t = manda(w, texto('Cancela mi reserva'), 1);
    conRecepcion(t);
    const avisados = t.avisos.filter((a) => a.a === AV1);
    expect(avisados.length).toBeGreaterThan(0);
    expect(JSON.stringify(avisados.map((a) => a.payload))).toContain('Quiere cancelar su reserva');
  });

  it('también días después, cuando la conversación ya venció', () => {
    const t = manda(mundo({ franjasSoloDelivery: '' }), texto('quiero cancelar mi reserva'));
    conRecepcion(t);
    expect(t.avisos.length).toBeGreaterThan(0);
  });

  it('con un borrador sin enviar se descarta como siempre, sin aviso', () => {
    const { w } = conReserva();
    const t = manda(w, texto('cancela mi reserva'), 1);
    expect(t.avisos).toHaveLength(0);
    expect(t.mensajes[0]!.cuerpo).toBe('¿Qué te gustaría hacer ahora?');
    expect(estadoDe(w)['reserva']).toBeNull();
  });

  it('con un QR esperando comprobante: pasa con recepción y el pedido sigue igual', () => {
    const w = mundo({ franjasSoloDelivery: '' });
    EXTRAE(w, { lineas: DOS_TACOS, entrega: 'recojo' });
    const resumen = manda(w, texto('quiero 4 tacos de birria'));
    manda(w, boton(idDeBoton(resumen, 'Confirmar pedido'), 'Confirmar pedido'), 1);
    const t = manda(w, texto('cancela mi reserva'), 1);
    conRecepcion(t);
    expect(t.mensajes[0]!.cuerpo).toContain('Tu pedido sigue esperando el comprobante.');
    expect(estadoDe(w)['paso']).toBe('esperando_comprobante');
  });

  it('con las reservas apagadas no cambia nada: ni aviso ni texto de reserva', () => {
    const t = manda(mundo({ franjasSoloDelivery: '', reservasActivo: false }), texto('cancela mi reserva'));
    expect(t.avisos).toHaveLength(0);
    expect(todo(t)).not.toContain('Para cancelar tu reserva');
  });
});
