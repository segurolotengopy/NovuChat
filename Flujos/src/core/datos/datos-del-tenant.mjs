/**
 * CORE · DATOS DEL TENANT EN EL ARMADO (B0, 29/11/2026; diseño de la dueña del core).
 *
 * Un cliente nuevo NO trae código: trae DATOS. El manifiesto de un armado declara `tenant` y `datosDelTenant: ["menu", "saludo", …]`, y el armado
 * escribe esas claves en el nodo «Config base» leyendo `admin/scripts/datos/<tenant>/config-base.json`. Este es el ÚNICO lector de ese archivo:
 * lo usa el ensamblador por manifiesto (`admin/scripts/ensamblar-flujo.mjs`) y lo usará el armador de venta digital (Etapa 2).
 * Un solo mecanismo y un solo formato.
 *
 * EL ARCHIVO es versionado y solo lleva datos públicos del comercio: un objeto JSON `{ clave: valor }`. Un valor es un texto, un número finito,
 * un booleano, o un objeto o lista de esos (que viaja a «Config base» como TEXTO JSON, igual que `vendiblesCatalogo`).
 *
 * LO QUE NUNCA ENTRA (cada guarda falla con el archivo y la clave):
 *   - un teléfono o un identificador (7 o más dígitos seguidos, o 8 o más separados solo por espacios, guiones, paréntesis o «+»), un enlace `wa.me`
 *     o `api.whatsapp.com`, una ruta de webhook, y un marcador `REEMPLAZAR_` (los marcadores se resuelven al publicar, desde la tabla local);
 *   - una clave RESERVADA de «Config base»: las del canal (`phoneNumberId`, `numeroDueno`, `waGraphVersion`), el estado del comercio y los RÓTULOS
 *     DEL COBRO SIMULADO (`rotuloDemo`, `captionQr`, `textoPagoSimulado`, `qrMediaId`, `qrUrl`): la prohibición 3 de CLAUDE.md no es un dato editable;
 *     y las SEÑALES INTERNAS del flujo (`avisarDueno`, `textoAvisoTransferencia`, `avisoPlantilla`, `porCodigo`, `mensajeCodigo`);
 *   - una clave que el manifiesto no declara, o una declarada que el archivo no trae (las dos listas coinciden exactamente);
 *   - un valor `null`, un número no finito, un texto de más de 4000 caracteres, o una clave cuyo JSON pasa de 20000.
 * Además, el armado no pisa una asignación de «Config base» que hoy lleva un marcador `REEMPLAZAR_`.
 *
 * Todas las expresiones regulares son lineales (sin cuantificadores anidados).
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));

/** La carpeta de los datos versionados; las pruebas pasan otra. */
export const RAIZ_DATOS = resolve(aqui, '../../../../admin/scripts/datos');
export const ARCHIVO_DE_DATOS = 'config-base.json';
export const NODO_CONFIG_BASE = 'Config base';
export const TIPO_SET = 'n8n-nodes-base.set';
/** Prefijo del `id` de las asignaciones que agrega el armado: así se quitan y se vuelven a poner canónicas. */
export const PREFIJO_ID = 'dt-';
export const TOPE_TEXTO = 4000;
export const TOPE_JSON_POR_CLAVE = 20000;
export const TOPE_CLAVES = 40;

export const CLAVES_RESERVADAS = Object.freeze([
  'phoneNumberId', 'numeroDueno', 'waGraphVersion', 'estadoComercio', 'mensajeComercioSuspendido',
  'rotuloDemo', 'captionQr', 'textoPagoSimulado', 'qrMediaId', 'qrUrl',
  // Señales internas del flujo, no datos: con `avisarDueno` como dato, un «Hola» mandaría un aviso al negocio (revisión del #1182).
  'avisarDueno', 'textoAvisoTransferencia', 'avisoPlantilla', 'porCodigo', 'mensajeCodigo',
]);

const RE_TENANT = /^[a-z0-9][a-z0-9-]{0,39}$/;
const RE_CLAVE = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/;

