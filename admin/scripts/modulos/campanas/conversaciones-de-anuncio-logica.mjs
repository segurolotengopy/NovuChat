/**
 * LA LÓGICA PURA de `leer-conversaciones-de-anuncio.mjs`: filtrar, enmascarar y dar formato. Sin Firestore, sin red, sin archivos y
 * sin reloj propio. Cada regla tiene su prueba negativa en `pruebas/modulos/campanas/conversaciones-de-anuncio.test.ts`.
 */

/** Topes de la corrida. `lectura` es el máximo de conversaciones que se recorren para hallar las que tienen `adId`. */
export const TOPES = Object.freeze({ max: 10, maxTope: 50, mensajes: 30, mensajesTope: 100, lectura: 500, pagina: 100 });

/** La Paz es UTC-4 fijo, sin horario de verano. */
const DESFASE_LA_PAZ_MS = 4 * 3_600_000;

/**
 * Lo que se imprime: los caracteres de formato (los controles bidireccionales como U+202E, los de ancho cero) se quitan; los de control
 * (una secuencia ANSI no se ejecuta en la terminal) y U+2028/2029 salen como «?».
 */
const limpiar = (v) => String(v).replace(/\p{Cf}/gu, '').replace(/[\p{Cc}\u2028\u2029]/gu, '?');

/** 7 o más dígitos, con separadores opcionales (espacio, guion, punto, paréntesis) y un «+» o «(» inicial. */
const NUMERO_LARGO = /[+(]{0,2}\d(?:[\s.()+\p{Pd}]{0,3}\d){6,}\)?/gu;

/** Todo número largo de un texto, dejando solo sus últimos 4 dígitos. */
export const enmascararNumeros = (texto) => texto.replace(NUMERO_LARGO, (n) => `****${n.replace(/\D+/g, '').slice(-4)}`);

/** Solo los últimos 4 dígitos. Lo que no tenga al menos 8 dígitos no muestra ninguno. */
export function enmascararTelefono(valor) {
  const d = String(valor ?? '').replace(/\D+/g, '');
  return d.length >= 8 ? `****${d.slice(-4)}` : '****';
}

/** El instante (ms UTC) de las 00:00 de La Paz de una fecha AAAA-MM-DD, o `null` si no es una fecha del calendario. */
export function instanteDesde(texto) {
  const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof texto === 'string' ? texto : '');
  if (!r) return null;
  const [a, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  const utc = Date.UTC(a, m - 1, d);
  const f = new Date(utc);
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return null;
  return utc + DESFASE_LA_PAZ_MS;
}

/** Los milisegundos de un `Timestamp` de Firestore, o `null`. */
export const milisegundos = (ts) => (typeof ts?.toMillis === 'function' ? ts.toMillis() : null);

/** «AAAA-MM-DD HH:MM» en hora de La Paz, o «(sin fecha)». */
export function fechaLaPaz(ts) {
  const ms = milisegundos(ts);
  return ms === null ? '(sin fecha)' : new Date(ms - DESFASE_LA_PAZ_MS).toISOString().slice(0, 16).replace('T', ' ');
}

/** ¿La conversación llegó desde un anuncio (tiene `adId`) y tuvo actividad desde `desdeMs`? */
export function esDeAnuncio(datos, desdeMs = null) {
  if (typeof datos?.adId !== 'string' || datos.adId === '') return false;
  if (desdeMs === null) return true;
  const ultimo = milisegundos(datos.ultimoEn);
  return ultimo !== null && ultimo >= desdeMs;
}

/**
 * El texto de un mensaje tal como se muestra: en una línea, sin caracteres de control ni de formato, sin la consulta ni el fragmento de
 * los enlaces (ahí suelen ir llaves), sin el id del proyecto y con todo número de 7 o más dígitos enmascarado (el teléfono escrito de
 * cualquier forma; también montos o códigos largos). Los caracteres invisibles se quitan ANTES de enmascarar: no parten un número.
 */
export function sanearTexto(texto, { proyecto = '' } = {}) {
  let t = limpiar(String(texto ?? '').replace(/\r?\n/g, ' / ').replace(/\t/g, ' '));
  t = t.replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, '$1?(recortado)');
  if (proyecto !== '') t = t.replaceAll(proyecto, '(proyecto)');
  return enmascararNumeros(t);
}

/** Cuántas conversaciones hay por `adId`, de mayor a menor. */
export function resumenPorAdId(conversaciones) {
  const conteos = { __proto__: null };
  for (const c of conversaciones) conteos[c.datos.adId] = (conteos[c.datos.adId] ?? 0) + 1;
  return Object.entries(conteos).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Las líneas del resumen: solo `adId` y conteos; nunca un texto ni un teléfono. */
export const lineasDeResumen = (conversaciones) => resumenPorAdId(conversaciones)
  .map(([adId, n]) => `  adId ${limpiar(adId)}: ${n} ${n === 1 ? 'conversación' : 'conversaciones'}`);

/** Las líneas de una conversación. `mensajes` llega en orden cronológico. */
export function lineasDeConversacion({ id, datos }, mensajes, { proyecto = '' } = {}) {
  const telefono = datos.telefono ?? String(id).replace(/^wa_/, '');
  const campana = datos.campanaId ? `${limpiar(datos.campanaId)} (por ${limpiar(datos.campanaPor ?? 'desconocido')})` : '(sin campaña asignada)';
  return [
    `\n  ── Teléfono ${enmascararTelefono(telefono)} · adId ${limpiar(datos.adId)}`,
    `     campaña: ${campana} · origen: ${limpiar(datos.origen ?? '(sin dato)')}`,
    `     ventana desde: ${fechaLaPaz(datos.atencionDesde)} · última actividad: ${fechaLaPaz(datos.ultimoEn)}`,
    ...(mensajes.length === 0 ? ['     (sin mensajes guardados)'] : mensajes.map((m) => {
      const quien = m.direccion === 'saliente' ? 'SALIENTE' : 'cliente ';
      return `     ${fechaLaPaz(m.ts)} ${quien} [${limpiar(m.tipo ?? '?')}] ${sanearTexto(m.texto, { proyecto })}`;
    })),
  ];
}
