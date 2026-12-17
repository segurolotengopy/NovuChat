// =============================================================================
// COMPLEMENTO DEL CATÁLOGO EXTERNO (prefijo `cx` / `CX_`): la lectura de la respuesta, los agotados, el enlace del catálogo y el tope de las alertas
// =============================================================================
// ZONA: módulo `venta-digital`. Es un COMPLEMENTO de `catalogo-externo.js` (que no se edita: lo embeben los flujos que ya lo usan): aquí vive lo que un comercio con catálogo externo necesita además de `ceVendibles`.
//
// Va DESPUÉS de `catalogo-externo.js` (usa `ceVendibles`, `ceObjeto` y `CE_TEXTO_PELIGROSO`), de `carrito.js` (usa `vcNorm` y `vcLimpiar`) y de `catalogo-web/boton-del-catalogo.js` (usa `cwUrlValida`). Todo lo demás entra por parámetro.
//
// DATOS QUE LEE (todos por parámetro; esta pieza no lee ningún nodo ni ningún dato por su cuenta):
//   - la respuesta de un nodo HTTP de n8n (`{ statusCode, body }`);
//   - `hostsFoto`: los dominios de foto aceptados (texto separado por comas, punto y coma o espacios, o un arreglo), del dato del comercio;
//   - `enlacesAjenos`: arreglo de fragmentos de dirección que NUNCA se ofrecen como enlace del catálogo (dato `catalogoExterno.enlacesAjenos` del tenant);
//   - `claveFicha`: la clave de la ficha del flujo; la de las alertas es esa más «Alertas»;
//   - `causas`: el dato `alertasCatalogo` del comercio (causa -> texto), que fija qué causas se anotan.
//
// El reloj entra siempre por parámetro (`ahoraMs`); aquí no hay red, `require`, `Date` ni `Math.random`. Un dato que falta o llega con otra forma es un ERROR EN VOZ ALTA (excepto lo que viene de un tercero: su respuesta HTTP nunca lanza, pasa o no se vende).
// Costo: 0 mensajes por conversación (no envía nada). Sin texto ni nombre de cliente: lo que cambia por comercio es dato.

const CX_VENTANA_ALERTA_MS = 6 * 60 * 60 * 1000;   // a lo más un aviso por causa cada 6 h (global, no por teléfono)
const CX_SUFIJO_ALERTAS = 'Alertas';

// La respuesta de un nodo HTTP de n8n (`{ statusCode, body }`, con el cuerpo ya objeto o aún texto) a la forma `{ status, body }` que lee `ceVendibles`.
function cxRespuestaHttp(resp) {
  const r = ceObjeto(resp) ? resp : {};
  let body = r.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = undefined; } }
  const status = Number(r.statusCode !== undefined ? r.statusCode : r.status);
  return { status: Number.isFinite(status) ? status : undefined, body: body };
}

// Los dominios de foto aceptados: un texto «a.com, b.com» o un arreglo; un marcador `REEMPLAZAR_*` no cuenta. Cualquier otra forma, ninguno (sin lista no hay fotos).
function cxHostsDeFoto(hostsFoto) {
  const lista = typeof hostsFoto === 'string' ? hostsFoto.split(/[,;\s]+/) : (Array.isArray(hostsFoto) ? hostsFoto : []);
  return lista.filter((h) => typeof h === 'string' && h !== '' && !/^REEMPLAZAR_/.test(h));
}

// Lo que se puede vender HOY: la respuesta del catálogo leída y filtrada por `ceVendibles` (precio exacto del servidor, `disponible`, `stock`, cotización `vigente`). Devuelve el resultado completo de `ceVendibles`:
// { ok: true, vendibles, ... } o { ok: false, pase: true, motivo, alerta }. Un catálogo que no se pudo leer NUNCA se improvisa: el turno pasa con un vendedor.
function cxCatalogo(resp, ahoraMs, hostsFoto, mercado) {
  return ceVendibles(cxRespuestaHttp(resp), { mercado: mercado, ahoraMs: ahoraMs, hostsFoto: cxHostsDeFoto(hostsFoto) });
}