/** ¿El texto trae un teléfono o un identificador? Recorre una vez, sin regex con retroceso. */
export function traeTelefonoOIdentificador(texto) {
  const s = String(texto);
  let seguidos = 0; // dígitos pegados
  let grupo = 0; // dígitos de un grupo separado solo por espacios, guiones, paréntesis o «+»
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 48 && c <= 57) {
      seguidos++; grupo++;
      if (seguidos >= 7 || grupo >= 8) return true;
    } else {
      seguidos = 0;
      const ch = s[i];
      if (!(ch === ' ' || ch === '-' || ch === '(' || ch === ')' || ch === '+')) grupo = 0;
    }
  }
  return false;
}

/** Por qué un texto no puede ir en el archivo de datos, o `''` si puede. */
export function motivoDeTextoProhibido(texto) {
  const s = String(texto);
  const plano = s.toLowerCase();
  if (s.length > TOPE_TEXTO) return `pasa de ${TOPE_TEXTO} caracteres (${s.length})`;
  if (s.includes('REEMPLAZAR_')) return 'trae un marcador REEMPLAZAR_ (los marcadores se resuelven al publicar, no en los datos)';
  if (plano.includes('wa.me/') || plano.includes('api.whatsapp.com')) return 'trae un enlace de WhatsApp (lleva un teléfono)';
  if (plano.includes('/webhook')) return 'trae una ruta de webhook';
  if (traeTelefonoOIdentificador(s)) return 'trae un teléfono o un identificador (demasiados dígitos seguidos)';
  return '';
}

function revisarValor(v, donde, profundidad) {
  if (profundidad > 6) throw new Error(`${donde}: demasiados niveles anidados`);
  if (typeof v === 'string') {
    const m = motivoDeTextoProhibido(v);
    if (m) throw new Error(`${donde}: ${m}`);
    return;
  }
  if (typeof v === 'boolean') return;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`${donde}: un número tiene que ser finito`);
    if (traeTelefonoOIdentificador(String(Math.abs(v)))) throw new Error(`${donde}: trae un teléfono o un identificador (un número de 7 o más dígitos)`);
    return;
  }
  if (Array.isArray(v)) {
    v.forEach((x, i) => revisarValor(x, `${donde}[${i}]`, profundidad + 1));
    return;
  }
  if (v !== null && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      const m = motivoDeTextoProhibido(k);
      if (m) throw new Error(`${donde}: la clave interna «${k.slice(0, 40)}» ${m}`);
      revisarValor(x, `${donde}.${k}`, profundidad + 1);
    }
    return;
  }
  throw new Error(`${donde}: tipo no admitido (${v === null ? 'null' : typeof v}); solo texto, número, booleano, objeto o lista`);
}

/** La lista `datosDelTenant` de un manifiesto, validada: claves únicas, con forma de clave y ninguna reservada. */
export function clavesDeclaradas(claves, donde = 'el manifiesto') {
  if (!Array.isArray(claves) || claves.length === 0) throw new Error(`${donde}: \`datosDelTenant\` es una lista no vacía de claves`);
  if (claves.length > TOPE_CLAVES) throw new Error(`${donde}: \`datosDelTenant\` admite hasta ${TOPE_CLAVES} claves`);
  const vistas = new Set();
  for (const c of claves) {
    if (typeof c !== 'string' || !RE_CLAVE.test(c)) throw new Error(`${donde}: «${String(c).slice(0, 40)}» no es una clave válida de \`datosDelTenant\` (letras y dígitos, empieza por letra, hasta 40)`);
    if (CLAVES_RESERVADAS.includes(c)) throw new Error(`${donde}: la clave «${c}» es reservada de «${NODO_CONFIG_BASE}» y no es un dato del tenant (canal, estado, rótulos del cobro simulado o señales internas del flujo)`);
    if (vistas.has(c)) throw new Error(`${donde}: la clave «${c}» está repetida en \`datosDelTenant\``);
    vistas.add(c);
  }
  return [...claves];
}

/** La ruta del archivo de datos de un tenant, y solo dentro de la carpeta de datos. */
export function rutaDeDatos(tenant, raizDatos = RAIZ_DATOS) {
  if (typeof tenant !== 'string' || !RE_TENANT.test(tenant)) throw new Error(`el tenant «${String(tenant).slice(0, 40)}» no es válido: minúsculas, dígitos y guiones, hasta 40`);
  const base = resolve(raizDatos);
  const ruta = resolve(base, tenant, ARCHIVO_DE_DATOS);
  if (!ruta.startsWith(base + sep)) throw new Error(`la ruta de los datos de «${tenant}» sale de ${base}`);
  return ruta;
}

