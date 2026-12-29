/**
 * RETIRAR UN CONTACTO DEL CRM EXTERNO — punto de entrada. Simula por omisión; ver `retirar-contacto-logica.mjs`.
 */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { analizarArgumentos, ejecutar, obtenerTelefono, USO } from './retirar-contacto-logica.mjs';

async function principal() {
  const analisis = analizarArgumentos(process.argv.slice(2));
  if (!analisis.ok) {
    console.error(`\n  ✗ ${analisis.problemas.join('\n  ✗ ')}\n\n${USO}\n`);
    process.exit(2);
  }
  const { cfg } = analisis;
  let telefono;
  try {
    telefono = await obtenerTelefono(cfg);
  } catch (e) {
    console.error(`\n  ✗ ${e.message}\n`); // motivos fijos de la lógica, sin datos
    process.exit(2);
  }
  const { initializeApp } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  initializeApp({ projectId: cfg.proyecto });
  const db = getFirestore();
  const codigo = await ejecutar(cfg, telefono, { db, ahora: () => Date.now() });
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
