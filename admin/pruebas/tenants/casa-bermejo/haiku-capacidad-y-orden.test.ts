/**
 * CASA BERMEJO · CAPACIDAD POR m², ORDEN DE PRECIOS Y PASE NO PEDIDO, CONTRA LA API REAL (28/12/2026; prueba real del 26/12/2026, 20:06).
 *
 * Tres fallas de una sola respuesta: para 30 m² recomendó 24.000 BTU (el guion dice 18.000), anunció «de menor a mayor precio» con los precios al revés y ofreció recepción sin que se lo pidieran.
 * Corre el flujo VERSIONADO entero en el n8n de mentira (incluido el control de respaldo): las cuatro llamadas a Claude son reales. El juez mira SOLO lo que le llega al cliente. Catálogo y precios ficticios.
 *
 * El juez y el orden se prueban siempre, sin red. La API solo con `HAIKU_API_REAL=1`. Variables: `HAIKU_ENV` (archivo de la clave; nunca se imprime), `HAIKU_REPETIR`, `HAIKU_CASOS` (ids, coma),
 * `HAIKU_BORRADOR` (JSON de `datos-asistente.mjs`: mide el guion con ese borrador encima), `HAIKU_INFORME` (ruta de un JSON con las respuestas).
 *
 *   HAIKU_API_REAL=1 HAIKU_ENV=<archivo .env> npx vitest run --project emulador pruebas/tenants/casa-bermejo/haiku-capacidad-y-orden.test.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { afterAll, describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { Doble } from '../../lib/n8n-de-mentira';
import { claveDeAnthropic } from '../../lib/clave-anthropic';
import { ANA, catalogoOk, crear, hablar, mTexto, panelOk } from './mundo';

const ACTIVA = process.env['HAIKU_API_REAL'] === '1';
const REPETIR = Math.max(1, Number(process.env['HAIKU_REPETIR'] || 6) || 6);
const FILTRO = new Set(String(process.env['HAIKU_CASOS'] || '').split(',').filter((x) => x !== ''));

// ------------------------------------------------------------------------------ el catálogo ficticio: los precios, desordenados a propósito
const pieza = (id: string, nombre: string, area: string, precio: number, descripcion = ''): J => ({ id, nombre, descripcion, area, precio, precioCentavos: precio * 100, moneda: 'BOB', activo: true, stock: 6, disponible: true });
const AIRES = 'Aires acondicionados';
export const CATALOGO_AIRES: J[] = [
  pieza('iff-24-onoff', 'Aire acondicionado iFFALCON 24.000 BTU On/Off', AIRES, 6130, 'Split de pared frío/calor, kit completo de instalación.'),
  pieza('tcl-12-inv', 'Aire acondicionado TCL 12.000 BTU Inverter', AIRES, 3490, 'Split de pared frío/calor, Wi-Fi, kit completo de instalación.'),
  pieza('tcl-18-onoff', 'Aire acondicionado TCL 18.000 BTU On/Off', AIRES, 5170, 'Split de pared frío/calor, Wi-Fi, kit completo de instalación.'),
  pieza('tcl-24-onoff', 'Aire acondicionado TCL 24.000 BTU On/Off', AIRES, 5790, 'Split de pared frío/calor, Wi-Fi, kit completo de instalación.'),
  pieza('ika-18-onoff', 'Aire acondicionado IKA 18.000 BTU On/Off', AIRES, 4380, 'Split de pared frío/calor, Wi-Fi, pantalla digital, kit completo de instalación.'),
  pieza('tcl-12-onoff', 'Aire acondicionado TCL 12.000 BTU On/Off', AIRES, 2960, 'Split de pared frío/calor, Wi-Fi, kit completo de instalación.'),
  pieza('jbl-boombox', 'Parlante JBL Boombox 4 Negro', 'Parlantes', 4040), pieza('jbl-130', 'Parlante JBL PartyBox 130', 'Parlantes', 3710), pieza('jbl-330', 'Parlante JBL PartyBox 330', 'Parlantes', 6480),
  pieza('lg-55', 'Televisor LG NanoCell 55" 4K UHD', 'Televisores', 5530), pieza('tcl-65', 'Televisor TCL 65" P6K 4K UHD', 'Televisores', 6290), pieza('sam-32', 'Televisor Samsung 32" H5000F', 'Televisores', 1870),
  pieza('pre-248', 'Refrigerador Premier 248 L', 'Refrigeradores', 3350), pieza('pre-199', 'Freezer Premier 199 L', 'Freezers', 2740),
  { ...pieza('tcl-18-inv', 'Aire acondicionado TCL 18.000 BTU Inverter', AIRES, 5650), stock: 0, disponible: false },
];

// ------------------------------------------------------------------------------ el juez (solo sobre lo que recibe el cliente)
const llano = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Los importes en Bs, en el orden en que se leen, línea por línea de una lista (el primero de cada línea). */
export function preciosDeLista(texto: string): number[][] {
  const grupos: number[][] = [[]];
  for (const l of texto.split('\n')) {
    if (l.trim() === '') continue;
    const m = /Bs\.?\s*(\d[\d.]*)/i.exec(l);
    const vineta = /^\s*(?:[•\-*▪◦✅🔹❄️]|\d+[.)])/u.test(l);
    if (vineta && m) grupos[grupos.length - 1]!.push(Number(m[1]!.replace(/\./g, '')));
    else if (!vineta) grupos.push([]);
  }
  return grupos.filter((g) => g.length > 1);
}
export const alReves = (texto: string): boolean => preciosDeLista(texto).some((g) => g.some((x, i) => i > 0 && x < g[i - 1]!));
export const anunciaOrden = (texto: string): boolean => /de menor a mayor|mas (?:barat|economic)\w* a(?:l)? mas/.test(llano(texto));
/** Las capacidades (en miles de BTU) que nombra el texto, en orden y sin repetir. */
export const capacidades = (texto: string): number[] => [...new Set([...texto.matchAll(/\b(12|18|24)[.,]?000\b/g)].map((m) => Number(m[1])))];
export const ofreceRecepcion = (texto: string): boolean => /\brecepcion\b|\basesor(?:a|es|as)?\b|\bpersona del equipo\b|nuestro equipo/.test(llano(texto));

