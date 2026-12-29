// OFRECER RECEPCIÓN CON UNA CONDICIÓN (módulo Venta digital, prefijo `op`; botón de Andres, 28/12/2026: «Pasar solo si acepta»). «Si buscas por mayor, te paso con recepción» o «¿quieres que te pase con recepción?» ofrece: sale completo y
// en ESE turno no pasa ni avisa. El CÓDIGO recuerda en la ficha que ofreció (nunca el modelo) y el turno siguiente pasa si el cliente acepta o cumple la condición. 0 mensajes agregados. Dato del comercio `ofrecimientoSinPase: "true"`; ausente, todo sigue igual.
// Lo que NO es un ofrecimiento sigue siendo una promesa y se cumple: sin condición ni pregunta («te paso con recepción»), «sí, te paso…», con una segunda promesa en la misma oración («…y te aviso mañana»), cuando el asistente dice que no tiene el dato, o si el cliente ya cumplió la condición.
//   opSinOfrecimientos(texto, cliente)  → el texto sin sus ofrecimientos, para que el detector de promesas mire solo lo demás. `cliente`: lo que escribió en este turno.
//   opRecuerdo(texto)                   → { f, c, k, s } del último ofrecimiento que salió, o null. `s`: un «sí» a secas lo acepta (no hay otra pregunta de sí o no en el mensaje).
//   opDeFicha(x)                        → el recuerdo leído de la ficha, saneado (o null).
//   opAcepta(recuerdo, texto, o)        → ¿el mensaje del cliente acepta? `o`: { nombraPieza, nombraLugar }.
//   opEsQuejaOPago(texto)               → una queja o un problema de pago: ahí el ofrecimiento sigue pasando con recepción, como antes.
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
const OP_CAUSA = /\b(?:como no|porque|ya que|asi que|por eso|entonces ya|dado que)\b/;
const OP_SIN_DATO = /\bno (?:tengo|tenemos|cuento con|contamos con|dispongo de|manejo|figura|aparece|se)\b[^.!?\n]{0,60}\b(?:datos?|informacion|equivalencia|detalles?|confirmad[oa]s?|certeza|exactitud)\b|\bno (?:puedo|podemos|podria) (?:responder|confirmar|asegurar|ayudar|garantizar)/;
const OP_POR_MAYOR = /\b(?:(?:al |por )?mayor(?:ista|istas|eo)?|reven\w*|cantidad(?:es)?|varias|varios|muchas|volumen|negocio|empresa|unidades)\b/;
const OP_CIUDAD = /\b(?:me|nos) (?:dices|cuentas|indicas|das|pasas|confirmas|compartes)\b.*\b(?:ciudad|localidad|provincia|destino|donde|zona|lugar)\b/;
// Minúsculas y sin tildes, letra por letra: los índices valen también en el original («sí» se distingue de «si»).
function opLlano(t) { return Array.from(String(t === undefined || t === null ? '' : t).normalize('NFC')).map((x) => { const y = x.normalize('NFD')[0].toLowerCase(); return x.length === 1 && y.length === 1 ? y : ' '.repeat(x.length); }).join(''); }
function opNorm(t) { return opLlano(t).replace(/[^a-z0-9ñ]+/g, ' ').trim(); }
// La condición: «si» sin tilde, seguido de algo («si, te paso» y «si te paso con…» no lo son) y sin una causa entre medio.
function opCondicion(original, llano, desde, hasta) {
  const re = /\b(?:si|cuando|en caso de(?: que)?)\s+/g;
  const tramo = llano.slice(desde, hasta);
  for (let m; (m = re.exec(tramo)) !== null;) {
    if (/^s[íÍ]/i.test(original.slice(desde + m.index, desde + m.index + 2))) continue;
    const c = tramo.slice(m.index + m[0].length).replace(/[\s,:(–—-]+$/, '');
    if (opNorm(c) !== '' && !/^[,;]/.test(c) && !OP_CAUSA.test(c) && !/;/.test(c)) return c;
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
  const c = antes || despues.replace(/[.!?…\s]+$/, '');
  if (c === '' && !pregunta) return null;
  const cola = llano.slice(fin), para = OP_FINALIDAD.exec(cola);
  if (para && OP_FINALIDAD_PROMETE.test(para[0])) return null;
  return { c: c, doble: pregunta && / o\s/.test(llano.slice(abre + 1, m.index)), resto: original.slice(0, m.index) + ' ' + cola.slice(para ? para[0].length : 0) };
}
function opEsOfrecimiento(o, palabras) { const x = opOfrece(o); return x !== null && rxClaseDeOracion(x.resto, palabras) !== 'gestion' && !OP_PASE.test(opLlano(x.resto)) && !OP_TERCERO.test(opLlano(x.resto)) ? x : null; }
// ¿Lo que el cliente acaba de decir ya cumple la condición? Por mayor, si lo pide; en lo demás, si pide lo mismo que nombra el final de la condición («si necesitas el equivalente en otra moneda» y «¿me lo pasas en otra moneda?»).
function opCumplida(c, n) {
  if (OP_POR_MAYOR.test(c)) return opPideMayor(n);
  if (OP_CIUDAD.test(c) || !/\b(?:necesito|necesitamos|quiero|queremos|busco|buscamos|me (?:lo |la |los |las )?(?:pasas|das|dices|cotizas|confirmas)|pasame|dame)\b/.test(n)) return false;
  const ultima = opNorm(c).split(' ').filter((w) => w.length >= 5).pop() || '';
  return ultima !== '' && n.split(' ').some((w) => w.length >= 5 && w.slice(0, 6) === ultima.slice(0, 6));
}
function opSinOfrecimientos(texto, cliente, palabras) {
  if (OP_SIN_DATO.test(opLlano(texto)) || opEsQuejaOPago(cliente)) return texto;
  return rxLineasUnidas(texto).map((l) => rxPartes(l).filter((o) => { const x = opEsOfrecimiento(o, palabras); return x === null || opCumplida(x.c, opNorm(cliente)); }).join(' ')).join('\n');
}
function opEsQuejaOPago(t) { return /\b(?:queja\w*|reclam\w*|estaf\w*|devol\w*|devuelv\w*|(?:no|nunca) (?:me |nos )?(?:lleg|funciona|enciende|prende|anda|sirve|entrega)\w*|danad\w*|rot[oa]s?|defectuos\w*|fallad\w*|falla|molest[oa]s?|problemas?|(?:ya )?pague|pagado|transferi|deposite|cobraron|comprobante)\b/.test(opNorm(t)); }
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
const OP_ASIENTE = /^(?:(?:ah|hola|bueno|muy bien|buenas) )*(?:si+p?|dale|claro|por ?favor|porfa|porfis|de acuerdo|esta bien|me parece|de una|oka?y?|listo|perfecto|genial|excelente|adelante|acepto|ya|bueno|me gustaria|quisiera eso|hagale|hazlo)\b/;
const OP_CORTESIA = /\b(?:si+p?|dale|claro|que|por|favor|porfavor|porfa|porfis|de|acuerdo|esta|bien|me|parece|una|oka?y?|listo|perfecto|genial|excelente|adelante|acepto|ya|bueno|muy|muchas|gracias|gustaria|quisiera|quiero|eso|ah|hola|buenas|hagale|hazlo|ayudame|ayudas|ayuden)\b/g;
const OP_RECHAZA = /^(?:no|nop|nada|ningun[oa]?|todavia no|aun no|mas tarde|luego|despues|gracias)\b|\bno (?:gracias|hace falta|es necesario|por ahora|quiero|necesito|busco)\b/;
const OP_OTRO_TEMA = /\b(?:precios?|cuesta\w*|valen?|catalogo|fotos?|btu|frigorias|envios?|modelos?|garantias?|pagar|qr|direccion|horarios?|instalacion)\b/;
function opAcepta(r, texto, o) {
  const n = opNorm(texto);
  if (!r || n === '' || OP_RECHAZA.test(n)) return false;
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
