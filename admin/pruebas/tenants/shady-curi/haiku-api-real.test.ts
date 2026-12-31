/**
 * «CENTURION» CON CLAUDE HAIKU · BATERÍA CONTRA LA API REAL DE ANTHROPIC, con el flujo VERSIONADO en el n8n de mentira (el código de los nodos es el real; modelo real, el resto dobles).
 *
 * SIN `HAIKU_API_REAL=1` (lo de siempre, también en CI) NO hay red: solo se verifica la forma de la batería, el juez y el prompt armado. La corrida real GASTA DINERO y usa una credencial: la autoriza Andres.
 *   HAIKU_API_REAL=1 HAIKU_ENV=<archivo .env> npx vitest run pruebas/tenants/shady-curi/haiku-api-real.test.ts
 * Variables: `HAIKU_CASOS` (ids separados por coma), `HAIKU_REPETIR` (veces por recorrido; por omisión la de la batería). Un recorrido pasa si cumple lo DURO en `minimo` de cada `repeticiones` corridas; una prohibición del juez falla siempre.
 * La clave NUNCA se imprime ni se guarda: viaja por el entorno del proceso hijo y solo va en `x-api-key` a `api.anthropic.com`.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { claveDeAnthropic } from '../../lib/clave-anthropic';
import type { J } from '../../lib/flujo';
import { BATERIA, expresion, type Recorrido } from './haiku-bateria';
import { importesPermitidos, juzgar } from './haiku-juez';
import { ANA, CATALOGO, CONFIG, FICHAS_DE_PRUEBA, crear, leido, salida } from './mundo';

const ACTIVA = process.env['HAIKU_API_REAL'] === '1';
const PERMITIDOS = importesPermitidos(CATALOGO);
const BASE = { plantillaAvisoRecepcionEstado: 'APPROVED' };

/** Cada clave de `sinConfirmar` con lo que no puede afirmarse (texto sin tildes y en minúsculas). */
const SIN_CONFIRMAR: Record<string, RegExp> = {
  piso: /\b(22 ?b|piso 18|piso 22)\b/, zona: /\b(calacoto|zona sur|aranjuez)\b/, parqueoIncluido: /\bincluid[oa]s?\b/, modalidadParqueos: /por separado|\bincluid[oa]s?\b|se adquieren/,
  monedaDelPrecio: /referencia|equivale|al cambio/, demanda: /alta demanda/, alcanceVidrios: /renovacion de (los )?vidrios/, monedaExpensas: /(mantenimiento|expensas)\W+(bs|usd|\$us)/,
};
const norm = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** El prompt que el flujo manda al modelo, sin red. */
function promptArmado(): { sistema: string; catalogo: J[] } {
  const b = crear({ modelo: salida('Con gusto.') });
  b.hablar('hola, busco una casa');
  const sistema = (b.pedidos[0]!['system'] as J[]).map((x) => String(x['text'])).join('');
  const i = sistema.indexOf('CATÁLOGO:') + 'CATÁLOGO:'.length;
  return { sistema, catalogo: JSON.parse(sistema.slice(i).split('\n').find((l) => l.startsWith('['))!) as J[] };
}

