// =============================================================================
// MÓDULO VENTA DIGITAL · TEXTO LIBRE DEL MODELO (prefijo `vx`, del armado de venta con catálogo externo) · ajustes de Silvana n.º 7, 8 y 9 (botón de Andres, 17/12/2026; agente E de E5/E6)
// =============================================================================
// Qué es: la validación del texto del modelo con el pedido VACÍO (`vxTextoLibre`) y la redacción ampliada (`vxRedaccionAmpliada`) del armado de venta con catálogo externo, sobre la pieza común `redaccion-ampliada.js` (`rx*`).
// Por qué está aquí: es lógica GENERAL del armado (no tiene datos, textos ni nombres de un cliente; los topes y las listas son DATO del comercio). El integrador de E5/E6 (18/12/2026) la subió de la carpeta del cliente
// a este módulo, tal cual, como primer paso de la reducción final (todo el armado `vx*` pasa a `modulos/venta-digital/`). Usa, como globales al CORRER, las funciones `vx*` del armado y las piezas `rx*`, `dv*`, `mt*`, `ut*`, `cb*` y `vd*`.
// Zona: MÓDULO (venta-digital). Funciones PURAS: sin `require`, red, reloj ni globales de Node; incluibles byte a byte en un nodo Code de n8n (JavaScript). Mensajes por conversación: 0 agregados, 0 quitados.
// -----------------------------------------------------------------------------
// AJUSTES DE SILVANA n.º 7, 8 y 9 (botón de Andres, 17/12/2026), sobre la pieza común `venta-digital/redaccion-ampliada.js` (`rx*`).
//   n.º 8: la redacción del modelo admite 1.200 caracteres y 14 líneas (o viñetas), importes en Bs y en ARS (cada uno contra los precios vivos de SU moneda), cifras técnicas
//          (BTU, W, pulgadas, litros, meses, horas…) y los enlaces de la lista blanca: los fijos del comercio y los del turno (grupo, mapa y catálogo, que llegan de la consola). Los topes son DATO (`redaccion['e.ampliada']`).
//   n.º 7: con el pedido VACÍO el texto del modelo SALE si pasa esa redacción, las dos redes de `vxSeguro` (NIEGA_IA y las frases prohibidas del cobro) y no inventa: ni una pieza
//          que no está en el catálogo (id inventado o una cifra de modelo que ninguna pieza tiene), ni un precio (los importes se validan contra el catálogo), ni algo agregado al pedido.
//          Además informa sin preguntar, habla de lo consultado o del catálogo y, si el código tiene coincidencias para lo pedido, nombra alguna (si no, siguen las del código).
//          Con un pedido EN CURSO nada de esto cambia (F-A del #1151: ninguna negación del modelo sale).
//          El candado del pedido NO cambia: con el pedido vacío el modelo sigue sin poder agregar piezas por su cuenta.
//   n.º 9: negar lo que el catálogo vivo NO tiene sale (y el modelo ofrece las alternativas reales); negar lo que SÍ tiene (una pieza o una categoría, con los sinónimos del comercio) es un falso negativo y no sale.
// `c.vendiblesOtroMercado` (opcional): las piezas con su precio en la OTRA moneda (el catálogo del otro mercado, ajuste n.º 6 de B; nombre unificado por el integrador); sin él, un importe en la otra moneda no se puede respaldar y el texto no sale.
// -----------------------------------------------------------------------------
function vxTopesAmpliados() { const r = vdDato('redaccion'); return rxTopes(r !== null && typeof r === 'object' ? r['e.ampliada'] : undefined); }
function vxPreciosPorMoneda(c) {
  const p = { BOB: [], ARS: [] };
  for (const v of [].concat(Array.isArray(c.vendibles) ? c.vendibles : [], Array.isArray(c.vendiblesOtroMercado) ? c.vendiblesOtroMercado : [])) if (v && Number.isSafeInteger(v.precioCentavos) && v.precioCentavos > 0 && (v.moneda === 'BOB' || v.moneda === 'ARS')) p[v.moneda].push(v.precioCentavos);
  return p;
}
function vxEnlacesDelTurno(c, topes) {
  const b = c.base !== null && typeof c.base === 'object' ? c.base : {};
  const grupo = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+$/.test(String(b.grupoEnlace || '')) ? b.grupoEnlace : '';
  const mapa = utEnlaceDeMapaValido(b.mapaTienda) ? b.mapaTienda : '';
  return rxEnlacesPermitidos(topes.enlaces, [grupo, mapa, typeof c.enlace === 'string' ? c.enlace : '']);
}
// La redacción del modelo (reemplaza a `vxRedaccion` en esta pieza): el mismo orden de siempre (limpiar, ids a nombres, datos que no se piden, pulir y el filtro común, la voz, los detectores y los importes) con los topes ampliados.
// COMPUERTA «SOLO NÚMEROS DE PRUEBA» (botón de Andres, 18/12/2026, «Solo números de prueba»): el texto libre del modelo (ajustes n.º 7, n.º 8 y n.º 2 de la nota) solo llega a los teléfonos de
// `telefonosDePrueba` del comercio (dato de «Config base»; en producción manda el valor vivo). A cualquier otro número le responde el código como en main. Lista vacía, ausente o un número
// que no está = nadie: falla cerrada. Se compara por dígitos (con o sin «+», espacios o guiones).
function vxTextoLibreHabilitado(c) {
  const digitos = (x) => String(x === undefined || x === null ? '' : x).replace(/\D/g, '');
  const lista = String((c && c.base && c.base.telefonosDePrueba) || '').split(',').map(digitos).filter((x) => x.length >= 6);
  const from = digitos(c && c.from);
  return from.length >= 6 && lista.includes(from);
}
function vxRedaccionAmpliada(texto, textoCliente, c) {
  const r = vxRedaccionDelComercio();
  const a = vxTopesAmpliados();
  const crudo = typeof texto === 'string' ? mtNombrarIds(tmLimpiar(texto).trim(), c.vendibles) : '';
  if (crudo === '' || vxPideDatoProhibido(crudo)) return '';
  // Solo sale lo que informa (método de Andres, 18/12/2026): fuera, ANTES de toda otra red, cada oración en 1.ª persona de acción, en futuro, de un tercero que actúa o donde el asistente dice quién es.
  // Atributos contra la ficha (19/12/2026): una oración que nombra un atributo que su pieza no trae (ni en el nombre ni en la ficha) se cae sola; lo demás sigue.
  const sel = vxCz.seleccion(textoCliente, c.vendibles);
  const informa = rxSinAtributosSinRespaldo(rxSinSaludoPegado(rxSoloInforma(crudo, vdDato('palabrasNoNombre'))), c.vendibles, sel && Array.isArray(sel.todas) ? sel.todas.map((x) => x.v) : [], vcNorm, [vxNombreNegocio(c.cfg), (vdDato('marcaParaNegacion') || {}).marca], (n) => vxNiegaExistencia(n));
  if (informa === '') return '';
  const enlaces = vxEnlacesDelTurno(c, a);
  const opciones = {
    maximo: a.maximo, permitirMontos: true, sinDatosDePago: true, sinAfirmarCompra: true, sinPromesasDeAviso: true, avisoRespaldado: false,
    quienPromete: ['recepcion', 'el equipo', 'una persona', 'la tienda'], textoDelCliente: textoCliente, prohibidos: [VX_PROHIBIDOS_VOZ], maxOraciones: a.maxOraciones, enlacesPermitidos: enlaces,
  };
  const pulido = rxSinAnuncioColgado(cmRedaccionConOpciones(informa, opciones, { prepararRevision: (x) => x.replace(/\bpor separado\b/gi, 'aparte').replace(r.lista.length === 0 ? /(?!)/g : new RegExp('(?:' + r.lista.join('|') + ')s?(?! (?:digital|digitales|movil|moviles|electronica|electronicas|virtual|virtuales)\\b)', 'gi'), 'pieza') }));
  if (pulido === '' || rxLineas(pulido) > a.maxLineas) return '';   // `rxSinAnuncioColgado`: un recorte del filtro común nunca deja «…, ¿cómo prefieres recibirlo:» (prueba real del 19/12/2026)
  // Mencionar un enlace no lo descarta si el enlace va en el texto y es de la lista blanca (el filtro común ya rechazó cualquier otro).
  const conEnlace = (typeof c.enlace === 'string' && c.enlace !== '') || enlaces.some((e) => pulido.indexOf(e) >= 0);
  if (dvRevisar(pulido, { conEnlace: conEnlace, norm: vcNorm }) !== '' || VX_PROHIBIDOS_VOZ.test(vcNorm(pulido))) return '';
  // Red de respaldo (compuerta 2 del #1371): si algo de lo que quedó todavía niega IMPLÍCITAMENTE ser una IA, no sale nada (pieza común `core/texto/niega-ia-implicita.js` con los DATOS del comercio).
  if (vxNiegaIaImplicita(pulido)) return '';
  if (!rxMontosValidos(pulido, vxPreciosPorMoneda(c), vcNorm, a)) return '';
  // Tercer ataque (19/12/2026): también con un pedido EN CURSO, una cifra sin respaldo («120 dólares», «27 lucas») no sale (antes solo se miraba con el pedido vacío, en `vxTextoLibre`).
  if (rxNumerosSinRespaldo(vxSinDatosDelComercio(pulido, c), c.vendibles, vcNorm, a, (n) => vxNiegaExistencia(n))) return '';
  return mtFormatearMontos(mtConPrecios(utLimitarEmojis(pulido, vxTopeEmojis(c.base)), c.vendibles), c.vendibles);
}
// Negación IMPLÍCITA de ser una IA (prohibición 4): la expresión de la marca y la firma con nombre propio, con los datos del comercio. Sin esos datos, falla en voz alta (no pasa nada sin revisar).
let VX_NIEGA_IA_IMPLICITA = null;
function vxNiegaIaImplicita(texto) {
  const marca = vdDato('marcaParaNegacion'), palabras = vdDato('palabrasNoNombre');
  if (marca === null || typeof marca !== 'object' || typeof marca.marca !== 'string' || !Array.isArray(palabras)) throw new Error('vxNiegaIaImplicita: faltan los datos «marcaParaNegacion» y «palabrasNoNombre» del comercio');
  if (VX_NIEGA_IA_IMPLICITA === null || VX_NIEGA_IA_IMPLICITA.marca !== marca.marca) VX_NIEGA_IA_IMPLICITA = { marca: marca.marca, re: ctNiegaIaImplicitaExpresion(marca.marca) };
  const n = vcNorm(texto);
  return VX_NIEGA_IA_IMPLICITA.re.test(n) || /\b(?:soy|formo|somos|formamos)\s+parte\s+del?\s+(?:equipo|personal)\b/.test(n) || ctNiegaConNombre(texto, palabras);
}
// GESTIÓN (método de Andres, 18/12/2026; la política «solo se ofrece lo que se cumple»): si una oración del modelo es una gestión por su FORMA (futuro, plazo, «voy a / déjame», un tercero que actúa,
// una 1.ª persona que actúa con alguien; `rxPrometeGestion`), la promesa SE CUMPLE: el turno pasa con recepción (aviso + botón, `no_sabe`, sin abrir la ventana de 2 h), con el pedido vacío o en curso.
// Lo que informa (`rxSoloInforma`), por TODAS las redes (`vxTextoLibre` con el pedido vacío, `vxRedaccionAmpliada` con uno en curso), sale en el mismo mensaje.
// Esta red vive aquí y no en `vxSeguro` (N2): todo texto del MODELO pasa por `vxRedaccionAmpliada`, y `vxSeguro` también recibe los textos fijos del código, que sí tienen respaldo (aviso o botón).
function vxPrometeGestion(texto) { return typeof texto === 'string' && rxPrometeGestion(texto, vdDato('palabrasNoNombre')); }
function vxUtilSinGestion(texto, textoCliente, c, vacio, propuestas) {
  if (!vxTextoLibreHabilitado(c)) return '';   // fuera de la lista de prueba no sale texto del modelo junto al pase (main)
  const resto = rxSoloInforma(texto, vdDato('palabrasNoNombre'));
  if (resto === '') return '';
  return vacio ? vxTextoLibre(resto, textoCliente, c, propuestas) : vxRedaccionAmpliada(resto, textoCliente, c);
}
// B3 (seguridad, 18/12/2026): el texto sin las apariciones LITERALES de la dirección y del horario de la tienda (datos del comercio), para buscar cifras sin respaldo en lo demás.
function vxSinDatosDelComercio(t, c) {
  let u = null;
  try { u = vxTi.ubicacion(c.base, c.respCatalogo, c.cfg); } catch (e) { u = null; }
  return u ? rxSinLiterales(t, [u.direccion, u.horario]) : t;
}
// Las piezas con su precio en cada moneda (la del catálogo y, si llega, la otra), para atar cada importe del texto a su pieza.
function vxPiezasConPrecios(c) {
  const otra = Array.isArray(c.vendiblesOtroMercado) ? c.vendiblesOtroMercado : [];
  return (Array.isArray(c.vendibles) ? c.vendibles : []).map((v) => {
    const precios = {};
    if (v.moneda === 'BOB' || v.moneda === 'ARS') precios[v.moneda] = v.precioCentavos;
    for (const o of otra) if (o && o.id === v.id && (o.moneda === 'BOB' || o.moneda === 'ARS')) precios[o.moneda] = o.precioCentavos;
    return { nombre: v.nombre, precios: precios };
  });
}
// n.º 9: ¿el texto niega algo que el catálogo vivo SÍ tiene?
function vxNiegaLoQueHay(texto, c) {
  return rxNiegaLoQueHay(texto, c.vendibles, { norm: vcNorm, niega: (n) => vxNiegaExistencia(n), sinonimos: vdDato('catalogoExterno').sinonimos, unidades: vxTopesAmpliados().unidades });
}
// n.º 7: el texto del modelo con el pedido VACÍO y sin cambio, o '' si no puede salir (entonces responde el código, como antes).
function vxTextoLibre(texto, textoCliente, c, propuestas) {
  if (!vxTextoLibreHabilitado(c)) return '';   // fuera de la lista de prueba: responde el código (main)
  if (typeof texto !== 'string' || texto.trim() === '') return '';
  // Una línea que no es una pieza vendible es una pieza inventada: su texto no sale.
  if (Array.isArray(propuestas) && propuestas.some((l) => !l || typeof l !== 'object' || typeof l.id !== 'string' || !c.vendibles.some((v) => v.id === l.id))) return '';
  const t0 = vxRedaccionAmpliada(texto, textoCliente, c);
  if (t0 === '') return '';
  // Haiku (18/12/2026): sin las oraciones que preguntan o invitan a contestar, en vez de descartar toda la respuesta. Lo que queda pasa por TODAS las redes de abajo; si no queda nada, responde el código.
  const t = rxSinPreguntas(t0, vcNorm);
  if (t === '') return '';
  // Las dos redes de `vxSeguro`: si cayera en cualquiera, `vxSeguro` lo cambiaría por el saludo mínimo; aquí, entonces, responde el código.
  const u = c.base && c.base.tratamiento === 'usted' ? utAUsted(t) : t;
  if (NIEGA_IA_NORMALIZADO.test(vcNorm(u)) || CB_PROHIBIDAS.test(cbCanon(u))) return '';
  if (vxAfirmaAgregado(t, false) || vxDaPorHecho(t) || vxMencionaPedidoSinHecho(t, [], c.vendibles) || vxNiegaCatalogo(t) || vxModeloNoSabe(t, textoCliente)) return '';
  if (rxNumerosSinRespaldo(vxSinDatosDelComercio(t, c), c.vendibles, vcNorm, vxTopesAmpliados(), (n) => vxNiegaExistencia(n))) return '';
  if (vxNiegaExistencia(t) && vxNiegaLoQueHay(t, c)) return '';
  // Lo que el flujo cumple (política del 21/09 y decisión del 28/11): el texto libre informa; no pregunta (una pregunta del modelo invita a una respuesta que el código no
  // atiende, «¿desea que la agregue?»), no da por hecha ninguna acción sobre el pedido, habla de lo que el cliente preguntó o del catálogo y, si el código tiene coincidencias
  // para lo pedido, nombra alguna de ellas, ninguna otra pieza (salvo como alternativa a lo que niega, n.º 9), y dice algo más que sus nombres y precios (si no, salen las del código, en viñetas, con su pregunta).
  if (/[¿?]/.test(t) || rxAfirmaAccion(t, vcNorm) || !rxAnclado(t, textoCliente, c.vendibles, vcNorm)) return '';
  // Cada importe, con la pieza que nombra: un precio verdadero pegado a otra pieza («precios cruzados») tampoco sale.
  if (rxPreciosCruzados(mtNombrarIds(tmLimpiar(texto), c.vendibles), vxPiezasConPrecios(c))) return '';   // sobre lo que ESCRIBIÓ el modelo, antes de que el código complete precios
  const sel = vxCz.seleccion(textoCliente, c.vendibles);
  const coinciden = sel && Array.isArray(sel.todas) ? sel.todas.map((x) => x.v) : [];
  if (coinciden.length > 0 && (!(rxNombraAlguna(t, coinciden, vcNorm) || rxNombraPorPalabraPropia(t, coinciden, c.vendibles.filter((v) => coinciden.indexOf(v) < 0), vcNorm)) || (!vxNiegaExistencia(t) && rxNombraOtras(t, coinciden, c.vendibles, vcNorm)) || !rxAgregaInformacion(t, coinciden, vcNorm))) return '';
  return t;
}
