/**
 * Completa `flujos` en las fichas que solo tienen `vertical`, y crea el
 * documento de configuración de cada flujo si falta.
 *
 * POR QUÉ EXISTE. El 2026-09-06 la ficha del negocio pasó de un flujo único
 * (`vertical`) a una lista (`flujos`). Las reglas y la consola caen en
 * `vertical` cuando la lista no está, así que nada se rompe sin correr esto;
 * pero todo lo que venga después —agregar un segundo flujo a un negocio— parte
 * de la lista, y conviene que exista en todas las fichas.
 *
 * Es idempotente: una ficha que ya tiene lista no se toca, y un documento de
 * configuración que ya existe no se pisa (se crea con `create`, sin carrera).
 * NO TIENE MODO SECO: escribe al correrlo. Desde H2b-3 su `DOCUMENTO` sale del
 * registro y por eso también crea `config/onboarding` en las fichas de captación
 * que no lo tengan (antes las ignoraba). Seguimiento: darle `--aplicar`.
 *
 *   node scripts/plataforma/completar-flujos.mjs --proyecto <id-del-proyecto> [--tenant <id>]
 *
 * `--tenant` limita la corrida a una sola ficha (sin él recorre todas).
 */
import { COMERCIOS_NO_TOCADOS } from './comercios-no-tocados.mjs';
import { IDS_FLUJOS, documentoDeFlujo } from '../../functions/src/registro.ts';

const args = process.argv.slice(2);
const iProy = args.indexOf('--proyecto');
const PROYECTO = iProy >= 0 ? args[iProy + 1] : null;
if (!PROYECTO) {
  console.error('Uso: node scripts/plataforma/completar-flujos.mjs --proyecto <id>');
  process.exit(2);
}

const { initializeApp } = await import('firebase-admin/app');
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
initializeApp({ projectId: PROYECTO });
const db = getFirestore();

// El documento de cada flujo sale del registro (antes faltaba `onboarding`).
const DOCUMENTO = Object.fromEntries(IDS_FLUJOS.map((f) => [f, documentoDeFlujo(f)]));

const iTen = args.indexOf('--tenant');
const SOLO = iTen >= 0 ? args[iTen + 1] : null;
if (iTen >= 0 && !SOLO) { console.error('--tenant necesita un id'); process.exit(2); }
if (SOLO && COMERCIOS_NO_TOCADOS.some((e) => SOLO.startsWith(e))) { console.error(`  ✗ ${SOLO} está en COMERCIOS_NO_TOCADOS: no se toca sin una orden expresa de Andres`); process.exit(2); }
const fichas = SOLO
  ? { docs: (await db.doc(`tenants/${SOLO}`).get()).exists ? [await db.doc(`tenants/${SOLO}`).get()] : [], size: 0 }
  : await db.collection('tenants').get();
// Un barrido de «todos» se salta COMERCIOS_NO_TOCADOS; con --tenant explícito no se filtra.
if (!SOLO) fichas.docs = fichas.docs.filter((d) => !COMERCIOS_NO_TOCADOS.some((e) => d.id.startsWith(e)));
fichas.size = fichas.docs.length;
// Doble escritura (H2b-7): antes de escribir nada, una ficha que necesita completarse y ya tiene `modulos`
// corta todo con código 2 (la lista `modulos` manda en las reglas; completar `flujos` a mano la dejaría incoherente).
for (const f of fichas.docs) {
  const d = f.data();
  if (!Array.isArray(d.flujos) && d.modulos !== undefined && d.modulos !== null) {
    console.error(`  ✗ ${f.id}: la ficha ya tiene modulos: use aplicar-modulos-tenant.mjs`);
    process.exit(2);
  }
}
let completadas = 0, creados = 0;
for (const ficha of fichas.docs) {
  const datos = ficha.data();
  const flujos = Array.isArray(datos.flujos) && datos.flujos.length > 0
    ? datos.flujos
    : (typeof datos.vertical === 'string' && datos.vertical ? [datos.vertical] : []);

  if (!Array.isArray(datos.flujos)) {
    await ficha.ref.update({ flujos });
    completadas += 1;
  }
  for (const flujo of flujos) {
    const documento = DOCUMENTO[flujo];
    if (!documento) continue;
    const ref = ficha.ref.collection('config').doc(documento);
    // `create` falla si ya existe: sin carrera y sin pisar lo que haya (ALREADY_EXISTS = ya estaba).
    try {
      await ref.create({ actualizadoPor: 'completar-flujos', actualizadoEn: Timestamp.now() });
      creados += 1;
    } catch (e) {
      if (e?.code !== 6 && !/ALREADY_EXISTS/.test(String(e?.message ?? e))) throw e;
    }
  }
  console.log(`  ${ficha.id}: flujos ${JSON.stringify(flujos)}`);
}
console.log(`\n${fichas.size} fichas · ${completadas} completadas · ${creados} documentos de configuración creados`);
