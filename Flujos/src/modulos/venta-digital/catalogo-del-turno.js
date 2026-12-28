// =============================================================================
// MÓDULO VENTA DIGITAL · EL CATÁLOGO QUE RECIBE EL MODELO EN EL TURNO (prefijo `vx`, del armado de venta con catálogo externo)
// =============================================================================
// Orden de Andres del 19/12/2026 («Mientras hay las pruebas sigue mejorando la calidad de las respuestas»). Solo para los teléfonos de PRUEBA (`vxTextoLibreHabilitado`, compuerta del 19/12/2026,
// que aquí solo se LEE): a cualquier otro número el contexto del turno lleva el catálogo compacto de siempre (`kxCatalogoCompacto`), byte a byte.
//
// Qué agrega al catálogo vivo compacto (pieza `kx*`, que ya trae las piezas agotadas con stock 0):
//   UN TOPE DE TAMAÑO (`recorteDelTurno.topeCaracteres`, dato del comercio): si el catálogo no cabe, primero van las piezas que el cliente nombra (`vxCz.idsCoincidencias`, con las pulgadas de
//   `productos/coincidencias.js`) y lo que no cabe se cuenta en una línea (texto `recorteDelTurno.texto`). Nunca se pierde una pieza que coincide.
// Zona: MÓDULO (venta-digital). Funciones PURAS (sin `require`, red ni reloj): usa como globales al CORRER `kxCatalogoCompacto`, `vdDato`, `vxCz` y `vxTextoLibreHabilitado`.
// Mensajes por conversación: 0 agregados, 0 quitados (solo cambia lo que lee el modelo).
// El tope y el texto de la línea de recorte son DATO del comercio (`catalogoExterno.recorteDelTurno` = { topeCaracteres, texto con {CANTIDAD} }); sin el dato, el catálogo va entero (nada se recorta).
function vxRecorteDelTurno() {
  try {
    const r = vdDato('catalogoExterno').recorteDelTurno;
    return r !== null && typeof r === 'object' && Number.isSafeInteger(r.topeCaracteres) && r.topeCaracteres > 0 && typeof r.texto === 'string' && r.texto !== '' ? r : null;
  } catch (e) { return null; }
}
// Las líneas que caben en `tope` caracteres, con las de `primero` (por su id, la parte antes del primer «|») delante. Devuelve { lineas, fuera }.
function vxLineasConTope(lineas, primero, tope) {
  const ids = new Set(primero);
  const orden = lineas.filter((l) => ids.has(l.split('|')[0])).concat(lineas.filter((l) => !ids.has(l.split('|')[0])));
  const dentro = [];
  let largo = 0;
  for (const l of orden) { if (largo + l.length + 1 > tope && dentro.length > 0) break; dentro.push(l); largo += l.length + 1; }
  return { lineas: dentro, fuera: orden.length - dentro.length };
}
// El bloque del catálogo del turno. `c` = el contexto del turno (vendibles, plan.textoCliente, from, base); `otros` = las piezas del otro mercado; `d` = las opciones de `kxCatalogoCompacto` (sinStock, sinCategoria, monedaPorOmision); `agotados` = las piezas agotadas (`cxAgotados`).
function vxCatalogoDelTurno(c, otros, d, agotados) {
  const compacto = kxCatalogoCompacto(c.vendibles, otros, d, agotados);
  const recorte = vxRecorteDelTurno();
  if (recorte === null || !vxTextoLibreHabilitado(c)) return compacto;   // fuera de la lista de prueba (o sin el dato): el de siempre
  if (compacto.length <= recorte.topeCaracteres) return compacto;   // si cabe, el de siempre, en su orden (medición del 20/12/2026: reordenar sin necesidad cambiaba lo que el modelo ofrece)
  const texto = String((c.plan && c.plan.textoCliente) || '');
  const vivo = vxLineasConTope(compacto === '' ? [] : compacto.split('\n'), vxCz.idsCoincidencias(texto, c.vendibles), recorte.topeCaracteres);
  return vivo.lineas.join('\n') + (vivo.fuera > 0 ? '\n' + recorte.texto.split('{CANTIDAD}').join(String(vivo.fuera)) : '');
}
