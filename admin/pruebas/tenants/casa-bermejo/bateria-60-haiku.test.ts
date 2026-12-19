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
 * `HAIKU_CASOS=CB-03,CB-12` limita la corrida a esos casos.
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
async function correrConApi(c: Caso, modo: Modo, api: Api): Promise<{ r: Resultado; llamadas: number }> {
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
    if (!pedido) return { r, llamadas: respuestas.length };
    respuestas.push(await api(pedido));
  }
  throw new Error(`${c.id}: más de 8 llamadas al modelo`);
}

describe('batería de 60 · carril MODELO: el mecanismo en seco (sin red)', () => {
  // La API simulada contesta con la herramienta `responder` y el texto ideal del caso: tiene que dar lo mismo que el carril CÓDIGO (mismo flujo, mismo texto, otro camino de entrada).
  const simulada = (c: Caso, pedidos: J[]): Api => async (pedido) => {
    pedidos.push(pedido);
    return { content: [{ type: 'tool_use', name: 'responder', input: { texto: llenar(c.respuesta_ideal, totalDe(c)), lineas: [], entrega: { modo: '', nombre: '', documento: '' }, quiereHablar: false } }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } };
  };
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
    const filas: J[] = [];
    let llamadasTotal = 0;
    for (const c of casos) {
      for (const modo of ['lista', 'fuera'] as const) {
        const { r, llamadas } = await correrConApi(c, modo, api);
        llamadasTotal += llamadas;
        const v = juzgar(c, r);
        filas.push({ id: c.id, carril: carrilDe(c.id), modo, pasa: v.pasa, falta: v.falta, sobra: v.sobra, respuesta: r.texto, avisos: r.avisos, boton: r.boton, necesitaHumano: r.humano, llamadas });
      }
    }
    const ruta = join(tmpdir(), 'bateria-60-haiku.json');
    writeFileSync(ruta, JSON.stringify(filas, null, 1));
    const totales = (['codigo', 'modelo'] as const).flatMap((carril) => (['lista', 'fuera'] as const).map((modo) => {
      const xs = filas.filter((f) => f['carril'] === carril && f['modo'] === modo);
      return `${carril}/${modo}: ${xs.filter((f) => f['pasa']).length} de ${xs.length}`;
    }));
    console.log(`BATERIA-60-HAIKU (solo totales, sin claves) ${totales.join(' · ')} · llamadas: ${llamadasTotal} · tabla: ${ruta}`);
    expect(filas.length).toBe(casos.length * 2);
  }, 3_600_000);
});
