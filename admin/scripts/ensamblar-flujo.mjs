#!/usr/bin/env node
/**
 * =============================================================================
 * EL ENSAMBLADOR DE FLUJOS — MÓDULOS ⇄ JSON, BYTE A BYTE
 * =============================================================================
 *
 * POR QUÉ EXISTE. Al 20/09/2026 los ocho JSON de `Flujos/` llevan adentro
 * 1,28 MB de JavaScript en 85 nodos Code, y los 18 nodos Code del vertical de
 * reservas están copiados LETRA POR LETRA en el Demo A, en Platinum y en
 * Bellido. Cada cliente nuevo congela una copia más, y «un cambio se aplica a
 * todos o a ninguno» (CLAUDE.md, Analisis/20 §5) pasa a depender de portar
 * texto entre archivos. Este script saca ese código —y los prompts de los
 * agentes— a módulos versionados en `Flujos/src/` y `Flujos/prompts/`, y vuelve
 * a producir los JSON idénticos a los que hay hoy.
 *
 * POR QUÉ NO ES EL GENERADOR QUE SE RETIRÓ EN AGOSTO (`Flujos/LEEME-flujos.md` §0).
 * Aquel producía la topología entera desde Python y divergió del lienzo en
 * silencio. Este:
 *   1. NO produce topología, ni nodos, ni conexiones, ni credenciales, ni
 *      posiciones. Parsea el JSON que YA existe y muta en sitio exactamente dos
 *      cosas: `parameters.jsCode` de un nodo Code y `parameters.options.systemMessage`
 *      / `parameters.text` de un agente. Nunca reconstruye el objeto, así que el
 *      orden de claves de cada archivo se conserva (a `demo-a-recordatorios.json`
 *      le importa: tiene otro orden de primer nivel).
 *   2. Exige identidad BYTE A BYTE: `verificar` ensambla en memoria y compara
 *      con el archivo; si difiere, sale con código 1 y dice qué nodo. Con eso
 *      el JSON y los módulos no pueden divergir sin que se note.
 *   3. Trae la operación inversa, `extraer`, que aquel nunca tuvo: alguien edita
 *      en n8n, exporta, y `extraer` lleva a los módulos lo que cambió. El ciclo
 *      «editar en n8n → exportar → reemplazar el archivo» sigue existiendo y
 *      termina en un `extraer` en vez de en una divergencia.
 *
 * DÓNDE SE DECLARAN LOS PUNTOS DE INYECCIÓN. En un manifiesto externo por flujo,
 * `Flujos/manifiestos/<flujo>.json`, POR NOMBRE DE NODO, y nunca con comentarios
 * marcadores dentro del código: un marcador en el código sería texto que viaja
 * al JSON, y el JSON tiene que quedar idéntico. Va en una carpeta propia y no
 * al lado de los módulos porque un manifiesto es metadato de UN JSON (qué nodo
 * toma qué archivo), mientras que `Flujos/src/core/` es código que comparten
 * varios; mezclarlos sugeriría que el manifiesto también se comparte, y no.
 *
 *   {
 *     "flujo": "demo-a-agendamiento.json",
 *     "conservanMarcadores": { "Config base": "REEMPLAZAR_" },
 *     "codigo":  { "Normalizar entrada": "core/normalizar-entrada.js",
 *                  "Uso extendido": { "archivo": "core/uso-extendido.js", "saltoFinal": true } },
 *     "prompts": { "AI Agent (Sofía)": { "systemMessage": "reservas/demo-a.md",
 *                                        "text": "reservas/turno-del-cliente.md" } }
 *   }
 *
 *   - `codigo`: nodo Code → archivo bajo `Flujos/src/`.
 *   - `prompts`: agente → archivos bajo `Flujos/prompts/` para cada campo.
 *   - `conservanMarcadores`: nodos que se quedan en el JSON a propósito, con el
 *     prefijo que tienen que conservar. Es el nodo `Config base` con sus
 *     `REEMPLAZAR_*`: no entra en ningún módulo, `preparar-import.sh` y
 *     `verificar-saneo.sh` lo siguen encontrando donde siempre, y `verificar`
 *     comprueba que el prefijo sigue ahí.
 *   - `indicador` (21/11/2026): la UNICA pieza que el ensamblador agrega al lienzo, y solo si el manifiesto la pide: los dos nodos del «escribiendo…»
 *     (`Flujos/src/core/indicador/indicador-escritura.mjs`, la misma que incluyen los `construir.mjs` de los flujos de cliente; nunca copiada). El valor es
 *     `{ "ancla": { "nodo": "¿Atención normal?", "salida": 0 }, "normalizador": "Normalizar entrada" }`. `ensamblar` los quita y los vuelve a injertar
 *     canónicos (idempotente), así que `verificar` los compara byte a byte como el resto: un indicador alterado a mano en el JSON se detecta.
 *   - `rafaga` (25/11/2026): la otra pieza que el ensamblador agrega al lienzo, y solo si el manifiesto la pide: los cuatro nodos que agrupan una ráfaga de textos
 *     (`Flujos/src/core/rafaga/rafaga.mjs`). El valor es `{ "ancla": { "nodo": "...", "salida": 0, "destino": "..." }, "normalizador": "...", "puerta": "..." }`.
 *     Como el indicador: `ensamblar` los quita y los injerta canónicos, `verificar` los compara byte a byte. Ningún manifiesto la declara todavía.
 *   - `tenant` y `datosDelTenant` (B0, 29/11/2026): `"tenant": "<carpeta>"` y `"datosDelTenant": ["menu", "saludo", …]`. El armado escribe esas claves en
 *     «Config base» leyendo `admin/scripts/datos/<tenant>/config-base.json` con el lector común `Flujos/src/core/datos/datos-del-tenant.mjs` (sus guardas:
 *     sin teléfonos ni identificadores, sin claves reservadas, las claves del archivo y las declaradas coinciden). Sin esa clave no se toca nada.
 *   - `receptor` (29/11/2026): la tercera pieza que el ensamblador agrega al lienzo, y solo si el manifiesto la pide: REEMPLAZA el «WhatsApp Trigger» por los 6 nodos de la entrada
 *     verificada del receptor (`Flujos/src/core/receptor/receptor.mjs`, leídos por nombre de `entrada-del-receptor.plantilla.json`; nunca copiados). El valor es
 *     `{ "quitar": "WhatsApp Trigger", "destino": "¿Es un mensaje?", "marcadorRuta": "REEMPLAZAR_RUTA_RECEPTOR_<ID>", "wabaIdEsperado": "<6-25 dígitos o REEMPLAZAR_WABA_ID_<X>>", "adaptador": "<nombre del nodo, opcional>" }`.
 *     Con `adaptador` nace un nodo Code entre «Descartar repetidos» y el destino; su código se declara en `codigo` (core/receptor/evento-como-trigger.js). Se injerta ANTES de inyectar el
 *     código (el nodo adaptador tiene que existir). Como las otras piezas: `ensamblar` la quita y la injerta canónica; `verificar` la compara byte a byte.
 *   - `errorWorkflow` (M6, 07/12/2026): `true` fija `settings.errorWorkflow` con el marcador `REEMPLAZAR_ID_ERROR_WORKFLOW` (la alerta de «envío incierto», resuelta por NOMBRE al publicar). Sin la clave no se toca nada.
 *     Un flujo generado desde un `lienzo` lo hereda del lienzo.
 *   - `lienzo` y `nombre` (B3a, 29/11/2026): `"lienzo": "clientes/demo-b/demo-b-venta-cobro.json"` GENERA el JSON del manifiesto desde el JSON ARMADO
 *     de otro flujo (armado en memoria con SU manifiesto), sin copiarlo a mano: quita `id`, `versionId` y `pinData`, fija `name` con `nombre`, vuelve a
 *     injertar `receptor` con los marcadores propios, inyecta `codigo` y aplica `datosDelTenant`. Admite solo `flujo`, `lienzo`, `nombre`, `tenant`,
 *     `datosDelTenant`, `receptor`, `codigo`, `conservanMarcadores`, `marcadoresPropios`, `credenciales` y `modelo` (id `claude-*`: sub-nodo Gemini de un agente -> Anthropic). `verificar` regenera y compara byte a byte;
 *     `extraer` no aplica (se extrae el lienzo).
 *   - `credenciales` (30/11/2026, solo con `lienzo`): `{ "<tipo>|<nombre en el lienzo>": "<nombre propio>" }`. Cambia solo `credentials[tipo].name`
 *     (nunca escribe `id`; un id en el lienzo falla), es OBLIGATORIO para toda credencial con nombre del lienzo y el nombre propio tiene la forma de
 *     `FORMA_NOMBRE_CREDENCIAL`, distinto de todo nombre del lienzo. Las credenciales sin nombre (Gemini) se heredan.
 *   - Si un nodo del manifiesto no existe en el JSON, error ruidoso con el
 *     nombre: es un nodo renombrado en n8n que hay que renombrar acá.
 *
 * EL SALTO DE LÍNEA FINAL. Los editores y el gancho `end-of-file-fixer` dejan
 * cada archivo con exactamente UN salto de línea final, y el cuerpo de casi
 * todos los nodos no termina en salto de línea. Convención: el archivo del
 * módulo es el contenido más un `\n`, que el ensamblador quita. Cuando el
 * contenido real SÍ termina en `\n` (dos nodos de reservas), el manifiesto lo
 * dice con `saltoFinal: true` y el archivo es el contenido tal cual. `extraer`
 * pone la marca solo; un contenido que termine en dos saltos no se puede
 * representar y `extraer` lo rechaza en vez de perderlo en silencio.
 *
 * LO QUE NO HACE. No inyecta valores reales (los `REEMPLAZAR_*` siguen siendo
 * de `preparar-import.sh`), no publica nada en n8n, no toca `scripts/`, no
 * agrega dependencias. Sin manifiesto, un JSON se verifica como «idéntico por
 * definición»: no hay nada que ensamblar.
 *
 *   node admin/scripts/ensamblar-flujo.mjs verificar [flujo.json ...]   # 0 si todo es idéntico
 *   node admin/scripts/ensamblar-flujo.mjs ensamblar [flujo.json ...]   # módulos → JSON
 *   node admin/scripts/ensamblar-flujo.mjs extraer <flujo.json> [--nuevo <carpeta>]
 *                                                                        # JSON → módulos
 *
 * `extraer --nuevo reservas` crea el manifiesto de un flujo que no lo tiene,
 * con un archivo por nodo bajo esa carpeta; después se edita a mano para
 * apuntar a `core/` lo que se comparte y se vuelve a correr `extraer`.
 */
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { injertarIndicador, quitarIndicador } from '../../Flujos/src/core/indicador/indicador-escritura.mjs';
import { injertarRafaga, quitarRafaga } from '../../Flujos/src/core/rafaga/rafaga.mjs';
import { injertarModeloDelAgente } from '../../Flujos/src/core/modelo/modelo.mjs';
import { injertarReceptor } from '../../Flujos/src/core/receptor/receptor.mjs';
// B0 (29/11/2026): los datos del tenant en «Config base». El lector es uno solo y común; aquí solo se lo llama.
import { RAIZ_DATOS, aplicarDatosDelManifiesto } from '../../Flujos/src/core/datos/datos-del-tenant.mjs';

