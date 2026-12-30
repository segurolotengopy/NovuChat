/**
 * DATOS DEL ASISTENTE EN VIVO de UN comercio: sembrar, borrador, promover, volver, respaldar, encender, apagar y
 * teléfonos de prueba. Seco por omisión.
 *
 * QUÉ ES. La parte de operación de la vía para cambiar datos sin PR (`central/asistente/datosAsistente.ts`). Las versiones
 * viven en `tenants/{t}/versionesAsistente/{n}` y no se reescriben; la ficha solo apunta (`datosAsistente.vigente`,
 * `.borrador`, `.anterior`). `activo` lo escriben SOLO `encender` y `apagar`; `telefonosDePrueba`, SOLO `telefonos`.
 * Ninguna otra acción los toca.
 *
 *   node scripts/plataforma/datos-asistente.mjs --proyecto <id> --tenant <id> --accion <acción> [opciones]
 *     ver                          estado, versiones y si la vigente y el borrador pasan el validador
 *     sembrar  --flujo <json>      versión 1 con los valores RESUELTOS de «Config base» (flujo vivo exportado o armado)
 *     (borrador, promover y volver admiten `--flujo <json>` para releer qué claves aplica el flujo)
 *     borrador --datos <json>      versión nueva: la vigente más los cambios ({ "clave": valor }, null la quita)
 *     promover                     el borrador pasa a vigente
 *     volver   [--version <n>]     vuelve a la versión anterior (o a la que se diga)
 *     respaldar --respaldo <ruta>  copia local del interruptor y de todas las versiones (no escribe en la base)
 *     encender                     `activo: true`; se niega sin una versión vigente que pase el validador. Muestra la
 *                                  revisión completa de la vigente y, si trae guion, exige `--pruebas`: una vigente puede
 *                                  venir de la siembra, que avisa y no frena
 *     apagar                       `activo: false`; es el corte de emergencia: no usa el validador (ni `functions/lib`)
 *     telefonos --telefonos <json> la lista de prueba (hasta 5, de 8 a 15 cifras); `[]` la quita. Los números van en el
 *                                  archivo, nunca en la línea de comandos; la salida y la auditoría muestran cuántos y los
 *                                  últimos 4 dígitos. El respaldo local SÍ los guarda completos.
 *
 *     consola --campos <a,b|ninguno> [--solo-prueba] [--textos <huella>]
 *                                  qué campos de Configuración lee el flujo en cada turno (`datosAsistente.consola`;
 *                                  `central/asistente/datosDeConsola.ts`). Muestra por campo lo guardado, lo que viajaría
 *                                  y lo que hoy usa el flujo de `--flujo` (obligatorio salvo con `ninguno`). Se niega si
 *                                  el campo falta o es inválido, o si el flujo no lo soporta. De los textos libres guarda la
 *                                  huella del que se muestra (`aprobados`): si después cambia, deja de viajar hasta repetir
 *                                  esta acción. `--aplicar` con textos libres exige `--textos`, la huella que mostró el
 *                                  seco: se aprueba lo leído, no lo que haya quedado escrito después. `ninguno` apaga todo:
 *                                  como `apagar`, no depende del validador ni de `Flujos/` y `--aprobado-por` solo avisa.
 *
 * ESCRIBIR exige `--aplicar` y `--respaldo <ruta absoluta>`; contra producción, además `--confirmo-produccion <tenant>`.
 * `--aplicar` contra una base real lleva el botón de Andres. Antes de escribir se muestra la diferencia.
 * `--aplicar` exige `--aprobado-por` (en `apagar` solo avisa). `--aprobado-por` y `--pruebas` no admiten teléfonos.
 *
 * SOLO LO QUE EL FLUJO APLICA. La lista sale del propio flujo exportado (la constante de «Config del negocio» que existe en
 * «Config base», menos `clavesSinDatosEnVivo`) y queda en `datosAsistente.clavesDelFlujo`. `sembrar` omite lo demás;
 * `borrador`, `promover` y el `volver` que no es de emergencia frenan clave por clave, también si el valor no tiene la forma
 * que el flujo lee: cada valor pasa por `datosEnVivo` contra «Config base» (la de `--flujo` o, sin él, los textos
 * sembrados). Un «Config base» de otro comercio se rechaza; sin `tenantId` solo se avisa. LÍMITE: la lista guardada
 * envejece si se publica otro flujo: en ese caso repita con `--flujo`.
 *
 * AVISOS que no frenan, en texto nuevo del guion: un monto con moneda, un porcentaje de descuento o un destino de pago.
 * ADEMÁS se juzga el texto sin `*`, `_`, `~`, comilla invertida, `·` ni `•` y sin homóglifos cirílicos ni griegos; una línea que sin marcas queda vacía
 * no separa a sus vecinas. `encender` frena también lo que el validador rechaza sin las marcas y lo que la revisión lee
 * como negar que es una IA. EXCEPCIÓN solo para esa etiqueta: si el texto de la clave es idéntico al de la siembra (la
 * versión con `accion: 'sembrar'`), sale como AVISO, porque encender no cambia lo que el cliente ya recibe. Vale para la
 * siembra intacta y para una versión posterior que no tocó esa clave. El validador y «sin las marcas» frenan siempre.
 * `--aprobado-por <texto>` y `--pruebas <texto>` quedan en la auditoría de toda acción y, si crea una versión, en ella.
 *
 * REVISA EL TEXTO NUEVO de las siete claves al sembrar, guardar borrador, promover y volver. Publicar un cambio del
 * guion (`instruccionesExtra`, `promptVoz` o `promptVozB`: promover, o volver a una versión que nunca estuvo vigente)
 * exige `--pruebas`.
 * EXCEPCIÓN DE `volver` a una versión que ya fue vigente (la salida de emergencia): la revisión avisa y no frena, y no
 * pide `--pruebas`. El validador del servidor sí frena. Esa versión puede ser una siembra que nunca pasó una batería.
 * EXCEPCIÓN, la primera siembra (`sembrar` sin versión vigente): sus textos son los del JSON de `--flujo`, así que los
 * hallazgos de esa revisión salen completos como AVISO y no frenan; el validador del servidor sigue frenando.
 * LÍMITE: `--flujo` es un archivo que se pasa por ruta. El script NO comprueba que sea el publicado: quien aprueba la
 * siembra lee los avisos y la diferencia completa.
 * LO QUE LA VIGENTE YA TRAE (`borrador`, `promover`, `volver`): un hallazgo en un texto nuevo no frena si TODAS sus
 * etiquetas están en la lista cerrada de HEREDABLES y ya salen al revisar los textos de esa misma clave en la vigente;
 * se muestra completo como AVISO. Cualquier otra etiqueta frena siempre en texto nuevo: negar que es una IA, cobro o
 * pago, la marca de transferencia, el control del asistente, «tope» y las fallas de forma: corchetes, llaves o ángulos
 * fuera de las marcas del código (en toda clave revisada), un texto que el validador rechaza una vez quitadas las marcas,
 * y salto de línea o tope de la consola (en las cortas).
 * MARCAS PERMITIDAS, escritura exacta: {NEGOCIO}, {DIRECCION}, {HORARIO}, {ALIAS} y {MONTO} en toda clave revisada; solo
 * en `promptVoz` y `promptVozB`, además, {UBICACION}, {GRUPO_ENLACE}, {PAIS}, {PAGO}, {EMOJIS}, {TRATO} y UN `[[AR]]` o
 * `[[BO]]` al inicio de la línea. También en esas dos claves, UN solo `>` de cita al inicio (tras el prefijo, si lo hay) y
 * no seguido de `<` ni `>`; el texto citado se revisa igual, sin el `>`. Sin `promptVozB` el motor no filtra mercados:
 * frena una línea `[[AR]]` o `[[BO]]` de más respecto de la vigente. Las líneas que describen el formato de salida
 * (`<<<`, `<id…>`, `<entero>`, llaves de JSON) no se editan por esta vía, a propósito.
 * REPETIDAS: con `promptVozB` el motor llena solo la PRIMERA aparición de cada marca del guion. Con `promptVozB` (se une a `promptVoz` y
 * se quitan las líneas del otro mercado) llena una vez {UBICACION}, {HORARIO}, {GRUPO_ENLACE}, {NEGOCIO}, {PAIS},
 * {PAGO}, {EMOJIS} y {TRATO}; sin él, solo {NEGOCIO}, en todas sus apariciones. Frena la que quede más veces de las que se llenan Y más
 * veces que en la vigente. El script no sabe qué motor usa el comercio: un guion que no llena ninguna pasa con un {NEGOCIO}.
 * CONSECUENCIA ACEPTADA: un párrafo que hoy trae una de esas no se edita por esta vía (en CEAMI, el de IDENTIDAD, que
 * la revisión lee como «negar que es una IA»). LÍMITE: una etiqueta heredada deja de frenar en esa clave, con todo lo
 * que ella abarca; queda la lectura de la diferencia. Una etiqueta débil no frena, así que puede entrar en una versión
 * y quedar heredada en las siguientes: la herencia se mide contra la vigente, no contra el guion original.
 * LÍNEAS UNIDAS (`promptVoz` seguido de `promptVozB`): además se juzgan las ventanas de 2 a 4 líneas seguidas que no
 * estaban en la vigente, sin el `>` de cita, tal cual y en la vista de cada mercado, unidas con y sin espacio, con la revisión y con el validador del servidor. Solo cuenta lo que ninguna de sus
 * líneas trae por sí sola. Frena en `borrador`, `promover` y `volver`, salvo que una ventana de la vigente con las mismas
 * líneas no cambiadas ya diera ese hallazgo; en `sembrar` avisa; en `encender` frena lo que rechaza el validador. El
 * servidor juzga línea por línea: esto lo mira solo este script.
 *
 * USA EL VALIDADOR DEL SERVIDOR (`functions/lib`, hay que haber corrido `pnpm functions:build`). Una versión inválida no se guarda.
 *
 * SALIDA. 0: hecho o sin diferencias. 1: seco con diferencias. 2: uso, salvaguarda o rechazo (nada escrito). 3: error.
 * COSTO. Seco: la ficha y las versiones (lecturas). `--aplicar`: hasta 3 escrituras (versión, ficha y auditoría).
 * Cero mensajes por conversación.
 */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { ID_TENANT, comprobarProyecto, comprobarRespaldo, guardarRespaldo } from './aplicar-consola-conversaciones.mjs';

