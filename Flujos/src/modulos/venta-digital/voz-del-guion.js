// =============================================================================
// LA VOZ DEL GUION (26/12/2026): las marcas {TRATO} y {EMOJIS} del guion, y los emojis de los mensajes. Prefijo `vd`.
// =============================================================================
// El guion trae la marca donde iba su frase; la frase es DATO del comercio (`vozDeConsola` de «Config base»): `base` es
// la de siempre y las demás rigen solo cuando Configuración trae ese valor (`tratoDeConsola`, `emojisDeConsola`, que
// deja `datosDeConsola`). Sin `vozDeConsola`, o sin esa sección, la marca queda para quien la llenaba antes.

function vdVozDelGuion(texto, base) {
  let propias = base ? base.vozDeConsola : undefined;
  if (typeof propias === 'string') { try { propias = JSON.parse(propias); } catch (e) { return texto; } }
  if (propias === null || typeof propias !== 'object') return texto;
  let salida = texto;
  for (const [marca, seccion, elegido] of [['{TRATO}', propias.trato, base.tratoDeConsola], ['{EMOJIS}', propias.emojis, base.emojisDeConsola]]) {
    if (seccion === null || typeof seccion !== 'object') continue;
    const frase = typeof elegido === 'string' && typeof seccion[elegido] === 'string' ? seccion[elegido] : seccion.base;
    if (typeof frase === 'string') salida = salida.split(marca).join(frase);
  }
  return salida;
}

// EL SALUDO de Configuración (`saludoDeConsola`) en lugar del propio. `conNombre` es el propio cuando el cliente dijo su nombre: el de
// Configuración conserva «¡Hola, <nombre>!» y lo que el propio agrega detrás (el lugar y los envíos). Sin la señal devuelve el propio.
function vdSaludo(propio, base, nombre, conNombre) {
  const suyo = base ? base.saludoDeConsola : undefined;
  if (typeof suyo !== 'string' || suyo === '') return propio;
  if (!nombre) return suyo;
  if (propio.indexOf(conNombre) !== 0) return propio;
  const resto = suyo.replace(/^¡?hola(?![\p{L}\p{N}])[\s,.!]*/iu, '');
  return '¡Hola, ' + nombre + '! ' + resto.charAt(0).toUpperCase() + resto.slice(1) + propio.slice(conNombre.length);
}

// Con «ninguno» en Configuración, NINGÚN mensaje lleva emojis, tampoco los textos fijos. Un texto hecho solo de emojis se conserva (vacío no
// se podría enviar). Sin esa señal devuelve LA MISMA lista.
const VD_EMOJI = '(?:(?![©®™])[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\u{1F3FB}-\\u{1F3FF}\\uFE0F\\u200D\\u20E3\\u{E0020}-\\u{E007F}])+';
function vdSinEmojis(mensajes, base) {
  if (!base || base.emojisDeConsola !== 'ninguno') return mensajes;
  const alInicio = new RegExp('(^|\\n)' + VD_EMOJI + ' *', 'gu');
  const enMedio = new RegExp(' *' + VD_EMOJI, 'gu');
  const limpiar = (v) => {
    if (typeof v === 'string') { const s = v.replace(alInicio, '$1').replace(enMedio, ''); return s === v || s.trim() === '' ? v : s.trim(); }
    if (Array.isArray(v)) return v.map(limpiar);
    if (v === null || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, limpiar(x)]));
  };
  return limpiar(mensajes);
}

