// =============================================================================
// DATOS DEL COMERCIO DE VENTA DIGITAL (módulo `venta-digital`, prefijo `vd`): los accesores de «Config base», solos
// =============================================================================
// Etapa E2 de la migración de un segundo tenant de venta digital (15/12/2026). Es el bloque «LOS DATOS DEL COMERCIO» de `ficha.js` (de `const VD_CACHE_DATOS` a `vdPrefijoDeFrase`), BYTE A BYTE, para el flujo cuyo código propio todavía no usa `ficha.js` entero
// (la ficha, `CN_TENANT` y las piezas del pedido de `ficha.js` son de la venta común; ese flujo conserva su ficha propia). NUNCA se pega junto con `ficha.js`: declararían los mismos nombres dos veces.
// `admin/pruebas/modulos/venta-digital/datos-del-comercio.test.ts` compara este bloque con el de `ficha.js` y falla si se separan; cuando todo flujo use `ficha.js`, este archivo se retira.
// Se pega DESPUÉS de `core/texto/frase.js` (`ctPlantilla`, `ctFrase`, `ctPrefijo`); `cnPrimero` (de `_comun.js`) se resuelve al correr. Sin texto ni nombre de cliente. JavaScript plano: sin `require`, `URL`, `Buffer` ni `crypto`, y nada de red.
// LOS DATOS DEL COMERCIO: se escriben en «Config base» por el lector común (`core/datos/datos-del-tenant.mjs`), cada clave como texto JSON. Aquí solo se leen en tiempo de ejecución.
const VD_CACHE_DATOS = {};
function vdDato(clave) {
  const base = cnPrimero('Config base') || {};
  const crudo = base[clave];
  if (typeof crudo !== 'string' || crudo === '') throw new Error('Falta el dato «' + clave + '» en «Config base» (datos del comercio)');
  const previo = VD_CACHE_DATOS[clave];
  if (previo && previo.crudo === crudo) return previo.valor;
  const valor = JSON.parse(crudo);
  VD_CACHE_DATOS[clave] = { crudo: crudo, valor: valor };
  return valor;
}
// Un texto fijo del comercio (dato `textos`).
function vdTextoFijo(clave) {
  const t = vdDato('textos');
  if (typeof t[clave] !== 'string' || t[clave].trim() === '') throw new Error('Falta el texto «' + clave + '» (o está vacío) en los datos del comercio');
  return t[clave];
}
// Una intro de derivación por motivo (dato `derivacionIntros`): sin ella, error; nunca «undefined» hacia el cliente.
function vdIntro(motivo) {
  const i = vdDato('derivacionIntros');
  if (typeof i[motivo] !== 'string' || i[motivo].trim() === '') throw new Error('Falta la intro «' + motivo + '» (o está vacía) en los datos del comercio');
  return i[motivo];
}
// Un campo de texto de un dato con forma de objeto (por ejemplo `botonDerivacion`): sin él, o vacío, error.
function vdCampo(clave, sub) {
  const d = vdDato(clave);
  if (d === null || typeof d !== 'object' || typeof d[sub] !== 'string' || d[sub].trim() === '') throw new Error('Falta «' + clave + '.' + sub + '» (o está vacío) en los datos del comercio');
  return d[sub];
}
// Las opciones de cada pieza común que el flujo enciende por dato (`opcionesComunes`): cada una debe estar declarada y ser verdadera o falsa.
const VD_OPCIONES_DE = { botonDelCatalogo: ['soloTexto', 'sinAcortar'], intencionDeCatalogo: ['estrecha'], filtroDeRedaccion: ['montosDelCatalogo', 'unaExclamacion', 'sinCostoDeEnvio', 'promesasEnUsted', 'unEmoji', 'cobroAbierto'] };
// Las opciones de una pieza (dato `opcionesComunes`): sin ellas, o con una opción ausente o que no es booleana, error. Una opción ausente NUNCA vuelve en silencio a la conducta común.
function vdOpciones(pieza) {
  const nombres = VD_OPCIONES_DE[pieza];
  if (!Array.isArray(nombres)) throw new Error('Pieza común desconocida «' + pieza + '» en las opciones del comercio');
  const d = vdDato('opcionesComunes');
  const o = d !== null && typeof d === 'object' ? d[pieza] : undefined;
  if (o === null || typeof o !== 'object' || Array.isArray(o)) throw new Error('Faltan las opciones «' + pieza + '» en los datos del comercio');
  for (const k of nombres) if (typeof o[k] !== 'boolean') throw new Error('Falta la opción «' + pieza + '.' + k + '» (verdadera o falsa) en los datos del comercio');
  for (const k of Object.keys(o)) if (nombres.indexOf(k) < 0) throw new Error('La opción «' + pieza + '.' + k + '» no existe (las de esta pieza: ' + nombres.join(', ') + ')');
  return o;
}
function vdPlantilla(clave) { return ctPlantilla(vdDato('frases'), clave); } // frases con marcadores (dato `frases`): las completa `ctFrase` de core
function vdFrase(clave, valores) { return ctFrase(vdPlantilla(clave), valores === undefined ? {} : valores); }
function vdPrefijoDeFrase(clave) { return ctPrefijo(vdPlantilla(clave)); }