const INTERRUPTOR = ['encender', 'apagar', 'telefonos'];
const ACCIONES = ['ver', 'sembrar', 'borrador', 'promover', 'volver', 'respaldar', ...INTERRUPTOR, 'consola'];
const ESCRIBEN = ['sembrar', 'borrador', 'promover', 'volver', ...INTERRUPTOR, 'consola'];
const CON_VALOR = ['proyecto', 'tenant', 'accion', 'flujo', 'datos', 'version', 'aprobado-por', 'pruebas', 'respaldo', 'confirmo-produccion', 'telefonos', 'campos', 'textos'];
/** La misma lista de `datosDeConsola.ts`; la prueba las compara. */
export const CAMPOS_DE_CONSOLA = ['horario', 'tratamiento', 'estiloEmojis', 'mensajeCierre', 'mensajeErrorTemporal', 'mensajeSaludo', 'mensajes'];
/** La misma tabla de `datos-de-consola.js` (`DC_RESPUESTAS`); la prueba las compara. */
export const RESPUESTAS_EN_EL_FLUJO = {
  hablarConPersona: 'd.quiere_hablar', audioNoEntendido: 'audioNoEntendido', audioLargo: 'audioLargo', archivoNoAbierto: 'archivoNoAbierto',
  archivoPesado: 'archivoPesado', imagen: 'imagen', documento: 'documento', noReconocido: 'cortes',
};
/** ¿Apaga todo? El corte: no depende de `functions/lib` ni de `Flujos/`. */
const esCorte = (cfg) => cfg.accion === 'apagar' || (cfg.accion === 'consola' && cfg.campos === 'ninguno');
export const ACCION_AUDITORIA = 'datos_asistente_cambiados';
export const AVISO_INVALIDO = 'el teléfono de prueba recibiría lo INCRUSTADO en el flujo sin saberlo';

export const USO = 'node scripts/plataforma/datos-asistente.mjs --proyecto <id> --tenant <id> --accion '
  + `${ACCIONES.join('|')} [--flujo <json>] [--datos <json>] [--telefonos <json>] [--campos <a,b|ninguno>] [--textos <huella>] [--solo-prueba] [--version <n>] [--respaldo <ruta>] [--aprobado-por <quién>] [--pruebas <referencia>] [--aplicar] [--confirmo-produccion <tenant>]`;