/**
 * Lee un archivo, o `null` si no existe. Un solo acceso al disco: comprobar
 * primero si existe y leer después deja una ventana en la que el archivo puede
 * cambiar entre las dos llamadas (CodeQL js/file-system-race).
 */
function leerSiExiste(ruta) {
  try {
    return readFileSync(ruta, 'utf8');
  } catch (e) {
    if (e && e.code === 'ENOENT') return null;
    throw e;
  }
}

const aqui = dirname(fileURLToPath(import.meta.url));

/** La carpeta `Flujos/` del repositorio; las pruebas pasan otra. */
export const RAIZ_FLUJOS = resolve(aqui, '../../Flujos');

export const TIPO_CODE = 'n8n-nodes-base.code';
export const TIPO_AGENTE = '@n8n/n8n-nodes-langchain.agent';

/** Las cuatro carpetas que usa el ensamblador, a partir de la raíz `Flujos/`. */
export const carpetas = (raiz = RAIZ_FLUJOS) => ({
  flujos: raiz,
  src: join(raiz, 'src'),
  prompts: join(raiz, 'prompts'),
  manifiestos: join(raiz, 'manifiestos'),
});

/** «AI Agent (Sofía)» → «ai-agent-sofia»: el nombre del nodo como nombre de archivo. */
export const slug = (nombre) => nombre
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Los JSON de flujo de la raíz (no los manifiestos, no los `.local.json`). */
export const listarFlujos = (raiz = RAIZ_FLUJOS) => readdirSync(raiz)
  .filter((f) => f.endsWith('.json') && !f.endsWith('.local.json'))
  .sort();

