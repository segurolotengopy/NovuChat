/**
 * ASIGNAR EL NÚMERO DE WHATSAPP DE UN COMERCIO, CON SU ALIAS DE INGESTA.
 *
 * POR QUÉ EXISTE. El procedimiento de alta (`DISENO.md` §6.1) dice «asignarNumero
 * desde la consola, más `aliasSecreto` en /rutasWhatsApp». Pero ninguna pantalla
 * de la consola llama a la Function `asignarNumero`, y las reglas prohíben que
 * cualquier navegador escriba `/rutasWhatsApp` (solo el SDK Admin). Además la
 * Function no escribe `aliasSecreto`, sin el cual `rutaAutenticada` rechaza todo
 * lo que mande n8n. O sea: el paso 3 del alta no tenía ningún camino. Se
 * descubrió el 2026-09-14 al dar de alta a NovuChat como su propio cliente.
 *
 * QUÉ HACE, lo mismo que `asignarNumero` (functions/src/index.ts) y lo que le
 * faltaba, en UNA transacción:
 *   - rechaza un número que ya apunta a OTRO comercio (una fuga de datos por un
 *     error de dedo);
 *   - rechaza un alias que ya usa OTRO número (dos números con el mismo secreto
 *     rompen «un secreto por número», que es lo que limita el daño de filtrar uno);
 *   - escribe la ruta con `aliasSecreto`; suma el flujo a la ficha sin quitar los
 *     que tenía; crea el documento de config del flujo si faltaba; deja auditoría.
 *
 * LOS ALIAS VÁLIDOS SE LEEN DE `functions/src/core/seguridad/firma.ts`, no de una copia: si se
 * amplía la reserva allá, este script la ve sin tocarlo.
 *
 *   node scripts/plataforma/asignar-numero.mjs --proyecto <id> --listar
 *   node scripts/plataforma/asignar-numero.mjs --proyecto <id> --tenant novuchat \
 *     --numero <phone_number_id> --waba <waba_id> --flujo onboarding --alias cliente01
 *
 * CAMBIAR EL NÚMERO DE UN COMERCIO (`--reemplaza <phone_number_id viejo>`,
 * 21/09/2026). Cuando un cliente pasa a su propia WABA (Platinum), Meta le da
 * al MISMO número un Phone ID nuevo. La ruta vieja tenía el alias del comercio,
 * y el script rechazaba con razón que otro número lo usara. Con `--reemplaza`,
 * en la MISMA transacción se borra la ruta vieja y se escribe la nueva, y solo
 * si la vieja es de ESTE comercio y de ESTE alias: nunca se libera la ruta de
 * otro. El secreto del alias no cambia, así que n8n no toca su credencial de
 * ingesta. Queda en la auditoría qué número reemplazó a cuál.
 *
 *   node scripts/plataforma/asignar-numero.mjs --proyecto <id> --tenant <tenant> \
 *     --numero <nuevo> --waba <waba nueva> --flujo agendamiento --alias cliente02 \
 *     --reemplaza <viejo>
 *
 * Sin `--aplicar` no escribe nada: dice qué haría. Nunca imprime identificadores
 * completos: solo sus últimos cuatro dígitos.
 */
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
// EL FLUJO VÁLIDO Y SU DOCUMENTO DE CONFIGURACIÓN SALEN DEL REGISTRO (H2b-4e), no de
// una lista propia: `registro.ts` no tiene `import`, así que no necesita el gancho de abajo.
import { documentoDeFlujo, esFlujo, FLUJOS_DE_RUTA, MODULOS_RESERVADOS } from '../../functions/src/registro.ts';

const args = process.argv.slice(2);
const opcion = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };
const APLICAR = args.includes('--aplicar');
const LISTAR = args.includes('--listar');

