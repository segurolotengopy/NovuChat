/**
 * ESCRIBIR EL COBRO POR ALIAS EN PESOS ARGENTINOS DE UN SOLO COMERCIO (`tenants/{id}/config/cobros`) — seco por omisión.
 *
 * QUÉ ES. Los dos datos que encienden el cobro por alias (el flujo n8n del comercio, Argentina B4b):
 * `{ aliasArActivo: true, aliasAr: '<alias>' }`. Los lee `aliasDelTenant` en
 * `functions/src/modulos/cobros/aliasArs.ts`; sin ellos (o con el interruptor apagado) `pedirAliasArs` y `cotejarAliasArs`
 * contestan que el cobro no está disponible y el pago lo coordina recepción. Solo el servidor escribe `config/cobros`
 * (las reglas no lo abren al comercio); este script es el camino. Calcado de `aplicar-catalogo-externo.mjs` (seco, respaldo,
 * precondición, relectura y vuelta atrás) y reutiliza las piezas de `aplicar-consola-conversaciones.mjs`.
 * Escribe SOLO `aliasArActivo` y `aliasAr` y, si se piden (ARS-2), `cvuAr`, `titularAr` y `enlaceAr`; nunca otra clave del documento.
 *
 * ARS-2 (opcionales, cada uno desde un archivo local; NO hay opción para pasar el CVU por la línea de comandos):
 *   --cvu-de-archivo <ruta>      primera línea «CVU:» (exactamente 22 dígitos)
 *   --titular-de-archivo <ruta>  primera línea «Nombre:» (3 a 60 caracteres: letras, espacios, punto, apóstrofo, guion)
 *   --enlace-de-archivo <ruta>   primera URL https:// de un host de la lista cerrada del servidor (mpago.la, etc.)
 * Se validan con las mismas formas que el servidor (las lee de `aliasArs.ts`). La salida nunca imprime CVU, titular ni enlace:
 * solo presente/ausente, longitud y forma válida o inválida. Un dato que no se pide en la corrida no se toca (para quitarlo, `--revertir`).
 * RESPALDO: del valor NUEVO guarda solo su huella SHA-256; del PREVIO guarda el valor en claro (es lo que hace falta para
 * restaurarlo: el archivo es 0600 y se borra cuando ya no se necesita revertir). Por eso `--respaldo` pide una ruta FUERA DEL
 * REPOSITORIO (el scratchpad de la sesión, en `/tmp`): el script rechaza una ruta dentro del repositorio, aunque git la ignore.
 * LA HUELLA del valor nuevo es SHA-256 sin sal: sirve para COMPARAR lo escrito, no es un resguardo del dato.
 * PARA OPERAR se usa `--alias-de-archivo`; `--alias <valor>` es solo para pruebas (el valor queda en el historial del intérprete
 * de comandos y en la lista de procesos).
 *
 *   node scripts/plataforma/aplicar-alias-ars.mjs --proyecto <id> --tenant <id> --alias-de-archivo <ruta> \
 *        [--aplicar] [--respaldo <ruta>] [--confirmo-produccion <tenant>]
 *   node scripts/plataforma/aplicar-alias-ars.mjs --proyecto <id> --tenant <id> --alias <valor> [...]
 *   node scripts/plataforma/aplicar-alias-ars.mjs --proyecto <id> --tenant <id> --alias-de-archivo <ruta> --crear-documento [...]
 *   node scripts/plataforma/aplicar-alias-ars.mjs --proyecto <id> --tenant <id> --apagar [...]
 *   node scripts/plataforma/aplicar-alias-ars.mjs --revertir --respaldo <ruta> --tenant <id> --proyecto <id> \
 *        [--aplicar] [--confirmo-produccion <tenant>]
 *
 * QUÉ HACE.
 *   · EL ALIAS entra por `--alias <valor>` o por `--alias-de-archivo <ruta>` (una sola de las dos): del archivo se toma la
 *     PRIMERA línea que empiece con «Alias:» y su valor, así quien opera no tipea el dato. Se recorta y se valida con LA MISMA
 *     expresión que usa el servidor (`ALIAS_DE_CONFIG` de `aliasArs.ts`, que se lee de ese archivo y no se duplica a mano;
 *     si no se encuentra, el script no corre). Escribe `{ aliasArActivo: true, aliasAr }`.
 *   · `--apagar` (sin alias) escribe SOLO `aliasArActivo: false` y no toca `aliasAr`.
 *   · NUNCA IMPRIME EL ALIAS (ni el previo, ni el nuevo, ni en errores ni en el respaldo del nuevo): dice «presente» o
 *     «ausente», la longitud y «forma válida/inválida», y qué cambiaría. El respaldo guarda el valor PREVIO (para restaurarlo)
 *     y, del nuevo, solo su huella SHA-256.
 *   · SECO (sin `--aplicar`): lee SOLO las dos claves de `config/cobros` (y el nombre de la ficha, para la exclusión). No escribe.
 *   · `--aplicar`: exige `--respaldo`; guarda el valor previo (o su AUSENCIA), lo relee y recién entonces escribe SOLO esas
 *     claves con la precondición de la hora de actualización leída. Relee y compara.
 *   · `--revertir --aplicar`: restaura desde el respaldo (la clave que no existía se ELIMINA). No pisa un cambio ajeno: si lo de
 *     hoy no es lo que escribió este script, sale con 2 sin escribir.
 *   · IDEMPOTENTE: si ya está como se pide, sale con 0 sin escribir.
 *   · Si `config/cobros` no existe, sale con 1: por omisión este script no crea documentos. `--crear-documento` (solo con alias):
 *     `--aplicar` lo CREA con `create()` y ÚNICAMENTE esas dos claves (falla sin escribir si otro proceso lo creó entre la lectura
 *     y la escritura: nunca `set` ni merge) y relee SIN máscara para exigir que sean las únicas claves (si no, sale con 3).
 *     `--revertir` BORRA el documento solo si su contenido sigue siendo exactamente lo que escribió este script.
 *
 * `--entorno staging|produccion` en lugar de `--proyecto <id>`: el id sale de la lista blanca del ENTORNO del proceso
 * (`GCP_PROJECT_ID_STAGING` o `GCP_PROJECT_ID_PROD`), así no viaja en la línea de comandos. No se combina con `--proyecto`.
 *
 * SALVAGUARDA DE PROYECTO. Lista blanca por `GCP_PROJECT_ID_STAGING` y `GCP_PROJECT_ID_PROD`; contra PRODUCCIÓN, `--aplicar`
 * exige `--confirmo-produccion <tenant>` igual a `--tenant`. Contra el emulador (`demo-*`) exige `FIRESTORE_EMULATOR_HOST`
 * local. El id de un proyecto real NUNCA se imprime.
 *
 * SALIDA. 0: seco sin diferencias, o escritura hecha y comprobada. 1: el seco encontró diferencias (o falta la ficha o
 * `config/cobros`). 2: uso o salvaguarda (nada escrito). 3: error de ejecución (solo `e.code ?? e.name`). 130: Ctrl-C.
 *
 * COSTO. Seco: una lectura (dos documentos en un `getAll`). `--aplicar`: dos lecturas y UNA escritura (`update` de dos claves o,
 * con `--crear-documento`, UN `create` más una relectura completa); revertir un documento creado: dos lecturas completas y UN
 * borrado. Más el archivo local del respaldo. 0 mensajes por conversación. NO se corre contra producción sin el «sí» de Andres.
 */
