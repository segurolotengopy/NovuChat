/**
 * RESETEAR UN TELÉFONO DE PRUEBA DE UN TENANT — EL ÚNICO RESETEO, en una sola pasada, para todos los flujos (CUALQUIER tenant con flujo en su ficha;
 * `FLUJO_DE_TENANT` solo fija el nombre del flujo de n8n de los primeros). Seco por omisión.
 * (Antes `resetear-estado-turno.mjs`, que queda como envoltorio que avisa. Andres, 07/11/2026: «debería ser UN solo reseteo».)
 *
 * PARA QUÉ. Para volver a probar «como cliente nuevo» con un teléfono de prueba hay que limpiar TODO lo que el sistema recuerda de ESE teléfono.
 * Los reseteos parciales dejaban algo (el cobro pendiente, el estado del servidor) y rompían la prueba. Este limpia, con un solo comando, un solo
 * respaldo, una sola reversa y una sola confirmación, y al final RELEE todo y dice si el estado quedó limpio.
 *
 * QUÉ LIMPIA (solo ese teléfono y ese tenant):
 *   1. `tenants/{tenant}/sesionesDeTurno/{pnid}~{espacio}~wa_{tel}` con espacio `venta-minima` o `venta-minima-prueba`: el bloque por teléfono
 *      (estado, pedidos y `reservas` del día: el cupo de reservas por teléfono vive DENTRO de este documento, PR-4b).
 *   2. `tenants/{tenant}/cuposDeTurno/{pnid}~{clave}~wa_{tel}~{periodo}` con clave `transferencias` o `pedidos` (cupos por contacto y hora, PR-4b).
 *      En 1 y 2, el prefijo del id (`pnid`) tiene que ser igual al campo `phoneNumberId` del propio documento.
 *   3. De `tenants/{tenant}/conversaciones/wa_{tel}` —la conversación REAL del cliente en la Consola— SOLO estos campos, en UNA escritura con la
 *      precondición de la hora leída (nunca se borra el documento ni se toca mensajes, etiquetas ni otro campo):
 *      · `solicitud` (cobro pendiente: etapa `qr_enviado`, 24 h; sin quitarlo, toda imagen siguiente se lee como comprobante «sin pedido en el flujo»);
 *      · LA ATENCIÓN (`core/conteo/atencion.ts`): con la ventana de 24 h vigente (`atencionDesde`) y `mensajesVentana` >= 50 el asistente pasa a
 *        «operador» (responde un aviso fijo a todo) y con >= 100 a «bloqueado» (calla). Se deja `atencionEstado`='normal', `mensajesVentana`=0 y, con la
 *        ventana vigente, se quita `atencionDesde` (ventana sin ancla, como un teléfono nuevo). El seco informa «atención: normal / operador (N
 *        respuestas) / bloqueado». DECLARADO: esto NO toca contadores acumulados (`mensajesTotal`, `periodoContado`, `respuestasDelPeriodo`, métricas,
 *        cuenta, bolsa ni corte); pero, sin ancla, el PRÓXIMO entrante abre una atención nueva y la ingesta cuenta UNA conversación más en el período
 *        (facturable y en las métricas del comercio); y el contador de la ventana vuelve a 0, así que los bloques de 25 que ya se habían facturado en
 *        esa ventana no se vuelven a abrir. Para un teléfono de la lista cerrada es aceptable; no se usa con clientes reales;
 *      · la PAUSA POR PERSONA VIGENTE (Tomar): mismo criterio que `leerTurno`/`turnoVigente`/`decidirPausa` (`turno.ts`, `pausa.ts`): `responde:'persona'`, `tomadoPor`
 *        con forma de uid, fechas legibles y sin vencer (30 min de inactividad o 24 h desde el último entrante). Se devuelve al asistente como una devolución
 *        manual (`turno.responde`='asistente', `devueltoEn`, `motivoDevolucion`='manual'), sin la fila de auditoría de la callable. Un turno ilegible
 *        (sin `tomadoPor` válido, fechas rotas), vencido o ya devuelto NO pausa al asistente y no se toca.
 *   4. La ficha y la memoria del teléfono en el `staticData` del flujo de n8n (con `--workflow <id>` y N8N_BASE_URL/N8N_API_KEY en el ENTORNO):
 *      reutiliza `sinFicha`/`quedan` de `resetear-ficha-flujo.mjs` (no se duplica la lógica). Sin n8n configurado el paso se informa «omitido» y el
 *      resultado dice ⚠, no ✓. (`vaciar-memoria-flujo.mjs --todas-las-fichas` es el borrado MASIVO de un flujo, no un reseteo de teléfono; `resetear-ficha-flujo`, `soltar-sena-pendiente` y `--sufijos` ya solo avisan «use el único».)
 *
 * QUÉ SOLO SE INFORMA, SIN BORRAR (lo dudoso o lo que no es estado de prueba reproducible):
 *   · `bloqueada` (contacto bloqueado en la Consola por un administrador): el asistente calla del todo. NO se toca; si está, el resultado dice
 *     «NO ES UN TELÉFONO LIMPIO» y sale con 3: se desbloquea en la Consola.
 *   · `vistosDeTurno`: el id lleva un hash sin el teléfono, no se puede atar a un teléfono; vencen a las 24 h y no impiden probar de nuevo.
 *   · Cupo `avisos` del comercio (de todos los contactos), sesiones de otros espacios (el chat) y las efímeras `vmc-…`/`vmcp-…` (1 minuto).
 *   · «Posibles restos»: otra forma de clave del mismo teléfono (`wa_+{tel}`, sin código de país…) en Firestore, o entradas de n8n que contienen los
 *     8 últimos dígitos sin ser la ficha exacta. Se cuentan sin imprimir y no se borran. Un teléfono vecino (otro número) no se toca nunca.
 *
 * RIESGO REAL DEL PASO DE n8n (léalo antes de correrlo contra producción): el PUT de n8n REEMPLAZA TODO el `staticData` del flujo, y el GET previo y el
 * PUT no son atómicos. La huella del flujo cambia con CADA mensaje de CUALQUIER cliente (las ejecuciones escriben su staticData), así que en producción
 * el script abortará seguido («el flujo cambió»): hay que correrlo en BAJA ACTIVIDAD y, si aborta, repetirlo. Aun así, una ejecución que empiece entre
 * la última lectura y el PUT puede perder su escritura. Por eso el script mide el tiempo entre esa lectura y el PUT y aborta si pasa de ~500 ms
 * (`LIMITE_JUSTO_PUT_MS`), y trata cualquier fallo posterior al envío del PUT como AMBIGUO («PUEDE haberse aplicado: corra el seco»).
 *
 * LISTA CERRADA. El repositorio es público: los teléfonos de prueba NO están en el código. Se leen de `TELEFONOS_PRUEBA` (dígitos separados por
 * coma) y `--tel` tiene que estar en ella. El tenant es cualquiera con flujo en su ficha (menos `TENANTS_RESERVADOS`); el proyecto, de la lista blanca
 * (`GCP_PROJECT_ID_STAGING`/`GCP_PROJECT_ID_PROD`).
 *
 *   TELEFONOS_PRUEBA=… GCP_PROJECT_ID_STAGING=… GCP_PROJECT_ID_PROD=… [N8N_BASE_URL=… N8N_API_KEY=…] node scripts/plataforma/resetear-telefono-prueba.mjs \
 *        --proyecto <id> --tenant qtaco --tel <dígitos> [--workflow <id del flujo>] [--aplicar --respaldo <ruta absoluta> --confirmo-produccion qtaco]
 *   … --revertir --respaldo <ruta> --proyecto <id> --tenant qtaco --tel <dígitos> [--workflow <id>] [--aplicar --confirmo-produccion qtaco]
 *
 * SECO: informa cuántas cosas se limpiarían y el estado actual («cobro pendiente», sesiones, cupos, entradas de n8n). Nunca imprime teléfonos, ids
 * ni contenido. `--aplicar`: exige `--respaldo` (ruta absoluta, carpeta 0700, archivo 0600, fuera de todo repositorio, nunca se pisa; UN solo archivo con
 * los documentos, el campo `solicitud` y el staticData de n8n COMPLETOS: datos de personas, se destruye al cerrar la prueba) y, contra producción,
 * `--confirmo-produccion <tenant>`. Relee justo antes de escribir (si algo cambió, no escribe), guarda el respaldo y limpia con precondiciones de
 * hora (Firestore) y de huella (n8n; un PUT sobre un flujo activo puede reiniciar sus webhooks: poco tráfico). Después RELEE TODO, espera
 * (ESPERA_FINAL_MS) y vuelve a leer n8n, y dice «ESTADO LIMPIO» solo si cobro pendiente=no, 0 sesiones, 0 cupos y 0 entradas de n8n; si algo queda,
 * sale con 3 y lo dice.
 * `--revertir --aplicar`: recrea los documentos (`create`, sin pisar), restituye `solicitud` solo si la conversación existe y no tiene una, y repone el
 * staticData de n8n SOLO si sigue exactamente como lo dejó este script (si cambió, no se repone y se avisa). Un estado vencido que se repone lo limpia el TTL.
 * AVISO: limpiar a mitad de una conversación real la reinicia; úselo solo con teléfonos de prueba y sin tráfico de ese teléfono.
 *
 * SALIDA. 0 limpio (o ⚠ con avisos) o nada que hacer; 1 el seco encontró algo; 2 uso o salvaguarda; 3 error o algo quedó sucio; 130 Ctrl-C.
 * COSTO. Seco: lecturas de dos colecciones del tenant (solo `phoneNumberId`), una de la conversación (solo tres campos) y un GET de n8n.
 * `--aplicar`: lo mismo dos veces más, N lecturas completas, N escrituras y un PUT. 0 mensajes por conversación. NO se corre contra producción sin el «sí» de Andres.
 */
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { comprobarProyecto } from './aplicar-consola-oculta.mjs';
// La validación ESTRICTA del respaldo (la de `resetear-ficha-flujo.mjs`): solo el scratchpad (/tmp, /var/tmp) o una carpeta ignorada por git; nunca ~/ ni carpetas personales.
import { comprobarRespaldo, guardarRespaldo, leerRespaldoGenerico, rutaDelRespaldoSigueIgual } from './aplicar-consola-conversaciones.mjs';
import { validarBaseUrl } from './resetear-ficha-flujo.mjs';
// La lógica de limpieza (lectura, clasificación, relectura, escritura con precondiciones y verificación) vive en el NÚCLEO compartido con la
// Function de la consola (`reinicioTelefono/nucleo.ts`): una sola copia. Este script le agrega los argumentos, la lista cerrada de teléfonos,
// el respaldo en disco y el formato de salida.
import * as nucleo from '../../functions/src/plataforma/reinicioTelefono/nucleo.ts';
import {
  COLECCIONES, ESPACIOS_SESION, CLAVES_CUPO, MAX_ESCANEO, MAX_DOCUMENTOS, LIMITE_JUSTO_PUT_MS, MS_VENTANA_ATENCION, ID_TENANT, TENANTS_RESERVADOS,
  canon, sinFicha, nodosProhibidos, fichaConFlujo, pausaVigente, leerSolicitud, codificar, decodificar, msDe, huellaN8n,
} from '../../functions/src/plataforma/reinicioTelefono/nucleo.ts';
export {
  COLECCIONES, ESPACIOS_SESION, CLAVES_CUPO, MAX_ESCANEO, MAX_DOCUMENTOS, LIMITE_JUSTO_PUT_MS, MS_VENTANA_ATENCION, ID_TENANT, TENANTS_RESERVADOS,
  nodosProhibidos, fichaConFlujo, pausaVigente, leerSolicitud, codificar, decodificar,
};

