#!/usr/bin/env node
/**
 * =============================================================================
 * CARGAR LAS FOTOS DE REFERENCIA DE UN COMERCIO (foto exacta, módulo Pedidos).
 * =============================================================================
 *
 * QUÉ ES. Para que `compararFotoDeReferencia` reconozca la MISMA foto de una campaña o del catálogo (aunque llegue
 * recortada, recomprimida o en una captura), el comercio tiene un mapa «foto → producto» y las fotos mismas. Las fotos
 * son de un tercero y NO van al repositorio: el mapa (`admin/scripts/datos/<tenant>/fotos-de-referencia.json`) solo
 * lleva ids, piezas y marcas. Este script sube las imágenes a Storage y escribe el documento del servidor.
 *
 *   node scripts/datos/cargar-fotos-de-referencia.mjs --tenant <id> --mapa <json> --carpeta <dir> \
 *        [--proyecto <id> --bucket <nombre>] [--aplicar]
 *
 * SECO POR DEFECTO: sin `--aplicar` no se conecta a nada ni escribe nada; valida el mapa y los archivos y muestra qué haría.
 *
 * LAS IMÁGENES YA VIENEN PREPARADAS (mismo criterio que `cargar-fotos-catalogo.mjs`: no se mete un codificador de
 * imágenes en un script de operación): `<carpeta>/<id>.jpg` por cada referencia, JPEG de hasta 512 px de lado mayor y
 * menos de 120 KB; y, si el mapa declara `hojas`, `<carpeta>/<archivo>` por cada hoja de contacto (JPEG de hasta 1.200 px
 * y 400 KB), con las referencias de la hoja en el orden de su lista y 16 casillas como máximo. Las prepara quien arma el
 * lote, fuera del repositorio (para Walisuma, `CLIENTES/WALISUMA/fotos-de-referencia/`, ignorada por git).
 *
 * QUÉ ESCRIBE (solo con `--aplicar`, y las imágenes ANTES que el documento: el documento nunca nombra algo que falta):
 *   Storage    tenants/{t}/fotosDeReferencia/{id}.jpg   y   tenants/{t}/fotosDeReferencia/hojas/{n}.jpg
 *   Firestore  tenants/{t}/config/fotosDeReferencia = { version: Date.now(), refs: [...], hojas?: [...] }
 * `version` cambia en cada carga: es la clave de la caché en memoria de la Function.
 *
 * SIN SECRETOS: usa las credenciales por defecto de la aplicación (ADC) y no imprime ni guarda ninguna.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const LADO_MAXIMO_REF = 512;
export const BYTES_MAXIMOS_REF = 120 * 1024;
export const LADO_MAXIMO_HOJA = 1200;
export const BYTES_MAXIMOS_HOJA = 400 * 1024;
export const CASILLAS_POR_HOJA = 16;
const ID = /^[a-z0-9-]{1,60}$/;
const TENANT = /^[a-zA-Z0-9_-]{1,60}$/;
const TIPOS = ['piezas', 'a_recepcion', 'empaque'];
const ARCHIVO_DE_HOJA = /^hojas\/[0-9]{1,3}\.jpg$/;

/** Las medidas de un JPEG leídas de su cabecera (marcador SOF), o `null` si no es un JPEG completo. */
export function medidasDeJpeg(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marca = buf[i + 1];
    if (marca === 0xd8 || marca === 0x01 || (marca >= 0xd0 && marca <= 0xd7)) { i += 2; continue; }
    const largo = buf.readUInt16BE(i + 2);
    if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) {
      return { alto: buf.readUInt16BE(i + 5), ancho: buf.readUInt16BE(i + 7) };
    }
    i += 2 + largo;
  }
  return null;
}

/** El motivo por el que una imagen no sirve (`''` si sirve). Es el mismo criterio que `cargar-fotos-catalogo.mjs`: no se recomprime nada aquí. */
export function problemaDeImagen(buf, { lado, bytes }) {
  const m = medidasDeJpeg(buf);
  if (!m) return 'no es un JPEG completo';
  if (m.ancho < 1 || m.alto < 1 || Math.max(m.ancho, m.alto) > lado) return `${m.ancho}×${m.alto}: el lado mayor debe ser de ${lado} px como máximo`;
  if (buf.length >= bytes) return `${Math.round(buf.length / 1024)} KB: debe pesar menos de ${Math.round(bytes / 1024)} KB`;
  return '';
}