const PROYECTO = opcion('proyecto');
const TENANT = (opcion('tenant') ?? '').toLowerCase();
const NUMERO = (opcion('numero') ?? '').trim();
const WABA = (opcion('waba') ?? '').trim();
const FLUJO = (opcion('flujo') ?? '').trim();
const ALIAS = (opcion('alias') ?? '').trim();
const REEMPLAZA = (opcion('reemplaza') ?? '').trim();
// TITULARIDAD DEL CANAL (F1, `Analisis/41` §4): de quién es la WABA y quién
// le paga a Meta este número. Sin `--titularidad`, de NovuChat (el lado
// seguro). La lista cerrada se lee de `functions/src/central/ejes.ts`, como
// los alias se leen de `firma.ts`: sin copia.
const TITULARIDAD = (opcion('titularidad') ?? '').trim();
// QUIÉN OPERA. Obligatorio: es quien queda en `asignadoPor`, `actualizadoPor`
// y en la auditoría (`uid`, `origen: 'script'`), no el nombre del script
// (revisión de seguridad de #207, LOW-3).
const OPERADOR = (opcion('operador') ?? '').trim().toLowerCase();
const CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Mismos formatos que `ID_TENANT` e `ID_NUMERO` de functions/src/plataforma/tenants.ts; los flujos válidos salen del registro.
const ID_TENANT = /^[a-z0-9][a-z0-9-]{2,59}$/;
const ID_NUMERO = /^[0-9]{6,25}$/;
// `central/ejes.ts` importa `./cuenta/planes.js` y `./cuenta/prepago.js`: se resuelve con el
// mismo hook que `asignar-plan.mjs` y `pase-a-produccion.mjs`, sin compilar.
registerHooks({
  resolve(especificador, contexto, siguiente) {
    try {
      return siguiente(especificador, contexto);
    } catch (e) {
      if (especificador.startsWith('.') && especificador.endsWith('.js') && contexto.parentURL?.endsWith('.ts')) {
        return siguiente(`${especificador.slice(0, -3)}.ts`, contexto);
      }
      throw e;
    }
  },
});
const { TITULARIDADES, TITULARIDAD_POR_DEFECTO, esTitularidad } = await import('../../functions/src/central/ejes.ts');
const titularidad = TITULARIDAD || TITULARIDAD_POR_DEFECTO;

const firma = readFileSync(new URL('../../functions/src/core/seguridad/firma.ts', import.meta.url), 'utf8');
const RESERVA = [...firma.matchAll(/^\s*(\w+):\s*defineSecret\('([A-Z0-9_]+)'\)/gm)]
  .map((m) => ({ alias: m[1], secreto: m[2] }));
const ALIAS_VALIDOS = new Set(RESERVA.map((r) => r.alias));

const cola = (v) => (v ? `…${String(v).slice(-4)}` : '—');

if (!PROYECTO) {
  console.error('\n  ✗ falta --proyecto\n'); process.exit(2);
}
if (!LISTAR) {
  const problemas = [];
  if (!ID_TENANT.test(TENANT)) problemas.push('--tenant inválido (minúsculas, guiones, 3 a 60)');
  if (!ID_NUMERO.test(NUMERO)) problemas.push('--numero no es un phone_number_id (solo dígitos, 6 a 25)');
  if (!ID_NUMERO.test(WABA)) problemas.push('--waba no es un WABA ID (solo dígitos, 6 a 25)');
  if (NUMERO && NUMERO === WABA) problemas.push('--numero y --waba son iguales: son dos IDs distintos');
  if (!esFlujo(FLUJO)) problemas.push(`--flujo desconocido: ${FLUJO || '(vacío)'}`);
  if (!ALIAS_VALIDOS.has(ALIAS)) problemas.push(`--alias no está en la reserva de firma.ts: ${ALIAS || '(vacío)'}`);
  if (REEMPLAZA && !ID_NUMERO.test(REEMPLAZA)) problemas.push('--reemplaza no es un phone_number_id (solo dígitos, 6 a 25)');
  if (REEMPLAZA && REEMPLAZA === NUMERO) problemas.push('--reemplaza es el mismo número que --numero');
  if (!esTitularidad(titularidad)) problemas.push(`--titularidad desconocida: ${TITULARIDAD}. Una de: ${TITULARIDADES.join(', ')}`);
  if (!CORREO.test(OPERADOR)) problemas.push('--operador <correo> es obligatorio: es quien queda en la auditoría');
  if (problemas.length) {
    console.error('\n  ✗ ' + problemas.join('\n  ✗ '));
    console.error('\n  node scripts/plataforma/asignar-numero.mjs --proyecto <id> --operador <correo> --tenant <id> --numero <phone_number_id> \\');
    console.error('      --waba <waba_id> --flujo <flujo> --alias <clienteNN> [--titularidad novuchat|comercio] [--aplicar]');
    console.error('  node scripts/plataforma/asignar-numero.mjs --proyecto <id> --listar\n');
    process.exit(2);
  }
}

