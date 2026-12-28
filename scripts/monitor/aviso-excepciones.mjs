#!/usr/bin/env node
/**
 * AVISO ANTICIPADO DE LAS EXCEPCIONES CON FECHA DE LAS PRUEBAS (28/12/2026). Documento: docs/arquitectura/excepciones-con-fecha.md
 *
 * Una excepción vencida deja en rojo el CI de main sin que ningún cambio lo provoque y bloquea toda fusión y publicación. Este script carga los
 * REGISTROS de verdad (los módulos de `admin/pruebas/`, no una copia de sus fechas) y dice cuáles vencen en 30, 14, 7 y 3 días.
 *
 *   node scripts/monitor/aviso-excepciones.mjs informe [--hoy=AAAA-MM-DD] [--salida=informe.json]
 *       Sin red ni token. Imprime el informe en Markdown y, con --salida, lo deja en JSON. Sale 2 si el inventario no se puede leer.
 *   node scripts/monitor/aviso-excepciones.mjs issue --informe=informe.json
 *       Abre, actualiza o cierra UNA Issue (GH_TOKEN y GITHUB_REPOSITORY). No carga código de las pruebas: solo lee el JSON del paso anterior.
 *
 * Sin dependencias: necesita Node 22.18 o posterior (quita los tipos de TypeScript al importar y trae `registerHooks`).
 * La Issue es pública: lleva solo el registro, cuántas excepciones y la fecha, que ya están en el repositorio.
 */
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { isBuiltin, registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

/**
 * Los archivos (relativos a `admin/pruebas/`) que declaran excepciones con fecha. `aviso-excepciones.test.ts` falla si aparece otro fuera de aquí.
 * Cada uno con su `import` literal: así la frontera de zonas ve de qué depende este script.
 */
const CARGADORES = {
  'core/entregas.test.ts': () => import('../../admin/pruebas/core/entregas.test.ts'),
  'core/migracion/excepciones.ts': () => import('../../admin/pruebas/core/migracion/excepciones.ts'),
  'core/ux/baja.ts': () => import('../../admin/pruebas/core/ux/baja.ts'),
  'core/ux/identidad.ts': () => import('../../admin/pruebas/core/ux/identidad.ts'),
  'core/ux/piezas-de-catalogo.ts': () => import('../../admin/pruebas/core/ux/piezas-de-catalogo.ts'),
  'core/ux/estandar-venta.ts': () => import('../../admin/pruebas/core/ux/estandar-venta.ts'),
  'core/ux-catalogo.test.ts': () => import('../../admin/pruebas/core/ux-catalogo.test.ts'),
  'core/nombres-unicos.test.ts': () => import('../../admin/pruebas/core/nombres-unicos.test.ts'),
};
export const FUENTES = Object.keys(CARGADORES);

/** Con cuántos días de anticipación se avisa. */
export const TRAMOS = [3, 7, 14, 30];
export const TITULO = 'Excepciones de las pruebas por vencer';
const AUTOR = 'github-actions[bot]';
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const DIA_MS = 86_400_000;

/** Los días de calendario entre dos fechas AAAA-MM-DD. Lanza ante una fecha que no existe. */
export function diasEntre(desde, hasta) {
  const ms = [desde, hasta].map((f) => {
    const t = FECHA.test(f) ? Date.parse(`${f}T00:00:00Z`) : NaN;
    if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== f) throw new Error(`«${f}» no es una fecha AAAA-MM-DD`);
    return t;
  });
  return (ms[1] - ms[0]) / DIA_MS;
}

/** Hoy en La Paz (UTC-4 fijo). */
export const hoyLaPaz = (ahoraMs = Date.now()) => new Date(ahoraMs - 4 * 3_600_000).toISOString().slice(0, 10);

/** El tramo de una excepción: 0 (vence hoy o ya venció), 3, 7, 14, 30, o null si falta más. */
export function tramoDe(dias) {
  if (dias <= 0) return 0;
  return TRAMOS.find((t) => dias <= t) ?? null;
}

/** Las excepciones con `vence` que un módulo EXPORTA: `[{ registro, clave, vence }]`. De una lista, la clave es la posición. Las permanentes (sin `vence`) no cuentan. */
export function excepcionesDelModulo(archivo, exportado) {
  const salida = [];
  for (const [nombre, valor] of Object.entries(exportado)) {
    if (!valor || typeof valor !== 'object') continue;
    for (const [clave, e] of Object.entries(valor)) {
      if (!e || typeof e !== 'object' || e.vence === undefined) continue;
      salida.push({ registro: `${archivo} · ${nombre}`, clave, vence: String(e.vence) });
    }
  }
  return salida;
}