/** Los problemas del mapa (lista vacía si está bien). No mira archivos. */
export function problemasDelMapa(mapa) {
  const p = [];
  if (!mapa || typeof mapa !== 'object' || !Array.isArray(mapa.refs) || mapa.refs.length === 0) return ['el mapa no tiene `refs`'];
  const vistos = new Set();
  for (const r of mapa.refs) {
    const o = r && typeof r === 'object' ? r : {};
    if (typeof o.id !== 'string' || !ID.test(o.id)) { p.push(`referencia con id inválido: ${JSON.stringify(o.id)}`); continue; }
    if (vistos.has(o.id)) p.push(`${o.id}: repetida`);
    vistos.add(o.id);
    if (!TIPOS.includes(o.tipo)) p.push(`${o.id}: tipo inválido`);
    if (!Array.isArray(o.piezas) || !o.piezas.every((x) => typeof x === 'string' && ID.test(x))) p.push(`${o.id}: piezas inválidas`);
    else if (o.tipo === 'piezas' && o.piezas.length === 0) p.push(`${o.id}: es de piezas y no trae ninguna`);
    if (o.sugerencia !== undefined && (typeof o.sugerencia !== 'string' || !ID.test(o.sugerencia))) p.push(`${o.id}: sugerencia inválida`);
    if (o.motivo !== undefined && !/^[a-z_]{1,40}$/.test(String(o.motivo))) p.push(`${o.id}: motivo inválido`);
    if (o.texto !== undefined && !/^[A-Za-z]{1,40}$/.test(String(o.texto))) p.push(`${o.id}: texto inválido`);
    if (o.tipo === 'empaque' && o.texto === undefined) p.push(`${o.id}: es de empaque y no trae texto`);
  }
  if (mapa.hojas !== undefined) {
    if (!Array.isArray(mapa.hojas) || mapa.hojas.length === 0) p.push('`hojas` debe ser una lista no vacía (o no estar)');
    else {
      const enHojas = [];
      for (const h of mapa.hojas) {
        const o = h && typeof h === 'object' ? h : {};
        if (typeof o.archivo !== 'string' || !ARCHIVO_DE_HOJA.test(o.archivo)) { p.push(`hoja con archivo inválido: ${JSON.stringify(o.archivo)}`); continue; }
        if (!Array.isArray(o.ids) || o.ids.length === 0 || o.ids.length > CASILLAS_POR_HOJA) { p.push(`${o.archivo}: de 1 a ${CASILLAS_POR_HOJA} ids`); continue; }
        enHojas.push(...o.ids);
      }
      // Toda referencia en UNA casilla, y ninguna casilla sin referencia: la numeración global depende de ello.
      for (const id of enHojas) if (!vistos.has(id)) p.push(`una hoja nombra ${id}, que no es una referencia`);
      for (const id of vistos) if (enHojas.filter((x) => x === id).length !== 1) p.push(`${id}: debe estar en exactamente una casilla de las hojas`);
    }
  }
  return p;
}

/** El documento `config/fotosDeReferencia` a partir del mapa (sin campos que el servidor no lee). */
export function documentoDe(mapa, version) {
  const refs = mapa.refs.map((r) => {
    const e = { id: r.id, objeto: `${r.id}.jpg`, tipo: r.tipo, piezas: r.piezas };
    if (r.sugerencia) e.sugerencia = r.sugerencia;
    if (r.motivo) e.motivo = r.motivo;
    if (r.texto) e.texto = r.texto;
    return e;
  });
  const doc = { version, refs };
  if (Array.isArray(mapa.hojas)) doc.hojas = mapa.hojas.map((h) => ({ objeto: h.archivo, ids: h.ids }));
  return doc;
}

