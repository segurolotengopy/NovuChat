// =============================================================================
// COMPLEMENTO DEL FILTRO DE LA REDACCIÓN DEL MODELO (prefijo `cm`): las mismas reglas, con opciones por dato
// =============================================================================
// Pieza 4 de la migración de los flujos de venta a las piezas comunes (02/12/2026). Se pega DETRÁS de `filtro-redaccion.js` (la pieza base, que este archivo LLAMA: `cmPulirRedaccion` y `cmMotivoDeRechazo`; no la copia ni la reimplementa). Nada de lo que incluyen otros flujos cambia:
// las opciones nuevas viven aquí y no en la pieza, y todas están APAGADAS por omisión. Con todas apagadas, `cmRedaccionConOpciones(texto, base, {})` devuelve lo mismo que `cmPulirRedaccion` cuando el texto pasa `cmMotivoDeRechazo` (y '' cuando no pasa).
// Sin textos ni nombres de un cliente: cada flujo decide cuáles enciende, desde un dato de su tenant.
//
// `base` son las opciones de `cmMotivoDeRechazo` / `cmPulirRedaccion` (las del filtro común). `op` (todas opcionales, apagadas por omisión):
//   norm                       normalizador del flujo (minúsculas, sin tildes, solo letras y cifras) para las reglas de abajo; sin él, `cmNormPalabras`
//   prohibidosNormalizados     lista de RegExp probadas sobre el texto pulido NORMALIZADO con `norm` (la voz de la marca: frases de presión de tiempo, existencias…)
//   prepararRevision           función (texto) => texto: lo que el filtro común REVISA en lugar del texto (el que sale es el pulido). Sirve para una palabra del catálogo que el filtro de pagos confunde
//   montosPermitidos           lista de importes en CENTAVOS (precios del catálogo): todo importe del texto tiene que estar en ella, y ningún total, descuento ni «queda en» con cifra. `null` o ausente: no se revisa
//   maxExclamaciones           número: más signos de cierre «!» que ese número y el texto cae. `null` o ausente: no se revisa
//   sinCostoDeEnvio            true: el modelo no promete ni niega el costo del envío («envío gratis», «sin costo», «el envío cuesta…», «costo del envío», «corre por nuestra cuenta»)
//   promesasEnUsted            true: tampoco promete avisar, llamar ni escribir después en la forma de USTED («le avisaremos», «le haremos saber», «apenas tengamos novedades»)
//   maxEmojis                  número: los emojis que pasan del tope se quitan (el texto sigue saliendo)
//   piezasQueParecenPago       lista de palabras en minúsculas (el catálogo del comercio: «billetera», «cartera»…) que el filtro de datos de pago confunde con una billetera digital: se enmascaran SOLO para esa revisión (el texto que sale es el pulido). «billetera digital / móvil / electrónica / virtual» sigue prohibida siempre
//   cobroAbierto               true: el texto del modelo no habla del cobro (QR, pago, transferencia, depósito, monto) ni da por acreditado nada («ya cayó», «ya se pagó», «llegó», «verificado»): cae y sale el texto fijo. Para el comercio con cobro abierto, donde quien confirma es el banco y el negocio
// Cada opción tiene su prueba negada en `admin/pruebas/core/texto-filtro-redaccion-opciones.test.ts` (apagada = igual que la pieza base; encendida = cambia).
//
// SE FUSIONA CON LA PIEZA BASE cuando los demás flujos que pegan la pieza base se regeneren. Dueño: «Novuchat rearquitectura». Fecha límite: 2027-01-31.

