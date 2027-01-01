/**
 * =============================================================================
 * codigo-alcanzable.mjs — cada nodo Code lleva SOLO las declaraciones que alcanza
 * =============================================================================
 *
 * POR QUÉ. El armador pegaba todas las librerías en cada nodo: en un flujo de venta, 0,85 MB de funciones repetidos en nueve nodos (8,6 MB de código en un JSON de 8,9 MB).
 *
 * QUÉ HACE. Recibe los segmentos de un nodo, en su orden. Los segmentos `raiz` (el código propio del nodo) quedan enteros. De los demás (librerías y paquetes) se conservan las
 * declaraciones de primer nivel que la raíz alcanza, directa o indirectamente, en su orden original y con sus comentarios. No minifica ni reescribe: recorta.
 * Un segmento `entero` (una pieza obligatoria del núcleo, que las barreras buscan byte a byte) no se recorta: va completo si se alcanza cualquiera de sus declaraciones.
 *
 * ES CONSERVADOR A PROPÓSITO, porque un nombre de menos falla recién en vivo:
 *   - cuenta como uso CUALQUIER identificador que aparezca en lo conservado (también `typeof x` y un parámetro que se llame igual que una función de arriba), sin mirar alcances;
 *   - una sentencia de librería que no sea una declaración (un efecto al cargar) se conserva SIEMPRE y es raíz;
 *   - una librería que use `eval`, `Function`, `globalThis` o `this[...]` no se puede analizar: falla el armado.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// acorn vive en `admin/` (devDependency fija, igual que en `rafaga.mjs`): `Flujos/` no tiene `node_modules`. Sin acorn la carga falla ruidosamente.
const requerir = createRequire(fileURLToPath(new URL('../../../../admin/package.json', import.meta.url)));
let acornCargado = null;
const acornDe = () => (acornCargado ??= requerir('acorn'));

const OPCIONES = { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true };
export const analizar = (codigo, extra = {}) => acornDe().parse(codigo, { ...OPCIONES, ...extra });

function recorrer(nodo, visitar, padre = null, clave = '') {
  if (Array.isArray(nodo)) { for (const x of nodo) recorrer(x, visitar, padre, clave); return; }
  if (!nodo || typeof nodo.type !== 'string') return;
  visitar(nodo, padre, clave);
  for (const k of Object.keys(nodo)) if (nodo[k] && typeof nodo[k] === 'object') recorrer(nodo[k], visitar, nodo, k);
}

/** Los nombres que un árbol menciona (sin los nombres de propiedad ni las claves de objeto). */
function mencionados(arbol, donde) {
  const nombres = new Set();
  recorrer(arbol, (n, padre, clave) => {
    if (n.type === 'MemberExpression' && n.computed && n.object.type === 'ThisExpression' && n.property.type !== 'Literal') throw new Error(`${donde}: «this[...]» no se puede analizar`);
    if (n.type !== 'Identifier') return;
    if (padre && clave === 'property' && padre.type === 'MemberExpression' && !padre.computed) return;
    if (padre && clave === 'key' && !padre.computed && !padre.shorthand && ['Property', 'MethodDefinition', 'PropertyDefinition'].includes(padre.type)) return;
    if (n.name === 'eval' || n.name === 'Function' || n.name === 'globalThis') throw new Error(`${donde}: «${n.name}» no se puede analizar`);
    nombres.add(n.name);
  });
  return nombres;
}

function nombresDePatron(p, salida) {
  if (!p) return salida;
  if (p.type === 'Identifier') salida.push(p.name);
  else if (p.type === 'ObjectPattern') for (const x of p.properties) nombresDePatron(x.type === 'RestElement' ? x.argument : x.value, salida);
  else if (p.type === 'ArrayPattern') for (const x of p.elements) nombresDePatron(x, salida);
  else if (p.type === 'AssignmentPattern') nombresDePatron(p.left, salida);
  else if (p.type === 'RestElement') nombresDePatron(p.argument, salida);
  return salida;
}

/** Los nombres que declara una sentencia de primer nivel; [] si no es una declaración. */
export function nombresDeclarados(s) {
  if (s.type === 'FunctionDeclaration' || s.type === 'ClassDeclaration') return [s.id.name];
  if (s.type === 'VariableDeclaration') return s.declarations.flatMap((d) => nombresDePatron(d.id, []));
  return [];
}

/** Parte un segmento en trozos: cada sentencia con lo que la precede (sus comentarios) y con el resto de su última línea. */
function trozos(codigo, arbol) {
  let desde = 0;
  return arbol.body.map((s, i) => {
    const siguiente = i + 1 < arbol.body.length ? arbol.body[i + 1].start : codigo.length;
    const salto = codigo.indexOf('\n', s.end);
    const hasta = salto >= 0 && salto < siguiente ? salto + 1 : (i + 1 < arbol.body.length ? s.end : codigo.length);
    const texto = codigo.slice(desde, hasta);
    desde = hasta;
    return { s, texto };
  });
}

/**
 * `segmentos`: [{ codigo, raiz, entero }] en el orden en que se pegan. Devuelve los textos a pegar, en el mismo orden (un segmento del que no queda nada desaparece).
 */
export function soloLoAlcanzable(segmentos, donde = 'nodo') {
  const partes = segmentos.map((seg, i) => {
    const arbol = analizar(seg.codigo);
    return { ...seg, i, arbol, trozos: seg.raiz ? [] : trozos(seg.codigo, arbol) };
  });
  const declaradoEn = new Map();
  const pendientes = [];
  const usados = new Set();
  const usar = (arbol) => {
    for (const n of mencionados(arbol, donde)) if (!usados.has(n)) { usados.add(n); pendientes.push(n); }
  };
  const elegidos = new Set();
  const elegir = (t) => { if (!elegidos.has(t)) { elegidos.add(t); usar(t.s); for (const h of t.hermanos) elegir(h); } };
  for (const p of partes) for (const t of p.trozos) t.hermanos = p.entero ? p.trozos : [];
  for (const p of partes) for (const t of p.trozos) for (const n of nombresDeclarados(t.s)) declaradoEn.set(n, [...(declaradoEn.get(n) ?? []), t]);
  for (const p of partes) {
    if (p.raiz) usar(p.arbol);
    else for (const t of p.trozos) if (nombresDeclarados(t.s).length === 0) elegir(t);
  }
  while (pendientes.length) for (const t of declaradoEn.get(pendientes.pop()) ?? []) elegir(t);
  return partes
    .map((p) => (p.raiz || (p.entero && p.trozos.some((t) => elegidos.has(t))) ? p.codigo : p.trozos.filter((t) => elegidos.has(t)).map((t) => t.texto).join('').replace(/^\s*\n/, '').trimEnd()))
    .filter((x) => x !== '');
}