/**
 * Los flujos de subcarpetas que tienen manifiesto (`manifiestos/<ruta>.json`): rutas relativas a `Flujos/`,
 * como `clientes/demo-a/x.json`. Los de la raíz los da `listarFlujos`.
 */
export function listarFlujosConManifiestoEnSubcarpetas(raiz = RAIZ_FLUJOS) {
  const base = carpetas(raiz).manifiestos;
  const salida = [];
  const recorrer = (dir) => {
    let entradas;
    try { entradas = readdirSync(dir, { withFileTypes: true }); } catch (e) { if (e && e.code === 'ENOENT') return; throw e; }
    for (const e of entradas) {
      const ruta = join(dir, e.name);
      if (e.isDirectory()) recorrer(ruta);
      else if (e.isFile() && e.name.endsWith('.json')) {
        const rel = relative(base, ruta).split(sep).join('/');
        if (rel.includes('/')) salida.push(rel);
      }
    }
  };
  recorrer(base);
  return salida.sort();
}

/**
 * `base` + `rel`, sin salir de `base` (revisión de seguridad del #1103, CWE-22): ni `..`, ni ruta absoluta, ni un
 * enlace simbólico que apunte afuera. Lo usan la CLI y TODAS las funciones exportadas que leen o escriben por ruta.
 */
export function rutaDentroDe(base, rel) {
  const abs = resolve(base, rel);
  const sale = (r) => r === '..' || r.startsWith(`..${sep}`) || isAbsolute(r);
  const r0 = relative(base, abs);
  if (!r0 || sale(r0)) throw new Error(`ruta fuera de ${base}: ${rel}`);
  // Un enlace simbólico se juzga por su destino real: el de la carpeta más cercana que exista (la ruta misma, si existe).
  // Lo que todavía no existe debajo de ella no puede ser un enlace, y `abs` ya no tiene `..`. Sin `join` sobre lo calculado:
  // así `rutas-escritas.test.ts` no lo toma por una ruta del script que no puede seguir.
  if (existsSync(base)) {
    // `lstat`, no `exists`: un enlace roto también cuenta como existente (y `realpathSync` lo rechaza), para no saltarlo.
    const hay = (r) => { try { lstatSync(r); return true; } catch { return false; } };
    let real = abs;
    while (!hay(real) && real !== dirname(real)) real = dirname(real);
    if (sale(relative(realpathSync(base), realpathSync(real)))) throw new Error(`ruta fuera de ${base} (enlace simbólico): ${rel}`);
  }
  return abs;
}

/**
 * Una ruta de línea de comandos a ruta relativa a `Flujos/`: quita todo hasta el último componente `Flujos/` (una carpeta
 * llamada así, no `MisFlujos/`); sin él, se respeta. Nunca fuera de `Flujos/`.
 */
export const rutaRelativaAFlujos = (arg, raiz = RAIZ_FLUJOS) => {
  const m = /(?:^|\/)Flujos\/(?!.*(?:^|\/)Flujos\/)/.exec(arg);
  const rel = (m ? arg.slice(m.index + m[0].length) : arg).replace(/^\.\//, '');
  try { rutaDentroDe(raiz, rel); } catch { throw new Error(`ruta fuera de Flujos/: ${arg}`); }
  return relative(raiz, resolve(raiz, rel)).split(sep).join('/');
};

export const rutaDeManifiesto = (archivoFlujo, raiz = RAIZ_FLUJOS) =>
  rutaDentroDe(carpetas(raiz).manifiestos, archivoFlujo);

export function leerManifiesto(archivoFlujo, raiz = RAIZ_FLUJOS) {
  const ruta = rutaDeManifiesto(archivoFlujo, raiz);
  const crudo = leerSiExiste(ruta);
  if (crudo === null) return null;
  const m = JSON.parse(crudo);
  if (m.flujo !== archivoFlujo) {
    throw new Error(`${ruta}: declara "flujo": "${m.flujo}" pero es el manifiesto de ${archivoFlujo}`);
  }
  return m;
}

const escribirManifiesto = (m, raiz) => {
  const ruta = rutaDeManifiesto(m.flujo, raiz);
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, JSON.stringify(m, null, 2) + '\n');
  return ruta;
};

/** Una entrada del manifiesto, como `"ruta.js"` o `{ archivo, saltoFinal }`, normalizada. */
const entrada = (valor) => {
  const archivo = (valor !== null && typeof valor === 'object' && !Array.isArray(valor)) ? valor.archivo : valor;
  if (Array.isArray(archivo)) {
    if (archivo.length === 0) throw new Error('una lista de módulos del manifiesto no puede estar vacía');
    const mal = archivo.find((a) => typeof a !== 'string' || a === '');
    if (mal !== undefined || archivo.some((a) => typeof a !== 'string' || a === '')) {
      throw new Error(`una lista de módulos del manifiesto solo admite rutas de texto no vacías (llegó ${JSON.stringify(mal)})`);
    }
  } else if (typeof archivo !== 'string' || archivo === '') {
    throw new Error(`la entrada del manifiesto necesita una ruta de texto o una lista de rutas (llegó ${JSON.stringify(archivo)})`);
  }
  return { archivo, saltoFinal: valor !== null && typeof valor === 'object' && !Array.isArray(valor) && valor.saltoFinal === true };
};

/**
 * `archivo` puede ser una LISTA de módulos: el nodo es la concatenación de todos, en ese
 * orden (los helpers comunes primero, el nodo al final). `extraer` escribe solo el ÚLTIMO módulo y exige
 * que los de adelante existan y sean el comienzo del nodo; si no, lo deja como está y avisa.
 */
const rutasDe = (base, archivo, flujo) => (Array.isArray(archivo)
  ? archivo.map((a) => dentroDe(base, a, flujo)) : dentroDe(base, archivo, flujo));

/** Lo mismo, en la forma más corta que lo representa. */
const compactar = ({ archivo, saltoFinal }) => (saltoFinal ? { archivo, saltoFinal: true } : archivo);

/**
 * La ruta absoluta de un módulo, y SOLO si queda dentro de su carpeta. Un
 * manifiesto es un archivo del repositorio, pero se lee de disco y se edita a
 * mano: una entrada como `../../x.js` haría que `extraer` escribiera fuera de
 * `Flujos/` (CWE-22). Se rechaza con el flujo y la ruta, en las tres
 * operaciones, porque las tres pasan por acá.
 */
