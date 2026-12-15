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
// Los lugares nombrados en la CIUDAD del mensaje: solo lo de antes de la primera coma, punto y coma o salto de línea. La aclaración («Montero, calle Cochabamba 45») no es un destino,
// salvo que el tramo sea SOLO el nombre de un lugar («Santa Cruz, Potosí» son dos destinos). Una primera parte con cifras o con palabras de dirección («calle Potosí», «barrio Oruro») tampoco.
function duLugaresDeLaCiudad(texto, lugares) {
  var partes = String(texto === undefined || texto === null ? '' : texto).split(/[,;\n]/);
  var parte = partes[0];
  if (/\d/.test(parte) || /\s(?:calle|av|avda|avenida|barrio|zona|plaza|esquina|mercado|terminal|edificio|urbanizacion|oficina|agencia|sucursal|flota)\s/.test(duPlano(parte))) return [];
  var salida = duLugaresNombrados(parte, lugares);
  for (var i = 1; i < partes.length; i++) {
    var solo = duLugaresNombrados(partes[i], (Array.isArray(lugares) ? lugares : []).filter(function (par) { return Array.isArray(par) && duPlano(par[1]) === duPlano(partes[i]); }));
    if (solo.length === 1 && salida.indexOf(solo[0]) === -1) salida.push(solo[0]);
  }
  return salida;
}
