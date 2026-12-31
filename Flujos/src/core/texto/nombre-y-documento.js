// =============================================================================
// CORE · TEXTO · NOMBRE Y DOCUMENTO (prefijo `nd`, constantes `ND_`) · etapa E4 de la migración del primer flujo de venta digital con código propio (A2, 16/12/2026)
// =============================================================================
// Qué es: la validación POR CÓDIGO de dos datos que un cliente da por escrito y que un modelo suele devolver mal: el NOMBRE de una persona y su DOCUMENTO de identidad; y la de un texto libre corto (ciudad,
// aclaración) que se guarda tal cual. Un nombre solo vale si es un TRAMO CONTIGUO de una frase del cliente (lo demás de esa frase, vacío o una entrada conocida: «soy», «me llamo»…); una cortesía, una
// intención (pagar, pedir una persona, un descuento), una pieza del catálogo, una frase de verbos y muletillas o una palabra con cifras NO es un nombre. Un número suelto solo es documento si el asistente lo pidió, y un
// celular nunca se toma por documento. Es la parte «nombre y documento» que antes vivía en el código propio de un flujo de venta, subida SIN CAMBIAR LA CONDUCTA (su prueba de equivalencia la compara con un golden de ese código).
// Zona: CORE, pieza OPCIONAL (no es núcleo común obligatorio: la usa quien arma su entrega por pasos). Sin texto, nombre ni frase de ningún cliente: los léxicos de abajo son español genérico.
//
// Se pega DESPUÉS de: `core/texto/utilidades-de-texto.js` (`utCapitalizarNombre`, para el nombre con que el cliente se presenta). Nada más se llama por su nombre: lo que es de otra zona o del cliente entra por `d`.
// Declara solo constantes `ND_*` y funciones `nd*`. Mensajes por conversación: 0 agregados, 0 quitados (no envía nada). JavaScript plano: sin `require`, red, reloj ni `Date`. Los errores salen en voz alta.
//
// LO PROPIO DE UN MERCADO O DE UN COMERCIO entra por `d` (nunca fijo aquí): los RÓTULOS del documento (cada país escribe los suyos), las palabras extra que vuelven un número «no documento»
// (un registro tributario, una moneda…) y la forma de un celular sin rótulo por mercado (`ND_CELULAR_SUELTO`, por el código de mercado, con la misma regla de la pieza `core/texto/celular.js`: un mercado desconocido se trata como el primero).
//
// LA FÁBRICA: `ndCrear(d)` devuelve { nombreValido, nombreDeSaludo, documentoDelTexto, textoLibreValido, esControl, nombreRechazado, quitarEntradas, fuerte, ignorables }.
//   nombreValido(valor, textoCliente, minPalabras, coincide, conDato) → '' o el nombre validado. `coincide(t)` → ¿`t` coincide con una pieza del catálogo? (lo resuelve quien llama; sin catálogo, `() => false`).
//   nombreDeSaludo(texto, coincide)                                   → el nombre con que se presenta («soy Oscar»), validado y capitalizado, o ''. NO se guarda: no es un dato de entrega.
//   documentoDelTexto(texto, aceptaSuelto, mercado, celularListo)     → { valor, rotulado }. `rotulado`: lo escribió con su rótulo. Sin rótulo, solo con `aceptaSuelto === true`.
//   textoLibreValido(texto, max, esCiudad, coincide)                  → '' o el texto. `coincide(t)` → ¿`t` es la elección de un modo/opción del flujo? Solo descarta cuando `esCiudad !== false`.
//   esControl(t)                                                      → ¿cortesía suelta, despedida u orden de intención (las de `d.intenciones`)?
//   nombreRechazado(t, coincide)                                      → ¿`t` no puede ser un nombre (control, palabra fuerte o pieza del catálogo)?
//   quitarEntradas(tokens, entradas, alFinal)                         → los tokens sin las entradas conocidas del inicio (o del final).
//   fuerte                                                            → `Set` de las palabras que descartan un nombre en cualquier lugar: `ND_NO_NOMBRE_FUERTE` más los rótulos de `d.rotulos`.
//   ignorables                                                        → `Set` de las palabras que el código ya lee como otro dato (los rótulos y su complemento).
// `d` (se valida al crear; lo que falte o tenga mala forma lanza un error que dice qué):
//   norm(texto)              → texto sin tildes ni mayúsculas, solo letras y cifras separadas por un espacio (el `vcNorm` común del módulo de venta).
//   linea(texto, max)        → una línea corta sin caracteres de control ni «<>&» (el `cbLinea` común).
//   sinConfirmacion(texto)   → el texto sin la cola de confirmación («¿está bien?») que el cliente agrega al final.
//   intenciones              → lista de funciones `(n) => boolean` sobre el texto normalizado: pagar, pedir una persona, pedir un descuento… (las del flujo; al menos una).
//   rotulos                  → lista de { patron, palabras, tambienIgnora? }: `patron` es el TEXTO de una expresión (sin delimitadores) que reconoce el rótulo en un texto crudo sin normalizar
//                              («c\.?i\.?»); `palabras` las palabras normalizadas de ese rótulo (entran a `fuerte` y a `ignorables`); `tambienIgnora` las que solo entran a `ignorables`. Al menos un rótulo.
//   calificadoresNumero      → (opcional) palabras extra, solo letras minúsculas, que vuelven «no documento» a una cifra que las sigue.

