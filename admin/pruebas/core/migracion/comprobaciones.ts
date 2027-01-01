/**
 * COMPROBACIONES ESTÁTICAS DE LA MIGRACIÓN (etapa 0, 12/11/2026): las piezas puras que comparten las pruebas comunes de
 * invariantes (`nucleo-comun`, `niega-ia`, `error-workflow-por-nombre`, `ux-derivacion`, `capacidades-comunes`, `flujos-origen`) y
 * `migrado.test.ts`. Viven en un módulo y no dentro de un `*.test.ts` porque importar un archivo de pruebas desde otro vuelve a
 * ejecutar sus `describe`. No leen la red ni el emulador; solo `Flujos/`.
 *
 * Los nombres de cliente no aparecen aquí: los flujos entran por su ruta, como dato.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Flujo } from '../../lib/flujo';
import { sinComentarios as armadoSinComentarios } from '../../../../Flujos/src/core/sin-agente/sin-comentarios.mjs';
import { CARPETA_FLUJOS_DEL_REPO } from '../../lib/flujos-de-cliente';
import { reglaDeIdentidadDelCore } from '../../../../Flujos/clientes/agenda-minima/regla-identidad.mjs';

const aqui = dirname(fileURLToPath(import.meta.url));
export const RAIZ_REPO = join(aqui, '../../../..');
export const SRC_CORE = join(CARPETA_FLUJOS_DEL_REPO, 'src', 'core');
/**
 * B3a (29/11/2026, decisión de la dueña del core, opción A): el motivo ÚNICO de las excepciones de CEAMI, EMPAREJADAS con las del Demo B en las
 * cinco guardas (ux-catalogo, error-workflow-por-nombre, ux-derivacion, ux-identidad, ux-baja). `excepciones-emparejadas.test.ts` exige que cada
 * una exista solo mientras exista la del Demo B, con el mismo vencimiento.
 */
export const MOTIVO_LIENZO_DEMO_B = 'mismo lienzo que el Demo B (ceami-demo.json se genera de su JSON); se paga junto con él';

// ---------------------------------------------------------------------------
// Identidad de un flujo: no depende de si vive en experimental/ o en clientes/
// ---------------------------------------------------------------------------

/**
 * La identidad de un flujo sin su carpeta de nivel superior: `experimental/x/x.json` y `clientes/x/x.json` son el mismo flujo
 * (una mudanza no cambia qué flujo es). Así una excepción o una fila del tablero sobrevive a `git mv`.
 */