function dentroDe(base, rel, flujo) {
  const abs = resolve(base, String(rel));
  if (!abs.startsWith(resolve(base) + sep)) {
    throw new Error(`${flujo}: la ruta «${rel}» del manifiesto sale de ${base}; un módulo vive bajo esa carpeta`);
  }
  return abs;
}

/** La carpeta que `extraer --nuevo` crea bajo `src/` y `prompts/`: un nombre simple, nada más. */
function carpetaValida(carpeta) {
  if (!/^[a-z0-9-]+$/.test(String(carpeta))) {
    throw new Error(`la carpeta «${carpeta}» no es válida: solo minúsculas, dígitos y guiones (p. ej. «reservas»)`);
  }
  return carpeta;
}

/** El contenido que va al JSON, leído del archivo del módulo según la convención del salto final. */
function contenidoDeModulo(ruta, saltoFinal) {
  if (Array.isArray(ruta)) {
    const partes = ruta.map((r) => {
      const p = leerSiExiste(r);
      if (p === null) throw new Error(`falta el módulo ${r}`);
      if (!p.endsWith('\n')) throw new Error(`${r}: el archivo de un módulo termina en un salto de línea`);
      return p;
    });
    const junto = partes.join('');
    return saltoFinal ? junto : junto.slice(0, -1);
  }
  const t = leerSiExiste(ruta);
  if (t === null) throw new Error(`falta el módulo ${ruta}`);
  if (saltoFinal) return t;
  if (!t.endsWith('\n')) throw new Error(`${ruta}: el archivo de un módulo termina en un salto de línea`);
  return t.slice(0, -1);
}

/** El archivo del módulo a partir del contenido del JSON, y si lleva la marca `saltoFinal`. */
function archivoDeContenido(contenido, donde) {
  if (contenido.endsWith('\n\n')) {
    throw new Error(`${donde}: el contenido termina en dos saltos de línea y un archivo no puede conservarlos`);
  }
  const saltoFinal = contenido.endsWith('\n');
  return { texto: saltoFinal ? contenido : contenido + '\n', saltoFinal };
}

/**
 * Recorre los puntos de inyección de un manifiesto sobre un JSON parseado y
 * llama a `visitar({ nodo, campo, leer, escribir, ruta, saltoFinal, clave })`
 * por cada uno. `leer()` devuelve el valor actual en el JSON; `escribir(v)` lo
 * reemplaza EN SITIO, sin crear claves nuevas.
 */
function recorrer(j, manifiesto, raiz, visitar) {
  const c = carpetas(raiz);
  const porNombre = new Map(j.nodes.map((n) => [n.name, n]));
  const nodoDe = (nombre, seccion) => {
    const n = porNombre.get(nombre);
    if (!n) {
      throw new Error(`${manifiesto.flujo}: la sección "${seccion}" del manifiesto nombra el nodo «${nombre}» `
        + 'y el JSON no lo tiene. Si se renombró en n8n, renómbrelo también en '
        + `${rutaDeManifiesto(manifiesto.flujo, raiz)}.`);
    }
    return n;
  };
  for (const [nombre, valor] of Object.entries(manifiesto.codigo ?? {})) {
    const n = nodoDe(nombre, 'codigo');
    if (n.type !== TIPO_CODE) throw new Error(`${manifiesto.flujo}: «${nombre}» no es un nodo Code (${n.type})`);
    const e = entrada(valor);
    visitar({
      nodo: n, campo: 'jsCode', clave: `codigo/${nombre}`, ...e, ruta: rutasDe(c.src, e.archivo, manifiesto.flujo),
      leer: () => n.parameters.jsCode,
      escribir: (v) => { n.parameters.jsCode = v; },
      anotar: (nuevaEntrada) => { manifiesto.codigo[nombre] = compactar(nuevaEntrada); },
    });
  }
  for (const [nombre, campos] of Object.entries(manifiesto.prompts ?? {})) {
    const n = nodoDe(nombre, 'prompts');
    if (n.type !== TIPO_AGENTE) throw new Error(`${manifiesto.flujo}: «${nombre}» no es un agente (${n.type})`);
    for (const campo of ['systemMessage', 'text']) {
      if (!(campo in campos)) continue;
      const e = entrada(campos[campo]);
      const leer = campo === 'text' ? () => n.parameters.text : () => n.parameters.options?.systemMessage;
      if (typeof leer() !== 'string') {
        throw new Error(`${manifiesto.flujo}: «${nombre}» no tiene el campo ${campo} en el JSON`);
      }
      visitar({
        nodo: n, campo, clave: `prompts/${nombre}.${campo}`, ...e, ruta: rutasDe(c.prompts, e.archivo, manifiesto.flujo),
        leer,
        escribir: campo === 'text'
          ? (v) => { n.parameters.text = v; }
          : (v) => { n.parameters.options.systemMessage = v; },
        anotar: (nuevaEntrada) => { campos[campo] = compactar(nuevaEntrada); },
      });
    }
  }
  for (const [nombre, prefijo] of Object.entries(manifiesto.conservanMarcadores ?? {})) {
    const n = nodoDe(nombre, 'conservanMarcadores');
    if (!JSON.stringify(n.parameters).includes(prefijo)) {
      throw new Error(`${manifiesto.flujo}: «${nombre}» tenía que conservar valores ${prefijo}* y no tiene ninguno`);
    }
  }
}

/** Las claves que admite un manifiesto con `lienzo` (B3a): el resto (prompts, indicador, ráfaga) ya viene armado en el lienzo. */
const MARCADOR_ERROR_WORKFLOW = 'REEMPLAZAR_ID_ERROR_WORKFLOW';
export const CLAVES_CON_LIENZO = Object.freeze(['flujo', 'lienzo', 'nombre', 'tenant', 'datosDelTenant', 'receptor', 'codigo', 'conservanMarcadores', 'marcadoresPropios', 'credenciales', 'modelo']);
/**
 * La forma de un nombre de credencial propio: la MISMA expresión que `FORMA_NOMBRE_CREDENCIAL` de `Flujos/clientes/casa-bermejo/construir.mjs`, y nada
 * con forma de token (la misma `PARECE_SECRETO`). No se importa de ahí: el ensamblador es de todos y no depende del flujo de un cliente; la prueba
 * del ensamblador compara las dos expresiones con las de `construir.mjs`, así que no pueden divergir sin que se note.
 */