// Una CORTESÍA o una respuesta suelta no es un nombre.
const ND_NO_NOMBRE = new Set(['gracias', 'perfecto', 'listo', 'lista', 'ok', 'okay', 'bueno', 'buena', 'claro', 'si', 'no', 'hola', 'buenas', 'buenos', 'dias', 'tardes', 'noches', 'bien', 'genial', 'excelente', 'entendido', 'entiendo', 'correcto', 'dale', 'nada', 'muchas', 'mil', 'favor', 'porfa', 'adios', 'chau', 'saludos', 'ya', 'aqui', 'aca', 'ahi', 'ninguno', 'ninguna']);
// Lo que antecede a un nombre en una frase («me llamo Ana», «a nombre de Ana», un saludo) y lo que lo sigue («por favor»).
const ND_NOMBRE_ENTRADAS = ['mi nombre es', 'el nombre es', 'a nombre de', 'me llamo', 'buenos dias', 'buenas tardes', 'buenas noches', 'buen dia', 'soy', 'nombre', 'hola', 'buenas'];
const ND_SALUDO_PEGADO = /^(?:buend[ií]as?|buenosd[ií]as|buenastardes|buenasnoches|wenas?|ola|holi)$/;   // solo, no es un nombre
const ND_NOMBRE_COLAS = ['por favor', 'porfa', 'gracias'];
const ND_NOMBRE_PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'da', 'di', 'van', 'von', 'san', 'santa', 'en', 'a', 'con', 'para', 'por']);
// Palabras que, EN CUALQUIER LUGAR del texto, lo vuelven «no es un nombre» (intención, consulta o cortesía de despedida). Los rótulos del documento de cada país se suman por `d.rotulos`.
const ND_NO_NOMBRE_FUERTE = new Set(['pagar', 'pago', 'pagos', 'persona', 'personas', 'humano', 'humana', 'vendedor', 'vendedora', 'asesor', 'asesora', 'efectivo', 'tarjeta', 'transferencia', 'qr', 'deposito', 'descuento', 'rebaja', 'envio', 'envios', 'recoger', 'recojo', 'retiro', 'retirar', 'puede', 'pueden', 'tienen', 'tienes', 'tenes', 'tiene', 'hay', 'quiero', 'quisiera', 'necesito', 'otro', 'otra', 'otros', 'otras', 'color', 'colores', 'talla', 'tamano', 'modelo', 'precio', 'precios', 'stock', 'horario', 'gracias', 'chau', 'adios', 'espera', 'esperame', 'momento', 'cancelo', 'cancelar', 'nada', 'todo', 'ninguno', 'ninguna']);
// Palabras de FRASE que un nombre en minúsculas o con mayúsculas mezcladas no lleva (verbos de dar un dato, muletillas, asentimientos, parentescos, momentos).
const ND_NO_NOMBRE_COMUN = new Set(['ya', 'te', 'me', 'se', 'le', 'lo', 'nos', 'mi', 'mis', 'su', 'sus', 'tu', 'tus', 'que', 'es', 'esta', 'estan', 'son', 'soy', 'paso', 'pasa', 'pase', 'pasar', 'mando', 'manda', 'mande', 'mandar', 'envio', 'envia', 'envie', 'enviar', 'recoge', 'recogen', 'recogera', 'retira', 'retiran', 'bien', 'listo', 'lista', 'ok', 'okey', 'okay', 'dale', 'claro', 'gracias', 'vale', 'perfecto', 'si', 'no', 'hola', 'buenas', 'buenos', 'manana', 'tarde', 'noche', 'hoy', 'ahora', 'esposo', 'esposa', 'hermano', 'hermana', 'hijo', 'hija', 'mama', 'papa', 'madre', 'padre', 'amigo', 'amiga', 'primo', 'prima', 'tio', 'tia', 'vecino', 'vecina', 'jefe', 'dato', 'datos', 'numero', 'celular', 'cel', 'telefono']);
// La PRIMERA palabra de un nombre nunca es un deíctico, un demostrativo, un verbo de entrega ni un imperativo común («Ahí va», «Ese sería», «Apunta nomás»): regla por palabra completa, no lista de frases.
const ND_NO_NOMBRE_INICIO = new Set(['ahi', 'aqui', 'aca', 'alla', 'ese', 'esa', 'eso', 'este', 'esta', 'esto', 'va', 'van', 'sera', 'seria', 'apunta', 'apunte', 'anota', 'anote', 'toma', 'tome', 'mira', 'mire', 'pon', 'ponga', 'ya', 'ok', 'listo', 'dale', 'bien', 'claro', 'gracias', 'te', 'le', 'lo', 'mi', 'es', 'son']);
// Palabras que califican una cifra como OTRA cosa (un teléfono, un monto, una cuenta, un pedido, una factura…): detrás de ellas un número suelto no es un documento. Las propias de un mercado («nit», «bs») se suman por `d.calificadoresNumero`.
const ND_CALIFICADORES_NUMERO = 'tel[eé]fono|tel|celular|cel|whatsapp|monto|cuenta|total|precio|pedido|c[oó]digo|orden|n[uú]mero|nro|referencia|ref|operaci[oó]n|factura|comprobante';
const ND_RE_CALIFICA_NUMERO = new RegExp('\\b(?:' + ND_CALIFICADORES_NUMERO + ')\\b\\D{0,15}\\d', 'i');
// La forma de un celular SIN rótulo por mercado: un número con esa forma no se toma por documento (salvo que el celular ya esté). `null`: ese mercado no tiene un celular de ocho cifras que se confunda con un documento.
// Un mercado desconocido se trata como el primero (como en `core/texto/celular.js`).
const ND_CELULAR_SUELTO = { BO: /^[67]\d{7}$/, AR: null };
function ndCelularSuelto(mercado) {
  return Object.prototype.hasOwnProperty.call(ND_CELULAR_SUELTO, mercado) ? ND_CELULAR_SUELTO[mercado] : ND_CELULAR_SUELTO.BO;
}