/**
 * Lee y valida los datos de un tenant. Devuelve `{ clave: valor }` con EXACTAMENTE las claves declaradas, en el orden declarado.
 * Falla si falta el archivo, si no es un objeto JSON, si falta una clave declarada, si sobra una no declarada, o si algún valor no pasa las guardas.
 */
export function leerDatosDelTenant({ tenant, claves, raizDatos = RAIZ_DATOS }) {
  const ruta = rutaDeDatos(tenant, raizDatos);
  const declaradas = clavesDeclaradas(claves, `datos de «${tenant}»`);
  let crudo;
  try { crudo = readFileSync(ruta, 'utf8'); } catch (e) {
    if (e && e.code === 'ENOENT') throw new Error(`faltan los datos del tenant «${tenant}»: no existe ${ruta}`);
    throw e;
  }
  let datos;
  try { datos = JSON.parse(crudo); } catch (e) { throw new Error(`${ruta}: no es JSON válido (${e.message})`); }
  if (datos === null || typeof datos !== 'object' || Array.isArray(datos)) throw new Error(`${ruta}: tiene que ser un objeto JSON { clave: valor }`);
  const sobran = Object.keys(datos).filter((k) => !declaradas.includes(k));
  if (sobran.length) throw new Error(`${ruta}: trae claves que el manifiesto no declara en \`datosDelTenant\`: ${sobran.map((k) => k.slice(0, 40)).join(', ')}`);
  const salida = {};
  for (const c of declaradas) {
    if (!Object.prototype.hasOwnProperty.call(datos, c)) throw new Error(`${ruta}: falta la clave declarada «${c}»`);
    revisarValor(datos[c], `${ruta}: «${c}»`, 0);
    const largo = JSON.stringify(datos[c]).length;
    if (largo > TOPE_JSON_POR_CLAVE) throw new Error(`${ruta}: «${c}» pasa de ${TOPE_JSON_POR_CLAVE} caracteres como JSON (${largo})`);
    salida[c] = datos[c];
  }
  return salida;
}

/** La asignación de «Config base» para un valor: texto, número o booleano tal cual; un objeto o una lista, como TEXTO JSON. */
function asignacionDe(valor) {
  if (typeof valor === 'boolean') return { type: 'boolean', value: valor };
  if (typeof valor === 'number') return { type: 'number', value: valor };
  if (typeof valor === 'string') return { type: 'string', value: valor };
  return { type: 'string', value: JSON.stringify(valor) };
}

function asignacionesDe(flujo, nodo) {
  const n = (flujo && Array.isArray(flujo.nodes) ? flujo.nodes : []).find((x) => x && x.name === nodo);
  if (!n) throw new Error(`datos del tenant: el flujo no tiene el nodo «${nodo}»`);
  if (n.type !== TIPO_SET) throw new Error(`datos del tenant: «${nodo}» no es un nodo Set (${n.type})`);
  const lista = n.parameters && n.parameters.assignments && n.parameters.assignments.assignments;
  if (!Array.isArray(lista)) throw new Error(`datos del tenant: «${nodo}» no tiene la lista de asignaciones`);
  return lista;
}

/** Quita las asignaciones que agregó el armado (las de `id` con prefijo `dt-`). Las que pisó en sitio se vuelven a pisar al aplicar. */
export function quitarDatosDelTenant(flujo, nodo = NODO_CONFIG_BASE) {
  const lista = asignacionesDe(flujo, nodo);
  for (let i = lista.length - 1; i >= 0; i--) {
    if (lista[i] && typeof lista[i].id === 'string' && lista[i].id.startsWith(PREFIJO_ID)) lista.splice(i, 1);
  }
  return flujo;
}

/**
 * Escribe los datos en «Config base», EN SITIO. Una clave que ya tiene asignación se pisa (mismo `id`, mismo lugar); una nueva se agrega al final
 * con `id` `dt-<clave>`. Idempotente: aplicar dos veces da el mismo JSON. Nunca pisa una asignación que hoy lleva un marcador `REEMPLAZAR_`.
 */
