// OFRECER RECEPCIÓN CON UNA CONDICIÓN DE VENTA (módulo Venta digital, prefijo `op`; botón de Andres, 28/12/2026: «Pasar solo si acepta»). «Si buscas por mayor, te paso con recepción» ofrece: sale completo y en ESE turno no pasa ni avisa.
// El CÓDIGO recuerda en la ficha que ofreció (nunca el modelo) y el turno siguiente pasa si el cliente acepta o cumple la condición. 0 mensajes agregados. Dato del comercio `ofrecimientoSinPase: "true"`; ausente, todo sigue igual.
// LISTA CERRADA DE LO QUE NO PASA; todo lo demás pasa y avisa como sin esta pieza. Se retiene solo si se cumple TODO: la condición depende del cliente («si buscas…», «si me dices…», «si tu espacio…»), está en la misma cláusula que el pase y nombra un tema de venta (por mayor, ciudad o envío,
// capacidad o elección, forma de pago); la respuesta no declara un dato que falta; el mensaje del cliente es una consulta de compra o una cortesía; y nadie habla de un problema. Una palabra que no se conoce, en la condición o en el mensaje del cliente, basta para que pase.
//   opPasaSiempre(texto, cliente, marca) → ¿hay un ofrecimiento, también en pregunta, y el cliente, la respuesta o la marca `quiereHablar` del modelo hablan de algo que ve una persona?
//   opSinOfrecimientos(texto, cliente)   → el texto sin los ofrecimientos que se retienen, para que el detector de promesas mire solo lo demás. `cliente`: lo que escribió en este turno.
//   opRecuerdo(texto)                    → { f, c, k, s } del último ofrecimiento que salió, o null. `s`: un «sí» a secas lo acepta (no hay otra pregunta de sí o no en el mensaje).
//   opDeFicha(x)                         → el recuerdo leído de la ficha, saneado (o null).
//   opPedidoEnCurso(ficha)               → con un pedido, un QR o un alias abierto no se recuerda ni se acepta nada: un «sí» es del pedido.
//   opAcepta(recuerdo, texto, o)         → ¿el mensaje del cliente acepta? `o`: { nombraPieza, nombraLugar }.
const OP_ALGUIEN = '(?:recepcion|equipo|personas?|alguien|asesor(?:a|es)?|vendedor(?:a|es)?|encargad[oa]s?|agente|humano)';
const OP_VERBO = '(?:(?:te|le|lo|la) (?:lo |la )?(?:paso|pasamos|derivo|derivamos|comunico|comunicamos|conecto|conectamos|transfiero|transferimos|confirmo|confirmamos|consulto|consultamos|cotizo|cotizamos|verifico|verificamos|reviso|revisamos)|lo (?:consulto|confirmo|cotizo|verifico|reviso)'
  + '|(?:te|le|lo|la) (?:puedo|podemos|podria|podriamos) (?:tambien )?(?:pasar|derivar|comunicar|conectar|transferir)|(?:puedo|podemos|podria|podriamos) (?:pasar|derivar|comunicar|conectar|transferir)(?:te|le|lo|la)|que (?:te|le) (?:pase|pasemos|derive|derivemos|comunique|comuniquemos|conecte|conectemos)|(?:te|le) ayudo a [a-z]+)';