function ndCrear(d) {
  // ---- Lo que `d` debe traer, comprobado al crear: sin esto, error en voz alta (nunca un valor por omisión que cambie la conducta en silencio). ----
  if (d === null || typeof d !== 'object') throw new Error('ndCrear: falta la fábrica de dependencias `d`');
  for (const k of ['norm', 'linea', 'sinConfirmacion']) {
    if (typeof d[k] !== 'function') throw new Error('ndCrear: falta d.' + k + ' (debe ser una función)');
  }
  if (!Array.isArray(d.intenciones) || d.intenciones.length === 0 || d.intenciones.some((f) => typeof f !== 'function')) throw new Error('ndCrear: d.intenciones debe ser una lista, no vacía, de funciones');
  if (!Array.isArray(d.rotulos) || d.rotulos.length === 0) throw new Error('ndCrear: d.rotulos debe ser una lista no vacía de { patron, palabras }');
  for (const r of d.rotulos) {
    if (r === null || typeof r !== 'object' || typeof r.patron !== 'string' || r.patron === '' || !Array.isArray(r.palabras) || r.palabras.length === 0
      || r.palabras.some((w) => typeof w !== 'string' || w === '') || (r.tambienIgnora !== undefined && (!Array.isArray(r.tambienIgnora) || r.tambienIgnora.some((w) => typeof w !== 'string' || w === '')))) {
      throw new Error('ndCrear: cada elemento de d.rotulos debe ser { patron: texto, palabras: [texto…], tambienIgnora?: [texto…] }');
    }
    new RegExp(r.patron, 'i');   // un patrón mal escrito falla aquí, al crear
  }
  const extra = d.calificadoresNumero === undefined ? [] : d.calificadoresNumero;
  if (!Array.isArray(extra) || extra.some((w) => typeof w !== 'string' || !/^[a-z]+$/.test(w))) throw new Error('ndCrear: d.calificadoresNumero debe ser una lista de palabras en minúsculas, solo letras');
  const norm = (t) => d.norm(t);
  const crudoDe = (t) => String(t === undefined || t === null ? '' : t);
  // Sin palabras propias del comercio, la expresión base (`ND_RE_CALIFICA_NUMERO`); con ellas, la misma con las suyas sumadas.
  const reCalifica = extra.length === 0 ? ND_RE_CALIFICA_NUMERO : new RegExp('\\b(?:' + ND_CALIFICADORES_NUMERO + '|' + extra.join('|') + ')\\b\\D{0,15}\\d', 'i');
  const fuerte = new Set(ND_NO_NOMBRE_FUERTE);
  const ignorables = new Set();
  for (const r of d.rotulos) {
    r.palabras.forEach((w) => { fuerte.add(w); ignorables.add(w); });
    (r.tambienIgnora || []).forEach((w) => ignorables.add(w));
  }
  const patronRotulo = d.rotulos.map((r) => r.patron).join('|');
  const coincideDe = (coincide) => (typeof coincide === 'function' ? coincide : () => false);

  function quitarEntradas(tokens, entradas, alFinal) {
    const w = tokens.slice();
    const lista = entradas.slice().sort((a, b) => b.split(' ').length - a.split(' ').length);
    for (;;) {
      const e = lista.find((x) => { const k = x.split(' ').length; return w.length >= k && (alFinal ? w.slice(w.length - k) : w.slice(0, k)).join(' ') === x; });
      if (e === undefined) return w;
      w.splice(alFinal ? w.length - e.split(' ').length : 0, e.split(' ').length);
    }
  }
  // ¿Es una PALABRA DE CONTROL (cortesía suelta, despedida, orden de una intención) y no un dato? Es la validación mínima de todo texto libre que se guarda TAL CUAL.
  function esControl(t) {
    const n = norm(t);
    const ws = n.split(' ').filter((w) => w !== '');
    if (ws.length === 0) return true;
    if (ws.every((w) => ND_NO_NOMBRE.has(w))) return true;
    if (ws.some((w) => w === 'gracias' || w === 'chau' || w === 'adios' || w === 'porfa')) return true;   // una cortesía o una despedida en cualquier lugar
    return d.intenciones.some((f) => f(n) === true);
  }
  // El nombre NO es: una cortesía, una intención ni una pieza del catálogo (estas listas valen SOLO para el nombre).
  function nombreRechazado(t, coincide) {
    const n = norm(t);
    const ws = n.split(' ').filter((w) => w !== '');
    if (esControl(t) || ws.some((w) => fuerte.has(w))) return true;
    return coincideDe(coincide)(t) === true;
  }
  // El texto libre que se guarda TAL CUAL (la ciudad, la aclaración): una línea, con al menos una letra, de 2 a `max` caracteres, que no sea una palabra de control ni la elección de un modo.
  function textoLibreValido(texto, max, esCiudad, coincide) {
    const t = d.linea(crudoDe(texto), 1500).replace(/\s+/g, ' ').trim();
    if (t.length < 2 || t.length > max || !/\p{L}/u.test(t)) return '';
    // Un número largo (un documento, un teléfono, un registro tributario) no se guarda en un texto libre.
    if (/\d[\d .-]{4,}\d/.test(t)) return '';
    if (esControl(t) || (esCiudad !== false && coincideDe(coincide)(t) === true)) return '';
    return t;
  }
  // El NOMBRE que devolvió el modelo: solo un TRAMO CONTIGUO de una frase del cliente (lo demás de esa frase es vacío o una ENTRADA conocida), solo letras, espacios, apóstrofo, punto y guion (sin cifras), 60 caracteres o menos,
  // 1 a 5 palabras (`minPalabras` 1 basta para quien retira; la entrega pide 2 o más), sin cortesías, intenciones ni piezas del catálogo, sin partículas en los extremos y con mayúscula inicial (una palabra sola siempre).
  function nombreValido(valor, textoCliente, minPalabras, coincide, conDato) {
    const min = minPalabras === 1 ? 1 : 2;
    const t0 = crudoDe(valor).replace(/\s+/g, ' ').trim();
    // Una palabra con punto interno («juan.perez.com») no es un nombre: WhatsApp la volvería enlace («Juan P. Gómez» sigue valiendo).
    if (t0 === '' || t0.length > 60 || /[^\p{L} .'-]|\.\p{L}/u.test(t0)) return '';
    let crudas = t0.split(' ');
    const ini = crudas.length - quitarEntradas(crudas.map((x) => norm(x)), ND_NOMBRE_ENTRADAS, false).length;
    crudas = crudas.slice(ini);
    const fin = crudas.length - quitarEntradas(crudas.map((x) => norm(x)), ND_NOMBRE_COLAS, true).length;
    crudas = crudas.slice(0, crudas.length - fin);
    const t = crudas.join(' ');
    if (t === '' || crudas.length < min || crudas.length > 5 || (crudas.length === 1 && crudas[0].length < 3)) return '';
    const normales = norm(t).split(' ').filter((w) => w !== '');
    if (normales.every((w) => ND_SALUDO_PEGADO.test(w))) return '';
    // Regla por PRIMERA palabra (no lista de frases): un deíctico, un verbo de entrega o un imperativo no empieza un nombre; se compara la palabra completa («Esteban», «Clara» valen).
    if (ND_NOMBRE_PARTICULAS.has(normales[0]) || ND_NOMBRE_PARTICULAS.has(normales[normales.length - 1]) || ND_NO_NOMBRE_INICIO.has(normales[0])) return '';
    // Una palabra TODA en mayúsculas junto a otras con mayúscula inicial y minúsculas («Ana Pérez ABCDEF») es una clave o un documento con letras, no parte del nombre.
    const gritadas = crudas.filter((w) => w.length >= 2 && w === w.toUpperCase() && w !== w.toLowerCase());
    // Si el mensaje ya trae el documento con cifras, un apellido en mayúsculas («Ana PÉREZ 4412345») es parte del nombre.
    if (gritadas.length > 0 && gritadas.length < crudas.length && !/\d{5,}/.test(crudoDe(textoCliente).replace(/[.\s-]/g, ''))) return '';
    if (nombreRechazado(t, coincide)) return '';
    // Un TRAMO CONTIGUO de una frase del cliente, con lo demás de esa frase vacío o conocido.
    const frases = d.sinConfirmacion(textoCliente).split(/[,;!?¿\n]+|(?<=\p{L}{2})\.(?:\s+|$)/u).map((x) => x.trim()).filter((x) => x !== '');
    const palabrasV = crudas.map((x) => norm(x));
    for (const fr of frases) {
      const ws = fr.split(/\s+/).filter((x) => x !== '');
      const nws = ws.map((x) => norm(x));
      // Lo que el CÓDIGO ya lee como otro dato en la misma frase (el rótulo del documento y su cifra) no cuenta como «lo que queda fuera» del nombre.
      const libre = (lista) => lista.join(' ').split(' ').filter((x) => x !== '' && !/^\d+$/.test(x) && !ignorables.has(x));
      for (let i = 0; i + crudas.length <= ws.length; i++) {
        if (!palabrasV.every((p, j) => nws[i + j] === p)) continue;
        const antes = quitarEntradas(libre(nws.slice(0, i)), ND_NOMBRE_ENTRADAS, false);
        const despues = quitarEntradas(libre(nws.slice(i + crudas.length)), ND_NOMBRE_COLAS, false);
        if (antes.length > 0 || despues.length > 0) continue;
        // Mayúsculas: un nombre de UNA palabra lleva mayúscula inicial. Uno de varias vale con todas las palabras con inicial mayúscula o todas en minúscula. La MEZCLA («Ana pérez») solo vale cuando el mensaje trae
        // un documento o un celular (`conDato`): sin ese dato, «Vale perfecto» o «Lo recoge mi hermano» serían nombres. Y minúsculas o mezcla no admiten palabras de frase (`ND_NO_NOMBRE_COMUN`): «ya te paso», «está bien».
        const tramo = ws.slice(i, i + crudas.length);
        const cap = (x) => x.charAt(0) !== x.charAt(0).toLowerCase();
        const importantes = tramo.filter((x) => !ND_NOMBRE_PARTICULAS.has(norm(x)));
        const todasCap = importantes.every(cap);
        const ningunaCap = importantes.every((x) => !cap(x));
        if (crudas.length === 1 ? !todasCap : !(todasCap || ningunaCap || conDato === true)) continue;
        if (crudas.length > 1 && !todasCap && normales.some((w) => ND_NO_NOMBRE_COMUN.has(w))) continue;
        return t;
      }
    }
    return '';
  }
  // «Hola, soy Oscar»: el nombre con que el cliente se presenta, para saludarlo (se valida como cualquier nombre; NO se guarda).
  function nombreDeSaludo(texto, coincide) {
    const m = /(?:^|[\s,.!¡])(?:soy|me llamo|mi nombre es)\s+(\p{Lu}\p{L}+)(?=[\s,.!?]|$)/u.exec(crudoDe(texto));
    const n = m ? nombreValido(m[1], texto, 1, coincide) : '';
    return n !== '' ? utCapitalizarNombre(n) : '';
  }
  // El DOCUMENTO: una cifra de 5 a 13 dígitos; nunca un celular (la forma del mercado, `ND_CELULAR_SUELTO`) sin rótulo; nunca con «teléfono», «monto»… antes.
  // Devuelve { valor, rotulado }: `rotulado` es que el cliente lo escribió con su rótulo («CI 4412345», «el DNI es…»). Una cifra SIN rótulo solo vale si el asistente pidió el documento (`aceptaSuelto`),
  // y una cifra sin rótulo NUNCA cuenta como «reconocido». `celularListo`: el celular ya está (guardado o leído en este turno): entonces un número con forma de celular que sobra es el documento.
  function documentoDelTexto(texto, aceptaSuelto, mercado, celularListo) {
    const crudo = crudoDe(texto);
    const largo = (s) => { const dg = s.replace(/\D/g, ''); return dg.length >= 5 && dg.length <= 13; };
    // El documento puede traer letras: una extensión delante («LP4412345») o un complemento detrás («4412345-1A»). Se guarda COMPLETO, tal cual; el largo (5 a 13) se cuenta sobre las cifras.
    const rotulado = new RegExp('\\b(?:' + patronRotulo + ')\\b\\D{0,15}?((?:[A-Za-z]{1,3}-?)?\\d[\\d.-]{3,14}\\d(?:-?[A-Za-z]{1,2})?)(?![\\dA-Za-z])', 'i').exec(crudo);
    if (rotulado && largo(rotulado[1])) return { valor: rotulado[1], rotulado: true };
    if (aceptaSuelto !== true || reCalifica.test(crudo)) return { valor: '', rotulado: false };
    // Una pieza del mensaje (separada por espacios) con forma de documento: [letras] cifras [-complemento].
    const re = /(?<![\dA-Za-z.-])(?:[A-Za-z]{1,3}-?)?\d[\d.-]{3,14}\d(?:-?[A-Za-z]{1,2})?(?![\dA-Za-z.-])/g;
    const celular = ndCelularSuelto(mercado);
    let m;
    while ((m = re.exec(crudo)) !== null) {
      if (largo(m[0]) && (/[A-Za-z]/.test(m[0]) || celular === null || celularListo === true || !celular.test(m[0].replace(/\D/g, '')))) return { valor: m[0], rotulado: false };
    }
    return { valor: '', rotulado: false };
  }
  return { nombreValido, nombreDeSaludo, documentoDelTexto, textoLibreValido, esControl, nombreRechazado, quitarEntradas, fuerte, ignorables };
}
