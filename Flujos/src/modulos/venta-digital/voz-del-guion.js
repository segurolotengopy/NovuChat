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
