/**
 * LÓGICA PURA de `comprobar-piezas-alta.mjs`: sin Firestore, sin red, sin archivos, sin reloj.
 *
 * Recibe las piezas (`docs/alta-cliente/piezas-del-alta.json`) y los HECHOS de un comercio (lo que el lector
 * encontró) y dice, por pieza: `ok`, `falta`, `no-aplica` o `sin-comprobar`.
 *
 *   · `no-aplica`: la pieza depende de un módulo que el comercio no tiene encendido (o del miniCRM apagado).
 *   · `sin-comprobar`: la fuente no se pudo leer (por ejemplo, no se dio el .env del flujo). NO es verde.
 *   · `falta`: la fuente se leyó y la pieza no está. Esto es lo que hace fallar el alta.
 *
 * Forma de los hechos (solo booleanos, cantidades y nombres de nodos; nunca valores de configuración):
 *   { tenant: { existe, modulos: string[], guardarMedios, personaPuedeEscribir, personaPuedeEnviarMedios },
 *     crm: { activo, enlaceValido }, negocio: { ubicacionTexto, mapaHttps }, cobros: { qrRegistrado },
 *     catalogo: { cantidad }, miembros: { admins }, flujo: string[] | null }
 * Un hecho `undefined` significa «no se pudo leer»; `flujo: null`, «no se dio el flujo vivo».
 */

export const ESTADOS = Object.freeze(['ok', 'falta', 'no-aplica', 'sin-comprobar']);
const TIPOS = ['hecho-verdadero', 'hecho-igual', 'hecho-minimo', 'flujo-nodo', 'alguno'];
const FUENTES = ['tenant', 'config', 'planilla', 'flujo-vivo', 'registro-modulos'];

/** Valida la forma del archivo de piezas. Devuelve la lista de problemas (vacía = válido). */
export function validarPiezas(datos, { idsModulos = null } = {}) {
  const p = [];
  if (!datos || typeof datos !== 'object' || !Array.isArray(datos.piezas) || datos.piezas.length === 0) return ['el archivo no trae `piezas`'];
  const vistos = new Set();
  for (const pieza of datos.piezas) {
    const id = pieza?.id;
    if (typeof id !== 'string' || id === '') { p.push('una pieza sin id'); continue; }
    if (vistos.has(id)) p.push(`${id}: id repetido`);
    vistos.add(id);
    if (typeof pieza.nombre !== 'string' || pieza.nombre === '') p.push(`${id}: falta el nombre`);
    if (typeof pieza.comoSeComprueba !== 'string' || pieza.comoSeComprueba === '') p.push(`${id}: falta «comoSeComprueba»`);
    if (!Array.isArray(pieza.fuente) || pieza.fuente.length === 0 || pieza.fuente.some((f) => !FUENTES.includes(f))) p.push(`${id}: «fuente» vacía o fuera de ${FUENTES.join(', ')}`);
    const a = pieza.aplicaSi;
    const claves = a && typeof a === 'object' ? Object.keys(a) : [];
    if (claves.length !== 1 || !['siempre', 'modulo', 'crmActivo', 'sinExclusion'].includes(claves[0])) p.push(`${id}: «aplicaSi» debe ser siempre, modulo, crmActivo o sinExclusion`);
    else if (claves[0] === 'modulo' && idsModulos && !idsModulos.includes(a.modulo)) p.push(`${id}: el módulo «${a.modulo}» no existe en el registro de módulos`);
    if (!Array.isArray(pieza.comprobaciones) || pieza.comprobaciones.length === 0) { p.push(`${id}: sin comprobaciones`); continue; }
    for (const c of pieza.comprobaciones) {
      if (!TIPOS.includes(c?.tipo)) { p.push(`${id}: tipo de comprobación desconocido`); continue; }
      if (!FUENTES.includes(c.fuente)) p.push(`${id}: comprobación con fuente inválida`);
      if (c.tipo === 'alguno') {
        if (!Array.isArray(c.opciones) || c.opciones.length < 2) p.push(`${id}: «alguno» necesita al menos dos opciones`);
        else p.push(...validarPiezas({ piezas: [{ ...pieza, id: `${id}/alguno`, comprobaciones: c.opciones }] }, { idsModulos }).filter((x) => !x.includes('id repetido')));
      } else if (c.tipo === 'flujo-nodo') {
        if (!Array.isArray(c.alternativas) || c.alternativas.length === 0) p.push(`${id}: flujo-nodo sin alternativas`);
        else for (const r of c.alternativas) { try { new RegExp(r); } catch { p.push(`${id}: expresión inválida`); } }
      } else if (typeof c.ruta !== 'string' || !/^[a-zA-Z]+\.[a-zA-Z]+$/.test(c.ruta)) p.push(`${id}: ruta de hecho inválida`);
      if (c.tipo === 'hecho-igual' && typeof c.valor !== 'string') p.push(`${id}: hecho-igual sin «valor»`);
      if (c.tipo === 'hecho-minimo' && !Number.isInteger(c.minimo)) p.push(`${id}: hecho-minimo sin «minimo» entero`);
    }
  }
  return p;
}

