/**
 * Complemento del botón del catálogo (`Flujos/src/modulos/catalogo-web/boton-del-catalogo-opciones.js`, Etapa 3a de la migración de Walisuma).
 *
 * Tres cosas, cada una con su negación:
 *   1. EQUIVALENCIA: con las opciones apagadas (sin opciones, `{}` o las dos en `false`) el resultado y el mensaje quedan IGUALES a los de `cwConBotonCatalogo`, en TODOS los
 *      casos de la suite de la pieza (`boton-del-catalogo.test.ts`). Una guarda cuenta los casos de esa suite: si crece, esta tabla tiene que crecer con ella.
 *   2. CONTRAPRUEBA: con la opción encendida, la salida cambia (y el mensaje queda sin tocar).
 *   3. El complemento INCLUYE la pieza base y la llama: no la copia ni reimplementa su lógica.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

type Msg = Record<string, unknown>;
type Cw = {
  cwConBotonCatalogo: (m: unknown, e: unknown) => boolean;
  cwConBotonCatalogoConOpciones: (m: unknown, e: unknown, o?: unknown) => boolean;
};
const cw = cargarFuente<Cw>(
  ['Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/modulos/catalogo-web/boton-del-catalogo.js', 'Flujos/src/modulos/catalogo-web/boton-del-catalogo-opciones.js'],
  ['cwConBotonCatalogo', 'cwConBotonCatalogoConOpciones'],
);
const URL_OK = 'https://catalogo.ejemplo.test/c/abc123';
const texto = (t = 'Mira el catálogo'): Msg => ({ payload: { type: 'text' }, texto: t });
const botones = (cuerpo: string, completo?: string): Msg => ({ payload: { type: 'interactive', interactive: { type: 'button', body: { text: cuerpo }, action: { buttons: [{ type: 'reply', reply: { id: 'si', title: 'Sí' } }] } } }, texto: completo ?? cuerpo, respaldo: completo ?? cuerpo });
const lista = (): Msg => ({ payload: { type: 'interactive', interactive: { type: 'list', body: { text: 'x'.repeat(1024) }, action: { button: 'Ver', sections: [{ rows: [{ id: 'a', title: 'A' }] }] } } }, texto: 'x', respaldo: 'x' });
const imagen = (caption: string): Msg => ({ payload: { type: 'image', image: { link: 'https://a.test/x.jpg', caption } }, texto: caption });
const viñetas = (n: number, v = '•'): string => Array.from({ length: n }, (_, i) => `${v} Producto número ${i} de nombre mediano — Bs ${10 + i}`).join('\n');

/** Un caso por cada `it` de la suite de la pieza (`boton-del-catalogo.test.ts`), más los bordes del enlace. La fábrica da un mensaje NUEVO cada vez. */
const CASOS: [string, () => [unknown, unknown]][] = [
  ['texto simple', () => [texto(), URL_OK]],
  ['1.2 con un pedido o un QR en curso', () => [{ ...texto(), qrAbierto: true, pedido: { lineas: [{ id: 'p1', cantidad: 2 }] }, plan: 'qr_pendiente' }, URL_OK]],
  ['sin enlace', () => [texto(), '']],
  ['enlace http', () => [texto(), 'http://x.test/a']],
  ['enlace javascript:', () => [texto('hola'), 'javascript:alert(1)']],
  ['enlace con espacios, no texto o nulo', () => [texto(), 'https://a.test/x y']],
  ['interactivo sin tipo conocido', () => [{ payload: { type: 'interactive' }, texto: 'x' }, URL_OK]],
  ['mensaje nulo', () => [null, URL_OK]],
  ['mensaje sin payload', () => [{ texto: 'x' }, URL_OK]],
  ['mensaje sin texto', () => [{ payload: { type: 'text' } }, URL_OK]],
  ['M-2 imagen con leyenda corta', () => [imagen('c'), URL_OK]],
  ['M-2 imagen con leyenda larga', () => [imagen(Array.from({ length: 60 }, (_, i) => `• Producto ${i} — Bs ${i}`).join('\n')), URL_OK]],
  ['M-2 documento', () => [{ payload: { type: 'document', document: { link: 'https://a.test/x.pdf' } }, texto: 'c' }, URL_OK]],
  ['M-3 respaldo de un texto larguísimo', () => [texto('Tenemos:\n' + Array.from({ length: 150 }, (_, i) => `• Producto número ${i} de nombre mediano — Bs ${10 + i}`).join('\n')), URL_OK]],
  ['I5 más de 1000 caracteres', () => [texto('Tenemos:\n' + viñetas(40)), URL_OK]],
  ['I5 botones de respuesta', () => [botones('¿Confirmas?'), URL_OK]],
  ['I5 botones de respuesta con cuerpo larguísimo', () => [botones('Tenemos:\n' + Array.from({ length: 90 }, (_, i) => `• Producto ${i} — Bs ${i}`).join('\n')), URL_OK]],
  ['B-2 botones con el cuerpo ya recortado a 1024', () => { const completo = 'Tenemos:\n' + viñetas(40); return [botones(completo.slice(0, 1023) + '…', completo), URL_OK]; }],
  ['M-5 botones con un texto distinto y más largo', () => [{ ...botones('Elige una opción'), texto: 'Un texto distinto, más largo y que no tiene nada que ver con el cuerpo del mensaje de botones.', respaldo: 'Un texto distinto, más largo y que no tiene nada que ver con el cuerpo del mensaje de botones.' }, URL_OK]],
  ['I5 lista interactiva', () => [lista(), URL_OK]],
  ['M-2 leyenda de imagen con 60 viñetas', () => [imagen(Array.from({ length: 60 }, (_, i) => `• Producto ${i} — Bs ${i}`).join('\n')), URL_OK]],
  ['leyenda de imagen que ya trae el enlace', () => [imagen('Mira todo: ' + URL_OK), URL_OK]],
  ['respaldo de botones de más de 4000 caracteres', () => [{ ...botones('Tenemos:'), respaldo: 'Tenemos:\n' + Array.from({ length: 150 }, (_, i) => `• Producto número ${i} de nombre mediano — Bs ${10 + i}`).join('\n') }, URL_OK]],
  ['viñetas «-»', () => [texto('Tenemos:\n' + viñetas(40, '-')), URL_OK]],
  ['viñetas «*»', () => [texto('Tenemos:\n' + viñetas(40, '*')), URL_OK]],
  ['viñetas «–»', () => [texto('Tenemos:\n' + viñetas(40, '–')), URL_OK]],
  ['falta exactamente 1 producto', () => [texto('Tenemos:\n' + [...Array.from({ length: 18 }, (_, i) => `• Producto número ${i} de nombre mediano — Bs ${10 + i}`), '• Producto final con un nombre larguísimo ' + 'x'.repeat(150) + ' — Bs 99'].join('\n')), URL_OK]],
  ['el cuerpo de los botones ya trae el enlace', () => [botones('Mira ' + URL_OK), URL_OK]],
  ['texto de exactamente 1000 caracteres', () => [texto('a'.repeat(1000)), URL_OK]],
  ['texto de 1001 caracteres', () => [texto('a'.repeat(1001)), URL_OK]],
];

