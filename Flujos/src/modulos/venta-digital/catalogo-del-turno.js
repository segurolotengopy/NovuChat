// =============================================================================
// MÓDULO VENTA DIGITAL · EL CATÁLOGO QUE RECIBE EL MODELO EN EL TURNO (prefijo `vx`, del armado de venta con catálogo externo)
// =============================================================================
// Orden de Andres del 19/12/2026 («Mientras hay las pruebas sigue mejorando la calidad de las respuestas»). Solo para los teléfonos de PRUEBA (`vxTextoLibreHabilitado`, compuerta del 19/12/2026,
// que aquí solo se LEE): a cualquier otro número el contexto del turno lleva el catálogo compacto de siempre (`kxCatalogoCompacto`), byte a byte el de main.
//
// Qué agrega al catálogo vivo compacto (ajuste n.º 6 de Silvana):
//   1. LAS PIEZAS AGOTADAS: el catálogo de la tienda trae piezas que hoy no se venden (stock 0 o `disponible: false`); el modelo no las veía y no podía contestar por ellas (caso 12 de la batería de Silvana:
//      el único televisor de 32" sin stock). Van en un bloque APARTE, solo con nombre y categoría: sin id (no entran a un pedido) y sin precio (no tienen uno vigente). Salen de `cxAgotados`, la misma respuesta.
//   2. UN TOPE DE TAMAÑO (`VX_TOPE_CATALOGO_DEL_TURNO` caracteres por bloque): si el catálogo no cabe, primero van las piezas que el cliente nombra (`vxCz.idsCoincidencias`, con las pulgadas de
//      `productos/coincidencias.js`) y lo que no cabe se cuenta en una línea (frase `b.catalogoRecortado`). Nunca se pierde una pieza que coincide.
//   3. EL PRECIO EN PESOS para un cliente de Bolivia que lo pide («en pesos», «ARS»): la nota le dice al modelo que use SOLO la columna ARS de la lista del otro mercado (`c.vendiblesOtroMercado`) o,
//      si no llegó, que dé el precio en Bs y nunca convierta. El código ya valida cada importe ARS contra esa lista (`vxPreciosPorMoneda`, `rxMontosValidos`, `rxPreciosCruzados`).
// Zona: MÓDULO (venta-digital). Funciones PURAS (sin `require`, red ni reloj): usa como globales al CORRER `kxCatalogoCompacto`, `cxAgotados`, `vcNorm`, `vcLimpiar`, `vxCz` y `vxTextoLibreHabilitado`.
// Los textos son DATO del comercio (frases `b.*`, entran por `f2`). Mensajes por conversación: 0 agregados, 0 quitados (solo cambia lo que lee el modelo).
const VX_TOPE_CATALOGO_DEL_TURNO = 16000;
// ¿El cliente pide el precio en pesos argentinos? («en pesos», «en peso o dólar», «ARS», «pesos argentinos»). «El peso del parlante» habla de cuánto pesa: no cuenta.
function vxPidePesos(texto) { return /\b(?:pesos|ars|en peso|peso argentino)\b/.test(vcNorm(texto)); }
// Las líneas que caben en `tope` caracteres, con las de `primero` (por su id, la parte antes del primer «|») delante. Devuelve { lineas, fuera }.
function vxLineasConTope(lineas, primero, tope) {
  const ids = new Set(primero);
  const orden = lineas.filter((l) => ids.has(l.split('|')[0])).concat(lineas.filter((l) => !ids.has(l.split('|')[0])));
  const dentro = [];
  let largo = 0;
  for (const l of orden) { if (largo + l.length + 1 > tope && dentro.length > 0) break; dentro.push(l); largo += l.length + 1; }
  return { lineas: dentro, fuera: orden.length - dentro.length };
}
// El bloque del catálogo del turno. `c` = el contexto del turno (vendibles, respCatalogo, plan.textoCliente, mercado, from, base); `otros` = las piezas del otro mercado; `f2(clave, valores)` = las frases
// del comercio; `d` = las opciones de `kxCatalogoCompacto` (sinStock, sinCategoria, monedaPorOmision).
function vxCatalogoDelTurno(c, otros, f2, d) {
  const compacto = kxCatalogoCompacto(c.vendibles, otros, d);
  if (!vxTextoLibreHabilitado(c)) return compacto;   // fuera de la lista de prueba: el de main
  const texto = String((c.plan && c.plan.textoCliente) || '');
  const vivo = vxLineasConTope(compacto === '' ? [] : compacto.split('\n'), vxCz.idsCoincidencias(texto, c.vendibles), VX_TOPE_CATALOGO_DEL_TURNO);
  const vistos = new Set();
  const agotados = cxAgotados(c.respCatalogo, c.vendibles).map((a) => vcLimpiar(String(a.nombre).replace(/\|/g, ' '), 80) + '|' + (vcLimpiar(String(a.area || '').replace(/\|/g, ' '), 60) || d.sinCategoria))
    .filter((l) => !vistos.has(l) && Boolean(vistos.add(l)));
  const ag = vxLineasConTope(agotados, [], VX_TOPE_CATALOGO_DEL_TURNO);
  const recorte = (n) => (n > 0 ? '\n' + f2('b.catalogoRecortado', { CANTIDAD: n }) : '');
  const pesos = c.mercado !== 'AR' && vxPidePesos(texto) ? '\n\n' + f2(Array.isArray(otros) && otros.length > 0 ? 'b.promptPesosConLista' : 'b.promptPesosSinLista') : '';
  return vivo.lineas.join('\n') + recorte(vivo.fuera) + (ag.lineas.length > 0 ? '\n\n' + f2('b.catalogoAgotados') + '\n' + ag.lineas.join('\n') + recorte(ag.fuera) : '') + pesos;
}