/**
 * EL ÚNICO RESETEO PARA TODOS LOS FLUJOS (Andres, 07/11/2026: «UN solo reseteo»; reclamo del 09/11 porque Rubén y Evy se resetearon con pasos
 * parciales). Cada tenant lleva el NOMBRE EXACTO de su flujo vivo de n8n: sin `--workflow`, el script lo resuelve por ese nombre (tiene que haber
 * exactamente uno y estar en `N8N_WORKFLOWS_PERMITIDOS`). Los ids no van en el repositorio.
 */
export const FLUJO_DE_TENANT = Object.freeze({
  qtaco: "NovuChat — Venta mínima (v0) — Q'Taco",
  bellido: 'NovuChat Bellido — Agendamiento (Pediatría)',
  walisuma: 'NovuChat — Walisuma (walisuma)',
  // El chat de captación de NovuChat (Andres, 15/12/2026, botón «Construir el reinicio»): la cuenta `novuchat` es reservada para todo lo demás
  // (la Function de la consola la sigue rechazando), pero SU CHAT se prueba con los teléfonos de la lista cerrada y se reinicia por este script.
  novuchat: 'NovuChat — Captación de clientes (onboarding)',
  // CEAMI Calacoto (demostración): su flujo no empieza por «NovuChat» ni lleva «(ceami-demo)» en el nombre, así que va por nombre fijo (campo `name` de su JSON).
  'ceami-demo': 'CEAMI Calacoto (demostración de NovuChat)',
});
/** La única cuenta reservada que este script SÍ reinicia: el chat de captación de NovuChat (`FLUJO_DE_TENANT.novuchat`), solo por la lista cerrada. */
export const RESERVADO_CON_REINICIO = 'novuchat';
export const TENANTS_PERMITIDOS = Object.freeze(Object.keys(FLUJO_DE_TENANT));
// Un reseteo vale para CUALQUIER tenant con flujo en su ficha (20/11/2026, Andres: «un solo reinicio, unificado»), salvo los demos y la cuenta de
// NovuChat (`TENANTS_RESERVADOS`, del núcleo); de la cuenta de NovuChat, solo su chat de captación (`RESERVADO_CON_REINICIO`, 15/12/2026).
/** El flujo vivo de un tenant: por el nombre exacto de la tabla de arriba o, si no está, el que lleva «(<tenant>)» en su nombre (convención «NovuChat — <Cliente> (<tenant>)»). */
export const esFlujoDelTenant = (nombre, tenant) => nucleo.esFlujoDelTenant(nombre, tenant, FLUJO_DE_TENANT);
/** Q'Taco conserva sus espacios y claves de cupo; en los demás tenants cualquier espacio o clave de ESE teléfono de la lista cerrada es estado de prueba. */
export const soloVentaMinima = (tenant) => tenant === 'qtaco';
export const hashTel = (tel) => createHash('sha256').update(`resetear-telefono-prueba|${tel}`).digest('hex');
const ATENCION_ESTADOS = ['normal', 'operador', 'bloqueado'];
const CAMPO = 'resetear-telefono-prueba';
const CON_VALOR = ['proyecto', 'tenant', 'tel', 'workflow', 'respaldo', 'confirmo-produccion'];
const BANDERAS = ['aplicar', 'revertir'];

