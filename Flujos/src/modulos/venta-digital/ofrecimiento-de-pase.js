// OFRECER RECEPCIÓN CON UNA CONDICIÓN DE VENTA (módulo Venta digital, prefijo `op`; botón de Andres, 28/12/2026: «Pasar solo si acepta»). «Si buscas por mayor, te paso con recepción» ofrece: sale completo y en ESE turno no pasa ni avisa.
// El CÓDIGO recuerda en la ficha que ofreció (nunca el modelo) y el turno siguiente pasa si el cliente acepta o cumple la condición. 0 mensajes agregados. Dato del comercio `ofrecimientoSinPase: "true"`; ausente, todo sigue igual.
// EN LA DUDA, PASA. El pase se retiene SOLO si se cumplen las tres cosas; en cualquier otro caso pasa y avisa como sin esta pieza (revisión del 29/12/2026: un vocabulario de palabras sueltas dejaba callados pagos y pedidos de persona):
//   1. el ofrecimiento es de una clase cerrada (por mayor, ciudad del envío, monto exacto del envío, capacidad del equipo), detrás del pase no queda nada o queda para qué es, y la respuesta no declara un dato que falta ni trae otra promesa;
//   2. el mensaje del cliente ES, entero, una consulta de compra (precio, disponibilidad, modelos, capacidad, envío antes de comprar): `opClienteCompra`;
//   3. no hay un pedido, un QR ni un alias en curso, (`opPedidoEnCurso`; lo aplica quien llama).
// Tampoco se retiene si un «sí» del cliente no se podría entender, porque la respuesta trae otra pregunta de sí o no.
//   opPasaSiempre(texto, cliente, marca) → ¿hay un ofrecimiento, también en pregunta, y el cliente, la respuesta o la marca `quiereHablar` del modelo hablan de algo que ve una persona?
//   opSinOfrecimientos(texto, cliente)   → el texto sin los ofrecimientos que se retienen, para que el detector de promesas mire solo lo demás. `cliente`: lo que escribió en este turno.
//   opRecuerdo(texto)                    → { f, c, k, s } del último ofrecimiento que salió, o null. `s`: un «sí» a secas lo acepta (no hay otra pregunta de sí o no en el mensaje).
//   opDeFicha(x)                         → el recuerdo leído de la ficha, saneado (o null).
//   opPedidoEnCurso(ficha)               → con un pedido, un QR o un alias abierto no se retiene, no se recuerda ni se acepta nada: el ofrecimiento pasa y avisa como sin esta pieza, y un «sí» es del pedido.
//   opAcepta(recuerdo, texto, o)         → ¿el mensaje del cliente acepta? `o`: { nombraPieza, nombraLugar }.
//   opSigue(recuerdo, texto, ahora, caduca, nombraPieza) → el ofrecimiento del envío que sigue esperando la ciudad, o null.
//   opDestino(texto)                     → ¿nombra un destino por su forma («a Rafaela», «soy de Posadas»)?
const OP_ALGUIEN = '(?:recepcion|equipo|personas?|alguien|asesor(?:a|es)?|vendedor(?:a|es)?|encargad[oa]s?|agente|humano)';
const OP_VERBO = '(?:(?:te|le|lo|la) (?:lo |la )?(?:paso|pasamos|derivo|derivamos|comunico|comunicamos|conecto|conectamos|transfiero|transferimos|confirmo|confirmamos|consulto|consultamos|cotizo|cotizamos|verifico|verificamos|reviso|revisamos)|lo (?:consulto|confirmo|cotizo|verifico|reviso)'
  + '|(?:te|le|lo|la) (?:puedo|podemos|podria|podriamos) (?:tambien )?(?:pasar|derivar|comunicar|conectar|transferir)|(?:puedo|podemos|podria|podriamos) (?:pasar|derivar|comunicar|conectar|transferir)(?:te|le|lo|la)|que (?:te|le) (?:pase|pasemos|derive|derivemos|comunique|comuniquemos|conecte|conectemos)|(?:te|le) ayudo a [a-z]+)';
