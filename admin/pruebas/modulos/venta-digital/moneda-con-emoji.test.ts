/**
 * VENTA DIGITAL · LOS CONTROLES DE MONEDA LEEN EL TEXTO SIN EMOJIS NI CARACTERES INVISIBLES (01/01/2027).
 * Un emoji, una bandera, un selector de variación, una unión de ancho cero o una tecla numérica entre la moneda y la cifra no cambian el veredicto. El texto que sale no cambia. 0 mensajes por conversación.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, mTexto, modelo, textos } from '../../tenants/casa-bermejo/mundo';

const pieza = readFileSync(join(__dirname, '../../../../Flujos/src/modulos/venta-digital/texto-libre-del-modelo.js'), 'utf8');
const dolares = compileFunction(`${pieza}\nreturn vxMencionaDolares;`)() as (t: string) => boolean;

const US = '\u{1F1FA}\u{1F1F8}';
const AR = '\u{1F1E6}\u{1F1F7}';
const BO = '\u{1F1E7}\u{1F1F4}';
const FUEGO = '\u{1F525}';
const tecla = (n: string): string => [...n].map((d) => `${d}\uFE0F\u20E3`).join('');

describe('vxMencionaDolares', () => {
  it.each([
    `Sale 50 ${US} dólares.`, `Sale 50${FUEGO}dólares.`, `Sale USD ${US} 50.`, `Sale US$ ${FUEGO}${FUEGO} 50.`, 'Sale USD \u{1F469}\u200D\u{1F4BB} 50.',
    'Sale 50 \u2764\uFE0F dólares.', 'Sale USD\u200D50.', 'Sale 50 d\u200Bólares.', 'Sale U\u200BSD 50.', `Sale USD ${tecla('50')}.`, `Sale ${tecla('50')} dólares.`,
    'Sale \u{1F51F} dólares.', `Sale cincuenta ${US} dólares.`, `Sale *50* ${US} *dólares*.`, `En dólares: $ ${US} 50.`, 'Sale USD \u{1F4B2}50.',
    'Cuesta\u200BUSD 50.', 'Sale 50 dólares\u200Bcada uno.', 'Cuesta\u00ADUSD 50.', 'Sale *USD* *50*.', `Sale USD ${US} cincuenta.`,
  ])('%j es un importe en dólares', (t) => expect(dolares(t)).toBe(true));
  it.each([
    'No manejamos dólares \u{1F642}', `Precios en bolivianos ${BO}: Bs 450 ${FUEGO}`, `En pesos ${AR}: ARS 458.000`, `Sale $ ${AR} 458.000 ${FUEGO}`, 'Parlante Fiesta 720 \u{1F50A} a Bs 450.',
    'No manejamos dólares \u{1F642}. Son 12 cuotas.', `Son 12 meses ${FUEGO}\nDólares no manejamos.`, 'No manejamos dólares \u{1F642}\n2 formas de pago: QR y efectivo.',
  ])('%j no es un importe en dólares', (t) => expect(dolares(t)).toBe(false));
});

const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 458000, precioCentavos: 45800000, stock: 10, disponible: true };
const enviado = (texto: string, mercado: 'BO' | 'AR'): string => {
  const m = crear({
    base: { textoLibreParaTodos: 'true' }, modeloDice: (() => modelo(texto)) as never,
    ...(mercado === 'AR' ? { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) } : {}),
  });
  return textos(hablar(m, mercado === 'AR' ? ARGENTINO : ANA, mTexto('¿cuánto cuesta la billetera?'))).join('\n');
};

describe('el turno entero: el texto del modelo', () => {
  it.each([
    ['BO', `Zafiro: sale 50 ${US} dólares.`], ['BO', `Zafiro: sale USD ${US} 50.`], ['BO', `Zafiro: sale Bs ${BO} 999.`], ['BO', `Zafiro: sale 999 ${BO} Bs.`], ['BO', `Zafiro: sale Bs ${tecla('999')}.`],
    ['BO', `Zafiro: sale $ ${US} 50.`], ['BO', 'Zafiro: sale $\u200B50.'], ['AR', `Zafiro: sale $ ${AR} 999.`], ['AR', `Zafiro: sale ARS ${AR} 999.`], ['AR', `Zafiro: sale $${US}50.`],
    ['BO', 'Zafiro: sale *Bs* 999.'], ['BO', 'Zafiro: sale Bs *999*.'], ['BO', 'Zafiro: sale *999* Bs.'], ['AR', 'Zafiro: sale *$* 999.'],
  ] as const)('%s: %j no sale', (mercado, texto) => expect(enviado(texto, mercado)).not.toContain('Zafiro'));
  it.each([
    ['BO', `Zafiro: la billetera cuesta Bs 450 ${BO}${FUEGO}`], ['BO', `Zafiro: la billetera cuesta Bs ${BO} 450.`], ['BO', 'Zafiro: no manejamos dólares \u{1F642}'],
    ['BO', 'Zafiro: viene en 2 colores \u{1F50A} Bs 450.'],
    ['BO', `Zafiro: la billetera, Bs 450 ${FUEGO}\n- 120 gramos`], ['BO', 'Zafiro:\n1\uFE0F\u20E3 Bs 450 la billetera'], ['BO', 'Zafiro: *modelo X4* \u{1F525} Bs. 450'],
    ['BO', 'Zafiro: \u{1F4B2} Bs 450'], ['BO', 'Zafiro: 2\uFE0F\u20E3450 Bs la billetera'], ['BO', `Zafiro: *Bs 450* ${FUEGO} 2 colores`],
    ['AR', `Zafiro: la billetera cuesta $ ${AR} 458.000.`], ['AR', `Zafiro: la billetera cuesta ARS 458.000 ${AR}`],
  ] as const)('%s: %j sale', (mercado, texto) => expect(enviado(texto, mercado)).toContain('Zafiro'));
});