export const USO = '  node scripts/plataforma/resetear-telefono-prueba.mjs --proyecto <id> --tenant <tenant> --tel <dígitos> [--workflow <id>] '
  + '[--aplicar --respaldo <ruta> --confirmo-produccion <tenant>]\n'
  + '  node scripts/plataforma/resetear-telefono-prueba.mjs --revertir --respaldo <ruta> --proyecto <id> --tenant qtaco --tel <dígitos> '
  + '[--aplicar --confirmo-produccion <tenant>]\n'
  + `  (con TELEFONOS_PRUEBA, GCP_PROJECT_ID_STAGING y GCP_PROJECT_ID_PROD en el entorno; cualquier tenant con flujo en su ficha, salvo ${TENANTS_RESERVADOS.filter((t) => t !== RESERVADO_CON_REINICIO).join(', ')}; de la cuenta de NovuChat, solo su chat: --tenant novuchat)`;

export function analizarArgumentos(argvOriginal, env = process.env, opciones = {}) {
  const problemas = [];
  // `--tel-env <NOMBRE>` y `--proyecto-env <NOMBRE>` (26/11/2026; los usa `scripts/resetear-telefono.sh --quien`): el teléfono y el proyecto
  // salen de variables de entorno del proceso y NO quedan en la línea de comandos. Se traducen a `--tel` y `--proyecto` acá adentro.
  const argv = [];
  for (let i = 0; i < argvOriginal.length; i++) {
    const a = argvOriginal[i];
    if (a === '--tel-env' || a === '--proyecto-env') {
      const nombre = String(argvOriginal[i + 1] ?? '');
      if (!/^[A-Z][A-Z0-9_]{2,40}$/.test(nombre)) { problemas.push(`${a}: nombre de variable inválido`); i += 1; continue; }
      argv.push(a === '--tel-env' ? '--tel' : '--proyecto', String(env[nombre] ?? '').trim());
      i += 1;
    } else argv.push(a);
  }
  const valores = { __proto__: null };
  const banderas = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (typeof a !== 'string' || !a.startsWith('--')) { problemas.push('argumento suelto (sin su opción)'); continue; }
    const n = a.slice(2);
    if (BANDERAS.includes(n)) { if (banderas.includes(n)) problemas.push(`opción repetida: --${n}`); banderas.push(n); }
    else if (CON_VALOR.includes(n)) {
      if (n in valores) problemas.push(`opción repetida: --${n}`);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) { problemas.push(`--${n} sin valor`); continue; }
      valores[n] = v; i += 1;
    } else problemas.push(`opción desconocida: ${a.split('=')[0].slice(0, 40)}`);
  }
  const aplicar = banderas.includes('aplicar');
  const revertir = banderas.includes('revertir');
  const { proyecto, tenant, tel, respaldo, workflow } = valores;
  if (workflow !== undefined) {
    if (!/^[A-Za-z0-9]{6,40}$/.test(workflow)) problemas.push('--workflow: id alfanumérico del flujo de n8n');
    else {
      // Lista cerrada de flujos que este script puede reescribir (el repositorio es público: viene del entorno).
      const permitidos = typeof env.N8N_WORKFLOWS_PERMITIDOS === 'string' ? env.N8N_WORKFLOWS_PERMITIDOS.split(',').map((x) => x.trim()).filter(Boolean) : [];
      if (!permitidos.length) problemas.push('--workflow exige N8N_WORKFLOWS_PERMITIDOS en el entorno (ids de flujos permitidos, separados por coma)');
      else if (!permitidos.includes(workflow)) problemas.push('--workflow no está en la lista cerrada N8N_WORKFLOWS_PERMITIDOS');
    }
  }
  const confirmo = valores['confirmo-produccion'];

  if (proyecto === undefined) problemas.push('falta --proyecto');
  const proy = proyecto === undefined ? { ok: false } : comprobarProyecto(proyecto, env);
  if (proyecto !== undefined && !proy.ok) problemas.push(proy.motivo);

  if (tenant === undefined) problemas.push('falta --tenant');
  else if (!ID_TENANT.test(tenant) || (tenant !== RESERVADO_CON_REINICIO && (TENANTS_RESERVADOS.includes(tenant) || /^(novuchat.*|ensayo|demo(-.*)?)$/.test(tenant)))) problemas.push('--tenant: id de comercio inválido o reservado (demos y NovuChat no se resetean, salvo el chat de captación «novuchat»)');

  // Lista cerrada de teléfonos: del entorno (el repositorio es público). Sin ella no se corre; --tel tiene que estar adentro.
  const crudo = env.TELEFONOS_PRUEBA;
  let lista = [];
  if (typeof crudo !== 'string' || crudo.trim() === '') problemas.push('falta TELEFONOS_PRUEBA en el entorno (lista cerrada de teléfonos de prueba, dígitos separados por coma)');
  else {
    lista = crudo.split(',').map((s) => s.trim());
    if (lista.some((s) => !/^\d{8,15}$/.test(s))) { problemas.push('TELEFONOS_PRUEBA: solo dígitos (8 a 15) separados por coma'); lista = []; }
  }
  if (tel === undefined) problemas.push('falta --tel <dígitos>');
  else if (!/^\d{8,15}$/.test(tel)) problemas.push('--tel: solo dígitos (8 a 15)');
  else if (lista.length && !lista.includes(tel)) problemas.push('--tel no está en la lista cerrada de teléfonos de prueba');

  if (confirmo !== undefined) {
    if (proy.ok && proy.entorno !== 'produccion') problemas.push('--confirmo-produccion solo se usa contra producción');
    else if (proy.ok && confirmo !== tenant) problemas.push('--confirmo-produccion no coincide con --tenant');
  } else if (proy.ok && proy.entorno === 'produccion' && aplicar) {
    problemas.push('contra producción, --aplicar exige --confirmo-produccion <tenant> (igual a --tenant)');
  }
  if (revertir && respaldo === undefined) problemas.push('--revertir exige --respaldo <ruta>');
  if (!revertir && aplicar && respaldo === undefined) problemas.push('--aplicar exige --respaldo <ruta absoluta> (0600, fuera del repositorio)');
  let respaldoReal = null;
  if (respaldo !== undefined) {
    const r = comprobarRespaldo(respaldo, { ...opciones, lectura: revertir, permitirExistente: false });
    if (r.ok) respaldoReal = r.real; else problemas.push(r.motivo);
  }
  if (problemas.length) return { ok: false, problemas };
  return { ok: true, cfg: { proyecto, entorno: proy.entorno, tenant, tel, workflow: workflow ?? null, aplicar, revertir, respaldo: respaldo ?? null, respaldoResuelto: respaldoReal } };
}

