// =============================================================================
// DESTINO ÚNICO (prefijo `du`): ¿cuántos lugares nombra un mensaje? PURA
// =============================================================================
// Se pega DELANTE del código de un nodo Code. Autosuficiente: no usa funciones de otro paquete, no lee la
// configuración y no conoce a ningún cliente. Sin `require`, `URL`, `Buffer` ni `crypto`. Funciones globales
// sin `export`.
//
// Un envío tiene UN solo destino. Quien llama pasa la lista de lugares (`[[id, título], …]`, por ejemplo los
// departamentos de su mercado) y el texto del cliente; la pieza devuelve los ids distintos cuyo título aparece
// como palabras completas, sin distinguir tildes ni mayúsculas. «Benito» no nombra a «Beni» y «paz» sola no
// nombra a «La Paz».

function duPlano(t) {
  return ' ' + String(t === undefined || t === null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
}
// Ids distintos (en el orden de la lista) cuyo título aparece en el texto como palabras completas.
function duLugaresNombrados(texto, lugares) {
  var t = duPlano(texto);
  var salida = [];
  if (!Array.isArray(lugares) || t.trim() === '') return salida;
  for (var i = 0; i < lugares.length; i++) {
    var par = lugares[i];
    if (!Array.isArray(par) || par.length < 2) continue;
    var titulo = duPlano(par[1]);
    if (titulo.trim() === '') continue;
    if (t.indexOf(titulo) !== -1 && salida.indexOf(par[0]) === -1) salida.push(par[0]);
  }
  return salida;
}
