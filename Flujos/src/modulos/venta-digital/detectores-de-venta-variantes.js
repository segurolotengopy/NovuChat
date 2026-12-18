// MÓDULO VENTA DIGITAL · VARIANTES OPT-IN DE DOS DETECTORES (prefijo `dv`, 18/12/2026). Funciones PURAS para incluir byte a byte en un nodo Code de n8n (JS), DESPUÉS de `detectores-de-venta.js` (usan sus constantes y ayudas).
// Son archivos APARTE a propósito: `detectores-de-venta.js` no cambia ni un byte, así que ningún flujo ya armado cambia. Quien necesite la variante incluye este archivo y llama a la función con otro nombre; quien no, sigue con la de siempre.
//   dvAfirmaAgregadoConTilde(texto, procedimiento)   como `dvAfirmaAgregado`, pero «aparte» (adverbio: «aparte del envío…») NO es «aparté» (hecho): ese verbo exige la tilde.
//   dvPideDatoProhibidoEncomienda(texto, norm)       como `dvPideDatoProhibido`, para comercios que envían por encomienda: «encomienda(s)» no es un dato que no se pide, y una oración «según tu localidad / ciudad / destino» no pide transporte (flota, terminal) por nombrarlo. Dirección, teléfono y ubicación se siguen rechazando.
const DV_RE_HECHO_PASADO_CON_TILDE = new RegExp(DV_RE_HECHO_PASADO.source.replace('apart[eé]', 'apart\\u00e9'), 'u');
function dvAfirmaAgregadoConTilde(texto, procedimiento) {
  const t = dvTexto(texto).toLowerCase().replace(/\bque (?!(?:te|le|se|me|lo|la|les|nos) )\w+/g, ' ');
  return DV_RE_HECHO_PASADO_CON_TILDE.test(t) || (procedimiento !== true && DV_RE_HECHO_PRESENTE.test(t));
}
const DV_RE_ENCOMIENDA = /\bencomiendas?\b/g;
const DV_RE_SEGUN_LOCALIDAD = /\bsegun (?:tu|su) (?:localidad|ciudad|destino)\b/;
const DV_RE_DATO_DIRECTO = /\b(?:su direccion|tu direccion|direccion exacta|direccion de (?:entrega|envio|domicilio|su casa|tu casa)|domicilio|telefono|numero de contacto|numero de telefono|whatsapp de contacto|su ubicacion|tu ubicacion|ubicacion exacta|ubicacion actual)\b/;
function dvPideDatoProhibidoEncomienda(texto, norm) {
  const n = dvNormDe(norm);
  return dvOraciones(texto, true).some((oracion) => {
    const t = n(oracion).replace(DV_RE_ENCOMIENDA, ' ');
    if (DV_RE_SEGUN_LOCALIDAD.test(t) && !DV_RE_DATO_DIRECTO.test(t)) return false;
    return DV_RE_DATO_NO_SE_PIDE.test(t) && (/[?¿]/.test(oracion) || DV_RE_VERBO_PEDIR.test(t) || DV_RE_PIDE_CON_VERBO.test(t));
  });
}
