// =============================================================================
// DATOS EN VIVO: los datos del comercio que llegan sin PR (parte B, 25/12/2026).
// =============================================================================
// `configuracionFlujo` agrega `datosDelAsistente: { version, estado, claves }` SOLO a un comercio encendido. Esta pieza
// mezcla esas claves sobre lo incrustado en «Config base». Sin esa respuesta devuelve EL MISMO objeto: nada cambia.
// JavaScript plano para un nodo Code: sin require. El servidor ya validó la versión; esto es la segunda barrera:
//  1. Solo las claves que el flujo declara y que ya existen en «Config base». Las reservadas (canal, estado, rótulos y
//     cobro) no entran aunque alguien las declare. Las reglas duras del nodo se aplican DESPUÉS, encima de esto.
//  2. Una clave de frases fijas solo entra si el flujo da su filtro de salida (`filtrarFrase`), y cada frase lo pasa.
//  3. Todo valor es DATO: un texto que empiece con «=» o traiga «{{» se descarta.
//  4. Subclave por subclave: la que falta, viene vacía, es de otro tipo o pierde una marca {ALIAS} o {MONTO} deja la
//     incrustada. Los NOMBRES internos son siempre los incrustados: un nombre nuevo no entra (no llega a ningún prompt).

const DV_RESERVADAS = ['phoneNumberId', 'numeroDueno', 'waGraphVersion', 'estadoComercio', 'mensajeComercioSuspendido',
  'rotuloDemo', 'captionQr', 'textoPagoSimulado', 'qrMediaId', 'qrUrl', 'cobroReal', 'cobroSimulado', 'negativaSinRespaldo',
  'avisarDueno', 'textoAvisoTransferencia', 'avisoPlantilla', 'porCodigo', 'mensajeCodigo'];
const DV_DE_FRASES = ['textos', 'frases', 'frasesSalida', 'derivacionIntros', 'motivosAviso', 'botonDerivacion', 'saludoBotonDerivacion'];
const DV_MARCAS = ['{ALIAS}', '{MONTO}'];

const dvObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const dvHas = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const dvJson = (s) => {
  if (typeof s !== 'string' || !/^\s*[\[{]/.test(s)) return undefined;
  try { return JSON.parse(s); } catch { return undefined; }
};

/** El valor vivo ya limpio contra el incrustado, o `undefined` si no sirve (manda el incrustado). */
function dvValor(vivo, fijo, filtro, nivel) {
  if (nivel > 6) return undefined;
  if (typeof vivo === 'string') {
    if (typeof fijo !== 'string') return undefined;
    if (vivo.includes('{{') || vivo.trimStart().startsWith('=')) return undefined;
    if (vivo.trim() === '' && fijo.trim() !== '') return undefined;
    if (DV_MARCAS.some((m) => fijo.includes(m) && !vivo.includes(m))) return undefined;
    if (filtro && filtro(vivo) !== true) return undefined;
    return vivo;
  }
  if (typeof vivo === 'number') return Number.isFinite(vivo) && typeof fijo === 'number' ? vivo : undefined;
  if (typeof vivo === 'boolean') return typeof fijo === 'boolean' ? vivo : undefined;
  if (Array.isArray(vivo)) {
    if (!Array.isArray(fijo)) return undefined;
    // Una lista se cambia entera o no se cambia. Cada elemento tiene la forma de los incrustados.
    const lista = vivo.map((x) => dvElemento(x, fijo, filtro, nivel + 1));
    return vivo.length && lista.every((x) => x !== undefined) ? lista : undefined;
  }
  if (!dvObjeto(vivo) || !dvObjeto(fijo)) return undefined;
  const salida = { ...fijo };
  for (const k of Object.keys(fijo)) {
    if (!dvHas(vivo, k)) continue;
    const v = dvValor(vivo[k], fijo[k], filtro, nivel + 1);
    if (v !== undefined) salida[k] = v;
  }
  return salida;
}

/** Un elemento de lista: del tipo de los incrustados; si es un objeto, con los nombres comunes a todos y solo nombres conocidos. */
function dvElemento(vivo, fijos, filtro, nivel) {
  if (!fijos.length) return undefined;
  // Una línea vacía (un separador del guion) entra solo si la lista incrustada ya trae alguna.
  if (!dvObjeto(fijos[0])) return dvValor(vivo, typeof vivo === 'string' && vivo.trim() === '' && fijos.includes('') ? '' : fijos[0], filtro, nivel);
  if (!dvObjeto(vivo) || !fijos.every(dvObjeto)) return undefined;
  const salida = {};
  for (const k of new Set(fijos.flatMap((f) => Object.keys(f)))) {
    const modelo = fijos.find((f) => dvHas(f, k))[k];
    const obligatoria = fijos.every((f) => dvHas(f, k));
    if (!dvHas(vivo, k)) { if (obligatoria) return undefined; continue; }
    const v = dvValor(vivo[k], modelo, filtro, nivel + 1);
    if (v === undefined) return undefined;
    salida[k] = v;
  }
  return salida;
}

/**
 * «Config base» con las claves en vivo encima. `claves`: las que este flujo admite. `opciones.filtrarFrase(texto)`:
 * el filtro de salida del flujo para sus frases fijas; sin él, ninguna clave de frases entra. Nunca lanza.
 */
function datosEnVivo(base, cuerpo, claves, opciones) {
  const vivas = cuerpo && cuerpo.datosDelAsistente && cuerpo.datosDelAsistente.claves;
  if (!dvObjeto(vivas)) return base;
  const salida = { ...base };
  let cambios = 0;
  for (const clave of claves) {
    if (!dvHas(vivas, clave) || !dvHas(base, clave) || DV_RESERVADAS.includes(clave)) continue;
    const deFrases = DV_DE_FRASES.includes(clave);
    const filtro = deFrases ? (opciones && opciones.filtrarFrase) : undefined;
    if (deFrases && typeof filtro !== 'function') continue;
    try {
      // En «Config base» un objeto o una lista viven como TEXTO JSON: se comparan y se devuelven en esa forma.
      const estructura = dvJson(base[clave]);
      const v = dvValor(vivas[clave], estructura !== undefined ? estructura : base[clave], filtro, 0);
      if (v === undefined) continue;
      const final = typeof v === 'object' ? JSON.stringify(v) : v;
      if (final !== base[clave]) { salida[clave] = final; cambios++; }
    } catch { /* la clave queda como está incrustada */ }
  }
  return cambios ? salida : base;
}
