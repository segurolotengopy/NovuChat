/**
 * Demo B contra el Estándar de venta, parte CORE (28/11/2026): `seleccionId` (normalizar), `vendiblesCatalogo`/`monedasCatalogo`/
 * `catalogoCompleto` (config), la red «nunca negar el catálogo» y los párrafos (procesar) y `mensajeCodigo` (mensaje a enviar).
 * Los nodos corren en `node:vm` con dobles de `$`, `$input` y `$getWorkflowStaticData` (sin globales de Node, como el Code de n8n).
 * Cero mensajes agregados por estos archivos: ninguno envía nada.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO } from './fuente-vm';

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const leer = (r: string): string => readFileSync(join(RAIZ_REPO, r), 'utf8');
const PARRAFOS = leer('Flujos/src/core/texto/parrafos.js');

function correr(codigoNodo: string, entrada: J[], nodos: Record<string, J[] | Error> = {}, conParrafos = false): J[] {
  const fuente = (conParrafos ? PARRAFOS + '\n' : '') + codigoNodo;
  const f = vm.compileFunction(fuente, ['$', '$input', '$getWorkflowStaticData']) as (...a: unknown[]) => { json: J }[];
  const buscar = (n: string) => {
    const v = nodos[n];
    if (v === undefined || v instanceof Error) throw new Error('Node ' + n + ' no corrió');
    return { first: () => ({ json: v[0] }), all: () => v.map((json) => ({ json })) };
  };
  const estatico: J = {};
  return f(buscar, { all: () => entrada.map((json) => ({ json })), first: () => ({ json: entrada[0] }) }, () => estatico).map((x) => x.json);
}

// ---------------------------------------------------------------- A: normalizar entrada
const NORMALIZAR = leer('Flujos/src/core/venta/normalizar-entrada.js');
const toque = (id: unknown, tipo: 'list_reply' | 'button_reply' = 'list_reply'): J => ({
  messages: [{ from: '59100000011', id: 'wamid.A', type: 'interactive', interactive: { type: tipo, [tipo]: { id, title: 'Billeteras' } } }],
  contacts: [{ profile: { name: 'Ana' } }],
});
describe('normalizar-entrada (venta): seleccionId', () => {
  it('el id de una fila de lista o de un botón válido sale tal cual', () => {
    expect(correr(NORMALIZAR, [toque('cat:billeteras')])[0]!['seleccionId']).toBe('cat:billeteras');
    expect(correr(NORMALIZAR, [toque('pro:abc_12-3', 'button_reply')])[0]!['seleccionId']).toBe('pro:abc_12-3');
  });
  it('negada: ids con caracteres inválidos, vacíos, largos o ausentes salen como cadena vacía', () => {
    for (const malo of ['Cat:Mayus', 'cat:con espacio', 'cat:ñandú', "x';drop", '', 'a'.repeat(201), undefined, null, {}])
      expect(correr(NORMALIZAR, [toque(malo)])[0]!['seleccionId']).toBe('');
  });
  it('un id de 200 caracteres pasa; el texto sigue yendo al agente y un mensaje de texto no trae selección', () => {
    expect(correr(NORMALIZAR, [toque('a'.repeat(200))])[0]!['seleccionId']).toHaveLength(200);
    const t = correr(NORMALIZAR, [toque('cat:x')])[0]!;
    expect(t['userInput']).toContain('El cliente seleccionó: Billeteras');
    const texto = correr(NORMALIZAR, [{ messages: [{ from: '59100000011', id: 'w', type: 'text', text: { body: 'hola' } }] }])[0]!;
    expect(texto['seleccionId']).toBe('');
  });
});

// ---------------------------------------------------------------- B: config del negocio
const CONFIG = leer('Flujos/src/core/venta/config-del-negocio.js');
const BASE = { moneda: 'Bs', estadoComercio: 'operativo', rotuloDemo: 'R', captionQr: 'C', textoPagoSimulado: 'P' };
const panel = (extra: J): J[] => [{ statusCode: 200, body: { tenantId: 't1', ...extra } }];
const config = (entrada: J[]): J => correr(CONFIG, entrada, { 'Config base': [BASE] })[0]!;
describe('config-del-negocio (venta): catálogo vendible por código', () => {
  const catalogo = [
    { id: 'a1', nombre: 'Billetera', area: 'Accesorios', precio: 150.5 },
    { id: 'a2', nombre: 'Bufanda', area: 'Ropa', precio: 99 },
    { id: 'a3', nombre: 'Agotada', area: 'Ropa', precio: 10, agotado: true },
    { id: 'a4', nombre: 'Sin precio', area: 'Ropa' },
  ];
  it('arma los MISMOS ítems del prompt: sin agotados ni piezas sin precio, con el precio en centavos', () => {
    const c = config(panel({ catalogo }));
    expect(JSON.parse(c['vendiblesCatalogo'])).toEqual([
      { id: 'a1', nombre: 'Billetera', area: 'Accesorios', precioCentavos: 15050 },
      { id: 'a2', nombre: 'Bufanda', area: 'Ropa', precioCentavos: 9900 },
    ]);
    expect(c['catalogoPorArea']).not.toContain('Sin precio');
    expect(c['monedasCatalogo']).toBe(1);
    expect(c['catalogoCompleto']).toBe(true);
  });
  it('dos monedas distintas dan monedasCatalogo 2', () => {
    const c = config(panel({ catalogo: [{ ...catalogo[0], moneda: 'USD' }, catalogo[1]] }));
    expect(c['monedasCatalogo']).toBe(2);
  });
  it('con resumen (catálogo grande) el catálogo no está completo', () => {
    const c = config(panel({ catalogo: [], catalogoResumen: { total: 80, areas: ['Ropa'] } }));
    expect(c['catalogoCompleto']).toBe(false);
    expect(JSON.parse(c['vendiblesCatalogo'])).toEqual([]);
  });
  it('negada: el 409 y el panel caído emiten el respaldo y no tocan los rótulos del cobro simulado', () => {
    for (const e of [[{ statusCode: 409, body: { mensajeCortesia: 'x' } }], [{ statusCode: 500, body: {} }]]) {
      const c = config(e);
      expect(c['vendiblesCatalogo']).toBe('[]');
      expect(c['monedasCatalogo']).toBe(0);
      expect(c['catalogoCompleto']).toBe(false);
      expect(c['rotuloDemo']).toBe('R');
      expect(c['captionQr']).toBe('C');
      expect(c['textoPagoSimulado']).toBe('P');
    }
  });
});

// ---------------------------------------------------------------- E: procesar respuesta
const PROCESAR = leer('Flujos/src/core/venta/procesar-respuesta.js');
const ENT = { from: '59100000011', numeroDueno: '59100000022', nombreNegocio: 'Tienda', userInput: 'hola', cobroPendiente: 'no', moneda: 'Bs' };
const procesar = (output: string | undefined, ent: J = {}, item: J = {}): J =>
  correr(PROCESAR, [output === undefined ? { error: 'x', ...item } : { output, ...item }], { 'Normalizar entrada': [{ ...ENT, ...ent }] }, true)[0]!;
describe('procesar-respuesta (venta): red «nunca negar el catálogo»', () => {
  // Desde el 29/11/2026 la red decide por CÓDIGO contra el catálogo y lo que pidió el cliente (no por frases del agente): estos casos traen su contexto.
  const VENDIBLES = JSON.stringify([{ id: 'b1', nombre: 'Billetera negra', area: 'Accesorios', precioCentavos: 10000 }, { id: 't1', nombre: 'Televisor', area: 'Electro', precioCentavos: 90000 }]);
  const CASOS: [string, string][] = [
    ['No encuentro eso en nuestro catálogo.', 'quiero algo'], ['Lo siento, no tenemos televisores.', 'hola'], ['Ese producto no figura en el catálogo.', 'hola'],
    ['Por ahora no hay billeteras negras.', 'hola'], ['No lo encontré, perdona.', 'quiero una billetera'], ['No tenemos gorras.', 'quiero gorras'],
  ];
  for (const [frase, cliente] of CASOS) {
    it(`«${frase}» (cliente: «${cliente}») pide el catálogo`, () => {
      const r = procesar(frase, { vendiblesCatalogo: VENDIBLES, userInput: cliente });
      expect(r['niegaCatalogo']).toBe(true);
      expect(r['pedirCatalogo']).toBe(true);
      expect(r['avisos']).toContain('negacion_catalogo');
    });
  }
  it('negada: negar un servicio o una condición de venta («no hay costo de envío», «no tenemos pago con tarjeta») NO la activa, ni con el cliente pidiendo algo', () => {
    for (const [t, c] of [['No hay costo de envío en la zona central. ¿Confirmas?', 'quiero la billetera negra'], ['No tenemos pago con tarjeta: el cobro es por QR.', 'aceptan tarjeta'], ['No hay costo de envío, pero tenemos billeteras.', 'cuánto es el envío']] as const) {
      const r = procesar(t, { vendiblesCatalogo: VENDIBLES, userInput: c });
      expect(r['niegaCatalogo'], t).toBe(false);
      expect(r['pedirCatalogo'], t).toBe(false);
    }
  });
  it('negada: con cobro pendiente la red NUNCA actúa (decisión Q2), aunque niegue un producto que existe', () => {
    const r = procesar('No tenemos televisores.', { vendiblesCatalogo: VENDIBLES, userInput: 'quiero un televisor', cobroPendiente: 'si' });
    expect(r['niegaCatalogo']).toBe(false);
  });
  it('negada: «no hay problema», «no hay apuro» y un texto normal NO la activan', () => {
    for (const t of ['Claro, no hay problema. ¿Cuál prefieres?', 'No hay apuro, tómate tu tiempo.', 'Tenemos billeteras desde Bs 100.']) {
      const r = procesar(t);
      expect(r['niegaCatalogo']).toBe(false);
      expect(r['pedirCatalogo']).toBe(false);
      expect(r['avisos']).not.toContain('negacion_catalogo');
    }
  });
  it('negada: con QR, confirmación, transferencia o fallo NO se pide el catálogo', () => {
    for (const t of ['No tenemos ese color. [ENVIAR_QR]', 'No encuentro eso. [PEDIDO_CONFIRMADO]', 'No lo tenemos. [TRANSFERIR]']) {
      const r = procesar(t);
      expect(r['niegaCatalogo']).toBe(false);
      expect(r['pedirCatalogo']).toBe(false);
    }
    const f = procesar(undefined);
    expect(f['falloModelo']).toBe(true);
    expect(f['niegaCatalogo']).toBe(false);
    expect(f['pedirCatalogo']).toBe(false);
  });
  it('[ENVIAR_CATALOGO] sigue pidiendo el catálogo sin marcar la negación', () => {
    const r = procesar('Mira nuestro catálogo. [ENVIAR_CATALOGO]');
    expect(r['pedirCatalogo']).toBe(true);
    expect(r['niegaCatalogo']).toBe(false);
  });
});
describe('procesar-respuesta (venta): párrafos', () => {
  it('un texto largo se parte en párrafos', () => {
    const largo = Array.from({ length: 6 }, (_, i) => `Esta es la oración número ${i + 1} de la respuesta larga.`).join(' ');
    const r = procesar(largo);
    expect(r['respuesta'].split('\n\n').length).toBeGreaterThan(1);
  });
  it('no parte enlaces, listas ni precios como «1.500»', () => {
    const t = 'Mira todo aquí https://catalogo.ejemplo.test/c/abc.def y lo ves. Cuesta Bs 1.500 con todo. Opciones 1. Pack 2. Libro 3. Bono para elegir.';
    const r = procesar(t)['respuesta'] as string;
    expect(r).toContain('https://catalogo.ejemplo.test/c/abc.def');
    expect(r).toContain('Bs 1.500');
    expect(r).toContain('1. Pack 2. Libro 3. Bono');
  });
  it('negada: el candado de moneda sigue entero (dos monedas con QR no mandan el QR)', () => {
    const r = procesar('Son Bs 100 y 20 USD. [ENVIAR_QR]');
    expect(r['enviarQr']).toBe(false);
    expect(r['avisos']).toContain('candado_moneda');
  });
  it('negada: el texto de un QR de demostración conserva «simulado» y sigue yendo en el pie si cabe', () => {
    const r = procesar('Tu QR es de prueba, pago simulado. [ENVIAR_QR]', { cobroRealActivo: 'no' });
    expect(r['enviarQr']).toBe(true);
    expect(r['respuesta']).toMatch(/simulad/i);
    expect(r['textoEnElQr']).toBe(true);
  });
});

// ---------------------------------------------------------------- G: mensaje a enviar
const MENSAJE = leer('Flujos/src/core/mensaje-a-enviar-venta.js');
const CFG = { numeroDueno: '59100000022', nombreNegocio: 'Tienda', phoneNumberId: 'p1', waGraphVersion: 'v21.0' };
const MC = {
  payload: { messaging_product: 'whatsapp', type: 'interactive', interactive: { type: 'list', body: { text: 'Estas son las categorías:' } } },
  texto: 'Estas son las categorías:\n\n• Ropa\n• Accesorios',
  respaldo: 'Estas son las categorías:\n\n• Ropa\n• Accesorios\n\nVer: https://catalogo.ejemplo.test/c/x',
};
const enviar = (item: J, nodos: Record<string, J[]> = {}): J =>
  correr(MENSAJE, [{ from: '59100000011', ...item }], { 'Config del negocio': [CFG], ...nodos }, true)[0]!;
describe('mensaje-a-enviar-venta: mensajeCodigo', () => {
  it('con mensajeCodigo del nodo «Catálogo por código» arma el botón y el respaldo', () => {
    const r = enviar({ respuesta: 'lo que dijo el agente' }, { 'Catálogo por código': [{ mensajeCodigo: MC }] });
    expect(r['conBoton']).toBe(true);
    expect(r['cuerpoBoton']).toEqual({ ...MC.payload, to: '59100000011' });
    expect(r['textoParaTexto']).toBe(MC.respaldo);
    expect(r['respuesta']).toBe(MC.texto);
  });
  it('con mensajeCodigo en el propio ítem también', () => {
    const r = enviar({ mensajeCodigo: MC });
    expect(r['conBoton']).toBe(true);
    expect(r['respuesta']).toBe(MC.texto);
  });
  it('negada: sin el nodo (no corrió) o con un mensajeCodigo mal formado sale como hoy', () => {
    for (const nodos of [{}, { 'Catálogo por código': [{ mensajeCodigo: null }] }, { 'Catálogo por código': [{ mensajeCodigo: { payload: null, texto: 'x', respaldo: 'y' } }] }, { 'Catálogo por código': [{}] }]) {
      const r = enviar({ respuesta: 'Hola, ¿en qué te ayudo?' }, nodos);
      expect(r['conBoton']).toBe(false);
      expect(r['cuerpoBoton']).toBeUndefined();
      expect(r['textoParaTexto']).toBe('Hola, ¿en qué te ayudo?');
    }
  });
  it('sin mensajeCodigo la transferencia sale con su botón «Escribir al negocio», igual que hoy', () => {
    const r = enviar({ respuesta: 'Te paso con una persona.', transferir: true });
    expect(r['conBoton']).toBe(true);
    expect(r['cuerpoBoton']['interactive']['action']['parameters']['display_text']).toBe('Escribir al negocio');
    expect(r['textoParaTexto']).toContain('https://wa.me/59100000022');
  });
  it('sin mensajeCodigo un texto largo se parte en párrafos', () => {
    const largo = Array.from({ length: 6 }, (_, i) => `Esta es la oración número ${i + 1} de la respuesta larga.`).join(' ');
    expect(enviar({ respuesta: largo })['respuesta'].split('\n\n').length).toBeGreaterThan(1);
  });
});
