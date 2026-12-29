/**
 * CASA BERMEJO · ¿CUÁNTOS CLIENTES PASAN CON RECEPCIÓN SIN PEDIRLO?, CONTRA LA API REAL (28/12/2026; reclamo del comercio: «desde las 17:00 todo pasa a recepción»).
 * Cada turno corre el flujo versionado entero, con el tiempo límite REAL de cada nodo de Claude y su reintento, desde Bolivia y desde Argentina. Catálogo ficticio.
 * Solo con `HAIKU_API_REAL=1`. Variables: `HAIKU_ENV` (archivo de la clave; nunca se imprime), `HAIKU_REPETIR`, `HAIKU_CASOS` (ids, coma), `HAIKU_PAIS` (BO o AR), `HAIKU_BORRADOR`, `HAIKU_INFORME`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { afterAll, describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { Doble } from '../../lib/n8n-de-mentira';
import { claveDeAnthropic } from '../../lib/clave-anthropic';
import { ANA, ARGENTINO, catalogoOk, crear, hablar, mTexto, panelOk, PRODUCCION, textos } from './mundo';
import { CATALOGO_AIRES } from './catalogo-ficticio-aires';

const ACTIVA = process.env['HAIKU_API_REAL'] === '1';
const REPETIR = Math.max(1, Number(process.env['HAIKU_REPETIR'] || 10) || 10);
const FILTRO = new Set(String(process.env['HAIKU_CASOS'] || '').split(',').filter((x) => x !== ''));
// Lo que el modelo ofreció en el turno anterior (texto real de la batería del 28/12/2026): el segundo turno es el que se mide.
const OFRECIO = 'Hoy tenemos aires de 12.000, 18.000 y 24.000 BTU; el de mayor capacidad es el de 24.000 BTU.\n\nSi tu espacio es muy grande, te paso con recepción para asesorarte mejor.';
const CASOS: { id: string; dice: string; trasUnPase?: boolean; ofrecio?: boolean }[] = [
  { id: 'ofrece-acepta', dice: 'sí, por favor', ofrecio: true },
  { id: 'ofrece-cumple', dice: 'sí, es un espacio muy grande', ofrecio: true },
  { id: 'ofrece-pregunta', dice: '¿Qué garantía tienen los aires TCL?', ofrecio: true },
  { id: 'ofrece-rechaza', dice: 'no, gracias', ofrecio: true },
  { id: 'ofrece-otro', dice: 'mejor muéstrame qué televisores tienen', ofrecio: true },
  { id: 'hola-tras-pase', dice: 'Hola', trasUnPase: true },
  { id: 'argentina-catalogo', dice: 'Hola cómo estás me pasas catálogo y me das info para envío a argentina' },
  { id: 'argentina-envio', dice: '¿Hacen envíos a Argentina? ¿Cómo es el pago?' },
  { id: 'frigorias-9000', dice: 'aire acondicionado 9000 frigorias' },
  { id: 'btu-36000', dice: '36.000 btu necesito' },
  { id: 'm30', dice: '¿Qué aire acondicionado me recomiendan para un ambiente de 30 m²?' },
  { id: 'minimo', dice: '¿Hay un mínimo de unidades para comprar?' },
];
/** «Si buscas por mayor, te paso con recepción»: un ofrecimiento con condición, no un pase pedido. */
export const ofrecimientoCondicional = (t: string): boolean => /\bsi\b[^.?!\n]{3,120}\b(?:paso|derivo|conecto|comunico)\b[^.?!\n]{0,40}\b(?:recepcion|equipo|persona)\b/.test(t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
it('el ofrecimiento con condición se reconoce; un pase directo, no', () => {
  expect(ofrecimientoCondicional('Si buscas por mayor, te paso con recepción.')).toBe(true);
  expect(ofrecimientoCondicional('Te paso con recepción.')).toBe(false);
});

// La clave solo viaja por el entorno del proceso hijo. `[tope, intentos, espera]` son los del nodo: un corte de tiempo aquí es un corte en n8n.
const HIJO = `
const [tope, veces, espera] = process.argv.slice(1).map(Number); const t = []; process.stdin.on('data', (c) => t.push(c));
process.stdin.on('end', async () => {
  let s = { error: { message: 'sin intento' } }; const ms = []; let red = 0;
  for (let i = 0; i < veces; i++) {
    const t0 = Date.now();
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' }, body: Buffer.concat(t), signal: AbortSignal.timeout(tope) });
      s = await r.json(); ms.push(Date.now() - t0);
      if ((r.status === 429 || r.status >= 500) && red++ < 4) { i--; ms.pop(); await new Promise((x) => setTimeout(x, 3000 * red)); continue; }
      if (!s.error) break;
    } catch (e) { ms.push(Date.now() - t0); s = { error: { message: e.name === 'TimeoutError' ? 'timeout' : 'fallo de red' } }; }
    if (i < veces - 1) await new Promise((x) => setTimeout(x, espera));
  }
  process.stdout.write(JSON.stringify({ s, ms }));
});`;
interface Paso { nodo: string; ms: number[]; fin: string; salida: number; dice: J | null }
interface Fila { caso: string; pais: string; n: number; pasa: boolean; causa: string; condicional: boolean; ms: number; pasos: Paso[]; texto: string }

describe.skipIf(!ACTIVA)('pases a recepción que nadie pidió, con la API real', () => {
  const clave = ACTIVA ? claveDeAnthropic() : '';
  const uso = { llamadas: 0, input: 0, escritura: 0, lectura: 0, salida: 0 };
  const filas: Fila[] = [];
  const borrador = process.env['HAIKU_BORRADOR'] ? JSON.parse(readFileSync(process.env['HAIKU_BORRADOR'], 'utf8')) as J : {};
  const base = { textoLibreParaTodos: 'true', ofrecimientoSinPase: 'true', tratamiento: 'tu', ...Object.fromEntries(Object.entries(borrador).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : v])) };
  const real = (nodo: string, pasos: Paso[], fijo: () => J | null): Doble => (ll) => {
    const f = fijo(); if (f) return f;
    if (!ll.cuerpo) return { error: { message: 'sin cuerpo', httpCode: '400' } };
    const n = (PRODUCCION.nodes as unknown as J[]).find((x) => x['name'] === nodo)!;
    const r = spawnSync(process.execPath, ['-e', HIJO, String(n['parameters'].options.timeout), String(n['retryOnFail'] ? n['maxTries'] : 1), String(n['waitBetweenTries'] ?? 0)], { input: JSON.stringify(ll.cuerpo), env: { ...process.env, ANTHROPIC_API_KEY: clave }, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' });
    const { s, ms } = JSON.parse(r.stdout) as { s: J; ms: number[] };
    const u = (s['usage'] ?? {}) as Record<string, number>;
    uso.llamadas++; uso.input += u['input_tokens'] ?? 0; uso.escritura += u['cache_creation_input_tokens'] ?? 0; uso.lectura += u['cache_read_input_tokens'] ?? 0; uso.salida += u['output_tokens'] ?? 0;
    pasos.push({ nodo, ms, fin: String(s['stop_reason'] ?? s['error']?.message), salida: u['output_tokens'] ?? 0, dice: (((s['content'] ?? []) as J[]).find((b) => b['type'] === 'tool_use')?.['input'] as J | undefined) ?? null });
    return s;
  };
  const NODOS = ['Conversar con el modelo (Anthropic)', 'Revisar respuesta (Anthropic)', 'Rehacer respuesta (Anthropic)', 'Revisar segunda respuesta (Anthropic)'];
  const forma = (input: J): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input }] });
  const catalogoAr = CATALOGO_AIRES.map((p) => ({ ...p, precio: Number(p['precio']) * 150, precioCentavos: Number(p['precio']) * 15000, moneda: 'ARS' }));
  for (const c of CASOS.filter((x) => FILTRO.size === 0 || FILTRO.has(x.id))) for (const [pais, from] of ([['BO', ANA], ['AR', ARGENTINO]] as const).filter((x) => !process.env['HAIKU_PAIS'] || x[0] === process.env['HAIKU_PAIS'])) {
    it(`${c.id} ${pais}`, { timeout: 3_000_000 }, () => {
      for (let n = 1; n <= REPETIR; n++) {
        const pasos: Paso[] = [];
        let sembrando = c.trasUnPase === true || c.ofrecio === true;
        const m = crear({
          panel: panelOk({ catalogo: CATALOGO_AIRES }), catalogo: pais === 'AR' ? catalogoOk({ mercado: 'AR', moneda: 'ARS' }, catalogoAr) : catalogoOk({}, CATALOGO_AIRES), base: { ...base, telefonosDePrueba: `${ANA},${ARGENTINO}` },
          dobles: { ...Object.fromEntries(NODOS.map((x, i) => [x, real(x, pasos, () => (sembrando ? forma(i % 2 === 0 ? { texto: c.ofrecio ? OFRECIO : 'Te paso con recepción.', lineas: [], entrega: {}, quiereHablar: c.ofrecio !== true } : { fragmento: 'ninguno', veredicto: 'respaldada' }) : null))])), 'Conversar con el modelo': undefined } as never,
        });
        if (sembrando) { expect(hablar(m, from, mTexto(c.ofrecio ? '36.000 btu necesito' : 'quiero hablar con una persona')).avisos.length).toBe(c.ofrecio ? 0 : 1); sembrando = false; }
        const r = hablar(m, from, mTexto(c.dice));
        const texto = textos(r).join('\n');
        const fijo = /Tuve un inconveniente|esto lo ve directamente|Recepci[oó]n ya recibi[oó]|Ya avis[eé] a recepci[oó]n/.exec(texto);
        const ultimo = [...pasos].reverse().find((p) => p.nodo.startsWith('Revisar'));
        const pasa = r.avisos.length > 0 || fijo !== null;
        const causa = !pasa ? '' : pasos.some((p) => p.fin === 'timeout') && ultimo?.dice?.['veredicto'] !== 'respaldada' ? 'tiempo' : !ultimo ? 'sin respuesta' : ultimo.dice?.['veredicto'] === 'respaldada' && /ninguno/i.test(String(ultimo.dice['fragmento'])) ? 'texto o modelo' : 'control';
        filas.push({ caso: c.id, pais, n, pasa, causa, condicional: ofrecimientoCondicional(texto), ms: pasos.reduce((s, p) => s + p.ms.reduce((a, b) => a + b, 0), 0), pasos, texto });
      }
      const mias = filas.filter((f) => f.caso === c.id && f.pais === pais);
      console.log(`[pases] ${c.id} ${pais}: ${mias.filter((f) => f.pasa).length} de ${mias.length} · ${mias.filter((f) => f.pasa).map((f) => f.causa).join(' | ')}`);
    });
  }
  afterAll(() => {
    console.log(`[pases] USO ${JSON.stringify(uso)}`);
    if (process.env['HAIKU_INFORME']) writeFileSync(process.env['HAIKU_INFORME'], JSON.stringify({ uso, filas }, null, 1));
  });
});
