/**
 * =============================================================================
 * INVENTARIO DE COBROS REALES — SOLO LECTURA
 * =============================================================================
 *
 * Lista, por comercio y por documento (`config/venta`, `config/agendamiento`), el estado del cobro
 * real: si hay QR guardado, si cobra (`activo`), si hay marcas de pausa (`apagadoEn`, `activadoEn`,
 * `pausadoPorNovuChat`), los motivos guardados (`motivosPausa`), el vencimiento y si el QR es de
 * monto fijo. Sirve para ver, antes y después de publicar «cobra al guardar», qué comercios quedaron
 * cobrando y cuáles en pausa.
 *
 * NO ESCRIBE NADA y NO IMPRIME datos sensibles: ni la carga útil del QR (`cargaUtil`), ni números de
 * cuenta, ni la ficha pública de la imagen. Solo lee.
 *
 *   node scripts/plataforma/listar-cobros-en-pausa.mjs --proyecto <id> [--tenant <id>] [--solo-en-pausa]
 */
import { COMERCIOS_NO_TOCADOS } from './comercios-no-tocados.mjs';

const args = process.argv.slice(2);
const opcion = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };
const PROYECTO = opcion('proyecto');
const TENANT = opcion('tenant');
const SOLO_EN_PAUSA = args.includes('--solo-en-pausa');
const DOCUMENTOS = ['venta', 'agendamiento'];

if (!PROYECTO) {
  console.error('\n  node scripts/plataforma/listar-cobros-en-pausa.mjs --proyecto <id> [--tenant <id>] [--solo-en-pausa]\n');
  process.exit(2);
}

const { initializeApp, applicationDefault } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
initializeApp({ credential: applicationDefault(), projectId: PROYECTO });
const db = getFirestore();

/** Un `Timestamp` se dice como ISO; cualquier otra cosa, por su tipo (un tipo raro es un dato que mirar). */
const fecha = (v) => {
  if (v === undefined || v === null) return '—';
  if (typeof v.toDate === 'function') return v.toDate().toISOString();
  return `(tipo inesperado: ${typeof v})`;
};

const ids = TENANT
  ? [TENANT]
  // Los comercios dados de baja o fuera de alcance no entran en el recorrido de «todos».
  : (await db.collection('tenants').select().get()).docs.map((d) => d.id)
    .filter((t) => !COMERCIOS_NO_TOCADOS.some((e) => t.startsWith(e))).sort();

let conQr = 0; let cobrando = 0; let enPausa = 0;
for (const id of ids) {
  for (const documento of DOCUMENTOS) {
    const qr = (await db.doc(`tenants/${id}/config/${documento}`).get()).get('cobroReal');
    if (!qr) continue;
    conQr += 1;
    const activo = qr.activo === true;
    if (activo) cobrando += 1; else enPausa += 1;
    if (SOLO_EN_PAUSA && activo) continue;
    console.log(`${id} · ${documento}`);
    console.log(`   QR guardado         : ${typeof qr.cargaUtil === 'string' && qr.cargaUtil !== '' ? 'sí' : 'no'}`);
    console.log(`   activo              : ${qr.activo === undefined ? '(sin el campo)' : String(qr.activo)}`);
    console.log(`   pausadoPorNovuChat  : ${qr.pausadoPorNovuChat === undefined ? '—' : String(qr.pausadoPorNovuChat)}`);
    console.log(`   apagadoEn           : ${fecha(qr.apagadoEn)}`);
    console.log(`   activadoEn          : ${fecha(qr.activadoEn)}`);
    console.log(`   motivosPausa        : ${Array.isArray(qr.motivosPausa) ? (qr.motivosPausa.join(', ') || '(vacía)') : '—'}`);
    console.log(`   venceEl             : ${qr.venceEl || '—'}`);
    console.log(`   monto fijo          : ${typeof qr.montoFijo === 'number' ? 'sí' : 'no'}`);
  }
}
console.log(`\n  ${ids.length} comercio(s) revisados · ${conQr} cobro(s) con QR · ${cobrando} cobrando · ${enPausa} sin cobrar. Solo lectura: no se escribió nada.\n`);
