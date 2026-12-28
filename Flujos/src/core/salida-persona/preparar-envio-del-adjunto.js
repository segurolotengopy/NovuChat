// SALIDA DE PERSONA (adjuntos, B3), paso B: de la respuesta de la subida (`Subir a Meta` o `Subir al relé`)
// al cuerpo del envio. Se ejecuta una vez por item (modo "cada item").
//
// Meta, y el rele, responden a la subida con { id }. Ese id va en el cuerpo del mensaje
// (`{ type, [type]: { id, caption?, filename?, voice? } }`): NUNCA un `link`. Una subida que no
// dio un id legible no envia nada: sale como `adjuntoSinEnvio` (rechazado reintentable, porque
// no se entrego ningun mensaje), sin binario, leyenda ni nombre.
const p = $('Planificar lote').item.json;
const r = $input.item.json || {};
const base = { mensajeId: p.mensajeId, conversacionId: p.conversacionId };
const falla = (c) => ({ json: { ...base, ruta: 'ninguna', adjuntoSinEnvio: c } });

if (r.statusCode === undefined) return falla('NV-ADJUNTO-SUBIDA');
const estado = Number(r.statusCode);
let cuerpo = r.body;
if (typeof cuerpo === 'string') { try { cuerpo = JSON.parse(cuerpo); } catch (e) { cuerpo = {}; } }
if (cuerpo === null || typeof cuerpo !== 'object') cuerpo = {};

if (!(estado >= 200 && estado < 300)) {
  const err = (cuerpo.error && typeof cuerpo.error === 'object') ? cuerpo.error : {};
  let codigo = String(err.code ?? '');
  let legible = /^[0-9]{1,10}$/.test(codigo);
  if (p.canal === 'rele') {
    // Error del rele: `WM-nnnn`; si es un rechazo de Meta (WM-3040) con su codigo, ese.
    codigo = String(err.codigo ?? '');
    legible = /^WM-[0-9]{4}$/.test(codigo);
    const meta = String(err.metaCodigo ?? '');
    if (codigo === 'WM-3040' && /^[0-9]{1,10}$/.test(meta)) codigo = meta;
  }
  return falla(legible ? 'NV-ADJUNTO-SUBIDA-' + codigo : 'NV-ADJUNTO-SUBIDA');
}
const id = typeof cuerpo.id === 'string' ? cuerpo.id : '';
const formaDelId = p.canal === 'rele' ? /^[0-9]{1,30}$/ : /^[A-Za-z0-9_.-]{1,128}$/;
if (!formaDelId.test(id)) return falla('NV-ADJUNTO-SUBIDA');

const c = p.cuerpoAdjunto;
const cuerpoEnvio = { ...c, [c.type]: { id, ...c[c.type] } };
if (p.canal === 'rele') return { json: { ...base, ruta: 'enviar-rele', claveRele: p.claveRele, cuerpoEnvio } };
return { json: { ...base, ruta: 'enviar', cuerpoEnvio } };
