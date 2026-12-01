// CORE · TEXTO · FRASE (01/12/2026). `ctFrase(plantilla, valores)` arma una frase desde una PLANTILLA con marcadores `{CLAVE}` y sus valores. Función PURA para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node, sin retorno de nivel superior.
// La plantilla es un DATO del tenant (texto fijo con huecos); el valor es lo que arma el código (un monto, un nombre, un código). Reglas, todas con su prueba negada (`admin/pruebas/core/frase.test.ts`):
//   - un marcador es `{` + una letra mayúscula + mayúsculas, cifras o guion bajo + `}`. Cualquier otra llave (`{`, `}`, `{minúscula}`) es texto literal y no pide ningún valor;
//   - UNA sola pasada: un valor que contiene `{OTRA}` NO se vuelve a reemplazar (un nombre o un texto del cliente nunca arma un marcador);
//   - el valor entra LITERAL: el reemplazo es una función, así que un `$&`, `$1` o `$$` del valor no se interpreta;
//   - lanza un error si la plantilla no es texto, si `valores` no es un objeto, si falta el valor de un marcador, si sobra un valor que ningún marcador usa, o si un valor no es un texto ni un número finito.
// NO filtra el resultado: NIEGA_IA y CB_PROHIBIDAS se aplican en quien llama, sobre la frase ya armada (este archivo no sabe de negocios, cobros ni identidad). Sin ningún texto, nombre ni monto de un cliente.
function ctFrase(plantilla, valores) {
  if (typeof plantilla !== 'string') throw new Error('ctFrase: la plantilla debe ser un texto');
  if (valores === null || typeof valores !== 'object' || Array.isArray(valores)) throw new Error('ctFrase: los valores deben ser un objeto');
  const usados = new Set();
  const frase = plantilla.replace(/\{([A-Z][A-Z0-9_]*)\}/g, (marcador, clave) => {
    if (!Object.prototype.hasOwnProperty.call(valores, clave)) throw new Error('ctFrase: falta el valor de ' + marcador);
    const valor = valores[clave];
    if (typeof valor !== 'string' && !(typeof valor === 'number' && Number.isFinite(valor))) throw new Error('ctFrase: el valor de ' + marcador + ' debe ser un texto o un número');
    usados.add(clave);
    return String(valor);
  });
  for (const clave of Object.keys(valores)) if (!usados.has(clave)) throw new Error('ctFrase: sobra el valor «' + clave + '» (la plantilla no tiene ese marcador)');
  return frase;
}
// La plantilla `clave` de un objeto de plantillas (el dato del tenant): lanza si falta o está vacía.
function ctPlantilla(frases, clave) {
  if (frases === null || typeof frases !== 'object' || typeof frases[clave] !== 'string' || frases[clave].trim() === '') throw new Error('Falta la frase «' + clave + '» (o está vacía) en los datos del comercio');
  return frases[clave];
}
// Lo que la plantilla dice ANTES de su primer marcador (para ubicarla dentro de un texto ya armado); lanza si no hay texto antes.
function ctPrefijo(plantilla) {
  const i = String(plantilla).search(/\{[A-Z][A-Z0-9_]*\}/);
  const prefijo = i < 0 ? String(plantilla) : String(plantilla).slice(0, i);
  if (prefijo.trim() === '') throw new Error('ctPrefijo: la frase no tiene texto antes de su primer marcador');
  return prefijo;
}
// La plantilla como expresión regular ANCLADA AL INICIO: el texto fijo se escapa literal y cada marcador se reemplaza por su fragmento de expresión (`{ MARCADOR: fragmento }`).
// Exige EXACTAMENTE esos marcadores, cada uno una vez, y ningún otro; si no, lanza. Los fragmentos se insertan TAL CUAL en la expresión: los pasa siempre el código, nunca un dato.
function ctComoExpresion(plantilla, fragmentos) {
  const claves = Object.keys(fragmentos).map((k) => '{' + k + '}');
  const marcadores = String(plantilla).match(/\{[A-Z][A-Z0-9_]*\}/g) || [];
  if (marcadores.slice().sort().join() !== claves.slice().sort().join()) throw new Error('ctComoExpresion: la plantilla debe traer exactamente un ' + claves.join(' y un ') + ' y ningún otro marcador');
  const literal = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^' + String(plantilla).split(/(\{[A-Z][A-Z0-9_]*\})/).map((t, i) => (i % 2 ? fragmentos[t.slice(1, -1)] : literal(t))).join(''));
}