const hecho = (hechos, ruta) => {
  const [a, b] = ruta.split('.');
  const grupo = hechos?.[a];
  return grupo && typeof grupo === 'object' ? grupo[b] : undefined;
};

/** ¿La pieza corresponde a este comercio? Devuelve `true`, `false` o `undefined` (no se pudo saber). */
export function aplica(pieza, hechos) {
  const a = pieza.aplicaSi;
  if ('siempre' in a) return true;
  if ('modulo' in a) {
    const m = hechos?.tenant?.modulos;
    return Array.isArray(m) ? m.includes(a.modulo) : undefined;
  }
  // Exclusión declarada: el hecho en `false` EXPLÍCITO saca la pieza (no aplica). Ausente o `true`, la pieza aplica.
  if ('sinExclusion' in a) return hecho(hechos, a.sinExclusion) === false ? false : true;
  // miniCRM: activo por defecto (ausente = encendido); solo `activo: false` lo apaga.
  return hechos?.crm?.activo !== false;
}

/** Una comprobación: `true`, `false` o `undefined` (la fuente no se pudo leer). */
export function comprobar(c, hechos) {
  if (c.tipo === 'alguno') {
    const rs = c.opciones.map((o) => comprobar(o, hechos));
    return rs.some((r) => r === true) ? true : rs.some((r) => r === undefined) ? undefined : false;
  }
  if (c.tipo === 'flujo-nodo') {
    const nodos = hechos?.flujo;
    if (!Array.isArray(nodos)) return undefined;
    return c.alternativas.some((r) => { const re = new RegExp(r); return nodos.some((n) => typeof n === 'string' && re.test(n)); });
  }
  const v = hecho(hechos, c.ruta);
  if (v === undefined || v === null) return undefined;
  if (c.tipo === 'hecho-verdadero') return v === true;
  if (c.tipo === 'hecho-igual') return v === c.valor;
  return typeof v === 'number' && v >= c.minimo;
}

/** Evalúa todas las piezas de un comercio. */
export function evaluarComercio(datos, hechos) {
  const piezas = [];
  if (hechos?.tenant?.existe !== true) {
    return { piezas: datos.piezas.map((p) => ({ id: p.id, nombre: p.nombre, estado: 'falta', detalle: ['el comercio no existe (tenants/{id})'] })), resumen: resumir(datos.piezas.map(() => 'falta')) };
  }
  for (const p of datos.piezas) {
    const ap = aplica(p, hechos);
    if (ap === false) { piezas.push({ id: p.id, nombre: p.nombre, estado: 'no-aplica', detalle: 'sinExclusion' in p.aplicaSi ? ['exclusión declarada en la ficha (false explícito)'] : [] }); continue; }
    if (ap === undefined) { piezas.push({ id: p.id, nombre: p.nombre, estado: 'sin-comprobar', detalle: ['no se pudo saber si aplica'] }); continue; }
    const rs = p.comprobaciones.map((c) => ({ c, r: comprobar(c, hechos) }));
    const falla = rs.filter((x) => x.r === false);
    const sin = rs.filter((x) => x.r === undefined);
    const nombre = (c) => (c.tipo === 'alguno' ? c.opciones.map(nombre).join(' o ') : c.tipo === 'flujo-nodo' ? `flujo vivo: nodo ${c.alternativas.join(' | ')}` : `${c.ruta}${c.tipo === 'hecho-minimo' ? ` >= ${c.minimo}` : ''}${c.tipo === 'hecho-igual' ? ` = ${c.valor}` : ''}`);
    // Una falla confirmada manda sobre lo que no se pudo leer: la pieza falta igual.
    if (falla.length) piezas.push({ id: p.id, nombre: p.nombre, estado: 'falta', detalle: falla.map((x) => `falta (${x.c.fuente}): ${nombre(x.c)}`) });
    else if (sin.length) piezas.push({ id: p.id, nombre: p.nombre, estado: 'sin-comprobar', detalle: sin.map((x) => `sin leer (${x.c.fuente}): ${nombre(x.c)}`) });
    else piezas.push({ id: p.id, nombre: p.nombre, estado: 'ok', detalle: [] });
  }
  return { piezas, resumen: resumir(piezas.map((x) => x.estado)) };
}