/**
 * Puro: ¿qué hacer con un documento? `coleccion` ∈ COLECCIONES; `id`; `phoneNumberId` (campo del documento).
 * Devuelve 'borrar' (forma exacta, de este teléfono y de venta-minima), 'otro' (de este teléfono pero de otro espacio o clave: no se toca),
 * 'resto' (posible resto: otra forma de clave del mismo teléfono, o su `phoneNumberId` no coincide: no se toca) o 'ajeno'.
 */
export function clasificar(coleccion, id, phoneNumberId, tel, tenant = 'qtaco') {
  return nucleo.clasificar(coleccion, id, phoneNumberId, tel, soloVentaMinima(tenant));
}

const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const rutaColeccion = (tenant, c) => `tenants/${tenant}/${c}`;

/** Una lectura barata de cada colección (solo `phoneNumberId`) y su clasificación. No devuelve contenido. */
export async function escanear(db, tenant, tel) {
  return nucleo.escanear(db, tenant, tel, soloVentaMinima(tenant));
}

export function leerRespaldo(ruta, { entorno, tenant, tel }) {
  const l = leerRespaldoGenerico(ruta, { limite: 64 * 1024 * 1024 });
  if (!l.ok) return l;
  const r = l.respaldo;
  if (r?.version !== 1 || r.campo !== CAMPO || !Array.isArray(r.docs)) return { ok: false, motivo: 'el respaldo no tiene la forma esperada' };
  if (r.tenant !== tenant) return { ok: false, motivo: 'el respaldo es de otro comercio' };
  if (typeof r.telHash !== 'string' || r.telHash !== hashTel(tel)) return { ok: false, motivo: 'el respaldo es de otro teléfono (o no dice de cuál)' };
  if (r.entorno !== entorno) return { ok: false, motivo: 'el respaldo es de otro entorno (staging, produccion o emulador)' };
  if (r.docs.length > MAX_DOCUMENTOS) return { ok: false, motivo: 'el respaldo trae demasiados documentos' };
  const vistos = new Set();
  for (const d of r.docs) {
    const ok = esObjeto(d) && COLECCIONES.includes(d.coleccion) && typeof d.id === 'string' && esObjeto(d.data)
      && clasificar(d.coleccion, d.id, d.data.phoneNumberId, tel, tenant) === 'borrar' && !vistos.has(`${d.coleccion}/${d.id}`);
    if (!ok) return { ok: false, motivo: 'el respaldo trae un documento que no es de ese teléfono y de venta-minima (o está repetido)' };
    vistos.add(`${d.coleccion}/${d.id}`);
  }
  if (r.solicitud !== undefined && !esObjeto(r.solicitud)) return { ok: false, motivo: 'el respaldo trae una solicitud que no es un objeto' };
  const n = r.n8n;
  if (n !== undefined && !(esObjeto(n) && typeof n.workflow === 'string' && /^[A-Za-z0-9]{6,40}$/.test(n.workflow) && 'staticData' in n && typeof n.huellaDespues === 'string')) {
    return { ok: false, motivo: 'el respaldo trae un bloque de n8n que no tiene la forma esperada' };
  }
  // La atención y el turno se FILTRAN a lo que este script escribió y se validan los tipos: la reversa nunca escribe campos que vengan del archivo.
  let atencion = null;
  if (r.atencion !== undefined) {
    if (!esObjeto(r.atencion)) return { ok: false, motivo: 'el respaldo trae una atención que no es un objeto' };
    const a = {};
    const { atencionDesde: d, mensajesVentana: n, atencionEstado: e } = r.atencion;
    if (d !== undefined) { if (!(esObjeto(d) && Object.keys(d).length === 1 && decodificar(d) instanceof Date)) return { ok: false, motivo: 'el respaldo trae una atención con una fecha inválida' }; a.atencionDesde = d; }
    if (n !== undefined) { if (!(Number.isInteger(n) && n >= 0)) return { ok: false, motivo: 'el respaldo trae una atención con un conteo inválido' }; a.mensajesVentana = n; }
    if (e !== undefined) { if (!ATENCION_ESTADOS.includes(e)) return { ok: false, motivo: 'el respaldo trae una atención con un estado inválido' }; a.atencionEstado = e; }
    atencion = Object.keys(a).length ? a : null;
  }
  let turno = null;
  if (r.turno !== undefined) {
    if (!(esObjeto(r.turno) && r.turno.responde === 'persona' && typeof r.turno.tomadoPor === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(r.turno.tomadoPor))) return { ok: false, motivo: 'el respaldo trae un turno que no es una toma de persona válida' };
    turno = { responde: 'persona', tomadoPor: r.turno.tomadoPor };
  }
  return { ok: true, docs: r.docs, solicitud: r.solicitud ?? null, atencion, turno, n8n: n ?? null };
}