const OP_PASE = new RegExp('\\b' + OP_VERBO + '\\b(?:(?! (?:y|o|pero) )[^.;:!?\\n]){0,70}?\\bcon (?:[a-z]+ ){0,3}?' + OP_ALGUIEN + '\\b(?: de (?:recepcion|ventas|la tienda))?');
// La misma oferta en tercera persona: «lo confirma nuestro equipo de recepción», «recepción te lo cotiza». Escribir, llamar o enviar («recepción te escribirá») sigue siendo una promesa.
const OP_LO_VE = '(?:(?:te |le )?(?:lo|la|los|las) (?:confirma|cotiza|verifica|revisa|consulta)n?)';
const OP_QUIEN = '(?:(?:nuestr[oa]s?|el|la|un|una) )?' + OP_ALGUIEN + '\\b(?: de (?:recepcion|ventas|la tienda))?';
const OP_TERCERO = new RegExp('\\b' + OP_LO_VE + ' (?:directamente )?' + OP_QUIEN + '|\\b' + OP_QUIEN + ' ' + OP_LO_VE + '\\b');
const OP_FINALIDAD = /^,?\s*(?:para|a fin de|y asi)\b[^.;:!?\n]*?(?=$|[.;:!?\n]| y (?:te|le|lo|la|nos|ya)\b)/;
const OP_FINALIDAD_PROMETE = /\b(?:llam|avis|escrib|contact|mand|envi[ae]|respond|comuni)\w*|\b(?:hoy|manana|tarde|noche|lunes|martes|miercoles|jueves|viernes|sabado|domingo|minutos?|horas?|enseguida|ahora mismo|pronto)\b/;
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
  const cola = llano.slice(fin), para = OP_FINALIDAD.exec(cola);
  if (para && OP_FINALIDAD_PROMETE.test(para[0])) return null;
  return { c: c, doble: pregunta && / o\s/.test(llano.slice(abre + 1, m.index)), resto: original.slice(0, m.index) + ' ' + cola.slice(para ? para[0].length : 0) };
}
function opEsOfrecimiento(o, palabras) { const x = opOfrece(o); return x !== null && rxClaseDeOracion(x.resto, palabras) !== 'gestion' && !OP_PASE.test(opLlano(x.resto)) && !OP_TERCERO.test(opLlano(x.resto)) ? x : null; }
// EL VOCABULARIO DE LA VENTA: la condición y el mensaje del cliente tienen que estar escritos ENTEROS con estas palabras (y cifras). No hay nada de posventa ni de pagos hechos: «la heladera pierde agua» o «mandé la plata» traen una palabra que no está, y pasan.
const OP_VENTA = new Set(('a al algo alguna alguno algunas algunos ademas aqui asi buenas buen buenos como con cual cuales cuanta cuantas cuanto cuantos da das de del dias disculpa e el en es esa ese eso esta estas este esto estos estoy favor gracias hacen haces hay hola info informacion ir la las le les lo los mas me muy noches nos o otra otras otro otros para pasa pasan pasas por puedo que saber segun ser seria si son soy su sus tambien tardes te tiene tienen tienes tenes tipo tu tus un una uno unas unos vivo y ya '
  + 'busca buscamos buscas busco busques comentas compartes confirmas cotizar cotizas cuentas deseas desean dices dime gusta gustaria indicas interesa interesan llevar necesitamos necesitan necesitas necesites necesito prefieres queremos quiere quieres quieras quiero quisiera recomiendan recomiendas recomienda conviene muestras muestrame mostrarme ver comprar compra compras vende vendemos venden vendes '
  + 'mayor mayores mayorista mayoristas mayoreo reventa revender cantidad cantidades varias varios muchas muchos volumen negocio empresa tienda unidad unidades minimo minima ciudad localidad provincia destino zona lugar donde envio envios envian argentina bolivia '
  + 'aire aires acondicionado acondicionados split inverter televisor televisores tele smart parlante parlantes heladera heladeras refrigerador refrigeradores freezer freezers lavadora lavadoras equipo equipos producto productos catalogo stock disponible disponibles nuevo nuevos nueva nuevas original originales garantia '
  + 'capacidad potencia espacio espacios ambiente ambientes casa sala cuarto dormitorio oficina local metros cuadrados m2 btu frigorias fg pulgadas litros tamano grande grandes chico amplio amplios modelo modelos marca marcas opcion opciones elegir comparar asesoria precio precios costo cuesta cuestan vale valen barato economico pagar pago pagos forma formas medio medios tarjeta credito cuotas efectivo transferencia qr').split(' '));