export function aplicarDatosDelTenant(flujo, datos, nodo = NODO_CONFIG_BASE) {
  quitarDatosDelTenant(flujo, nodo);
  const lista = asignacionesDe(flujo, nodo);
  for (const [clave, valor] of Object.entries(datos)) {
    if (CLAVES_RESERVADAS.includes(clave)) throw new Error(`datos del tenant: la clave «${clave}» es reservada de «${nodo}»`);
    const a = asignacionDe(valor);
    const previa = lista.find((x) => x && x.name === clave);
    if (previa) {
      if (typeof previa.value === 'string' && previa.value.includes('REEMPLAZAR_')) {
        throw new Error(`datos del tenant: «${clave}» lleva un marcador REEMPLAZAR_ en «${nodo}» y no se pisa con un dato`);
      }
      previa.type = a.type;
      previa.value = a.value;
    } else {
      lista.push({ id: PREFIJO_ID + clave, name: clave, type: a.type, value: a.value });
    }
  }
  return flujo;
}

/**
 * La lista de claves en vivo que declara el código de «Config del negocio» (`CLAVES_EN_VIVO_DE_VENTA` o
 * `…_DE_VENTA_DIGITAL`), leída del propio flujo para no copiarla a mano. Lanza si no hay exactamente una o no es una
 * lista literal de textos.
 */
export function clavesEnVivoDelCodigo(jsCode) {
  const halladas = [...String(jsCode).matchAll(/const CLAVES_EN_VIVO_DE_VENTA(_DIGITAL)? = \[([^\]]*)\];/g)];
  if (halladas.length !== 1) throw new Error('no se puede leer la lista de claves en vivo de «Config del negocio»');
  const [, digital, cuerpo] = halladas[0];
  const claves = [...cuerpo.matchAll(/'([A-Za-z0-9]+)'/g)].map((m) => m[1]);
  if (cuerpo.replace(/'[A-Za-z0-9]+'|[\s,]/g, '') !== '' || !claves.length) throw new Error('la lista de claves en vivo de «Config del negocio» no es una lista literal');
  return { claves, digital: digital !== undefined };
}

/**
 * Los datos de la vía EN VIVO, solo en un flujo cuyo «Config del negocio» la trae: el tenant propio (`tenantId`, el del manifiesto) y, si el comercio
 * excluye claves (`sinDatosEnVivo` del manifiesto), `clavesSinDatosEnVivo`. Son valores del repositorio, sin marcadores: publicar no tiene que reponerlos.
 */
export function declararDatosEnVivo(flujo, { tenant, sinClaves = [] }) {
  const cfg = flujo.nodes.find((n) => n.name === 'Config del negocio');
  if (!String(cfg?.parameters?.jsCode || '').includes('function datosEnVivo(')) return flujo;
  if (sinClaves.length) {
    const { claves } = clavesEnVivoDelCodigo(cfg.parameters.jsCode);
    const ajenas = sinClaves.filter((k) => !claves.includes(k));
    if (ajenas.length) throw new Error(`${tenant}: \`sinDatosEnVivo\` nombra claves que no existen en la lista en vivo del flujo: ${ajenas.join(', ')}`);
  }
  const lista = asignacionesDe(flujo, NODO_CONFIG_BASE);
  for (const [name, value] of [['tenantId', tenant], ['clavesSinDatosEnVivo', sinClaves.join(',')]]) {
    const i = lista.findIndex((x) => x && x.name === name);
    if (i >= 0) lista.splice(i, 1);
    if (value) lista.push({ id: `dv-${name}`, name, type: 'string', value });
  }
  return flujo;
}

/**
 * Lo que llama el armado: con `datosDelTenant` en el manifiesto, lee el archivo del `tenant` y lo escribe en «Config base»; sin esa clave no toca nada.
 * `tenant` sin `datosDelTenant` (o al revés) es un error: un manifiesto a medias no se arma.
 */
export function aplicarDatosDelManifiesto(flujo, manifiesto, raizDatos = RAIZ_DATOS) {
  const m = manifiesto || {};
  if (m.datosDelTenant === undefined) return false;
  if (typeof m.tenant !== 'string') throw new Error(`${m.flujo}: el manifiesto declara \`datosDelTenant\` y le falta \`tenant\` (la carpeta de admin/scripts/datos/<tenant>/)`);
  const datos = leerDatosDelTenant({ tenant: m.tenant, claves: m.datosDelTenant, raizDatos });
  aplicarDatosDelTenant(flujo, datos);
  return true;
}
