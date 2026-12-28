// CONTROL DE RESPALDO · el flujo cuyo modelo recibe TODO en la instrucción de sistema (opción `todoEnElSistema` de `control-de-respaldo.mjs`; prefijo `rs`). Puro y sin globales de Node.
//   rsRevisable(cuerpo, reservados) → una COPIA del cuerpo del turno con la que `rsDelTurno` arma los datos de la revisión; el cuerpo que recibe el modelo no cambia.
// (1) De la instrucción de sistema salen las líneas `reservados` (datos del CLIENTE: la revisión recibe solo lo del comercio y del turno).
// (2) Lo que sigue al mensaje del cliente en el último turno (la ficha del anuncio: texto de un TERCERO) viaja junto a la pregunta, que la revisión usa para entender la respuesta y NUNCA como dato del comercio. Va delante del mensaje, para que un recorte por largo no se lleve lo del cliente.
function rsRevisable(cuerpo, reservados) {
  const sistema = cuerpo.systemInstruction.parts[0].text.split('\n').filter((l) => !reservados.some((r) => l.startsWith(r))).join('\n');
  const contents = cuerpo.contents.slice();
  const ultimo = contents[contents.length - 1];
  const partes = ultimo.parts.map((p) => String((p && p.text) || ''));
  contents[contents.length - 1] = { role: ultimo.role, parts: [{ text: partes.slice(1).concat([partes[0]]).join('\n') }] };
  return Object.assign({}, cuerpo, { systemInstruction: { parts: [{ text: sistema }] }, contents: contents });
}
