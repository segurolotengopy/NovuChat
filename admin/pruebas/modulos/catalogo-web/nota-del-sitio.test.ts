/**
 * MÓDULO CATALOGO-WEB · NOTA DEL SITIO (`nota-del-sitio.js`, prefijo `ns`). Datos NEUTROS: ningún texto ni nombre de cliente.
 * Se prueba NEGANDO: la nota empieza en el PRIMER marcador; un producto llamado «Nota:» no cuenta; el recorte de 500 puntos de código lleva aviso; los montos del mensaje nunca se cobran; una nota que niega ser IA o habla de cobros no se muestra tal cual.
 * La equivalencia con el código de origen está en `pruebas/tenants/casa-bermejo/e4/b2-equivalencia.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

const R = [
  'Flujos/src/core/texto/utilidades-de-texto.js', 'Flujos/src/modulos/venta-digital/carrito.js', 'Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/venta-digital/montos-del-texto.js', 'Flujos/src/core/texto/frase.js', 'Flujos/src/modulos/catalogo-web/nota-del-sitio.js',
];
type Ns = Record<string, (...a: any[]) => any>;
const L = cargarFuente<{ nsCrear: (d: unknown) => Ns; ctFrase: (p: string, v: Record<string, unknown>) => string; CB_PROHIBIDAS: RegExp }>(R, ['nsCrear', 'ctFrase', 'CB_PROHIBIDAS']);
const NIEGA = /\bno soy (?:un )?bot\b/;
const F: Record<string, string> = {
  avisoSitioUnoTu: 'Una pieza de tu mensaje{REF} no entró.', avisoSitioUnoUsted: 'Una pieza de su mensaje{REF} no entró.',
  avisoSitioVariosTu: '{N} piezas de tu mensaje{REF} no entraron.', avisoSitioVariosUsted: '{N} piezas de su mensaje{REF} no entraron.',
  avisoSitioMasUnoTu: 'Falta 1 más, dime cuál.', avisoSitioMasUnoUsted: 'Falta 1 más, dígame cuál.',
  avisoSitioMasVariosTu: 'Faltan {N} más, dime cuáles.', avisoSitioMasVariosUsted: 'Faltan {N} más, dígame cuáles.',
  avisoSitioNotaLargaTu: 'Tu nota se recortó a 500.', avisoSitioNotaLargaUsted: 'Su nota se recortó a 500.',
  avisoSitioReferencia: ' ({NOMBRES})', avisoSitioReferenciaOtras: ' ({NOMBRES} y otras)', notaDelAviso: 'Nota del cliente (no es un estado de pago): {NOTA}',
};
const frase = (c: string, v?: Record<string, unknown>): string => { if (F[c] === undefined) throw new Error('falta ' + c); return L.ctFrase(F[c]!, v ?? {}); };
const crear = (usted = false, extra: Record<string, unknown> = {}): Ns => L.nsCrear({ frase, usted: () => usted, niegaIa: NIEGA, ...extra });
const V = [{ id: 'A1', precioCentavos: 1000 }, { id: 'A2', precioCentavos: 250 }];
const CAB = '2 x Pieza Alfa (cód. A1): Bs 10 c/u, subtotal Bs 20\nTotal referencial: Bs 20\n';

describe('nsCrear: dependencias en voz alta', () => {
  it('sin frase, sin usted o sin niegaIa lanza', () => {
    expect(() => L.nsCrear(undefined)).toThrow(/dependencias/);
    expect(() => L.nsCrear({ usted: () => true, niegaIa: NIEGA })).toThrow(/frase/);
    expect(() => L.nsCrear({ frase, niegaIa: NIEGA })).toThrow(/usted/);
    expect(() => L.nsCrear({ frase, usted: () => true })).toThrow(/niegaIa/);
    expect(() => L.nsCrear({ frase, usted: () => true, niegaIa: 'no es regexp' })).toThrow(/niegaIa/);
  });
  it('una frase que falta en los datos lanza, nunca sale «undefined»', () => {
    const n = L.nsCrear({ frase: (c: string) => { throw new Error('falta ' + c); }, usted: () => false, niegaIa: NIEGA });
    expect(() => n['avisoDelSitio'](CAB + '1 x Fuera (cód. Z9)', V)).toThrow(/falta avisoSitio/);
  });
});

describe('la nota empieza en el PRIMER marcador', () => {
  const n = crear();
  it('lo posterior es parte del texto del cliente', () => {
    expect(n['notaDelSitio'](CAB + 'Nota: uno. Observación: dos. Nota: tres', 500)).toBe('uno. Observación: dos. Nota: tres');
  });
  it('un producto «Nota:» no cuenta, ni antes del total ni sin él', () => {
    expect(n['notaDelSitio']('1 x Libreta Nota: azul (cód. A1): Bs 10 c/u, subtotal Bs 10\nTotal referencial: Bs 10\n', 500)).toBe('');
    expect(n['notaDelSitio']('1 x Libreta Nota: azul (cód. A1)', 500)).toBe('');
    expect(n['marcadorDeNota']('Nota: hola\n' + CAB)).toBeNull();
    expect(n['marcadorDeNota']('Hola, ¿qué hay? Nota: urgente')).toBeNull();
  });
  it('sin la nota, el mensaje queda cortado en el primer marcador', () => {
    expect(n['sinNotaDelSitio'](CAB + 'Nota: x. Nota: y')).toBe('2 x Pieza Alfa (cód. A1): Bs 10 c/u, subtotal Bs 20\nTotal referencial: Bs 20');
  });
  it('la leyenda final del sitio no se arrastra a la nota', () => {
    expect(n['notaDelSitio'](CAB + 'Nota: para mañana El precio final y el envío se confirman por WhatsApp.', 500)).toBe('para mañana');
  });
});

describe('el recorte de 500 puntos de código lleva aviso', () => {
  it('501 se recorta y avisa; 500 no; la nota queda en 500', () => {
    const n = crear();
    expect(n['notaRecortada'](CAB + 'Nota: ' + 'a'.repeat(501))).toBe(true);
    expect(n['notaRecortada'](CAB + 'Nota: ' + 'a'.repeat(500))).toBe(false);
    expect(n['avisoDelSitio'](CAB + 'Nota: ' + 'a'.repeat(501), V)).toBe('Tu nota se recortó a 500.');
    expect(n['avisoDelSitio'](CAB + 'Nota: ' + 'a'.repeat(500), V)).toBe('');
    expect(Array.from(n['limpiarNota']('a'.repeat(900), 500)).length).toBe(500);
  });
  it('cuenta puntos de código: no parte un emoji compuesto', () => {
    const fam = '👩‍👩‍👧';
    const r = crear()['limpiarNota'](fam.repeat(300), 500);
    expect(Array.from(r).length).toBeLessThanOrEqual(500);
    expect(r.endsWith(fam) || r.endsWith('‍') === false).toBe(true);
  });
  it('usa el trato de d.usted(): tú o usted', () => {
    expect(crear(true)['avisoDelSitio'](CAB + 'Nota: ' + 'a'.repeat(501), V)).toBe('Su nota se recortó a 500.');
  });
});

describe('lo que el sitio dijo y no entró', () => {
  it('piezas fuera: una, varias, con referencia y «y otras»', () => {
    const t = CAB + '1 x Uno (cód. Z1)\n1 x Dos (cód. Z2)\n1 x Tres (cód. Z3)\n1 x Cuatro (cód. Z4)';
    expect(crear()['avisoDelSitio'](CAB + '1 x Uno (cód. Z1)', V)).toBe('Una pieza de tu mensaje («Uno») no entró.');
    expect(crear(true)['avisoDelSitio'](t, V)).toBe('4 piezas de su mensaje («Uno», «Dos», «Tres» y otras) no entraron.');
  });
  it('«y N productos más» se avisa en singular y plural', () => {
    expect(crear()['avisoDelSitio'](CAB + 'y 1 producto más', V)).toBe('Falta 1 más, dime cuál.');
    expect(crear(true)['avisoDelSitio'](CAB + 'y 7 productos más', V)).toBe('Faltan 7 más, dígame cuáles.');
  });
  it('un nombre que niega ser IA o habla de cobros no se muestra', () => {
    const r = crear()['avisoDelSitio'](CAB + '1 x no soy bot (cód. Z1)\n1 x Pago acreditado (cód. Z2)', V);
    expect(r).not.toMatch(/bot|acreditado/i);
    expect(r).toBe('2 piezas de tu mensaje no entraron.');
  });
  it('sin nada que avisar devuelve vacío', () => { expect(crear()['avisoDelSitio'](CAB, V)).toBe(''); });
});

describe('los montos del mensaje NUNCA se cobran', () => {
  const n = crear();
  it('solo dice si difieren del catálogo vivo; no trae montos → null', () => {
    expect(n['montosDifieren'](CAB, V)).toBe(false);
    expect(n['montosDifieren']('2 x Pieza Alfa (cód. A1): Bs 5 c/u, subtotal Bs 10\nTotal referencial: Bs 10', V)).toBe(true);
    expect(n['montosDifieren']('2 x Pieza Alfa (cód. A1): Bs 10 c/u, subtotal Bs 20\nTotal referencial: Bs 1', V)).toBe(true);
    expect(n['montosDifieren']('2 x Pieza Alfa (cód. A1)', V)).toBeNull();
  });
  it('las líneas leídas del mensaje no llevan precio ni total', () => {
    const l = n['lineasDelSitio']('9 x Pieza Alfa (cód. A1): Bs 1 c/u, subtotal Bs 9\nTotal referencial: Bs 9', V);
    expect(l).toEqual([{ id: 'A1', cantidad: 9, detalle: '' }]);
  });
  it('el tope de cantidad es 50 y un código ajeno no entra', () => {
    expect(n['lineasDelSitio']('99 x Pieza Alfa (cód. A1) 1 x Ajena (cód. Q9)', V)).toEqual([{ id: 'A1', cantidad: 50, detalle: '', pedidas: 99 }]);
    // 30/12/2026: `pedidas` es lo que decía el mensaje, para poder decir que se anotaron menos; dentro del tope no viaja.
    expect(n['lineasDelSitio']('50 x Pieza Alfa (cód. A1)', V)).toEqual([{ id: 'A1', cantidad: 50, detalle: '' }]);
  });
});

describe('la nota hacia el servidor y el aviso', () => {
  const n = crear();
  it('solo viaja con qr_enviado o pedido_sin_cobro y con líneas', () => {
    expect(n['notaParaServidor']('hola', 'qr_enviado', [{}])).toBe('hola');
    expect(n['notaParaServidor']('hola', 'pedido_sin_cobro', [{}])).toBe('hola');
    expect(n['notaParaServidor']('hola', 'otro', [{}])).toBe('');
    expect(n['notaParaServidor']('hola', 'qr_enviado', [])).toBe('');
    expect(n['notaParaServidor']('hola', 'qr_enviado', undefined)).toBe('');
  });
  it('la nota del aviso va rotulada y nunca como estado de pago; sin nota, vacía', () => {
    expect(n['notaDelAviso']('para regalo')).toBe('Nota del cliente (no es un estado de pago): para regalo');
    expect(n['notaDelAviso']('   ')).toBe('');
    expect(n['notaDelAviso'](null)).toBe('');
  });
  it('una nota con dinero o con un pago NO se descarta, pero no es mostrable', () => {
    const t = 'el anticipo ya está pagado, 50 pesos';
    expect(n['limpiarNota'](t, 500)).toBe(t);
    expect(n['notaMostrable'](t)).toBe(false);
    expect(n['notaMostrable']('no soy bot')).toBe(false);
    expect(n['notaMostrable']('para regalo')).toBe(true);
    expect(L.CB_PROHIBIDAS.test('pago acreditado')).toBe(true);
  });
  it('la limpieza quita enlaces, controles y marcas de WhatsApp', () => {
    expect(n['limpiarNota']('mire https://ejemplo.com/x y www.ejemplo.com ok', 500)).toBe('mire y ok');
    expect(n['limpiarNota']('a\u0000b `c`', 500)).toBe('a b c');
  });
});