// UNA LISTA ESCRITA DE CORRIDO («… (ARS): • Aires: desde ARS 1 • Televisores: desde ARS 2 ¿Cuál buscas?»): cada elemento pasa a su línea y lo que sigue a la lista, a su párrafo. Vale para «•», «-» y «1.» / «1)».
// Solo reparte espacios, nunca cambia una palabra. Ante la duda, el renglón sale idéntico: un precio nunca queda separado de su producto; el guion y el número solo cuentan si la lista ABRE con ellos (al inicio del
// renglón o tras «:») y, si hay precios, si cada elemento trae el suyo (un rango, un modelo con guion o un guion dentro de una oración no abren nada).
const VD_LISTA_PRECIO = /(?:\b(?:Bs|ARS)\.?|\$)\s?\d/;
const VD_LISTA_ES_PRECIO = /^(?:desde\s+|a\s+)?(?:(?:Bs|ARS)\b|\$)/i;
const VD_LISTA_COLA = /[.!?]\s+(?=[¿¡A-ZÁÉÍÓÚÑ])|(?:\b(?:Bs|ARS)\.?|\$)\s?\d(?:[\d.,]*\d)?\s+(?=[A-ZÁÉÍÓÚÑ])(?!(?:ARS|Bs)\b)|\s+(?=[¿¡])/;
function vdElementosDeLista(renglon) {
  const vineta = /•\s/.test(renglon);
  const abre = vineta ? /(?:^|\s)(?=•\s)/.exec(renglon) : /(?:^\s*|:\s+)(?=-\s+[A-ZÁÉÍÓÚÑ]|1[.)]\s+[A-ZÁÉÍÓÚÑ])/.exec(renglon);
  if (abre === null) return null;
  const inicio = abre.index + abre[0].length, lista = renglon.slice(inicio), intro = renglon.slice(0, inicio).trimEnd();
  const numero = /^1([.)])/.exec(lista);
  const conPrecio = VD_LISTA_PRECIO.test(lista);
  // Un guion sin precios al inicio del renglón es UN elemento con un guion dentro, no una lista de corrido.
  if (!vineta && !conPrecio && intro === '') return null;
  const items = [];
  for (const parte of lista.split(vineta ? /\s+(?=•\s)/ : numero ? /\s+(?=\d{1,2}[.)]\s)/ : /\s+(?=-\s)/)) {
    const cuerpo = parte.replace(/^(?:[•-]|\d{1,2}[.)])\s+/, ''), previo = items.length ? items[items.length - 1] : '';
    // «- Aire: Bs 10 - Inverter - Freezer: Bs 20»: no se sabe de quién es «Inverter», y ponerlo mal cambiaría el precio de un producto.
    if (!vineta && !numero && conPrecio && VD_LISTA_PRECIO.test(previo) && /^[A-ZÁÉÍÓÚÑ]/.test(cuerpo) && !VD_LISTA_PRECIO.test(cuerpo)) return null;
    const nuevo = items.length === 0 || (!VD_LISTA_ES_PRECIO.test(cuerpo)
      && (vineta || (/^[A-ZÁÉÍÓÚÑ]/.test(cuerpo) && (!conPrecio || (VD_LISTA_PRECIO.test(previo) && VD_LISTA_PRECIO.test(cuerpo)))))
      && (!numero || parte.indexOf(String(items.length + 1) + numero[1]) === 0));
    if (nuevo) items.push(parte); else items[items.length - 1] = previo + ' ' + parte;
  }
  return items.length < 2 ? null : { intro: intro, items: items };
}
function vdListaEnLineas(texto) {
  if (typeof texto !== 'string') return texto;
  // Un texto largo no crece ni un carácter: los topes del cuerpo con botón (1.024) y del mensaje (4.096) se siguen cumpliendo.
  const aire = texto.length > 900 ? '\n' : '\n\n';
  return texto.split('\n').map((renglon) => {
    const l = vdElementosDeLista(renglon);
    if (l === null) return renglon;
    const ultima = l.items.pop(), marca = /^\S+\s+/.exec(ultima)[0].length;
    // La lista termina en un fin de oración, tras el precio del último elemento o donde empieza una pregunta; con otra moneda detrás («Bs 10 ARS 1.500»), sigue siendo el mismo elemento.
    const cola = VD_LISTA_COLA.exec(ultima.slice(marca));
    const corte = cola === null ? ultima.length : marca + cola.index + cola[0].length;
    const resto = ultima.slice(corte).trim();
    return (l.intro === '' ? '' : l.intro + aire) + l.items.concat([ultima.slice(0, corte).trimEnd()]).join('\n') + (resto === '' ? '' : aire + resto);
  }).join('\n');
}