export const idDeFlujo = (ruta: string): string => ruta.replace(/^(experimental|clientes)\//, '');

// ---------------------------------------------------------------------------
// M4: los nodos comunes incluyen una variante declarada de core
// ---------------------------------------------------------------------------

/** Los siete nodos comunes (los cinco del núcleo más los dos de la capa común experimental). */
export const NODOS_COMUNES = [
  'Normalizar entrada', 'Config del negocio', 'Procesar respuesta', 'Uso extendido', 'Comercio no operativo', 'Carga de entrada', 'Puerta del turno',
] as const;

const ARCHIVO_DE_NODO: Record<string, string> = {
  'Normalizar entrada': 'normalizar-entrada', 'Config del negocio': 'config-del-negocio', 'Procesar respuesta': 'procesar-respuesta',
  'Uso extendido': 'uso-extendido', 'Comercio no operativo': 'comercio-no-operativo',
};

/** Las variantes de los dos nodos de la capa común de los flujos sin agente: un solo archivo cada uno (`core/sin-agente/turno/`, etapa 1 PR 2). */
const ARCHIVO_DE_TURNO: Record<string, string> = {
  'Carga de entrada': 'sin-agente/turno/carga-de-entrada.js', 'Puerta del turno': 'sin-agente/turno/puerta-del-turno.js',
};

/** La cuarta variante de dos nodos (etapa 1 PR 3): la de los flujos de venta digital, un archivo único en `core/sin-agente/venta-digital/`. */
const ARCHIVO_DE_VENTA_DIGITAL: Record<string, string> = {
  'Normalizar entrada': 'sin-agente/venta-digital/normalizar-entrada.js', 'Config del negocio': 'sin-agente/venta-digital/config-del-negocio.js',
};

/**
 * B4 (08/12/2026): las 11 variantes declaradas de ESQUELETO (`Flujos/src/core/sin-agente/<esqueleto>/`), una por nodo y esqueleto: agenda mínima (5), venta mínima (4) y chat (2).
 * Cada una es un archivo único, sin nombres de cliente, que el constructor del flujo INCLUYE al final del nodo (`@@<modo><+paquetes>><paquete>` o su equivalente). Lista CERRADA:
 * `nucleo-comun.test.ts` compara este mapa con el disco, y una variante nueva se declara aquí, en `VARIANTES.md` y en esa prueba.
 */
export const VARIANTES_DE_ESQUELETO: Record<string, string[]> = {
  'Normalizar entrada': ['sin-agente/agenda/normalizar-entrada.js'],
  'Config del negocio': ['sin-agente/agenda/config-del-negocio.js', 'sin-agente/venta-minima/config-del-negocio.js', 'sin-agente/chat/config-del-negocio.js'],
  'Uso extendido': ['sin-agente/agenda/uso-extendido.js', 'sin-agente/venta-minima/uso-extendido.js'],
  'Comercio no operativo': ['sin-agente/agenda/comercio-no-operativo.js', 'sin-agente/venta-minima/comercio-no-operativo.js'],
  'Carga de entrada': ['sin-agente/agenda/carga-de-entrada.js', 'sin-agente/venta-minima/carga-de-entrada.js'],
  'Puerta del turno': ['sin-agente/chat/puerta-del-turno.js'],
};

/**
 * Las variantes declaradas (lista cerrada de `VARIANTES.md`) de un nodo común, leídas de `Flujos/src/core`. «Carga de entrada» y «Puerta del
 * turno» tienen la común (`sin-agente/turno/`) y las de esqueleto (`VARIANTES_DE_ESQUELETO`): el flujo que lleva otra versión es una excepción de M4.
 */
export function variantesDeNodo(nodo: string, srcCore: string = SRC_CORE): string[] {
  const turno = ARCHIVO_DE_TURNO[nodo];
  if (turno) {
    return [turno, ...(VARIANTES_DE_ESQUELETO[nodo] ?? [])].map((r) => join(srcCore, r)).filter((r) => existsSync(r)).map((r) => readFileSync(r, 'utf8'));
  }
  const base = ARCHIVO_DE_NODO[nodo];
  if (!base) return [];
  return [`${base}.js`, `venta/${base}.js`, `captacion/${base}.js`, ARCHIVO_DE_VENTA_DIGITAL[nodo], ...(VARIANTES_DE_ESQUELETO[nodo] ?? [])]
    .filter((r): r is string => typeof r === 'string')
    .map((r) => join(srcCore, r)).filter((r) => existsSync(r)).map((r) => readFileSync(r, 'utf8'));
}

/** La pieza tal como la lleva un flujo con `sinComentarios` en su manifiesto: el mismo programa sin sus comentarios, que también se exige byte a byte. */
export const comoSeArma = (fuente: string): string => armadoSinComentarios(fuente).replace(/^\n+|\n+$/g, '');

/** Los nombres (`name`) de los flujos cuya carpeta de cliente declara `sinComentarios: true` en su manifiesto (`construir.mjs`). Se lee del disco: el core no importa al cliente. */
function nombresSinComentarios(carpetaFlujos: string = CARPETA_FLUJOS_DEL_REPO): Set<string> {
  const clientes = join(carpetaFlujos, 'clientes');
  const declara = (c: string): boolean => existsSync(join(clientes, c, 'construir.mjs')) && /^\s*sinComentarios\s*:\s*true\b/m.test(readFileSync(join(clientes, c, 'construir.mjs'), 'utf8'));
  return new Set(readdirSync(clientes).filter(declara).flatMap((c) => readdirSync(join(clientes, c)).filter((a) => a.endsWith('.json'))
    .map((a) => (JSON.parse(readFileSync(join(clientes, c, a), 'utf8')) as { name?: unknown }).name).filter((n): n is string => typeof n === 'string')));
}
let sinComentariosEnDisco: Set<string> | null = null;
/** ¿Este flujo se arma sin comentarios? Solo entonces las barreras aceptan una pieza sin los suyos. */
export const declaraSinComentarios = (f: Flujo): boolean => {
  const nombre = (f as { name?: unknown }).name;
  return typeof nombre === 'string' && (sinComentariosEnDisco ??= nombresSinComentarios()).has(nombre);
};

/**
 * El `jsCode` incluye una variante: es igual a ella (con o sin el `\n` final) o TERMINA en ella (los constructores anteponen librerías
 * y `_comun.js`). Un byte alterado en el sufijo no cuenta.
 */
export function incluyeVariante(jsCode: string, variantes: string[], sinComentariosDeclarado = false): boolean {
  // Solo para un flujo que declara `sinComentarios` se acepta además la variante sin sus comentarios: es el mismo programa, y también se exige byte a byte.
  return variantes.flatMap((v) => (sinComentariosDeclarado ? [v, armadoSinComentarios(v)] : [v])).some((v) => {
    const sin = v.replace(/\n$/, '');
    if (sin.length === 0) return false;
    if (jsCode === v || jsCode === sin) return true;
    const sufijo = jsCode.endsWith(v) ? v : jsCode.endsWith(sin) ? sin : null;
    if (sufijo === null) return false;
    // Un `return` de nivel superior (en columna 0) en el prefijo deja la variante como código muerto: no cuenta como incluida.
    // Limitación declarada: no detecta un `return` indentado dentro de un bloque que se ejecute siempre, ni un `throw` previo.
    return !/^return\b/m.test(jsCode.slice(0, jsCode.length - sufijo.length));
  });
}

/**
 * Un nodo Set de DATOS: tipo `n8n-nodes-base.set`, sin `jsCode` y sin ninguna expresión de n8n (ningún texto que empiece por `=` ni que contenga `{{`) en sus parámetros.
 * No hay lógica que unificar con core: lo que lleva es configuración. Una sola expresión `={{ ... }}` lo vuelve lógica y deja de cumplir.
 */
export function esSetDeDatos(n: { type?: string; parameters?: Record<string, unknown> }): boolean {
  if (n.type !== 'n8n-nodes-base.set') return false;
  const p = n.parameters ?? {};
  if ('jsCode' in p) return false;
  const conLogica = (v: unknown): boolean => {
    if (typeof v === 'string') return v.startsWith('=') || v.includes('{{');
    if (Array.isArray(v)) return v.some(conLogica);
    if (v && typeof v === 'object') return Object.entries(v).some(([k, x]) => conLogica(k) || conLogica(x));
    return false;
  };
  return !conLogica(p);
}

/** Los nodos comunes del flujo (presentes) que NO incluyen una variante declarada. Un nodo ausente no es un hallazgo; un Set de datos sin lógica tampoco. */
export function hallazgosM4(f: Flujo, srcCore: string = SRC_CORE): string[] {
  const salida: string[] = [];
  for (const nombre of NODOS_COMUNES) {
    const n = f.nodes.find((x) => x.name === nombre);
    if (!n) continue;
    if (esSetDeDatos(n)) continue;
    if (!incluyeVariante(String(n.parameters?.['jsCode'] ?? ''), variantesDeNodo(nombre, srcCore), declaraSinComentarios(f))) salida.push(nombre);
  }
  return salida;
}

// ---------------------------------------------------------------------------
// Qué flujos atienden a un cliente final
// ---------------------------------------------------------------------------

/** Atiende a un cliente final: reporta el mensaje entrante a la ingesta (el mismo criterio que usa el guardado de medios). */
export const atiendeCliente = (f: Flujo): boolean => f.nodes.some((n) => n.name === 'Reportar mensaje (entrante)');

// ---------------------------------------------------------------------------
// M5: NIEGA_IA viene de una fuente declarada
// ---------------------------------------------------------------------------

const LITERAL_NIEGA_IA = /\bNIEGA_IA\s*=\s*(\/[^\n;]*?\/[a-z]*)\s*;/;
// Etapa 3a de Walisuma (01/12/2026): también vale el nombre de la propia pieza de core, `NIEGA_IA_NORMALIZADO`, que un flujo incluye tal cual en vez de copiarla con otro prefijo.
const TODOS_NIEGA_IA = /[A-Za-z0-9_]*NIEGA_IA(?:_NORMALIZADO)?\s*=\s*(\/[^\n;]*?\/[a-z]*)\s*;/g;

/** La expresión de core (la de `core/procesar-respuesta.js`, idéntica en sus tres variantes: `niega-ia.test.ts`). */
export function expresionNiegaIaDeCore(srcCore: string = SRC_CORE): string {
  const m = LITERAL_NIEGA_IA.exec(readFileSync(join(srcCore, 'procesar-respuesta.js'), 'utf8'));
  if (!m) throw new Error('core/procesar-respuesta.js ya no declara NIEGA_IA');
  return m[1] as string;
}

const LITERAL_NIEGA_IA_NORMALIZADO = /^const NIEGA_IA_NORMALIZADO = (\/.*\/[a-z]*);$/m;

/** La segunda expresión declarada: la de texto NORMALIZADO (`core/texto/niega-ia-normalizado.js`, 13/11/2026). Ningún flujo la incluye aún. */
export function expresionNiegaIaNormalizadaDeCore(srcCore: string = SRC_CORE): string {
  const m = LITERAL_NIEGA_IA_NORMALIZADO.exec(readFileSync(join(srcCore, 'texto', 'niega-ia-normalizado.js'), 'utf8'));
  if (!m) throw new Error('core/texto/niega-ia-normalizado.js ya no declara NIEGA_IA_NORMALIZADO');
  return m[1] as string;
}

/** Las DOS expresiones de core declaradas como fuentes (decisión de Andres, 13/11/2026: unificarlas queda para después). */
export const expresionesNiegaIaDeCore = (srcCore: string = SRC_CORE): string[] => [expresionNiegaIaDeCore(srcCore), expresionNiegaIaNormalizadaDeCore(srcCore)];

/** Quita los comentarios de bloque y de línea (un solo paso, así que uno no confunde al otro). No toca `\/\/` ni `https://`; no entiende cadenas ni plantillas (límite declarado). */
export const sinComentarios = (codigo: string): string => codigo.replace(/(?<!\\)\/\*[\s\S]*?\*\/|(?<![\\:/])\/\/[^\n]*/g, ' ');

/** Un nombre de función que normaliza texto: termina en `Norm` (`wlNorm`, `cmNorm`) o empieza por `normaliz` (`normalizar`). */
const esNormalizador = (nombre: string): boolean => /^[A-Za-z_$][\w$]*$/.test(nombre) && (/Norm$/.test(nombre) || /^normaliz/.test(nombre));

/** El texto entre el paréntesis que abre en `desde` (que apunta al `(`) y su par; `null` si no cierra. */
function argumentoBalanceado(codigo: string, desde: number): string | null {
  let n = 0;
  for (let i = desde; i < codigo.length; i++) {
    if (codigo[i] === '(') n++;
    else if (codigo[i] === ')' && --n === 0) return codigo.slice(desde + 1, i);
  }
  return null;
}

const escaparRegex = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * ¿La constante `nombre` se USA en este código (ya sin comentarios)? `nombre.test(`, `.exec(`, `.source`, o como argumento de `match`, `replace`,
 * `search`, `split`. Una declaración sin uso no protege nada.
 */
export const seUsaLaConstante = (codigo: string, nombre: string): boolean => {
  const n = escaparRegex(nombre);
  return new RegExp(`\\b${n}\\s*\\.\\s*(?:test|exec|source)\\b|\\.\\s*(?:match|matchAll|replace|replaceAll|search|split)\\s*\\(\\s*${n}\\b`).test(codigo);
};

/**
 * Regla estática de la variante NORMALIZADA (14/11/2026): cada `NOMBRE.test(arg)` / `NOMBRE.exec(arg)` recibe una llamada a un normalizador
 * (`wlNorm(t)`: el nombre de la función contiene «norm») o una variable que, en el MISMO nodo, se asigna con una llamada así
 * (`const n = evNorm(c)`). Cualquier otra cosa (un parámetro, el texto crudo, un uso solo por `.source` o `match`) no se puede decidir y se rechaza.
 * Devuelve lo que no cumple; vacío = cumple.
 */
export function usosSinNormalizar(codigo: string, nombre: string): string[] {
  const n = escaparRegex(nombre);
  const malos: string[] = [];
  const llamadas = [...codigo.matchAll(new RegExp(`\\b${n}\\s*\\.\\s*(?:test|exec)\\s*(?=\\()`, 'g'))];
  if (llamadas.length === 0) return [`${nombre}: se usa sin .test( ni .exec(, no se puede comprobar que reciba texto normalizado`];
  for (const m of llamadas) {
    const arg = (argumentoBalanceado(codigo, m.index + m[0].length) ?? '').trim();
    if (esValorNormalizado(arg)) continue;
    if (/^[A-Za-z_$][\w$]*$/.test(arg)) {
      // La declaración más cercana ANTES del uso (sin análisis de ámbito: el mismo nombre se reusa en otras funciones del nodo). Su valor entero es una llamada a un
      // normalizador o a una envoltura de un solo argumento que es esa llamada, y entre la declaración y el uso la variable no se reasigna ni se redeclara como parámetro.
      const a = escaparRegex(arg);
      const previas = [...codigo.slice(0, m.index).matchAll(new RegExp(`\\b(?:const|let|var)\\s+${a}\\s*=([^\\n;]*)`, 'g'))];
      const ultima = previas[previas.length - 1];
      if (ultima && esValorNormalizado((ultima[1] as string).trim())) {
        const tramo = codigo.slice(ultima.index + ultima[0].length, m.index);
        const reasigna = new RegExp(`(?<![\\w$.])${a}\\s*(?:[+\\-*/%&|^]|\\*\\*|\\?\\?|<<|>>>?)?=(?!=)`).test(tramo) || new RegExp(`(?<![\\w$.])${a}\\s*(?:\\+\\+|--)|(?:\\+\\+|--)${a}\\b`).test(tramo);
        const comoParametro = new RegExp(`\\bfunction\\b[^(]*\\([^)]*(?<![\\w$.])${a}(?![\\w$])[^)]*\\)|\\([^()]*(?<![\\w$.])${a}(?![\\w$])[^()]*\\)\\s*=>|(?<![\\w$.])${a}\\s*=>`).test(tramo);
        if (!reasigna && !comoParametro) continue;
      }
    }
    malos.push(`${nombre}.test(${arg}): el argumento no es UNA llamada a un normalizador (ni una variable asignada solo con una, sin reasignar ni sombrear)`);
  }
  return malos;
}

/** El valor entero es UNA llamada: a un normalizador (`wlNorm(t)`) o a una envoltura cuyo único argumento es esa llamada (`chSinNombrar(cmNorm(x))`). */
function esValorNormalizado(valor: string): boolean {
  const llamada = /^([A-Za-z_$][\w$]*)\s*\(/.exec(valor);
  if (!llamada) return false;
  const interior = argumentoBalanceado(valor, llamada[0].length - 1);
  if (interior === null || valor.length !== llamada[0].length + interior.length + 1) return false;
  return esNormalizador(llamada[1] as string) || esValorNormalizado(interior.trim());
}

export interface AnalisisNiegaIa {
  fuente: 'core' | 'otra' | 'ninguna';
  /** Declaraciones USADAS (sin comentarios, con `.test(` o equivalente en su mismo nodo): `[nombre, literal]`. */
  usadas: [string, string][];
  /** Usos de la expresión normalizada que no reciben texto normalizado. */
  sinNormalizar: string[];
}

/**
 * ¿De dónde sale la red NIEGA_IA del flujo? Estático, nodo por nodo: descarta comentarios y mira toda declaración `<PREFIJO>_NIEGA_IA = /…/;` (prefijo con letras,
 * dígitos y `_`). Una declaración con un literal que NO es una fuente declarada de core da `otra`, se use directa o indirectamente (`[X].some(...)`): el uso no la
 * disculpa. Una copia exacta solo cuenta como `core` si en el MISMO nodo se usa (`seUsaLaConstante`); si todas las declaraciones son exactas pero ninguna se usa, `otra`;
 * si no hay declaraciones (una comentada no existe), `ninguna`. Si se pasa `normalizada` y una declaración usada es esa expresión, además `usosSinNormalizar` debe salir vacío.
 *
 * LÍMITE DECLARADO: no hay lexer. Una cadena o plantilla que contenga `/*` o `//` se toma por comentario (falla cerrado: se come código y la declaración no se ve), y una
 * cadena que contenga el texto de una declaración y su uso se tomaría por real (falla abierto). El código de un nodo Code es del repositorio y lo revisa el PR; la regla frena
 * el descuido, no a quien lo busca.
 */
export function analizarNiegaIa(f: Flujo, core: string | readonly string[], normalizada?: string): AnalisisNiegaIa {
  const declaradas = typeof core === 'string' ? [core] : core;
  const usadas: [string, string][] = [];
  let debil = false;
  let sinUso = 0;
  const sinNormalizar: string[] = [];
  for (const n of f.nodes) {
    const codigo = sinComentarios(String(n.parameters?.['jsCode'] ?? ''));
    for (const m of codigo.matchAll(TODOS_NIEGA_IA)) {
      const nombre = /([A-Za-z0-9_]*NIEGA_IA(?:_NORMALIZADO)?)\s*=/.exec(m[0])?.[1] as string;
      const literal = m[1] as string;
      if (!declaradas.includes(literal)) { debil = true; continue; }
      if (!seUsaLaConstante(codigo, nombre)) { sinUso++; continue; }
      usadas.push([nombre, literal]);
      if (normalizada !== undefined && literal === normalizada) sinNormalizar.push(...usosSinNormalizar(codigo, nombre));
    }
  }
  if (debil) return { fuente: 'otra', usadas, sinNormalizar };
  if (usadas.length === 0) return { fuente: sinUso > 0 ? 'otra' : 'ninguna', usadas, sinNormalizar };
  return { fuente: sinNormalizar.length === 0 ? 'core' : 'otra', usadas, sinNormalizar };
}

/** Solo la fuente. Sin `normalizada` no se comprueba que la expresión normalizada reciba texto normalizado. */
export const fuenteDeNiegaIa = (f: Flujo, core: string | readonly string[], normalizada?: string): 'core' | 'otra' | 'ninguna' => analizarNiegaIa(f, core, normalizada).fuente;

// ---------------------------------------------------------------------------
// M5, fuentes 3 y 4 (07/12/2026): la lista de identidad del filtro común y el modelo sin salida al cliente
// ---------------------------------------------------------------------------

/**
 * TERCERA fuente declarada de NIEGA_IA: la lista «negar ser una IA» de `core/texto/filtro-redaccion.js`, derivada al armar por
 * `Flujos/clientes/agenda-minima/regla-identidad.mjs` (no se copia a mano). El flujo la cumple si algún nodo lleva EXACTA la línea `const NIEGA_IA_CORE = new RegExp(...)`
 * que esa derivación produce hoy del core (si el core cambia la lista y no se regenera, deja de coincidir) y la USA: `if (algun(NIEGA_IA_CORE)) return false;`.
 */
export function usaNiegaIaDelFiltro(f: Flujo, declaracion: string): boolean {
  const linea = declaracion.split('\n').find((l) => l.startsWith('const NIEGA_IA_CORE = new RegExp('));
  if (!linea) throw new Error('regla-identidad.mjs ya no produce `const NIEGA_IA_CORE = new RegExp(...)`');
  return f.nodes.some((n) => {
    const codigo = sinComentarios(String(n.parameters?.['jsCode'] ?? ''));
    return codigo.includes(linea) && codigo.includes('if (algun(NIEGA_IA_CORE)) return false;');
  });
}

type NodoF = Flujo['nodes'][number];
const CON_EXPRESION = /\{\{[\s\S]*?\}\}/g;
/**
 * El host de la url de un nodo: `null` si no hay url; `'?'` si no se puede saber (una expresión de n8n en el host, sin esquema, o que no parsea); si no, el hostname en minúsculas
 * (parseado con `new URL`, no con una regex). Las expresiones `{{ ... }}` del camino o de la consulta se sustituyen por un marcador antes de parsear.
 */
export function hostDeUrl(url: unknown): string | null {
  if (typeof url !== 'string' || url === '') return null;
  const s = url.startsWith('=') ? url.slice(1) : url;
  if (!/^https?:\/\//i.test(s)) return '?';
  if ((s.split('//')[1] ?? '').split(/[/?#]/)[0]!.includes('{{')) return '?';
  try { return new URL(s.replace(CON_EXPRESION, 'x')).hostname.toLowerCase(); } catch { return '?'; }
}
const esHostDe = (host: string, legitimos: string[]): boolean => legitimos.some((h) => host === h || host.endsWith(`.${h}`));
const HOSTS_DE_MODELO = ['generativelanguage.googleapis.com', 'api.anthropic.com', 'api.openai.com'];
/** Un nodo de modelo: langchain, o con url cuyo host es el de un modelo, o cuyo host NO se puede saber (expresión: cuenta, para no dejar pasar nada). */
export const esNodoModelo = (n: NodoF): boolean => {
  if (String(n.type).startsWith('@n8n/n8n-nodes-langchain.')) return true;
  const host = hostDeUrl(n.parameters?.['url']);
  return host !== null && (host === '?' || esHostDe(host, HOSTS_DE_MODELO));
};
/** Un nodo que ENVÍA al cliente: una llamada a `graph.facebook.com/.../messages` (host por `new URL`; un host con expresión o ilegible cuenta) que no es el acuse de lectura (`status: read`, el indicador de escritura). */
export const esNodoDeEnvio = (n: NodoF): boolean => {
  const url = n.parameters?.['url'];
  const host = hostDeUrl(url);
  if (host === null) return false;
  const camino = String(url).replace(CON_EXPRESION, 'x').replace(/^=?https?:\/\/[^/?#]*/i, '');
  const aCliente = host === '?' || (esHostDe(host, ['graph.facebook.com']) && /\/messages(?:[/?#]|$)/.test(camino));
  return aCliente && !/status['":\s\\]+read/.test(JSON.stringify(n.parameters?.['jsonBody'] ?? ''));
};

/**
 * Los ÚNICOS campos que el esquema de respuesta del modelo (`responseSchema`) de un flujo sin salida al cliente puede declarar: los que usan hoy las dos venta mínima de Q'Taco
 * (extracción de pedido, reserva y clasificación de intención; datos que dictó el cliente). Lista CERRADA: cualquier campo adicional (`respuesta`, `nota`, `texto`…) falla.
 * Agregar uno exige revisión de `seguridad`.
 */
export const CAMPOS_PERMITIDOS_DEL_ESQUEMA: readonly string[] = [
  'responseSchema', 'lineas', 'items', 'producto', 'cantidad', 'forma', 'detalle', 'entrega', 'direccion', 'referencia', 'nombre', 'quiereHablar',
  'personas', 'fecha', 'hora', 'zona', 'celebracion', 'requerimiento', 'intencion',
];

/**
 * LISTA CERRADA POR ARCHIVO (07/12/2026, ronda 1 de seguridad): los dos JSON de venta mínima de Q'Taco, con la huella sha256 de su contenido (`JSON.stringify` del JSON leído).
 * El recorrido completo (`alcanzaEnvioDesdeModelo`) NO los deja pasar: su salida del modelo llega a un envío tras pasar por código (`Extraer` → `Plan del turno` → … → `Enviar a WhatsApp`),
 * y que ese código no copie prosa del modelo lo prueba `core/niega-ia.test.ts` («texto fijo de identidad»), no la forma del lienzo. Por eso la vía es una lista de DOS archivos, no una regla general:
 * si un JSON cambia, su huella cambia y la vía se cierra hasta que `seguridad` revise y se actualice la huella aquí.
 * 10/12/2026 (B3, bloque 1): huellas nuevas porque cambian cinco textos FIJOS de «Decidir turno» y «Plan del turno» (pedido no hallado, rechazo por defecto y tres de recepción),
 * escritos en positivo; ningún camino nuevo de la salida del modelo hacia un envío.
 * 17/12/2026 (miniCRM): huella nueva de `venta-minima.qtaco-3727.json` SOLO por el nuevo orden de lecturas de la rama del CRM («Buscar teléfono» al final, una vez, con el teléfono por nombre); comprobado que el JSON de origin/main daba la huella anterior. Sin camino nuevo del modelo a un envío. Pendiente de revisión de `seguridad`.
 * 19/12/2026 (plegado de homoglifos, prohibición 3): huellas nuevas de los dos SOLO porque cambian la tabla de confusables y las formas canónicas `vmCanon`, `cbCanon` y `avCanon`
 * (`core/texto/plegado.js`); comprobado que en el JSON solo cambia `jsCode` y que nodos y conexiones son los de origin/main. Sin camino nuevo del modelo a un envío. Revisado por `seguridad` (dos rondas; la segunda suma ɛ, ɾ y ʋ a la tabla).
 * 29/12/2026 (franja de solo delivery y cancelación de una reserva ya enviada, PR 1511): huellas nuevas de los dos. Frente a la base cambian ocho nodos: «Config base», «Config del negocio»
 * (dato `franjasSoloDelivery`), «Interpretar entrada», «Interpretar lectura», «Decidir turno», «Plan del turno», «Armar avisos» y «Armar mensajes»; todos los textos nuevos son fijos.
 * Sin nodos ni caminos nuevos del modelo a un envío. `seguridad` dio APTO sobre 1c7c51102.
 */
export const HUELLAS_SIN_SALIDA_AL_CLIENTE: Readonly<Record<string, string>> = {
  'venta-minima.qtaco.json': 'f262ebd8-f9af718f-639d8790-d867ec83-60748e7f-74f2e3b0-d6ce3c03-14d4b588',
  'venta-minima.qtaco-3727.json': 'c59b17ab-38752c07-37e041ad-456852c2-b0fe0e7c-32e90d4e-5af92440-931e3237',
};

export const huellaDeFlujo = (f: Flujo): string => createHash('sha256').update(JSON.stringify(f)).digest('hex');

const nombresDeEnvio = (f: Flujo): Set<string> => new Set(f.nodes.filter(esNodoDeEnvio).map((n) => n.name));

/** ¿Algún nodo de envío es ALCANZABLE aguas abajo de un nodo de modelo, por cualquier conexión y a través de cualquier nodo intermedio (Set, Code, NoOp, If…)? Recorrido completo. */
export function alcanzaEnvioDesdeModelo(f: Flujo): boolean {
  const envios = nombresDeEnvio(f);
  const vistos = new Set<string>();
  const pila = f.nodes.filter(esNodoModelo).map((n) => n.name);
  while (pila.length) {
    const actual = pila.pop() as string;
    if (vistos.has(actual)) continue;
    vistos.add(actual);
    if (envios.has(actual) && !f.nodes.filter(esNodoModelo).some((m) => m.name === actual)) return true;
    for (const ramas of Object.values((f.connections ?? {})[actual] ?? {}) as { node: string }[][][]) {
      for (const rama of ramas ?? []) for (const destino of rama ?? []) pila.push(destino.node);
    }
  }
  return false;
}

/** ¿Un nodo de envío nombra a un nodo de modelo en cualquiera de las formas de n8n: `$('X')`, `$("X")`, `$node["X"]`, `$node['X']`, `$node.X`, `$items("X")`? */
export function envioLeeAlModelo(f: Flujo): boolean {
  const modelos = f.nodes.filter(esNodoModelo).map((n) => n.name);
  for (const n of f.nodes.filter(esNodoDeEnvio)) {
    const texto = JSON.stringify(n.parameters ?? {}).replace(/\\"/g, '"');
    for (const m of modelos) {
      const e = m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\$\\(\\s*['"]${e}['"]\\s*\\)|\\$node\\s*\\[\\s*['"]${e}['"]\\s*\\]|\\$node\\s*\\.\\s*${e}\\b|\\$items\\(\\s*['"]${e}['"]`).test(texto)) return true;
    }
  }
  return false;
}

/** La FORMA del lienzo y de los cuerpos al modelo (necesaria, no suficiente): ver `modeloSinSalidaAlCliente`. */
export function formaSinSalidaAlCliente(f: Flujo): boolean {
  if (f.nodes.some((n) => n.type === '@n8n/n8n-nodes-langchain.agent')) return false;
  for (const n of f.nodes) {
    const esCode = n.type === 'n8n-nodes-base.code';
    const codigo = sinComentarios(String(n.parameters?.['jsCode'] ?? ''));
    // `generationConfig` solo puede vivir en el código que ARMA el cuerpo (nunca en el `jsonBody` u otro parámetro de un nodo HTTP, donde nadie lo revisa).
    if (!esCode && JSON.stringify(n.parameters ?? {}).includes('generationConfig')) return false;
    if (!codigo.includes('generationConfig')) continue;
    if (!codigo.includes('responseSchema')) return false;
    // Lista cerrada: todo campo declarado (`nombre: { type: 'X'`) debe estar permitido.
    for (const campo of codigo.matchAll(/\b([A-Za-z_]+)\s*:\s*\{\s*type:\s*['"](?:STRING|INTEGER|NUMBER|BOOLEAN|ARRAY|OBJECT)['"]/g)) if (!CAMPOS_PERMITIDOS_DEL_ESQUEMA.includes(campo[1] as string)) return false;
  }
  const modelos = new Set(f.nodes.filter(esNodoModelo).map((n) => n.name));
  const envios = nombresDeEnvio(f);
  for (const [origen, salidas] of Object.entries(f.connections ?? {})) {
    if (!modelos.has(origen)) continue;
    for (const ramas of Object.values(salidas as Record<string, { node: string }[][]>)) {
      for (const rama of ramas ?? []) for (const destino of rama ?? []) if (envios.has(destino.node)) return false;
    }
  }
  return !envioLeeAlModelo(f);
}

/**
 * CUARTA vía de M5: «el modelo no tiene salida al cliente» (07/12/2026). NO es una regla general: la salida del modelo de venta mínima SÍ alcanza un envío tras pasar por código, así que
 * el recorrido completo no sirve para admitirla (ronda 1 de seguridad: una regla de forma deja pasar un Set, un Code `return $input.all()` o un NoOp entre el modelo y el envío).
 * Cumple SOLO el flujo que (a) está en la lista cerrada por archivo `HUELLAS_SIN_SALIDA_AL_CLIENTE` con su huella exacta, y (b) además pasa la forma (`formaSinSalidaAlCliente`: sin agente,
 * sin `generationConfig` fuera del código que arma el cuerpo, esquema con campos de la lista cerrada, sin conexión directa ni lectura por nombre del modelo desde un envío). Que su código no copie
 * prosa del modelo lo prueba `core/niega-ia.test.ts` («texto fijo de identidad»).
 */
export function modeloSinSalidaAlCliente(f: Flujo, archivo?: string): boolean {
  if (archivo === undefined) return false;
  const esperado = HUELLAS_SIN_SALIDA_AL_CLIENTE[archivo.split('/').pop() as string];
  return esperado !== undefined && esperado.replace(/-/g, '') === huellaDeFlujo(f) && formaSinSalidaAlCliente(f);
}


/** La declaración que el core produce hoy para la 3.ª fuente (la lee `regla-identidad.mjs`, sin ejecutar nada). */
export const declaracionDelFiltroDeCore = (): string => reglaDeIdentidadDelCore();

export type FuenteM5 = 'core' | 'filtro-de-identidad' | 'modelo-sin-salida' | 'otra' | 'ninguna';

/**
 * De dónde sale la garantía de NIEGA_IA del flujo: las dos expresiones de core (`fuenteDeNiegaIa`), la lista del filtro común (3.ª fuente) o la forma sin salida del
 * modelo (4.ª vía). Una copia propia DISTINTA (`otra`) nunca se rescata: o es la de core, o se borra. Solo `ninguna` se evalúa contra las dos nuevas.
 */
export function fuenteM5(f: Flujo, declaradas: readonly string[], normalizada: string, declaracionDelFiltro: string, archivo?: string): FuenteM5 {
  const base = fuenteDeNiegaIa(f, declaradas, normalizada);
  if (base !== 'ninguna') return base;
  if (usaNiegaIaDelFiltro(f, declaracionDelFiltro)) return 'filtro-de-identidad';
  if (modeloSinSalidaAlCliente(f, archivo)) return 'modelo-sin-salida';
  return 'ninguna';
}

// ---------------------------------------------------------------------------
// errorWorkflow por nombre
// ---------------------------------------------------------------------------

/** El marcador que `preparar-import.sh` y `publicar-flujo.sh` resuelven por nombre al publicar. */
export const MARCADOR_ERROR_WORKFLOW = 'REEMPLAZAR_ID_ERROR_WORKFLOW';

export const llevaMarcadorDeErrorWorkflow = (f: Flujo): boolean =>
  (f.settings ?? {})['errorWorkflow'] === MARCADOR_ERROR_WORKFLOW;
