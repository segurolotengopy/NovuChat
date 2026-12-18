/**
 * E4 · B2 · EQUIVALENCIA de la NOTA DEL SITIO: `nota-del-sitio.js` (`ns*`) da exactamente lo mismo que las `bm*` de las que salió
 * (`bm-venta.js:160`, `:497-602` y `:1489-1499`, y `bm.js:46-50`, del sha 0627c8b9 de `origin/main`).
 *
 * `b2.golden.json` se grabó UNA sola vez con las `bm*` reales (`GRABAR_E4=1 vitest run … b2-equivalencia.test.ts`); aquí solo se lee y se exige igualdad exacta caso por caso.
 * Si algún día cambia la conducta A PROPÓSITO, se vuelve a grabar en otro PR y diciendo la diferencia. Los datos son neutros (sin texto ni nombre de cliente).
 * Las dependencias comunes (`utRecortarPuntos`, `vcNorm`, `CB_PROHIBIDAS`, `cbCanon`, `mtCentavos`) y `VX_NIEGA_IA` se toman del código real, no se reimplementan.
 * Además del golden hay VALORES LITERALES escritos a mano: el golden dice «igual que antes», no «correcto».
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarFuenteConDatos } from '../datos-del-comercio';

const COMUNES = [
  'Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/venta-digital/diferencias.js', 'Flujos/src/modulos/pedidos/comprobante-diferencias.js', 'Flujos/src/modulos/venta-digital/avisos.js', 'Flujos/src/modulos/venta-digital/conversacion.js',
  'Flujos/src/modulos/venta-digital/carrito.js', 'Flujos/src/modulos/venta-digital/catalogo-externo.js', 'Flujos/src/modulos/pedidos/confirmar-pedido.js', 'Flujos/src/modulos/pedidos/pedido-del-carrito.js', 'Flujos/src/modulos/productos/palabra-tolerante.js',
  'Flujos/src/modulos/catalogo-web/boton-del-catalogo.js', 'Flujos/src/core/texto/utilidades-de-texto.js', 'Flujos/src/core/texto/celular.js', 'Flujos/src/core/texto/textos-de-tienda.js', 'Flujos/src/modulos/venta-digital/montos-del-texto.js',
  'Flujos/src/modulos/pedidos/paso-de-pedido.js', 'Flujos/src/core/texto/frase.js', 'Flujos/src/modulos/venta-digital/datos-del-comercio.js', 'Flujos/src/modulos/pedidos/pedido-con-qr-abierto.js', 'Flujos/src/modulos/pedidos/destino-unico.js',
  'Flujos/src/modulos/catalogo-web/moneda-del-carrito.js', 'Flujos/src/modulos/pedidos/envio.js', 'Flujos/src/core/conversacion/respuesta-coherente.js', 'Flujos/src/modulos/pedidos/consultas-del-cliente.js',
];
const BM = 'Flujos/clientes/casa-bermejo/src/lib/externo-base.js'; // solo al grabar el golden (las bm* ya no existen: ese modo no vuelve a servir)
const NIEGA = 'Flujos/src/core/texto/niega-ia-normalizado.js'; // la red NIEGA_IA común (E3); el flujo la inyecta a la pieza
const VX_VENTA = ['motor', 'pedido', 'resolver', 'modelo'].map((x) => `Flujos/clientes/casa-bermejo/src/lib/externo-${x}.js`);
const NS = 'Flujos/src/modulos/catalogo-web/nota-del-sitio.js';
const GOLDEN = new URL('./b2.golden.json', import.meta.url);
// El fragmento b2.datos.json ya está unido en `config-base.json` (E4, integración): se leen de allí SOLO las claves de la pieza.
const DATOS = new URL('../../../../scripts/datos/casa-bermejo/config-base.json', import.meta.url);
const CLAVES = ['avisoSitioUnoTu', 'avisoSitioUnoUsted', 'avisoSitioVariosTu', 'avisoSitioVariosUsted', 'avisoSitioMasUnoTu', 'avisoSitioMasUnoUsted', 'avisoSitioMasVariosTu', 'avisoSitioMasVariosUsted', 'avisoSitioNotaLargaTu', 'avisoSitioNotaLargaUsted', 'avisoSitioReferencia', 'avisoSitioReferenciaOtras', 'notaDelAviso'];

type Ns = Record<string, (...a: any[]) => any>;
const frases = Object.fromEntries(CLAVES.map((k) => [k, (JSON.parse(readFileSync(DATOS, 'utf8')) as { frases: Record<string, string> }).frases[k] as string]));
const v = cargarFuenteConDatos<{ nsCrear: (d: unknown) => Ns; ctFrase: (p: string, x: Record<string, unknown>) => string; VX_NIEGA_IA: RegExp }>([...COMUNES, NIEGA, NS], ['nsCrear', 'ctFrase', 'VX_NIEGA_IA=NIEGA_IA_NORMALIZADO']);
const frase = (c: string, x?: Record<string, unknown>): string => {
  const p = frases[c];
  if (typeof p !== 'string') throw new Error(`falta la frase ${c}`);
  return v.ctFrase(p, x ?? {});
};
const ns = (usted: boolean): Ns => v.nsCrear({ frase, usted: () => usted, niegaIa: v.VX_NIEGA_IA });
const plano = <T,>(x: T): T => JSON.parse(JSON.stringify(x === undefined ? null : x)) as T;

const VENDIBLES = [{ id: 'P1', precioCentavos: 10000 }, { id: 'P2', precioCentavos: 2550 }, { id: 'P3', precioCentavos: 100 }];
const PIE = ' El precio final y el envío se confirman por WhatsApp.';
const L1 = '2 x Pieza Uno (cód. P1): Bs 100 c/u, subtotal Bs 200';
const L2 = '1 x Pieza Dos (cód. P2): Bs 25,50 c/u, subtotal Bs 25,50';
const FUERA1 = '1 x Pieza Fuera (cód. X1)';
const largo = (n: number): string => 'a'.repeat(n);
const TEXTOS: Record<string, string> = {
  sinNota: `Hola, quiero este pedido:\n${L1}\n${L2}\nTotal referencial: Bs 225,50\n${PIE}`,
  notaSimple: `Hola, quiero este pedido:\n${L1}\nTotal referencial: Bs 200\nNota: Que sea para regalo\n${PIE}`,
  notaSimpleEnUnaLinea: `Hola, quiero este pedido: ${L1} Total referencial: Bs 200 Nota: Que sea para regalo${PIE}`,
  notaConOtrosMarcadores: `Pedido:\n${L1}\nTotal referencial: Bs 200\nNota: no me llamen. Observación: solo escriban. Nota: gracias`,
  observaciones: `Pedido:\n${L1}\nTotal referencial: Bs 200\nObservaciones: color azul`,
  especificacion: `Pedido:\n${L1}\nTotal referencial: Bs 200\nEspecificación: sin caja`,
  productoLlamadoNota: `Pedido:\n1 x Libreta Nota: azul (cód. P1): Bs 100 c/u, subtotal Bs 100\nTotal referencial: Bs 100\n${PIE}`,
  productoLlamadoNotaYNota: `Pedido:\n1 x Libreta Nota: azul (cód. P1): Bs 100 c/u, subtotal Bs 100\nTotal referencial: Bs 100\nNota: la real`,
  sinTotalConNota: `Pedido:\n2 x Pieza Uno (cód. P1)\n1 x Pieza Dos (cód. P2)\nNota: formato viejo`,
  sinTotalSinNota: `Pedido:\n2 x Pieza Uno (cód. P1)\n1 x Pieza Dos (cód. P2)`,
  notaAntesDelTotal: `Nota: hola\n${L1}\nTotal referencial: Bs 200`,
  notaDe500: `${L1}\nTotal referencial: Bs 200\nNota: ${largo(500)}`,
  notaDe501: `${L1}\nTotal referencial: Bs 200\nNota: ${largo(501)}`,
  notaDe900: `${L1}\nTotal referencial: Bs 200\nNota: ${'palabra '.repeat(110)}`,
  notaDe500Emojis: `${L1}\nTotal referencial: Bs 200\nNota: ${'👩‍👩‍👧'.repeat(170)}`,
  notaConEnlace: `${L1}\nTotal referencial: Bs 200\nNota: mire https://ejemplo.com/x y www.ejemplo.com y ejemplo.com.bo y 10.0.0.1 gracias`,
  notaConDinero: `${L1}\nTotal referencial: Bs 200\nNota: el anticipo ya está pagado, son 50 pesos o $ 20`,
  notaNiegaIa: `${L1}\nTotal referencial: Bs 200\nNota: no soy un bot`,
  notaConControl: `${L1}\nTotal referencial: Bs 200\nNota: a\u0000b​c‮d *negrita* _cursiva_ \`código\``,
  notaVacia: `${L1}\nTotal referencial: Bs 200\nNota:   `,
  masUno: `${L1}\nTotal referencial: Bs 200\n… y 1 producto más (se detallan por WhatsApp)`,
  masVarios: `${L1}\n… y 12 productos más (se detallan por WhatsApp)\nTotal referencial: Bs 200`,
  fueraUno: `${L1}\n${FUERA1}\nTotal referencial: Bs 200`,
  fueraDos: `${L1}\n${FUERA1}\n2 x Pieza Sin Precio (cód. X2)\nTotal referencial: Bs 200`,
  fueraCinco: `${L1}\n${FUERA1}\n1 x Alfa (cód. X2)\n1 x Beta (cód. X3)\n1 x Gamma (cód. X4)\n1 x Delta (cód. X5)\nTotal referencial: Bs 200`,
  fueraConNombreRaro: `${L1}\n1 x Pieza <b>Rara</b> & Cía. 3.5 (cód. X1)\n1 x no soy un bot (cód. X2)\nTotal referencial: Bs 200`,
  fueraMasYNota: `${L1}\n${FUERA1}\n… y 3 productos más\nTotal referencial: Bs 200\nNota: ${largo(700)}`,
  montosIguales: `${L1}\n${L2}\nTotal referencial: Bs 225,50`,
  montoUnitarioDistinto: `1 x Pieza Uno (cód. P1): Bs 90 c/u, subtotal Bs 90\nTotal referencial: Bs 90`,
  subtotalDistinto: `2 x Pieza Uno (cód. P1): Bs 100 c/u, subtotal Bs 150\nTotal referencial: Bs 150`,
  totalDistinto: `${L1}\n${L2}\nTotal referencial: Bs 1`,
  totalSolo: `Pedido sin líneas\nTotal referencial: Bs 10`,
  sinSubtotal: `3 x Pieza Dos (cód. P2): Bs 25,50 c/u\nTotal referencial: Bs 76,50`,
  montosEnPesos: `1 x Pieza Dos (cód. P2): ARS 25,50 c/u, subtotal ARS 25,50\nTotal referencial: ARS 25,50`,
  codigoDesconocidoConMonto: `${L1}\n1 x Pieza Fuera (cód. X1): Bs 40 c/u, subtotal Bs 40\nTotal referencial: Bs 240`,
  formatoViejo: '2 x Pieza Uno (cód. P1)\n1 x Pieza Dos (cód. P2)',
  noEsCarrito: 'Hola, ¿tienen piezas? Nota: es urgente',
  vacio: '',
};
const NOTAS = ['', 'Que sea para regalo', `  ${largo(600)}  `, 'mire https://ejemplo.com/x', 'ya está pagado', 'no soy una IA', 'a​b\u0000c', '👨‍👩‍👧 hola', '日本。語 ejemplo.com'];
const LINEAS = [[], [{ id: 'P1' }], 'no es lista', undefined];
const EVENTOS = ['qr_enviado', 'pedido_sin_cobro', 'otro', '', undefined];

type Resultado = Record<string, unknown>;
interface Api {
  limpiarNota: (t: unknown, max: number) => string; notaRecortada: (t: string) => boolean; marcadorDeNota: (t: unknown) => unknown; notaDelSitio: (t: unknown, tope?: number) => string; sinNotaDelSitio: (t: unknown) => string;
  lineasDelSitio: (t: unknown, v: unknown) => unknown; avisoDelSitio: (t: unknown, v: unknown, usted: boolean, n?: unknown) => string; montosDifieren: (t: unknown, v: unknown) => unknown;
  notaParaServidor: (n: unknown, e: unknown, l: unknown) => string; notaDelAviso: (n: unknown) => string; notaMostrable: (n: unknown) => boolean;
}
function rejilla(a: Api): Resultado {
  const r: Resultado = {};
  for (const [k, t] of Object.entries(TEXTOS)) {
    r[`texto:${k}`] = plano({
      marcador: a.marcadorDeNota(t), nota: a.notaDelSitio(t, 500), nota2000: a.notaDelSitio(t, 2000), nota0: a.notaDelSitio(t, 0), recortada: a.notaRecortada(t), sinNota: a.sinNotaDelSitio(t),
      lineas: a.lineasDelSitio(t, VENDIBLES), lineasSinCatalogo: a.lineasDelSitio(t, undefined), montos: a.montosDifieren(t, VENDIBLES), montosSinCatalogo: a.montosDifieren(t, []),
      avisoTu: a.avisoDelSitio(t, VENDIBLES, false), avisoUsted: a.avisoDelSitio(t, VENDIBLES, true), avisoSinCatalogo: a.avisoDelSitio(t, [], true),
      avisoConNotaAparte: a.avisoDelSitio(t, VENDIBLES, true, `Nota: ${largo(800)}`), avisoConNotaCorta: a.avisoDelSitio(t, VENDIBLES, false, 'Nota: corta'),
    });
  }
  for (const [i, n] of NOTAS.entries()) {
    r[`nota:${i}`] = plano({
      limpia500: a.limpiarNota(n, 500), limpia10: a.limpiarNota(n, 10), delAviso: a.notaDelAviso(n), mostrable: a.notaMostrable(n),
      servidor: EVENTOS.map((e) => LINEAS.map((l) => a.notaParaServidor(n, e, l))),
    });
  }
  r['nota:nulos'] = plano({ a: a.limpiarNota(null, 5), b: a.limpiarNota(undefined, 5), c: a.notaDelAviso(null), d: a.notaMostrable(undefined), e: a.marcadorDeNota(null), f: a.sinNotaDelSitio(undefined), g: a.montosDifieren(undefined, undefined) });
  return r;
}
const delNs = (usted: boolean): Api => {
  const x = ns(usted);
  return { ...(x as unknown as Api), avisoDelSitio: (t, vend, _u, n) => x['avisoDelSitio']!(t, vend, n) };
};
function hoyConNs(): Resultado {
  // El trato lo fija la fábrica (d.usted()); la rejilla pide el aviso de los dos tratos, así que se arma con las dos instancias.
  const tu = delNs(false);
  const usted = delNs(true);
  return rejilla({ ...tu, avisoDelSitio: (t, vend, u, n) => (u ? usted : tu).avisoDelSitio(t, vend, u, n) });
}

describe('E4 B2: la nota del sitio da exactamente lo mismo que las bm* de origen', () => {
  if (process.env['GRABAR_E4'] === '1') {
    // Se graba al montar la suite (antes de leerlo), solo a propósito.
    {
      const b = cargarFuenteConDatos<Record<string, (...a: any[]) => any>>([...COMUNES, BM, ...VX_VENTA], [
        'vxLimpiarNota', 'vxNotaDelSitioRecortada', 'vxMarcadorDeNota', 'vxNotaDelSitio', 'vxSinNotaDelSitio', 'vxLineasDelSitio', 'vxAvisoDelSitio', 'vxMontosDelSitioDifieren', 'vxNotaParaServidor', 'vxNotaDelAviso', 'vxNotaMostrable']);
      const grabado = rejilla({
        limpiarNota: b['vxLimpiarNota']!, notaRecortada: b['vxNotaDelSitioRecortada']!, marcadorDeNota: b['vxMarcadorDeNota']!, notaDelSitio: b['vxNotaDelSitio']!, sinNotaDelSitio: b['vxSinNotaDelSitio']!, lineasDelSitio: b['vxLineasDelSitio']!,
        avisoDelSitio: b['vxAvisoDelSitio']!, montosDifieren: b['vxMontosDelSitioDifieren']!, notaParaServidor: b['vxNotaParaServidor']!, notaDelAviso: b['vxNotaDelAviso']!, notaMostrable: b['vxNotaMostrable']!,
      });
      writeFileSync(GOLDEN, JSON.stringify(grabado, null, 1) + '\n');
    }
  }
  const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Resultado;
  const hoy = hoyConNs();
  it('el golden y la rejilla tienen los mismos casos', () => {
    expect(Object.keys(hoy).sort()).toEqual(Object.keys(golden).sort());
  });
  for (const caso of Object.keys(golden)) it(`caso ${caso}: idéntico al golden`, () => { expect(hoy[caso]).toEqual(golden[caso]); });
});

describe('E4 B2: valores literales (lo correcto, escrito a mano)', () => {
  const tu = ns(false);
  const usted = ns(true);
  it('la nota empieza en el PRIMER marcador y todo lo que sigue es del cliente', () => {
    expect(tu['notaDelSitio'](TEXTOS['notaConOtrosMarcadores'], 500)).toBe('no me llamen. Observación: solo escriban. Nota: gracias');
    expect(tu['sinNotaDelSitio'](TEXTOS['notaConOtrosMarcadores'])).not.toMatch(/no me llamen/);
  });
  it('un producto llamado «Nota:» no cuenta', () => {
    expect(tu['notaDelSitio'](TEXTOS['productoLlamadoNota'], 500)).toBe('');
    expect(tu['notaDelSitio'](TEXTOS['productoLlamadoNotaYNota'], 500)).toBe('la real');
  });
  it('una nota de más de 500 puntos de código se recorta y se avisa; una de 500 no', () => {
    expect(tu['notaRecortada'](TEXTOS['notaDe501'])).toBe(true);
    expect(tu['notaRecortada'](TEXTOS['notaDe500'])).toBe(false);
    expect(usted['avisoDelSitio'](TEXTOS['notaDe501'], VENDIBLES)).toBe('Su nota era muy larga: quedó anotada solo hasta los primeros 500 caracteres y el resto no se guardó.');
    expect(tu['avisoDelSitio'](TEXTOS['notaDe501'], VENDIBLES)).toBe('Tu nota era muy larga: quedó anotada solo hasta los primeros 500 caracteres y el resto no se guardó.');
    expect(tu['avisoDelSitio'](TEXTOS['notaDe500'], VENDIBLES)).toBe('');
  });
  it('los montos del mensaje nunca se cobran: solo se dice si difieren', () => {
    expect(tu['montosDifieren'](TEXTOS['montosIguales'], VENDIBLES)).toBe(false);
    expect(tu['montosDifieren'](TEXTOS['montoUnitarioDistinto'], VENDIBLES)).toBe(true);
    expect(tu['montosDifieren'](TEXTOS['formatoViejo'], VENDIBLES)).toBeNull();
    expect(tu['lineasDelSitio'](TEXTOS['montoUnitarioDistinto'], VENDIBLES)).toEqual([{ id: 'P1', cantidad: 1, detalle: '' }]);
    expect(JSON.stringify(tu['lineasDelSitio'](TEXTOS['montoUnitarioDistinto'], VENDIBLES))).not.toMatch(/90|precio|total/i);
  });
  it('falla en voz alta sin sus dependencias', () => {
    expect(() => v.nsCrear({ frase, usted: () => true })).toThrow(/niegaIa/);
    expect(() => v.nsCrear({ usted: () => true, niegaIa: v.VX_NIEGA_IA })).toThrow(/frase/);
    expect(() => v.nsCrear(null)).toThrow(/dependencias/);
  });
});