export function mensajeDeInterrupcion(estado) {
  if (estado === 'antes') return '\n  ! Interrumpido por el operador antes de escribir. No se escribió nada.\n';
  if (estado === 'escrito') return '\n  ! Interrumpido entre escrituras: algunas SÍ se hicieron. Corra el seco; para deshacer, --revertir con el mismo respaldo.\n';
  return '\n  ! Interrumpido DURANTE una escritura: puede haberse hecho o no. Corra el seco para ver el estado.\n';
}


/** deps = { db, FieldValue, n8n?: { leer(), escribir(vivo, staticData), esperar?(ms) }, log?, marcarEscritura? }. Devuelve el código de salida. */
export async function ejecutar(cfg, deps) {
  const { db, FieldValue } = deps;
  const n8n = deps.n8n ?? null;
  const log = deps.log ?? ((t) => console.log(t));
  const marcar = deps.marcarEscritura ?? (() => {});
  const ahoraFn = deps.ahora ?? Date.now;
  return cfg.revertir ? revertir(cfg, db, FieldValue, n8n, log, marcar) : limpiar(cfg, db, FieldValue, n8n, log, marcar, ahoraFn);
}

/** El respaldo en disco (0600, fuera del repositorio, nunca se pisa) como `respaldar` del núcleo. Los mensajes y códigos son los de siempre. */
function respaldarEnDisco(cfg, log) {
  return async ({ docs, ...resto }) => {
    if (!rutaDelRespaldoSigueIgual(cfg)) return { ok: false, codigo: 2, texto: '\n  ✗ La ruta del respaldo ya no es la que se validó (cambió un enlace o una carpeta): no se escribió nada.\n' };
    try {
      guardarRespaldo(cfg.respaldo, { version: 1, campo: CAMPO, entorno: cfg.entorno, tenant: cfg.tenant, telHash: hashTel(cfg.tel), creadoEn: new Date().toISOString(), docs, ...resto });
    } catch (err) {
      if (err?.code === 'EEXIST') return { ok: false, codigo: 2, texto: '\n  ✗ Ya existe un archivo en esa ruta de respaldo: un respaldo nunca se pisa. No se escribe nada.\n' };
      throw err;
    }
    if (cfg.entorno === 'produccion') log('\n  AVISO DE FACTURACIÓN: sin ancla de ventana, el PRÓXIMO entrante de ese teléfono abre una atención nueva y cuenta UNA conversación más en el período (facturable y en las métricas del comercio); el contador de la ventana vuelve a 0. No se tocan los contadores acumulados.');
    log(`\n  Respaldo ÚNICO de documentos, campo solicitud y staticData de n8n COMPLETOS (datos de personas, se destruye al cerrar la prueba): ${cfg.respaldo}`);
    return { ok: true };
  };
}