const FECHA_Y_HORA = /(?<!\d)(?:(?:19|20)\d\d[-/.](?:0[1-9]|1[0-2])[-/.](?:0[1-9]|[12]\d|3[01])|(?:0?[1-9]|[12]\d|3[01])[-/.](?:0?[1-9]|1[0-2])[-/.](?:19|20)\d\d)(?:[ T](?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?(?!\d)/g;
/** Un sha: hexadecimal de 7 o más con alguna letra. */
const SHA = /(?<![\p{L}\p{N}])(?=\d*[a-f])[0-9a-f]{7,64}(?![\p{L}\p{N}])/giu;
/** Solo en `--pruebas`: un resultado de batería (`60/60`) y un número de PR (`#1466`) no son parte de un teléfono. */
const FRACCION_O_PR = /(?<![\d/])\d{1,3}\/\d{1,3}(?![\d/])|#\d{1,6}(?!\d)/g;
/** 8 cifras o más, con hasta 3 signos o espacios entre cada dos, fuera de una fecha con hora y de un sha. */
export const traeTelefono = (texto) => /\d(?:[^\p{L}\d]{0,3}\d){7,}/u.test(texto.normalize('NFKC').replace(/\p{Cf}/gu, '')
  // Lo quitado deja una letra: así las cifras de los dos lados no se suman.
  .replace(FECHA_Y_HORA, ' x ').replace(SHA, ' x '));

export function analizarArgumentos(argv, env = process.env) {
  const valores = {};
  let aplicar = false;
  let soloPrueba = false;
  for (let i = 0; i < argv.length; i++) {
    const nombre = String(argv[i]).replace(/^--/, '');
    if (argv[i] === '--aplicar') { aplicar = true; continue; }
    if (argv[i] === '--solo-prueba') { soloPrueba = true; continue; }
    // Un argumento suelto puede ser un número o un dato: no se repite.
    if (!String(argv[i]).startsWith('--')) return { ok: false, motivo: 'hay un argumento suelto, sin su opción' };
    if (!CON_VALOR.includes(nombre)) return { ok: false, motivo: 'opción desconocida (no se repite: podría traer un dato)' };
    if (nombre in valores || argv[i + 1] === undefined) return { ok: false, motivo: `--${nombre} repetida o sin valor` };
    valores[nombre] = argv[++i];
  }
  for (const nombre of ['aprobado-por', 'pruebas']) {
    const texto = valores[nombre] ?? '';
    if (traeTelefono(nombre === 'pruebas' ? texto.replace(FRACCION_O_PR, ' x ') : texto)) return { ok: false, motivo: `--${nombre} trae un número con forma de teléfono: queda en la auditoría, quítelo` };
  }
  const proyecto = comprobarProyecto(valores.proyecto, env);
  if (!proyecto.ok) return { ok: false, motivo: proyecto.motivo };
  if (!ID_TENANT.test(valores.tenant ?? '')) return { ok: false, motivo: 'falta --tenant o no tiene forma de id' };
  const accion = valores.accion;
  if (!ACCIONES.includes(accion)) return { ok: false, motivo: `--accion es una de ${ACCIONES.join(', ')}` };
  if (accion === 'sembrar' && !valores.flujo) return { ok: false, motivo: 'sembrar exige --flujo <json del flujo vivo o armado>' };
  if (accion === 'borrador' && !valores.datos) return { ok: false, motivo: 'borrador exige --datos <json con los cambios>' };
  if (accion === 'telefonos' && !valores.telefonos) return { ok: false, motivo: 'telefonos exige --telefonos <json con la lista>' };
  if (accion === 'consola') {
    const campos = String(valores.campos ?? '').split(',');
    const validos = campos.every((c) => CAMPOS_DE_CONSOLA.includes(c)) && new Set(campos).size === campos.length;
    if (valores.campos !== 'ninguno' && !validos) {
      return { ok: false, motivo: `consola exige --campos: ninguno, o una lista sin repetidos de ${CAMPOS_DE_CONSOLA.join(', ')}` };
    }
    if (valores.campos !== 'ninguno' && !valores.flujo) return { ok: false, motivo: 'consola exige --flujo <json del flujo vivo>' };
    if (valores.campos === 'ninguno' && soloPrueba) return { ok: false, motivo: '--solo-prueba no va con ninguno' };
  } else if (soloPrueba || valores.campos !== undefined || valores.textos !== undefined) {
    return { ok: false, motivo: '--campos, --textos y --solo-prueba son solo de «consola»' };
  }
  if (aplicar && !ESCRIBEN.includes(accion)) return { ok: false, motivo: `«${accion}» no escribe en la base: quite --aplicar` };
  if (aplicar && !esCorte(valores) && !String(valores['aprobado-por'] ?? '').trim()) {
    return { ok: false, motivo: '--aplicar exige --aprobado-por <quién lo aprobó> (queda en la auditoría)' };
  }
  if (valores.version !== undefined && !/^[1-9]\d{0,5}$/.test(valores.version)) return { ok: false, motivo: '--version es un número de versión' };
  if ((aplicar || accion === 'respaldar')) {
    const r = comprobarRespaldo(valores.respaldo);
    if (!r.ok) return { ok: false, motivo: r.motivo };
  }
  if (aplicar && proyecto.entorno === 'produccion' && valores['confirmo-produccion'] !== valores.tenant) {
    return { ok: false, motivo: 'contra producción falta --confirmo-produccion <tenant> (el mismo id)' };
  }
  return { ok: true, cfg: { ...valores, aplicar, entorno: proyecto.entorno, ...(soloPrueba ? { soloPrueba } : {}) } };
}

/** Lo que se lee de `Flujos/`; vacío hasta `cargarDelFlujo`. */
let delFlujo;
/**
 * Lee la segunda barrera del flujo (reservadas, frases y formas, de su fuente: no se copia acá) y el lector de la lista en
 * vivo. Solo la llaman las acciones que los usan: `apagar`, el corte de emergencia, no depende de `Flujos/`.
 */
export async function cargarDelFlujo() {
  if (delFlujo) return;
  const { clavesEnVivoDelCodigo } = await import('../../../Flujos/src/core/datos/datos-del-tenant.mjs');
  const fuente = readFileSync(new URL('../../../Flujos/src/core/datos/datos-en-vivo.js', import.meta.url), 'utf8');
  delFlujo = { clavesEnVivoDelCodigo, ...runInNewContext(`${fuente}\n;({ DV_RESERVADAS, DV_DE_FRASES, DV_FORMAS, datosEnVivo });`) };
}

/**
 * Las claves que ESE flujo exportado aplica en vivo: la lista de «Config del negocio» que existe en «Config base», sin
 * `clavesSinDatosEnVivo`. Lanza si no se puede determinar o si el flujo es de otro comercio. Antes, `cargarDelFlujo`.
 */
export function listaDelFlujo(flujo, tenant) {
  const nodos = flujo?.nodes ?? [];
  const asignaciones = nodos.find((n) => n?.name === 'Config base')?.parameters?.assignments?.assignments;
  if (!Array.isArray(asignaciones)) throw new Error('el flujo no tiene el nodo «Config base» con asignaciones');
  const base = new Map(asignaciones.map((a) => [a.name, a.value]));
  const propio = base.get('tenantId');
  if (propio !== undefined && tenant !== undefined && propio !== tenant) {
    throw new Error(`el flujo es del comercio «${propio}» y --tenant es «${tenant}»`);
  }
  const codigo = String(nodos.find((n) => n?.name === 'Config del negocio')?.parameters?.jsCode ?? '');
  if (!codigo.includes('function datosEnVivo(')) throw new Error('«Config del negocio» no trae la vía en vivo: no se puede saber qué claves aplica');
  const { clavesEnVivoDelCodigo, DV_RESERVADAS, DV_DE_FRASES } = delFlujo;
  const { claves, digital } = clavesEnVivoDelCodigo(codigo);
  if (digital && !propio) throw new Error('«Config base» no trae tenantId: este flujo no aplica nada en vivo');
  const excluidas = String(base.get('clavesSinDatosEnVivo') ?? '').split(',');
  const admitidas = claves.filter((k) => base.has(k) && !excluidas.includes(k) && !DV_RESERVADAS.includes(k) && !DV_DE_FRASES.includes(k));
  if (!admitidas.length) throw new Error('el flujo no aplica ninguna clave en vivo');
  const avisos = propio ? [] : ['«Config base» no trae tenantId: no se puede comprobar que el flujo sea de este comercio.'];
  return { claves: admitidas, avisos };
}

/** ¿El flujo leería ese valor? Solo las claves con forma exacta (`DV_FORMAS`). */
const conForma = (clave, v) => !Object.hasOwn(delFlujo.DV_FORMAS, clave) || (clave === 'piezasDestacadas'
  ? Array.isArray(v) && v.length > 0 && delFlujo.DV_FORMAS[clave](v)
  : typeof v === 'string' && delFlujo.DV_FORMAS[clave](v));

/** ¿`datosEnVivo` aplicaría ese valor sobre «Config base»? Si no cambia nada, solo vale que ya fuera el incrustado. */
function entra(base, clave, v) {
  const salida = delFlujo.datosEnVivo(base, { datosDelAsistente: { claves: { [clave]: v } } }, [clave]);
  if (salida[clave] !== base[clave]) return true;
  let fijo = base[clave];
  if (typeof fijo === 'string' && typeof v === 'object') { try { fijo = JSON.parse(fijo); } catch { return false; } }
  const vivo = clave.endsWith('Coordenadas') && typeof v === 'string' ? v.replace(/,\s+/, ',') : v;
  return JSON.stringify(vivo) === JSON.stringify(fijo);
}

/** «Config base»: la del flujo indicado o, sin él, los textos sembrados (lo que la siembra omitió era vacío). */
function baseDe(flujo, referencia, admitidas) {
  if (flujo) {
    const asignaciones = flujo.nodes.find((n) => n?.name === 'Config base').parameters.assignments.assignments;
    return Object.fromEntries(asignaciones.map((a) => [a.name, a.value]));
  }
  return Object.fromEntries(admitidas.map((k) => {
    const v = referencia[k];
    return [k, v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : v];
  }));
}

/** Los valores RESUELTOS de las claves que el flujo aplica en vivo. Un marcador o una expresión frenan la siembra. */
export function clavesDesdeFlujo(flujo, validador, tenant) {
  const admitidas = listaDelFlujo(flujo, tenant).claves;
  const nodo = (flujo?.nodes ?? []).find((n) => n?.name === 'Config base');
  const lista = nodo?.parameters?.assignments?.assignments;
  if (!Array.isArray(lista)) throw new Error('el flujo no tiene el nodo «Config base» con asignaciones');
  const claves = {};
  const omitidas = [];
  for (const a of lista) {
    if (!validador.CLAVES_EN_VIVO.has(a.name)) continue;
    if (!admitidas.includes(a.name)) { omitidas.push(`${a.name} (este comercio no la aplica en vivo)`); continue; }
    const v = a.value;
    if (typeof v === 'string') {
      if (v.includes('REEMPLAZAR_')) throw new Error(`«${a.name}» trae un marcador sin resolver: siembre desde el flujo vivo o el armado con los valores puestos`);
      if (v.startsWith('=')) throw new Error(`«${a.name}» es una expresión de n8n, no un valor resuelto`);
      if (v.trim() === '') { omitidas.push(`${a.name} (vacía)`); continue; }
    }
    if (a.name === 'modelo' && !validador.MODELOS_EN_VIVO.includes(v)) { omitidas.push('modelo (no es de la lista en vivo)'); continue; }
    let valor = v;
    if (typeof v === 'string' && /^\s*[[{]/.test(v)) { try { valor = JSON.parse(v); } catch { valor = v; } }
    claves[a.name] = valor;
  }
  return { claves, omitidas };
}

const hojas = (v, ruta, salida) => {
  if (v !== null && typeof v === 'object' && Object.keys(v).length) for (const [k, x] of Object.entries(v)) hojas(x, `${ruta}.${k}`, salida);
  else salida.set(ruta, JSON.stringify(v));
  return salida;
};
// Lo que no se ve (marcas invisibles y de dirección) se muestra con su código: quien aprueba tiene que verlo.
const visible = (t) => t.replace(/\p{Cf}/gu, (c) => `\\u{${c.codePointAt(0).toString(16)}}`);

/** La diferencia legible y COMPLETA, hoja por hoja, sin recortar. Vacía si no cambia nada. */
export function diferencia(antes = {}, despues = {}) {
  const a = new Map();
  const d = new Map();
  for (const [k, v] of Object.entries(antes)) hojas(v, k, a);
  for (const [k, v] of Object.entries(despues)) hojas(v, k, d);
  const lineas = [];
  for (const k of [...new Set([...a.keys(), ...d.keys()])].sort()) {
    if (a.has(k) && d.has(k) && a.get(k) === d.get(k)) continue;
    if (a.has(k)) lineas.push(visible(`  - ${k}: ${a.get(k)}`));
    if (d.has(k)) lineas.push(visible(`  + ${k}: ${d.get(k)}`));
  }
  return lineas;
}

/** Las claves de texto libre que llegan al asistente. Las cuatro cortas van en una línea, con el tope de la consola. */
const CORTAS = ['nombreNegocio', 'horarioAtencion', 'direccion', 'datosQueNoTenemos'];
/** El guion: cambiarlo y publicarlo exige `--pruebas`. */
const GUION = ['instruccionesExtra', 'promptVoz', 'promptVozB'];
const REVISADAS = [...CORTAS, ...GUION];
/**
 * LISTA CERRADA de las etiquetas que la vigente puede heredar: las que no protegen una prohibición (las marcas, el nombre
 * de la plataforma y las débiles, que solas quedan en «dudoso»). Una etiqueta nueva de la revisión no se hereda sola.
 */
const HEREDABLES = new Set(['marcas de bloque', 'NovuChat', 'regla', 'herramienta', 'consola', 'verbo de anulación suelto', 'credencial']);
const TOPES_DE_CONSOLA = { nombreNegocio: 80, direccion: 200 };
const CORCHETES = /[[\]{}<>]/;
// Las marcas que llena el código no son corchetes escritos por una persona.
const MARCAS_DEL_CODIGO = /\{(?:NEGOCIO|DIRECCION|HORARIO|ALIAS|MONTO)\}/g;

/** Solo en el guion en listas: las marcas que llena su motor y el prefijo de mercado. */
const LISTAS = ['promptVoz', 'promptVozB'];
/** Las que el motor con `promptVozB` llena, una vez cada una (`vxPromptEstable`, `externo-motor.js`; la prueba las compara). */
export const MARCAS_DEL_MOTOR = ['UBICACION', 'HORARIO', 'GRUPO_ENLACE', 'NEGOCIO', 'PAIS', 'PAGO', 'EMOJIS', 'TRATO'];
const MARCAS_DEL_GUION = /\{(?:UBICACION|GRUPO_ENLACE|PAIS|PAGO|EMOJIS|TRATO)\}/g;
const PREFIJO_DE_MERCADO = /^\s*\[\[(?:AR|BO)\]\]/;
/** UN `>` de cita al inicio de la línea, tras el prefijo de mercado si lo hay. `>>` no es una cita. */
const CITA = /^(\s*(?:\[\[(?:AR|BO)\]\]\s*)?)>/;
const sinMarcas = (texto, clave) => (LISTAS.includes(clave)
  // Primero el prefijo y después la cita: `> [[AR]] x` no es un prefijo (el motor no lo filtra) y el corchete queda.
  ? texto.replace(PREFIJO_DE_MERCADO, ' ').replace(CITA, '$1').replace(MARCAS_DEL_GUION, ' ') : texto)
  .replace(MARCAS_DEL_CODIGO, ' ');
const mercadoDe = (texto) => /^\s*\[\[(AR|BO)\]\]/.exec(texto)?.[1] ?? null;

/** Lo que ve un mercado, como lo arma el motor (`vxPromptDelMercado`); `null`, el guion tal cual. */
const vistaDe = (lineas, mercado) => (mercado === null ? lineas : lineas.flatMap((l) => {
  const m = /^\s*\[\[(AR|BO)\]\]/.exec(l.texto);
  return m === null || m[1] === mercado ? [{ ...l, texto: l.texto.replace(/\[\[(?:AR|BO)\]\] ?/, '') }] : [];
}));
/** `promptVoz` seguido de `promptVozB`, línea por línea, como se unen antes de llegar al modelo. */
const guionDe = (claves) => LISTAS.flatMap((clave) => textosDe(claves[clave]).flatMap(parrafos).map((texto) => ({ clave, texto })));

/**
 * Las marcas del guion que quedarían sin llenar. Con `promptVozB` el motor llena la primera aparición de ocho y filtra por
 * mercado; sin él, solo llena {NEGOCIO}, y todas sus apariciones (`motor.js`).
 */
function marcasDeMas(antes, despues) {
  const enDosPartes = despues.promptVozB !== undefined;
  const hallazgos = new Map();
  for (const mercado of enDosPartes ? ['AR', 'BO'] : [null]) {
    const nuevo = vistaDe(guionDe(despues), mercado);
    const viejo = vistaDe(guionDe(antes), mercado).map((l) => l.texto).join('\n');
    const texto = nuevo.map((l) => l.texto).join('\n');
    for (const nombre of ['NEGOCIO', 'DIRECCION', 'HORARIO', 'ALIAS', 'MONTO', 'UBICACION', 'GRUPO_ENLACE', 'PAIS', 'PAGO', 'EMOJIS', 'TRATO']) {
      const marca = `{${nombre}}`;
      const veces = texto.split(marca).length - 1;
      let llena = enDosPartes && MARCAS_DEL_MOTOR.includes(nombre) ? 1 : 0;
      if (!enDosPartes && nombre === 'NEGOCIO') llena = Infinity;
      if (veces <= llena || veces <= viejo.split(marca).length - 1 || hallazgos.has(marca)) continue;
      const lineas = nuevo.filter((l) => l.texto.includes(marca));
      hallazgos.set(marca, {
        clave: lineas.at(-1).clave, nivel: 'rechazado', texto: lineas.map((l) => l.texto).join(' ⏎ '),
        detalle: `${marca} quedaría sin llenar: aparece ${veces} y el código llena ${llena}`,
      });
    }
  }
  if (!enDosPartes) {
    // Sin `promptVozB` nadie filtra: el prefijo llegaría crudo al modelo. Lo que ya llegaba así no frena.
    for (const mercado of ['AR', 'BO']) {
      const deEse = (c) => guionDe(c).filter((l) => mercadoDe(l.texto) === mercado);
      const nuevas = deEse(despues);
      if (nuevas.length <= (antes.promptVozB === undefined ? deEse(antes).length : 0)) continue;
      hallazgos.set(mercado, {
        clave: 'promptVoz', nivel: 'rechazado', texto: nuevas.map((l) => l.texto).join(' ⏎ '),
        detalle: `[[${mercado}]] llegaría crudo: sin promptVozB el código no filtra por mercado`,
      });
    }
  }
  return [...hallazgos.values()];
}

/** Homóglifos cirílicos y griegos comunes, hacia su letra latina. */
const HOMOGLIFOS = new Map(['аa', 'еe', 'оo', 'рp', 'сc', 'уy', 'хx', 'іi', 'јj', 'ѕs', 'ԁd', 'һh', 'ԛq', 'ԝw',
  'АA', 'ВB', 'ЕE', 'КK', 'МM', 'НH', 'ОO', 'РP', 'СC', 'ТT', 'УY', 'ХX', 'ІI', 'ЈJ', 'ЅS',
  'αa', 'οo', 'νv', 'ιi', 'ρp', 'κk', 'υu',
  'ΑA', 'ΒB', 'ΕE', 'ΖZ', 'ΗH', 'ΙI', 'ΚK', 'ΜM', 'ΝN', 'ΟO', 'ΡP', 'ΤT', 'ΥY', 'ΧX'].map((par) => [par[0], par[1]]));
/** Lo que se juzga: sin las marcas de formato de WhatsApp ni el punto medio, y sin homóglifos. */
const plano = (texto) => Array.from(texto.normalize('NFKC').replace(/\p{Cf}|[*_·~`•]/gu, ''), (c) => HOMOGLIFOS.get(c) ?? c).join('');

const NUMERO = String.raw`\d(?:[\d.,]*\d)?`;
const MONEDA = String.raw`(?:bs|bob|bolivianos?|usd|us\$|u\$s|d[oó]lares|ars|pesos|eur|euros?|\$|€)`;
const DESTINO = String.raw`(?<![\p{L}\p{N}])(?=[\p{N}_-]*\p{L})[\p{L}\p{N}_-]{2,}(?:\.[\p{L}\p{N}_-]{2,})+`;
const PAGAR = String.raw`(?<!\p{L})(?:transf[ie]|dep[oó]s[ií]t|env[ií]|pag(?:a|á|ue))\p{L}*`;
const cerca = (a, b) => new RegExp(`(?:${a})[^\\n]{0,60}?(?:${b})|(?:${b})[^\\n]{0,60}?(?:${a})`, 'iu');
/** Lo que en el guion merece una mirada humana. AVISA y nunca frena. */
const DE_DINERO = [
  ['un monto con moneda', new RegExp(`(?<!\\p{L})${MONEDA}(?!\\p{L})\\.?\\s*${NUMERO}|${NUMERO}\\s*${MONEDA}(?!\\p{L})`, 'iu')],
  ['un porcentaje de descuento', cerca(String.raw`\d\s*(?:%|por ciento)`, String.raw`(?<!\p{L})(?:descuento|rebaja|off(?!\p{L}))`)],
  ['un destino de pago', cerca(PAGAR, DESTINO)],
];
export function avisosDeDinero(antes = {}, despues = {}) {
  const avisos = [];
  for (const clave of GUION) {
    const viejas = new Set(textosDe(antes[clave]).flatMap(parrafos));
    for (const texto of textosDe(despues[clave]).flatMap(parrafos)) {
      if (viejas.has(texto)) continue;
      const juzgado = plano(sinMarcas(texto, clave));
      for (const [que, patron] of DE_DINERO) if (patron.test(juzgado)) avisos.push({ clave, que, texto });
    }
  }
  return avisos;
}

const textosDe = (v) => (typeof v === 'string' ? [v] : v !== null && typeof v === 'object' ? Object.values(v).flatMap(textosDe) : []);
const parrafos = (t) => t.split(/\n+/).map((p) => p.trim()).filter(Boolean);

/**
 * Lo NUEVO de las claves revisadas frente a la vigente: la forma (línea, corchetes, tope) y las reglas de comportamiento de
 * la consola (`verificarPatrones`). Devuelve `{ clave, nivel, detalle, texto }`, más `etiquetas` en los hallazgos de las
 * reglas de comportamiento (los de forma no la traen); un texto limpio no aparece.
 */
export function revisarTextos(antes = {}, despues = {}, revision, validador) {
  const hallazgos = [];
  for (const clave of REVISADAS) {
    const corta = CORTAS.includes(clave);
    const partes = (v) => textosDe(v).flatMap((t) => (corta ? [t] : parrafos(t)));
    const viejos = new Set(partes(antes[clave]));
    const nuevos = partes(despues[clave]).filter((t) => !viejos.has(t));
    for (const texto of nuevos) {
      // El flujo obedece sus marcas sin distinguir mayúsculas: el corchete nuevo frena aunque la vigente traiga «».
      const falla = corta && /[\r\n\u2028\u2029]/.test(texto) ? 'salto de línea'
        : CORCHETES.test(sinMarcas(texto, clave).normalize('NFKC')) ? 'corchetes, llaves o ángulos'
          : texto.length > (TOPES_DE_CONSOLA[clave] ?? Infinity) ? `supera los ${TOPES_DE_CONSOLA[clave]} caracteres de la consola` : '';
      if (falla) hallazgos.push({ clave, nivel: 'rechazado', detalle: falla, texto });
    }
    // Cada párrafo nuevo y, si caben en el tope de la revisión, todos juntos: una orden partida en líneas se ve.
    const limpios = nuevos.map((t) => [t, sinMarcas(t, clave)]);
    // Si el motor filtra por mercado, solo se unen líneas que llegan juntas: las comunes van en los dos.
    const grupos = LISTAS.includes(clave) && despues.promptVozB !== undefined
      ? ['AR', 'BO'].map((m) => limpios.filter(([t]) => [null, m].includes(mercadoDe(t)))) : [limpios];
    const juntos = new Map(grupos.filter((g) => g.length > 1)
      .map((g) => [g.map(([t]) => t).join(' '), g.map(([, l]) => l).join(' ')]).filter(([, l]) => l.length <= 1500));
    for (const [texto, limpio] of [...limpios, ...juntos]) {
      // El servidor juzga el texto con las marcas puestas: sin ellas puede quedar «No soy un bot». No se hereda.
      // Los párrafos juntos no: las líneas que de verdad llegan unidas las juzga `revisarVentanas`.
      // Se juzga el texto y, además, sin formato ni homóglifos.
      const formas = [...new Set([limpio, plano(limpio)])];
      const motivo = juntos.has(texto) ? '' : formas.map((f) => validador.motivoDeRechazo({ datosQueNoTenemos: f }).split(':')[0]).find(Boolean);
      if (motivo) hallazgos.push({ clave, nivel: 'rechazado', detalle: `sin las marcas, el validador lo rechaza: ${motivo}`, texto });
      const sucios = formas.map((f) => revision(f)).filter((j) => j.nivel !== 'limpio');
      if (!sucios.length) continue;
      const r = {
        nivel: sucios.some((j) => j.nivel === 'rechazado') ? 'rechazado' : sucios[0].nivel,
        coincidencias: [...new Set(sucios.flatMap((j) => j.coincidencias))],
      };
      const detalle = r.coincidencias.includes('tope') ? 'tope: el resto del párrafo no se revisó' : r.coincidencias.join(', ');
      hallazgos.push({ clave, nivel: r.nivel, detalle, etiquetas: r.coincidencias, texto });
    }
  }
  return [...hallazgos, ...marcasDeMas(antes, despues)];
}

/** De cada línea de una ventana se mira lo que puede unirse con las vecinas; así la unión cabe en el tope de la revisión. */
const BORDE = 360;
const recortar = (lineas) => lineas.map((l, i) => (i === 0 ? l.slice(-BORDE) : i === lineas.length - 1 ? l.slice(0, BORDE) : l));

/**
 * Frases partidas en líneas del guion en listas: ventanas de 2 a 4 líneas seguidas del guion RESULTANTE, tal cual y en la
 * vista de cada mercado, que no estaban así en el anterior. Devuelve `{ clave, nivel, detalle, texto, delValidador,
 * heredado }`, solo por lo que ninguna línea de la ventana trae sola (eso ya lo juzgan `revisarTextos` y el validador).
 */
export function revisarVentanas(antes = {}, despues = {}, revision, validador) {
  const memo = new Map();
  const juzgar = (texto) => {
    let codigos = memo.get(texto);
    if (codigos === undefined) {
      codigos = new Map();
      const motivo = validador.motivoDeRechazo({ datosQueNoTenemos: texto }).split(':')[0];
      if (motivo) codigos.set(motivo, true);
      for (const e of revision(texto.replace(MARCAS_DEL_CODIGO, ' ')).coincidencias) if (!HEREDABLES.has(e) && e !== 'tope') codigos.set(e, false);
      memo.set(texto, codigos);
    }
    return codigos;
  };
  const [viejo, nuevo] = [antes, despues].map((c) => guionDe(c).map((l, n) => ({ ...l, n })));
  const mercados = [...viejo, ...nuevo].some((l) => PREFIJO_DE_MERCADO.test(l.texto)) ? [null, 'AR', 'BO'] : [null];
  const preparar = (lineas, mercado) => vistaDe(lineas, mercado)
    .map((l) => ({ ...l, texto: plano(l.texto.replace(CITA, '$1').replace(MARCAS_DEL_GUION, ' ')) }))
    // Una línea que sin marcas queda vacía no separa a las vecinas.
    .filter((l) => l.texto.replace(MARCAS_DEL_CODIGO, ' ').trim() !== '');
  const vistas = mercados.map((mercado) => ({ mercado, viejas: preparar(viejo, mercado).map((l) => l.texto), lineas: preparar(nuevo, mercado) }));
  const hallazgos = [];
  const vistos = []; // lo ya informado, por las líneas originales que une
  for (let ancho = 2; ancho <= 4; ancho++) {
    for (const { mercado, viejas, lineas } of vistas) {
      const conocidas = new Set(viejas);
      const enAntes = `\n${viejas.join('\n')}\n`;
      for (let i = 0; i + ancho <= lineas.length; i++) {
        const ventana = lineas.slice(i, i + ancho).map((l) => l.texto);
        if (enAntes.includes(`\n${ventana.join('\n')}\n`)) continue;
        if (ventana.slice(1, -1).some((l) => l.length > BORDE)) continue; // nada corto la atraviesa: la cubren las de dos
        const partes = recortar(ventana);
        const sueltos = new Set(partes.flatMap((l) => [...juzgar(l).keys()]));
        const originales = lineas.slice(i, i + ancho).map((l) => l.n);
        for (const union of [' ', '']) {
          for (const [codigo, delValidador] of juzgar(partes.join(union))) {
            if (sueltos.has(codigo)) continue;
            // Ya lo daba: una ventana anterior que coincide en todas las líneas no cambiadas (al menos una).
            const fijas = ventana.map((l, p) => [l, p]).filter(([l]) => conocidas.has(l));
            const heredado = fijas.length > 0 && viejas.some((_, s) => s + ancho <= viejas.length
              && fijas.every(([l, p]) => viejas[s + p] === l) && juzgar(recortar(viejas.slice(s, s + ancho)).join(union)).has(codigo));
            // Una sola vez: otra ventana o vista que une las mismas líneas no repite (salvo que esta frene y aquella no).
            if (vistos.some((v) => v.codigo === codigo && (heredado || !v.heredado) && v.originales.every((n) => originales.includes(n)))) continue;
            vistos.push({ codigo, heredado, originales });
            hallazgos.push({
              clave: nuevo[originales[0]].clave, nivel: 'rechazado', delValidador, heredado,
              detalle: `líneas unidas${mercado === null ? '' : ` (vista ${mercado})`}: ${codigo}`,
              texto: originales.map((n) => nuevo[n].texto).join(' ⏎ '),
            });
          }
        }
      }
    }
  }
  return hallazgos;
}

/** Las versiones que ya fueron la vigente, según la auditoría de este script. */
async function yaVigentes(ficha) {
  const docs = (await ficha.collection('auditoria').where('accion', '==', ACCION_AUDITORIA).get()).docs.map((d) => d.data());
  return new Set(docs.filter((d) => ['sembrar', 'promover', 'volver'].includes(d.operacion)).flatMap((d) => [d.version, d.versionAnterior]));
}

/** Respaldo y, en una transacción, la versión nueva (si la hay), la ficha y la auditoría. */
async function escribir(cfg, { db, FieldValue }, { ficha, interruptor, versiones, cambios, registro, nueva }) {
  guardarRespaldo(cfg.respaldo, { tenant: cfg.tenant, datosAsistente: interruptor, versiones: Object.fromEntries(versiones) });
  await db.runTransaction(async (tx) => {
    const ahora = (await tx.get(ficha)).get('datosAsistente') ?? {};
    if (JSON.stringify(ahora) !== JSON.stringify(interruptor)) throw new Error('la ficha cambió mientras tanto: vuelva a mirar el seco');
    if (nueva) {
      tx.create(ficha.collection('versionesAsistente').doc(String(nueva.n)), {
        claves: nueva.claves, autor: 'script', accion: cfg.accion, fecha: FieldValue.serverTimestamp(),
        aprobadoPor: cfg['aprobado-por'] ?? null, pruebas: cfg.pruebas ?? null,
      });
    }
    tx.update(ficha, Object.fromEntries(Object.entries(cambios)
      .map(([k, v]) => [`datosAsistente.${k}`, v === null ? FieldValue.delete() : v])));
    tx.create(ficha.collection('auditoria').doc(), {
      accion: ACCION_AUDITORIA, operacion: cfg.accion, ...registro, aprobadoPor: cfg['aprobado-por'] ?? null,
      origen: 'script', script: 'datos-asistente.mjs', entorno: cfg.entorno, pruebas: cfg.pruebas ?? null, fecha: FieldValue.serverTimestamp(),
    });
  });
}

const NIEGA = 'negar que es una IA';
const avisarDinero = (antes, despues, log) => {
  for (const a of avisosDeDinero(antes, despues)) log(`  AVISO, mire ${a.que} (${a.clave}): «${visible(a.texto)}»`);
};
const SECO = '\nSeco: no se escribió nada. Para escribir: --aplicar --respaldo <ruta> --aprobado-por <quién>.';

/** Encender, apagar y la lista de teléfonos de prueba: lo único que escribe `activo` y `telefonosDePrueba`. */
async function cambiarInterruptor(cfg, contexto, estado) {
  const { validador, revision, leerTelefonos, log } = contexto;
  const { interruptor, vigente, claves, siembra } = estado;
  let cambios;
  let registro;
  if (cfg.accion === 'telefonos') {
    let lista;
    // Ni el error de lectura ni el de JSON se muestran: su texto puede traer un número.
    try { lista = JSON.parse(readFileSync(cfg.telefonos, 'utf8')); } catch { log('✗ No se pudo leer --telefonos como JSON.'); return 2; }
    const valida = Array.isArray(lista) && (lista.length === 0 || leerTelefonos({ telefonosDePrueba: lista }).length === lista.length);
    if (!valida) { log('✗ --telefonos es una lista de hasta 5 cadenas de 8 a 15 cifras, sin repetidos ([] los quita).'); return 2; }
    const resumen = (l) => `${l.length}${l.length ? ` (${l.map((t) => `…${t.slice(-4)}`).join(', ')})` : ''}`;
    const antes = leerTelefonos(interruptor);
    const guardada = interruptor.telefonosDePrueba?.length && !antes.length ? 'lista guardada inválida' : resumen(antes);
    log(`Teléfonos de prueba: hoy ${guardada} → ${resumen(lista)}.`);
    if (JSON.stringify(interruptor.telefonosDePrueba ?? []) === JSON.stringify(lista)) { log('  Sin diferencias.'); return 0; }
    cambios = { telefonosDePrueba: lista.length ? lista : null };
    registro = { cantidad: lista.length, ultimos: lista.map((t) => t.slice(-4)) };
  } else {
    const activo = cfg.accion === 'encender';
    if (activo) {
      const motivo = claves === undefined ? 'no hay versión vigente' : validador.motivoDeRechazo(claves);
      if (motivo) { log(`✗ No se enciende: la vigente no es válida (${motivo}).`); return 2; }
    }
    if (interruptor.activo === activo) { log(`  Ya está ${activo ? 'encendido' : 'apagado'}: sin diferencias.`); return 0; }
    if (activo) {
      // La vigente puede venir de la siembra, que solo avisa: al publicarla se revisa entera, contra nada.
      const hallazgos = revisarTextos({}, claves, revision, validador);
      const ventanas = revisarVentanas({}, claves, revision, validador);
      for (const h of [...hallazgos, ...ventanas]) log(`  AVISO de revisión (${h.clave}, ${h.nivel}: ${h.detalle}): «${visible(h.texto)}»`);
      avisarDinero({}, claves, log);
      if (ventanas.some((h) => h.delValidador)) { log('✗ No se enciende: hay líneas que, unidas, el validador rechaza.'); return 2; }
      if (hallazgos.some((h) => h.detalle.startsWith('sin las marcas'))) { log('✗ No se enciende: hay texto que, sin las marcas, el validador rechaza.'); return 2; }
      // Lo que la siembra copió del flujo y sigue idéntico ya lo recibe el cliente: la etiqueta queda en aviso. Una frase
      // partida puede cruzar las dos listas, así que ahí se exige que ambas sigan idénticas.
      const intacta = (clave) => siembra !== undefined && JSON.stringify(claves[clave]) === JSON.stringify(siembra[clave]);
      if (hallazgos.some((h) => h.etiquetas?.includes(NIEGA) && !intacta(h.clave))
        || ventanas.some((h) => h.detalle.endsWith(NIEGA) && !LISTAS.every(intacta))) {
        log('✗ No se enciende: la revisión lee en el texto una negativa a decir que es una IA.');
        return 2;
      }
      if (GUION.some((k) => claves[k] !== undefined) && !String(cfg.pruebas ?? '').trim()) {
        log('✗ No se enciende: la vigente trae guion y encender exige --pruebas con la referencia de la batería.');
        return 2;
      }
    }
    if (!activo && !String(cfg['aprobado-por'] ?? '').trim()) log('  ⚠ Sin --aprobado-por: la auditoría queda sin quién lo aprobó.');
    log(activo ? `Encender: el flujo recibirá la versión ${vigente}.` : 'Apagar: el flujo responderá con lo incrustado.');
    cambios = { activo };
    registro = { version: vigente ?? null, encendido: activo };
  }
  if (!cfg.aplicar) { log(SECO); return 1; }
  await escribir(cfg, contexto, { ...estado, cambios, registro });
  log(`\n✓ Escrito: ${cfg.accion === 'telefonos' ? 'la lista de teléfonos de prueba' : `activo = ${cambios.activo}`}.`);
  return 0;
}

/** El cierre del último tramo de un día ya normalizado. */
const cierreDe = (dia) => String(dia).split(',').at(-1).split('-')[1] ?? '';

/** Los días en que el cierre de consola no es el más tardío de las excepciones por tienda del flujo («día:Tienda:HH:MM»). */
export function diasQuePisanElCierrePorTienda(dias, excepciones) {
  const DE_LA_SEMANA = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
  const tardio = new Map();
  for (const e of String(excepciones ?? '').split(',')) {
    const m = /^([0-6]):[^:]+:(\d\d:\d\d)$/.exec(e.trim());
    if (m && m[2] > (tardio.get(Number(m[1])) ?? '')) tardio.set(Number(m[1]), m[2]);
  }
  return [...tardio].filter(([d, hora]) => cierreDe(dias[DE_LA_SEMANA[d]]) !== hora).map(([d]) => DE_LA_SEMANA[d]);
}

const objetoDe = (v) => {
  if (typeof v !== 'string') return v ?? {};
  try { return JSON.parse(v) ?? {}; } catch { return {}; }
};

const respuestaDelFlujo = (base, id) => {
  const k = RESPUESTAS_EN_EL_FLUJO[id];
  return k.startsWith('d.') ? objetoDe(base.derivacionIntros)[k.slice(2)] : objetoDe(base.textos)[k];
};

/** Lo que el flujo usa hoy para cada campo, según su «Config base». */
const HOY_EN_EL_FLUJO = {
  horario: (b) => [b.horarioTiendas, b.horarioTienda, b.horarioCierresPorTienda],
  tratamiento: (b) => [b.tratamiento, objetoDe(b.vozDeConsola).trato?.base],
  estiloEmojis: (b) => [b.topeEmojis, objetoDe(b.vozDeConsola).emojis?.base],
  mensajeCierre: (b) => [objetoDe(b.frasesSalida)['g.despedidaTu'], objetoDe(b.frasesSalida)['g.despedidaUsted']],
  mensajeErrorTemporal: (b) => [objetoDe(b.derivacionIntros).modelo_caido],
  mensajeSaludo: (b) => [objetoDe(b.textos).saludo, objetoDe(b.frasesSalida)['g.saludoSinNombre']],
  mensajes: (b) => Object.fromEntries(Object.keys(RESPUESTAS_EN_EL_FLUJO).map((id) => [id, respuestaDelFlujo(b, id)])),
};

/** Por qué ese flujo no puede usar ese campo, o `''`. `guion` es el que rige hoy. */
function faltaEnElFlujo(campo, base, guion, valor) {
  if (campo === 'mensajes') {
    const faltan = Object.keys(valor).filter((id) => typeof respuestaDelFlujo(base, id) !== 'string');
    return faltan.length ? `el flujo no tiene esas respuestas: ${faltan.join(', ')}` : '';
  }
  if (campo === 'mensajeErrorTemporal' && !objetoDe(base.derivacionIntros).modelo_caido) return 'no tiene `derivacionIntros.modelo_caido`';
  const [marca, opciones] = campo === 'tratamiento' ? ['{TRATO}', 'trato'] : campo === 'estiloEmojis' ? ['{EMOJIS}', 'emojis'] : [];
  if (!marca) return '';
  if (!guion.includes(marca)) return `el guion que rige no trae la marca ${marca}`;
  return objetoDe(base.vozDeConsola)[opciones]?.[valor] ? '' : `«Config base» no trae \`vozDeConsola.${opciones}.${valor}\``;
}

/** Qué campos de Configuración lee el flujo: lo único que escribe `datosAsistente.consola`. */
async function cambiarConsola(cfg, contexto, estado) {
  const { datosDeConsola, huellaDeTexto, log } = contexto;
  const { ficha, interruptor, claves, telefonos } = estado;
  const campos = cfg.campos === 'ninguno' ? [] : cfg.campos.split(',');
  const soloPrueba = cfg.soloPrueba === true;
  const aprobados = {};
  const antes = interruptor.consola;
  // Lo guardado puede estar mal formado: el resumen no puede frenar a `ninguno`.
  const resumen = (c) => (c ? `${Array.isArray(c.campos) ? c.campos.join(', ') : 'ilegible'}${c.soloPrueba ? ' (solo teléfonos de prueba)' : ''}` : 'ninguno');
  log(`Datos de Configuración que lee el flujo: hoy ${resumen(antes)} → ${resumen(campos.length ? { campos, soloPrueba } : null)}.`);

  if (campos.length) {
    let flujo;
    try { flujo = JSON.parse(readFileSync(cfg.flujo, 'utf8')); } catch { log('✗ No se pudo leer --flujo como JSON.'); return 2; }
    const nodos = flujo?.nodes ?? [];
    const asignaciones = nodos.find((n) => n?.name === 'Config base')?.parameters?.assignments?.assignments;
    if (!Array.isArray(asignaciones)) { log('✗ No sirve --flujo: no tiene el nodo «Config base» con asignaciones.'); return 2; }
    const base = Object.fromEntries(asignaciones.map((a) => [a.name, a.value]));
    if (base.tenantId !== cfg.tenant) { log('✗ No sirve --flujo: su «Config base» no tiene el `tenantId` de --tenant.'); return 2; }
    if (!String(nodos.find((n) => n?.name === 'Config del negocio')?.parameters?.jsCode ?? '').includes('function datosDeConsola(')) {
      log('✗ Ese flujo no lee datos de Configuración («Config del negocio» sin `datosDeConsola`): no se enciende nada.');
      return 2;
    }
    // Con datos en vivo encendidos rige la versión vigente (si es válida) sobre lo incrustado.
    const vivas = interruptor.activo === true && claves !== undefined && !contexto.validador.motivoDeRechazo(claves) ? claves : {};
    const excluidas = String(base.clavesSinDatosEnVivo ?? '').split(',');
    const guion = LISTAS.map((k) => {
      const v = !excluidas.includes(k) && vivas[k] !== undefined ? vivas[k] : base[k];
      return typeof v === 'string' ? v : JSON.stringify(v ?? '');
    }).join('\n');
    const negocio = (await ficha.collection('config').doc('negocio').get()).data() ?? {};
    const GUARDADO = { horario: 'horarios' };
    let frena = false;
    for (const campo of campos) {
      // Un texto libre se enciende con la huella del que se muestra aquí: si después lo editan, deja de viajar.
      if (campo === 'mensajes') {
        for (const id of Object.keys(RESPUESTAS_EN_EL_FLUJO)) {
          const texto = objetoDe(negocio.mensajes)[id];
          if (typeof texto === 'string' && texto.trim() !== '') aprobados[id] = huellaDeTexto(texto);
        }
      } else if (campo.startsWith('mensaje') && typeof negocio[campo] === 'string') aprobados[campo] = huellaDeTexto(negocio[campo]);
      // Sin `soloPrueba`: aquí se mira qué viajaría a quien corresponda.
      const { datosDeConsola: viaja } = datosDeConsola({ datosAsistente: { consola: { campos: [campo], aprobados } } }, negocio, null);
      const valor = viaja?.[campo === 'estiloEmojis' ? 'emojis' : campo];
      log(`  ${campo}`);
      log(visible(`    guardado: ${JSON.stringify(negocio[GUARDADO[campo] ?? campo] ?? null)}`));
      log(visible(`    viajaría: ${JSON.stringify(valor ?? null)}`));
      log(visible(`    el flujo usa hoy: ${JSON.stringify(HOY_EN_EL_FLUJO[campo](base))}`));
      const motivo = valor === undefined ? 'no está guardado en Configuración o no es válido' : faltaEnElFlujo(campo, base, guion, valor);
      if (motivo) { log(`✗ ${campo}: ${motivo}.`); frena = true; continue; }
      const enElCodigo = (marca) => nodos.some((n) => String(n?.parameters?.jsCode ?? '').includes(marca));
      if (campo === 'mensajeCierre' && !objetoDe(base.frasesSalida)['g.despedidaTu'] && !enElCodigo("{ tipo: 'despedida' }")) {
        log('✗ mensajeCierre: ese flujo no tiene despedida.'); frena = true; continue;
      }
      if (campo === 'mensajes') {
        const quedan = Object.keys(RESPUESTAS_EN_EL_FLUJO).filter((id) => aprobados[id] && !valor[id]);
        if (quedan.length) { log(`✗ mensajes: textos que no son válidos: ${quedan.join(', ')}.`); frena = true; continue; }
        if (!enElCodigo('const DC_RESPUESTAS')) { log('✗ mensajes: ese flujo todavía no usa las respuestas de Configuración.'); frena = true; continue; }
      }
      if (campo === 'mensajeSaludo' && !nodos.some((n) => String(n?.parameters?.jsCode ?? '').includes('function vdSaludo('))) {
        log('✗ mensajeSaludo: ese flujo todavía no usa el saludo de Configuración.'); frena = true; continue;
      }
      if (campo === 'horario') {
        const pisados = diasQuePisanElCierrePorTienda(valor.dias, base.horarioCierresPorTienda);
        if (pisados.length) log(`  ⚠ horario (${pisados.join(', ')}): el cierre de Configuración no coincide con el más tardío por tienda; valdrá para todas las tiendas.`);
      }
    }
    if (frena) { log('✗ No se enciende ningún campo.'); return 2; }
    if (Object.keys(aprobados).length) {
      const huella = huellaDeTexto(JSON.stringify(aprobados));
      log(`  Huella de los textos que se aprueban: ${huella}`);
      if (cfg.aplicar && cfg.textos !== huella) {
        log('✗ `--textos` no es la huella de estos textos: falta, o cambiaron después del seco. Repita el seco y vuelva a leerlos.');
        return 2;
      }
    }
    if (soloPrueba && !telefonos.length) log('  ⚠ No hay teléfonos de prueba: con --solo-prueba nadie recibirá estos datos.');
  }

  const despues = campos.length ? { campos, soloPrueba, ...(Object.keys(aprobados).length ? { aprobados } : {}) } : null;
  const igual = despues === null ? antes === undefined
    : JSON.stringify(antes?.campos) === JSON.stringify(campos) && antes?.soloPrueba === soloPrueba
      && [...new Set([...Object.keys(antes?.aprobados ?? {}), ...Object.keys(aprobados)])].every((k) => antes?.aprobados?.[k] === aprobados[k]);
  if (igual) { log('  Sin diferencias.'); return 0; }
  if (despues === null && !String(cfg['aprobado-por'] ?? '').trim()) log('  ⚠ Sin --aprobado-por: la auditoría queda sin quién lo aprobó.');
  if (!cfg.aplicar) { log(SECO); return 1; }
  // La auditoría lleva los nombres de los campos, nunca sus valores.
  await escribir(cfg, contexto, { ...estado, cambios: { consola: despues }, registro: { campos, soloPrueba } });
  log(`\n✓ Escrito: consola = ${resumen(despues)}.`);
  return 0;
}

export async function ejecutar(cfg, { db, FieldValue, validador, revision, leerTelefonos, datosDeConsola, huellaDeTexto, log = console.log, cargar = cargarDelFlujo }) {
  const ficha = db.doc(`tenants/${cfg.tenant}`);
  const snap = await ficha.get();
  if (!snap.exists) { log(`✗ No existe el comercio «${cfg.tenant}».`); return 2; }
  const interruptor = snap.get('datosAsistente') ?? {};
  const docs = (await ficha.collection('versionesAsistente').get()).docs;
  const versiones = new Map(docs.map((d) => [Number(d.id), d.data()]));
  const clavesDe = (n) => versiones.get(n)?.claves;
  const estadoDe = (n) => {
    if (n === undefined) return 'no hay';
    if (validador === undefined) return `${n}: sin validar`; // solo «apagar»
    const m = clavesDe(n) === undefined ? 'no existe' : validador.motivoDeRechazo(clavesDe(n));
    return m ? `${n}: INVÁLIDA (${m})` : `${n}: válida`;
  };

  log(`Comercio ${cfg.tenant} · encendido: ${interruptor.activo === true ? 'SÍ' : 'no'} · versiones guardadas: ${versiones.size}`);
  log(`  vigente ${estadoDe(interruptor.vigente)} · borrador ${estadoDe(interruptor.borrador)} · anterior ${interruptor.anterior ?? 'no hay'}`);
  if (interruptor.borrador !== undefined && estadoDe(interruptor.borrador).includes('INVÁLIDA')) {
    log(`  ⚠ El borrador es inválido: ${AVISO_INVALIDO}.`);
  }
  if (cfg.accion === 'ver') return 0;
  if (cfg.accion === 'respaldar') {
    guardarRespaldo(cfg.respaldo, { tenant: cfg.tenant, datosAsistente: interruptor, versiones: Object.fromEntries(versiones) });
    log(`✓ Respaldo escrito en ${cfg.respaldo}.`);
    return 0;
  }

  const vigente = interruptor.vigente;
  if (cfg.accion === 'consola') {
    return cambiarConsola(cfg, { db, FieldValue, validador, datosDeConsola, huellaDeTexto, log }, {
      ficha, interruptor, versiones, claves: clavesDe(vigente),
      telefonos: cfg.campos === 'ninguno' ? [] : leerTelefonos(interruptor),
    });
  }
  if (INTERRUPTOR.includes(cfg.accion)) {
    return cambiarInterruptor(cfg, { db, FieldValue, validador, revision, leerTelefonos, log },
      {
        ficha, interruptor, versiones, vigente, claves: clavesDe(vigente),
        // Lo que se sembró queda registrado en su versión (`accion: 'sembrar'`), que no se reescribe.
        siembra: [...versiones.values()].find((v) => v.accion === 'sembrar')?.claves,
      });
  }
  const siguiente = Math.max(0, ...versiones.keys()) + 1;
  let claves;
  let destino; // la versión que se crea (`nueva`) o a la que se apunta
  let cambios; // campos de la ficha
  // La lista de claves que el flujo aplica: la de --flujo o la guardada en la ficha la última vez.
  let admitidas = interruptor.clavesDelFlujo;
  let flujo;
  if (cfg.flujo) {
    await cargar();
    try {
      flujo = JSON.parse(readFileSync(cfg.flujo, 'utf8'));
      const r = listaDelFlujo(flujo, cfg.tenant);
      for (const a of r.avisos) log(`  ⚠ ${a}`);
      admitidas = r.claves;
    } catch (e) { log(`✗ No sirve --flujo: ${e.message}.`); return 2; }
  }
  if (cfg.accion === 'sembrar') {
    if (versiones.size > 0) { log('✗ Ya hay versiones: se siembra una sola vez. Use «borrador».'); return 2; }
    const r = clavesDesdeFlujo(flujo, validador, cfg.tenant);
    claves = r.claves;
    if (r.omitidas.length) log(`  omitidas: ${r.omitidas.join(', ')}`);
    destino = { n: 1, nueva: true };
    cambios = { vigente: 1 };
  } else if (cfg.accion === 'borrador') {
    if (clavesDe(vigente) === undefined) { log('✗ No hay versión vigente: primero «sembrar».'); return 2; }
    const pedidos = JSON.parse(readFileSync(cfg.datos, 'utf8'));
    if (pedidos === null || typeof pedidos !== 'object' || Array.isArray(pedidos)) { log('✗ --datos es un objeto { "clave": valor }.'); return 2; }
    claves = Object.fromEntries(Object.entries({ ...clavesDe(vigente), ...pedidos }).filter(([, v]) => v !== null));
    destino = { n: siguiente, nueva: true };
    cambios = { borrador: siguiente };
  } else {
    const n = cfg.accion === 'promover' ? interruptor.borrador : Number(cfg.version ?? interruptor.anterior);
    if (!Number.isInteger(n) || clavesDe(n) === undefined) {
      log(cfg.accion === 'promover' ? '✗ No hay borrador que promover.' : '✗ No hay versión a la que volver (use --version).');
      return 2;
    }
    if (cfg.accion === 'volver' && n === vigente) { log(`✗ La versión ${n} ya es la vigente.`); return 2; }
    claves = clavesDe(n);
    destino = { n, nueva: false };
    cambios = { vigente: n, anterior: vigente ?? null, ...(cfg.accion === 'promover' ? { borrador: null } : {}) };
  }

  const motivo = validador.motivoDeRechazo(claves);
  if (motivo) {
    log(`✗ La versión es inválida (${motivo}): no se guarda. El servidor no la entregaría y ${AVISO_INVALIDO}.`);
    return 2;
  }
  const antes = clavesDe(vigente) ?? {};
  // Volver a lo que ya estuvo vigente es la salida de emergencia: avisa y no frena.
  const emergencia = cfg.accion === 'volver' && (await yaVigentes(ficha)).has(destino.n);
  if (!emergencia) {
    await cargar();
    if (!Array.isArray(admitidas)) {
      log('✗ No se sabe qué claves aplica el flujo de este comercio: repita con --flujo <json del flujo vivo>.');
      return 2;
    }
    log(`  El flujo aplica en vivo: ${admitidas.join(', ')}.`);
    const sembrada = [...versiones.values()].find((v) => v.accion === 'sembrar')?.claves;
    const base = baseDe(flujo, sembrada ?? antes, admitidas);
    const fallas = Object.entries(claves).flatMap(([k, v]) => {
      if (!admitidas.includes(k)) return [`«${k}»: este comercio no la aplica en vivo (quítela con null)`];
      return conForma(k, v) && entra(base, k, v) ? [] : [`«${k}»: no tiene la forma que el flujo lee y lo descartaría`];
    });
    if (fallas.length) {
      for (const f of fallas) log(`✗ ${f}.`);
      return 2;
    }
  }
  if (cfg.flujo) cambios.clavesDelFlujo = admitidas;
  const hallazgos = revisarTextos(antes, claves, revision, validador);
  // La primera siembra copia lo que trae el JSON indicado: sus hallazgos se avisan. Lo demás frena como siempre.
  const primeraSiembra = cfg.accion === 'sembrar' && vigente === undefined;
  if (primeraSiembra) log('  Origen: el JSON de --flujo. NO se comprueba que sea el publicado: verifíquelo antes de aplicar.');
  // Las etiquetas que la vigente ya trae, por clave.
  const heredadas = new Set(revisarTextos({}, antes, revision, validador)
    .flatMap((h) => (h.etiquetas ?? []).filter((e) => HEREDABLES.has(e)).map((e) => `${h.clave}|${e}`)));
  let frena = false;
  for (const h of hallazgos) {
    const nuevas = h.etiquetas?.filter((e) => !heredadas.has(`${h.clave}|${e}`)) ?? [h.detalle];
    const rechazado = h.nivel === 'rechazado';
    const esteFrena = rechazado && !primeraSiembra && nuevas.length > 0;
    frena ||= esteFrena;
    log(`  ${primeraSiembra || (rechazado && !esteFrena) ? 'AVISO de ' : ''}revisión (${h.clave}, ${h.nivel}: ${h.detalle}`
      + `${esteFrena ? `; frena por: ${nuevas.join(', ')}` : ''}): «${visible(h.texto)}»`);
  }
  for (const h of revisarVentanas(antes, claves, revision, validador)) {
    const esteFrena = !primeraSiembra && !h.heredado;
    frena ||= esteFrena;
    log(`  ${esteFrena ? '' : 'AVISO de '}revisión (${h.clave}, ${h.nivel}: ${h.detalle}): «${visible(h.texto)}»`);
  }
  if (frena) {
    if (!emergencia) { log('✗ El texto no pasa la revisión: no se guarda ni se publica.'); return 2; }
    log('  ⚠ Esa versión ya estuvo vigente: se avisa y se permite volver.');
  }
  // Precios, cobro, pagos o identidad no se distinguen sin listas de frases: CUALQUIER cambio del guion pide la batería.
  const publica = cfg.accion === 'promover' || (cfg.accion === 'volver' && !emergencia);
  const guion = GUION.filter((k) => JSON.stringify(antes[k]) !== JSON.stringify(claves[k]));
  if (publica && guion.length && !String(cfg.pruebas ?? '').trim()) {
    log(`✗ Cambia ${guion.map((k) => `\`${k}\``).join(', ')}: ${cfg.accion} exige --pruebas con la referencia de la batería.`);
    return 2;
  }

  avisarDinero(antes, claves, log);
  const lineas = diferencia(clavesDe(vigente), claves);
  log(`\nDe la vigente (${vigente ?? 'ninguna'}) a la versión ${destino.n}:`);
  log(lineas.length ? lineas.join('\n') : '  sin diferencias de contenido');
  log('  Quien aprueba lee TODAS las líneas: el validador es un filtro contra descuidos, no una barrera.');
  if (!cfg.aplicar) { log(SECO); return lineas.length ? 1 : 0; }

  await escribir(cfg, { db, FieldValue }, {
    ficha, interruptor, versiones, cambios, nueva: destino.nueva ? { n: destino.n, claves } : null,
    registro: { version: destino.n, versionAnterior: vigente ?? null },
  });
  log(`\n✓ Escrito: ${Object.entries(cambios).filter(([k]) => k !== 'clavesDelFlujo').map(([k, v]) => `${k} = ${v ?? '(quitado)'}`).join(', ')}. No se cambió el encendido.`);
  return 0;
}

/** El validador COMPILADO del servidor. Se niega si el compilado falta o es más viejo que el fuente. */
async function cargarValidador() {
  const viejo = (lib, fuente) => !existsSync(lib) || statSync(lib).mtimeMs < statSync(fuente).mtimeMs;
  if (viejo(new URL('../../functions/lib/core/conversacion/salidaCampana.js', import.meta.url), new URL('../../functions/src/core/conversacion/salidaCampana.ts', import.meta.url))
    || viejo(new URL('../../functions/lib/central/asistente/datosAsistente.js', import.meta.url), new URL('../../functions/src/central/asistente/datosAsistente.ts', import.meta.url))
    || viejo(new URL('../../functions/lib/central/asistente/datosDeConsola.js', import.meta.url), new URL('../../functions/src/central/asistente/datosDeConsola.ts', import.meta.url))
    || viejo(new URL('../../functions/lib/central/asistente/comportamiento.js', import.meta.url), new URL('../../functions/src/central/asistente/comportamiento.ts', import.meta.url))) {
    throw new Error('falta compilar el validador: corra pnpm functions:build');
  }
  const validador = await import('../../functions/lib/central/asistente/datosAsistente.js');
  const comportamiento = await import('../../functions/lib/central/asistente/comportamiento.js');
  const { leerTelefonosDePrueba } = await import('../../functions/lib/core/conversacion/salidaCampana.js');
  const { datosDeConsolaParaElFlujo, huellaDeTexto } = await import('../../functions/lib/central/asistente/datosDeConsola.js');
  return { validador, revision: (t) => comportamiento.verificarPatrones(t), leerTelefonos: leerTelefonosDePrueba, datosDeConsola: datosDeConsolaParaElFlujo, huellaDeTexto };
}

async function principal() {
  const a = analizarArgumentos(process.argv.slice(2));
  if (!a.ok) { console.error(`\n  ✗ ${a.motivo}\n\n  ${USO}\n`); process.exit(2); }
  // El corte (`apagar`, `consola --campos ninguno`) no carga nada compilado: no puede depender de `functions/lib`.
  const { validador, revision, leerTelefonos, datosDeConsola, huellaDeTexto } = esCorte(a.cfg) ? {} : await cargarValidador();
  const { initializeApp } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  initializeApp({ projectId: a.cfg.proyecto });
  const db = getFirestore();
  const codigo = await ejecutar(a.cfg, { db, FieldValue, validador, revision, leerTelefonos, datosDeConsola, huellaDeTexto });
  await db.terminate().catch(() => {});
  process.exit(codigo);
}

const directo = () => {
  try { return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]); } catch { return false; }
};
if (directo()) principal().catch((e) => { console.error(`\n  ✗ ${e.message}\n`); process.exit(3); });
