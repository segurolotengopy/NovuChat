// =============================================================================
// CONTEXTO DEL MODELO DE VENTA (módulo `venta-digital`, prefijo `kx`): el catálogo vivo compacto y el reparto «bloque estable / contexto del turno» del cuerpo de la llamada
// =============================================================================
// Pieza común y PURA, sin nombre de cliente ni texto de comercio: los rótulos y las frases llegan ya armados (son DATO del comercio). Se pega DESPUÉS de `carrito.js` (`vcTexto`, `vcLimpiar`, `vcNumeroCorto`, `VC_ID`). JavaScript plano: sin `require`, `URL`, `Buffer` ni `crypto`, y nada de red.
//
// POR QUÉ EXISTE (Ajustes de Silvana n.º 6 y n.º 2, botón de Andres 17/12/2026): el modelo de conversación es Claude Haiku 5.5, con CACHÉ DE PROMPT. La caché solo sirve si el bloque `system` es IDÉNTICO entre turnos, así que
// lo que cambia en cada turno (la fecha, el pedido, el catálogo vivo, las notas) NO puede ir en `systemInstruction`: va en el último turno del cliente, DESPUÉS de lo que escribió (el mensaje es siempre la parte 0, como lo leen las suites y el n8n de mentira). Es el mismo reparto del chat de NovuChat
// (`systemInstruction` estática; el turno va en `contents`) y el que espera `mdPedido` (`core/modelo/proveedor.js`: la `systemInstruction` pasa a un solo bloque con `cache_control`).
//   kxCatalogoCompacto(vendibles, otros, d) → una línea por pieza: `id|nombre|categoría|stock|precio` (con `|precio en la otra moneda` si `otros` la trae). Solo piezas con id válido y precio entero positivo.
//   kxContenidos(historial, contexto, textoCliente) → los `contents` de la llamada: el historial como turnos reales y, al final, un turno del cliente con DOS partes: su mensaje (parte 0, entre <<< y >>>) y el CONTEXTO DEL TURNO (parte 1).
//   kxRecientes(historial, ahoraMs, ultimoMs) → el historial SOLO con lo de las últimas 24 h (cada recuerdo con su `ms`; uno viejo sin `ms` toma el último mensaje del cliente).
//   kxCuerpo(estable, contenidos, generacion) → `{ systemInstruction: { parts: [estable] }, contents, generationConfig }`, con la forma de Gemini que `mdPedido` convierte a Anthropic.
// Nada de esto decide la venta: el modelo conversa con estos datos y el CÓDIGO sigue calculando precios, totales y cobro.
const KX_MONEDA_ROTULO = { BOB: 'Bs', ARS: 'ARS' };
const KX_TOPE_CAMPO = 120;
// Un campo de una línea del catálogo compacto: sin «|», sin saltos de línea y sin enlaces (`vcLimpiar`).
function kxCampo(v) { return vcLimpiar(vcTexto(v).replace(/\|/g, ' '), KX_TOPE_CAMPO).slice(0, KX_TOPE_CAMPO); }
// El precio de una pieza con su moneda: el número y el rótulo de la moneda del vendible (sin ella, la que dice `monedaPorOmision`).
function kxPrecio(v, monedaPorOmision) {
  const moneda = v && typeof v.moneda === 'string' && KX_MONEDA_ROTULO[v.moneda] ? v.moneda : monedaPorOmision;
  return vcNumeroCorto(v.precioCentavos) + ' ' + (KX_MONEDA_ROTULO[moneda] || KX_MONEDA_ROTULO.BOB);
}
function kxVendible(v) {
  return v !== null && typeof v === 'object' && typeof v.id === 'string' && VC_ID.test(v.id) && Number.isSafeInteger(v.precioCentavos) && v.precioCentavos > 0;
}
// `d` = { sinStock: texto, sinCategoria: texto, monedaPorOmision: 'BOB' | 'ARS' } (los textos son dato del comercio). `otros` = las piezas del OTRO mercado (por id); sin ellas, solo el precio de este.
// `agotados` (opcional) = las piezas que el catálogo SÍ tiene pero hoy no se venden (`{ id, nombre, area }`, de `cxAgotados`): salen al final con stock `0` y sin precio (`id|nombre|categoría|0|`), para que el modelo sepa que existen y están agotadas. Nunca entran a un pedido ni a un precio (no son vendibles); como mucho `KX_TOPE_AGOTADOS`.
const KX_TOPE_AGOTADOS = 30;
function kxCatalogoCompacto(vendibles, otros, d, agotados) {
  const o = d !== null && typeof d === 'object' ? d : {};
  const sinStock = typeof o.sinStock === 'string' && o.sinStock.trim() !== '' ? o.sinStock : 'sin dato';
  const sinCategoria = typeof o.sinCategoria === 'string' && o.sinCategoria.trim() !== '' ? o.sinCategoria : 'sin categoría';
  const porId = new Map();
  for (const x of Array.isArray(otros) ? otros : []) if (kxVendible(x) && !porId.has(x.id)) porId.set(x.id, x);
  const lineas = [];
  for (const v of Array.isArray(vendibles) ? vendibles : []) {
    if (!kxVendible(v)) continue;
    const otro = porId.get(v.id);
    const categoria = kxCampo(v.area);
    const campos = [v.id, kxCampo(v.nombre), categoria === '' ? sinCategoria : categoria, Number.isSafeInteger(v.stock) && v.stock >= 0 ? String(v.stock) : sinStock, kxPrecio(v, o.monedaPorOmision)];
    if (otro) campos.push(kxPrecio(otro, o.monedaPorOmision === 'ARS' ? 'BOB' : 'ARS'));
    lineas.push(campos.join('|'));
  }
  const vistos = new Set(lineas.map((l) => l.split('|')[0]));
  for (const a of (Array.isArray(agotados) ? agotados : []).slice(0, KX_TOPE_AGOTADOS)) {
    if (a === null || typeof a !== 'object' || typeof a.id !== 'string' || !VC_ID.test(a.id) || vistos.has(a.id)) continue;
    const nombre = kxCampo(a.nombre);
    if (nombre === '') continue;
    vistos.add(a.id);
    const categoria = kxCampo(a.area);
    lineas.push([a.id, nombre, categoria === '' ? sinCategoria : categoria, '0', ''].join('|'));
  }
  return lineas.join('\n');
}
// Los `contents`: el historial (`{ r: 'u' | 'm', t }`) como turnos reales (los del asistente en el mismo formato `{"texto": …}` que se le pide) y, al final, UN turno del cliente con dos partes: lo que escribió entre <<< y >>> (parte 0) y el contexto del turno (parte 1).
// Lo que el cliente escribe nunca trae esos marcadores (se cambian por espacios) y no pasa de `tope` caracteres.
function kxContenidos(historial, contexto, textoCliente, tope) {
  const contents = (Array.isArray(historial) ? historial : []).filter((h) => h && (h.r === 'u' || h.r === 'm') && typeof h.t === 'string' && h.t !== '')
    .map((h) => ({ role: h.r === 'u' ? 'user' : 'model', parts: [{ text: h.r === 'u' ? h.t : JSON.stringify({ texto: h.t }) }] }));
  const texto = vcTexto(textoCliente).replace(/<<<|>>>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, Number.isInteger(tope) && tope > 0 ? tope : 1500);
  const partes = [{ text: '<<<' + texto + '>>>' }];
  if (typeof contexto === 'string' && contexto.trim() !== '') partes.push({ text: contexto });
  contents.push({ role: 'user', parts: partes });
  return contents;
}
// LA MEMORIA QUE VE EL MODELO: solo la conversación de las últimas 24 h (Andres por la Principal, 19/12/2026; caso real del 19/12 a la 01:11: «El televisor 32 es Smart?» arrastró
// los aires portátiles y el enlace del grupo de preguntas del día anterior). Cada recuerdo lleva `ms` (cuándo se guardó); uno guardado antes de este cambio no lo lleva y toma `ultimoMs`
// (el último mensaje del cliente, la cota más nueva que puede tener): si ese también pasó las 24 h, no entra. La ficha guarda TODO igual (el código sigue decidiendo con ella):
// esto recorta solo lo que se le manda al modelo. Sin reloj: `ahoraMs` llega por parámetro.
const KX_VENTANA_MEMORIA_MS = 24 * 60 * 60 * 1000;
function kxRecientes(historial, ahoraMs, ultimoMs) {
  const ahora = Number(ahoraMs);
  if (!Number.isFinite(ahora) || ahora <= 0) return [];
  const respaldo = Number.isFinite(Number(ultimoMs)) && Number(ultimoMs) > 0 ? Number(ultimoMs) : 0;
  return (Array.isArray(historial) ? historial : []).filter((h) => {
    const ms = h && Number.isSafeInteger(h.ms) && h.ms > 0 ? h.ms : respaldo;
    return ms > 0 && ahora - ms <= KX_VENTANA_MEMORIA_MS;
  });
}
// EL PASE NO SE QUEDA PEGADO (29/12/2026): tras un pase a recepción, el modelo leía en su historial el pedido de una persona y la frase del pase, y los repetía ante un «hola» o un pedido de catálogo. Lo que ya se entregó a recepción no se le vuelve a mostrar como pendiente:
// el turno en que el cliente SOLO pidió una persona se retira entero; si preguntó otra cosa, su mensaje queda y la frase del pase se cambia por `seguimos`. `pases` = los comienzos de las frases de pase del comercio; `pidePersona(texto)` lo decide el código. Los pases por un pago o un comprobante se ven igual.
// Es solo la vista del modelo: la ficha guarda todo. Devuelve `{ hist, hubo, pase }` (`pase`: lo que se le dijo al cliente en el último, para saber si el aviso salió).
function kxSinPases(historial, pases, pidePersona, seguimos) {
  const llano = (x) => vcTexto(x).toLowerCase().replace(/\s+/g, ' ').trim(), comienzos = (Array.isArray(pases) ? pases : []).map(llano).filter((x) => x.length >= 15);
  const hist = []; let pase = '';
  for (const h of Array.isArray(historial) ? historial : []) {
    if (!h || h.r !== 'm' || !comienzos.some((x) => llano(h.t).startsWith(x))) { hist.push(h); continue; }
    pase = h.t;
    const antes = hist[hist.length - 1];
    if (antes && antes.r === 'u' && pidePersona(antes.t)) hist.pop(); else if (antes && antes.r === 'u') hist.push(Object.assign({}, h, { t: seguimos }));
  }
  return { hist: hist, hubo: pase !== '', pase: pase };
}
// El cuerpo: `estable` es el texto que NO cambia entre turnos del mismo mercado (la caché lo guarda); `generacion` = { maxOutputTokens, temperature?, responseMimeType?, responseSchema? } pasa tal cual.
function kxCuerpo(estable, contenidos, generacion) {
  if (typeof estable !== 'string' || estable.trim() === '') throw new Error('kxCuerpo: falta el bloque estable del prompt');
  if (!Array.isArray(contenidos) || contenidos.length === 0 || contenidos[contenidos.length - 1].role !== 'user') throw new Error('kxCuerpo: los contenidos deben terminar con un turno del cliente');
  return { systemInstruction: { parts: [{ text: estable }] }, contents: contenidos, generationConfig: generacion !== null && typeof generacion === 'object' ? generacion : {} };
}