const OP_DEL_CLIENTE = /^(?:(?:tu|su) (?:espacio|ambiente)\b|(?:(?:me|nos|lo|la|te) )?(?:busca|busques|necesita|necesites|quiere|quieras|prefiere|desea|dice|cuenta|indica|da|confirma|comparte|comenta|pasa|interesa|gustaria)[ns]?\b)/;
const OP_TEMA = /\b(?:envios?|capacidad|potencia|espacios?|ambientes?|metros|m2|btu|frigorias|modelos?|marcas?|opcion(?:es)?|elegir|comparar|asesoria|pagar|(?:forma|medio)s? de pago|tarjeta|credito|cuotas|efectivo|transferencia|qr)\b/;
const OP_CONSULTA = /\b(?:aires?|split|televisor(?:es)?|tele|parlantes?|heladeras?|refrigerador(?:es)?|freezers?|lavadoras?|equipos?|productos?|catalogo|modelos?|marcas?|precios?|costo|cuestan?|valen?|unidad(?:es)?|minimo|mayor(?:ista|istas|eo)?|cantidad(?:es)?|capacidad|potencia|btu|frigorias|m2|metros|envios?|envian|argentina|bolivia|garantia|pagar|pagos?|tarjeta|cuotas|qr|nuev[oa]s?|originales|stock|disponibles?|opciones|tienda)\b/;
function opNormVenta(t) { return opNorm(String(t === undefined || t === null ? '' : t).replace(/²/g, '2')); }
// «mi» solo vale para el lugar del cliente: «mi envío» y «mi aire» ya son de una compra hecha, igual que «¿dónde está…?».
function opEsDeVenta(n0) { const n = n0.replace(/\bmi (?=(?:casa|sala|cuarto|dormitorio|oficina|local|negocio|empresa|tienda|espacio|ambiente|ciudad)\b)/g, ''); return n !== '' && !/\bdonde esta\b/.test(n) && n.split(' ').every((w) => OP_VENTA.has(w) || /^\d+(?:m2|btu|fg)?$/.test(w)); }
function opComercial(c) { const n = opNormVenta(c); return opEsDeVenta(n) && OP_DEL_CLIENTE.test(n) && (OP_POR_MAYOR.test(n) || OP_CIUDAD.test(n) || OP_TEMA.test(n)); }
const OP_SOLO_CORTESIA = /^(?:(?:no|si|gracias|muchas|muy|amable|hola|buenas|buenos|buen|dias|tardes|noches|dia|ok|okay|okey|listo|perfecto|genial|chau|adios|hasta|luego|por|ahora|ahi|vemos|nos|todo|bien|estoy|solo|miraba|estaba|mirando|eso|es|seria|nada|mas)(?: |$))+$/;
function opClienteCompra(t) { const n = opNormVenta(t); return OP_SOLO_CORTESIA.test(n) || opEsDeVenta(n) && OP_CONSULTA.test(n); }
// LO QUE PASA SIEMPRE, también si el asistente solo pregunta «¿quieres que te pase…?»: el cliente habla de ayuda, urgencia, daño, accidente, falla, un pago hecho o un pedido que no recibió; o la respuesta lamenta, se disculpa o nombra un problema.
const OP_GRAVE = new RegExp('\\b(?:ayud\\w*|auxilio|socorro|urgen\\w*|emergenc\\w*|peligr\\w*|accident\\w*|humo|humea\\w*|quem\\w*|incendi\\w*|fuego|chisp\\w*|explot\\w*|explosion|electrocut\\w*|electric[oa]|descarga|cortocircuito|corto circuito|lastim\\w*|herid\\w*|hiri\\w*|golpe\\w*|cay[oe]\\w*|hospital\\w*|medico|doctor\\w*|sangr\\w*|muert\\w*|amenaz\\w*|rob[oa]\\w*|policia|denunci\\w*|abogad\\w*'
  + '|queja\\w*|reclam\\w*|estaf\\w*|enga[nñ]\\w*|devol\\w*|devuelv\\w*|reembols\\w*|(?:no|nunca|todavia no|aun no) (?:me |nos |se |lo |la |ha |han )*(?:lleg|recib|funciona|enciend|prend|anda|sirve|entreg|enfri|calient|confirm|respond|contest)\\w*|dejo de|dejaron de|dan[oa]d\\w*|da[nñ]os?|rot[oa]s?|raja\\w*|quebra\\w*|gotea\\w*|defect\\w*|fall[aeo]\\w*|averi\\w*|molest[oa]s?|problemas?|inconvenient\\w*'
  + '|rechazad\\w*|error|equivocad\\w*|(?:muy|tan) mal|(?:dinero|plata)|yape\\w*|otro color|pague|pagamos|pagado|(?:hice|hicimos|hicieron|realice|mande|envie) (?:el |un |la |una |mi )?(?:pago|deposito|transferencia|abono)|transferi|transferimos|deposite|abone|cobraron|(?:transferencia|cobro|pago) doble|dos veces|comprobante)\\b');