/** Carga los módulos de `CARGADORES` y reúne todas sus excepciones. Una fuente que no carga o que no aporta ninguna es un error: el aviso no calla. */
export async function reunir() {
  if (!process.features.typescript) {
    throw new Error(`Node ${process.version} no carga los registros en TypeScript: hace falta 22.18 o posterior`);
  }
  // `vitest` se sustituye por funciones que no hacen nada: importar una suite no la corre. Ninguna otra dependencia se admite.
  const nada = 'data:text/javascript,' + encodeURIComponent(
    'const f = new Proxy(function () {}, { get: () => f, apply: () => f });'
    + ['describe', 'it', 'test', 'expect', 'vi', 'beforeAll', 'beforeEach', 'afterAll', 'afterEach'].map((n) => `export const ${n} = f;`).join(''));
  const ganchos = registerHooks({
    resolve(especificador, contexto, siguiente) {
      if (especificador === 'vitest') return { url: nada, shortCircuit: true };
      const relativo = /^\.{1,2}\//.test(especificador);
      if (!relativo && !/^(node:|file:|data:)/.test(especificador) && !isBuiltin(especificador)) {
        throw new Error(`los registros no pueden depender de «${especificador}»: el aviso corre sin instalar nada`);
      }
      return siguiente(relativo && !/\.(ts|mts|js|mjs|cjs|json)$/.test(especificador) ? `${especificador}.ts` : especificador, contexto);
    },
  });
  try {
    const todas = [];
    for (const [f, cargar] of Object.entries(CARGADORES)) {
      const propias = excepcionesDelModulo(f, await cargar());
      if (!propias.length) throw new Error(`${f}: no aporta ninguna excepción con fecha; si ya no tiene, quítelo de CARGADORES`);
      todas.push(...propias);
    }
    return todas;
  } finally {
    ganchos.deregister();
  }
}

/** Agrupa por fecha y registro lo que vence en 30 días o menos. */
export function armarInforme(excepciones, hoy) {
  const grupos = new Map();
  for (const { registro, clave, vence } of excepciones) {
    let dias;
    try { dias = diasEntre(hoy, vence); } catch (e) { throw new Error(`${registro} · ${clave}: ${e.message}`); }
    const tramo = tramoDe(dias);
    if (tramo === null) continue;
    const id = `${vence} ${registro}`;
    const g = grupos.get(id) ?? { vence, registro, dias, tramo, cuantas: 0 };
    g.cuantas += 1;
    grupos.set(id, g);
  }
  const porVencer = [...grupos.values()].sort((a, b) => a.vence.localeCompare(b.vence) || a.registro.localeCompare(b.registro));
  const proxima = excepciones.map((e) => e.vence).sort()[0] ?? null;
  return { hoy, total: excepciones.length, proxima, porVencer };
}

/** Qué se avisó ya: cambia solo cuando algo ENTRA en un tramo, no cada día. */
export const huellaDe = (informe) => informe.porVencer.map((g) => `${g.vence}/${g.tramo}/${g.registro}`);
const huellaEnTexto = (texto) => {
  const m = /<!-- avisado: (\[.*\]) -->/.exec(String(texto ?? ''));
  try { return m ? JSON.parse(m[1]) : []; } catch { return []; }
};

const enDias = (g) => (g.dias < 0 ? `VENCIÓ hace ${-g.dias} d` : g.dias === 0 ? 'VENCE HOY' : `en ${g.dias} d`);
const lineas = (grupos) => ['| Vence | Falta | Cuántas | Registro (`admin/pruebas/`) |', '|---|---|---|---|',
  ...grupos.map((g) => `| ${g.vence} | ${enDias(g)} | ${g.cuantas} | \`${g.registro}\` |`)];

/** El texto de la Issue y del resumen de la corrida. */
export function textoDelInforme(informe) {
  const cuenta = informe.porVencer.reduce((n, g) => n + g.cuantas, 0);
  if (!cuenta) return `Ninguna de las ${informe.total} excepciones con fecha vence en ${Math.max(...TRAMOS)} días o menos (la próxima, el ${informe.proxima}). Medido el ${informe.hoy}.`;
  return [
    `**${cuenta} de ${informe.total} excepciones vencen en ${Math.max(...TRAMOS)} días o menos.** Medido el ${informe.hoy}.`, '',
    'El día que una vence, el CI de `main` queda en rojo sin ningún cambio y bloquea toda fusión y publicación. Los registros más estrictos ya fallan desde las 20:00 (La Paz) del día anterior.', '',
    ...lineas(informe.porVencer), '',
    'Cómo se cierran o se renuevan: `docs/arquitectura/excepciones-con-fecha.md`. Esta Issue se actualiza sola cada día y se cierra sola.', '',
    `<!-- avisado: ${JSON.stringify(huellaDe(informe))} -->`,
  ].join('\n');
}