import { createHash } from 'node:crypto';
import { closeSync, fstatSync, openSync, readFileSync, readSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ID_TENANT, comprobarProyecto, comprobarRespaldo, guardarRespaldo, leerRespaldoGenerico, rutaDelRespaldoSigueIgual,
  esTenantExcluido, nombreExcluido, repositorioComun,
} from './aplicar-consola-conversaciones.mjs';

const RAIZ_PROYECTO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
/**
 * ¿La ruta (ya resuelta) cae dentro del repositorio? Cuenta la raíz de este script y la copia principal del repositorio común
 * (de la que un worktree cuelga). `raiz` se inyecta solo en las pruebas.
 */
export function dentroDelRepositorio(real, raiz = RAIZ_PROYECTO) {
  const comun = repositorioComun(raiz);
  const raices = [raiz, ...(comun === null ? [] : [dirname(comun)])];
  return raices.some((r) => real === r || real.startsWith(r.endsWith(sep) ? r : r + sep));
}

const ACTIVO = 'aliasArActivo';
const ALIAS = 'aliasAr';
/** Las tres claves OPCIONALES de ARS-2 (CVU, titular y enlace de pago), con el rótulo de su línea en el archivo del cliente. */
const CVU = 'cvuAr';
const TITULAR = 'titularAr';
const ENLACE = 'enlaceAr';
const EXTRAS = [CVU, TITULAR, ENLACE];
const CLAVES_ACTIVAR = [ACTIVO, ALIAS];
const CLAVES_APAGAR = [ACTIVO];
const TODAS_LAS_CLAVES = [ACTIVO, ALIAS, ...EXTRAS];
const CON_VALOR = ['proyecto', 'entorno', 'tenant', 'alias', 'alias-de-archivo', 'cvu-de-archivo', 'titular-de-archivo',
  'enlace-de-archivo', 'respaldo', 'confirmo-produccion'];
const BANDERAS = ['aplicar', 'revertir', 'apagar', 'crear-documento'];
const MAX_ARCHIVO = 64 * 1024;

/**
 * LA FORMA DEL SERVIDOR. `aliasArs.ts` importa módulos `.js` que Node no resuelve sobre `.ts`, así que no se puede importar:
 * se leen las líneas de sus constantes (`ALIAS_DE_CONFIG`, `CVU_DE_CONFIG`, `TITULAR_DE_CONFIG`, `ENLACE_LARGO_MAXIMO` y
 * `HOSTS_ENLACE_AR`) y se construyen las mismas expresiones. Una sola fuente de verdad; si una línea cambia de forma y no se
 * encuentra, el script no corre (falla cerrado).
 */
