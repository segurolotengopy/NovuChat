/**
 * ALTA DEL CRM EXTERNO — punto de entrada. Seco por omisión; ver `alta-crm-externo-logica.mjs`.
 * Enciende el módulo con `aplicar-modulos-tenant.mjs --acepto-diferencias crm-externo`, y SOLO después de
 * desplegar `emitirEventoCrm`, cargar la clave (`scripts/nube-crm-claves.sh`) y redesplegar.
 */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { analizarArgumentos, ejecutar, USO } from './alta-crm-externo-logica.mjs';

async function principal() {
  const analisis = analizarArgumentos(process.argv.slice(2));
  if (!analisis.ok) {
    console.error(`\n  ✗ ${analisis.problemas.join('\n  ✗ ')}\n\n${USO}\n`);
    process.exit(2);
  }
  const { cfg } = analisis;
  const { initializeApp } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  initializeApp({ projectId: cfg.proyecto });
  const db = getFirestore();
  const codigo = await ejecutar(cfg, { db, FieldValue });
  await db.terminate().catch(() => {});
  process.exit(codigo);
}

function seEjecutaDirecto() {
  try {
    return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
}

if (seEjecutaDirecto()) {
  try {
    await principal();
  } catch (e) {
    console.error(`\n  ✗ error de ejecución: ${e?.code ?? e?.name ?? 'desconocido'}\n`);
    process.exit(3);
  }
}
