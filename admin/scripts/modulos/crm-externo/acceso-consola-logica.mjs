/**
 * «ABRIR CRM» EN LA CONSOLA: el interruptor por comercio y la dirección web del CRM. La lógica (pura, o con la base inyectada).
 * Seco por omisión. Dos modos:
 *   · `--tenant <id> --acceso <encender|apagar>`   `tenants/{t}/enlaces/crm-externo.accesoConsola`, con auditoría en el mismo lote
 *   · `--url-web <url>`                            `plataforma/crmExterno.urlWeb`: la WEB del CRM (no `urlBase`, que es la de los avisos)
 *
 * Antes de encender: la clave de tickets y el enlace del comercio cargados con `scripts/nube-crm-claves.sh --agregar-acceso` y las
 * Functions redesplegadas. Este script no puede comprobarlo (no lee secretos): si falta, el botón responde que no se pudo abrir.
 * Apagar no necesita nada y vale en el acto. No quita las sesiones ya abiertas en el CRM.
 *
 * Salvaguardas y salidas, las de `alta-crm-externo-logica.mjs`. NUNCA imprime el id del proyecto ni la dirección.
 */
import { urlBaseValida } from '../../../functions/src/modulos/crm-externo/contrato.ts';
import { COMERCIO_EXCLUIDO } from '../../../functions/src/modulos/crm-externo/planilla.ts';
import { comprobarProyecto } from './alta-crm-externo-logica.mjs';

const ID_TENANT = /^[a-z0-9][a-z0-9-]{2,59}$/;
const CON_VALOR = ['proyecto', 'tenant', 'acceso', 'url-web', 'confirmo-produccion'];
const CONFIRMO_URL = 'crm-externo-url-web';

export const USO = '  node scripts/modulos/crm-externo/acceso-consola.mjs --proyecto <id> --tenant <id> --acceso <encender|apagar> [--aplicar] [--confirmo-produccion <tenant>]\n'
  + `  node scripts/modulos/crm-externo/acceso-consola.mjs --proyecto <id> --url-web <url> [--aplicar] [--confirmo-produccion ${CONFIRMO_URL}]`;

export function analizarArgumentos(argv, env = process.env) {
  const problemas = [];
  const valores = { __proto__: null };
  let aplicar = false;
  for (let i = 0; i < argv.length; i++) {
    const nombre = argv[i].startsWith('--') ? argv[i].slice(2) : null;
    if (nombre === null) problemas.push('argumento suelto (sin su opción)');
    else if (nombre === 'aplicar') aplicar = true;
    else if (!CON_VALOR.includes(nombre)) problemas.push(`opción desconocida: --${nombre.split('=')[0].slice(0, 40)}`);
    else if (nombre in valores) { problemas.push(`opción repetida: --${nombre}`); i += 1; }
    else if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) problemas.push(`--${nombre} sin valor`);
    else { valores[nombre] = argv[i + 1]; i += 1; }
  }
  const { proyecto, tenant, acceso } = valores;
  const urlWeb = valores['url-web'];
  const confirmo = valores['confirmo-produccion'];
  const proy = comprobarProyecto(proyecto, env);
  if (!proy.ok) problemas.push(proy.motivo);

  const modo = urlWeb !== undefined ? 'url-web' : 'acceso';
  if (modo === 'url-web') {
    if (tenant !== undefined || acceso !== undefined) problemas.push('--url-web va solo: es de toda la plataforma');
    if (!urlBaseValida(urlWeb).ok) problemas.push('--url-web inválida (https, sin IP literal, puerto, credenciales, ruta ni consulta)');
  } else {
    if (tenant === undefined || !ID_TENANT.test(tenant)) problemas.push('--tenant falta o es inválido (UN comercio por corrida)');
    if (acceso !== 'encender' && acceso !== 'apagar') problemas.push('--acceso solo admite encender o apagar');
    else if (acceso === 'encender' && COMERCIO_EXCLUIDO.test(tenant ?? '')) problemas.push('ese comercio está excluido del CRM');
  }
  const esperado = modo === 'url-web' ? CONFIRMO_URL : tenant;
  if (proy.ok && confirmo !== undefined && proy.entorno !== 'produccion') problemas.push('--confirmo-produccion solo se usa contra producción');
  else if (proy.ok && proy.entorno === 'produccion' && (confirmo !== undefined ? confirmo !== esperado : aplicar)) {
    problemas.push(`contra producción, --aplicar exige --confirmo-produccion ${modo === 'url-web' ? CONFIRMO_URL : '<tenant> (igual a --tenant)'}`);
  }
  if (problemas.length) return { ok: false, problemas };
  return { ok: true, cfg: { proyecto, entorno: proy.entorno, modo, tenant, encender: acceso === 'encender', urlWeb, aplicar } };
}

/** `deps`: `{ db, FieldValue, log }`. Devuelve 0 (hecho o sin cambios), 1 (el seco encontró cambios) o 2 (salvaguarda). */
export async function ejecutar(cfg, deps) {
  const { db, FieldValue } = deps;
  const log = deps.log ?? ((t) => process.stdout.write(`${t}\n`));
  log(`\n  Entorno: ${cfg.entorno}. Modo: ${cfg.modo}. ${cfg.aplicar ? 'APLICAR' : 'SECO (no escribe)'}.`);
  const refPlataforma = db.doc('plataforma/crmExterno');
  const urlVigente = (await refPlataforma.get()).data()?.urlWeb;

  if (cfg.modo === 'url-web') {
    const { base } = urlBaseValida(cfg.urlWeb);
    if (urlVigente === base) { log('  La dirección web del CRM ya es esa: sin cambios.'); return 0; }
    log('  Se escribiría la dirección web del CRM (no se muestra).');
    if (!cfg.aplicar) return 1;
    await refPlataforma.set({ urlWeb: base, actualizadoEn: FieldValue.serverTimestamp() }, { merge: true });
    log('  ✓ Dirección web del CRM escrita.');
    return 0;
  }

  const ficha = await db.doc(`tenants/${cfg.tenant}`).get();
  if (!ficha.exists) { log('  ✗ el comercio no existe en este entorno.'); return 2; }
  if (cfg.encender && ficha.data().estado !== 'activo') { log('  ✗ el comercio no está activo.'); return 2; }
  if (cfg.encender && !urlBaseValida(urlVigente).ok) { log('  ✗ falta la dirección web del CRM: corra primero --url-web.'); return 2; }
  const ref = db.doc(`tenants/${cfg.tenant}/enlaces/crm-externo`);
  const hoy = (await ref.get()).data()?.accesoConsola === true;
  if (hoy === cfg.encender) { log(`  «Abrir CRM» ya está ${hoy ? 'encendido' : 'apagado'}: sin cambios.`); return 0; }
  log(`  Se ${cfg.encender ? 'encendería' : 'apagaría'} «Abrir CRM» en este comercio.`);
  if (!cfg.aplicar) return 1;
  const lote = db.batch();
  // Sin `merge`: el documento lo lee el navegador del administrador y no lleva nada más.
  lote.set(ref, { accesoConsola: cfg.encender });
  lote.create(db.collection(`tenants/${cfg.tenant}/auditoria`).doc(), {
    accion: cfg.encender ? 'crm_externo_acceso_encendido' : 'crm_externo_acceso_apagado', uid: 'script:acceso-consola', en: FieldValue.serverTimestamp(),
  });
  await lote.commit();
  log(`  ✓ «Abrir CRM» ${cfg.encender ? 'encendido' : 'apagado'}, con auditoría.`);
  return 0;
}
