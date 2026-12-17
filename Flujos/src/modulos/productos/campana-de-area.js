// =============================================================================
// CAMPANA DE AREA (prefijo `ka`): la respuesta de una campaña sobre una categoría y una marca, PURAS
// =============================================================================
// Se pega DESPUES de `lista-de-catalogo.js` (usa `lcValidos` y `lcSlugCategoria`) y DELANTE del código de un nodo
// Code: el nodo Code de n8n no tiene módulos. No lee la configuración, no llama a la red y no conoce a ningún
// cliente: la marca, la categoría (area), la guía y la línea de entrega son DATOS del comercio. Sin `require`,
// `URL`, `Buffer` ni `crypto`. Funciones globales sin `export`.
//
// El precio SIEMPRE sale de `precioCentavos`, formateado por `monto(centavos)` (lo pasa el llamador, en la moneda
// del país). Un modelo sin precio o con `disponible === false` nunca se lista.

// Sin tildes, en minúsculas y con palabras separadas por un espacio (misma regla que la entrada de la campaña).
function kaPalabras(t) {
  return String(t === undefined || t === null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
// ¿Este mensaje es la campaña? `campana` = { id, texto, por } de la entrada (null si no hay). Llegue por anuncio o por texto,
// `campana.texto` es el texto CONFIGURADO de la campaña reconocida: se compara siempre, para que otra campaña del comercio no dispare esta.
function kaEsLaCampana(campana, textoDato) {
  if (!campana || typeof campana !== 'object') return false;
  var a = kaPalabras(campana.texto);
  return a !== '' && a === kaPalabras(textoDato);
}
// Los modelos vendibles de la categoría `area` cuyo nombre contiene la `marca` como palabra entera.
function kaModelos(vendibles, area, marca) {
  var slug = lcSlugCategoria(String(area === undefined || area === null ? '' : area).split(' · ')[0]);
  var m = kaPalabras(marca);
  if (!m) return [];
  return lcValidos(vendibles).filter(function (v) {
    if (v.slug !== slug) return false;
    return (' ' + kaPalabras(v.nombre) + ' ').indexOf(' ' + m + ' ') >= 0;
  });
}
// «a | b | c» → ['a','b','c'] (sin partes vacías).
function kaGuia(dato) {
  var s = String(dato === undefined || dato === null ? '' : dato);
  return s.split(' | ').map(function (p) { return p.replace(/\s+/g, ' ').trim(); }).filter(function (p) { return p !== ''; });
}
// El texto: modelos con su precio, la guía (si hay) y la línea de entrega (si hay). `usted` se recibe por contrato
// con los demás textos del flujo; esta pieza no agrega frases propias y por eso no cambia con él.
function kaTexto(o) {
  var datos = o && typeof o === 'object' ? o : {};
  var monto = typeof datos.monto === 'function' ? datos.monto : String;
  var modelos = Array.isArray(datos.modelos) ? datos.modelos : [];
  var bloques = [];
  if (modelos.length) {
    bloques.push(modelos.map(function (v) {
      return '• ' + v.nombre + ' — ' + String(monto(v.centavos));
    }).join('\n'));
  }
  var guia = Array.isArray(datos.guia) ? datos.guia : kaGuia(datos.guia);
  if (guia.length) bloques.push(guia.map(function (p) { return '• ' + p; }).join('\n'));
  var entrega = String(datos.entrega === undefined || datos.entrega === null ? '' : datos.entrega).replace(/\s+/g, ' ').trim();
  if (entrega) bloques.push(entrega);
  return bloques.join('\n\n');
}