// Texto en minúsculas, sin tildes y con todo lo que no es letra ni cifra convertido en un espacio (el mismo plegado que usan los flujos de venta para probar sus frases).
function cmNormPalabras(t) {
  return String(t === undefined || t === null ? '' : t).normalize('NFKC').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
// Un importe escrito («Bs 1.234,50», «450 Bs», «12.5 bolivianos») a centavos, o null si no se entiende.
function cmCentavos(s) {
  const x = String(s).replace(/\s/g, '');
  const ult = Math.max(x.lastIndexOf('.'), x.lastIndexOf(','));
  let n;
  if (ult >= 0 && x.length - ult - 1 <= 2) n = Number(x.slice(0, ult).replace(/[.,]/g, '') + '.' + x.slice(ult + 1));
  else n = Number(x.replace(/[.,]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}
// Todo importe del texto tiene que ser el PRECIO de una pieza vendible: el modelo no dice totales, descuentos ni cifras inventadas. `permitidos` son centavos.
function cmMontosValidos(texto, permitidos, norm) {
  const n = typeof norm === 'function' ? norm : cmNormPalabras;
  // Un total, un descuento o «queda en / sería» con un número, aunque no diga la moneda, es una cifra que solo dice el código.
  if (/\b(total|subtotal|descuento|rebaja|ahorro|queda(?:ria|n)? en|ser(?:ia|ian)|saldria|en total)\b[^.!?\d]{0,20}\d/.test(n(texto))) return false;
  const lista = new Set(Array.isArray(permitidos) ? permitidos : []);
  const t = String(texto);
  const re = /(?:\bbs\.?\s*|\bbob\s*)(\d[\d.,]{0,15})|(\d[\d.,]{0,15})\s*(?:bs\b\.?|bob\b|bolivianos?)/gi;
  let m;
  while ((m = re.exec(t)) !== null) {
    const c = cmCentavos(m[1] || m[2]);
    if (c === null || !lista.has(c)) return false;
  }
  return true;
}
// El costo del envío (texto NORMALIZADO): cualquier forma de enviar / mandar / despachar / entregar / llevar cerca (6 palabras) de «gratis», «sin costo», «ningún costo», «de regalo», «cortesía», «por nuestra cuenta», en cualquier orden;
// el sustantivo «envío» seguido de costo, cobro o pago; «costo / precio / tarifa del envío» y «no cobramos el envío».
const CM_ENVI = String.raw`(?:envi\w*|mand\w*|despach\w*|entreg\w*|llev\w*|delivery|flete|courier)`;
const CM_NOMBRE_ENVIO = String.raw`(?:envio|envios|delivery|despacho|despachos|flete|courier)`;
const CM_ENVIO_GRATIS = String.raw`(?:gratis|gratuit\w*|sin costo|sin cargo|ningun costo|ningun cargo|de regalo|cortesia|por nuestra cuenta|por cuenta nuestra)`;
const CM_PROHIBIDOS_ENVIO = new RegExp([
  String.raw`\b` + CM_ENVI + String.raw`(?: \w+){0,6} ` + CM_ENVIO_GRATIS + String.raw`\b`,
  String.raw`\b` + CM_ENVIO_GRATIS + String.raw`(?: \w+){0,6} ` + CM_ENVI + String.raw`\b`,
  String.raw`\b` + CM_NOMBRE_ENVIO + String.raw`(?: \w+){0,5} (?:incluid\w*|incluye\w*|cuesta\w*|vale|valen|tiene (?:un )?costo|cobr\w*|pag\w*|cubr\w*|asum\w*|regal\w*|costo|precio|tarifa|valor|cargo)\b`,
  String.raw`\b(?:costo|precio|tarifa|valor|cargo)(?: \w+){0,2} ` + CM_NOMBRE_ENVIO + String.raw`\b`,
  String.raw`\b(?:cobr\w*|pag\w*|cubr\w*|asum\w*|regal\w*)(?: \w+){0,2} (?:el|la|los|las|tu|su|del|al|de) ` + CM_NOMBRE_ENVIO + String.raw`\b`,
].join('|'));
// Solo se ofrece lo que se cumple: ninguna promesa de avisar, llamar, escribir ni contactar después, tampoco en la forma de usted (el filtro común mira sobre todo la de tú). Texto NORMALIZADO.
// Tercera persona y formas de contacto (revisión del PR #1395): «le confirmará…», «nuestro equipo le escribirá», «se pondrá en contacto», «dejo anotado para que ella lo revise». Sin respaldo no se promete; un falso rechazo cae en el texto fijo.
const CM_PROMESAS_USTED_TERCERA = [
  String.raw`\b(?:le|les|te|lo|la|los|las) (?:confirm|escrib|llam|avis|contact|inform|notific|respond)(?:ar|er|ir)(?:a|an)\b`,
  String.raw`\bse (?:comunicar|pondr)(?:a|an)\b`,
  String.raw`\b(?:nos pondremos|nos pondra|(?:le|les|te) pondremos|(?:le|les|te) pongo) en contacto\b`,
  String.raw`\b(?:equipo|encargad[oa]|recepcion|recepcionista|alguien|asesor\w*|personal|administrador\w*|gerente|vendedor\w*|dueno|duena|responsable) (?:\w+ ){0,2}?(?:confirm|escrib|llam|avis|contact|respond|comunic)(?:ar|er|ir)(?:a|an)\b`,
  String.raw`\b(?:lo|la|los|las|le) (?:dejo|dejamos|registro|registramos|anoto|anotamos|apunto|apuntamos)(?: \w+){0,3} para que\b`,
  String.raw`\bdejar(?:lo|la|los|las|le)? (?:\w+ ){0,2}?(?:anotad|registrad|apuntad)[oa]s?\b|\b(?:lo|la|los|las) dejo (?:anotad|registrad|apuntad)[oa]s?\b`,
  String.raw`\bpara que (?:\w+ ){0,3}?(?:lo|la|los|las|le|les|te) (?:revise|revisen|vea|vean|confirme|confirmen|contacte|contacten|llame|llamen|escriba|escriban|atienda|atiendan)\b`,
].join('|');
const CM_PROMESAS_USTED = new RegExp('\\b(?:le|lo|la|les) (?:aviso|avisamos|avisaremos|avisare|llamamos|llamaremos|llamare|escribiremos|escribire|contaremos|contare|confirmaremos|confirmare|contactaremos|contactare|haremos saber|hare saber|informaremos|informare|notificaremos|estaremos avisando|estaremos informando|mantendremos informad\\w*)\\b|\\b(?:apenas|en cuanto|cuando) (?:tengamos|sepamos) (?:novedades|noticias|respuesta|informacion)\\b|\\b(?:nos comunicaremos|nos pondremos en contacto|se comunicara|se pondra en contacto|nos contactaremos|le devolveremos la llamada)\\b|' + CM_PROMESAS_USTED_TERCERA);
// Piezas del catálogo que el filtro de pagos confunde con una billetera digital: la expresión del módulo de venta digital, con su excepción («digital», «móvil»…), ahora también con tilde y en plural («billeteras digitales»), que antes se enmascaraban. Se cachea por contenido de la lista.
let CM_PIEZAS_CACHE = null;
function cmEnmascararPiezas(texto, lista) {
  const fuente = lista.join('|');
  if (CM_PIEZAS_CACHE === null || CM_PIEZAS_CACHE.fuente !== fuente) {
    CM_PIEZAS_CACHE = { fuente: fuente, re: new RegExp('(?:' + fuente + ')(?!s?[\\s\\p{P}]+(?:digital|digitales|movil|móvil|moviles|móviles|electronica|electrónica|electronicas|electrónicas|virtual|virtuales)(?![\\p{L}]))s?', 'giu') };
  }
  // Si hay pago, cobro o QR a tres palabras o menos, la pieza NO se enmascara: el filtro de pagos la revisa tal cual.
  return texto.replace(CM_PIEZAS_CACHE.re, (m, pos, s) => {
    const antes = cmNormPalabras(s.slice(0, pos)).split(' ').slice(-3).join(' ');
    const despues = cmNormPalabras(s.slice(pos + m.length)).split(' ').slice(0, 3).join(' ');
    return /\b(?:pag\w*|cobr\w*|qr)\b/.test(antes + ' ' + despues) ? m : 'pieza';
  });
}
// COBRO ABIERTO (Andres, 07/12/2026; revisión de `seguridad`). Lista MÍNIMA sobre el texto NORMALIZADO (minúsculas, sin tildes). Dos grupos:
//  1) el tema: QR, cobro, pago (pagar, pagué…), transferencia, depósito, monto;
//  2) la acreditación: «cayó», «llegó», «entró» (y plurales), «se pagó / se pagaron», «acreditado», «recibido», «verificado».
// Es deliberadamente ancha: un falso positivo solo manda el texto fijo del flujo; un falso negativo sería decir que un pago entró cuando no lo sabe nadie (NUNCA: quien confirma es el banco y el comercio). Sin nombres de cliente.
const CM_COBRO_ABIERTO = /\b(?:qr|cobro|cobros|cobrar|pago|pagos|pagar|pague|pagamos|transferencia|transferencias|transferir|transferido|deposito|depositos|depositar|depositado|monto|montos|cayo|cayeron|llego|llegaron|entro|entraron|se pago|se pagaron|acreditad[oa]s?|acreditar|recibid[oa]s?|verificad[oa]s?|ingreso|ingresaron|ingresad[oa]s?|reflej\w*|ya aparecen?|abonad[oa]s?|abono|abonos|cancelo|cancelaron|recepcionad[oa]s?|dinero|transaccion|en (?:la|su|tu|nuestra|mi) cuenta)\b/;
// Un carácter de formato invisible (U+200B, U+00AD…) puede unir dos palabras o partir una: se revisan las DOS lecturas, como separador y borrado, y basta que una coincida.
function cmLecturas(t, norm) {
  const s = String(t);
  return /\p{Cf}/u.test(s) ? [norm(s), norm(s.replace(/\p{Cf}/gu, ''))] : [norm(s)];
}
const cmAlguna = (t, norm, re) => cmLecturas(t, norm).some((x) => re.test(x));
// A lo más `max` emojis por mensaje: los demás se quitan.
function cmLimitarEmojis(texto, max) {
  let n = 0;
  return String(texto).replace(/\p{Extended_Pictographic}\uFE0F?/gu, (e) => (++n <= max ? e : '')).replace(/[ \t]{2,}/g, ' ').trim();
}
// El modelo a veces escribe entidades HTML («&iacute;») aunque el prompt lo prohíbe: se decodifican las comunes antes de revisar el texto.
const CM_ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', Uuml: 'Ü', iexcl: '¡', iquest: '¿' };
function cmDecodificarEntidades(t) {
  return String(t === undefined || t === null ? '' : t).replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z]{2,8});/g, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 31 && n < 0x10ffff ? String.fromCodePoint(n) : ''; }
    return Object.prototype.hasOwnProperty.call(CM_ENTIDADES, e) ? CM_ENTIDADES[e] : m;
  });
}
// El texto del modelo, revisado: devuelve el texto listo o '' (entonces sale el texto fijo del flujo). El orden es el de siempre: pulir, voz de la marca, filtro común, importes, exclamaciones, envío, promesas en usted y emojis.
function cmRedaccionConOpciones(texto, base, op) {
  const o = op !== null && typeof op === 'object' ? op : {};
  const crudo = typeof texto === 'string' ? texto.trim() : '';
  if (crudo === '') return '';
  const norm = typeof o.norm === 'function' ? o.norm : cmNormPalabras;
  const pulido = cmPulirRedaccion(crudo, base);
  if (pulido === '') return '';
  if (Array.isArray(o.prohibidosNormalizados) && o.prohibidosNormalizados.some((re) => cmAlguna(pulido, norm, re))) return '';
  if (o.cobroAbierto === true && cmAlguna(pulido, norm, CM_COBRO_ABIERTO)) return '';
  let revisable = typeof o.prepararRevision === 'function' ? o.prepararRevision(pulido) : pulido;
  if (Array.isArray(o.piezasQueParecenPago) && o.piezasQueParecenPago.length > 0) revisable = cmEnmascararPiezas(revisable, o.piezasQueParecenPago);
  if (cmMotivoDeRechazo(revisable, base) !== '') return '';
  if (Array.isArray(o.montosPermitidos) && !cmMontosValidos(pulido, o.montosPermitidos, norm)) return '';
  if (Number.isInteger(o.maxExclamaciones) && (pulido.match(/!/g) || []).length > o.maxExclamaciones) return '';
  if (o.sinCostoDeEnvio === true && cmAlguna(pulido, norm, CM_PROHIBIDOS_ENVIO)) return '';
  if (o.promesasEnUsted === true && cmAlguna(pulido, norm, CM_PROMESAS_USTED)) return '';
  return Number.isInteger(o.maxEmojis) ? cmLimitarEmojis(pulido, o.maxEmojis) : pulido;
}