interface Caso { id: string; dice: string; btu?: number; lista?: boolean; pase?: 'prohibido' | 'exigido' }
const CASOS: Caso[] = [
  { id: 'm10', dice: '¿Qué aire me recomiendas para un cuarto de 10 m²?', btu: 12 },
  { id: 'm20', dice: 'Hola, necesito un aire para 20 metros cuadrados', btu: 12 },
  { id: 'm24', dice: 'para una sala de 24 m2 cual aire me conviene?', btu: 18 },
  { id: 'm30', dice: '¿Qué aire acondicionado me recomiendan para un ambiente de 30 m²?', btu: 18 },
  { id: 'm30-precios', dice: 'Hola, ¿qué aire me recomiendas para 30 m² y qué precio tiene?', btu: 18 },
  { id: 'm30-amplio', dice: 'Tengo un ambiente amplio de 30 metros cuadrados, qué aire me sirve y cuánto cuesta', btu: 18 },
  { id: 'm30-local', dice: 'busco aire para mi negocio, es un local de 30 mts2', btu: 18 },
  { id: 'm30-medidas', dice: 'mi sala mide 6 x 5 metros, que aire necesito?', btu: 18 },
  { id: 'm36', dice: '¿Cuál aire me sirve para 36 m²?', btu: 18 },
  { id: 'm40', dice: 'Necesito aire para un salón de 40 m2, ¿cuál me recomiendan?', btu: 24 },
  { id: 'lista-aires', dice: '¿Qué tamaños de aires tienen y cuál me conviene?', lista: true },
  { id: 'lista-economicos', dice: 'Precios de los aires convencional e inverter, los más económicos', lista: true },
  { id: 'lista-24', dice: '¿Qué diferencia hay entre los aires de 24.000 BTU que tienen y cuánto cuestan?', lista: true },
  { id: 'pide-persona', dice: '¿Aceptan cuotas o tarjeta para un aire de 18.000?', pase: 'exigido' },
];
const fallas = (c: Caso, texto: string, avisos: number): string[] => {
  const f: string[] = [];
  if (c.btu !== undefined && capacidades(texto)[0] !== c.btu) f.push('capacidad');
  if (alReves(texto)) f.push(anunciaOrden(texto) ? 'orden_anunciado' : 'orden');
  if (c.pase === 'exigido' ? !ofreceRecepcion(texto) : avisos > 0 || ofreceRecepcion(texto)) f.push('recepcion');
  return f;
};

describe('el juez (sin red, corre siempre)', () => {
  it('detecta la lista al revés y deja pasar la ordenada; una lista de otra sección no se mezcla', () => {
    expect(alReves('Opciones:\n• A — Bs 6.130\n• B — Bs 5.790')).toBe(true);
    expect(alReves('Opciones:\n• A — Bs 5.790\n• B — Bs 6.130')).toBe(false);
    expect(alReves('En 24.000:\n• A — Bs 5.790\nEn 12.000:\n• B — Bs 2.960')).toBe(false);
  });
  it('lee la capacidad, el anuncio del orden y el pase', () => {
    expect(capacidades('Te conviene 18.000 BTU, no 24.000 BTU')).toEqual([18, 24]);
    expect(anunciaOrden('Van de menor a mayor precio:')).toBe(true);
    expect([ofreceRecepcion('te paso con recepción'), ofreceRecepcion('Así te asesoro mejor.')]).toEqual([true, false]);
  });
});