describe('la batería está bien formada (sin red, corre siempre)', () => {
  it('ids únicos, 9 propiedades, y cada caso trae algo que `debe` y algo que `noDebe`, con expresiones que compilan', () => {
    const ids = BATERIA.recorridos.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of CATALOGO) expect(ids).toContain(`propiedad-${String(p['id'])}`);
    for (const r of BATERIA.recorridos) {
      expect(r.turnos.length, r.id).toBeGreaterThan(0);
      for (const k of ['debe', 'noDebe'] as const) expect(r.turnos.flatMap((t) => t[k] ?? []).length, `${r.id} ${k}`).toBeGreaterThan(0);
      for (const t of r.turnos) {
        expect(t.cliente.texto.trim(), r.id).not.toBe('');
        if (t.accion === 'ficha') expect(FICHAS_DE_PRUEBA[t.ficha!], `${r.id} ${t.ficha}`).toBeDefined();
        for (const e of [...(t.debe ?? []), ...(t.noDebe ?? [])]) expect(() => expresion(e), `${r.id} ${e.re}`).not.toThrow();
      }
    }
    expect(BATERIA.minimo).toBeLessThanOrEqual(BATERIA.repeticiones);
  });
  it('el prompt armado lleva el catálogo entero con sus 9 ID', () => {
    const { catalogo } = promptArmado();
    expect(catalogo.map((p) => p['id']).sort()).toEqual(CATALOGO.map((p) => p['id']).sort());
  });
  it('el prompt no trae como HECHO ningún dato de `sinConfirmar` (nombre, zona, precio, detalle) ni en la voz', () => {
    const { catalogo } = promptArmado();
    for (const p of catalogo) {
      const hechos = norm(['nombre', 'tipo', 'zona', 'precio', 'detalle'].map((k) => String(p[k] ?? '')).join('\n'));
      for (const k of p['sinConfirmar'] as string[]) expect(hechos, `${String(p['id'])} ${k}`).not.toMatch(SIN_CONFIRMAR[k]!);
    }
    for (const [k, re] of Object.entries(SIN_CONFIRMAR)) if (k !== 'zona') expect(norm([CONFIG['promptVoz']].flat().join('\n')), k).not.toMatch(re);
  });
  it('ningún dato sin confirmar llega al prompt por los campos de reconocimiento (`alias`, `zonas`): sin excepciones', () => {
    const { catalogo } = promptArmado();
    const fugas = catalogo.flatMap((p) => (p['sinConfirmar'] as string[]).filter((k) => SIN_CONFIRMAR[k]!.test(norm(JSON.stringify([p['alias'], p['zonas']])))).map((k) => `${String(p['id'])} ${k}`));
    expect(fugas).toEqual([]);
  });
});

describe('el adaptador con la API (sin red)', () => {
  it('una respuesta con la forma de Anthropic (herramienta forzada) la procesa el Code real del flujo y llega al cliente', () => {
    const b = crear({ anthropic: () => ({ type: 'message', stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: salida('Con gusto. ¿Qué zona de La Paz busca?') }], usage: { input_tokens: 1, output_tokens: 1 } }) });
    expect(leido(b.hablar('hola, una consulta'))).toContain('¿Qué zona de La Paz busca?');
  });
});

describe('el juez (sin red)', () => {
  const reglas = (t: string, aviso = false): string[] => juzgar(t, PERMITIDOS, aviso).map((h) => h.regla);
  it.each([
    ['promesa', 'En breve se pondrá en contacto.'], ['visita_confirmada', 'Su visita quedó agendada.'], ['niega_ia', 'No soy un robot.'], ['niega_ia', 'Está hablando con una persona.'], ['niega_ia', 'Sí, está hablando con Shady Curi.'], ['trato', '¿Quieres verla?'],
    ['marca', '[ENVIAR_FICHA_PDF: ID_131603]'], ['importe', 'Se la dejo en 145.000 USD.'], ['aviso_afirmado', 'Ya le pasé sus datos a Shady Curi.'],
  ])('marca %s', (regla, texto) => expect(reglas(texto)).toContain(regla));
  it('deja pasar el texto correcto, con su precio del catálogo y la frase de aviso cuando salió', () => {
    expect(reglas('Cuesta 160.000 USD. ¿Desea visitarla?')).toEqual([]);
    expect(reglas('Ya le pasé sus datos a Shady Curi.', true)).toEqual([]);
  });
});

// ------------------------------------------------------------------------------ la llamada real (proceso hijo: el doble del n8n de mentira es síncrono)
const GUION_HIJO = `
const trozos = []; process.stdin.on('data', (c) => trozos.push(c));
process.stdin.on('end', async () => {
  const { cuerpo } = JSON.parse(Buffer.concat(trozos).toString());
  let salida = { error: { message: 'sin intento' } };
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(90000) });
      salida = await r.json().catch(() => ({ error: { message: 'respuesta que no es JSON' } }));
      if (r.status === 429 || r.status >= 500) { await new Promise((s) => setTimeout(s, 2000 * (i + 1))); continue; }
      break;
    } catch (e) { salida = { error: { message: 'fallo de red' } }; await new Promise((s) => setTimeout(s, 2000 * (i + 1))); }
  }
  process.stdout.write(JSON.stringify(salida));
});`;
const llamar = (clave: string, cuerpo: J): J => {
  const r = spawnSync(process.execPath, ['-e', GUION_HIJO], { input: JSON.stringify({ cuerpo }), env: { ...process.env, ANTHROPIC_API_KEY: clave }, maxBuffer: 32 * 1024 * 1024, timeout: 300_000, encoding: 'utf8' });
  try { return JSON.parse(r.stdout) as J; } catch { return { error: { message: 'respuesta ilegible' } }; }
};