const { initializeApp } = await import('firebase-admin/app');
const { getFirestore, FieldValue, Timestamp } = await import('firebase-admin/firestore');
initializeApp({ projectId: PROYECTO });
const db = getFirestore();

// --- listar: qué alias están tomados y cuáles quedan -------------------------
if (LISTAR) {
  const rutas = await db.collection('rutasWhatsApp').get();
  const usados = new Map();
  console.log(`\n  Rutas de WhatsApp en ${PROYECTO}: ${rutas.size}\n`);
  for (const r of rutas.docs) {
    const alias = String(r.get('aliasSecreto') ?? '');
    if (alias) usados.set(alias, (usados.get(alias) ?? 0) + 1);
    console.log(`  número ${cola(r.id)} · ${String(r.get('tenantId') ?? '?').padEnd(24)}`
      + ` · ${String(r.get('flujo') ?? '?').padEnd(12)} · alias ${alias || '(sin alias)'}`
      + ` · ${r.get('estado') ?? '?'}`);
  }
  const libres = RESERVA.filter((r) => !usados.has(r.alias)).map((r) => r.alias);
  const repetidos = [...usados].filter(([, n]) => n > 1).map(([a]) => a);
  console.log(`\n  Alias libres (${libres.length}): ${libres.join(', ') || 'ninguno'}`);
  if (repetidos.length) console.log(`  ✗ Alias usados por más de un número: ${repetidos.join(', ')}`);
  console.log(`  Siguiente para un cliente: ${libres.find((a) => a.startsWith('cliente')) ?? 'NINGUNO: ampliar la reserva'}\n`);
  process.exit(0);
}

const refRuta = db.doc(`rutasWhatsApp/${NUMERO}`);
const refVieja = REEMPLAZA ? db.doc(`rutasWhatsApp/${REEMPLAZA}`) : null;
const refTenant = db.doc(`tenants/${TENANT}`);
const documento = documentoDeFlujo(FLUJO);
// Los reservados (Captación) no llegan a un comercio por darle un número: ver `MODULOS_RESERVADOS`.
const modulosDelFlujo = FLUJOS_DE_RUTA[FLUJO].modulos.filter((m) => !MODULOS_RESERVADOS.includes(m));
const refConfig = documento ? db.doc(`tenants/${TENANT}/config/${documento}`) : null;
const secreto = RESERVA.find((r) => r.alias === ALIAS)?.secreto;

console.log(`\n  Negocio   : ${TENANT}`);
console.log(`  Número    : ${cola(NUMERO)} · WABA ${cola(WABA)}`);
console.log(`  Flujo     : ${FLUJO}`);
console.log(`  Alias     : ${ALIAS} (secreto ${secreto})`);
console.log(`  Titular   : ${titularidad}${TITULARIDAD ? '' : ' (por defecto)'}`);
console.log(`  Operador  : ${OPERADOR}`);
if (REEMPLAZA) console.log(`  Reemplaza : número ${cola(REEMPLAZA)} (su ruta se borra en la misma transacción)`);
console.log(`  Proyecto  : ${PROYECTO}\n`);