/** La limpieza es la del núcleo; acá solo se le da el respaldo en disco y se devuelve el código de salida. */
async function limpiar(cfg, db, FieldValue, n8n, log, marcar, ahora = Date.now) {
  const r = await nucleo.limpiar({ ...cfg, soloVentaMinima: soloVentaMinima(cfg.tenant) }, db, FieldValue, n8n, log, marcar, ahora, respaldarEnDisco(cfg, log));
  return r.codigo;
}

async function revertir(cfg, db, FieldValue, n8n, log, marcar) {
  if (!rutaDelRespaldoSigueIgual(cfg)) { log('\n  ✗ La ruta del respaldo ya no es la que se validó: no se escribió nada.\n'); return 2; }
  const l = leerRespaldo(cfg.respaldo, { entorno: cfg.entorno, tenant: cfg.tenant, tel: cfg.tel });
  if (!l.ok) { log(`\n  ✗ ${l.motivo}\n`); return 2; }
  if (l.n8n && cfg.workflow !== l.n8n.workflow) { log('\n  ✗ El respaldo trae el staticData de un flujo de n8n: indique el mismo --workflow con el que se hizo.\n'); return 2; }
  const refs = l.docs.map((d) => db.doc(`${rutaColeccion(cfg.tenant, d.coleccion)}/${d.id}`));
  const hoy = refs.length ? await db.getAll(...refs) : [];
  const faltan = l.docs.filter((_d, i) => !hoy[i].exists);
  const hayConv = l.solicitud !== null || l.atencion !== null || l.turno !== null;
  const sol = hayConv ? await leerSolicitud(db, cfg.tenant, cfg.tel) : null;
  // Qué de la conversación se repone, SIN pisar nada que haya cambiado desde el reseteo.
  const campos = {}; const notas = [];
  if (sol !== null && l.solicitud !== null) {
    if (!sol.existe) notas.push('la conversación no existe (no se crea)'); else if (sol.hay) notas.push('solicitud ya existe (no se pisa)'); else campos.solicitud = decodificar(l.solicitud);
  }
  if (sol !== null && l.atencion !== null && sol.existe) {
    const previo = decodificar(l.atencion);
    const anclaPrevia = msDe(previo.atencionDesde);
    const intacta = sol.anclaMs === null || sol.anclaMs === anclaPrevia;
    const sinUso = sol.at.respuestas === 0 && (typeof sol.at.previo.mensajesVentana !== 'number' || sol.at.previo.mensajesVentana === 0) && sol.at.estado === 'normal';
    if (intacta && sinUso) {
      Object.assign(campos, previo);
      // Los campos que NO existían antes del reseteo (y el script dejó escritos) se quitan, no se dejan con el valor del reseteo.
      for (const k of ['atencionDesde', 'mensajesVentana', 'atencionEstado']) if (!(k in previo)) campos[k] = FieldValue.delete();
    } else notas.push('la atención cambió desde el reseteo (no se pisa)');
  }
  if (sol !== null && l.turno !== null && sol.existe) {
    const actual = sol.turnoCrudo;
    if (esObjeto(actual) && actual.responde === 'asistente' && actual.motivoDevolucion === 'manual' && actual.tomadoPor === l.turno.tomadoPor) {
      campos['turno.responde'] = 'persona'; campos['turno.devueltoEn'] = FieldValue.delete(); campos['turno.motivoDevolucion'] = FieldValue.delete();
    } else notas.push('el turno cambió desde el reseteo (no se pisa)');
  }
  const convRepone = Object.keys(campos).length > 0;
  let n8nRepone = false; let n8nNota = null; let vivoN8n = null;
  if (l.n8n) {
    if (!n8n) n8nNota = 'OMITIDO (sin configuración de n8n): no se repone';
    else {
      vivoN8n = await n8n.leer();
      // El respaldo solo puede diferir de lo que dejó el reseteo en lo del teléfono: si no, el archivo no es de este reseteo y no se repone.
      const coherente = canon(sinFicha(decodificar(l.n8n.staticData), cfg.tel).nuevo) === l.n8n.huellaDespues;
      n8nRepone = coherente && canon(vivoN8n.staticData ?? {}) === l.n8n.huellaDespues && !nodosProhibidos(vivoN8n.nodes, cfg.tenant);
      if (!coherente) n8nNota = 'el respaldo de n8n NO es coherente con lo que dejó el reseteo (difiere en algo ajeno al teléfono): NO se repone';
      else if (nodosProhibidos(vivoN8n.nodes, cfg.tenant)) n8nNota = 'el flujo tiene un WhatsApp Trigger o llamadas a /subscriptions (prohibiciones 5 y 7): NO se repone';
      else if (!n8nRepone) n8nNota = 'el flujo cambió desde el reseteo: NO se repone (se pisarían cambios posteriores)';
    }
  }
  log(`\n  ${cfg.aplicar ? 'REVERTIR' : 'SECO de la reversa (solo lecturas)'} · ${cfg.entorno} · tenant ${cfg.tenant}`);
  log(`  documentos del respaldo: ${l.docs.length} · por reponer: ${faltan.length} · ya existen (no se pisan): ${l.docs.length - faltan.length}`);
  if (sol !== null) log(`  conversación (solicitud, atención, turno): ${convRepone ? `se repone ${Object.keys(campos).length} campo(s)` : 'nada que reponer'}${notas.length ? ` · ${notas.join(' · ')}` : ''}`);
  if (l.n8n) log(`  staticData de n8n del respaldo: ${n8nRepone ? 'se repone' : n8nNota}`);
  const pendientes = faltan.length + (convRepone ? 1 : 0) + (n8nRepone ? 1 : 0);
  const aviso = l.n8n && !n8nRepone ? ' ⚠ n8n no se repuso.' : '';
  if (pendientes === 0) { log(`\n  ${aviso ? '⚠' : '✓'} Nada que reponer.${aviso}\n`); return 0; }
  if (!cfg.aplicar) { log('\n  Seco: no se escribió nada. Agregue --aplicar (y --confirmo-produccion <tenant> contra producción).\n'); return 1; }
  let hechas = 0;
  const falla = (err) => {
    marcar(hechas === 0 ? 'antes' : 'escrito');
    log(`\n  ✗ error al reponer (${err?.code ?? err?.name ?? 'desconocido'}): SÍ se repusieron ${hechas} de ${pendientes}. Repita la reversa con el mismo respaldo.\n`);
    return 3;
  };
  if (n8nRepone) {
    marcar('escribiendo');
    try {
      const justo = await n8n.leer();
      if (huellaN8n(justo) !== huellaN8n(vivoN8n)) { marcar('antes'); log('\n  ✗ El flujo de n8n cambió justo antes de reponer: no se escribió nada. Repita la reversa.\n'); return 3; }
      await n8n.escribir(vivoN8n, decodificar(l.n8n.staticData));
      hechas += 1; marcar('escrito');
    } catch (err) { return falla(err); }
  }
  if (convRepone) {
    marcar('escribiendo');
    try { await sol.ref.update(campos, { lastUpdateTime: sol.updateTime }); hechas += 1; marcar('escrito'); } catch (err) { return falla(err); }
  }
  for (const d of faltan) {
    marcar('escribiendo');
    try {
      await db.doc(`${rutaColeccion(cfg.tenant, d.coleccion)}/${d.id}`).create(decodificar(d.data));
      hechas += 1; marcar('escrito');
    } catch (err) { return falla(err); }
  }
  const despues = refs.length ? await db.getAll(...refs) : [];
  const faltantes = despues.filter((s) => !s.exists).length;
  const despuesConv = convRepone ? await leerSolicitud(db, cfg.tenant, cfg.tel) : null;
  const solOk = !convRepone || ((!('solicitud' in campos) || despuesConv.hay) && (!('turno.responde' in campos) || despuesConv.turnoPersona)
    && (typeof campos.atencionEstado !== 'string' || despuesConv.at.previo.atencionEstado === campos.atencionEstado)
    && (!('atencionEstado' in campos) || typeof campos.atencionEstado === 'string' || !('atencionEstado' in despuesConv.at.previo)));
  const n8nOk = !n8nRepone || canon((await n8n.leer()).staticData ?? {}) === canon(decodificar(l.n8n.staticData));
  log(`  Repuestos: ${hechas} · faltan tras releer: ${faltantes + (solOk ? 0 : 1) + (n8nOk ? 0 : 1)}`);
  if (faltantes !== 0 || !solOk || !n8nOk) { log('\n  ✗ La verificación no coincide: repita la reversa.\n'); return 3; }
  log(`\n  ${aviso ? '⚠' : '✓'} Estado repuesto y releído.${aviso}\n`);
  return 0;
}