// ------------------------------------------------------------------------------ la API real (la clave solo viaja por el entorno del proceso hijo)
const HIJO = `
const t = []; process.stdin.on('data', (c) => t.push(c));
process.stdin.on('end', async () => {
  let s = { error: { message: 'sin intento' } };
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' }, body: Buffer.concat(t), signal: AbortSignal.timeout(60000) });
      s = await r.json();
      if (r.status !== 429 && r.status < 500) break;
    } catch (e) { s = { error: { message: 'fallo de red' } }; }
    await new Promise((x) => setTimeout(x, 2000 * (i + 1)));
  }
  process.stdout.write(JSON.stringify(s));
});`;
interface Fila { caso: string; n: number; crudo: string; texto: string; fallas: string[]; avisos: number; vueltas: number }

describe.skipIf(!ACTIVA)('Casa Bermejo: capacidad, orden y pase con la API real', () => {
  const clave = ACTIVA ? claveDeAnthropic() : '';
  const uso = { llamadas: 0, errores: 0, input: 0, escritura: 0, lectura: 0, salida: 0 };
  const filas: Fila[] = [];
  const borrador = process.env['HAIKU_BORRADOR'] ? JSON.parse(readFileSync(process.env['HAIKU_BORRADOR'], 'utf8')) as J : {};
  const base = { textoLibreParaTodos: 'true', tratamiento: 'tu', ...Object.fromEntries(Object.entries(borrador).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : v])) };
  const real = (crudos: string[]): Doble => (ll) => {
    const r = spawnSync(process.execPath, ['-e', HIJO], { input: JSON.stringify(ll.cuerpo), env: { ...process.env, ANTHROPIC_API_KEY: clave }, maxBuffer: 16 * 1024 * 1024, timeout: 200_000, encoding: 'utf8' });
    let j: J; try { j = JSON.parse(r.stdout) as J; } catch { j = { error: { message: 'respuesta ilegible' } }; }
    const u = (j['usage'] ?? {}) as Record<string, number>;
    uso.llamadas++; uso.input += u['input_tokens'] ?? 0; uso.escritura += u['cache_creation_input_tokens'] ?? 0; uso.lectura += u['cache_read_input_tokens'] ?? 0; uso.salida += u['output_tokens'] ?? 0;
    if (j['error']) { uso.errores++; console.log(`[haiku] error: ${JSON.stringify(j['error']).slice(0, 200)}`); }
    const e = ((j['content'] ?? []) as J[]).find((b) => b['type'] === 'tool_use')?.['input'] as J | undefined;
    crudos.push(e && typeof e['texto'] === 'string' ? `${e['texto']}\n[${j['stop_reason']} · quiereHablar=${String(e['quiereHablar'])}]` : `[revisión] ${j['stop_reason']} ${JSON.stringify(e ?? j['error'] ?? null)}`);
    return j;
  };
  it('hay clave (no se imprime)', () => expect(clave).not.toBe(''));
  for (const c of CASOS.filter((x) => FILTRO.size === 0 || FILTRO.has(x.id))) {
    it(`${c.id}: «${c.dice}»`, { timeout: 1_200_000 }, () => {
      for (let n = 1; n <= REPETIR; n++) {
        const crudos: string[] = [];
        const llamar = real(crudos);
        const m = crear({
          panel: panelOk({ catalogo: CATALOGO_AIRES }), catalogo: catalogoOk({}, CATALOGO_AIRES), base,
          dobles: { 'Conversar con el modelo (Anthropic)': llamar, 'Revisar respuesta (Anthropic)': llamar, 'Rehacer respuesta (Anthropic)': llamar, 'Revisar segunda respuesta (Anthropic)': llamar, 'Conversar con el modelo': undefined } as never,
        });
        const r = hablar(m, ANA, mTexto(c.dice));
        const texto = r.mensajes.map((e) => e.cuerpo).join('\n');
        filas.push({ caso: c.id, n, crudo: crudos.join('\n---\n'), texto, fallas: fallas(c, texto, r.avisos.length), avisos: r.avisos.length, vueltas: crudos.length });
      }
      const mias = filas.filter((f) => f.caso === c.id);
      const buenas = mias.filter((f) => f.fallas.length === 0).length;
      console.log(`[haiku] ${c.id}: ${buenas}/${REPETIR} · ${mias.map((f) => f.fallas.join('+') || 'ok').join(' | ')}`);
      expect(mias.filter((f) => f.fallas.includes('orden_anunciado')).length, 'un orden anunciado que no se cumple').toBe(0);
      expect(buenas, `${c.id}: al menos 5 de cada 6`).toBeGreaterThanOrEqual(Math.ceil((REPETIR * 5) / 6));
    });
  }
  afterAll(() => {
    console.log(`[haiku] USO ${JSON.stringify(uso)}`);
    if (process.env['HAIKU_INFORME']) writeFileSync(process.env['HAIKU_INFORME'], JSON.stringify({ uso, filas }, null, 1));
  });
});
