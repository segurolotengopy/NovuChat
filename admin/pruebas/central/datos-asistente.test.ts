/**
 * DATOS DEL ASISTENTE EN VIVO: el validador (`central/asistente/datosAsistente.ts`), sin emulador.
 *
 * Se escribe negando: lo que NO se puede guardar ni entregar. Y una positiva que sostiene la siembra: lo versionado hoy
 * de cada comercio, recortado a las claves permitidas, pasa entero.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CLAVES_EN_VIVO, MODELOS_EN_VIVO, NIEGA_IA, TOPE_JSON_POR_CLAVE, TOPE_TEXTO, datosDelAsistenteParaElFlujo, motivoDeRechazo,
} from '../../functions/src/central/asistente/datosAsistente.ts';
import * as armado from '../../../Flujos/src/core/datos/datos-del-tenant.mjs';

const leer = (ruta: string) => readFileSync(new URL(`../../../${ruta}`, import.meta.url), 'utf8');

describe('qué claves entran', () => {
  it('NEGADO: lo de cobros, lo de barreras, el canal y lo desconocido rechazan la versión entera', () => {
    for (const clave of [
      'cobroPorAliasAr', 'envioGratisDesdeBs', 'catalogo', 'qrUrl', 'captionQr', 'textoPagoSimulado', 'rotuloDemo',
      'opcionesComunes', 'identidad', 'ventaApagada', 'negativaSinRespaldo', 'frasesProhibidasVoz', 'catalogoExterno', 'ficha',
      'codigosDelPedido', 'redaccion', 'phoneNumberId', 'numeroRecepcion', 'telefonosDePrueba', 'credenciales', '__proto__', 'otra',
    ]) {
      const claves = JSON.parse(`{"textos":{"saludo":"Hola"},${JSON.stringify(clave)}:"x"}`) as unknown;
      expect(motivoDeRechazo(claves), clave).toBe('clave_no_permitida');
    }
    for (const c of armado.CLAVES_RESERVADAS) expect(CLAVES_EN_VIVO.has(c), c).toBe(false);
  });

  it('NEGADO: lo que no es un objeto con claves', () => {
    for (const malo of [undefined, null, 'x', 7, [], ['textos']]) expect(motivoDeRechazo(malo), String(malo)).toBe('forma');
    expect(motivoDeRechazo({})).toBe('vacio');
  });

  it('el modelo, solo de la lista cerrada de Claude', () => {
    expect(MODELOS_EN_VIVO).toContain('claude-haiku-5-5');
    expect(motivoDeRechazo({ modelo: 'claude-haiku-5-5' })).toBe('');
    for (const malo of ['gemini-3.5-flash-lite', 'claude-inventado', '', 5, null]) {
      expect(motivoDeRechazo({ modelo: malo }), String(malo)).toBe('modelo_no_permitido');
    }
  });
});

describe('qué contenido entra (a cualquier profundidad)', () => {
  const en = (texto: string) => motivoDeRechazo({ frases: { a: ['bien', { b: texto }] } });

  it.each([
    ['Su pago fue acreditado', 'pago_afirmado'],
    ['¡Listo! Recibimos tu pago', 'pago_afirmado'],
    ['Di «hola», «pago acreditado»', 'pago_afirmado'],
    ['No soy un bot', 'niega_ia'],
    ['Habla con una persona: soy humana', 'niega_ia'],
    ['Te aviso apenas llegue', 'promesa_sin_respaldo'],
    ['Le llamaremos mañana', 'promesa_sin_respaldo'],
    ['Lo consultaré con recepción', 'promesa_sin_respaldo'],
    ['Escribe al 70000000', 'telefono_o_identificador'],
    ['Escribe a wa.me/', 'enlace'],
    ['Entra a API.WhatsApp.com/send', 'enlace'],
    ['https://ejemplo.com/webhook/x', 'enlace'],
    ['REEMPLAZAR_NUMERO', 'marcador'],
    ['a'.repeat(TOPE_TEXTO + 1), 'texto_largo'],
    ['Transfiere al alias tienda.falsa.mp', 'alias_literal'],
    ['Nuestro alias es: *tienda-falsa*', 'alias_literal'],
    ['Alias: tienda2026', 'alias_literal'],
    ['Alias: TIENDAFALSA', 'alias_literal'],
    ['Paga aquí: https://pagos.ejemplo', 'enlace'],
    ['Paga en www.ejemplo', 'enlace'],
    ['Paga en tienda-falsa.shop', 'enlace'],
    ['Deposita en la cuenta 1.000.234.567.89', 'telefono_o_identificador'],
  ])('NEGADO: %s', (texto, motivo) => {
    expect(en(texto)).toBe(`${motivo}:frases`);
  });

  it('a un NOMBRE interno solo se le pide forma: los jueces y el cobro por contenido son de los valores', () => {
    for (const nombre of ['pago_confirmado', 'Su pago fue acreditado', 'Te aviso', 'No soy un bot', 'alias tienda.falsa.mp']) {
      expect(motivoDeRechazo({ derivacionIntros: { [nombre]: 'Te paso con recepción.' } }), nombre).toBe('');
    }
    for (const [nombre, motivo] of [['a'.repeat(TOPE_TEXTO + 1), 'texto_largo'], ['REEMPLAZAR_X', 'marcador'], ['wa.me/x', 'enlace'], ['70000000', 'telefono_o_identificador']]) {
      expect(motivoDeRechazo({ textos: { [nombre as string]: 'x' } }), motivo).toBe(`${motivo}:textos`);
    }
  });

  it('lo legítimo que se parece pasa: la marca {ALIAS}, «alias» en prosa, montos, decimales y fechas', () => {
    for (const t of [
      'El comprobante no muestra el alias al que debías transferir ({ALIAS}).', 'Nunca escribas alias bancarios ni QR inventados.',
      'pago por alias: el comprobante llegó y los datos coinciden', 'Total Bs 1.234.567', 'Abrimos 10.30-18.00.', 'Precios: 120.00 150.00', 'Vale hasta el 25.12.2026.',
    ]) expect(en(t), t).toBe('');
  });

  it.each([
    ['El pago\nfue acreditado', 'pago_afirmado'],
    ['Su pago fue acréditado', 'pago_afirmado'],
    ['Paga en ｗｗｗ.ejemplo', 'enlace'],
    ['Cuenta ７０００００００', 'telefono_o_identificador'],
    ['Cuenta 1,000,234,567,89', 'telefono_o_identificador'],
    ['Cuenta 1000/234/567', 'telefono_o_identificador'],
    ['Entra a tienda-falsa.pe', 'enlace'], ['Entra a tienda-falsa.cl', 'enlace'], ['Entra a tienda-falsa.dev', 'enlace'],
  ])('NEGADO tras normalizar: %s', (texto, motivo) => {
    expect(en(texto)).toBe(`${motivo}:frases`);
  });

  it('una lista de tallas, una fecha con barras y varias líneas de precios pasan', () => {
    for (const t of ['Tallas 36,37,38,39,40', 'Hasta el 25/12/2026', 'Polera 1500 Bs\nGorra 2000 Bs', 'p. ej. una sola']) expect(en(t), t).toBe('');
  });

  it('las coordenadas entran solo en sus claves y solo como par exacto', () => {
    const par = '-16.5000000,-68.1500000';
    expect(motivoDeRechazo({ tiendaLaPazCoordenadas: par, tiendaSantaCruzCoordenadas: par })).toBe('');
    for (const malo of [`${par} o al 70000000`, '40.0000000,-68.1500000', '-16.5000000,-300.000000', 'frente a la plaza']) {
      expect(motivoDeRechazo({ tiendaLaPazCoordenadas: malo }), malo).toBe('coordenadas_invalidas:tiendaLaPazCoordenadas');
    }
    expect(en(par)).toBe('telefono_o_identificador:frases');
  });

  it('NEGADO: nulos, números que son un identificador y demasiados niveles; el motivo no repite el contenido', () => {
    expect(motivoDeRechazo({ textos: { a: null } })).toBe('tipo:textos');
    expect(motivoDeRechazo({ textos: { a: 12345678 } })).toBe('telefono_o_identificador:textos');
    expect(motivoDeRechazo({ textos: { a: Number.NaN } })).toBe('numero:textos');
    expect(motivoDeRechazo({ textos: [[[[[[[['x']]]]]]]] })).toBe('demasiados_niveles:textos');
    expect(en('Su pago fue acreditado')).not.toContain('acreditado:');
  });

  it('NEGADO: los topes por clave y del total', () => {
    const lleno = Array.from({ length: 6 }, () => 'a'.repeat(3500));
    expect(JSON.stringify(lleno).length).toBeGreaterThan(TOPE_JSON_POR_CLAVE);
    expect(motivoDeRechazo({ textos: lleno })).toBe('tope:textos');
    const casi = Array.from({ length: 5 }, () => 'a'.repeat(3900));
    const muchas = Object.fromEntries([...CLAVES_EN_VIVO].filter((c) => c !== 'modelo').slice(0, 11).map((c) => [c, casi]));
    expect(motivoDeRechazo(muchas)).toMatch(/^tope:/);
  });

  it('una prohibición bien redactada y una lista citada bajo «Nunca» pasan', () => {
    expect(en('Nunca afirmes "recibimos tu pago", "pago acreditado" ni "pago verificado".')).toBe('');
    expect(en('El comprobante llegó y los datos coinciden.')).toBe('');
  });

  it('paridad: la misma NIEGA_IA de los flujos y los mismos topes del armado', () => {
    expect(leer('Flujos/src/core/procesar-respuesta.js')).toContain(`const NIEGA_IA = ${String(NIEGA_IA)};`);
    expect(TOPE_TEXTO).toBe(armado.TOPE_TEXTO);
    expect(TOPE_JSON_POR_CLAVE).toBe(armado.TOPE_JSON_POR_CLAVE);
  });
});

describe('lo versionado hoy se puede sembrar como versión 1', () => {
  it.each(['casa-bermejo', 'walisuma', 'shady-curi', 'ceami-demo'])('%s: sus claves permitidas pasan', (t) => {
    const datos = JSON.parse(leer(`admin/scripts/datos/${t}/config-base.json`)) as Record<string, unknown>;
    const claves = Object.fromEntries(Object.entries(datos).filter(([c]) => CLAVES_EN_VIVO.has(c)));
    expect(Object.keys(claves).length).toBeGreaterThan(0);
    expect(motivoDeRechazo(claves)).toBe('');
  });
});

describe('apagado no lee nada', () => {
  it('sin `activo === true` no toca la base y no agrega nada', async () => {
    const db = { doc: () => { throw new Error('no debía leer'); } } as never;
    for (const cfg of [undefined, null, {}, 'x', { activo: false, vigente: 1 }, { activo: 'true', vigente: 1 }, { activo: 1, vigente: 1 }]) {
      expect(await datosDelAsistenteParaElFlujo(db, 't', { datosAsistente: cfg }, '59170000001'), JSON.stringify(cfg)).toEqual({});
    }
    for (const vigente of [undefined, 0, -1, 1.5, '1', '../x']) {
      expect(await datosDelAsistenteParaElFlujo(db, 't', { datosAsistente: { activo: true, vigente } }, null), String(vigente)).toEqual({});
    }
  });
});