export async function principal(argv = process.argv.slice(2)) {
  const a = analizarArgumentos(argv);
  if (!a.ok) { console.error(`\n  ✗ ${a.problemas.join('\n  ✗ ')}\n\n${USO}\n`); process.exit(2); }
  const { cfg } = a;
  const { initializeApp } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  initializeApp({ projectId: cfg.proyecto });
  const db = getFirestore();
  // El tenant tiene que existir y tener un flujo en su ficha (sin lista fija de comercios): si no, no se toca nada.
  if (!fichaConFlujo((await db.doc(`tenants/${cfg.tenant}`).get()).data())) { console.error(`\n  ✗ ${cfg.tenant}: sin ficha, dado de baja o sin flujo: no se resetea nada\n`); process.exit(2); }
  // n8n: la dirección y la clave vienen del ENTORNO del proceso (nunca de un archivo). Sin ellas o sin --workflow, el paso se omite (⚠).
  let n8n = null;
  if (!cfg.workflow && process.env.N8N_BASE_URL && process.env.N8N_API_KEY) {
    const v0 = validarBaseUrl(process.env.N8N_BASE_URL);
    if (!v0.ok) throw Object.assign(new Error('url'), { code: v0.codigo });
    const lista = await fetch(`${v0.origen}/api/v1/workflows?limit=250`, { headers: { [['X', 'N8N', 'API', 'KEY'].join('-')]: process.env.N8N_API_KEY }, redirect: 'error', signal: AbortSignal.timeout(60000) });
    if (!lista.ok) throw Object.assign(new Error('n8n'), { code: `n8n-lista-${lista.status}` });
    const permitidos = String(process.env.N8N_WORKFLOWS_PERMITIDOS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    const hallados = ((await lista.json()).data ?? []).filter((w) => esFlujoDelTenant(w.name, cfg.tenant));
    if (hallados.length === 1 && permitidos.includes(hallados[0].id)) cfg.workflow = hallados[0].id;
    else console.error(`\n  ⚠ No se resolvió el flujo de n8n del tenant (hallados: ${hallados.length}; en N8N_WORKFLOWS_PERMITIDOS: ${hallados.length === 1 && permitidos.includes(hallados[0].id) ? 'sí' : 'no'}). El paso de n8n se omite.\n`);
  }
  if (cfg.workflow && process.env.N8N_BASE_URL && process.env.N8N_API_KEY) {
    const v = validarBaseUrl(process.env.N8N_BASE_URL);
    if (!v.ok) throw Object.assign(new Error('url'), { code: v.codigo });
    const cab = { [['X', 'N8N', 'API', 'KEY'].join('-')]: process.env.N8N_API_KEY, 'Content-Type': 'application/json' };
    const llamar = async (metodo, cuerpo) => {
      const r = await fetch(`${v.origen}/api/v1/workflows/${cfg.workflow}`, { method: metodo, headers: cab, redirect: 'error', body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw Object.assign(new Error('n8n'), { code: `n8n-${metodo}-${r.status}` });
      return { status: r.status, json: await r.json() };
    };
    n8n = {
      leer: async () => (await llamar('GET')).json,
      esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
      escribir: async (vivo, staticData) => (await llamar('PUT', { name: vivo.name, nodes: vivo.nodes, connections: vivo.connections, settings: vivo.settings ?? {}, staticData })).status,
    };
  }
  let estado = 'antes';
  process.on('SIGINT', () => { console.error(mensajeDeInterrupcion(estado)); process.exit(130); });
  const codigo = await ejecutar(cfg, { db, FieldValue, n8n, marcarEscritura: (v) => { estado = v; } });
  await db.terminate().catch(() => {});
  process.exit(codigo);
}

function seEjecutaDirecto() {
  try { return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]); } catch { return false; }
}
if (seEjecutaDirecto()) {
  try { await principal(); } catch (e) { console.error(`\n  ✗ error de ejecución: ${e?.code ?? e?.name ?? 'desconocido'}\n`); process.exit(3); }
}
