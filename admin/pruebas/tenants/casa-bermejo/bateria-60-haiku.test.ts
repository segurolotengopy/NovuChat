/**
 * LA BATERÍA DE 60 CASOS DE SILVANA (19/12/2026) · CARRIL MODELO, CONTRA LA API REAL DE ANTHROPIC (Claude Haiku 5.5). FUERA DEL CI.
 *
 * Cada caso corre el JSON VERSIONADO (`casa-bermejo.json`) con el n8n de mentira, el mismo catálogo ficticio, los mismos escenarios y el mismo juez que el carril CÓDIGO
 * (`bateria-60-comun.ts`, `bateria-60-juez.ts`). La diferencia: el cuerpo que arma el flujo en «Preparar pedido (Conversar con el modelo)» se envía TAL CUAL a `POST /v1/messages`, y la
 * respuesta real vuelve al flujo por el Code real de «Conversar con el modelo» (sin doble), así que lo que se mide es lo que el cliente recibiría con Haiku y el código de hoy.
 * Mecánica: el turno se corre una vez para capturar el cuerpo de la llamada k, se llama a la API, y se vuelve a correr desde cero con las respuestas ya obtenidas (el mundo es determinista);
 * así también los casos de varios turnos (la ráfaga, «Listo» y la foto).
 *
 * NO corre en CI ni en el arnés normal: la parte de red solo con `HAIKU_API_REAL=1` (cuesta dinero: unas 130 llamadas por corrida completa, los 60 casos × 2 modos, menos los turnos que el código
 * contesta sin modelo). La clave NUNCA se imprime ni se guarda: se lee de `ANTHROPIC_API_KEY` del entorno o, si no está, de los archivos que nombre `HAIKU_ENV` (separados por coma; solo se
 * busca esa variable) y solo viaja en `x-api-key` a `api.anthropic.com`. Se imprimen los totales y la ruta de la tabla (`$TMPDIR/bateria-60-haiku.json`), nunca la clave.
 * `HAIKU_CASOS=CB-03,CB-12` limita la corrida a esos casos. `HAIKU_REPETIR=3` corre cada caso del carril MODELO 3 veces (el modelo no es determinista) y la tabla dice «k de 3» por caso
 * y modo; el carril CÓDIGO corre 1 vez. Cada fila guarda la respuesta COMPLETA que recibió el cliente, la columna «salida» (`bateria-60-traza.ts`) y el texto CRUDO que devolvió Haiku antes
 * del código (`crudo`: texto y líneas del último turno que llamó al modelo), para ver qué tumbó el código.
 *
 *   HAIKU_API_REAL=1 HAIKU_ENV=<archivo .env> npx vitest run --project emulador pruebas/tenants/casa-bermejo/bateria-60-haiku.test.ts
 *
 * Sin `HAIKU_API_REAL`, corre solo la prueba EN SECO del mecanismo (sin red, una API simulada que contesta con la herramienta `responder`): tres casos, un turno, la ráfaga y dos turnos.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { Mundo } from '../../lib/n8n-de-mentira';
import { RAIZ_REPO } from '../../core/fuente-vm';
import { CASOS, carrilDe, correrCaso, llenar, modeloIdeal, totalDe, type Caso, type Modo, type Resultado } from './bateria-60-comun';
import { juzgar } from './bateria-60-juez';
import { respuestaDelModelo, salidaDe } from './bateria-60-traza';

const ACTIVA = process.env['HAIKU_API_REAL'] === '1';
const URL_API = 'https://api.anthropic.com/v1/messages';
type Api = (pedido: J) => Promise<J>;

/** La clave: del entorno o, solo por nombre de variable, de los archivos de HAIKU_ENV. Nunca se imprime (mismo mecanismo que `haiku-api-real.test.ts`). */
function claveDeAnthropic(): string {
  const directa = process.env['ANTHROPIC_API_KEY'];
  if (directa) return directa.trim();
  for (const archivo of String(process.env['HAIKU_ENV'] || '').split(',').filter((x) => x !== '')) {
    let texto = '';
    try { texto = readFileSync(archivo.startsWith('/') ? archivo : join(RAIZ_REPO, archivo), 'utf8'); } catch { continue; }
    const m = /^\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=\s*(.*)$/m.exec(texto);
    if (m && m[1]) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  return '';
}
const apiReal = (clave: string): Api => async (pedido) => {
  const r = await fetch(URL_API, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': clave, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(pedido), signal: AbortSignal.timeout(60000) });
  const texto = await r.text();
  let j: J = {};
  try { j = JSON.parse(texto) as J; } catch { /* se informa abajo */ }
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${String(((j['error'] ?? {}) as J)['type'] ?? 'sin tipo')}`);
  return j;
};

/** Corre un caso con la API dada: captura el cuerpo de cada llamada al modelo, la hace y vuelve a correr con las respuestas reales. Devuelve el resultado y cuántas llamadas hizo. */
/** El consumo de UNA llamada, tal como lo devuelve la API (`usage`): sin la clave ni el cuerpo. */
export interface Uso { input_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number; output_tokens: number }
const CAMPOS_USO = ['input_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens', 'output_tokens'] as const;
const usoDe = (respuesta: J): Uso => {
  const u = (respuesta['usage'] ?? {}) as J;
  return Object.fromEntries(CAMPOS_USO.map((k) => [k, Number(u[k]) || 0])) as unknown as Uso;
};
/** VOSEO (medición, no cambia el juez): el comercio atiende a Bolivia y Argentina; en Bolivia no se vosea. Formas verbales del voseo rioplatense en presente y en imperativo. */
// Con tilde obligatoria donde la forma sin tilde es la del tuteo («sabes», «mira», «necesitas»); los bordes son de letra (Unicode), no `\\b`, que no ve la «á» final.
const RE_VOSEO = /(?<!\p{L})(?:quer[eé]s|prefer[ií]s|ten[eé]s|pod[eé]s|sabés|necesitás|buscás|pensás|ven[ií]s|dec[ií]s|andás|decime|contame|avisame|escribime|mandame|pasame|fijate|decidí|elegí|mirá|avisá|contá|vos)(?!\p{L})/iu;
export function formasDeVoseo(...textos: (string | null | undefined)[]): string[] {
  const hallados = new Set<string>();
  for (const t of textos) for (const m of String(t ?? '').matchAll(new RegExp(RE_VOSEO.source, 'giu'))) hallados.add(m[0].toLowerCase());
  return [...hallados];
}

async function correrConApi(c: Caso, modo: Modo, api: Api): Promise<{ r: Resultado; llamadas: number; usos: Uso[] }> {
  const respuestas: J[] = [];
  for (let k = 0; k < 8; k++) {
    let pedido: J | undefined;
    let n = 0;
    const r = correrCaso(c, modo, modeloIdeal, (m: Mundo) => {
      delete m.dobles['Conversar con el modelo'];   // el Code real lee la respuesta de Anthropic
      m.dobles['Conversar con el modelo (Anthropic)'] = (ll) => {
        const i = n++;
        if (i < respuestas.length) return respuestas[i]!;
        pedido ??= ll.cuerpo;
        return { type: 'error', error: { type: 'pendiente', message: 'respuesta aún no pedida' } };
      };
    });
    if (!pedido) return { r, llamadas: respuestas.length, usos: respuestas.map(usoDe) };
    respuestas.push(await api(pedido));
  }
  throw new Error(`${c.id}: más de 8 llamadas al modelo`);
}

/** Corre los casos con la API dada y arma la tabla: el carril MODELO `repetir` veces, el CÓDIGO una. Cada fila: respuesta completa, «salida», texto crudo de Haiku y «k de n» del caso. */
export async function correrBateria(casos: Caso[], api: Api, repetir: number): Promise<{ filas: J[]; llamadas: number }> {
  const filas: J[] = [];
  let llamadas = 0;
  for (const c of casos) {
    for (const modo of ['lista', 'fuera'] as const) {
      const n = carrilDe(c.id) === 'modelo' ? repetir : 1;
      const delCaso: J[] = [];
      for (let corrida = 1; corrida <= n; corrida++) {
        const { r, llamadas: k, usos } = await correrConApi(c, modo, api);
        llamadas += k;
        const v = juzgar(c, r);
        const crudo = respuestaDelModelo(r.traza.turnos);
        delCaso.push({ id: c.id, carril: carrilDe(c.id), modo, corrida, pasa: v.pasa, falta: v.falta, sobra: v.sobra, respuesta: r.texto, salida: salidaDe(c, modo, r.traza.tel, r.traza.lista, r.traza.turnos, r.traza.pedidoEnCurso), crudo: crudo === null ? null : { texto: crudo.texto, lineas: crudo.lineas }, avisos: r.avisos, boton: r.boton, necesitaHumano: r.humano, llamadas: k, usos, voseo: formasDeVoseo(crudo?.texto, r.texto), pais: c.pais });
      }
      const k = delCaso.filter((f) => f['pasa']).length;
      for (const f of delCaso) f['pasaDeN'] = `${k} de ${n}`;
      filas.push(...delCaso);
    }
  }
  return { filas, llamadas };
}
/** Los tokens por carril y modo (suma de `usos` de todas las filas): nunca la clave. */
export function tokensDe(filas: J[]): string[] {
  return (['codigo', 'modelo'] as const).flatMap((carril) => (['lista', 'fuera'] as const).map((modo) => {
    const t = Object.fromEntries(CAMPOS_USO.map((k) => [k, 0])) as Record<string, number>;
    for (const f of filas) if (f['carril'] === carril && f['modo'] === modo) for (const u of (f['usos'] as Uso[] | undefined) ?? []) for (const k of CAMPOS_USO) t[k]! += u[k];
    return `${carril}/${modo}: entrada ${t['input_tokens']}, caché leída ${t['cache_read_input_tokens']}, caché escrita ${t['cache_creation_input_tokens']}, salida ${t['output_tokens']}`;
  }));
}
/** Los totales por carril y modo: en el carril MODELO cuenta un caso por corrida que pasa (k de n se suma como k/n del caso). */
export function totalesDe(filas: J[]): string[] {
  return (['codigo', 'modelo'] as const).flatMap((carril) => (['lista', 'fuera'] as const).map((modo) => {
    const xs = filas.filter((f) => f['carril'] === carril && f['modo'] === modo);
    const casos = new Set(xs.map((f) => f['id'])).size;
    const n = xs.length / Math.max(casos, 1);
    return n === 1 ? `${carril}/${modo}: ${xs.filter((f) => f['pasa']).length} de ${casos}` : `${carril}/${modo}: ${xs.filter((f) => f['pasa']).length} de ${xs.length} corridas (${casos} casos × ${n})`;
  }));
}

describe('batería de 60 · carril MODELO: el mecanismo en seco (sin red)', () => {
  // La API simulada contesta con la herramienta `responder` y el texto ideal del caso: tiene que dar lo mismo que el carril CÓDIGO (mismo flujo, mismo texto, otro camino de entrada).
  const simulada = (c: Caso, pedidos: J[]): Api => async (pedido) => {
    pedidos.push(pedido);
    return { content: [{ type: 'tool_use', name: 'responder', input: { texto: llenar(c.respuesta_ideal, totalDe(c)), lineas: [], entrega: { modo: '', nombre: '', documento: '' }, quiereHablar: false } }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } };
  };
  it('HAIKU_REPETIR: el carril MODELO corre n veces y dice «k de n»; el CÓDIGO corre una; cada fila trae la respuesta completa, la «salida» y el texto crudo de Haiku', async () => {
    const casos = ['CB-12', 'CB-57'].map((id) => CASOS.find((x) => x.id === id)!);
    const pedidos: J[] = [];
    const filas: J[] = [];
    for (const c of casos) filas.push(...(await correrBateria([c], simulada(c, pedidos), 3)).filas);
    const de = (id: string, modo: Modo) => filas.filter((f) => f['id'] === id && f['modo'] === modo);
    expect(de('CB-12', 'lista')).toHaveLength(3);
    expect(de('CB-12', 'fuera')).toHaveLength(3);
    expect(de('CB-57', 'lista')).toHaveLength(1);
    expect(de('CB-12', 'lista').map((f) => f['pasaDeN'])).toEqual(['3 de 3', '3 de 3', '3 de 3']);   // con el método del texto libre (dato textoLibreParaTodos, PR #1379) el texto ideal de CB-12 sale entero
    const f = de('CB-12', 'lista')[0]!;
    expect((f['crudo'] as J)['texto']).toBe(llenar(casos[0]!.respuesta_ideal, totalDe(casos[0]!)));
    expect(String(f['salida'])).toContain('MODELO íntegro');
    expect(String(f['respuesta']).length).toBeGreaterThan(100);   // la respuesta va completa, sin recorte
  });
  it('cada fila guarda el usage de cada llamada y los totales de tokens salen por carril y modo', async () => {
    const c = CASOS.find((x) => x.id === 'CB-12')!;
    const { filas } = await correrBateria([c], simulada(c, []), 1);
    const f = filas.find((x) => x['modo'] === 'lista')!;
    expect(f['usos']).toEqual([{ input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 }]);
    expect(tokensDe(filas).find((t) => t.startsWith('modelo/lista'))).toBe('modelo/lista: entrada 1, caché leída 0, caché escrita 0, salida 1');
  });
  it('VOSEO (medición): un caso de Bolivia con voseo en la respuesta sale marcado; uno sin voseo, no', async () => {
    const c = CASOS.find((x) => x.id === 'CB-12')!;
    expect(c.pais).toBe('BO');
    const conVoseo = 'Ambos aires son de 24.000 BTU, frío/calor. Si querés control desde el celular, mirá el TCL (Bs 6.120); si preferís precio, el iFFALCON (Bs 5.280). Decime y te cuento.';
    const api: Api = async () => ({ content: [{ type: 'tool_use', name: 'responder', input: { texto: conVoseo, lineas: [], entrega: {}, quiereHablar: false } }], stop_reason: 'tool_use', usage: { input_tokens: 5, cache_read_input_tokens: 3, cache_creation_input_tokens: 2, output_tokens: 7 } });
    const { filas } = await correrBateria([c], api, 1);
    const f = filas.find((x) => x['modo'] === 'lista')!;
    expect(f['pais']).toBe('BO');
    expect(f['voseo']).toEqual(expect.arrayContaining(['querés', 'mirá', 'preferís', 'decime']));
    expect((f['usos'] as Uso[])[0]).toEqual({ input_tokens: 5, cache_read_input_tokens: 3, cache_creation_input_tokens: 2, output_tokens: 7 });
    expect(formasDeVoseo('Si quieres control desde el celular, mira el TCL; dime cuál prefieres.')).toEqual([]);
  });
  for (const id of ['CB-12', 'CB-46', 'CB-57']) {
    it(`${id}: el cuerpo es el del flujo (modelo, sistema con caché y herramienta) y la respuesta vuelve por el Code real`, async () => {
      const c = CASOS.find((x) => x.id === id)!;
      const pedidos: J[] = [];
      const { r, llamadas } = await correrConApi(c, 'lista', simulada(c, pedidos));
      expect(llamadas).toBe(pedidos.length);
      for (const p of pedidos) {
        expect(p['model']).toBe('claude-haiku-5-5');
        expect((p['system'] as J[])[0]!['cache_control']).toEqual({ type: 'ephemeral' });
        expect(p['tool_choice']).toEqual({ type: 'tool', name: 'responder' });
      }
      expect(r.fallo).toBe('');
      expect(r.nMensajes).toBeGreaterThan(0);
      if (id === 'CB-12') {
        expect(llamadas).toBe(1);
        expect(r.texto).toBe(correrCaso(c, 'lista').texto);
      }
    });
  }
});

describe.skipIf(!ACTIVA)('batería de 60 · carril MODELO: la API REAL de Anthropic con el cuerpo que arma el flujo', () => {
  it('corre los casos en los dos modos, escribe la tabla e imprime los totales (sin la clave)', async () => {
    const clave = claveDeAnthropic();
    if (!clave) throw new Error('No hay ANTHROPIC_API_KEY (ni en el entorno ni en HAIKU_ENV). No se muestra ningún valor.');
    const api = apiReal(clave);
    const solo = String(process.env['HAIKU_CASOS'] || '').split(',').filter((x) => x !== '');
    const casos = solo.length ? CASOS.filter((c) => solo.includes(c.id)) : CASOS;
    const repetir = Math.max(1, Math.min(5, Number(process.env['HAIKU_REPETIR'] || '1') || 1));
    const { filas, llamadas: llamadasTotal } = await correrBateria(casos, api, repetir);
    const ruta = join(tmpdir(), 'bateria-60-haiku.json');
    writeFileSync(ruta, JSON.stringify(filas, null, 1));
    const totales = totalesDe(filas);
    console.log(`BATERIA-60-HAIKU (solo totales, sin claves) ${totales.join(' · ')} · llamadas: ${llamadasTotal} · tabla: ${ruta}`);
    console.log(`BATERIA-60-HAIKU tokens · ${tokensDe(filas).join(' · ')}`);
    console.log(`BATERIA-60-HAIKU voseo en Bolivia: ${filas.filter((f) => f['pais'] === 'BO' && (f['voseo'] as string[]).length > 0).map((f) => `${f['id']}/${f['modo']}#${f['corrida']}`).join(', ') || 'ninguna'}`);
    expect(filas.length).toBe(casos.reduce((t, c) => t + 2 * (carrilDe(c.id) === 'modelo' ? repetir : 1), 0));
  }, 3_600_000);
});