// UN RECHAZO NO SE LANZA DENTRO DE LA TRANSACCIÓN: se devuelve. Si el callback
// lanza, el SDK manda el rollback SIN esperarlo («best effort»,
// `@google-cloud/firestore` transaction.js), y este script termina enseguida con
// `process.exit`: el rollback no llega a salir y los documentos leídos (la ruta,
// la ficha y la consulta por alias) quedan BLOQUEADOS hasta que el bloqueo
// vence. En el emulador eso son ~67 s, y cualquier escritura sobre esos
// documentos espera: era la causa de los `Transaction lock timeout`
// intermitentes de `catalogo-web.test.ts`. En producción, el mismo bloqueo
// frenaría la ingesta de ese número mientras dura. Devolviendo el rechazo, la
// transacción cierra sin escrituras y libera todo. Es lo mismo que ya hace
// `asignar-plan.mjs`.
let plan;
try {
  plan = await db.runTransaction(async (tx) => {
    // Lecturas antes que escrituras, como exige la transacción.
    const [ruta, tenant, config, conAlias, vieja, rutasDelTenant] = await Promise.all([
      tx.get(refRuta), tx.get(refTenant),
      refConfig ? tx.get(refConfig) : Promise.resolve(null),
      tx.get(db.collection('rutasWhatsApp').where('aliasSecreto', '==', ALIAS).limit(5)),
      refVieja ? tx.get(refVieja) : Promise.resolve(null),
      // "Ya tenía ese flujo" se decide por las rutas del comercio (incluida la que se reemplaza), no por `flujos`.
      tx.get(db.collection('rutasWhatsApp').where('tenantId', '==', TENANT)),
    ]);

    if (!tenant.exists) return { error: `No existe el comercio «${TENANT}». Primero alta-comercio.mjs.` };
    if (ruta.exists && ruta.get('tenantId') !== TENANT) {
      return { error: 'Ese número ya está asignado a OTRO comercio. Libérelo primero.' };
    }
    if (vieja) {
      if (!vieja.exists) return { error: `El número a reemplazar ${cola(REEMPLAZA)} no tiene ruta. Revise --reemplaza (--listar).` };
      if (vieja.get('tenantId') !== TENANT) {
        return { error: `El número a reemplazar ${cola(REEMPLAZA)} es de OTRO comercio. No se toca.` };
      }
      if (vieja.get('aliasSecreto') !== ALIAS) {
        return { error: `El número a reemplazar ${cola(REEMPLAZA)} usa el alias ${vieja.get('aliasSecreto') ?? '(ninguno)'}, no ${ALIAS}.` };
      }
    }
    const otro = conAlias.docs.find((d) => d.id !== NUMERO && d.id !== REEMPLAZA);
    if (otro) {
      return {
        error: `El alias ${ALIAS} ya lo usa el número ${cola(otro.id)} (${otro.get('tenantId')}). `
          + 'Use el siguiente libre: --listar.',
      };
    }

    // Doble escritura (H2b-7): con `modulos` lista se suman los del flujo; ausente, no se
    // crea; existente pero no lista, se rechaza sin escribir.
    const datosFicha = tenant.data() ?? {};
    const tieneModulos = Object.prototype.hasOwnProperty.call(datosFicha, 'modulos') && datosFicha.modulos !== undefined && datosFicha.modulos !== null;
    if (tieneModulos && !Array.isArray(datosFicha.modulos)) {
      return { error: 'La ficha tiene `modulos` y no es una lista: corríjala antes de agregar el flujo.' };
    }
    // Si el flujo YA estaba en la ficha no se suma nada: un módulo cerrado a propósito no se reabre.
    // `flujos` ya no se escribe ni se lee (H2b-cierre): "ya estaba" = alguna ruta del comercio ya tiene ese flujo.
    const flujoYaEstaba = rutasDelTenant.docs.some((d) => d.get('flujo') === FLUJO);
    const sumaModulos = tieneModulos && !flujoYaEstaba;
    const resumen = {
      flujoYaEstaba, tieneModulos,
      modulosAntes: tieneModulos ? datosFicha.modulos : null,
      reemplazada: Boolean(vieja && vieja.exists),
      rutaNueva: !ruta.exists,
      configNueva: Boolean(refConfig && config && !config.exists),
      estado: tenant.get('estado') ?? 'activo',
      flujosAntes: tenant.get('flujos') ?? [tenant.get('vertical')].filter(Boolean),
    };
    if (!APLICAR) return resumen;

    if (refVieja) tx.delete(refVieja);
    tx.set(refRuta, {
      tenantId: TENANT, flujo: FLUJO, wabaId: WABA, aliasSecreto: ALIAS, titularidad,
      estado: resumen.estado,
      asignadoEn: Timestamp.now(), asignadoPor: OPERADOR,
    }, { merge: true });
    tx.update(refTenant, {
      waPhoneNumberId: NUMERO, waWabaId: WABA,
      vertical: tenant.get('vertical') ?? FLUJO,
      ...(sumaModulos ? { modulos: FieldValue.arrayUnion(...modulosDelFlujo) } : {}),
    });
    if (resumen.configNueva) {
      tx.set(refConfig, { actualizadoPor: OPERADOR, actualizadoEn: Timestamp.now() });
    }
    tx.create(db.collection(`tenants/${TENANT}/auditoria`).doc(), {
      accion: 'asignar_numero', uid: OPERADOR, origen: 'script', script: 'asignar-numero', en: Timestamp.now(),
      phoneNumberId: NUMERO, wabaId: WABA, flujo: FLUJO, aliasSecreto: ALIAS, titularidad,
      ...(REEMPLAZA ? { reemplazaA: REEMPLAZA } : {}),
    });
    return resumen;
  });
} catch (e) {
  // Un error de verdad (red, permisos): ese sí sale del SDK, que ya cerró.
  console.error(`  ✗ ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
}
if (plan.error) {
  console.error(`  ✗ ${plan.error}\n`);
  process.exit(1);
}

console.log(`  Ruta      : ${plan.rutaNueva ? 'se crea' : 'ya existía, se actualiza'}`);
if (REEMPLAZA) console.log(`  Ruta vieja: ${cola(REEMPLAZA)} se borra`);
console.log(`  Ficha     : flujos ${JSON.stringify(plan.flujosAntes)} + ${FLUJO} · estado ${plan.estado}`);
console.log(`  Módulos   : ${plan.modulosAntes === null ? 'la ficha no tiene modulos (no se crea)' : (plan.flujoYaEstaba ? 'el flujo ya estaba, no se suman módulos' : `antes ${JSON.stringify(plan.modulosAntes)} + los de ${FLUJO} (${modulosDelFlujo.join(', ')})`)}`);
console.log(`  Config    : ${documento ? (plan.configNueva ? `se crea config/${documento}` : `config/${documento} ya existe`) : 'sin documento propio'}`);

if (!APLICAR) {
  console.log('\n  Seco: no se escribió nada. Agregue --aplicar.\n');
  process.exit(0);
}

// --- verificación por relectura ---------------------------------------------
const ruta = await refRuta.get();
const ficha = await refTenant.get();
const viejaQueda = refVieja ? (await refVieja.get()).exists : false;
const ok = !viejaQueda && ruta.get('tenantId') === TENANT && ruta.get('aliasSecreto') === ALIAS
  && ruta.get('flujo') === FLUJO
  // H2b-cierre: `flujos` ya no se escribe; si había que sumar módulos, tienen que estar todos en `modulos`.
  && (!(plan.tieneModulos && !plan.flujoYaEstaba)
    || modulosDelFlujo.every((m) => (ficha.get('modulos') ?? []).includes(m)))
  && ficha.get('waPhoneNumberId') === NUMERO && ruta.get('titularidad') === titularidad;
console.log(`\n  ${ok ? '✓' : '✗'} Verificación: ruta → ${ruta.get('tenantId')} · alias ${ruta.get('aliasSecreto')}`
  + ` · titularidad ${ruta.get('titularidad')} · flujos ${JSON.stringify(ficha.get('flujos'))}\n`);
console.log('  Siguiente: el valor del secreto va a la credencial de cabecera de n8n');
console.log(`  (Name: Authorization · Value: Bearer <valor>), nunca al repositorio:`);
console.log(`    gcloud secrets versions access latest --secret=${secreto} --project <proyecto>`);
console.log('\n  Después, para dejar encendido TODO el juego de conversación del comercio (consola nueva, guardado de medios,');
console.log('  Tomar y adjuntos de la persona) con una sola corrida: `node scripts/plataforma/encender-conversacion.mjs --tenant <id>`');
console.log('  (seco por omisión; ver el encabezado del script y docs/produccion/timbre-salida-de-persona-clientes-reales.md).\n');
if (!ok) process.exit(1);