// Las piezas que el catálogo SÍ tiene pero hoy no se pueden vender (`disponible: false` o stock 0). Solo sirven para decir «está agotado»: NUNCA entran a un pedido, a una lista ni a un precio.
// Salen de la misma respuesta que ya lee `cxCatalogo` (sin otra llamada); lo que no está ahí, o ya es vendible, no cuenta. Se guardan solo `id`, `nombre` (limpio, sin comillas) y `area`; un texto peligroso se descarta.
function cxAgotados(resp, vendibles) {
  const r = cxRespuestaHttp(resp);
  const items = r.status === 200 && ceObjeto(r.body) && Array.isArray(r.body.items) ? r.body.items.slice(0, 1000) : [];
  const vend = new Set((Array.isArray(vendibles) ? vendibles : []).map((v) => v.id));
  const salida = [];
  for (const it of items) {
    if (!ceObjeto(it) || typeof it.id !== 'string' || vend.has(it.id) || !(it.disponible === false || it.stock === 0)) continue;
    const nombre = vcLimpiar(typeof it.nombre === 'string' ? it.nombre : '', 80).replace(/["«»]/g, '').trim();
    const area = vcLimpiar(typeof it.area === 'string' ? it.area : '', 60);
    if (nombre === '' || CE_TEXTO_PELIGROSO.test(vcNorm(nombre + ' ' + area))) continue;
    salida.push({ id: it.id, nombre: nombre, area: area });
  }
  return salida;
}

// El enlace del catálogo: el DATO del comercio (`enlaceDato`, https validado por `cwUrlValida`) y, de respaldo, el `catalogoWeb.enlace` que manda la consola para esta conversación (`panel`, con `catalogoWeb.activo === true`).
// Una dirección que contiene alguno de `enlacesAjenos` (sin distinguir mayúsculas) no se ofrece nunca. `enlacesAjenos` debe ser un arreglo de textos no vacíos (puede ir vacío); otra forma es un error en voz alta.
function cxEnlaceCatalogo(enlaceDato, panel, enlacesAjenos) {
  if (!Array.isArray(enlacesAjenos) || enlacesAjenos.some((a) => typeof a !== 'string' || a.trim() === '')) throw new Error('cxEnlaceCatalogo: «enlacesAjenos» debe ser un arreglo de textos no vacíos');
  const ajenos = enlacesAjenos.map((a) => a.trim().toLowerCase());
  const url = (v) => { const u = cwUrlValida(v); const m = u.toLowerCase(); return u !== '' && !ajenos.some((a) => m.indexOf(a) >= 0) ? u : ''; };
  const dato = url(enlaceDato);
  if (dato !== '') return dato;
  const w = panel && panel.ok && ceObjeto(panel.cuerpo) && ceObjeto(panel.cuerpo.catalogoWeb) ? panel.cuerpo.catalogoWeb : null;
  return w && w.activo === true ? url(w.enlace) : '';
}

// La clave hermana del mapa de fichas donde se guardan las alertas (la de la ficha más «Alertas»).
function cxClaveAlertas(claveFicha) {
  if (typeof claveFicha !== 'string' || claveFicha.trim() === '') throw new Error('cxClaveAlertas: falta la clave de la ficha');
  return claveFicha + CX_SUFIJO_ALERTAS;
}

// Las causas conocidas de un defecto del catálogo (dato `alertasCatalogo`): un objeto no vacío con un texto no vacío por causa. Sin eso, error en voz alta.
function cxCausas(causas) {
  if (causas === null || typeof causas !== 'object' || Array.isArray(causas) || Object.keys(causas).length === 0 || Object.keys(causas).some((k) => typeof causas[k] !== 'string' || causas[k].trim() === '')) throw new Error('Falta el dato «alertasCatalogo» (causa y texto, ninguno vacío)');
  return causas;
}

// Lee solo las causas conocidas con una marca válida (entero seguro mayor que cero) de la clave hermana; no toca el mapa de fichas.
function cxAlertasDe(sd, claveFicha, causas) {
  const conocidas = cxCausas(causas);
  const o = sd && typeof sd === 'object' ? sd[cxClaveAlertas(claveFicha)] : null;
  const r = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return r;
  for (const k of Object.keys(conocidas)) {
    if (Object.prototype.hasOwnProperty.call(o, k) && Number.isSafeInteger(o[k]) && o[k] > 0) r[k] = o[k];
  }
  return r;
}

// ¿Se puede avisar de esta causa ahora? No si es desconocida, ni si ya se avisó hace menos de 6 h (un reloj atrasado respecto de la marca cuenta como libre: nunca se queda mudo para siempre).
function cxAlertaLibre(alertas, motivo, ahoraMs, causas) {
  if (typeof motivo !== 'string' || !Object.prototype.hasOwnProperty.call(cxCausas(causas), motivo)) return false;
  const u = alertas && typeof alertas === 'object' ? alertas[motivo] : 0;
  return !(u > 0 && ahoraMs - u >= 0 && ahoraMs - u < CX_VENTANA_ALERTA_MS);
}

// Anota que se avisó de la causa en `ahoraMs`: escribe la clave hermana (conserva las otras causas) y no toca el mapa de fichas. Una causa desconocida o una hora inválida no anota nada.
function cxAnotarAlerta(sd, claveFicha, motivo, ahoraMs, causas) {
  const conocidas = cxCausas(causas);
  if (!sd || typeof sd !== 'object' || typeof motivo !== 'string' || !Object.prototype.hasOwnProperty.call(conocidas, motivo) || !Number.isSafeInteger(ahoraMs) || ahoraMs <= 0) return;
  sd[cxClaveAlertas(claveFicha)] = Object.assign(cxAlertasDe(sd, claveFicha, causas), { [motivo]: ahoraMs });
}