/**
 * Deja UNA Issue acorde al informe: la abre, la actualiza (y comenta solo si algo entró en un tramo nuevo: editar el cuerpo no notifica a nadie)
 * o la cierra. Si hubiera repetidas, queda la más antigua. `api(metodo, ruta, cuerpo)` devuelve el JSON de GitHub y lanza si falla.
 */
export async function sincronizarIssue(informe, api) {
  const abiertas = [];
  for (let pagina = 1; ; pagina += 1) {
    const lote = await api('GET', `/issues?state=open&creator=${encodeURIComponent(AUTOR)}&per_page=100&page=${pagina}`);
    if (!Array.isArray(lote)) throw new Error('la lista de Issues no llegó como lista');
    // Solo las creadas por este mismo workflow: en un repositorio público cualquiera puede abrir otra con el mismo título.
    abiertas.push(...lote.filter((i) => !i.pull_request && i.title === TITULO && i.user?.login === AUTOR));
    if (lote.length < 100) break;
  }
  abiertas.sort((a, b) => a.number - b.number);
  const [actual, ...repetidas] = abiertas;
  const hecho = [];
  const cerrar = async (n, porque) => {
    await api('POST', `/issues/${n}/comments`, { body: porque });
    await api('PATCH', `/issues/${n}`, { state: 'closed', state_reason: 'completed' });
    hecho.push(`cerrada #${n}`);
  };
  for (const r of repetidas) await cerrar(r.number, `Repetida: el aviso sigue en #${actual.number}.`);

  const body = textoDelInforme(informe);
  if (!informe.porVencer.length) {
    if (actual) await cerrar(actual.number, body);
    return hecho.length ? hecho : ['nada que avisar'];
  }
  if (!actual) {
    const nueva = await api('POST', '/issues', { title: TITULO, body });
    return [...hecho, `abierta #${nueva.number}`];
  }
  const yaAvisado = new Set(huellaEnTexto(actual.body));
  const nuevos = informe.porVencer.filter((_, i) => !yaAvisado.has(huellaDe(informe)[i]));
  // El comentario va ANTES del cuerpo: si falla, la huella no se guarda y mañana se vuelve a intentar.
  if (nuevos.length) await api('POST', `/issues/${actual.number}/comments`, { body: ['Entró en un tramo nuevo:', '', ...lineas(nuevos)].join('\n') });
  await api('PATCH', `/issues/${actual.number}`, { body });
  return [...hecho, `actualizada #${actual.number}${nuevos.length ? ' con comentario' : ''}`];
}

/** La API de Issues de este repositorio. Los errores dicen el método, la ruta y el código; nunca el token ni el cuerpo. */
function apiDeGitHub({ GH_TOKEN, GITHUB_REPOSITORY, GITHUB_API_URL = 'https://api.github.com' }) {
  if (!GH_TOKEN || !/^[\w.-]+\/[\w.-]+$/.test(GITHUB_REPOSITORY ?? '')) throw new Error('faltan GH_TOKEN o GITHUB_REPOSITORY');
  return async (metodo, ruta, cuerpo) => {
    const r = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${ruta}`, {
      method: metodo,
      headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) throw new Error(`GitHub contestó ${r.status} a ${metodo} ${ruta.split('?')[0]}`);
    return r.json();
  };
}

async function principal([modo, ...resto]) {
  const opciones = Object.fromEntries(resto.map((a) => /^--([a-z]+)=(.+)$/s.exec(a)?.slice(1) ?? [a, null]));
  const admitidas = { informe: ['hoy', 'salida'], issue: ['informe'] }[modo];
  if (!admitidas || Object.entries(opciones).some(([k, v]) => v === null || !admitidas.includes(k)) || (modo === 'issue' && !opciones.informe)) {
    throw new Error('uso: aviso-excepciones.mjs informe [--hoy=AAAA-MM-DD] [--salida=X.json] | issue --informe=X.json');
  }
  if (modo === 'informe') {
    const informe = armarInforme(await reunir(), opciones.hoy ?? hoyLaPaz());
    if (opciones.salida) writeFileSync(opciones.salida, JSON.stringify(informe, null, 2));
    console.log(textoDelInforme(informe));
  } else {
    console.log((await sincronizarIssue(JSON.parse(readFileSync(opciones.informe, 'utf8')), apiDeGitHub(process.env))).join('; '));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  principal(process.argv.slice(2)).catch((e) => {
    console.error(`::error::Aviso de excepciones: ${e.message}`);
    process.exitCode = 2;
  });
}