const OP_LAMENTA = /\b(?:lament\w*|lo siento|sentimos|siento (?:mucho|que)|disculp\w*|perdon\w*|que pena|problemas?|inconvenient\w*|emergencia|urgencia|accidente|reclamos?|quejas?|averi\w*|fall[ao]s?)\b/;
// `cliente`: lo que escribió en este turno. `marca`: el modelo marcó `quiereHablar`.
function opPasaSiempre(texto, cliente, marca) {
  if (marca !== true && !OP_GRAVE.test(opNorm(cliente)) && !OP_LAMENTA.test(opNorm(texto).replace(/\b(?:no hay|sin|ningun) (?:ningun )?(?:problemas?|inconvenient\w*)\b/g, ' '))) return false;
  return rxLineasUnidas(texto).some((l) => rxPartes(l).some((o) => opOfrece(o) !== null));
}
// ¿Lo que el cliente acaba de decir ya cumple la condición? Por mayor, si lo pide; en lo demás, si pide lo mismo que nombra el final de la condición («si necesitas más capacidad» y «necesito más capacidad»).
function opCumplida(c, n) {
  if (OP_POR_MAYOR.test(c)) return opPideMayor(n);
  const ultima = opNorm(c).split(' ').filter((w) => w.length >= 5).pop() || '';
  return !OP_CIUDAD.test(c) && ultima !== '' && /\b(?:necesit|quier|quer|busc)(?:o|amos|emos)\b/.test(n) && n.split(' ').some((w) => w.length >= 5 && w.slice(0, 6) === ultima.slice(0, 6));
}
function opSinOfrecimientos(texto, cliente, palabras) {
  if (OP_FALTA_DATO.test(opLlano(texto)) || !opClienteCompra(cliente)) return texto;
  return rxLineasUnidas(texto).map((l) => rxPartes(l).filter((o) => { const x = opEsOfrecimiento(o, palabras); return x === null || !opComercial(x.c) || opCumplida(x.c, opNorm(cliente)); }).join(' ')).join('\n');
}
function opPideMayor(n) { return /\b(?:(?:por|al) (?:el )?mayor|mayorista\w*|mayoreo|reven\w*|para (?:mi |un |el |nuestro )?negocio|varias unidades)\b/.test(n) || /\b(?:[5-9]|\d{2,4}) (?:unidades|piezas|cajas|equipos|aires|televisores)\b/.test(n); }
function opRecuerdo(texto, palabras) {
  const partes = rxLineasUnidas(texto).flatMap((l) => rxPartes(l)), ofrece = partes.map((o) => opEsOfrecimiento(o, palabras));
  const i = ofrece.reduce((u, x, k) => (x ? k : u), -1);
  if (i < 0) return null;
  // Una pregunta con «cuál», «qué», «cuántos»… no se contesta con «sí»; cualquier otra, sí: entonces el «sí» a secas es de ella.
  const otra = partes.some((o, k) => ofrece[k] === null && /\?/.test(o) && !/^\s*(?:(?:a|en|para|de|con|por) )?(?:que|cual|cuales|cuant[oa]s?|donde|como|cuando)\b/.test(opLlano(o.slice(o.lastIndexOf('¿') + 1))));
  const c = opNorm(ofrece[i].c);
  return { f: partes[i].trim().slice(0, 160), c: c.slice(0, 160), k: OP_POR_MAYOR.test(c) ? 'mayor' : OP_CIUDAD.test(c) ? 'ciudad' : '', s: !otra && !ofrece[i].doble };
}
function opDeFicha(x) { return x && typeof x === 'object' && typeof x.f === 'string' && x.f !== '' && typeof x.c === 'string' ? { f: x.f.slice(0, 160), c: x.c.slice(0, 160), k: x.k === 'mayor' || x.k === 'ciudad' ? x.k : '', s: x.s === true } : null; }
// El ofrecimiento vale un rato: `antes`, la hora del mensaje anterior del cliente; sin ella, no vale.
function opVigente(antes, ahora, caduca) { return antes > 0 && ahora - antes <= caduca; }
function opPedidoEnCurso(f) { return (f.carrito || []).length > 0 || (f.qrCarrito || []).length > 0 || f.aliasEstado === 'pedido' || f.aliasEstado === 'abierto'; }
// Confirmar, pagar o elegir un producto nunca acepta un ofrecimiento.
const OP_ES_DEL_PEDIDO = /\b(?:confirm\w*|pag\w*|abon\w*|pedido|qr|compre|(?:lo|la|los|las) (?:quiero|llevo|compro)|quiero (?:un[oa]?|el|la|los|las|ese|esa|este|esta)|llevo|compro)\b/;
const OP_ASIENTE = /^(?:(?:ah|hola|bueno|muy bien|buenas) )*(?:si+p?|dale|claro|por ?favor|porfa|porfis|de acuerdo|esta bien|me parece|de una|oka?y?|listo|perfecto|genial|excelente|adelante|acepto|bueno|me gustaria|quisiera eso|hagale|hazlo)\b/;
const OP_CORTESIA = /\b(?:si+p?|dale|claro|que|por|favor|porfavor|porfa|porfis|de|acuerdo|esta|bien|me|parece|una|oka?y?|listo|perfecto|genial|excelente|adelante|acepto|ya|bueno|muy|muchas|gracias|gustaria|quisiera|quiero|eso|ah|hola|buenas|hagale|hazlo|ayudame|ayudas|ayuden)\b/g;
const OP_RECHAZA = /^(?:no|nop|nada|ningun[oa]?|todavia no|aun no|mas tarde|luego|despues|gracias)\b|\bno (?:gracias|hace falta|es necesario|por ahora|quiero|necesito|busco)\b/;
const OP_OTRO_TEMA = /\b(?:precios?|cuesta\w*|valen?|catalogo|fotos?|btu|frigorias|envios?|modelos?|garantias?|pagar|qr|direccion|horarios?|instalacion)\b/;
function opAcepta(r, texto, o) {
  const n = opNorm(texto);
  if (!r || n === '' || OP_RECHAZA.test(n) || OP_ES_DEL_PEDIDO.test(n)) return false;
  if (/\b(?:pasame|pasarme|comunicame|derivame|conectame|recepcion)\b/.test(n)) return true;
  if (r.k === 'ciudad' && o.nombraLugar === true) return true;
  const asiente = OP_ASIENTE.test(n), resto = n.replace(OP_CORTESIA, ' ').replace(/\s+/g, ' ').trim();
  if (/[?¿]/.test(String(texto)) || /^(?:que|cual|cuales|cuanto|cuanta|como|donde|cuando|tienen|tienes|hay|hacen|aceptan)\b/.test(resto) || /\b(?:pero|cuanto|cual)\b/.test(n)) return false;
  // Cumple la condición: por mayor (o una cantidad), o la palabra con la que termina la condición («…es muy grande» → «sí, es grande»).
  if (r.k === 'mayor' && (opPideMayor(n) || asiente && (OP_POR_MAYOR.test(n) || /\b(?:[2-9]|\d{2,4}) (?:unidades|piezas|cajas|equipos|aires|televisores)\b/.test(n)))) return true;
  const ultima = r.c.split(' ').filter((w) => w.length >= 5).pop() || '';
  if (r.k === '' && ultima !== '' && n.split(' ').some((w) => w.length >= 5 && w.slice(0, 6) === ultima.slice(0, 6))) return true;
  if (r.k === 'ciudad' && resto !== '' && resto.split(' ').length <= 5 && o.nombraPieza !== true && !/\d/.test(resto) && !OP_OTRO_TEMA.test(resto)) return true;   // «a Rafaela», una ciudad que la lista del comercio no trae
  if (resto === '') return asiente && r.s && !/^(?:oka?y?|bueno|listo|perfecto|genial|excelente|ya|esta bien) (?:muchas )?gracias$/.test(n);
  return asiente && r.s && resto.split(' ').length <= 6 && o.nombraPieza !== true && !/\d/.test(resto) && !OP_OTRO_TEMA.test(resto);
}