export const FORMA_NOMBRE_CREDENCIAL = /^[^\u0000-\u001f"'\\{}]{3,100}$/u;
export const PARECE_SECRETO = /^(Bearer\s|eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}|EAA[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{10,}|ghp_|xox[a-z]-)|^[A-Za-z0-9_+/=-]{32,}$/;
const FORMA_TIPO_CREDENCIAL = /^[A-Za-z][A-Za-z0-9]{0,63}$/;

/**
 * Clave `credenciales` de un manifiesto con `lienzo` (30/11/2026, meta cerrada de la dueña del core): `{ "<tipo>|<nombre en el lienzo>": "<nombre propio>" }`.
 * `publicar-flujo.sh` resuelve la credencial POR NOMBRE: sin esto, el generado usaría las del lienzo (la ingesta contaría sus conversaciones en el otro flujo).
 *   1. Cambia SOLO `credentials[tipo].name`; nunca escribe `id`. Una credencial del lienzo con `id` (no vacío) hace fallar.
 *   2. Completo por obligación: toda credencial CON nombre tiene que estar en el mapa; las que no tienen nombre (la de Gemini) se heredan.
 *   3. El nombre propio tiene la forma de `FORMA_NOMBRE_CREDENCIAL`, nada con forma de token, y es distinto de todo nombre del lienzo. Una clave
 *      que el lienzo no tiene (o un tipo que no existe en él) hace fallar.
 * Los mensajes nombran claves del mapa y nombres del lienzo (están en el repositorio), nunca el valor propio rechazado.
 */
function aplicarCredenciales(j, mapa, donde) {
  const delLienzo = new Map(); // `tipo|nombre` → cantidad de nodos
  const nombresDelLienzo = new Set();
  const tipos = new Set();
  for (const n of j.nodes ?? []) {
    for (const [tipo, c] of Object.entries(n.credentials ?? {})) {
      tipos.add(tipo);
      if (c === null || typeof c !== 'object') throw new Error(`${donde}: «${n.name}» trae la credencial ${tipo} sin forma de objeto`);
      if (c.id !== undefined && c.id !== '') throw new Error(`${donde}: «${n.name}» trae un id en la credencial ${tipo}; el lienzo no lleva ids de credencial (las resuelve por nombre publicar-flujo.sh)`);
      if (typeof c.name === 'string' && c.name !== '') {
        const k = `${tipo}|${c.name}`;
        delLienzo.set(k, (delLienzo.get(k) ?? 0) + 1);
        nombresDelLienzo.add(c.name);
      }
    }
  }
  if (mapa === undefined) mapa = {};
  if (mapa === null || typeof mapa !== 'object' || Array.isArray(mapa)) throw new Error(`${donde}: \`credenciales\` es un objeto { "<tipo>|<nombre en el lienzo>": "<nombre propio>" }`);
  for (const [k, propio] of Object.entries(mapa)) {
    const corte = k.indexOf('|');
    const tipo = corte > 0 ? k.slice(0, corte) : '';
    if (!FORMA_TIPO_CREDENCIAL.test(tipo) || corte === k.length - 1) throw new Error(`${donde}: la clave «${k}» de \`credenciales\` no tiene la forma <tipo>|<nombre en el lienzo>`);
    if (!tipos.has(tipo)) throw new Error(`${donde}: \`credenciales\` nombra el tipo ${tipo}, que no existe en el lienzo`);
    if (!delLienzo.has(k)) throw new Error(`${donde}: \`credenciales\` nombra «${k}», que el lienzo no tiene`);
    if (typeof propio !== 'string' || !FORMA_NOMBRE_CREDENCIAL.test(propio) || PARECE_SECRETO.test(propio)) throw new Error(`${donde}: el nombre propio de «${k}» no tiene la forma de un nombre de credencial (3 a 100 caracteres, sin comillas, llaves ni barra invertida, y nada con forma de token)`);
    if (nombresDelLienzo.has(propio)) throw new Error(`${donde}: el nombre propio de «${k}» es un nombre de credencial del lienzo; tiene que ser distinto de todos`);
  }
  const faltan = [...delLienzo.keys()].filter((k) => !Object.prototype.hasOwnProperty.call(mapa, k));
  if (faltan.length) throw new Error(`${donde}: con \`lienzo\`, toda credencial con nombre tiene que estar en \`credenciales\` (si no, el generado usaría la del lienzo); faltan: ${faltan.join(', ')}`);
  let cambiadas = 0;
  for (const n of j.nodes ?? []) {
    for (const [tipo, c] of Object.entries(n.credentials ?? {})) {
      if (typeof c.name !== 'string' || c.name === '') continue;
      c.name = mapa[`${tipo}|${c.name}`];
      if (nombresDelLienzo.has(c.name)) throw new Error(`${donde}: «${n.name}» quedó con un nombre de credencial del lienzo (${tipo})`);
      cambiadas++;
    }
  }
  return cambiadas;
}
const FORMA_DE_MARCADOR = /^REEMPLAZAR_[A-Z0-9_]{1,80}$/;
/** Lo que el armado desde un lienzo quita del primer nivel: identifican un flujo VIVO de n8n, no el armado. */
export const QUITA_DEL_LIENZO = Object.freeze(['id', 'versionId', 'pinData']);

/**
 * B3a (29/11/2026, diseño de la dueña del core): GENERA un flujo desde un LIENZO, el JSON ARMADO de otro flujo con manifiesto (hoy, el del Demo B),
 * sin copiarlo a mano. El lienzo se arma EN MEMORIA con su propio manifiesto (es lo mismo que su JSON versionado cuando verifica idéntico; si alguien
 * cambia el lienzo y no regenera los flujos que lo usan, su `verificar` falla). Sobre esa copia: quita `id`, `versionId` y `pinData`, fija `name` con
 * `nombre`, vuelve a injertar la entrada del receptor con los marcadores PROPIOS del manifiesto (la ruta es de la línea: nunca la del lienzo), inyecta
 * `codigo` (el adaptador del receptor) y escribe los datos del tenant en «Config base». Los `REEMPLAZAR_*` del lienzo se conservan como marcadores.
 */
function ensamblarDesdeLienzo(archivoFlujo, manifiesto, rutaJson, raiz, raizDatos) {
  const donde = `${archivoFlujo}`;
  for (const k of Object.keys(manifiesto)) {
    if (!CLAVES_CON_LIENZO.includes(k)) throw new Error(`${donde}: el manifiesto con \`lienzo\` no admite la clave «${k}» (válidas: ${CLAVES_CON_LIENZO.join(', ')}); lo demás viene armado en el lienzo`);
  }
  const lienzo = manifiesto.lienzo;
  if (typeof lienzo !== 'string' || !/^[a-z0-9][a-z0-9/._-]{0,200}\.json$/.test(lienzo) || lienzo.includes('..')) throw new Error(`${donde}: \`lienzo\` tiene que ser la ruta de un JSON de flujo relativa a Flujos/ (llegó ${JSON.stringify(lienzo)})`);
  rutaDentroDe(carpetas(raiz).flujos, lienzo);
  if (lienzo === archivoFlujo) throw new Error(`${donde}: un flujo no puede ser su propio lienzo`);
  if (typeof manifiesto.nombre !== 'string' || manifiesto.nombre.trim() === '' || manifiesto.nombre.length > 128) throw new Error(`${donde}: el manifiesto con \`lienzo\` necesita \`nombre\` (el \`name\` del flujo generado, hasta 128)`);
  const ml = leerManifiesto(lienzo, raiz);
  if (!ml) throw new Error(`${donde}: el lienzo ${lienzo} no tiene manifiesto: un lienzo es un JSON ARMADO por el ensamblador`);
  if (ml.lienzo !== undefined) throw new Error(`${donde}: el lienzo ${lienzo} se arma a su vez desde otro lienzo; no se encadenan`);
  if (ml.receptor && !manifiesto.receptor) throw new Error(`${donde}: el lienzo entra por el receptor y este manifiesto no declara su propio \`receptor\`: compartiría la ruta de la línea del lienzo`);
  const base = ensamblarEnMemoria(lienzo, raiz, raizDatos);
  const j = JSON.parse(base.texto);
  for (const k of QUITA_DEL_LIENZO) delete j[k];
  j.name = manifiesto.nombre;
  if (manifiesto.receptor) {
    // Reinjertar mueve las conexiones de la entrada al final del objeto: se devuelven al orden del lienzo, para que el generado solo difiera en lo propio.
    const orden = Object.keys(j.connections || {});
    injertarReceptor(j, manifiesto.receptor);
    const con = j.connections;
    const enOrden = {};
    for (const k of orden) if (Object.prototype.hasOwnProperty.call(con, k)) enOrden[k] = con[k];
    for (const k of Object.keys(con)) if (!Object.prototype.hasOwnProperty.call(enOrden, k)) enOrden[k] = con[k];
    j.connections = enOrden;
  }
  const inyectados = [];
  recorrer(j, manifiesto, raiz, ({ clave, ruta, saltoFinal, escribir }) => {
    escribir(contenidoDeModulo(ruta, saltoFinal));
    inyectados.push(clave);
  });
  const datosDelTenant = aplicarDatosDelManifiesto(j, manifiesto, raizDatos);
  // Las credenciales con nombre, propias por manifiesto (30/11/2026): obligatorio con `lienzo`; sin `lienzo` no se llega aquí (nada cambia).
  const credencialesCambiadas = aplicarCredenciales(j, manifiesto.credenciales, donde);
  // `modelo` (15/12/2026, solo con `lienzo`): con un id `claude-*`, cada sub-nodo de Gemini de un AI Agent pasa a `lmChatAnthropic` (pieza común `core/modelo`); `gemini-*` no cambia nada.
  if (manifiesto.modelo !== undefined) {
    if (typeof manifiesto.modelo !== 'string' || !/^(?:gemini|claude)-[a-z0-9][a-z0-9.-]{1,38}$/.test(manifiesto.modelo)) throw new Error(`${donde}: \`modelo\` es un id de modelo (claude-… o gemini-…)`);
    injertarModeloDelAgente(j, manifiesto.modelo);
  }
  let texto = JSON.stringify(j, null, 2) + '\n';
  // `marcadoresPropios` ({ "REEMPLAZAR_DEL_LIENZO": "REEMPLAZAR_PROPIO" }): un marcador del lienzo que es de la LÍNEA o de la ruta (p. ej. la del
  // carrito: dos flujos vivos no pueden compartir la ruta de un webhook) se renombra por uno propio. Token completo; el del lienzo tiene que estar.
  const propios = manifiesto.marcadoresPropios;
  if (propios !== undefined) {
    if (propios === null || typeof propios !== 'object' || Array.isArray(propios)) throw new Error(`${donde}: \`marcadoresPropios\` es un objeto { marcador del lienzo: marcador propio }`);
    for (const [del, propio] of Object.entries(propios)) {
      if (!FORMA_DE_MARCADOR.test(del) || !FORMA_DE_MARCADOR.test(propio) || del === propio) throw new Error(`${donde}: \`marcadoresPropios\` renombra un REEMPLAZAR_<X> por otro distinto (llegó ${del} → ${propio})`);
      const re = new RegExp(`${del}(?![A-Z0-9_])`, 'g');
      if (!re.test(texto)) throw new Error(`${donde}: el lienzo no tiene el marcador ${del} que \`marcadoresPropios\` renombra`);
      if (new RegExp(`${propio}(?![A-Z0-9_])`).test(texto)) throw new Error(`${donde}: el marcador propio ${propio} ya está en el lienzo`);
      texto = texto.replace(new RegExp(`${del}(?![A-Z0-9_])`, 'g'), propio);
    }
  }
  // La ruta y el WABA del lienzo no pueden quedar en el generado: son de OTRA línea.
  if (ml.receptor) {
    for (const m of [ml.receptor.marcadorRuta, ml.receptor.wabaIdEsperado]) {
      if (typeof m === 'string' && m !== '' && texto.includes(m)) throw new Error(`${donde}: el flujo generado conserva el marcador ${m} del lienzo (la ruta y el WABA son de la línea: declare los propios)`);
    }
  }
  return { archivo: archivoFlujo, texto, original: leerSiExiste(rutaJson), conManifiesto: true, inyectados, lienzo, indicador: base.indicador, rafaga: base.rafaga, receptor: !!manifiesto.receptor, datosDelTenant, credencialesCambiadas };
}

/**
 * Ensambla un flujo en memoria: el JSON del disco con los módulos inyectados.
 * Sin manifiesto devuelve el texto del archivo tal cual (`conManifiesto: false`).
 */
export function ensamblarEnMemoria(archivoFlujo, raiz = RAIZ_FLUJOS, raizDatos = RAIZ_DATOS) {
  const rutaJson = rutaDentroDe(carpetas(raiz).flujos, archivoFlujo);
  // B3a (29/11/2026): un manifiesto con `lienzo` no parte de su propio JSON (que puede no existir todavía): lo GENERA desde el lienzo.
  const conLienzo = leerManifiesto(archivoFlujo, raiz);
  if (conLienzo && conLienzo.lienzo !== undefined) return ensamblarDesdeLienzo(archivoFlujo, conLienzo, rutaJson, raiz, raizDatos);
  const original = readFileSync(rutaJson, 'utf8');
  const manifiesto = conLienzo;
  if (!manifiesto) return { archivo: archivoFlujo, texto: original, original, conManifiesto: false };
  const j = JSON.parse(original);
  // `consumidor: null` es la excepción de las pruebas que llaman a `injertarRafaga` directo: un flujo real nunca la declara (sin consumidor la ráfaga PIERDE los mensajes agrupados).
  if (manifiesto.rafaga && manifiesto.rafaga.consumidor === null) throw new Error(`${archivoFlujo}: el manifiesto declara \`rafaga.consumidor: null\`, que no se admite en un flujo real: nombra el nodo (o la lista) que lee \`textoDelTurno\` de «Agrupar ráfaga»`);
  const inyectados = [];
  // La entrada del receptor va ANTES de inyectar el código: su nodo adaptador (si lo hay) tiene que existir para que `codigo` lo llene.
  if (manifiesto.receptor) injertarReceptor(j, manifiesto.receptor);
  recorrer(j, manifiesto, raiz, ({ clave, ruta, saltoFinal, escribir }) => {
    escribir(contenidoDeModulo(ruta, saltoFinal));
    inyectados.push(clave);
  });
  // B0: los datos del tenant en «Config base» (solo si el manifiesto declara `datosDelTenant`; idempotente, así que `verificar` los compara byte a byte).
  const datosDelTenant = aplicarDatosDelManifiesto(j, manifiesto, raizDatos);
  // La ráfaga se QUITA primero y se injerta al final: el indicador calcula su posición desde el nodo que sigue al ancla, y con la ráfaga puesta ese nodo
  // sería «¿Esperar ráfaga?» (otra posición, y `verificar` diría «difiere en indicador»). Así el resultado no depende de si ya estaban los nodos.
  if (manifiesto.rafaga) quitarRafaga(j);
  if (manifiesto.indicador) {
    quitarIndicador(j);
    injertarIndicador(j, manifiesto.indicador);
  }
  if (manifiesto.rafaga) injertarRafaga(j, manifiesto.rafaga);
  // M6 (07/12/2026): `"errorWorkflow": true` fija `settings.errorWorkflow` con el marcador que `publicar-flujo.sh` y `preparar-import.sh` resuelven por nombre. Ajuste, no nodo: 0 mensajes.
  if (manifiesto.errorWorkflow === true) j.settings = { ...j.settings, errorWorkflow: MARCADOR_ERROR_WORKFLOW };
  return { archivo: archivoFlujo, texto: JSON.stringify(j, null, 2) + '\n', original, conManifiesto: true, inyectados, indicador: !!manifiesto.indicador, rafaga: !!manifiesto.rafaga, receptor: !!manifiesto.receptor, datosDelTenant };
}

/**
 * Compara byte a byte lo ensamblado con el archivo. Devuelve
 * `{ estado: 'sin-manifiesto' | 'identico' | 'difiere', diferencias }`, donde
 * `diferencias` nombra los puntos de inyección cuyo contenido no coincide.
 */
export function verificarFlujo(archivoFlujo, raiz = RAIZ_FLUJOS, raizDatos = RAIZ_DATOS) {
  const r = ensamblarEnMemoria(archivoFlujo, raiz, raizDatos);
  if (!r.conManifiesto) return { archivo: archivoFlujo, estado: 'sin-manifiesto', diferencias: [] };
  if (r.original !== null && Buffer.from(r.texto, 'utf8').equals(Buffer.from(r.original, 'utf8'))) {
    return { archivo: archivoFlujo, estado: 'identico', diferencias: [], inyectados: r.inyectados };
  }
  // B3a: un flujo generado desde un lienzo difiere entero o falta; se nombra el lienzo (regenerar con `ensamblar`).
  if (r.lienzo) return { archivo: archivoFlujo, estado: 'difiere', diferencias: [r.original === null ? `falta el JSON generado desde ${r.lienzo}` : `lienzo ${r.lienzo}`], inyectados: r.inyectados };
  // Qué punto de inyección difiere, para no dejar a nadie con un «difiere» a secas.
  const manifiesto = leerManifiesto(archivoFlujo, raiz);
  const diferencias = [];
  recorrer(JSON.parse(r.original), manifiesto, raiz, ({ clave, ruta, saltoFinal, leer }) => {
    if (leer() !== contenidoDeModulo(ruta, saltoFinal)) diferencias.push(clave);
  });
  // Si solo difiere el indicador (los dos nodos del «escribiendo…»), que lo diga en vez de dejar `difiere` sin un solo punto.
  if (r.receptor && diferencias.length === 0) diferencias.push('receptor');
  if (r.indicador && diferencias.length === 0) diferencias.push('indicador');
  if (r.rafaga && diferencias.length === 0) diferencias.push('rafaga');
  // B0: con datos del tenant, un «Config base» editado a mano en el JSON también se nombra.
  if (r.datosDelTenant && diferencias.length === 0) diferencias.push('datosDelTenant');
  return { archivo: archivoFlujo, estado: 'difiere', diferencias, inyectados: r.inyectados };
}

/** Escribe el JSON ensamblado si cambia. Devuelve `true` si escribió. */
export function ensamblarFlujo(archivoFlujo, raiz = RAIZ_FLUJOS, raizDatos = RAIZ_DATOS) {
  const r = ensamblarEnMemoria(archivoFlujo, raiz, raizDatos);
  if (!r.conManifiesto || r.texto === r.original) return false;
  const destino = rutaDentroDe(carpetas(raiz).flujos, archivoFlujo);
  // B3a: el destino de un flujo generado desde un lienzo puede no existir todavía (su carpeta tampoco).
  if (r.lienzo) mkdirSync(dirname(destino), { recursive: true });
  writeFileSync(destino, r.texto);
  return true;
}

/** El manifiesto inicial de un flujo: un archivo por nodo Code y por campo de agente, bajo `carpeta`. */
export function manifiestoInicial(archivoFlujo, carpeta, raiz = RAIZ_FLUJOS) {
  carpetaValida(carpeta);
  const j = JSON.parse(readFileSync(rutaDentroDe(carpetas(raiz).flujos, archivoFlujo), 'utf8'));
  const m = { flujo: archivoFlujo, conservanMarcadores: {}, codigo: {}, prompts: {} };
  for (const n of j.nodes) {
    if (JSON.stringify(n.parameters).includes('REEMPLAZAR_')) m.conservanMarcadores[n.name] = 'REEMPLAZAR_';
    if (n.type === TIPO_CODE && typeof n.parameters.jsCode === 'string') {
      m.codigo[n.name] = `${carpeta}/${slug(n.name)}.js`;
    } else if (n.type === TIPO_AGENTE) {
      const p = {};
      if (typeof n.parameters.options?.systemMessage === 'string') p.systemMessage = `${carpeta}/${slug(n.name)}.md`;
      if (typeof n.parameters.text === 'string') p.text = `${carpeta}/${slug(n.name)}.turno.md`;
      if (Object.keys(p).length) m.prompts[n.name] = p;
    }
  }
  return m;
}

/**
 * La inversa: del JSON a los módulos. Con manifiesto, escribe cada módulo con
 * lo que el JSON tiene hoy y ajusta las marcas `saltoFinal`; sin manifiesto,
 * hace falta `nuevo` (la carpeta) para crearlo primero. Devuelve las rutas
 * escritas y los avisos (un módulo compartido que cambia de contenido).
 */
export function extraerFlujo(archivoFlujo, { raiz = RAIZ_FLUJOS, nuevo = null } = {}) {
  let manifiesto = leerManifiesto(archivoFlujo, raiz);
  if (manifiesto && manifiesto.lienzo !== undefined) throw new Error(`${archivoFlujo} se genera desde el lienzo ${manifiesto.lienzo}: no tiene módulos propios que extraer (extraiga el lienzo)`);
  if (!manifiesto) {
    if (nuevo === null || nuevo === undefined) throw new Error(`${archivoFlujo} no tiene manifiesto; use --nuevo <carpeta> para crearlo`);
    manifiesto = manifiestoInicial(archivoFlujo, nuevo, raiz);
  }
  const j = JSON.parse(readFileSync(rutaDentroDe(carpetas(raiz).flujos, archivoFlujo), 'utf8'));
  const escritos = [];
  const avisos = [];
  recorrer(j, manifiesto, raiz, ({ clave, ruta, leer, anotar, archivo }) => {
    if (Array.isArray(ruta)) {
      // Un nodo armado con varios módulos: los de adelante (helpers compartidos) tienen que existir y ser el
      // comienzo del nodo; solo el ÚLTIMO es del nodo y es el que se escribe.
      const previos = ruta.slice(0, -1).map((r) => leerSiExiste(r));
      const prefijo = previos.join('');
      const { texto: t, saltoFinal: sf } = archivoDeContenido(leer(), clave);
      if (previos.some((p) => p === null) || !t.startsWith(prefijo)) {
        avisos.push(`${clave} se arma con varios módulos (${archivo.join(' + ')}) y no empieza por los de adelante; extraer no lo parte y lo deja como está`);
        return;
      }
      const resto = t.slice(prefijo.length);
      mkdirSync(dirname(ruta[ruta.length - 1]), { recursive: true });
      writeFileSync(ruta[ruta.length - 1], resto);
      anotar({ archivo, saltoFinal: sf });
      escritos.push(ruta[ruta.length - 1]);
      return;
    }
    const { texto, saltoFinal } = archivoDeContenido(leer(), clave);
    const previo = leerSiExiste(ruta);
    if (previo !== null && previo !== texto) {
      avisos.push(`${archivo} cambia de contenido (${clave}); si otro flujo lo comparte, su verificación va a fallar`);
    }
    mkdirSync(dirname(ruta), { recursive: true });
    writeFileSync(ruta, texto);
    anotar({ archivo, saltoFinal });
    escritos.push(ruta);
  });
  escritos.push(escribirManifiesto(manifiesto, raiz));
  return { escritos, avisos, manifiesto };
}

// ---------------------------------------------------------------------------
// Línea de comandos
// ---------------------------------------------------------------------------
function principal(argv) {
  const [comando, ...resto] = argv;
  const opcion = (n) => { const i = resto.indexOf(`--${n}`); return i >= 0 ? resto[i + 1] : null; };
  const archivos = resto.filter((a, i) => !a.startsWith('--') && resto[i - 1] !== '--nuevo');
  const exigir = resto.includes('--exigir-manifiesto');
  let rutas;
  try { rutas = archivos.map((a) => rutaRelativaAFlujos(a)); } catch (e) { console.error(`✗ ${e.message}`); return 2; }
  const lista = archivos.length ? rutas : [...listarFlujos(), ...listarFlujosConManifiestoEnSubcarpetas()];

  if (comando === 'verificar') {
    let fallas = 0; let sinManifiesto = 0;
    for (const a of lista) {
      const r = verificarFlujo(a);
      if (r.estado === 'sin-manifiesto' && exigir) { sinManifiesto++; console.log(`  ✗ ${a}: sin manifiesto (se exigía uno)`); }
      else if (r.estado === 'sin-manifiesto') console.log(`  · ${a}: sin manifiesto, idéntico por definición`);
      else if (r.estado === 'identico') console.log(`  ✓ ${a}: idéntico (${r.inyectados.length} puntos de inyección)`);
      else { fallas++; console.log(`  ✗ ${a}: difiere en ${r.diferencias.join(', ') || 'algo fuera de los puntos de inyección'}`); }
    }
    console.log(fallas ? `\n${fallas} flujo(s) no coinciden con sus módulos.` : sinManifiesto ? `\n${sinManifiesto} flujo(s) sin manifiesto.` : '\nTodos los flujos coinciden con sus módulos.');
    // 1 = difiere (manda sobre lo demás); 3 = solo falta el manifiesto exigido: así M2 nombra la causa.
    return fallas ? 1 : sinManifiesto ? 3 : 0;
  }
  if (comando === 'ensamblar') {
    for (const a of lista) console.log(`  ${ensamblarFlujo(a) ? '✎' : '='} ${a}`);
    return 0;
  }
  if (comando === 'extraer') {
    if (archivos.length !== 1) { console.error('extraer toma exactamente un flujo'); return 2; }
    const r = extraerFlujo(lista[0], { nuevo: opcion('nuevo') });
    for (const e of r.escritos) console.log(`  ✎ ${e}`);
    for (const v of r.avisos) console.log(`  ! ${v}`);
    return 0;
  }
  console.error('Uso: ensamblar-flujo.mjs verificar [--exigir-manifiesto]|ensamblar [ruta/relativa/a/Flujos.json ...]  |  extraer <flujo.json> [--nuevo <carpeta>]');
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    process.exit(principal(process.argv.slice(2)));
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
}
