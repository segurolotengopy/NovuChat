// =============================================================================
// MÓDULO VENTA DIGITAL · ATRIBUTOS CONTRA LA FICHA (prefijo `rx`, pieza hermana de `redaccion-ampliada.js`)
// =============================================================================
// Un atributo técnico nombrado en una oración del modelo (Wi-Fi, Smart, 4K, HD, Inverter, frío y calor, Bluetooth…) tiene que estar en el nombre o en la ficha de la pieza de la que habla;
// si no, cae esa oración, no la respuesta (`rxSinAtributosSinRespaldo(texto, vendibles, coinciden, norm, propios, niega)`). Los atributos son del idioma técnico, no de un comercio: los nombres
// del comercio llegan por `propios`. Se incluye DESPUÉS de `redaccion-ampliada.js` (usa `rxPalabras`, `rxPartes`, `rxLineasUnidas`, `rxPliegue`, `rxSinAnuncioColgado`, `RX_RELLENO` y `RX_RE_ACCION`).
// Zona: MÓDULO (venta-digital). Funciones PURAS. Mensajes por conversación: 0 agregados, 0 quitados.
// ATRIBUTOS CONTRA LA FICHA (Andres por la Principal, 19/12/2026; caso real «trae Wi-Fi y aplicaciones, resolución HD» de un televisor que su ficha no respalda): un atributo
// nombrado (Wi-Fi, Smart / aplicaciones, 4K, Full HD, HD, HDR, Inverter, frío y calor, solo frío, Bluetooth) tiene que estar en el NOMBRE o en la FICHA (`descripcion`) de la pieza de la que
// habla la oración. Si no está, se cae ESA oración, no la respuesta entera. La pieza de la oración: la que nombra entera (o por una palabra propia); si no nombra ninguna, las que nombra
// el texto; si tampoco, las que coinciden con lo que pidió el cliente; si tampoco, las de la categoría que nombra; y si no, todo el catálogo. Los atributos son del idioma técnico, no de un comercio.
// Cada atributo: [cómo se nombra en la oración, qué lo respalda en la ficha] (un «HD» lo respalda una ficha «Full HD» o «Ultra HD»; un «Full HD», solo una con «Full HD» o «1080»).
const RX_ATRIBUTOS = [
  [/\bwi ?fi\b/, /\bwi ?fi\b/],
  [/\bsmart\b|\baplicacion(?:es)?\b|\bapps?\b|\bnetflix\b|\byoutube\b|\bandroid\b|\bgoogle tv\b|\bwebos\b|\btizen\b/, /\bsmart\b|\bandroid\b|\bgoogle tv\b|\bwebos\b|\btizen\b|\baplicacion(?:es)?\b|\bapps?\b/],
  [/\b4k\b|\buhd\b|\bultra hd\b/, /\b4k\b|\buhd\b|\bultra hd\b/],
  [/\bfull hd\b|\bfhd\b|\b1080p?\b/, /\bfull hd\b|\bfhd\b|\b1080p?\b/],
  [/(?<!full |ultra )\bhd\b|\b720p?\b/, /\bhd\b|\bfhd\b|\buhd\b|\b4k\b|\b720p?\b|\b1080p?\b/],
  [/\bhdr\d*\b/, /\bhdr\d*\b/],
  [/\binverter\b/, /\binverter\b/],
  [/\bfrio (?:y |e )?calor\b|\bcalor (?:y )?frio\b|\bcalefaccion\b|\bbomba de calor\b/, /\bfrio (?:y |e )?calor\b|\bcalor (?:y )?frio\b|\bcalefaccion\b|\bbomba de calor\b|\bf c\b/],
  [/\bsolo frio\b/, /\bsolo frio\b/],
  [/\bbluetooth\b/, /\bbluetooth\b/],
];
// Las piezas de las que habla una oración: las que nombra enteras, o por dos palabras de su nombre que no son comunes («LG NanoCell 55"»), o por una palabra que solo su nombre
// lleva («el Nanocell»). Una palabra es común si la llevan 3 o más piezas («televisor», «pulgadas», «4K»). Cuentan las cifras y las marcas cortas («32», «TCL»).
function rxPiezasDeLaOracion(o, lista, norm) {
  const t = new Set();
  for (const w of norm(o).split(' ')) { t.add(w); if (/s$/.test(w)) t.add(w.slice(0, -1)); }
  const nombres = lista.map((v) => [...new Set(norm(v.nombre).split(' ').filter((w) => w.length >= 2 && !RX_RELLENO.has(w)))]);
  const cuantas = new Map();
  for (const n of nombres) for (const w of n) cuantas.set(w, (cuantas.get(w) || 0) + 1);
  const esta = (w) => t.has(w) || t.has(w.replace(/s$/, ''));
  return lista.filter((v, k) => {
    const n = nombres[k];
    if (n.length > 0 && n.every(esta)) return true;
    const propias = n.filter((w) => esta(w) && (cuantas.get(w) || 0) < 3 && !RX_ATRIBUTOS.some(([re]) => re.test(w)));   // un atributo («4K», «Smart») no señala la pieza: es lo que se mide
    return propias.length >= 2 || propias.some((w) => cuantas.get(w) === 1 && /\p{L}{4,}/u.test(w));
  });
}
function rxSinAtributosSinRespaldo(texto, vendibles, coinciden, norm, propios, niega) {
  // `niega`: una oración que NIEGA la existencia («El TCL 18.000 BTU Inverter está agotado») nombra una pieza que no está a la venta: no afirma un atributo (caso de un cliente que preguntó por un aire agotado).
  // `propios`: nombres del comercio («Casa Smart …»): su «Smart» no es un atributo de ninguna pieza.
  const sinPropios = (x) => (Array.isArray(propios) ? propios : []).reduce((acc, p) => (typeof p === 'string' && norm(p) !== '' ? (' ' + acc + ' ').split(' ' + norm(p) + ' ').join(' ').trim() : acc), norm(x));
  const lista = (Array.isArray(vendibles) ? vendibles : []).filter((v) => v && typeof v === 'object' && typeof v.nombre === 'string');
  const ficha = (v) => norm(v.nombre + ' ' + (typeof v.descripcion === 'string' ? v.descripcion : ''));
  const delTexto = rxPiezasDeLaOracion(texto, lista, norm);
  const deCategoria = lista.filter((v) => [...rxPalabras(v.area, norm)].some((w) => rxPalabras(texto, norm).has(w)));
  const base = delTexto.length > 0 ? delTexto : (Array.isArray(coinciden) && coinciden.length > 0 ? coinciden : (deCategoria.length > 0 ? deCategoria : lista));
  const cuantasCifra = new Map();
  for (const v of lista) for (const w of new Set(norm(v.nombre).split(' '))) if (/^\d+$/.test(w)) cuantasCifra.set(w, (cuantasCifra.get(w) || 0) + 1);
  const sinRespaldo = (o) => {
    const n = sinPropios(o);
    if (!RX_ATRIBUTOS.some(([re]) => re.test(n)) || /\bagotad|\bsin (?:stock|existencias)\b/.test(norm(o)) || (typeof niega === 'function' && niega(norm(o)))) return false;
    const propias = rxPiezasDeLaOracion(o, lista, norm);
    // Con varias piezas en la oración, también cuenta la que la oración nombra por la CIFRA de su modelo («…, o en Inverter el TCL 12.000 BTU»: el 12 es del TCL 12.000 Inverter).
    const cifras = new Set(n.split(' ').filter((w) => /^\d+$/.test(w)));
    const porCifra = propias.length > 0 ? lista.filter((v) => norm(v.nombre).split(' ').some((w) => /^\d+$/.test(w) && cifras.has(w) && (cuantasCifra.get(w) || 0) < 3)) : [];
    const piezas = propias.length > 0 ? [...propias, ...porCifra] : base;
    return RX_ATRIBUTOS.some(([re, respalda]) => re.test(n) && !piezas.some((v) => respalda.test(ficha(v))));
  };
  const lineas = rxLineasUnidas(texto).map((l) => {
    const partes = rxPartes(l);
    const quedan = partes.filter((o) => !sinRespaldo(o));
    if (quedan.length === partes.length) return l;
    const r = quedan.join(' ').trim();
    return /[a-z0-9]/i.test(rxPliegue(r)) ? r : '';
  });
  return rxSinAnuncioColgado(lineas.join('\n').replace(/\n{3,}/g, '\n\n').trim());
}
// El saludo («Hola,») delante de una oración de ACCIÓN afirmada («Hola, quedó apartado a tu nombre.»): esa oración se va ENTERA, aunque quede sola. Sin esto, al caerse otra oración por un atributo sin respaldo
// quedaría sola con el saludo y el pulido común, que solo la quita si hay otra oración después, la dejaría salir sin el «Hola,» (revisión del #1376, pedido en curso). Va después de `rxSinSaludoPegado`.
function rxSinSaludoDeAccion(texto) {
  const s = String(texto === undefined || texto === null ? '' : texto);
  const m = /^\s*[¡!]?\s*(?:hola|buen[oa]s?(?:\s+(?:d[ií]as|tardes|noches))?)\s*,\s*/iu.exec(s);
  if (m && RX_RE_ACCION.test(rxPliegue(s.slice(m[0].length).split(/[.!?\n]/)[0]).toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim())) return s.slice(m[0].length).replace(/^[^.!?\n]*[.!?]*\s*/, '');
  return s;
}