const FUENTE_ALIASARS = new URL('../../functions/src/modulos/cobros/aliasArs.ts', import.meta.url);
const falloForma = (nombre) => Object.assign(new Error(`no se encontró ${nombre}`), { code: 'FORMA_NO_ENCONTRADA' });
function expresionDeFuente(nombre, textoFuente) {
  const m = new RegExp(`^const ${nombre} = \\/(.+)\\/([a-z]*);\\s*$`, 'm').exec(textoFuente);
  if (m === null) throw falloForma(nombre);
  return new RegExp(m[1], m[2]);
}
export function formaDelServidor(textoFuente = readFileSync(FUENTE_ALIASARS, 'utf8')) {
  return expresionDeFuente('ALIAS_DE_CONFIG', textoFuente);
}
/** Las formas de ARS-2 leídas del mismo archivo: CVU, titular, largo máximo del enlace y hosts admitidos. */
export function formasDeArs2(textoFuente = readFileSync(FUENTE_ALIASARS, 'utf8')) {
  const largo = /^const ENLACE_LARGO_MAXIMO = (\d+);\s*$/m.exec(textoFuente);
  const hosts = /^const HOSTS_ENLACE_AR = \[([^\]]*)\];\s*$/m.exec(textoFuente);
  if (largo === null) throw falloForma('ENLACE_LARGO_MAXIMO');
  if (hosts === null) throw falloForma('HOSTS_ENLACE_AR');
  const lista = [...hosts[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  if (lista.length === 0) throw falloForma('HOSTS_ENLACE_AR');
  return {
    cvu: expresionDeFuente('CVU_DE_CONFIG', textoFuente), titular: expresionDeFuente('TITULAR_DE_CONFIG', textoFuente),
    titularConDominio: expresionDeFuente('TITULAR_CON_DOMINIO', textoFuente),
    enlaceLargoMaximo: Number(largo[1]), hosts: lista,
  };
}
const FORMA = formaDelServidor();
const FORMAS_ARS2 = formasDeArs2();
/** El valor ya recortado cumple la forma del servidor. */
export const formaValida = (alias) => typeof alias === 'string' && FORMA.test(alias);
/** CVU: exactamente 22 dígitos. */
export const cvuValido = (v) => typeof v === 'string' && FORMAS_ARS2.cvu.test(v);
/** Titular: de 3 a 60 caracteres, sin saltos de línea ni nada que parezca un enlace o un dominio. */
export const titularValido = (v) => typeof v === 'string' && FORMAS_ARS2.titular.test(v) && !FORMAS_ARS2.titularConDominio.test(v);
/**
 * Enlace: https, hasta el largo máximo, host de la lista cerrada, sin credenciales, puerto ni fragmento, y sin barra invertida,
 * arroba ni `%` en el texto crudo (la misma lógica de `enlaceDelTenant`). Devuelve la forma normalizada (`href`) o `null`.
 */
export function enlaceNormalizado(v) {
  if (typeof v !== 'string' || v.length > FORMAS_ARS2.enlaceLargoMaximo || !v.startsWith('https://') || /[\s\u0000-\u001f\u007f#\\@%]/.test(v)) return null;
  let u;
  try { u = new URL(v); } catch { return null; }
  const bien = u.protocol === 'https:' && u.username === '' && u.password === '' && u.port === '' && u.hash === '' && FORMAS_ARS2.hosts.includes(u.hostname);
  return bien ? u.href : null;
}
export const enlaceValido = (v) => enlaceNormalizado(v) !== null;
const VALIDADORES = { [ALIAS]: formaValida, [CVU]: cvuValido, [TITULAR]: titularValido, [ENLACE]: enlaceValido };

const huella = (alias) => createHash('sha256').update(alias, 'utf8').digest('hex');
/** Cómo se muestra un dato (alias, CVU, titular o enlace): NUNCA su valor. */
const describir = (clave, v) => (typeof v === 'string'
  ? `presente (longitud ${v.length}, forma ${VALIDADORES[clave](v.trim()) ? 'válida' : 'inválida'})` : 'ausente');
const describirAlias = (v) => describir(ALIAS, v);

export const USO = '  (en lugar de --proyecto <id>: --entorno staging|produccion, con el id en GCP_PROJECT_ID_STAGING/_PROD del entorno)\n'
  + '  (para operar, el alias va por --alias-de-archivo; --alias <valor> es solo para pruebas: queda en el historial y en la lista de procesos)\n'
  + '  (--respaldo guarda en claro el valor previo del CVU: pida una ruta FUERA del repositorio, p. ej. el scratchpad en /tmp; dentro se rechaza)\n'
  + '  node scripts/plataforma/aplicar-alias-ars.mjs --proyecto <id> --tenant <id> (--alias-de-archivo <ruta> | --alias <valor>) '
  + '[--cvu-de-archivo <ruta>] [--titular-de-archivo <ruta>] [--enlace-de-archivo <ruta>] '
  + '[--crear-documento] [--aplicar] [--respaldo <ruta>] [--confirmo-produccion <tenant>]\n'
  + '  node scripts/plataforma/aplicar-alias-ars.mjs --proyecto <id> --tenant <id> --apagar '
  + '[--aplicar] [--respaldo <ruta>] [--confirmo-produccion <tenant>]\n'
  + '  node scripts/plataforma/aplicar-alias-ars.mjs --revertir --respaldo <ruta> --tenant <id> --proyecto <id> '
  + '[--aplicar] [--confirmo-produccion <tenant>]';

/**
 * Lee un archivo local (regular, hasta 64 KB) y le pide a `extraer` el dato. Devuelve `{ ok, valor }` o `{ ok:false, motivo }`;
 * el motivo nunca lleva el contenido del archivo. `extraer(lineas, texto)` devuelve el dato o `null` si no está.
 */
function leerDeArchivo(ruta, opcion, extraer, motivoAusente) {
  let fd;
  try {
    fd = openSync(ruta, 'r');
    const st = fstatSync(fd);
    if (!st.isFile()) return { ok: false, motivo: `${opcion} no es un archivo regular` };
    if (st.size > MAX_ARCHIVO) return { ok: false, motivo: `${opcion} es demasiado grande (más de 64 KB)` };
    const buf = Buffer.alloc(st.size);
    let leido = 0;
    while (leido < st.size) {
      const n = readSync(fd, buf, leido, st.size - leido, leido);
      if (n === 0) break;
      leido += n;
    }
    const texto = buf.subarray(0, leido).toString('utf8');
    const valor = extraer(texto.split(/\r?\n/), texto);
    if (valor === null) return { ok: false, motivo: motivoAusente };
    return { ok: true, valor };
  } catch (e) {
    return { ok: false, motivo: `no se pudo leer ${opcion} (${e?.code ?? 'error'})` };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** El valor de la PRIMERA línea que empiece con `prefijo`, recortado; `null` si no hay. */
const primeraLinea = (prefijo) => (lineas) => {
  const linea = lineas.find((l) => l.startsWith(prefijo));
  return linea === undefined ? null : linea.slice(prefijo.length).trim();
};

/**
 * Lee la primera línea «Alias:» de un archivo local (regular, hasta 64 KB). Devuelve `{ ok, alias }` o `{ ok:false, motivo }`;
 * el motivo nunca lleva el contenido del archivo.
 */
export function leerAliasDeArchivo(ruta) {
  const r = leerDeArchivo(ruta, '--alias-de-archivo', primeraLinea('Alias:'), 'el archivo no tiene una línea que empiece con «Alias:»');
  return r.ok ? { ok: true, alias: r.valor } : r;
}

/** La primera línea «CVU:» del archivo del cliente. Devuelve `{ ok, cvu }` o `{ ok:false, motivo }`. */
export function leerCvuDeArchivo(ruta) {
  const r = leerDeArchivo(ruta, '--cvu-de-archivo', primeraLinea('CVU:'), 'el archivo no tiene una línea que empiece con «CVU:»');
  return r.ok ? { ok: true, cvu: r.valor } : r;
}

/** La primera línea «Nombre:» del archivo del cliente (el titular). Devuelve `{ ok, titular }` o `{ ok:false, motivo }`. */
export function leerTitularDeArchivo(ruta) {
  const r = leerDeArchivo(ruta, '--titular-de-archivo', primeraLinea('Nombre:'), 'el archivo no tiene una línea que empiece con «Nombre:»');
  return r.ok ? { ok: true, titular: r.valor } : r;
}

/** La primera URL `https://` del archivo cuyo host está en la lista cerrada del servidor. Devuelve `{ ok, enlace }` o `{ ok:false, motivo }`. */
export function leerEnlaceDeArchivo(ruta) {
  const extraer = (_lineas, texto) => {
    for (const candidato of texto.match(/https:\/\/[^\s"'<>]+/g) ?? []) {
      try { if (FORMAS_ARS2.hosts.includes(new URL(candidato).hostname)) return candidato; } catch { /* no es una URL: se sigue con la próxima */ }
    }
    return null;
  };
  const r = leerDeArchivo(ruta, '--enlace-de-archivo', extraer, 'el archivo no tiene una URL https:// de un host admitido');
  return r.ok ? { ok: true, enlace: r.valor } : r;
}

// ===========================================================================
// ARGUMENTOS
// ===========================================================================
export function analizarArgumentos(argv, env = process.env, opciones = {}) {
  const problemas = [];
  const valores = { __proto__: null };
  const banderas = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (typeof a !== 'string' || !a.startsWith('--')) { problemas.push('argumento suelto (sin su opción)'); continue; }
    const nombre = a.slice(2);
    if (BANDERAS.includes(nombre)) {
      if (banderas.includes(nombre)) problemas.push(`opción repetida: --${nombre}`);
      banderas.push(nombre);
    } else if (CON_VALOR.includes(nombre)) {
      if (nombre in valores) problemas.push(`opción repetida: --${nombre}`);
      const valor = argv[i + 1];
      if (valor === undefined || valor.startsWith('--')) { problemas.push(`--${nombre} sin valor`); continue; }
      valores[nombre] = valor;
      i += 1;
    } else {
      problemas.push(`opción desconocida: ${a.split('=')[0].slice(0, 40)}`);
    }
  }
  const aplicar = banderas.includes('aplicar');
  const revertir = banderas.includes('revertir');
  const apagar = banderas.includes('apagar');
  const crearDocumento = banderas.includes('crear-documento');
  const { tenant, respaldo } = valores;
  const confirmo = valores['confirmo-produccion'];
  let { proyecto } = valores;
  if (valores['entorno'] !== undefined) {
    // El id sale del ENTORNO del proceso (lista blanca), nunca de argv. `comprobarProyecto` lo vuelve a validar abajo.
    const VARIABLE = { staging: 'GCP_PROJECT_ID_STAGING', produccion: 'GCP_PROJECT_ID_PROD' }[valores['entorno']];
    if (proyecto !== undefined) problemas.push('--entorno no se combina con --proyecto');
    else if (VARIABLE === undefined) problemas.push('--entorno admite solo staging o produccion');
    else {
      const id = typeof env[VARIABLE] === 'string' ? env[VARIABLE].trim() : '';
      if (id === '') problemas.push(`--entorno ${valores['entorno']}: falta ${VARIABLE} en el entorno`);
      else proyecto = id;
    }
  }

  if (proyecto === undefined && valores['entorno'] === undefined) problemas.push('falta --proyecto (o --entorno)');
  const proy = proyecto === undefined ? { ok: false } : comprobarProyecto(proyecto, env);
  if (proyecto !== undefined && !proy.ok) problemas.push(proy.motivo);

  if (tenant === undefined) problemas.push('falta --tenant');
  else if (tenant.includes(',')) problemas.push('--tenant admite UN solo comercio por corrida (sin comas)');
  else if (!ID_TENANT.test(tenant)) problemas.push('--tenant inválido (minúsculas, dígitos y guiones, de 3 a 60)');
  else if (esTenantExcluido(tenant, env)) {
    problemas.push('este comercio está EXCLUIDO (NOVUCHAT_TENANTS_EXCLUIDOS): no se le corre este script sin una orden expresa de Andres');
  }

  if (confirmo !== undefined) {
    if (proy.ok && proy.entorno !== 'produccion') problemas.push('--confirmo-produccion solo se usa contra producción');
    else if (proy.ok && confirmo !== tenant) problemas.push('--confirmo-produccion no coincide con --tenant');
  } else if (proy.ok && proy.entorno === 'produccion' && aplicar) {
    problemas.push('contra producción, --aplicar exige --confirmo-produccion <tenant> (igual a --tenant)');
  }

  let valor = null;
  const conAlias = 'alias' in valores;
  const conArchivo = 'alias-de-archivo' in valores;
  const conExtras = ['cvu-de-archivo', 'titular-de-archivo', 'enlace-de-archivo'].filter((o) => o in valores);
  if (revertir) {
    if (conAlias || conArchivo || apagar || crearDocumento || conExtras.length) {
      problemas.push('--revertir no admite --alias, --alias-de-archivo, --cvu-de-archivo, --titular-de-archivo, --enlace-de-archivo, --apagar ni --crear-documento: restaura lo del respaldo');
    }
    if (respaldo === undefined) problemas.push('--revertir exige --respaldo <ruta>');
  } else {
    if (apagar && (conAlias || conArchivo || conExtras.length)) problemas.push('--apagar no se combina con --alias, --alias-de-archivo ni los archivos de CVU, titular o enlace');
    else if (conAlias && conArchivo) problemas.push('use --alias o --alias-de-archivo, no los dos');
    if (crearDocumento && apagar) problemas.push('--crear-documento no se combina con --apagar (no se crea un documento para apagar)');
    if (apagar) valor = { [ACTIVO]: false };
    else if (!conAlias && !conArchivo) problemas.push('falta --alias o --alias-de-archivo (o --apagar)');
    else if (!(conAlias && conArchivo)) {
      let crudo = null;
      if (conAlias) crudo = valores['alias'];
      else {
        const l = leerAliasDeArchivo(valores['alias-de-archivo']);
        if (l.ok) crudo = l.alias; else problemas.push(l.motivo);
      }
      if (crudo !== null) {
        const limpio = crudo.trim();
        if (formaValida(limpio)) valor = { [ACTIVO]: true, [ALIAS]: limpio };
        else problemas.push(`el alias no tiene la forma que exige el servidor (letras, dígitos, punto, guion y guion bajo; de 6 a 30; recibido: longitud ${limpio.length}, forma inválida)`);
      }
    }
    // ARS-2: CVU, titular y enlace, cada uno opcional y solo desde un archivo (no hay opción para pasarlos por la línea de
    // comandos). Los mensajes dicen la longitud y «forma inválida», nunca el valor.
    const extras = [
      ['cvu-de-archivo', leerCvuDeArchivo, 'cvu', CVU, cvuValido, 'el CVU no tiene la forma que exige el servidor (exactamente 22 dígitos'],
      ['titular-de-archivo', leerTitularDeArchivo, 'titular', TITULAR, titularValido, 'el titular no tiene la forma que exige el servidor (de 3 a 60 caracteres: letras, espacios, punto, apóstrofo y guion'],
      ['enlace-de-archivo', leerEnlaceDeArchivo, 'enlace', ENLACE, enlaceValido, 'el enlace no tiene la forma que exige el servidor (https, hasta 120 caracteres, host de la lista cerrada, sin credenciales ni fragmento'],
    ];
    for (const [opcion, leer, campo, clave, valida, mensaje] of extras) {
      if (apagar || !(opcion in valores)) continue;
      const l = leer(valores[opcion]);
      if (!l.ok) { problemas.push(l.motivo); continue; }
      const limpio = l[campo].trim();
      // El enlace se guarda en su forma normalizada (`href`), la misma que devuelve el servidor.
      if (valor !== null && valida(limpio)) valor[clave] = clave === ENLACE ? enlaceNormalizado(limpio) : limpio;
      else if (!valida(limpio)) problemas.push(`${mensaje}; recibido: longitud ${limpio.length}, forma inválida)`);
    }
    if (aplicar && respaldo === undefined) problemas.push('--aplicar exige --respaldo <ruta> (por omisión no hay respaldo)');
  }
  let respaldoReal = null;
  let respaldoResuelto = null;
  if (respaldo !== undefined) {
    const r = comprobarRespaldo(respaldo, { ...opciones, lectura: revertir, permitirExistente: !revertir });
    if (!r.ok) problemas.push(r.motivo);
    else if (!revertir && dentroDelRepositorio(r.real, opciones.raiz)) {
      // El respaldo guarda en claro el valor PREVIO del CVU: no puede quedar dentro del repositorio, ni siquiera en una carpeta ignorada.
      problemas.push('--respaldo guarda en claro el valor previo del CVU: tiene que estar FUERA del repositorio (use el scratchpad de la sesión, en /tmp)');
    } else { respaldoReal = respaldo; respaldoResuelto = r.real; }
  }
  if (problemas.length) return { ok: false, problemas };
  return { ok: true, cfg: { proyecto, entorno: proy.entorno, tenant, valor, aplicar, revertir, crearDocumento, respaldo: respaldoReal, respaldoResuelto } };
}

// ===========================================================================
// FORMA DEL DATO Y RESPALDO (el archivo se escribe con `guardarRespaldo`: 0700/0600, O_EXCL, O_NOFOLLOW, relectura)
// ===========================================================================
const tiene = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** Las claves que escribe un valor objetivo. */
const clavesDe = (valor) => (valor[ACTIVO] === true ? [...CLAVES_ACTIVAR, ...EXTRAS.filter((k) => tiene(valor, k))] : CLAVES_APAGAR);
/** La clave del respaldo con la huella de lo escrito: `aliasArHuella`, `cvuArHuella`, `titularArHuella`, `enlaceArHuella`. */
const claveHuella = (k) => `${k}Huella`;

/** Lo que se pide es lo que ya hay: activar = interruptor `true` y las mismas claves; apagar = interruptor `false` (el alias no cuenta). */
export const yaEsto = (config, valor) => tiene(config, ACTIVO) && config[ACTIVO] === valor[ACTIVO]
  && (valor[ACTIVO] !== true || clavesDe(valor).filter((k) => k !== ACTIVO).every((k) => tiene(config, k) && config[k] === valor[k]));

/** Lo que se guarda de lo ESCRITO: el interruptor y, de cada dato, solo su huella (el CVU nuevo nunca queda en claro en el respaldo). */
const escritoDelRespaldo = (valor) => (valor[ACTIVO] === true
  ? Object.fromEntries([[ACTIVO, true], ...clavesDe(valor).filter((k) => k !== ACTIVO).map((k) => [claveHuella(k), huella(valor[k])])])
  : { [ACTIVO]: false });
const coincideConEscrito = (config, escrito) => tiene(config, ACTIVO) && config[ACTIVO] === escrito[ACTIVO]
  && (escrito[ACTIVO] !== true || TODAS_LAS_CLAVES.filter((k) => k !== ACTIVO && tiene(escrito, claveHuella(k)))
    .every((k) => typeof config[k] === 'string' && huella(config[k]) === escrito[claveHuella(k)]));

/** Un valor previo que se pueda respaldar y restaurar con fidelidad: el interruptor booleano, los datos texto corto. */
const previoRespaldable = (config, claves) => claves.every((k) => !tiene(config, k)
  || (k === ACTIVO ? typeof config[k] === 'boolean' : typeof config[k] === 'string' && config[k].length <= 200));

/** Lo que se guarda: el valor previo (o su ausencia) de las claves que se tocan, lo escrito (alias solo por huella) y el entorno. */
export function contenidoDelRespaldo({ entorno, tenant, config, actualizadoEn, valor, documentoCreado = false }) {
  const claves = clavesDe(valor);
  const previo = {};
  for (const k of claves) previo[k] = { presente: tiene(config, k), valor: tiene(config, k) ? config[k] : null };
  return {
    version: 1, campo: ALIAS, entorno, tenant, creadoEn: new Date().toISOString(), configActualizadaEn: actualizadoEn,
    documentoCreado, claves: [...claves], previo, escrito: escritoDelRespaldo(valor),
  };
}

const MOTIVO_FORMA = 'el respaldo no tiene la forma esperada';
export function leerRespaldo(ruta, { entorno, tenant }) {
  const l = leerRespaldoGenerico(ruta, { limite: 64 * 1024 });
  if (!l.ok) return l;
  const r = l.respaldo;
  if (r?.version !== 1 || r.campo !== ALIAS || typeof r.previo !== 'object' || r.previo === null || !Array.isArray(r.claves)) return { ok: false, motivo: MOTIVO_FORMA };
  if (r.tenant !== tenant) return { ok: false, motivo: 'el respaldo es de otro comercio' };
  if (r.entorno !== entorno) return { ok: false, motivo: 'el respaldo es de otro entorno (staging, produccion o emulador)' };
  // Activar: el interruptor, el alias y, en ese orden, las extras que se escribieron (sin repetir). Apagar: solo el interruptor.
  const extrasDelRespaldo = r.claves.slice(2);
  const esActivar = r.claves.length >= 2 && r.claves[0] === ACTIVO && r.claves[1] === ALIAS
    && extrasDelRespaldo.every((k, i) => EXTRAS.includes(k) && (i === 0 || EXTRAS.indexOf(extrasDelRespaldo[i - 1]) < EXTRAS.indexOf(k)));
  const esApagar = r.claves.length === 1 && r.claves[0] === ACTIVO;
  if (!esActivar && !esApagar) return { ok: false, motivo: `${MOTIVO_FORMA} (claves)` };
  if (Object.keys(r.previo).length !== r.claves.length) return { ok: false, motivo: `${MOTIVO_FORMA} (previo)` };
  for (const k of r.claves) {
    const p = r.previo[k];
    if (typeof p !== 'object' || p === null || typeof p.presente !== 'boolean') return { ok: false, motivo: 'el respaldo no dice si las claves existían' };
    if (p.presente ? (k === ACTIVO ? typeof p.valor !== 'boolean' : typeof p.valor !== 'string') : p.valor !== null) {
      // (el valor previo del CVU, del titular y del enlace se guarda en claro: es lo que hace falta para restaurarlo)
      return { ok: false, motivo: 'el respaldo no guardó el valor previo con fidelidad' };
    }
  }
  const e = r.escrito;
  if (typeof e !== 'object' || e === null || typeof e[ACTIVO] !== 'boolean' || e[ACTIVO] !== esActivar) return { ok: false, motivo: 'el respaldo no dice qué valor se escribió' };
  if (esActivar
    ? !(Object.keys(e).length === r.claves.length && r.claves.slice(1).every((k) => /^[0-9a-f]{64}$/.test(e[claveHuella(k)])))
    : Object.keys(e).length !== 1) return { ok: false, motivo: 'el respaldo no dice qué valor se escribió' };
  if ('documentoCreado' in r && typeof r.documentoCreado !== 'boolean') return { ok: false, motivo: `${MOTIVO_FORMA} (documentoCreado)` };
  if (r.documentoCreado === true && (!esActivar || r.claves.some((k) => r.previo[k].presente))) return { ok: false, motivo: 'el respaldo es incoherente: un documento creado no tenía las claves' };
  if (r.documentoCreado === true && r.configActualizadaEn !== null) return { ok: false, motivo: 'el respaldo es incoherente: un documento creado no tenía hora de actualización' };
  return { ok: true, respaldo: r };
}

// ===========================================================================
// EJECUCIÓN
// ===========================================================================
const iso = (t) => (t && typeof t.toDate === 'function' ? t.toDate().toISOString() : null);
const esPrecondicion = (e) => e?.code === 9 || e?.code === 'failed-precondition' || e?.code === 'FAILED_PRECONDITION';
const esYaExiste = (e) => e?.code === 6 || e?.code === 'already-exists' || e?.code === 'ALREADY_EXISTS';
/** El interruptor como texto (`true`/`false`/ausente). */
const textoActivo = (config) => (tiene(config, ACTIVO) ? (typeof config[ACTIVO] === 'boolean' ? String(config[ACTIVO]) : '(forma no reconocida)') : 'AUSENTE');
const textoDato = (clave, config) => (tiene(config, clave) ? describir(clave, config[clave]) : 'ausente');
/** Un valor previo del respaldo, para mostrar: el interruptor tal cual; de los demás datos, nunca su valor. */
const textoPrevio = (clave, p) => {
  if (!p.presente) return 'AUSENTE (se eliminaría la clave)';
  return clave === ACTIVO ? String(p.valor) : describir(clave, p.valor);
};
const textoNuevo = (clave, valor) => (valor[ACTIVO] === true ? describir(clave, valor[clave]) : 'sin cambios (no se toca)');
/** El interruptor y cada dato que se toca (por omisión el alias): solo presente/ausente, longitud y forma, nunca el valor. */
const lineasDe = (rotulo, config, claves = CLAVES_ACTIVAR) => claves.map((k) => (k === ACTIVO
  ? `  «${ACTIVO}» ${rotulo}: ${textoActivo(config)}` : `  «${k}» ${rotulo}: ${textoDato(k, config)}`));

/** Escritura sobre un documento existente: `update` de SOLO las claves del valor, con la precondición de la hora leída. */
async function escribirClaves(ref, campos, ultimaActualizacion) {
  await ref.update(campos, { lastUpdateTime: ultimaActualizacion });
}

/** CREA el documento con ÚNICAMENTE las dos claves: `create()` falla si ya existe (nunca set ni merge). */
async function crearDocumento(ref, valor) {
  await ref.create({ ...valor });
}

/** Lee SOLO las claves que se tocan de `config/cobros` (por omisión el interruptor y el alias) y el nombre de la ficha (para la exclusión por nombre). */
async function leerConfig(db, tenant, claves = CLAVES_ACTIVAR) {
  const ref = db.doc(`tenants/${tenant}/config/cobros`);
  const fichaRef = db.doc(`tenants/${tenant}`);
  const [snap, ficha] = await db.getAll(ref, fichaRef, { fieldMask: [...claves, 'nombre'] });
  return { ref, snap, ficha };
}

/**
 * Revierte un documento que CREÓ este script: lo borra solo si su contenido COMPLETO sigue siendo exactamente lo que
 * escribió (relee sin máscara). Si cambió, sale con 2 sin tocar.
 */
async function revertirDocumentoCreado(cfg, { ref, snap, escrito, clavesEscritas, log, marcar }) {
  log('  El documento config/cobros NO existía antes de este script (se borraría el documento entero)');
  if (!snap.exists) { log('\n  ✓ El documento ya no existe: nada que revertir.\n'); return 0; }
  const completo = await ref.get();
  if (!completo.exists) { log('\n  ✓ El documento ya no existe: nada que revertir.\n'); return 0; }
  const d = completo.data() ?? {};
  const claves = Object.keys(d);
  if (claves.length !== clavesEscritas.length || !clavesEscritas.every((k) => claves.includes(k)) || !coincideConEscrito(d, escrito)) {
    log('\n  ✗ El documento ya no es exactamente lo que escribió este script (otra clave u otro valor): alguien lo cambió después. '
      + 'Borrarlo pisaría ese cambio. No se escribe nada; revíselo a propósito.\n');
    return 2;
  }
  log('  Contenido de hoy: idéntico a lo escrito (solo las claves que escribió este script)');
  if (!cfg.aplicar) { log('\n  Seco: no se escribió nada. Queda un cambio pendiente; agregue --aplicar para borrar el documento.\n'); return 1; }
  marcar('escribiendo');
  try {
    await ref.delete({ lastUpdateTime: completo.updateTime });
    marcar('escrito');
  } catch (e) {
    if (esPrecondicion(e)) { marcar('antes'); log('\n  ✗ El documento cambió entre la lectura y el borrado: no se borró nada. Vuelva a correr el seco.\n'); return 3; }
    throw e;
  }
  const despues = await ref.get();
  if (despues.exists) { log('\n  ✗ El documento sigue existiendo tras el borrado. Revíselo con el seco.\n'); return 3; }
  log('\n  ✓ Revertido: el documento config/cobros creado por este script fue borrado.\n');
  return 0;
}

/**
 * Corre la operación ya validada. `deps`: `{ db, FieldValue, log, marcarEscritura }`. Devuelve el código de salida.
 * Importable para probar la precondición con una base que cambia entre la lectura y la escritura.
 */
export async function ejecutar(cfg, deps) {
  const { db, FieldValue } = deps;
  const log = deps.log ?? ((t) => console.log(t));
  const marcar = deps.marcarEscritura ?? (() => {});
  const rotulo = `${cfg.entorno} · tenant ${cfg.tenant}`;

  // Qué claves se leen: al revertir, todas las posibles (el respaldo dice cuáles se tocaron); si no, el interruptor, el alias y las extras pedidas.
  const aLeer = cfg.revertir ? TODAS_LAS_CLAVES : [...CLAVES_ACTIVAR, ...EXTRAS.filter((k) => tiene(cfg.valor, k))];
  const { ref, snap, ficha: fichaSnap } = await leerConfig(db, cfg.tenant, aLeer);
  // Segunda barrera: el NOMBRE de la ficha también puede nombrar a un comercio excluido (si el id no fuera el esperado).
  if (esTenantExcluido(cfg.tenant, deps.env) || nombreExcluido(fichaSnap.data()?.nombre, deps.env)) {
    log('\n  ✗ Este comercio está EXCLUIDO: no se toca. No se escribió nada.\n');
    return 2;
  }
  if (!fichaSnap.exists) { log(`\n  ✗ ${cfg.tenant}: no existe la ficha del comercio (${cfg.entorno})\n`); return 1; }
  if (cfg.crearDocumento && snap.exists) {
    // Idempotente: el documento ya es EXACTAMENTE lo que esta opción crearía (relee sin máscara).
    const completo = await ref.get();
    const d = completo.exists ? (completo.data() ?? {}) : null;
    if (d !== null && Object.keys(d).length === clavesDe(cfg.valor).length && yaEsto(d, cfg.valor)) {
      log('\n  ✓ config/cobros ya es exactamente lo pedido (solo las claves del alias y sus datos): nada que hacer.\n');
      return 0;
    }
    log(`\n  ✗ config/cobros YA existe (${cfg.entorno}): --crear-documento solo sirve cuando falta. Corra sin esa opción. No se escribió nada.\n`);
    return 2;
  }
  if (!snap.exists && !cfg.revertir && !cfg.crearDocumento) {
    log(`\n  ✗ ${cfg.tenant}: no existe config/cobros (${cfg.entorno}); sin --crear-documento este script no crea documentos\n`);
    return 1;
  }
  const config = snap.data() ?? {};

  // ------------------------------------------------------------------ revertir
  if (cfg.revertir) {
    const lectura = leerRespaldo(cfg.respaldo, cfg);
    if (!lectura.ok) { log(`\n  ✗ ${lectura.motivo}\n`); return 2; }
    const { previo, escrito, claves } = lectura.respaldo;
    log(`\n  ${cfg.aplicar ? 'REVERTIR' : 'SECO (solo una lectura)'} · ${rotulo}\n`);
    if (lectura.respaldo.documentoCreado === true) return revertirDocumentoCreado(cfg, { ref, snap, escrito, clavesEscritas: claves, log, marcar });
    if (!snap.exists) { log(`\n  ✗ ${cfg.tenant}: no existe config/cobros (${cfg.entorno}) y el respaldo no lo creó este script\n`); return 1; }
    for (const k of claves) log(`  «${k}» antes del respaldo: ${textoPrevio(k, previo[k])}`);
    for (const l of lineasDe('hoy', config, claves.length === 1 ? CLAVES_ACTIVAR : claves)) log(l);
    const yaIgual = claves.every((k) => (previo[k].presente ? tiene(config, k) && config[k] === previo[k].valor : !tiene(config, k)));
    if (yaIgual) { log('\n  ✓ El documento ya está como el respaldo: nada que revertir.\n'); return 0; }
    if (!coincideConEscrito(config, escrito)) {
      log('\n  ✗ El documento ya no tiene el valor que escribió este script: alguien lo cambió después (o este script no llegó a escribirlo). '
        + 'Revertir pisaría ese cambio. No se escribe nada; revise el documento y corríjalo a propósito.\n');
      return 2;
    }
    if (!cfg.aplicar) {
      log('\n  Seco: no se escribió nada. Queda un cambio pendiente; agregue --aplicar para revertir.\n');
      return 1;
    }
    const campos = {};
    for (const k of claves) campos[k] = previo[k].presente ? previo[k].valor : FieldValue.delete();
    marcar('escribiendo');
    try {
      await escribirClaves(ref, campos, snap.updateTime);
      marcar('escrito');
    } catch (e) {
      if (esPrecondicion(e)) { marcar('antes'); log('\n  ✗ El documento cambió entre la lectura y la escritura: no se escribió nada. Vuelva a correr el seco.\n'); return 3; }
      throw e;
    }
    const { snap: despues } = await leerConfig(db, cfg.tenant, TODAS_LAS_CLAVES);
    const d = despues.data() ?? {};
    const bien = claves.every((k) => (previo[k].presente ? tiene(d, k) && d[k] === previo[k].valor : !tiene(d, k)));
    if (!bien) { log('\n  ✗ La relectura no coincide con lo esperado. Revise el documento con el seco.\n'); return 3; }
    log('\n  ✓ Revertido: las claves del alias quedaron como antes del script.\n');
    return 0;
  }

  // -------------------------------------------------------- seco y aplicar
  const claves = clavesDe(cfg.valor);
  log(`\n  ${cfg.aplicar ? 'APLICAR' : 'SECO (solo una lectura)'} · ${rotulo}\n`);
  const mostradas = [...CLAVES_ACTIVAR, ...claves.filter((k) => EXTRAS.includes(k))];
  if (!snap.exists) log('  El documento config/cobros no existe: se CREARÍA con solo las claves del alias y sus datos.');
  for (const l of lineasDe('hoy     ', config, mostradas)) log(l);
  log(`  «${ACTIVO}» después  : ${cfg.valor[ACTIVO]}`);
  for (const k of mostradas.filter((x) => x !== ACTIVO)) log(`  «${k}» después  : ${textoNuevo(k, cfg.valor)}`);

  if (yaEsto(config, cfg.valor)) { log('\n  ✓ Ya está escrito con ese valor: nada que hacer.\n'); return 0; }
  if (!cfg.aplicar) { log('\n  Seco: no se escribió nada. Agregue --aplicar (y --respaldo) para escribir.\n'); return 1; }

  const creando = !snap.exists;
  // Solo se escribe encima de un valor que se pueda respaldar con fidelidad y restaurar después.
  if (!previoRespaldable(config, claves)) {
    log('\n  ✗ El documento ya tiene esas claves con una forma que este script no reconoce: no se puede respaldar y restaurar con fidelidad. No se escribe nada.\n');
    return 2;
  }
  try {
    guardarRespaldo(cfg.respaldo, contenidoDelRespaldo({
      entorno: cfg.entorno, tenant: cfg.tenant, config, actualizadoEn: creando ? null : iso(snap.updateTime), valor: cfg.valor, documentoCreado: creando,
    }));
  } catch (e) {
    if (e?.code === 'EEXIST') { log('\n  ✗ Ya existe un archivo en esa ruta de respaldo: un respaldo nunca se pisa; elija otro nombre. No se escribe nada.\n'); return 2; }
    throw e;
  }
  marcar('respaldo');
  // El respaldo tiene que poder LEERSE de vuelta con la forma que --revertir exige, ANTES de tocar el documento.
  const comprobado = (deps.leerRespaldo ?? leerRespaldo)(cfg.respaldo, cfg);
  if (!comprobado.ok) {
    log(`\n  ✗ El respaldo recién guardado no sirve para revertir (${comprobado.motivo}). No se escribe nada; para repetir use OTRA ruta de --respaldo.\n`);
    return 2;
  }
  // Última comprobación antes de tocar el documento: la carpeta del respaldo no cambió (enlace) desde que se validó.
  if (!rutaDelRespaldoSigueIgual(cfg, deps.comprobarRespaldo)) {
    log('\n  ✗ La ruta del respaldo cambió durante la corrida. No se escribe nada.\n');
    return 2;
  }
  log(`\n  Respaldo guardado y releído: ${cfg.respaldo}`);

  marcar('escribiendo');
  try {
    if (creando) await crearDocumento(ref, cfg.valor); else await escribirClaves(ref, { ...cfg.valor }, snap.updateTime);
    marcar('escrito');
  } catch (e) {
    if (creando && esYaExiste(e)) { marcar('respaldo'); log('\n  ✗ config/cobros fue creado por otro proceso entre la lectura y la escritura: no se escribió nada. Vuelva a correr el seco y repita --aplicar con OTRA ruta de --respaldo (la anterior ya existe y no se pisa).\n'); return 3; }
    if (esPrecondicion(e)) { marcar('respaldo'); log('\n  ✗ El documento cambió entre la lectura y la escritura: no se escribió nada. Vuelva a correr el seco y repita --aplicar con OTRA ruta de --respaldo (la anterior ya existe y no se pisa).\n'); return 3; }
    throw e;
  }
  // Al crear se relee el documento COMPLETO (la máscara de `leerConfig` taparía una clave inyectada).
  const despues = creando ? await ref.get() : (await leerConfig(db, cfg.tenant, mostradas)).snap;
  const d = despues.data() ?? {};
  const soloLasClaves = !creando || (Object.keys(d).length === claves.length && claves.every((k) => tiene(d, k)));
  if (!yaEsto(d, cfg.valor) || !soloLasClaves) {
    log('\n  ✗ La relectura no coincide con lo escrito. Revise el documento con el seco; el respaldo permite revertir.\n');
    return 3;
  }
  log('\n  ✓ Escrito y releído:');
  for (const l of lineasDe('ahora', d, mostradas)) log(l);
  log('  Para deshacer: --revertir con el mismo respaldo, tenant y proyecto (o --apagar para dejar el cobro apagado).\n');
  return 0;
}

/** En qué punto está la corrida: 'antes' (nada guardado), 'respaldo' (guardado, el documento sin escribir), 'escribiendo', 'escrito'. */
const corrida = { estado: 'antes' };

/** Qué decirle al operador si la corrida se corta (Ctrl-C o un error) según el punto en que quedó. */
export function mensajeDeInterrupcion(estado, causa = 'Interrumpido por el operador') {
  if (estado === 'antes') return `\n  ! ${causa} antes de escribir. No se guardó respaldo ni se escribió nada en el documento.\n`;
  if (estado === 'respaldo') {
    return `\n  ! ${causa} con el respaldo YA guardado y el documento sin escribir. Para repetir use OTRA ruta de --respaldo (la anterior ya existe y no se pisa).\n`;
  }
  if (estado === 'escrito') {
    return `\n  ! ${causa} DESPUÉS de escribir: la escritura SÍ se hizo y la relectura no se completó. Corra el seco para verificar el documento; `
      + 'si hay que deshacer, use --revertir con el mismo respaldo, tenant y proyecto.\n';
  }
  return `\n  ! ${causa} DURANTE la escritura: puede haberse escrito o no. Existe el respaldo: corra el seco para ver en qué estado quedó el documento `
    + 'y, si hay que deshacer, use --revertir con el mismo respaldo, tenant y proyecto.\n';
}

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
  process.on('SIGINT', () => {
    console.error(mensajeDeInterrupcion(corrida.estado));
    process.exit(130);
  });
  const codigo = await ejecutar(cfg, { db, FieldValue, marcarEscritura: (v) => { corrida.estado = v; } });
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
    if (corrida.estado !== 'antes') console.error(mensajeDeInterrupcion(corrida.estado, 'Falló con un error'));
    process.exit(3);
  }
}