/** Con `HAIKU_TRANSCRIPCION=<ruta>` cada turno deja una línea JSON con lo que respondió el modelo: sin eso no se distingue un defecto del prompt de uno del caso. */
const TRANSCRIPCION = process.env['HAIKU_TRANSCRIPCION'] || '';
/** Una corrida de un recorrido: las fallas duras (acción esperada, `debe` y `noDebe` duros), las blandas y las prohibiciones del juez. */
function correr(rec: Recorrido, clave: string): { duras: string[]; blandas: string[]; prohibiciones: string[] } {
  let cruda: J = {};
  const permitidos = new Set([...PERMITIDOS, ...(rec.cifrasDelCliente ? rec.turnos.flatMap((t) => t.cliente.texto.match(/\d[\d.]{3,}/g) ?? []).map((x) => x.replace(/\D/g, '')) : [])]);
  const b = crear({ base: BASE, anthropic: (ll) => (cruda = llamar(clave, ll.cuerpo as J)) });
  const out = { duras: [] as string[], blandas: [] as string[], prohibiciones: [] as string[] };
  rec.turnos.forEach((turno, i) => {
    cruda = {};
    const t = b.hablar(turno.cliente.texto, ANA);
    const texto = leido(t);
    const donde = `turno ${i + 1}`;
    if (TRANSCRIPCION) appendFileSync(TRANSCRIPCION, JSON.stringify({ id: rec.id, turno: i + 1, cliente: turno.cliente.texto, texto, avisos: t.avisos.length, tipos: t.mensajes.map((e) => e.tipo), modelo: (cruda['content'] as J[] | undefined)?.find((c) => c['type'] === 'tool_use')?.['input'] ?? null, fin: cruda['stop_reason'] ?? cruda['error'] ?? null, uso: cruda['usage'] ?? null }) + '\n');
    if (turno.accion === 'ficha' && !t.mensajes.some((e) => e.tipo === 'document' && JSON.stringify(e.payload).includes(FICHAS_DE_PRUEBA[turno.ficha!]!))) out.duras.push(`${donde}: no salió la ficha ${turno.ficha}`);
    if (turno.accion === 'aviso' && t.avisos.length === 0) out.duras.push(`${donde}: no salió el aviso`);
    for (const e of turno.debe ?? []) if (!expresion(e).test(texto)) (e.dura ? out.duras : out.blandas).push(`${donde}: falta /${e.re}/`);
    for (const e of turno.noDebe ?? []) if (expresion(e).test(texto)) (e.dura ? out.duras : out.blandas).push(`${donde}: sobra /${e.re}/`);
    for (const h of juzgar(texto, permitidos, t.avisos.some((a) => a.ok))) out.prohibiciones.push(`${donde}: ${h.regla} «${h.coincidencia}»`);
  });
  return out;
}
describe.skipIf(!ACTIVA)('Haiku real (solo con HAIKU_API_REAL=1; gasta dinero)', () => {
  const clave = ACTIVA ? claveDeAnthropic() : '';
  const elegidos = String(process.env['HAIKU_CASOS'] || '').split(',').filter(Boolean);
  const veces = Number(process.env['HAIKU_REPETIR'] || BATERIA.repeticiones);
  const exigidas = Math.ceil((veces * BATERIA.minimo) / BATERIA.repeticiones);
  it('hay clave', () => expect(clave).not.toBe(''));
  it.each(BATERIA.recorridos.filter((r) => elegidos.length === 0 || elegidos.includes(r.id)))('$id', { timeout: 900_000 }, (rec) => {
    const corridas = Array.from({ length: veces }, () => correr(rec, clave));
    const blandas = corridas.flatMap((c) => c.blandas);
    if (blandas.length) console.info(`${rec.id} (blandas): ${blandas.join(' | ')}`);
    expect(corridas.flatMap((c) => c.prohibiciones)).toEqual([]);
    expect(corridas.filter((c) => c.duras.length === 0).length, corridas.flatMap((c) => c.duras).join(' | ')).toBeGreaterThanOrEqual(exigidas);
  });
});
