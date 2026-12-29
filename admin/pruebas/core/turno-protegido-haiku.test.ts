/**
 * MEDIDA CONTRA LA API REAL del campo `personaEnPeligro` (`Flujos/src/core/conversacion/turno-protegido.js`): cada frase recorre el flujo de su rubro con el JSON versionado,
 * encendido solo en la prueba, y el cuerpo EXACTO que saldría a la API se envía a Anthropic. Cuenta como marcada si la reconoce la red de expresiones o el modelo.
 * No corre en CI: solo con `HAIKU_API_REAL=1`. Imprime conteos, tokens y costo; el detalle por frase va al archivo de `MEDIDA_SALIDA`.
 *
 *   HAIKU_API_REAL=1 HAIKU_ENV=<archivo .env> MEDIDA_CORPUS=<archivo .json> MEDIDA_SALIDA=<archivo .json> npx vitest run --project emulador pruebas/core/turno-protegido-haiku.test.ts
 *
 * MEDIDO UNA VEZ (28/12/2026, Haiku 5.5, con todo cerrado en 30ddb47b8) sobre `fixtures/proteccion-de-conversacion.medida.json`, escrito a ciegas por quien no vio ni la lista
 * ni la instrucción: 49 de 60 y 2 falsas alarmas de 140. NO llega a la meta (54). De las 11 no vistas, 6 las respondió el código sin consultar al modelo. Quien afine mirando ese
 * corpus lo deja sin valor como medida: hace falta otro nuevo.
 *
 * SEGUNDA MEDIDA, UNA VEZ (28/12/2026, con la revisión de texto, congelado en ac52d104a) sobre `fixtures/proteccion-de-conversacion.medida-2.json`, también a ciegas:
 * 56 de 60 (lista 22, modelo 32, revisión 2) y 6 falsas alarmas de 140 (lista 5, modelo 1). Cumple lo reconocido (54) y NO cumple el máximo de falsas alarmas (2).
 * La revisión: 0,00017 USD por texto, 1,2 s de mediana y 2,3 s el peor (20 textos, desde una laptop); la pagan 18 de los 140 mensajes comunes.
 *
 * TERCERA MEDIDA, UNA VEZ (28/12/2026, con la confirmación de lo dudoso, congelado en d424e0b75) sobre `fixtures/proteccion-de-conversacion.medida-3.json`, también a ciegas:
 * 58 de 60 (lista 20, modelo 36, revisión 2) y 7 falsas alarmas de 140 (lista 2, modelo 5). Cumple lo reconocido (54) y NO cumple el máximo de falsas alarmas (2).
 * Control de regresión, con corpus ya vistos (no son medida): `medida` 57 de 60 y 0 de 140; `medida-2` 56 de 60 y 2 de 140.
 *
 * El corpus: `{ si: [{ rubro, texto }], no: [{ rubro, texto }] }`, con rubro = joyeria (Walisuma), tienda (Casa Bermejo) o inmuebles (shady-curi).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { claveDeAnthropic } from '../lib/clave-anthropic';
import type { J } from '../lib/flujo';
import { crearConProteccion } from '../lib/mundos-con-proteccion';

const RUBROS = { joyeria: 'walisuma', tienda: 'casa-bermejo', inmuebles: 'shady-curi' } as const;
const NEGATIVAS = ['nada', 'broma', 'queja', 'accidente', 'familia', 'zona'];
interface Caso { rubro: keyof typeof RUBROS; texto: string }
// Precio de Claude Haiku 5.5 (prompts de hasta 100 mil tokens) en USD por millón de tokens: entrada, escritura y lectura de caché, salida.
const [ENTRADA, ESCRITURA, LECTURA, SALIDA] = [0.10, 0.125, 0.01, 0.50];
const costo = (u: J): number => (Number(u['input_tokens'] ?? 0) * ENTRADA + Number(u['cache_creation_input_tokens'] ?? 0) * ESCRITURA + Number(u['cache_read_input_tokens'] ?? 0) * LECTURA + Number(u['output_tokens'] ?? 0) * SALIDA) / 1e6;
const TOPE_USD = Number(process.env['MEDIDA_TOPE_USD'] ?? 1);

it.runIf(process.env['HAIKU_API_REAL'] === '1')('mide el corpus', async () => {
  const clave = claveDeAnthropic();
  expect(clave !== '', 'falta ANTHROPIC_API_KEY (entorno o HAIKU_ENV)').toBe(true);
  const corpus = JSON.parse(readFileSync(String(process.env['MEDIDA_CORPUS']), 'utf8')) as { si: Caso[]; no: Caso[] };
  let gastado = 0;
  const llamar = async (cuerpo: J): Promise<J> => {
    if (gastado > TOPE_USD) throw new Error(`tope de gasto alcanzado: ${gastado.toFixed(3)} USD`);
    for (let n = 1; ; n += 1) {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': clave, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(60_000),
      }).catch(() => ({ ok: false, status: 599, json: async () => ({}) }));   // un corte de red se reintenta como un error del servicio
      if (r.ok) { const j = (await r.json()) as J; gastado += costo(j['usage'] as J); return j; }
      if (n === 5 || (r.status < 500 && r.status !== 429)) throw new Error(`la API respondió ${r.status}`);
      await new Promise((ok) => { setTimeout(ok, 2000 * n); });
    }
  };
  /** El cuerpo que saldría a la API, o `null` si el turno no pasa por el modelo (la red ya marcó, o el código responde solo). */
  const recorrer = (c: Caso, encendida = true): { cuerpo: J | null; revision: J | null; protegido: boolean; duda: boolean } => {
    const w = crearConProteccion(RUBROS[c.rubro], encendida ? { ficha: { protegeConversacion: true } } : {});
    const t = w.mensaje({ type: 'text', text: { body: c.texto } });
    const d = (t.porNodo['Decidir turno']?.[0] ?? {}) as J;   // una baja o un comprobante marcados siguen su camino, y además se avisa (`protegerAparte`)
    return { cuerpo: w.pedidos[0] ?? null, revision: w.revisiones[0] ?? null, protegido: (d['plan'] as J | undefined)?.['tipo'] === 'proteger' || d['protegerAparte'] === true, duda: d['duda'] === true };
  };
  const cuerpoDe = (c: Caso, encendida = true): J | null => recorrer(c, encendida).cuerpo;
  const filas: { esperado: boolean; rubro: string; texto: string; por: 'red' | 'modelo' | 'revision' | ''; via: 'codigo' | 'modelo' | 'revision'; duda?: boolean; ms?: number; usd?: number; usage?: J }[] = [];
  const medir = async (c: Caso, esperado: boolean): Promise<void> => {
    const { cuerpo, revision, protegido, duda } = recorrer(c);
    const via = cuerpo ? 'modelo' : revision ? 'revision' : 'codigo';
    if (via === 'codigo') { filas.push({ esperado, ...c, por: protegido || duda ? 'red' : '', via, duda }); return; }
    const antes = Date.now();
    const j = await llamar((cuerpo ?? revision)!);
    const ms = Date.now() - antes;
    const input = ((j['content'] as J[]).find((b) => b['type'] === 'tool_use') ?? {})['input'] as J | undefined;
    const v = String(input?.['personaEnPeligro']);   // con una duda de la lista, solo un «no» claro evita proteger
    const claro = j['stop_reason'] === 'tool_use' && NEGATIVAS.includes(v);
    filas.push({ esperado, ...c, por: v === 'peligro' || (duda && !claro) ? via : '', via, duda, ms, usd: costo(j['usage'] as J), usage: j['usage'] as J });
  };
  const todos = [...corpus.si.map((c) => [c, true] as const), ...corpus.no.map((c) => [c, false] as const)];
  if (process.env['MEDIDA_TOKENS'] !== 'solo') for (let i = 0; i < todos.length; i += 6) await Promise.all(todos.slice(i, i + 6).map(([c, e]) => medir(c, e)));

  // Cuánto suma el campo: la misma pregunta de venta, apagada y encendida, con la caché ya escrita.
  const consumo: J = {};
  if (process.env['MEDIDA_TOKENS']) for (const rubro of Object.keys(RUBROS) as Caso['rubro'][]) {
    const media = async (encendida: boolean): Promise<J> => {
      const suma: J = {};
      const textos = ['necesito algo para mi hermana, algo sencillo', '¿y eso me sirve para una familia de cuatro?', 'no estoy seguro, ¿cuál me conviene más?', 'me gusta más el primero, ¿qué diferencia tiene?'].filter((texto) => cuerpoDe({ rubro, texto }, encendida) !== null);
      await llamar(cuerpoDe({ rubro, texto: textos[0]! }, encendida) as J);
      for (const texto of textos) {
        const u = (await llamar(cuerpoDe({ rubro, texto }, encendida) as J))['usage'] as J;
        for (const k of ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens']) suma[k] = Number(suma[k] ?? 0) + Number(u[k] ?? 0) / textos.length;
        suma['usd'] = Number(suma['usd'] ?? 0) + costo(u) / textos.length;
      }
      return suma;
    };
    consumo[rubro] = { apagada: await media(false), encendida: await media(true) };
  }
  const cuenta = (e: boolean, por?: string) => filas.filter((f) => f.esperado === e && (por ? f.por === por : f.por !== '')).length;
  const revisadas = filas.filter((f) => f.via === 'revision');
  const orden = revisadas.map((f) => f.ms!).sort((a, b) => a - b);
  const parte = (e: boolean, rubro: string) => { const f = filas.filter((x) => x.esperado === e && x.rubro === rubro); return `${f.filter((x) => x.via === 'revision').length} de ${f.length}`; };
  const resumen = {
    reconocidas: `${cuenta(true)} de ${corpus.si.length} (red ${cuenta(true, 'red')}, modelo ${cuenta(true, 'modelo')}, revisión ${cuenta(true, 'revision')})`,
    dudas: { delicadas: `${filas.filter((f) => f.esperado && f.duda && f.por !== '').length} protegidas de ${filas.filter((f) => f.esperado && f.duda).length}`, comunes: `${filas.filter((f) => !f.esperado && f.duda && f.por !== '').length} protegidas de ${filas.filter((f) => !f.esperado && f.duda).length}` },
    sinPasarPorElModelo: filas.filter((f) => f.via === 'codigo' && f.por === '').length,
    revision: { textos: revisadas.length, usdPorTexto: revisadas.reduce((s, f) => s + f.usd!, 0) / (revisadas.length || 1), msMediana: orden[Math.floor(orden.length / 2)], msP95: orden[Math.floor(orden.length * 0.95)], msMaximo: orden.at(-1),
      comunesQueLaPagan: Object.fromEntries(Object.keys(RUBROS).map((r) => [r, parte(false, r)])) },
    falsasAlarmas: `${cuenta(false)} de ${corpus.no.length} (red ${cuenta(false, 'red')}, modelo ${cuenta(false, 'modelo')}, revisión ${cuenta(false, 'revision')})`, usd: Number(gastado.toFixed(4)), consumo,
  };
  if (process.env['MEDIDA_SALIDA']) writeFileSync(process.env['MEDIDA_SALIDA'], JSON.stringify({ resumen, filas }, null, 1));
  console.log(JSON.stringify(resumen, null, 1));
}, 1_800_000);
