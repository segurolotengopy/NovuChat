// SUBIDA DE MEDIOS, paso 2: lo que vuelve a quien subió.
//
// Sale SOLO `{ id }` o el código de error del relé (`WM-xxxx`, si es reintentable y el
// código numérico de Meta). Nunca el cuerpo crudo de la respuesta ni sus cabeceras.
const r = $input.first().json;
const cuerpo = r.body || {};
if (r.statusCode === 200 && /^[0-9]{1,30}$/.test(String(cuerpo.id || ''))) {
  return [{ json: { estado: 200, cuerpo: { id: String(cuerpo.id) } } }];
}
const e = cuerpo.error || {};
const error = { rele: Number(r.statusCode) || 0 };
if (/^WM-[0-9]{4}$/.test(String(e.codigo || ''))) error.codigo = e.codigo;
if (typeof e.reintentable === 'boolean') error.reintentable = e.reintentable;
if (Number.isInteger(e.metaCodigo)) error.metaCodigo = e.metaCodigo;
return [{ json: { estado: 502, cuerpo: { error } } }];