function resumir(estados) {
  const r = { ok: 0, falta: 0, 'no-aplica': 0, 'sin-comprobar': 0 };
  for (const e of estados) r[e] += 1;
  return r;
}

/** Código de salida del conjunto: 1 si falta algo; 3 si nada falta pero algo quedó sin comprobar; 0 si todo está o no aplica. */
export function codigoDeSalida(resultados) {
  const t = resultados.map((r) => r.resumen);
  if (t.some((r) => r.falta > 0)) return 1;
  if (t.some((r) => r['sin-comprobar'] > 0)) return 3;
  return 0;
}

/** Texto para el informe: una línea por pieza, sin valores. */
export function formatear(tenant, resultado) {
  const marca = { ok: '✓', falta: '✗', 'no-aplica': '–', 'sin-comprobar': '?' };
  const l = [`\n  PIEZAS DEL ALTA · ${tenant}\n`];
  for (const p of resultado.piezas) {
    l.push(`  ${marca[p.estado]} ${p.nombre} [${p.id}]: ${p.estado === 'no-aplica' ? 'no aplica' : p.estado === 'sin-comprobar' ? 'sin comprobar' : p.estado}`);
    for (const d of p.detalle) l.push(`      · ${d}`);
  }
  const r = resultado.resumen;
  l.push(`\n  ${r.ok} ok, ${r.falta} faltan, ${r['no-aplica']} no aplican, ${r['sin-comprobar']} sin comprobar\n`);
  return l.join('\n');
}

const delimitado = (texto, id, borde = '[^a-z0-9-]') => new RegExp(`(^|${borde})${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|${borde})`).test(texto);
const babosa = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');

/**
 * ¿El flujo vivo leído es de este tenant? Sí si el nombre del flujo termina en «(tenant)»; sin ese paréntesis, si el tenant aparece como palabra completa en el nombre del flujo (tal cual o
 * en forma de babosa) o en los nodos «Config del negocio» o «Config base». Sin esto, un `--env` equivocado daría «ok» con
 * el flujo de otro comercio.
 */
export function flujoEsDelTenant(flujo, tenant) {
  if (!flujo || typeof tenant !== 'string' || tenant === '') return false;
  // Los flujos de cliente llevan su tenant entre paréntesis al final del nombre: si está, es la palabra final (otro tenant = ajeno).
  const entreParentesis = typeof flujo.name === 'string' ? /\(([a-z0-9-]+)\)\s*$/i.exec(flujo.name) : null;
  if (entreParentesis) return entreParentesis[1].toLowerCase() === tenant;
  if (typeof flujo.name === 'string' && (delimitado(flujo.name.toLowerCase(), tenant) || delimitado(babosa(flujo.name), tenant, '[^a-z0-9]'))) return true;
  const nodos = Array.isArray(flujo.nodes) ? flujo.nodes : [];
  return nodos.some((n) => ['Config del negocio', 'Config base'].includes(n?.name) && (() => {
    try { return delimitado(JSON.stringify(n.parameters ?? {}).toLowerCase(), tenant); } catch { return false; }
  })());
}
