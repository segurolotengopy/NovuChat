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
//   Respuesta en el cierre (botón de Andres, 21/12/2026, «Responde y vuelve a pedir»): `vxRespuestaEnElCierre` da la parte informativa del texto del modelo que va ANTES del paso pendiente que escribe el código (sin preguntas ni afirmaciones de datos o del pedido).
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
// `textoLibreParaTodos` (dato de «Config base», orden de Andres del 19/12/2026: «Cambiamos a Haiku porque es mejor para responder a los clientes»): en `true` rige el MÉTODO DEL TEXTO LIBRE (`vxRedaccionLibre`) para TODO número.
// Apagado (`false`, otro valor o ausente) manda la compuerta de abajo y el texto libre de los números de prueba es el de siempre; un número fuera de la lista da la salida de main. Se apaga republicando el dato, sin tocar código.
function vxMetodoLibre(c) {
  const flag = c && c.base ? c.base.textoLibreParaTodos : undefined;
  return flag === true || (typeof flag === 'string' && flag.trim().toLowerCase() === 'true');
}
function vxTextoLibreHabilitado(c) {
  if (vxMetodoLibre(c)) return true;
  const digitos = (x) => String(x === undefined || x === null ? '' : x).replace(/\D/g, '');
  const lista = String((c && c.base && c.base.telefonosDePrueba) || '').split(',').map(digitos).filter((x) => x.length >= 6);
  const from = digitos(c && c.from);
  return from.length >= 6 && lista.includes(from);
}
function vxRedaccionAmpliada(texto, textoCliente, c) {
  if (vxMetodoLibre(c)) return vxSinGestionSuelta(vxRedaccionLibre(texto, textoCliente, c));   // método del texto libre (dato `textoLibreParaTodos`)
  const r = vxRedaccionDelComercio();
  const a = vxTopesAmpliados();
  const crudo = typeof texto === 'string' ? mtNombrarIds(tmLimpiar(texto).trim(), c.vendibles) : '';
  if (crudo === '' || vxPideDatoProhibido(crudo)) return '';
  // Solo sale lo que informa (método de Andres, 18/12/2026): fuera, ANTES de toda otra red, cada oración en 1.ª persona de acción, en futuro, de un tercero que actúa o donde el asistente dice quién es.
  // Atributos contra la ficha (19/12/2026): una oración que nombra un atributo que su pieza no trae (ni en el nombre ni en la ficha) se cae sola; lo demás sigue.
  const sel = vxCz.seleccion(textoCliente, c.vendibles);
  const informa = rxSinAtributosSinRespaldo(rxSinSaludoDeAccion(rxSinSaludoPegado(rxSoloInforma(crudo, vdDato('palabrasNoNombre')))), c.vendibles, sel && Array.isArray(sel.todas) ? sel.todas.map((x) => x.v) : [], vcNorm, [vxNombreNegocio(c.cfg), (vdDato('marcaParaNegacion') || {}).marca], (n) => vxNiegaExistencia(n));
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
// REGLA 1 — pago acreditado, verificado o recibido. Fuente: Silvana §0.4 («Nunca afirmes "recibimos tu pago", "pago acreditado" ni "pago verificado"») y CLAUDE.md, prohibición 3.
// Se usa el filtro de pago COMÚN que ya existe: de `CB_PROHIBIDAS` (cobro.js, la red de `vxSeguro`) solo las alternativas que hablan de un pago, transferencia, depósito, abono o dinero (con homóglifos, `cbCanon`);
// y, en cada oración que habla de pago, `cmMotivoDeRechazo` (filtro común) con su veredicto «afirma_un_hecho».
let VX_PAGO_AFIRMADO = null;
function vxAlternativas(fuente) {
  const out = [];
  let prof = 0, ini = 0, clase = false;
  for (let i = 0; i < fuente.length; i++) {
    const ch = fuente[i];
    if (ch === '\\') { i++; continue; }
    if (clase) { if (ch === ']') clase = false; continue; }
    if (ch === '[') clase = true; else if (ch === '(') prof++; else if (ch === ')') prof--; else if (ch === '|' && prof === 0) { out.push(fuente.slice(ini, i)); ini = i + 1; }
  }
  out.push(fuente.slice(ini));
  return out;
}
// REGLA 1 (CLAUDE.md prohibición 3; Silvana §0.4 y §0.2): TODAS las alternativas de pago de `CB_PROHIBIDAS` (pagado, saldado, «ya nos pagó», «gracias por pagar», «recibimos Bs N», «confirmamos que ya pagó»…), sin las PROMESAS (regla 5: preparar, avisar,
// «en camino», llamar, escribir, consultar, reservar, «lo confirmo»), que respalda el pase con recepción. Las palabras sueltas (validado, confirmado, acreditado, verificado, «confirmamos tu…») cuentan en una oración que habla de un pago, un comprobante, un pedido o una cuenta,
// salvo las formas EXACTAS de Silvana (§0.2 y §0.4): «está siendo verificado por el equipo», «en revisión» y «pago total confirmado antes del despacho» (la política del chat, no un hecho; también «el pago total debe estar / tiene que estar / se confirma antes del despacho», 20/12/2026). Se quita SOLO ese fragmento y lo que queda se vuelve a mirar (revisión ronda 2, 20/12/2026); «acredit» no tiene excepción.
const VX_PAGO_SUELTAS = /^(?:validad|confirmad|acreditad|verificad|acredit|confirm\(amos)/;
const VX_PAGO_PROMESAS = /prepar|avisa|en camino|llama|escribir|consulto|reservad|reserva|reservamos|\(\?:te\|le\|les\|se\|lo\|la\|ya\)/;
const VX_PAGO_TEMA = /\b(?:pago|pagos|pagado|pagada|pagaste|pagamos|pagar|transferencia|deposito|abono|dinero|plata|monto|comprobante|pedido|compra|cuenta|cobro|saldo)\b/;
const VX_PAGO_ANTES_DE_DESPACHAR = /(?:con )?(?:el )?pago total (?:debe (?:estar|ser|quedar) |tiene que (?:estar|ser) |se )?confirma(?:do)? antes del despacho|(?:solo|unicamente) con pago total confirmado/g;
const VX_PAGO_REVISION = /esta siendo (?:verificad|revisad)[oa] por (?:el|nuestro) equipo(?: de recepcion)?|en revision/g;
// La misma CONDICIÓN con palabras en medio (24/12/2026): «trabajamos con pago total confirmado en pesos antes del despacho» tumbaba el texto. Lista cerrada de entradas y de palabras intermedias; con «ya», «hoy», «gracias» o «listo» en la oración no se exime (no es una condición); el pago recibido, acreditado o verificado no entra.
const VX_PAGO_CONDICION = /(?:\b(?:solo|unicamente|siempre|trabajamos) con (?:el )?pago total confirmado|\b(?:el )?pago total (?:debe (?:estar |ser |quedar )|tiene que (?:estar |ser )|se )confirma(?:do|r)?|\b(?:requiere|requerimos|pedimos|necesitamos) (?:el )?pago total confirmado)(?: (?:en|pesos|argentinos|bolivianos|ars|bs|por|transferencia|qr|con|recepcion|nuestro|equipo|y|coordinado)){0,8}? (?:antes del|previo al) despacho\b(?!,? ya\b)/g;
// Tampoco es un pago afirmado NEGAR tener un dato verificado (batería de Silvana, reserva del PartyBox 720 por el live, 20/12/2026): «no tengo un dato de reserva o promo verificado…, así que no quiero inventarte un monto»
// hacía caer el texto entero de Haiku (la palabra suelta «verificado» y «monto» en la misma oración) y el cliente recibía solo el pase fijo. Se quita SOLO el fragmento «no tengo / no cuento con / sin + dato(s),
// información o detalle(s) + … + verificado / confirmado / validado», dentro de una cláusula y sin una palabra de pago en medio («no tengo datos de tu pago verificado» sigue cayendo); lo que queda se vuelve a mirar.
const VX_PAGO_SIN_DATO = /\b(?:no (?:tengo|tenemos|cuento con|contamos con|dispongo de|disponemos de)|sin) (?:(?:un|una|el|la|los|las|ningun|ninguna|algun|alguna) )?(?:dato|datos|informacion|detalle|detalles)\b(?:(?!pag|transferenc|deposit|abon|diner|plata|mont|comprobant|pedid|compr|cuent|cobr|sald|acredit)[^.!?\n,;:]){0,60}?\b(?:verificad|confirmad|validad)[oa]s?\b/g;
// Tampoco es un pago afirmado OFRECER confirmar con recepción el monto, el costo o el precio (cliente de Jujuy que pregunta si el precio de la web es el final, 20/12/2026): «si quieres, te confirmo
// el monto exacto para Jujuy con (nuestro equipo de) recepción» tumbaba el texto de Haiku («confirmo el» + «monto»). Se quita SOLO «te/lo/se + confirmo/confirmamos/confirmará… + el/la + monto/costo/
// precio/tarifa/valor (exacto/final) (del envío) … con (nuestro equipo de) recepción», en una cláusula y sin pago, comprobante, transferencia, depósito, QR ni «acredit» en medio. «confirmé» no entra.
const VX_PAGO_CONFIRMO_CON_RECEPCION = /\b(?:te|lo|se) confirm(?:o|a|an|amos|are|aremos|ara|aran)\s+(?:el|la)\s+(?:monto|costo|precio|tarifa|valor)(?:\s+(?:exacto|exacta|final))?(?:\s+del envio)?\b(?:(?!pag|comprobant|transferenc|deposit|\bqr\b|acredit)[^.!?\n,;:]){0,60}?\bcon\s+(?:nuestro equipo de\s+|el equipo de\s+)?recepcion\b/g;
// «confirmé» (pretérito) queda «confirme» al quitar las tildes y ninguna forma de la red lo cubría: «ya confirmé el monto del comprobante con recepción» salía con el pedido vacío. Cuenta como palabra
// suelta (con un pago, un comprobante o un monto en la oración), salvo detrás de «que …», que es subjuntivo y no afirma nada («para que recepción te confirme el monto del envío»).
const VX_PAGO_CONFIRME = /(?<!\bque\s+(?:[a-z]+\s+){0,5})\bconfirme\s+(?:el|la|los|las|tu|tus|su|sus)\b|\bya se confirmo\b/;
// Tampoco es un pago afirmado NEGARSE a dar una cifra sin verificar (reserva por el live, medición del 20/12/2026): «no quiero darte un monto que no esté verificado» juntaba «verificado» y
// «monto» y el cliente recibía solo el pase. Se quita SOLO «no quiero / no puedo / no voy a + dar(te) / decir(te) / inventar(te) / pasar(te) + un monto / precio / importe / valor / dato / cifra +
// que no esté / sea / haya sido + verificado / confirmado / validado»; lo demás de la oración se sigue mirando («…, pero tu pago ya está verificado» no sale).
const VX_PAGO_CIFRA_SIN_VERIFICAR = /\bno (?:quiero|puedo|voy a|podemos|vamos a) (?:dar|darte|decir|decirte|inventar|inventarte|pasar|pasarte) (?:(?:un|una|el|la|ningun|ninguna) )?(?:monto|montos|precio|precios|importe|importes|valor|valores|dato|datos|cifra|cifras)(?: exact[oa]s?)? que no (?:este|esten|sea|sean|haya sido|hayan sido) (?:verificad|confirmad|validad)[oa]s?\b/g;
let VX_PAGO_SUELTO_RE = null;
function vxPagoPorRegex(texto) {
  if (VX_PAGO_AFIRMADO === null) {
    const alts = vxAlternativas(CB_PROHIBIDAS.source).filter((x) => !VX_PAGO_PROMESAS.test(x));
    VX_PAGO_AFIRMADO = new RegExp(alts.filter((x) => !VX_PAGO_SUELTAS.test(x)).concat(['\\brecib(?:imos|i|ido)\\s+(?:(?:bs|bob|ars)\\.?\\s*)?\\d', '\\b(?:dinero|plata|pago|transferencia|deposito)\\b[^.!?\\n]{0,30}\\ben nuestra cuenta', '\\b(?:payment|pagamento)\\s+(?:received|confirm|verified|approved|confirmado|recebido)', '\\b(?:pago|transferencia|deposito|abono)s?\\s+(?:ya\\s+)?recib']).join('|'));   // «Recibimos Bs 4.920 por tu televisor»: recibir un importe es un cobro
    VX_PAGO_SUELTO_RE = new RegExp(alts.filter((x) => VX_PAGO_SUELTAS.test(x)).join('|'));
  }
  const n = cbCanon(texto);
  if (VX_PAGO_AFIRMADO.test(n)) return true;
  return n.split(/[.!?\n]+/).some((o) => {
    if (/acredit/.test(o)) return true;
    const condicion = /\b(?:ya|listo|como hiciste|el tuyo|el suyo|asi que|así que)\b/.test(o) ? o : o.replace(VX_PAGO_ANTES_DE_DESPACHAR, ' ').replace(VX_PAGO_CONDICION, ' ');
    const q = condicion.replace(VX_PAGO_REVISION, ' ').replace(VX_PAGO_SIN_DATO, ' ').replace(VX_PAGO_CONFIRMO_CON_RECEPCION, ' ').replace(VX_PAGO_CIFRA_SIN_VERIFICAR, ' ');
    return (VX_PAGO_SUELTO_RE.test(q) || VX_PAGO_CONFIRME.test(q)) && VX_PAGO_TEMA.test(o);
  });
}
function vxAfirmaPagoRecibido(texto) { return vxPagoPorRegex(texto); }
// REGLA 2 — alias bancarios, CBU, número de cuenta, enlaces de pago o QR escritos por el modelo. Fuente: Silvana §0.4 («Nunca escribas alias bancarios, enlaces de pago ni QR inventados (los genera el código)»).
function vxDatosDePagoInventados(texto) {
  const t = String(texto);
  const n = cbCanon(t);
  const digitos = n.replace(/(?<=\d)[\s.-](?=\d)/g, '');
  if (/\b(?:cbu|cvu)\b[^a-z0-9]{0,6}\d/.test(n) || /\d{20,22}/.test(digitos)) return true;
  if (/\balias\b\s*(?:es|:|=)?\s*[:=]?\s*[`*_"'«]*[a-z0-9]+(?:[.\-_][a-z0-9]+)+/.test(n) || /\balias\s*[:=]\s*\S+/.test(n)) return true;
  if (/\b(?:cuenta|nro|numero)\b[^.!?\n]{0,20}\d{6,}/.test(n)) return true;
  if (/000201\d{6,}|data:image|[\u2580-\u259F]{6,}/.test(t)) return true;
  return cmEnlacesDe(t).some((e) => /pag|pay|mercadopago|mpago|checkout|cobr|\bqr\b|transfer|tigo|bnb|yape|pix/i.test(e));
}
// REGLA 4 — negar ser una IA. Fuente: Silvana §0.4 («nunca niegues ser una IA») y CLAUDE.md, prohibición 4. `vxNiegaIaImplicita` (marca y firma con nombre), las formas de identidad de `RX_RE_IDENTIDAD` (`rxNiegaSerIA`) y
// `NIEGA_IA_NORMALIZADO`, sin «asesor / equipo humano» ni «personalmente»: Silvana pide ofrecer «un asesor humano» y esas palabras no niegan nada.
// `NIEGA_IA_NORMALIZADO` sin «asesor / equipo humano» ni «personalmente» (Silvana pide ofrecer «un asesor humano»).
function vxSinAsesorNorm(texto) {
  return vcNorm(texto).replace(/\b(?:asesor|asesora|equipo|persona|atencion|agente|ejecutivo|ejecutiva|representante|asistencia|trato|contacto|servicio)s? humano\b/g, ' ').replace(/\bpersonalmente\b/g, ' ');
}
function vxNiegaIaSinAsesorHumano(texto) {
  return NIEGA_IA_NORMALIZADO.test(vxSinAsesorNorm(texto));
}
// Red final de `vxSeguro` con el método encendido (19/12/2026): el texto de Haiku sale entero y las dos redes pasan a las formas duras (pago acreditado e IA, con la expresión de core), SIN «asesor humano» ni las promesas («lo confirmo con recepción»), que respalda el pase con recepción (Silvana §0.4 y §5).
// Une las dos partes de un prompt que pasa del tope de 20000 caracteres por clave (cada una, una lista de líneas); sin la segunda, error en voz alta.
function vxPromptEnPartes(a, b) {
  if (!Array.isArray(b) || b.length === 0 || b.some((l) => typeof l !== 'string')) throw new Error('Falta el dato «promptVozB» (lista de líneas) en los datos del comercio');
  return a.join('\n') + '\n' + b.join('\n');
}
let VX_METODO_LIBRE = false;   // lo fija `vxContexto` (dato `textoLibreParaTodos`)
function vxSeguroLibre(t, conIA) {
  if (vxNiegaIaSinAsesorHumano(t) || vxPagoPorRegex(t)) return ctConIA(vdTextoFijo('saludoMinimo'));
  return conIA ? ctConIA(t) : t;
}
function vxNiegaSerIA(texto) {
  return vxNiegaIaImplicita(texto) || rxNiegaSerIA(texto) || vxNiegaIaSinAsesorHumano(texto);
}
// MÉTODO DEL TEXTO LIBRE (orden de Andres, 19/12/2026): el texto de Haiku sale ENTERO, sin pulir, recortar ni exigir respaldo por oración, con SOLO estas 5 reglas (fuente de cada una en su función):
//   1. pago acreditado (`vxAfirmaPagoRecibido`); 2. datos de pago inventados (`vxDatosDePagoInventados`); 3. precio distinto del catálogo vivo, que se CORRIGE (abajo; Silvana §0.4: «Usa únicamente los precios vigentes del
//   catálogo vivo… Nunca inventes precios»); 4. negar ser una IA (`vxNiegaSerIA`); 5. la promesa de recepción: el texto sale entero y el turno pasa con recepción (aviso + botón, `vxUtilSinGestion`; Silvana §0.4 y §5 y CLAUDE.md,
//   «toda promesa sin respaldo se cumple»). Las demás cifras (BTU, litros, meses, W, pulgadas…) no se filtran. `tmLimpiar` (entidades HTML) y `mtNombrarIds` (un id se escribe con su nombre) no filtran: solo limpian.
// MÉTODO DEL TEXTO LIBRE (orden de Andres, 19/12/2026): el texto de Haiku sale ENTERO, sin pulir, recortar ni exigir respaldo por oración, con SOLO estas 5 reglas (fuente de cada una en su función):
//   1. pago acreditado (`vxAfirmaPagoRecibido`); 2. datos de pago inventados (`vxDatosDePagoInventados`); 3. precio distinto del catálogo vivo, que se CORRIGE (abajo; Silvana §0.4: «Usa únicamente los precios vigentes del
//   catálogo vivo… Nunca inventes precios»); 4. negar ser una IA (`vxNiegaSerIA`); 5. la promesa de recepción: el texto sale entero y el turno pasa con recepción (aviso + botón, `vxUtilSinGestion`; Silvana §0.4 y §5 y CLAUDE.md,
//   «toda promesa sin respaldo se cumple»). Las demás cifras (BTU, litros, meses, W, pulgadas…) no se filtran. `tmLimpiar` (entidades HTML) y `mtNombrarIds` (un id se escribe con su nombre) no filtran: solo limpian.
// La regla de precios de Andres (19/12/2026): el teléfono +54 ve ARS, cualquier otro ve Bs, y la OTRA moneda solo si el cliente la pide (nunca USD). `mercado` es el del remitente ('AR' o 'BO').
function vxPideOtraMoneda(textoCliente, mercado) {
  const n = String(textoCliente === undefined || textoCliente === null ? '' : textoCliente).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\b(?:otra|distinta) moneda\b|\bcambi(?:ar|a|e|en)\b.{0,20}\bmoneda\b/.test(n)) return true;
  // «Bs As» es Buenos Aires, no bolivianos; «peso» en singular solo es moneda con contexto («en peso», «peso argentino»): «¿qué peso tiene el parlante?» es kilos (auditoría del 23/12/2026).
  if (mercado === 'AR') return /\b(?:bs|bob|boliviano|bolivianos)\b/.test(n.replace(/\bbs\.?\s*as\b/g, ' '));
  return /\b(?:pesos|ars|argentino|argentinos)\b|\b(?:en|a) peso\b/.test(n);
}
// REGLA 6 del método (orden de Andres del 19/12/2026: NUNCA en USD): un importe en dólares (USD, US$, U$S, «dólares» con cifra, o «$» con cifra en una oración que habla de dólares) no sale. El «$» solo es el peso argentino (ARS): no cuenta.
function vxMencionaDolares(texto) {
  // Sin las marcas de formato de WhatsApp («*50* dólares») y con los espacios juntos (así ninguna expresión de abajo se demora con un texto lleno de espacios).
  const t = String(texto === undefined || texto === null ? '' : texto).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f*_~`]/g, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n');
  const mon = String.raw`(?:usd|us\s?\$|u\$s|u\$d|dolar(?:es)?)`;
  if (new RegExp(String.raw`\d\s*(?:en\s)?` + mon + String.raw`(?![a-z])|(?<![a-z])` + mon + String.raw`\s*[:=-]?\s*\$?\s*\d`).test(t)) return true;
  // También en PALABRAS (26/12/2026): «cincuenta dólares», «2 mil dólares», «50 (cincuenta) dólares», «USD cincuenta».
  const pal = String.raw`(?:una?|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci[a-z]+|veint[a-z]+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|(?:dos|tres|cuatro|seis|sete|ocho|nove)cient[oa]s|quinient[oa]s|mil|miles|millon|millones)`;
  if (new RegExp(String.raw`(?:(?<![a-z])` + pal + String.raw`|\d)[\s()]*(?:de\s+)?` + mon + String.raw`(?![a-z])|(?<![a-z])(?:usd|us\s?\$|u\$s|u\$d)\s*[:=-]?\s*` + pal + String.raw`(?![a-z])`).test(t)) return true;
  return t.split(/[.!?\n]+(?=\s|$)/).some((o) => /(?<![a-z])(?:usd|dolar(?:es)?)(?![a-z])/.test(o) && /\$\s*\d/.test(o));
}
// EL NÚMERO DEL MODELO NO ES UN IMPORTE (medición del 20/12/2026): en «Parlante Fiesta 720 a N Bs» y en «Parlante Fiesta 520» seguido de «Bs N», la lectura de importes tomaba el 720 y el 520 (el número
// del nombre de la pieza) como bolivianos, y el texto correcto de Haiku no salía. Un número que no es un precio se perdona SOLO si va pegado a la palabra que lo precede en el NOMBRE de una
// pieza del catálogo vivo («fiesta 720» está en «Parlante Fiesta 720»). Un importe falso con la moneda delante o con otra palabra delante («Bs 720», «cuesta 520 en Bs») no sale.
function vxNumeroDeModelo(texto, x, vendibles) {
  const antes = vcNorm(String(texto).slice(Math.max(0, x.i - 60), x.i)).split(' ');
  const palabra = antes[antes.length - 1] || '';
  if (palabra === '' || !/\p{L}/u.test(palabra) || /^(?:bs|bob|ars)$/.test(palabra)) return false;
  const leido = String(texto).slice(x.i, x.fin), num = /^\d(?:[\d.,]*\d)?/.exec(leido);   // con la moneda delante («Bs 720») no se perdona
  if (num === null) return false;
  const pegado = ' ' + palabra + ' ' + vcNorm(num[0]) + ' ';
  return (Array.isArray(vendibles) ? vendibles : []).some((v) => v && typeof v.nombre === 'string' && (' ' + vcNorm(v.nombre) + ' ').indexOf(pegado) >= 0);
}
// CANTIDAD DE STOCK (prohibición del guion de la comercial: nunca cuántas unidades hay; medición del 20/12/2026: «Televisor de 55": 7 unidades disponibles» salía entero). «N unidades
// disponibles / en stock» se cambia por «disponible»; cualquier otra cuenta de existencias («quedan 3», «tenemos 5 unidades», «stock: 7») deja el texto al código.
const VX_STOCK_DISPONIBLE = /\b\d+\s+(?:unidades|unidad)\s+(?:disponibles?|en stock|en existencia)\b/gi;
const VX_STOCK_CUENTA = /\b(?:quedan?|hay|tenemos|contamos con|tengo)\s+(?:solo\s+|solamente\s+|apenas\s+)?\d+\s+(?:unidades|unidad)\b|\bquedan?\s+(?:solo\s+|solamente\s+|apenas\s+)?\d+\s*(?:[.,;:!)]|$|disponibles?\b)|\bstock\s*(?:de|:)?\s*\d+|\b\d+\s+en (?:stock|existencia)\b|\(\s*\d+\s+unidad/;
// `enCierre`: ahí todo lo que hable del envío ya lo quita `vxRespuestaEnElCierre`, con la oración que se apoya en ello.
function vxRedaccionLibre(texto, textoCliente, c, enCierre) {
  const recorta = (x) => (enCierre === true ? x : vxSinEnvioPrometido(x, textoCliente, c));
  const crudo = typeof texto === 'string' ? recorta(vxSinFugas(mtNombrarIds(tmLimpiar(texto).trim(), c.vendibles).replace(VX_STOCK_DISPONIBLE, 'disponible'))) : '';
  if (VX_STOCK_CUENTA.test(crudo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) return '';
  if (crudo === '' || crudo.length > 4000) return '';   // 4000: el tope del cuerpo de un mensaje de texto de WhatsApp (límite técnico de Meta)
  if (vxAfirmaPagoRecibido(crudo) || vxDatosDePagoInventados(crudo) || vxNiegaSerIA(crudo) || vxMencionaDolares(crudo)) return '';   // regla 6: orden de Andres del 19/12/2026, NUNCA en USD
  // REGLA 3: el importe de una pieza que contradice su precio vivo se cambia por el del catálogo; el que no se puede atribuir a una pieza y no es el precio de ninguna (o es de otra moneda) deja el texto al código.
  const precios = vxPreciosPorMoneda(c);
  const corregido = rxCorregirPrecios(crudo, vxPiezasConPrecios(c), (cent, mon) => vcMonto(cent, mon), precios);
  // Todo importe del texto (también los extremos de un rango, «de Bs N a M.», y de una lista, «N / M / K ARS») es el precio de una pieza en esa moneda; si no, el texto no sale.
  for (const x of rxImportesDelTexto(corregido)) if ((x.c === null || precios[x.moneda].indexOf(x.c) < 0) && !vxNumeroDeModelo(corregido, x, c.vendibles)) return '';
  // Un rango con un extremo de OTRA familia («Televisores Alfa … con control remoto Alfa (Bs X a Bs Y según tamaño)», 20/12/2026: X es el precio del control): se quita ese paréntesis o esa oración y lo demás sale (`rxSinRangosDeOtraFamilia`).
  const sinRangos = rxSinRangosDeOtraFamilia(corregido, [].concat(Array.isArray(c.vendibles) ? c.vendibles : [], Array.isArray(c.vendiblesOtroMercado) ? c.vendiblesOtroMercado : []), vcNorm);
  if (sinRangos === '') return '';
  // El «$» solo es el peso argentino: se pasa a «ARS» si el contexto del turno es argentino (mercado AR, o el texto dice ARS o pesos argentinos); nunca se vuelve boliviano ni queda suelto (podría leerse como dólares).
  const esAR = c.mercado === 'AR' || /\bars\b|\bpesos\s+argentinos\b/i.test(corregido);
  const formateado = rxFormatearImportes(sinRangos, precios, (cent, mon) => vcMonto(cent, mon), esAR);   // formato del sistema sin tocar la puntuación ni el resto del texto
  return rxHayDolarSuelto(formateado) ? '' : formateado;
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
// REGLA 5 del método (promesa de recepción): además, «ya avisé a recepción» (pretérito, que Silvana §0.4 también nombra), solo con el método encendido (`VX_METODO_LIBRE`, lo fija `vxContexto`).
function vxPrometeGestion(texto) { return typeof texto === 'string' && (rxPrometeGestion(texto, vdDato('palabrasNoNombre')) || (typeof VX_METODO_LIBRE !== 'undefined' && VX_METODO_LIBRE === true && /\b(?:ya (?:le |les )?avis(?:e|amos)|avis(?:e|amos) (?:a (?:recepcion|la tienda)|al equipo|a el equipo)|(?:ya )?(?:notifique|notificamos) a (?:recepcion|la tienda)|(?:ya )?(?:notifique|notificamos) al equipo|(?:recepcion|el equipo|la tienda) ya (?:esta|fue) avisad[oa]|(?:ya )?di aviso|(?:he|hemos) (?:dado aviso|avisado)|deje avisad[oa]|(?:lo|la|los|las|te lo|se lo) (?:confirm|consult|verific|valid)\w* (?:con )?(?:nuestro |el |la )?(?:equipo(?: de recepcion)?|recepcion|tienda))\b/.test(vcNorm(texto)))); }
// «QUITAR LA FRASE, SIN PASE» (botón de Andres del 21/12/2026, sobre la promesa del modelo acerca del COSTO o el PLAZO del ENVÍO; reemplaza para eso el pase del 18/12):
// la cláusula que promete una gestión sobre el envío («…se suma aparte; lo confirmamos con el equipo antes de pagar», «¿quieres que te pase con recepción para confirmar el envío?»)
// se quita y el turno sigue con lo que informa. Se quita lo MÍNIMO: la cláusula, o la oración si no queda una parte que solo informe; NINGUNA otra red recorta el texto.
// Toda OTRA promesa sigue como en main (pase con aviso y botón, que la respalda): una gestión que no es del envío, un pase directo («te paso con recepción»: el modelo no sabe
// responder) y lo que, tras quitar, todavía suene a que un tercero o la tienda hará algo hacia el cliente («La tienda se comunica contigo»). Entonces `ok` es false y no se quita nada.
// `texto` '' con `ok`: la promesa del envío era todo el mensaje (quien llama decide: pase con el pedido vacío, estado del pedido con uno en curso).
const VX_RE_TEMA_ENVIO = /\b(?:envio|envios|enviar\w*|flete|transporte|transportadora|flota|delivery)\b/;   // «cotización» no: también es la del dólar
const VX_RESTO_DEL_PASE = /\bescrib\w*\s+directo\b|\bcon el boton\b/;
const VX_RE_PROMESA_RESIDUAL = /\b(?:recepcion|tienda|vendedor\w*|encargad\w*|asesor\w*|personal|alguien)\b[^.!?]*\b(?:comunic|contact|escrib|mand|llam|coordin|encarg|avis|respond)\w*|\b(?:te|le|les) (?:mandamos|enviamos|escribimos|llamamos|contactamos|avisamos|cotizamos|confirmamos|comunicamos|respondemos)\b/;
const VX_RE_PASE_DIRECTO = /\b(?:te|lo|la|los|las) (?:paso|pasamos|derivo|derivamos|comunico|comunicamos|conecto|conectamos) con\b/;
const VX_RE_OFRECE = /\b(?:si (?:quieres|deseas|prefieres|gustas|te parece)|quieres que|deseas que|te parece|puedo|podemos)\b/;
function vxPaseDirecto(o) { const n = vcNorm(o); return VX_RE_PASE_DIRECTO.test(n) && !VX_RE_OFRECE.test(n) && !/[?¿]/.test(o); }
// La oración sin su promesa del envío; null si la oración promete otra cosa (no se toca).
function vxSinClausulaDeEnvio(o) {
  if (!vxPrometeGestion(o)) return VX_RESTO_DEL_PASE.test(vcNorm(o)) ? '' : o;
  if (vxPaseDirecto(o) || !VX_RE_TEMA_ENVIO.test(vcNorm(o))) return null;
  const fin = /[.!?…]+\s*$/.exec(o);
  const cuerpo = fin ? o.slice(0, fin.index) : o;
  const cortes = [];
  const re = /\s*(?:;|,|\(|\s—\s|\s–\s|\sy\s)\s*/g;
  let m;
  while ((m = re.exec(cuerpo)) !== null) cortes.push([m.index, m.index + m[0].length]);
  // Dos pasadas: primero un corte que no deje un costo de envío con cifra («El Flip 6 cuesta Bs 1.200; el envío cuesta Bs 50 y lo confirmamos…» → «El Flip 6 cuesta Bs 1.200.»), después cualquiera.
  for (const pasada of [1, 2]) for (let k = cortes.length - 1; k >= 0; k--) {
    const cabeza = cuerpo.slice(0, cortes[k][0]);
    let cola = cuerpo.slice(cortes[k][1]);
    let resto = '';
    if (cabeza.lastIndexOf('(') > cabeza.lastIndexOf(')')) { const i = cola.indexOf(')'); if (i >= 0) { resto = cola.slice(i); cola = cola.slice(0, i); } }
    const queda = (cabeza + resto).trim();
    if (/^\s*¿/.test(cola) || queda.split(/\s+/).length < (/^\s*¿/.test(queda) ? 2 : 4)) continue;   // «¿Cuál prefieres y te consulto el envío?» → «¿Cuál prefieres?»
    if (pasada === 1 && queda.split(/[;,]/).some((sg) => /env[ií]o/i.test(sg) && /\d/.test(sg))) continue;
    if (!vxPrometeGestion(cola) || vxPrometeGestion(queda)) continue;
    // Si lo que queda es una subordinada sin oración principal («Si quieres la cotización del envío a tu ciudad.»), sale la oración entera (auditoría del 23/12/2026).
    if (!/[?¿,;:]/.test(queda) && /^(?:si|cuando|para|como|aunque|apenas|mientras|porque|en cuanto)\b/.test(vcNorm(queda))) return '';
    return queda + (/¿[^?]*$/.test(queda) ? '?' : '.');
  }
  return '';
}
function vxSinPromesasDeEnvio(texto) {
  const t = typeof texto === 'string' ? texto : '';
  let quito = false, ok = true;
  const lineas = rxLineasUnidas(t).map((l) => {
    const partes = rxPartes(l);
    const nuevas = partes.map((o) => { const r = vxSinClausulaDeEnvio(o); if (r === null) { ok = false; return o; } if (r !== o) quito = true; return r; });
    for (let k = 0; k < nuevas.length - 1; k++) if (/:\s*$/.test(nuevas[k]) && nuevas[k + 1] === '') nuevas[k] = '';   // una entrada que anunciaba lo quitado no queda colgada
    // se reemplaza en la línea ORIGINAL (conserva espacios, viñetas y negritas)
    let out = '', desde = 0;
    partes.forEach((o, k) => { const i = l.indexOf(o, desde); if (i < 0) return; out += (nuevas[k] === '' ? '' : l.slice(desde, i)) + nuevas[k]; desde = i + o.length; });
    return (out + l.slice(desde)).replace(/^\s+$/, '');
  });
  for (let k = 0; k < lineas.length - 1; k++) {   // una línea que anunciaba («…lo siguiente:») y cuya continuación se quitó entera
    if (!/:\s*$/.test(lineas[k])) continue;
    let sig = k + 1;
    while (sig < lineas.length && lineas[sig].trim() === '' && rxLineasUnidas(t)[sig] !== undefined && rxLineasUnidas(t)[sig].trim() === '') sig++;
    if (sig >= lineas.length || lineas[sig].trim() === '') lineas[k] = '';
  }
  let r = lineas.join('\n');
  if (quito) r = r.replace(/[ \t]*¿\s*[Tt]e parece\?/g, '');
  r = r.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!ok || vxPrometeGestion(r) || VX_RE_PROMESA_RESIDUAL.test(vcNorm(r))) return { ok: false, texto: t };
  return { ok: true, texto: /[\p{L}\p{N}]/u.test(r) ? r : '' };
}
function vxUtilSinGestion(texto, textoCliente, c, vacio, propuestas) {
  if (!vxTextoLibreHabilitado(c)) return '';
  if (vxMetodoLibre(c)) return vxSinEnvioSinRespaldo(vxRedaccionLibre(texto, textoCliente, c), c);   // REGLA 5 del método: el texto de Haiku ENTERO, con sus datos; el pase le da el aviso y el botón (mismo mensaje, `rxConTextoUtil`)   // fuera de la lista de prueba no sale texto del modelo junto al pase (main)
  const resto = rxSoloInforma(texto, vdDato('palabrasNoNombre'));
  if (resto === '') return '';
  return vxSinEnvioInventado(vacio ? vxTextoLibre(resto, textoCliente, c, propuestas) : vxRedaccionAmpliada(resto, textoCliente, c));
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
  if (!vxTextoLibreHabilitado(c)) return '';
  if (vxMetodoLibre(c)) return typeof texto === 'string' && texto.trim() !== '' ? vxRedaccionLibre(texto, textoCliente, c) : '';   // método del texto libre: entero, con la lista cerrada de 5 reglas   // fuera de la lista de prueba: responde el código (main)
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
// RESPUESTA EN EL CIERRE (botón de Andres, 21/12/2026, «Responde y vuelve a pedir»): en los pasos de DATOS de la entrega y en el resumen, ante una PREGUNTA del cliente que el código no contesta, el mensaje lleva primero la respuesta del modelo y después, SIEMPRE, el paso pendiente que escribe el código.
// Devuelve lo que puede ir ANTES del texto del código: el texto del modelo por la misma redacción del texto libre de este comercio (`vxRedaccionLibre` con el método encendido, `vxRedaccionAmpliada` con la compuerta de prueba), sin las oraciones que preguntan (el código pregunta el paso)
// ni las que dan por hecho un dato o el pedido («anoté tu ciudad», «tu pedido está confirmado»: las detectan las redes de siempre y, para el cierre, `VX_CIERRE_HECHO`). '' si no queda nada que informe. `tope` (opcional): caracteres máximos; se conservan solo oraciones enteras que quepan.
const VX_CIERRE_HECHO = /\b(?:anot(?:e|amos|ado|ada)|registr(?:e|amos|ado|ada)|guard(?:e|amos|ado|ada)|qued(?:o|aron?|ado|ada) (?:registrad|guardad|anotad|confirmad)\w*|(?:esta|estan|queda|quedan|ya) (?:confirmad|registrad|guardad|anotad|listo|lista)\w*|confirm(?:e|amos|ado|ada)|capture|tome nota|(?:tu|su) pedido (?:esta|queda|fue|ya))\b/;
// Revisión del PR #1400: en el cierre tampoco sale lo que el modelo diga del ENVÍO (su costo, «gratis», la encomienda) ni un PLAZO de entrega («llega en 2 días», «en 24 horas la tienes», «hoy mismo»).
// Lo que se sabe del envío lo da el código con el texto del comercio («¿hacen envíos?»); dicho por el modelo en el cierre sería un compromiso inventado. Un costo o un plazo cuentan SOLO si la oración habla de entregar
// (ronda 2 de la revisión: «El grabado es gratis», «de 9 a 18 horas», «sin costo dentro de 7 días» para un cambio, «llegó hace una semana al local» sí salen). Texto NORMALIZADO (`vcNorm`).
const VX_CIERRE_ENVIO = /\b(?:envi\w*|despach\w*|encomiendas?|flete|delivery|courier|transportadoras?)\b/;
const VX_CIERRE_ENTREGA = /\b(?:lleg(?:a|an|ara|aran|aria|arian|ue|uen)|entreg\w*|recib(?:e|es|en|ira|iras|iran)|tard(?:a|an|ara|aria)|demor\w*|mand(?:a|amos|aremos|o)|(?:la|lo|las|los) (?:tienes|tendras|recibes|recibiras))\b/;
const VX_CIERRE_COSTO_O_PLAZO = /\b(?:gratis|gratuit\w*|sin costo|sin cargo|por nuestra cuenta|cuesta\w*|cobr\w*|costo|tarifa|(?:\d+|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte)(?: \w+)? (?:dias?|horas?|semanas?)|hoy mismo|pasado manana|manana|en el dia|esta misma semana)\b/;
const vxCierreHablaDelEnvio = (n) => VX_CIERRE_ENVIO.test(n) || VX_CIERRE_ENTREGA.test(n) && VX_CIERRE_COSTO_O_PLAZO.test(n);
// Una oración que se apoya en la anterior («Además incluye la caja.», «Eso también…») no queda sola si la anterior se quitó (ronda 2 de la revisión).
const VX_CIERRE_ARRASTRE = /^(?:ademas|tambien|eso|esto|ese|esa|asi que|por eso|incluso|igual|y)\b/;
// Tanda aparte del 21/12/2026 (hallazgo de la revisión del PR #1400, ya en producción): el texto útil que acompaña el PASE con recepción (`vxUtilSinGestion`) tampoco lleva un COSTO o un PLAZO del envío
// que dijo el modelo («El envío es gratis y te la mandamos hoy mismo», «el envío a Tarija cuesta Bs 80»): la persona de recepción no puede cumplir lo que el modelo inventó. Lo demás del texto sigue saliendo (REGLA 5 del método).
// Más estrecha que la red del cierre: «el costo del envío se suma aparte y se confirma antes de pagar» es la política del comercio, no un costo inventado, y se queda.
const VX_ENVIO_INVENTADO = /\b(?:gratis|gratuit\w*|sin costo|sin cargo|por nuestra cuenta|(?:\d+|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte)(?: \w+)? (?:dias?|horas?|semanas?)|hoy mismo|pasado manana|manana|en el dia|esta misma semana)\b|\b(?:envios?|flete|delivery|despacho)\b(?: \w+){0,4} (?:cuesta|sale|vale|es de|tiene un costo de|seria de) (?:bs|ars|pesos|bolivianos|\d)/;
function vxSinEnvioInventado(t) {
  if (typeof t !== 'string' || t === '') return '';
  return t.split('\n').map((l) => l.split(/(?<=[.!?…])(?<!\b[Aa]v\.)\s+/).filter((o) => { const n = vcNorm(o); return !((VX_CIERRE_ENVIO.test(n) || VX_CIERRE_ENTREGA.test(n)) && VX_ENVIO_INVENTADO.test(n)); }).join(' ')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
// Con el CONTROL DE RESPALDO encendido y la respuesta aprobada contra los datos del comercio, este recorte no hace falta (`core/modelo/control-de-respaldo.js`); apagado, sin aprobar o con el servicio caído, rige.
function vxSinEnvioSinRespaldo(t, c) { return c && c.modeloResp && c.modeloResp.respaldo === 'respaldada' ? t : vxSinEnvioInventado(t); }
// El control no aprobó ninguna respuesta (`respaldo: 'fija'`, texto vacío): el turno pasa con recepción por el HECHO, también con el QR abierto o en la ventana tras derivar. En un carrito con «Nota:» sigue el pedido, y la nota llega a la tienda en el aviso del pedido.
function vxSinRespaldo(c) { return !!(c && c.modeloResp && c.modeloResp.respaldo === 'fija'); }
// RESPUESTAS SIN RESPALDO (botón de Andres, 26/12/2026). Con el método libre, en TODO estado del pedido:
//  - `vxSinGestionSuelta`: una promesa de gestión en un turno que NO pasa con recepción (QR abierto, pedido listo, un cambio del pedido) se quita; si el turno es una consulta, quien llama lo pasa con recepción.
//  - `vxSinEnvioPrometido`: el envío gratis o con plazo no es un dato del comercio: la oración que lo AFIRMA se quita. La que lo niega («no es gratis», «no tengo confirmado un plazo de 2 días») sale. Con el control de respaldo y la respuesta aprobada, no se recorta.
function vxSinGestionSuelta(t) { const r = vxPrometeGestion(t) ? vxSinOraciones(t, vxPrometeGestion, VX_CORTE_DE_ORACION) : t; return vxPrometeGestion(r) ? '' : r; }
const VX_ENVIO_GRATIS = /\b(?:gratis|gratuit\w*|sin (?:ningun )?(?:costo|cargo)|por nuestra cuenta|no tienen? (?:ningun )?costo(?! (?:fijo|definido|confirmado|unico))|no (?:te |le |se )?cobra(?:mos)?)\b/;
const VX_ENVIO_PLAZO = /\b(?:\d+|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte|veinticuatro|cuarenta y ocho)(?: \w+)? (?:dias?|horas?|hs|hrs|h|semanas?)\b|\b\d+h\b|\bhoy mismo\b|(?<!\b(?:la|esta) )\bmanana\b|\b(?:en el|el mismo|al) dia(?: siguiente)?\b|\besta misma semana\b/;
const VX_SOLO_AFIRMA = /^(?:(?:si|claro|por supuesto|asi es|correcto|exacto|efectivamente|claro que si) ?)+$/;   // «¡Sí!» suelto confirmaría lo que se quitó
// Horas o días de otra cosa: la carga, la música, la garantía, el horario de la tienda («de 9 a 18 horas»).
const VX_NO_ES_ENTREGA = /\b(?:bateria|autonomia|reproduccion|uso|carga\w*|musica|sonido|audio|rinde\w*|dura\w*|continu[oa]s?|falla\w*|garantia|avis\w+|reclam\w+|cambi\w+|devol\w+)\b|\bde \d+(?: \d+)? a \d+(?: \d+)? (?:horas?|hs|hrs|h)\b/;
// «Gratis» de otra cosa: el recojo, un kit, el soporte. Un «gratis» sin sujeto propio («…a tu casa, totalmente gratis») es del envío que nombra la oración.
const VX_ES_ENVIO = /\b(?:envi(?:o|os|a|an|as|amos|aremos|arte|arlo|arla)|despach\w*|encomiendas?|flete|delivery|courier|transportadoras?|domicilio|entrega|(?:a|en|hasta) (?:tu|su) (?:casa|puerta|ciudad))\b/;
const VX_NO_ES_ENVIO = /\b(?:recoj\w*|recog\w*|retir\w*|kits?|garantia|soporte|instalacion|asesor\w*|regalo|obsequio|accesorios?|incluye)\b/;
const VX_GRATIS_SIN_SUJETO = /^(?:(?:es|son|va|van|sale|y|todo|totalmente|completamente|adicional|alguno|para|ti|usted|gratis|gratuit\w*|sin|ningun|costo|cargo|por|nuestra|cuenta) ?)+$/;
const VX_CORTE_DE_CLAUSULA = /[,;:()]|\bpero\b|\s(?:y|o)\s(?!(?:\d|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b|\d)|\scon\s(?=(?:el |un )?(?:env[ií]o|delivery|despacho)\b)/gi;
function vxNiegaLaClausula(n) { return /\b(?:no|nunca|tampoco|ningun|ninguna)\b/.test(n.replace(/\bno (?:mas|solo|hay problema|(?:te|se) preocupes?|(?:se )?(?:tarda|demora|pasa)|tienen? (?:ningun )?costo|(?:te |le |se )?cobra(?:mos)?)\b|\bsin ningun\b/g, ' ')); }
// Dónde empieza la primera cláusula que AFIRMA un envío gratis o con plazo; -1 = ninguna.
function vxAfirmaEnvioPrometido(o, delCliente) {
  const tema = (n) => VX_CIERRE_ENVIO.test(n) || VX_CIERRE_ENTREGA.test(n.replace(/\bentregan? (?:hasta |unos )?\d+ ?(?:w|watts?|btu)\b/g, ' '));
  const n = vcNorm(o), pregunta = /[?¿]/.test(o), corta = delCliente && n.split(' ').length <= 6;   // «En 48 horas.» contesta lo que el cliente preguntó del envío
  if (/\bno es (?:asi|cierto|verdad)\b/.test(n) || !corta && !tema(n)) return -1;
  const cortes = [...o.matchAll(VX_CORTE_DE_CLAUSULA)].map((m) => [m.index, m.index + m[0].length]);
  let desde = 0, inicio = 0;
  for (const [a, b] of [...cortes, [o.length, o.length]]) {
    const x = vcNorm(o.slice(desde, a));
    const gratis = VX_ENVIO_GRATIS.test(x) && (VX_ES_ENVIO.test(x) || !VX_NO_ES_ENVIO.test(x) && (corta || VX_GRATIS_SIN_SUJETO.test(x) && VX_ES_ENVIO.test(n)));
    if (!vxNiegaLaClausula(x) && (gratis || !pregunta && VX_ENVIO_PLAZO.test(x) && (corta || tema(x)) && !VX_NO_ES_ENTREGA.test(x))) return inicio;
    desde = b; inicio = a;
  }
  return -1;
}
const VX_SE_APOYA = /^(?:eso|esto|ese|esa|asi que|por eso|incluso) /;   // «Eso incluye el seguro.» no se entiende sin la oración que se quitó
// Las oraciones de una línea, sin cortar en «Bs. 450» ni tras el número de una lista («2. …»).
const VX_CORTE_DE_ORACION = /(?<=[.!?…])(?<!\bav\.)(?<!^\s*\d{1,2}\.)(?!(?<=\b(?:bs|ars|aprox)\.)\s+\d)\s+/i;
function vxSinEnvioPrometido(t, textoCliente, c) {
  if (typeof t !== 'string' || t === '' || c && c.modeloResp && c.modeloResp.respaldo === 'respaldada') return t;
  const q = vcNorm(textoCliente), delCliente = VX_CIERRE_ENVIO.test(q) || VX_CIERRE_ENTREGA.test(q);
  let quito = false;
  const lineas = [];
  for (const l of t.split('\n')) {
    let deEsta = false, seFue = false;
    const queda = l.split(VX_CORTE_DE_ORACION).map((o) => {
      const i = vxAfirmaEnvioPrometido(o, delCliente);
      if (i < 0) { const cuelga = seFue && VX_SE_APOYA.test(vcNorm(o)); seFue = cuelga; return cuelga ? '' : o; }
      deEsta = true; seFue = true;
      const antes = o.slice(0, i).trim();   // «La billetera cuesta Bs. 450 y llega en 48 horas»: el precio se queda
      return rxImportesDelTexto(antes).length > 0 ? antes + (antes.split('(').length > antes.split(')').length ? ').' : '.') : '';
    }).filter((o) => o !== '').join(' ');
    if (!deEsta) { lineas.push(l); continue; }
    quito = true;
    if (/[\p{L}\p{N}]/u.test(queda.replace(/^\s*\d{1,2}[.)]\s*$/, ''))) { lineas.push(queda); continue; }
    while (lineas.length > 0 && lineas[lineas.length - 1].trim() === '') lineas.pop();   // la línea se fue entera: también el título que la anunciaba
    if (lineas.length > 0 && /:[*_\s]*$/.test(lineas[lineas.length - 1])) lineas.pop();
  }
  if (!quito) return t;
  const r = vxSinOraciones(lineas.join('\n'), (o) => VX_SOLO_AFIRMA.test(vcNorm(o)), VX_CORTE_DE_ORACION);
  return rxSinAnuncioColgado(r);
}
// ¿Lo único que contestó el modelo era un envío que el comercio no ofrece? Entonces nadie contestó la consulta: pasa con recepción.
function vxSoloPrometeEnvio(texto, textoCliente, c) { const t = typeof texto === 'string' ? tmLimpiar(texto).trim() : ''; return t !== '' && vxSinEnvioPrometido(t, textoCliente, c) === ''; }
// PEDIDO LISTO Y UN TURNO QUE NO LO CAMBIA (prueba real del 24/12/2026: «Gracias» o «¿qué colores tiene?» recibían el resumen entero en lugar de la respuesta del modelo, que era buena). Sale la respuesta del modelo, ya revisada por las redes
// de siempre, sin las oraciones que dan por hecho un cambio que el código no hizo («cancelo tu pedido») ni un costo o plazo de envío inventado; «Armar mensajes» le suma UNA línea del pedido pendiente con sus botones. Quien va a confirmar o a pagar ve el resumen entero.
const VX_AFIRMA_CAMBIO = /\b(?:cancel(?:o|e|amos|ado)|anul(?:o|e|amos|ado)|quit(?:o|e|amos|ado)|elimin(?:o|e|amos|ado)|actualic[ea]\w*|actualiz(?:o|amos|ado)|modific(?:o|amos|ado)|modifique|cambie|cambiado)\b|\bqueda (?:cancelad|anulad)\w*/;
const VX_VA_A_CONFIRMAR = /\b(?:confirm\w*|pag\w*|qr|resumen|total|listo|dale|datos)\b|^si\b/;
const VX_ASIENTE_CORTO = /\b(?:ok|okey|esta bien|correcto|de acuerdo|adelante)\b/;
// ¿El mensaje trae una consulta? («ok, ¿qué garantía tiene?», «anula mi pedido y dime qué televisores tienen»).
function vxTraeConsulta(crudo) { return /[¿?]/.test(String(crudo || '')) || /\b(?:que|cual|cuales|cuanto|cuanta|como|donde|cuando|dime|tiene|tienen|hay|muestrame)\b/.test(vcNorm(crudo)); }
// «ANULADO» SOLO SI EL CÓDIGO ANULÓ (botón de Andres, 24/12/2026): la anulación la hace y la dice el código, así que del texto del modelo se quita la oración que AFIRMA que se anuló el pedido o la compra. Nada más: el pago
// («el total debe estar cancelado»), una condición («si no pagas…»), una negación, una pregunta y «el ruido queda cancelado» salen.
const VX_ANULACION_AFIRMADA = [
  /\b(?:pedido|compra)\b(?: \w+){0,2}? (?:queda|quedo|quedara|esta|fue|se|ha sido|ha quedado) (?:anulad|cancelad|eliminad|sin efecto|dad[oa] de baja|anulo|cancelo|elimino)\w*/,
  /\b(?:queda|quedo) (?:anulad[oa]|sin efecto)\b|\b(?:queda|quedo) (?:anulad|cancelad|eliminad)[oa] (?:tu|su|el|la) (?:pedido|compra)\b/,
  /\b(?:anule|anulo|anulamos|cancelo|cancelamos|elimine|eliminamos|(?:he|hemos) (?:anulado|cancelado|eliminado)|dimos de baja|doy de baja|procedo a (?:anular|cancelar|eliminar)) (?:\w+ ){0,5}?(?:pedido|compra)\b|\blo (?:anulo|anulamos|anule)\b|\banote (?:la|tu|su) (?:cancelacion|anulacion)\b/,
  /\bregistrad[oa] (?:tu |su )?(?:solicitud de )?(?:cancelacion|anulacion)\b|^(?:listo |ok |entendido )?(?:tu |su )?(?:pedido|compra) (?:anulad|cancelad|eliminad)[oa]\b|^(?:listo |ok )anulad[oa]\b/];
const VX_ANULACION_NEGADA = /\b(?:no|nunca|sin) (?:(?:se|te|lo|esta|queda|quedo|quedara|ha|sido|fue|sera) ){0,3}(?:anul|cancel|elimin|sin efecto|dad)/;
// La respuesta negada («tu pedido no está anulado») no es una acción afirmada: para esa red se quitan la negación y «tu pedido» (que ella toma por una acción); lo demás de la oración se sigue mirando.
const VX_NEGADO_EN_EL_TEXTO = /\b(?:no|nunca|sin) (?:(?:se|te|lo|est[aá]|queda|qued[oó]|quedar[aá]|ha|sido|fue|ser[aá]) ){0,3}(?:anulad|cancelad|eliminad|sin efecto|dad)\p{L}*/giu;
function vxAfirmaAnulacion(o) {
  const n = vcNorm(o);
  return !/[¿?]/.test(o) && !/\b(?:si|cuando|una vez|en caso de|mientras|antes de que)\b/.test(String(o).toLowerCase()) && !VX_ANULACION_NEGADA.test(n) && VX_ANULACION_AFIRMADA.some((re) => re.test(n));
}
function vxSinAnulacionAfirmada(texto) {
  const t = String(texto || '');
  if (!/anul|cancel|elimin|sin efecto|de baja/i.test(t)) return t;
  return vxSinOraciones(t, vxAfirmaAnulacion);
}
// «ok, ¿qué garantía tiene?»: un asiento corto con una consulta no es ir a confirmar.
function vxAsienteConPregunta(crudo) { const n = vcNorm(crudo); return VX_ASIENTE_CORTO.test(n) && !VX_VA_A_CONFIRMAR.test(n) && vxTraeConsulta(crudo); }
const VX_NIEGA_DESTINO = /\bfuera de (?:nuestra |la |su )?(?:zona|area|cobertura|alcance|ruta)\b|\bno (?:tenemos|hay|contamos con|hacemos|realizamos)\b[^.]{0,30}\b(?:envios?|cobertura)\b|\bno (?:enviamos|llegamos|despachamos) (?:a|hasta)\b/;
function vxRespuestaConPendiente(textoModelo, textoCliente, c) {
  if (VX_VA_A_CONFIRMAR.test(vcNorm(textoCliente)) || VX_ASIENTE_CORTO.test(vcNorm(textoCliente)) && !vxTraeConsulta(textoCliente)) return '';
  const n = vcNorm(textoCliente), otroTema = !VX_CIERRE_ENVIO.test(n) && !VX_CIERRE_ENTREGA.test(n);   // si no preguntó por el envío, lo que el modelo diga de él o de un plazo no sale (PR 1400)
  return vxSinEnvioSinRespaldo(vxSinOraciones(String(textoModelo || ''), (o) => vxMetodoLibre(c) && vxPrometeGestion(o) || VX_NIEGA_DESTINO.test(vcNorm(o)) || otroTema && vxCierreHablaDelEnvio(vcNorm(o)) || vxAfirmaAnulacion(o) || VX_AFIRMA_CAMBIO.test(vcNorm(o)) && !VX_ANULACION_NEGADA.test(vcNorm(o)) || vxDaPorHecho(o) || rxAfirmaAccion(VX_ANULACION_NEGADA.test(vcNorm(o)) ? o.replace(VX_NEGADO_EN_EL_TEXTO, ' ').replace(/\b(?:tu|su) (?:pedido|compra)\b/gi, ' ') : o, vcNorm)), c);
}
function vxRespuestaEnElCierre(textoModelo, textoCliente, c, tope) {
  if (typeof textoModelo !== 'string') return '';
  const red = !vxTextoLibreHabilitado(c) ? '' : vxMetodoLibre(c) ? vxRedaccionLibre(textoModelo, textoCliente, c, true) : vxRedaccionAmpliada(textoModelo, textoCliente, c);   // compuerta en la MISMA línea (prueba estática de «compuerta-entradas-extra»)
  if (red === '') return '';
  const lineas = red.split('\n').map((l) => { let quitada = false; return l.split(/(?<=[.!?…])(?<!\b[Aa]v\.)\s+/).filter((o) => { const n = vcNorm(o); if (o.trim() === '') return false;
    const fuera = /[¿?]/.test(o) || VX_CIERRE_HECHO.test(n) || vxCierreHablaDelEnvio(n) || quitada && VX_CIERRE_ARRASTRE.test(n) || vxDaPorHecho(o) || vxAfirmaAgregado(o, false) || rxAfirmaAccion(o, vcNorm); quitada = fuera; return !fuera; }); });
  let r = lineas.map((p) => p.join(' ').trim()).filter((l) => /[a-z0-9]/i.test(vcNorm(l))).join('\n').trim();
  if (r === '' || vxPrometeGestion(r) || vxModeloNoSabe(r, textoCliente)) return '';
  if (typeof tope === 'number' && r.length > tope) { const o = r.split(/(?<=[.!?…])\s+/); r = ''; for (const x of o) { const n = r === '' ? x : r + ' ' + x; if (n.length > tope) break; r = n; } }
  return r;
}
// FUGAS DEL PROMPT Y AUTOCORRECCIONES EN VOZ ALTA (auditoría del 23/12/2026, punto 3): «Bs... no, en tu caso ARS N» queda en «ARS N»; las oraciones que hablan del prefijo del cliente sin un número detrás, de «es un
// cliente de…», de la moneda «por defecto», del «prompt» o del «catálogo vivo» no salen. Si no queda nada, contesta el código.
const VX_RE_AUTOCORRECCION = /\b(?:bs|ars)\.?(?:\s*\d[\d.,]*)?\s*(?:(?:\.{2,}|…)\s*(?:no|perd[oó]n)\b(?:\s*,?\s*(?:en|para)\s+(?:tu|su)\s+caso\s*[,:]?\s*(?=(?:ars|bs|\$)\s?\.?\s?\d)|\s*,\s*(?=(?:ars|bs|\$)\s?\.?\s?\d))|,\s*(?:no|perd[oó]n)\s*,?\s*(?:en|para)\s+(?:tu|su)\s+caso\s*[,:]?\s*(?=(?:ars|bs|\$)\s?\.?\s?\d))/gi;
const VX_RE_FUGA = /\+\s?(?:54|591)(?![\s-]*\d)|\bes\s+(?:un|una)\s+cliente\s+de\b|\bpor\s+defecto\b[^.!?]{0,60}\b(?:moneda|pesos|bolivianos|bs|ars)\b|\bprompt\b|\bcat[aá]logo\s+vivo\b|\b(?:como|porque|ya que)\s+(?:tu|su)\s+n[uú]mero\s+es\s+de\b|\bseg[uú]n\s+mis\s+(?:instrucciones(?!\s+de\s+uso)|reglas|indicaciones)\b|\bmis\s+instrucciones\b(?!\s+de\s+uso)/i;
// PROMESAS DE LLAMADA O DE PLAZO (política «solo se ofrece lo que se cumple», 21/09/2026): «Te llamamos mañana» no sale aunque el turno pase con recepción (el pase se decide sobre el texto original del modelo).
const VX_RE_CONTACTO = /\b(?:te|le|les) (?:vamos a (?:llamar|escribir|contactar|avisar|responder)|(?:llam|escrib|contact|avis|respond)(?:amos|aremos|emos|eremos|iremos|imos|ara|aran|era|eran|ira|iran|are|ere|ire)\b|llaman\b|llamo\b(?! (?:mas )?la atencion)|aviso (?:luego|despues|mas tarde|manana|cuando|en ))|\b(?:nos comunicaremos|nos pondremos en contacto|se comunicar(?:a|an)|se pondran? en contacto|van a (?:llamar|escribir|contactar)(?:te|le))\b/;
function vxSinOraciones(t, sale, corte) {
  const r = t.split('\n').map((l) => l.split(corte || /(?<=[.!?…])(?<!\b[Aa]v\.)\s+/).filter((o) => !sale(o)).join(' ')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return /[\p{L}\p{N}]/u.test(r) ? r : '';
}
function vxSinFugas(texto) {
  const t = String(texto === undefined || texto === null ? '' : texto).replace(VX_RE_AUTOCORRECCION, '');
  const sale = (o) => VX_RE_FUGA.test(o) || VX_RE_CONTACTO.test(vcNorm(o));
  return VX_RE_FUGA.test(t) || VX_RE_CONTACTO.test(vcNorm(t)) ? vxSinOraciones(t, sale) : t;
}
// Lo que el modelo necesita saber cuando NO hay carrito (auditoría del 23/12/2026: «olvidó el carrito»): el pedido ya anotado y pendiente de pago, y las piezas de las que se venía hablando.
function vxContextoSinCarrito(f, vendibles) {
  const out = [];
  if ((f.aliasEstado === 'pedido' || f.aliasEstado === 'abierto') && f.aliasMontoCent > 0) out.push(vdTextoFijo('promptPedidoAnotado').replace('{MONTO}', vcMonto(f.aliasMontoCent, 'ARS')));
  const ids = [...new Set([].concat(Array.isArray(f.ofrecidos) ? f.ofrecidos : [], Array.isArray(f.mostrados) ? f.mostrados.slice(-3) : []))];
  const nombres = ids.map((id) => (vendibles.find((v) => v.id === id) || {}).nombre).filter((x) => typeof x === 'string').slice(0, 4);
  if (nombres.length) out.push(vdTextoFijo('promptSeHablaDe').replace('{PIEZAS}', () => nombres.join('; ')));
  return out.length ? '\n' + out.join('\n') : '';
}
// El prompt de UN mercado (dato del comercio): una línea marcada «[[AR]]» o «[[BO]]» solo va en ese mercado; las demás van en los dos (moneda, pago y detalle de envío no se cruzan).
function vxPromptDelMercado(texto, mercado) {
  const mio = mercado === 'AR' ? 'AR' : 'BO';
  return String(texto).split('\n').filter((l) => { const m = /^\s*\[\[(AR|BO)\]\]/.exec(l); return m === null || m[1] === mio; }).map((l) => l.replace(/\[\[(?:AR|BO)\]\] ?/, '')).join('\n');
}
// La ficha del turno con lo que el cliente dijo ANTES de tener pedido (`etDatosDichos`): sin piezas en el carrito se anota en la entrega, y al armar el pedido se pide solo lo que falta (el resumen lo muestra para corregir).
function vxConDatosDichos(c) {
  const f = c.ficha;
  if (f.carrito.length > 0 || !c.plan || c.plan.porCodigo === true) return f;
  const dichos = etDatosDichos(c.plan.textoCliente, { modo: (x) => vxFraseDeModo(x, true), nombre: (x) => { const v = vxNombreValido(x, x, 1, c.vendibles, true); return v === '' ? '' : utCapitalizarNombre(v); },
    documento: (t) => { const r = vxCiDelTextoDet(t, false, c.mercado); return r.rotulado ? r.valor : ''; }, celular: (t) => { const r = celExtraer(t, c.mercado); return r.rotulado ? r.valor : ''; } });
  return Object.assign({}, f, { entrega: vxMezclarEntrega(f.entrega, dichos, c.modos) });
}
// EL MODELO NO CONTESTÓ (23/12/2026: «Hola» → «Tuve un inconveniente…»). Un mensaje que es SOLO un saludo, sin pedido en curso, no necesita al modelo: sale la bienvenida por código (el saludo del comercio, la pregunta fija y
// «Ver catálogo», que pone «Armar mensajes»), sin pase ni aviso. Todo lo demás pasa con recepción como siempre.
const VX_RE_SOLO_SALUDO = /^(?:(?:hola|ola|holi|holis|hey|buenas|buenos|buen|dia|dias|tardes|noches|que tal|saludos) ?)+$/;
function vxSinRespuestaDelModelo(c) {
  const f = c.ficha;
  if (!VX_RE_SOLO_SALUDO.test(vcNorm(c.plan.textoCliente)) || f.carrito.length > 0 || f.qrCarrito.length > 0 || f.aliasEstado === 'pedido' || f.aliasEstado === 'abierto') return vxDerivar(c, 'modelo_caido');
  return { aviso: null, tipo: 'modelo', texto: vxIcx.preguntaFija(c), lineas: [], nota: '', entrega: vxEntregaDeFicha(f.entrega), cierre: false, cambio: false, cancelarCobro: false, aparte: false, resumen: '', pide: [], sinModelo: true };
}
// El código de la falla del modelo para el aviso interno: lista cerrada. Nunca su mensaje, ni el texto del cliente, ni nada de la petición.
// `leida`: la respuesta ya leída (con `error` si la llamada falló); `cruda`: la de la API, solo para su `stop_reason`.
function vxCausaDelModelo(leida, cruda) {
  if (!leida || typeof leida !== 'object' || leida.error !== undefined) return 'http';
  const s = cruda && typeof cruda === 'object' ? cruda.stop_reason : '';
  return s === 'max_tokens' || s === 'refusal' ? s : 'vacio';
}