describe('equivalencia: con las opciones apagadas el complemento es la pieza base', () => {
  it('la tabla cubre TODOS los casos de la suite de la pieza (si la suite crece, esta tabla debe crecer)', () => {
    const suite = readFileSync(`${RAIZ_REPO}/admin/pruebas/modulos/catalogo-web/boton-del-catalogo.test.ts`, 'utf8');
    const casosDeLaSuite = (suite.match(/^ {2}it\(/gm) ?? []).length;
    expect(casosDeLaSuite).toBe(19);
    expect(CASOS.length).toBeGreaterThanOrEqual(casosDeLaSuite);
  });
  for (const [nombre, fabrica] of CASOS) {
    for (const [como, opciones] of [['sin opciones', undefined], ['{}', {}], ['las dos en false', { soloTexto: false, sinAcortar: false }]] as const) {
      it(`${nombre} · ${como}: mismo resultado y mismo mensaje`, () => {
        const [m1, e1] = fabrica();
        const [m2, e2] = fabrica();
        const base = cw.cwConBotonCatalogo(m1, e1);
        const comp = cw.cwConBotonCatalogoConOpciones(m2, e2, opciones);
        expect(comp).toBe(base);
        expect(m2).toEqual(m1);
      });
    }
  }
  it('control: la tabla ejercita ambos resultados (verdadero y falso) y mensajes que se modifican; si no, la equivalencia pasaría en vacío', () => {
    const r = CASOS.map(([, f]) => { const [m, e] = f(); const antes = JSON.stringify(m); const ok = cw.cwConBotonCatalogo(m, e); return { ok, cambio: JSON.stringify(m) !== antes }; });
    expect(r.filter((x) => x.ok).length).toBeGreaterThan(10);
    expect(r.filter((x) => !x.ok).length).toBeGreaterThan(5);
    expect(r.filter((x) => x.cambio).length).toBeGreaterThan(10);
  });
});

describe('contraprueba: con la opción encendida, la salida cambia', () => {
  it('soloTexto: un mensaje de botones, una imagen o una lista quedan sin botón y SIN tocar; un texto simple sigue igual', () => {
    for (const fabrica of [() => botones('¿Confirmas?'), () => imagen('c'), lista]) {
      const apagada = fabrica(); expect(cw.cwConBotonCatalogoConOpciones(apagada, URL_OK, { soloTexto: false })).toBe(cw.cwConBotonCatalogo(fabrica(), URL_OK));
      const m = fabrica(); const copia = JSON.stringify(m);
      expect(cw.cwConBotonCatalogoConOpciones(m, URL_OK, { soloTexto: true })).toBe(false);
      expect(JSON.stringify(m)).toBe(copia);
    }
    // El de botones y la imagen SÍ reciben el enlace con la opción apagada: la encendida cambia la salida.
    expect(cw.cwConBotonCatalogoConOpciones(botones('¿Confirmas?'), URL_OK, {})).toBe(true);
    expect(cw.cwConBotonCatalogoConOpciones(imagen('c'), URL_OK, {})).toBe(true);
    const t = texto();
    expect(cw.cwConBotonCatalogoConOpciones(t, URL_OK, { soloTexto: true })).toBe(true);
    expect((t['payload'] as { interactive: { type: string } }).interactive.type).toBe('cta_url');
  });
  it('sinAcortar: un texto de más de 1.000 caracteres sale sin botón y NUNCA se acorta; con 1.000 exactos, sale con botón', () => {
    const largo = texto('Tenemos:\n' + viñetas(40));
    const copia = JSON.stringify(largo);
    expect(cw.cwConBotonCatalogoConOpciones(largo, URL_OK, { sinAcortar: true })).toBe(false);
    expect(JSON.stringify(largo)).toBe(copia);
    // Apagada, el mismo mensaje recibe el botón y se acorta.
    const apagado = texto('Tenemos:\n' + viñetas(40));
    expect(cw.cwConBotonCatalogoConOpciones(apagado, URL_OK, {})).toBe(true);
    expect(String(apagado['texto'])).toMatch(/Hay \d+ productos más/);
    const justo = texto('a'.repeat(1000));
    expect(cw.cwConBotonCatalogoConOpciones(justo, URL_OK, { sinAcortar: true })).toBe(true);
    expect(justo['texto']).toBe('a'.repeat(1000));
    const pasado = texto('a'.repeat(1001));
    expect(cw.cwConBotonCatalogoConOpciones(pasado, URL_OK, { sinAcortar: true })).toBe(false);
  });
  it('las dos encendidas: la regla propia de Walisuma (solo texto simple de hasta 1.000 caracteres) y el respaldo es el texto más el enlace', () => {
    const m = texto();
    expect(cw.cwConBotonCatalogoConOpciones(m, URL_OK, { soloTexto: true, sinAcortar: true })).toBe(true);
    expect(m['respaldo']).toBe('Mira el catálogo\n\n' + URL_OK);
    expect(m['conBoton']).toBe(true);
    expect(m['tipoReporte']).toBe('interactive');
  });
  it('NEGADO: una opción que no es exactamente `true` (texto, número) no enciende nada', () => {
    const m = botones('¿Confirmas?');
    expect(cw.cwConBotonCatalogoConOpciones(m, URL_OK, { soloTexto: 'true', sinAcortar: 1 })).toBe(true);
  });
});

describe('el complemento incluye la pieza base y la llama; no la copia', () => {
  const FUENTE = readFileSync(`${RAIZ_REPO}/Flujos/src/modulos/catalogo-web/boton-del-catalogo-opciones.js`, 'utf8');
  const codigo = FUENTE.split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n');
  it('llama a `cwConBotonCatalogo` y no define ninguna otra función de la pieza', () => {
    expect(codigo).toMatch(/\bcwConBotonCatalogo\(m, enlace\)/);
    expect([...codigo.matchAll(/function\s+(\w+)/g)].map((x) => x[1])).toEqual(['cwConBotonCatalogoConOpciones']);
    expect(codigo).not.toMatch(/cmEnlace|cwAcortarConRemision|cwUrlValida/);
  });
  it('su cabecera declara que se fusiona con la pieza base, con dueño y fecha', () => {
    expect(FUENTE).toMatch(/SE FUSIONA CON LA PIEZA BASE/);
    expect(FUENTE).toMatch(/«Novuchat rearquitectura»/);
    expect(FUENTE).toMatch(/2027-01-31/);
  });
});