async function principal() {
  const args = process.argv.slice(2);
  const opcion = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : ''; };
  const TENANT_ID = opcion('tenant'); const MAPA = opcion('mapa'); const CARPETA = opcion('carpeta');
  const PROYECTO = opcion('proyecto'); const BUCKET = opcion('bucket'); const APLICAR = args.includes('--aplicar');
  const R = '\x1b[31m'; const V = '\x1b[32m'; const A = '\x1b[33m'; const F = '\x1b[0m';
  const salir = (m, codigo = 1) => { console.error(`${R}✗${F} ${m}`); process.exit(codigo); };

  if (!TENANT.test(TENANT_ID)) salir('Falta --tenant (o no es un identificador válido).', 2);
  if (!MAPA) salir('Falta --mapa <json>.', 2);
  if (!CARPETA) salir('Falta --carpeta <dir con las imágenes ya preparadas>.', 2);
  if (APLICAR && (!PROYECTO || !BUCKET)) salir('Con --aplicar hacen falta --proyecto y --bucket (no se adivinan).', 2);

  let mapa;
  try { mapa = JSON.parse(readFileSync(MAPA, 'utf8')); } catch { salir(`No se pudo leer el mapa ${MAPA}.`); }
  const problemas = problemasDelMapa(mapa);

  const archivos = []; // { ruta (en Storage), local, bytes }
  const piden = [
    ...mapa.refs.map((r) => ({ nombre: `${r.id}.jpg`, ruta: `${r.id}.jpg`, ...{ lado: LADO_MAXIMO_REF, bytes: BYTES_MAXIMOS_REF } })),
    ...(Array.isArray(mapa.hojas) ? mapa.hojas.map((h) => ({ nombre: h.archivo, ruta: h.archivo, lado: LADO_MAXIMO_HOJA, bytes: BYTES_MAXIMOS_HOJA })) : []),
  ];
  for (const a of piden) {
    const local = join(CARPETA, a.nombre);
    if (!existsSync(local)) { problemas.push(`${a.nombre}: no está en ${CARPETA}`); continue; }
    const buf = readFileSync(local);
    const mal = problemaDeImagen(buf, a);
    if (mal) { problemas.push(`${a.nombre}: ${mal}`); continue; }
    archivos.push({ ruta: `tenants/${TENANT_ID}/fotosDeReferencia/${a.ruta}`, buf });
  }

  console.log(`\n  Comercio : ${TENANT_ID}`);
  console.log(`  Mapa     : ${mapa.refs?.length ?? 0} referencia(s)${Array.isArray(mapa.hojas) ? ` y ${mapa.hojas.length} hoja(s)` : ''}`);
  console.log(`  Imágenes : ${archivos.length} lista(s), ${Math.round(archivos.reduce((s, x) => s + x.buf.length, 0) / 1024)} KB`);
  if (problemas.length) {
    for (const x of problemas) console.error(`    ${R}✗${F} ${x}`);
    salir(`${problemas.length} problema(s): no se escribe nada.`);
  }
  if (!APLICAR) { console.log(`\n  ${A}Seco: no se escribió nada. Agregue --aplicar (con --proyecto y --bucket).${F}\n`); return; }

  const { initializeApp, applicationDefault } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  const { getStorage } = await import('firebase-admin/storage');
  initializeApp({ credential: applicationDefault(), projectId: PROYECTO, storageBucket: BUCKET });
  const db = getFirestore();
  const ficha = await db.doc(`tenants/${TENANT_ID}`).get();
  if (!ficha.exists) salir(`El comercio ${TENANT_ID} no existe en ${PROYECTO}.`);
  const bucket = getStorage().bucket();
  for (const a of archivos) {
    await bucket.file(a.ruta).save(a.buf, { contentType: 'image/jpeg', resumable: false, metadata: { cacheControl: 'private, max-age=0', contentDisposition: 'attachment' } });
  }
  // El documento va al final y es del servidor (las reglas no dejan escribirlo a ningún cliente).
  const version = Date.now();
  await db.doc(`tenants/${TENANT_ID}/config/fotosDeReferencia`).set({ ...documentoDe(mapa, version), actualizadoPor: 'cargar-fotos-de-referencia', actualizadoEn: FieldValue.serverTimestamp() });
  console.log(`\n  ${V}✓${F} ${archivos.length} imagen(es) subida(s) y documento escrito (versión ${version}).\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await principal();