const OP_PASE = new RegExp('\\b' + OP_VERBO + '\\b(?:(?! (?:y|o|pero) )[^.;:!?\\n]){0,70}?\\bcon (?:[a-z]+ ){0,3}?' + OP_ALGUIEN + '\\b(?: de (?:recepcion|ventas|la tienda))?');
// La misma oferta en tercera persona: «lo confirma nuestro equipo de recepción», «recepción te lo cotiza». Escribir, llamar o enviar («recepción te escribirá») sigue siendo una promesa.
const OP_LO_VE = '(?:(?:te |le )?(?:lo|la|los|las) (?:confirma|cotiza|verifica|revisa|consulta)n?)';
const OP_QUIEN = '(?:(?:nuestr[oa]s?|el|la|un|una) )?' + OP_ALGUIEN + '\\b(?: de (?:recepcion|ventas|la tienda))?';
const OP_TERCERO = new RegExp('\\b' + OP_LO_VE + ' (?:directamente )?' + OP_QUIEN + '|\\b' + OP_QUIEN + ' ' + OP_LO_VE + '\\b');
const OP_FALTA_DATO = /\b(?:desconozco|desconocemos|ignoro)\b|\b(?:no|tampoco) (?!(?:tenemos|manejamos|trabajamos|vendemos|hay|incluyen?|esta|estan|es|son|necesitas?|requieren?|la mano)\b)|\b(?:no|sin) [^.!?\n]{0,60}\b(?:datos?|informacion|detalles?|confirma\w*|especific\w*|certeza|exact\w*|clar[oa])\b/;
const OP_POR_MAYOR = /\b(?:(?:al |por )?mayor(?:ista|istas|eo)?|reven\w*|cantidad(?:es)?|varias|varios|muchas|volumen|negocio|empresa|unidades)\b/;
const OP_CIUDAD = /\b(?:me|nos) (?:dices|cuentas|indicas|das|pasas|confirmas|compartes)\b.*\b(?:ciudad|localidad|provincia|destino|donde|zona|lugar)\b/;
// Minúsculas y sin tildes, letra por letra: los índices valen también en el original («sí» se distingue de «si»).
function opLlano(t) { return Array.from(String(t === undefined || t === null ? '' : t).normalize('NFC')).map((x) => { const y = x.normalize('NFD')[0].toLowerCase(); return x.length === 1 && y.length === 1 ? y : ' '.repeat(x.length); }).join(''); }
function opNorm(t) { return opLlano(t).replace(/[^a-z0-9ñ]+/g, ' ').trim(); }
// La condición: un «si» sin tilde que abre la cláusula («para saber si…» y «no sé si…» no la abren) o que va pegado al pase, sin signos entre medio («te paso con recepción si buscas por mayor»).
function opCondicion(original, llano, desde, hasta) {
  const tramo = llano.slice(desde, hasta), re = /\bsi\s+/g;
  for (let m; (m = re.exec(tramo)) !== null;) {
    const antes = tramo.slice(0, m.index), c = tramo.slice(m.index + m[0].length).replace(/[\s,:.!?…(–—-]+$/, '');
    if (/^s[íÍ]/i.test(original.slice(desde + m.index, desde + m.index + 2)) || !(desde > 0 ? /^[^,;:.!?]*$/.test(antes) : /(?:^|[^a-z0-9\s]|\b(?:y|o|pero|ademas))\s*$/.test(antes))) continue;
    if (c !== '' && !/^[,;]|;/.test(c)) return c;
  }
  return '';
}
// Una oración: { c: la condición ('' si es una pregunta), doble: la pregunta trae otra opción } si ofrece; null si no ofrece o promete algo más.
function opOfrece(o) {
  const original = String(o).normalize('NFC'), llano = opLlano(original);
  const m = OP_PASE.exec(llano) || OP_TERCERO.exec(llano);
  if (!m) return null;
  const fin = m.index + m[0].length, abre = Math.max(original.lastIndexOf('¿', m.index), -1);
  const pregunta = /\?/.test(original.slice(fin)) && (abre >= 0 || /\b(?:quieres|quiere|deseas|desea|prefieres|prefiere|gustaria|parece)\b/.test(llano.slice(0, m.index)));
  const antes = opCondicion(original, llano, 0, m.index), despues = antes === '' ? opCondicion(original, llano, fin, llano.length) : '';
  const c = antes || despues;
  if (c === '' && !pregunta) return null;
  const cola = opNorm(llano.slice(fin)), fuera = despues === '' ? cola : cola.slice(0, cola.length - opNorm('si ' + despues).length).trim();
  return { c: c, doble: pregunta && / o\s/.test(llano.slice(abre + 1, m.index)), resto: original.slice(0, m.index), limpio: fuera === '' || opFinalidad(fuera) };
}
function opEsOfrecimiento(o, palabras) { const x = opOfrece(o); return x !== null && x.limpio && rxClaseDeOracion(x.resto, palabras) !== 'gestion' && !OP_PASE.test(opLlano(x.resto)) && !OP_TERCERO.test(opLlano(x.resto)) ? x : null; }
// 1. LAS TRES CLASES DE CONDICIÓN, enteras: «buscas compras al por mayor», «me dices a qué ciudad sería», «tu espacio es muy grande».
function opSolo(n, palabras) { return n !== '' && n.split(' ').every((w) => palabras.has(w)); }
const OP_MAYORISTA = new Set('al algo buscas busca buscan cantidad cantidades compra compras comprar con cotizar de desea deseas en es especiales eso grande grandes la lo mayor mayores mayorista mayoristas mayoreo muchas necesita necesitas negocio o para pedido por precio precios productos que quiere quieres reventa revender segun son tambien tu un una unidades varias vendemos venta volumen y'.split(' '));
const OP_CONDICION_MAYOR = /^(?:lo que )?(?:buscas?|necesitas?|quieres?|deseas?|compras) /;
const OP_CONDICION_CIUDAD = /^(?:me|nos) (?:dices|cuentas|indicas|das|pasas|confirmas|compartes) (?:(?:que|cual) (?:producto|equipo|modelo)(?: (?:te interesa|buscas|quieres|necesitas))? y )?(?:(?:a|en|para) )?(?:que|tu|la|su) (?:ciudad|localidad|provincia|destino|zona)(?: o (?:ciudad|localidad|provincia))?(?: (?:(?:de|en) )?(?:argentina|bolivia))?(?: (?:seria|es|estas|lo necesitas|lo quieres|quieres que llegue|te lo llevarias))?$/;
const OP_CONDICION_CAPACIDAD = /^(?:(?:tu|su) (?:espacio|ambiente) es (?:muy |mas )?(?:grande|amplio)|(?:necesitas?|buscas?|quieres?) (?:(?:mas|mayor|otra) (?:capacidad|potencia)|algo mas grande))(?: que eso)?$/;
// La voluntad de saber cuánto cuesta el envío: «Si quieres el monto exacto para tu ciudad, te paso con recepción» (29/12/2026).
const OP_CONDICION_MONTO = /^(?:quieres|deseas|necesitas) (?:(?:saber|conocer|confirmar) )?(?:el|un) (?:monto|costo|precio|valor)(?: exacto)?(?: (?:del|de) envio)?(?: exacto)? (?:para|a|hasta) (?:tu|la) (?:ciudad|localidad|provincia|zona)$/;
const OP_TEMA_ENVIO = /\b(?:envi\w*|encomiendas?|flete|transporte|delivery)\b/;
const OP_LLEVA_ENVIO = /\b(?:cuanto|costo|monto|precio|valor|sale|cuesta|vale|tarifa|cotiz\w*)\b.*\b(?:envi\w*|encomienda|flete|mandar\w*|llega\w*)\b|\b(?:envi\w*|encomienda|flete)\b.*\b(?:cuanto|costo|monto|precio|valor|sale|cuesta|vale|cotiz\w*)\b/;
// Delante de la condición, en la misma oración, solo se admite de qué depende el costo: «El costo exacto depende del tamaño del equipo y tu localidad; si me dices…».
const OP_DEPENDE = /^[^a-z0-9]*(?:el )?(?:costo|precio|monto|valor)(?: exacto)?(?: del envio)? (?:depende|varia segun)(?: (?:del?|la|el|tu|su|y|tamano|peso|equipo|producto|localidad|ciudad|provincia|destino))+$/;
// Lo que pide la condición ya está en el mensaje del cliente: preguntó cuánto cuesta el envío, o dijo su provincia y solo faltaba la ciudad. Entonces no se espera nada: pasa.
function opYaCumplida(c, cliente) { const n = opNorm(cliente), k = opNorm(c); return OP_CONDICION_MONTO.test(k) && OP_LLEVA_ENVIO.test(n) || OP_CONDICION_CIUDAD.test(k) && !/\b(?:producto|equipo|modelo)\b/.test(k) && OP_PROVINCIA.test(n); }
function opNueva(c) { const n = opNorm(c); return OP_CONDICION_MONTO.test(n) || OP_CONDICION_CIUDAD.test(n) && /^(?:me|nos) \w+ (?:que|cual) (?:producto|equipo|modelo) (?!te interesa)/.test(n); }
function opComercial(c) { const n = opNorm(c).replace(/ tambien$/, ''); return OP_CONDICION_MONTO.test(n) || OP_CONDICION_CIUDAD.test(n) || OP_CONDICION_CAPACIDAD.test(n) || OP_CONDICION_MAYOR.test(n) && OP_POR_MAYOR.test(n) && opSolo(n, OP_MAYORISTA); }
// Detrás del pase, nada o para qué es («para cotizarte precios mayoristas»). «…y te damos un descuento», «…así te contactan hoy» o «…porque ya confirmaron tu pago» afirman o prometen algo más.
const OP_FIN = /^para (?:que (?:te )?(?:(?:lo |la )?(?:asesoren?|cotice|coticen|confirmen?|orienten?|revisen?|evaluen?)|den)|asesorar(?:te|le)?|atender(?:te|le)|ayudar(?:te|le)|confirmar(?:te|le|lo)?|consultar(?:lo)?|cotizar(?:te|le|lo|los|las|telo|selo)?|dar(?:te|le)|evaluar(?:lo)?|orientar(?:te|le)|revisar(?:los?|las?)?|ver(?:lo)?)(?: |$)/;
const OP_FIN_RESTO = new Set('a ajusta al argentina bolivia busques cantidades cantidad capacidad caso con contigo cuadrados de del detalle el ese envio espacio especiales exacta exacto informacion interesen la las lo los mayor mayorista mayoristas mejor metros modelo monto necesitas necesites opcion opciones otra otras por potencia precio precios producto productos que quieras requieras se segun sobre tamano te tu una y'.split(' '));
function opFinalidad(n) { const m = OP_FIN.exec(n), resto = m ? n.slice(m[0].length).trim() : ''; return m !== null && !/\btu (?!caso|espacio|tamano)/.test(n) && (resto === '' || opSolo(resto, OP_FIN_RESTO)); }
// Otra promesa en el resto de la respuesta: alguien del comercio hará algo («ellos te avisan mañana», «te llaman hoy»).
const OP_PROMETEN = /\brecepcion\b|\bnuestro equipo\b|\bya (?:pase|avise|[a-z]+mos)\b|\b(?:ellos|ellas)\b|\b(?:te|le|les|lo|la) (?:(?:lo|la|van a|va a) )?(?:contact|avis|llam|escrib|respond|respuest|confirm|cotiz|asesor|atiend|atend|ayud|mand|envi|busc|devolv|devuelv|habl)\w*(?:n|ra|r)\b/;
// 2. LA CONSULTA DE COMPRA: el mensaje se parte en preguntas y cada parte tiene que ser, ENTERA, una de estas formas. Una palabra de más («ya», «mi», «otro», un reclamo, una falta de ortografía) y no lo es.
const OP_PIEZA = '(?:aires?(?: acondicionados?)?(?: split)?(?: inverter)?|televisor(?:es)?|teles?|smart tv|parlantes?|heladeras?|refrigerador(?:es)?|freezers?|lavadoras?|equipos?|productos?|modelos?)';
const OP_MEDIDA = '(?:(?:de )?\\d+ ?(?:btu|frigorias|fg|pulgadas|litros|m2|metros(?: cuadrados)?))';
const OP_ESPACIO = '(?:(?:un |una |mi )?(?:ambiente|espacio|sala|cuarto|dormitorio|oficina|local|casa|habitacion)(?: (?:grande|chico|pequeno))?(?: ' + OP_MEDIDA + ')?|' + OP_MEDIDA + ')';
const OP_LUGAR = '(?:argentina|bolivia|mi ciudad|otra ciudad|todo el pais|provincia|provincias|otras ciudades)';
const OP_PROVINCIAS = '(?:salta|jujuy|tucuman|cordoba|santa fe|buenos aires|caba|mendoza|san juan|san luis|catamarca|la rioja|santiago del estero|chaco|corrientes|misiones|formosa|entre rios|la pampa|neuquen|rio negro|chubut|santa cruz|tierra del fuego|la paz|cochabamba|tarija|potosi|sucre|chuquisaca|oruro|beni|pando)';
const OP_PROVINCIA = new RegExp('\\b' + OP_PROVINCIAS + '\\b');
const OP_CONSULTAS = [
  '(?:(?:soy|somos|escribo|consulto) )?(?:de|desde) ' + OP_PROVINCIAS + '(?: (?:argentina|bolivia))?',
  '(?:necesito|quiero|quisiera|me (?:pasas|pasan|mandas|envias|compartes)) (?:el |su |tu )?catalogo con (?:los )?precios',
  '(?:(?:para|quiero|quisiera|queria) )?consultar (?:(?:x|por|sobre) )?(?:el |los )?precios?(?: de (?:los |sus )?' + OP_PIEZA + ')?(?: para (?:importar|llevar|comprar|enviar) (?:a|en|desde) ' + OP_LUGAR + ')?',
  '(?:cual es |que )?(?:el |los )?(?:precios?|costo)(?: (?:tiene|tienen))?(?: (?:de(?:l)?|por) (?:(?:el|la|los|las|un|una) )?' + OP_PIEZA + '(?: ' + OP_MEDIDA + ')?)?',
  'cuanto (?:cuestan?|valen?|salen?)(?: (?:el|la|los|las|un|una) ' + OP_PIEZA + '(?: ' + OP_MEDIDA + ')?)?',
  '(?:los |el )?precios?(?: publicados?)? (?:son|es) (?:por unidad|unitarios?)',
  '(?:hay|tienen|cual es|existe) (?:un |el )?minimo(?: de (?:unidades|compra|piezas))?(?: (?:para|por) (?:comprar|compra))?',
  '(?:tienen|tienes|hay|venden|vendes|manejan) (?:un |una |unos |unas )?' + OP_PIEZA + '(?: ' + OP_MEDIDA + ')?(?: (?:disponibles?|en stock))?',
  'que ' + OP_PIEZA + '(?: ' + OP_MEDIDA + ')? (?:tienen|tienes|hay|venden|vendes)(?: disponibles?)?',
  '(?:(?:esta|estan|hay) disponibles?|son (?:nuevos|nuevas|originales))',
  '(?:me )?(?:pasas|pasa|pasan|muestras|mandas|envias|compartes) (?:el |su |tu )?catalogo', '(?:quiero|quisiera) ver (?:el |su )?catalogo', 'catalogo',
  '(?:que ' + OP_PIEZA + '|cual) (?:me )?(?:recomiendan|recomiendas|recomienda|conviene|sirve)(?: para ' + OP_ESPACIO + ')?',
  '(?:busco|buscamos|estoy buscando|quiero|quisiera|necesito|me interesa)(?: (?:ver|comprar))? (?:un |una |unos |unas )?' + OP_PIEZA + '(?: ' + OP_MEDIDA + ')?(?: para ' + OP_ESPACIO + ')?',
  '(?:' + OP_PIEZA + ' )?' + OP_MEDIDA + '(?: (?:necesito|busco|quiero))?', '(?:necesito|busco|quiero) ' + OP_MEDIDA,
  'para ' + OP_ESPACIO + '(?: (?:que ' + OP_PIEZA + '|cual) (?:me )?(?:recomiendan|recomiendas|recomienda|conviene|sirve))?',
  '(?:hacen|hace|tienen|realizan|hay) envios?(?: (?:a|para|hasta) ' + OP_LUGAR + ')?', 'envian (?:a|para|hasta) ' + OP_LUGAR,
  'cuanto (?:cuesta|vale|sale) (?:el )?envio (?:a|para|hasta) ' + OP_LUGAR, '(?:me das |quiero |dame )(?:info|informacion) (?:de|para|sobre) envios? a ' + OP_LUGAR,
];
const OP_ES_CONSULTA = new RegExp('^(?:' + OP_CONSULTAS.join('|') + ')$');
const OP_SALUDO = /^(?:(?:hola|buenas|buenos|buen|dias?|tardes|noches|como estas|como estan|por favor)(?: |$))+/;
const OP_DESPIDE = /(?:(?:^| )(?:por favor|porfa|x ?favor|gracias|muchas gracias))+$/;
function opClienteCompra(t) {
  const partes = opLlano(String(t === undefined || t === null ? '' : t).replace(/²/g, '2')).replace(/(\d)[.,](?=\d{3}(?!\d))/g, '$1').split(/[?¿!¡;\n]|\.(?!\d)|\by\b/)
    .map((x) => opNorm(x).replace(OP_SALUDO, '').replace(OP_DESPIDE, '').trim()).filter((x) => x !== '');
  return partes.length > 0 && partes.every((x) => OP_ES_CONSULTA.test(x));
}
// LO QUE PASA SIEMPRE, también si el asistente solo pregunta «¿quieres que te pase…?»: el cliente habla de ayuda, urgencia, daño, accidente, falla, un pago hecho o un pedido que no recibió; o la respuesta lamenta, se disculpa o nombra un problema.
const OP_GRAVE = /\b(?:ayud\w*|auxilio|socorro|urgen\w*|emergenc\w*|peligr\w*|accident\w*|humo|humea\w*|quem\w*|incendi\w*|fuego|chisp\w*|explot\w*|explosion|electrocut\w*|electric[oa]|descarga|cortocircuito|corto circuito|lastim\w*|herid\w*|hiri\w*|golpe\w*|cay[oe]\w*|hospital\w*|medico|doctor\w*|sangr\w*|muert\w*|amenaz\w*|rob[oa]\w*|policia|denunci\w*|abogad\w*|queja\w*|reclam\w*|estaf\w*|enga[nñ]\w*|devol\w*|devuelv\w*|reembols\w*|(?:no|nunca|todavia no|aun no) (?:me |nos |se |lo |la |ha |han )*(?:lleg|recib|funciona|enciend|prend|anda|sirve|entreg|enfri|calient|confirm|respond|contest)\w*|dejo de|dejaron de|dan[oa]d\w*|da[nñ]os?|rot[oa]s?|raja\w*|quebra\w*|gotea\w*|defect\w*|fall[aeo]\w*|averi\w*|molest[oa]s?|problemas?|inconvenient\w*|rechazad\w*|error|equivocad\w*|(?:muy|tan) mal|(?:dinero|plata)|yape\w*|otro color|pague|pagamos|pagado|(?:hice|hicimos|hicieron|realice|mande|envie) (?:el |un |la |una |mi )?(?:pago|deposito|transferencia|abono)|transferi|transferimos|deposite|abone|cobraron|(?:transferencia|cobro|pago) doble|dos veces|comprobante)\b/;
const OP_LAMENTA = /\b(?:lament\w*|lo siento|sentimos|siento (?:mucho|que)|disculp\w*|perdon\w*|que pena|problemas?|inconvenient\w*|emergencia|urgencia|accidente|reclamos?|quejas?|averi\w*|fall[ao]s?)\b/;
// `cliente`: lo que escribió en este turno. `marca`: el modelo marcó `quiereHablar`.
function opPasaSiempre(texto, cliente, marca) {
  if (marca !== true && !OP_GRAVE.test(opNorm(cliente)) && !OP_LAMENTA.test(opNorm(texto).replace(/\b(?:no hay|sin|ningun) (?:ningun )?(?:problemas?|inconvenient\w*)\b/g, ' '))) return false;
  return rxLineasUnidas(texto).some((l) => rxPartes(l).some((o) => opOfrece(o) !== null));
}
// Lo que la oración dice antes del pase: nada más que la condición o, delante de ella, de qué depende el costo del envío.
function opSoloCondicion(l) {
  const m = /^([^]*?)(?:;|,|\.)\s*(si [^]*)$/.exec(l);
  return /^[^a-z0-9]*(?:(?:y|o|pero|ademas),? )?(?:si [^]*)?$/.test(l) || m !== null && OP_DEPENDE.test(m[1].replace(/\//g, ' ')) && !/[;.]/.test(m[2]);
}
function opSinOfrecimientos(texto, cliente, palabras) {
  if (OP_FALTA_DATO.test(opLlano(texto)) || !opClienteCompra(cliente)) return texto;
  const r = opRecuerdo(texto, palabras), queda = rxLineasUnidas(texto).map((l) => rxPartes(l).filter((o) => { const x = opEsOfrecimiento(o, palabras); return x === null || !opComercial(x.c) || opYaCumplida(x.c, cliente) || !opSoloCondicion(opLlano(x.resto)); }).join(' ')).join('\n');   // lo que la oración diga antes de la condición («Ya avisé a recepción, y si…») se queda, y pasa
  const varios = rxLineasUnidas(texto).flatMap((l) => rxPartes(l)).map((o) => opEsOfrecimiento(o, palabras)).filter((x) => x !== null);
  if (varios.length > 1 && varios.some((x) => opNueva(x.c))) return texto;   // la ficha recuerda UNO: con dos distintos, un «sí» no diría cuál
  return r === null || !r.s || OP_PROMETEN.test(opNorm(queda)) ? texto : queda;
}
function opPideMayor(n) { return /\b(?:(?:por|al) (?:el )?mayor|mayorista\w*|mayoreo|reven\w*|para (?:mi |un |el |nuestro )?negocio|varias unidades)\b/.test(n) || /\b(?:[5-9]|\d{2,4}) (?:unidades|piezas|cajas|equipos|aires|televisores)\b/.test(n); }
function opRecuerdo(texto, palabras) {
  const partes = rxLineasUnidas(texto).flatMap((l) => rxPartes(l)), ofrece = partes.map((o) => opEsOfrecimiento(o, palabras));
  const i = ofrece.reduce((u, x, k) => (x ? k : u), -1);
  if (i < 0) return null;
  // Una pregunta con «cuál», «qué», «cuántos»… no se contesta con «sí»; cualquier otra, sí: entonces el «sí» a secas es de ella.
  const otra = partes.some((o, k) => ofrece[k] === null && /\?/.test(o) && !/^\s*(?:(?:a|en|para|de|con|por) )?(?:que|cual|cuales|cuant[oa]s?|donde|como|cuando)\b/.test(opLlano(o.slice(o.lastIndexOf('¿') + 1))));
  const c = opNorm(ofrece[i].c);
  return { f: partes[i].trim().replace(/[\s.]+$/, '').slice(0, 160), c: c.slice(0, 160), k: OP_POR_MAYOR.test(c) ? 'mayor' : OP_CIUDAD.test(c) ? 'ciudad' : OP_CONDICION_MONTO.test(c) ? 'monto' : '', s: !otra && !ofrece[i].doble };
}
function opDeFicha(x) { return x && typeof x === 'object' && typeof x.f === 'string' && x.f !== '' && typeof x.c === 'string' ? { f: x.f.slice(0, 160), c: x.c.slice(0, 160), k: x.k === 'mayor' || x.k === 'ciudad' || x.k === 'monto' ? x.k : '', s: x.s === true, ...(x.ms > 0 ? { ms: x.ms } : {}), ...(x.p === true ? { p: true } : {}) } : null; }
// El ofrecimiento vale un rato: `antes`, la hora del mensaje anterior del cliente; sin ella, no vale.
function opVigente(antes, ahora, caduca) { return antes > 0 && ahora - antes <= caduca; }
function opPedidoEnCurso(f) { return (f.carrito || []).length > 0 || (f.qrCarrito || []).length > 0 || f.aliasEstado === 'pedido' || f.aliasEstado === 'abierto'; }
// Confirmar, pagar o elegir un producto no acepta un ofrecimiento, salvo que repita su condición.
const OP_ES_DEL_PEDIDO = /\b(?:confirm\w*|pag\w*|abon\w*|pedido|qr|compre|(?:lo|la|los|las) (?:quiero|llevo|compro)|quiero (?:un[oa]?|el|la|los|las|ese|esa|este|esta)|llevo|compro)\b/;
const OP_ASIENTE = /^(?:(?:ah|hola|bueno|muy bien|buenas) )*(?:si[si]*p?|dale|claro|por ?supuesto|va|por ?favor|porfa|porfis|de acuerdo|esta bien|me parece|de una|oka?y?|listo|perfecto|genial|excelente|adelante|acepto|bueno|me gustaria|quisiera eso|hagale|hazlo)\b/;
const OP_CORTESIA = /\b(?:si[si]*p?|dale|claro|supuesto|va|que|por|favor|porfavor|porfa|porfis|de|acuerdo|esta|bien|me|parece|una|oka?y?|listo|perfecto|genial|excelente|adelante|acepto|ya|bueno|muy|muchas|gracias|gustaria|quisiera|quiero|eso|ah|hola|buenas|hagale|hazlo|ayudame|ayudas|ayuden)\b/g;
const OP_RECHAZA = /^(?:no|nop|nada|ningun[oa]?|todavia no|aun no|mas tarde|luego|despues|gracias)\b|\bno (?:gracias|hace falta|es necesario|por ahora|quiero|necesito|busco)\b/;
const OP_OTRO_TEMA = /\b(?:precios?|cuesta\w*|valen?|catalogo|fotos?|btu|frigorias|envios?|modelos?|garantias?|pagar|qr|direccion|horarios?|instalacion)\b/;
function opAcepta(r, texto, o) {
  const n = opNorm(texto);
  if (!r || n === '' || OP_RECHAZA.test(n)) return false;
  if (/\b(?:pasame|pasarme|comunicame|derivame|conectame|recepcion)\b/.test(n)) return true;
  if ((r.k === 'ciudad' || r.k === 'monto') && (o.nombraLugar === true || OP_PROVINCIA.test(n) || opDestino(texto))) return true;
  if (r.k === 'monto' && (OP_LLEVA_ENVIO.test(n) || /\b(?:monto|costo|exacto)\b/.test(n))) return true;   // «¿cuánto sale el envío?» es querer el monto
  const asiente = OP_ASIENTE.test(n), resto = n.replace(OP_CORTESIA, ' ').replace(/\s+/g, ' ').trim();
  if (/[?¿]/.test(String(texto)) || /^(?:que|cual|cuales|cuanto|cuanta|como|donde|cuando|tienen|tienes|hay|hacen|aceptan)\b/.test(resto) || /\b(?:pero|cuanto|cual)\b/.test(n)) return false;
  // Cumple la condición: por mayor (o una cantidad), o la palabra con la que termina la condición («…es muy grande» → «sí, es grande»).
  if (r.k === 'mayor' && (opPideMayor(n) || asiente && (OP_POR_MAYOR.test(n) || /\b(?:[2-9]|\d{2,4}) (?:unidades|piezas|cajas|equipos|aires|televisores)\b/.test(n)))) return true;
  const ultima = r.c.split(' ').filter((w) => w.length >= 5).pop() || '';
  if (r.k === '' && ultima !== '' && n.split(' ').some((w) => w.length >= 5 && w.slice(0, 6) === ultima.slice(0, 6))) return true;
  if (OP_ES_DEL_PEDIDO.test(n)) return false;   // después de la condición cumplida: «sí, quiero pagar con tarjeta» repite lo ofrecido; «sí, confirmo» es del pedido
  if ((r.k === 'ciudad' || r.k === 'monto' && !new RegExp('\\b' + OP_PIEZA + '\\b').test(resto)) && r.p !== true && resto !== '' && resto.split(' ').length <= 5 && o.nombraPieza !== true && !/\d/.test(resto) && !OP_OTRO_TEMA.test(resto)) return true;   // «a Rafaela», una ciudad que la lista del comercio no trae
  if (resto === '') return asiente && r.s && !/^(?:oka?y?|bueno|listo|perfecto|genial|excelente|ya|esta bien) (?:muchas )?gracias$/.test(n);
  return asiente && r.s && resto.split(' ').length <= 6 && o.nombraPieza !== true && !/\d/.test(resto) && !OP_OTRO_TEMA.test(resto);
}
// El ofrecimiento del envío sigue esperando la ciudad aunque el cliente pregunte otra cosa en medio (hasta que caduque, o hasta que lo rechace): devuelve el recuerdo para el turno siguiente, o null.
// Un «sí» ya no es suyo (`s: false`); y si en medio hubo otra cosa que elegir el producto (`p`), hace falta un lugar conocido o dicho con «a», «para», «soy de»….
function opSigue(r, texto, ahora, caduca, nombraPieza) {
  if (!r || r.k !== 'ciudad' && r.k !== 'monto' || !(r.ms > 0) || !opVigente(r.ms, ahora, caduca) || OP_RECHAZA.test(opNorm(texto))) return null;
  return Object.assign({}, r, { s: false, p: r.p === true || nombraPieza !== true || /[?¿]/.test(String(texto)) });
}
// UN DESTINO POR SU FORMA: «a Rafaela», «para 9 de Julio», «soy de Posadas», «a El Calafate», aunque la oración nombre un producto o una medida. No lo son un espacio de la casa, una medida, una persona, un verbo ni «a cuánto está». Con artículo, solo si el lugar va en mayúscula.
const OP_NO_ES_LUGAR = new Set('mi mis tu tus su sus un una uno unos unas el la los las lo al del ese esa eso este esta esto estos estas todo toda todos todas otro otra cuanto cuantos cuanta cuantas cuando donde que cual quien como mas menos ti vos usted ustedes ellos ellas nosotros mi ver dar ir ser sala salon living comedor cocina cuarto dormitorio habitacion pieza oficina casa departamento depto negocio local tienda empresa ambiente ambientes espacio espacios patio garaje regalo uso hoy manana pasado luego despues ahora domicilio credito cuotas plazo plazos contado mano futbol musica fiestas frio calor gaming hogar interior exterior pared techo piso empezar mayor menor precio envio envios entrega aire aires television tele teles televisores televisor parlante parlantes heladera heladeras freezer freezers refrigerador refrigeradores equipo equipos producto productos modelo modelos'.split(' '));
function opDestino(texto) {
  const crudo = String(texto === undefined || texto === null ? '' : texto).replace(/\s+/g, ' ');
  for (const m of crudo.matchAll(/(?:^|[\s,.;:¿¡(])(?:[Aa]|[Pp]ara|[Hh]asta|[Ss]oy de|[Ss]omos de|[Vv]ivo en|[Vv]ivimos en|[Ee]stoy en|[Ee]stamos en) (?:la ciudad de )?(?:(?:[Ee]l |[Ll]a |[Ll][ao]s )(?=[A-ZÁÉÍÓÚÑ])|(?=\S))([^\s,.;:?!()]+)( de [A-Za-zñáéíóú]+)?/g)) {
    const w = opNorm(m[1]);
    if (/^\d{1,2}$/.test(w) && m[2] !== undefined) return true;   // «9 de Julio», «25 de Mayo»
    if (w.length >= 3 && !/\d/.test(w) && !OP_NO_ES_LUGAR.has(w) && (w === 'mar' || w === 'bolivar' || !/[aei]r(?:me|te|lo|la|los|las|se|nos)?$/.test(w))) return true;
  }
  return false;
}
// EL CLIENTE ESPERA A UNA PERSONA («¿ya me van a atender?», «nadie me responde», «sigo esperando la llamada»): el mensaje entero, sobre el texto normalizado. Lo decide el código: el modelo ya no ve en su historial el pase anterior.
// Preguntar si lo van a atender, decir que NO pasó o que espera. «Ya me atendieron» y «alguien me escribió» cuentan que sí pasó: no son una espera.
const OP_ATIENDEN = '(?:ha |han )?(?:atiend|contest|respond|llam|escrib|contact|atend)(?:en|an|e|a|o|io|ieron|aron|ido|ado)|(?:ha |han )?escrito';
const OP_ATENDER = '(?:atender|contestar|responder|llamar|escribir|contactar)';
const OP_ESPERA = new RegExp('^(?:(?:' + [
  '(?:ya |cuando |a que hora |en cuanto tiempo |todavia no |aun no |no )?(?:me|nos) (?:van a|va a) ' + OP_ATENDER,
  '(?:ya|cuando|a que hora) (?:me|nos) (?:atienden|contestan|responden|llaman|escriben|contactan)',
  '(?:ya |todavia |aun |recepcion )?(?:nadie|no) (?:(?:me|nos) )?(?:todavia )?(?:' + OP_ATIENDEN + ')',
  '(?:(?:sigo|seguimos|estoy|estamos|aun|todavia) )+esperando(?: (?:(?:una |la |su )?(?:respuesta|llamada)|que me \\w+|(?:desde )?hace (?:\\w+ ){0,2}\\w+))?',
  'hace (?:\\w+ ){1,4}que (?:espero|esperamos|estoy esperando|estamos esperando)',
  '(?:sigo|seguimos|estoy|estamos) sin respuesta', 'me (?:dejaron|han dejado) en visto',
].join('|') + '))(?: (?:o no|ya|ahora|todavia|aun|por favor|porfa))*$');
function opEsperaPersona(t) { return OP_ESPERA.test(opNorm(t).replace(/^(?:(?:y|pero|oye|disculpa|hola|buenas|buenos dias|buenas tardes|buenas noches) )+/, '')); }
// ¿El mensaje ENTERO es solo el pedido de una persona? Si trae algo más («…, mi heladera llegó rota»), se queda en el historial que ve el modelo.
const OP_PIDE_PERSONA = new Set('hola buenas buenos dias tardes noches por favor porfa gracias ya ahora mejor quiero quisiera necesito prefiero deseo puedo podria me gustaria pueden puede hablar que atienda atiendan atiende comunicarme comunicame comuniquenme pasame pasar pasas pasarme derivame conectame ponme llamen llamenme con a un una el la alguien persona humano humana asesor asesora vendedor vendedora encargado encargada recepcion real del de equipo tienda ventas ayuda'.split(' '));
function opSoloPidePersona(t) { return opSolo(opNorm(t), OP_PIDE_PERSONA); }
// La marca `quiereHablar` habla SOLO del mensaje de este turno: tras un pase reciente, un saludo o una consulta de compra (listas cerradas) no pide una persona aunque el modelo la marque por el historial. En la duda («sí», «dale»), vale.
function opMarcaHeredada(huboPase, texto) { const n = opNorm(texto); return huboPase === true && !OP_GRAVE.test(n) && (/^(?:hola|buen)/.test(n) && n.replace(OP_SALUDO, '').trim() === '' || opClienteCompra(texto)); }
