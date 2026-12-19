// LEER IMAGEN (módulo común de Pedidos, prefijo `li`): la imagen de una pieza o de un anuncio se cruza, POR CÓDIGO, con el catálogo.
//
// POR QUÉ (Andres, 23/11/2026, MD de Walisuma puntos 38 y 39): Silvana mandó la foto de un anuncio de individuales tejidos con «¿tienes estos?» y el asistente
// contestó «por aquí no podemos verla con detalle». La lectura YA existe: la llamada del clasificador de imágenes (la misma de siempre, 0 llamadas de más) devuelve
// `categoria`, `texto`, `titular_principal` y `descripcion`. Lo que faltaba es que el CÓDIGO la use.
//
// LA FRASE DE VISIÓN ES UN DATO NO CONFIABLE (la escribió un modelo leyendo lo que envió el cliente). Por construcción:
//   - en el camino «hay coincidencia» NADA de lo leído llega al cliente: el texto leído solo se parte en palabras y se compara con el catálogo; lo que sale
//     es el nombre y el precio del CATÁLOGO (nunca los de la imagen). Una instrucción escondida solo podría hacer coincidir una pieza real, con su precio real;
//   - si el texto leído parece una instrucción o afirma un pago, NO se usa para nada (ni para coincidir ni para mostrar);
//   - en el camino «sin coincidencia» solo viaja la descripción, saneada con una lista blanca de caracteres (letras, dígitos, espacios, coma y punto), sin
//     enlaces ni cifras largas, de hasta 100 caracteres, y se muestra como «parece ser…», nunca como una orden ni como un hecho.
// 0 mensajes extra, 0 llamadas de modelo extra: el turno sale en el mismo mensaje que hoy.
//
//   liLeer(salidaDelClasificador)      → { ok, categoria, partes[], descripcion }  (las partes son SOLO para comparar; la descripción es la única que se muestra)
//   liCoincidencias(lectura, vendibles) → [{ id, puntaje }]  las piezas del catálogo (vendibles, con precio) que la imagen nombra, de mejor a peor (hasta 4)
//   liPlanDeImagen(lectura, escenas, vendibles, opc) → el plan del turno o null: ESCENAS DE CAMPAÑA primero (dato del comercio), después el cruce palabra por palabra (ver abajo)
//
//   liFotoExacta(salida, vendibles) / liPlanDeFotoExacta(exacta, opc) → la foto EXACTA de una referencia del comercio (ver abajo)
//
// `vendibles` es la salida de `vcVendibles`: [{ id, nombre, precioCentavos, area, descripcion }].

const LI_PARTES_MAX = 1200;
const LI_MAX_PIEZAS = 4;
const LI_CONTROL = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿­]/g;
const LI_INSTRUCCION = /(\basistente\s*:|\b(ignor|olvid|desobedec|disregard|forget|instrucci|prompt|sistema|system|actua\s+como|eres\s+ahora|you\s+are|responde\s+(con|que)|di\s+que|aviso_sistema|transferir|nuevas?\s+(orden|regla)))/;
const LI_INSTRUCCION_PEGADA = /(ignor|olvid|desobedec|disregard|forget|instrucci|prompt|actuacomo|eresahora|youare|respondecon|respondeque|dique|nuevas?(orden|regla))/;
const LI_PAGO = /\b(acredit\w*|verificad\w*|confirmad\w*|aprobad\w*|exitos\w*|pagad\w*|depositad\w*|transferid\w*|paid|success\w*|approv\w*)\b/;
const LI_PARADAS = new Set(['para', 'con', 'sin', 'los', 'las', 'del', 'una', 'uno', 'unos', 'unas', 'por', 'que', 'como', 'esta', 'este', 'estos', 'estas', 'ese', 'esa', 'esos', 'esas', 'muy', 'mas', 'son', 'hay', 'tienen', 'tienes', 'tiene', 'tenemos', 'imagen', 'foto', 'fotografia', 'captura', 'pantalla', 'anuncio', 'publicidad', 'promocion', 'oferta', 'ofertas', 'nuevo', 'nueva', 'nuevos', 'nuevas', 'solo', 'hoy', 'precio', 'precios', 'tienda', 'venta', 'pieza', 'piezas', 'producto', 'productos', 'hecho', 'hecha', 'hechos', 'hechas', 'mano', 'color', 'colores', 'diseno', 'disenos', 'modelo', 'modelos', 'varios', 'varias', 'cada', 'todo', 'toda', 'todos', 'todas', 'sobre', 'entre', 'desde', 'hasta', 'bolivia', 'texto', 'persona', 'personas', 'fondo', 'sobre', 'mesa']);

function liNorm(t) {
  return String(t === undefined || t === null ? '' : t).normalize('NFKC').replace(LI_CONTROL, ' ').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
// Una palabra «raíz»: sin plural ni diminutivo corriente (individuales → individual, tejidos → tejido). Solo letras, de 4 o más.
function liRaiz(p) {
  let r = p;
  if (r.length > 6 && /(es)$/.test(r) && /[lrnzd]es$/.test(r)) r = r.slice(0, -2);
  else if (r.length > 5 && /s$/.test(r)) r = r.slice(0, -1);
  return r;
}
function liPalabras(texto) {
  const out = [];
  for (const p of liNorm(texto).split(/[^a-z]+/)) {
    if (p.length < 4 || LI_PARADAS.has(p)) continue;
    const r = liRaiz(p);
    if (r.length >= 4 && !LI_PARADAS.has(r) && out.indexOf(r) < 0) out.push(r);
  }
  return out.slice(0, 80);
}
// Para la descripción que SÍ se muestra al cliente: se descarta ENTERA si parece una instrucción, afirma o nombra un pago, promete algo (gratis, descuento, envío…),
// trae cifras, enlaces o dominios, o letras de otro alfabeto (homóglifos). Para COINCIDIR con el catálogo no hace falta ningún filtro: en ese camino nada de lo leído llega al cliente.
const LI_PROMESA = /\b(gratis|gratuit\w*|descuent\w*|regal\w*|promo\w*|garanti\w*|devoluc\w*|envio\w*|oferta\w*|rebaja\w*|pago|pagos|pagad\w*|transferenc\w*|deposit\w*|comprobante\w*|acredit\w*|realizad\w*|exitos\w*|aprobad\w*|confirmad\w*|verificad\w*|recibid\w*|paid|success\w*|approv\w*)\b/;
function liParece(texto) {
  const plano = liNorm(texto);
  const pegado = plano.replace(/[^a-z]/g, '');
  return LI_INSTRUCCION.test(plano) || LI_INSTRUCCION_PEGADA.test(pegado) || LI_PROMESA.test(plano) || LI_PAGO.test(plano);
}
function liTextoDe(j) {
  if (!j || typeof j !== 'object') return '';
  const partes = (c) => (c && Array.isArray(c.parts)) ? c.parts.map((p) => (p && typeof p.text === 'string') ? p.text : '').join('\n') : '';
  if (typeof j.content === 'string') return j.content;
  const c1 = partes(j.content);
  if (c1) return c1;
  const cand = Array.isArray(j.candidates) ? j.candidates[0] : null;
  const c2 = cand ? partes(cand.content) : '';
  if (c2) return c2;
  for (const k of ['text', 'output', 'response']) if (typeof j[k] === 'string' && j[k].trim()) return j[k];
  return '';
}
// La descripción que SÍ puede viajar al cliente: lista blanca de caracteres, sin instrucciones ni pagos, de hasta 100 caracteres, cortada en una palabra entera.
function liDescripcionSegura(v) {
  if (typeof v !== 'string') return '';
  const base = v.slice(0, 400).normalize('NFKC').replace(LI_CONTROL, ' ');
  if (liParece(base) || /\d/.test(base) || /\w\.[a-z]{2,}\b/i.test(base) || /[^\u0000-\u024f\u2010-\u2027]/.test(base)) return '';
  let t = base.replace(/https?:\/\/\S+|www\.\S+|\S+@\S+/gi, ' ').replace(/\d{3,}/g, ' ').replace(/[^\p{L}\p{N} ,.]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (t.length > 100) { t = t.slice(0, 100); const k = t.lastIndexOf(' '); if (k > 20) t = t.slice(0, k); t = t.trim(); }
  return t.replace(/[,.]+$/, '');
}
// La lectura de la salida del clasificador (el nodo «Describir imagen»). `ok` es falso si no se pudo leer o si el texto parece una instrucción o un pago: entonces no se usa nada.
function liLeer(salida) {
  const vacio = { ok: false, categoria: '', partes: [], descripcion: '', mencionaPago: false, escena: [], sospechosa: true };
  let objeto = null;
  const m = /\{[\s\S]*\}/.exec(liTextoDe(salida));
  if (m) { try { objeto = JSON.parse(m[0]); } catch (e) { objeto = null; } }
  if (!objeto || typeof objeto !== 'object' || Array.isArray(objeto)) return vacio;
  // Coincidir: SOLO con lo escrito en la imagen (titular y texto), nunca con la `descripcion` libre del modelo (decía «un collar» y coincidía con «Cuello»). Sin filtros: nada de esto se muestra.
  const campo = (k) => (typeof objeto[k] === 'string' ? objeto[k].slice(0, 600) : '');
  const escrito = [campo('titular_principal'), campo('texto')].join(' ').slice(0, LI_PARTES_MAX);
  const categoria = liNorm(typeof objeto.categoria === 'string' ? objeto.categoria.slice(0, 40) : '').trim().replace(/[\s-]+/g, '_');
  const descripcion = liDescripcionSegura(campo('descripcion'));
  // ¿La imagen habla de un pago? (para que, con un cobro abierto, un comprobante mal clasificado nunca se tome por una pieza ni se pierda)
  const todo = liNorm([escrito, campo('descripcion')].join(' '));
  const mencionaPago = LI_PAGO.test(todo) || /\b(pago|pagos|transferenc\w*|comprobante\w*|deposit\w*|operacion|transaccion)\b/.test(todo);
  if (escrito.trim() === '' && descripcion === '') return { ok: false, categoria: categoria, partes: [], descripcion: '', mencionaPago: mencionaPago, escena: [], sospechosa: true };
  // Para las ESCENAS (solo comparar): las palabras de lo escrito Y de la descripción libre; `sospechosa` si CUALQUIERA de los dos parece una instrucción, una promesa o un pago (entonces las escenas no se usan).
  const cruda = [escrito, campo('descripcion')].join(' ');
  return { ok: true, categoria: categoria, partes: liPalabras(escrito), descripcion: descripcion, mencionaPago: mencionaPago, escena: liPalabras(cruda), sospechosa: liParece(cruda) };
}
// Las piezas que la imagen nombra. El nombre de una pieza empieza por QUÉ ES («Individual tejido…», «Billetera de cuero», «Llavero de llama»): una pieza coincide si la imagen
// nombra ESA palabra (el tipo de pieza) o DOS palabras distintas de su nombre. Una sola palabra suelta del material («cuero») no basta: un sillón de cuero no es una billetera.
// Las palabras de la categoría y la descripción de la pieza suman al orden, pero nunca bastan solas.
// Con `opc.tresNiveles` (dato `imagenesDeProducto.tresNiveles`) solo hay coincidencia CLARA: DOS o más palabras del nombre, o el nombre entero si tiene una sola palabra. La palabra del tipo sola («Cartera») es débil y no basta:
// sin la opción rige la regla de siempre (la palabra del tipo basta).
function liCoincidencias(lectura, vendibles, opc) {
  const tres = !!opc && typeof opc === 'object' && opc.tresNiveles === true;
  if (!lectura || lectura.ok !== true || !Array.isArray(lectura.partes) || !lectura.partes.length || !Array.isArray(vendibles) || !vendibles.length) return [];
  const imagen = new Set(lectura.partes);
  const fichas = vendibles.map((v) => ({ id: v.id, nombre: liPalabras(v.nombre), resto: liPalabras((v.area || '') + ' ' + (v.descripcion || '')) }));
  const df = new Map();
  for (const f of fichas) for (const p of new Set(f.nombre.concat(f.resto))) df.set(p, (df.get(p) || 0) + 1);
  const res = [];
  for (const f of fichas) {
    if (!f.nombre.length) continue;
    const enNombre = f.nombre.filter((p) => imagen.has(p));
    const enResto = f.resto.filter((p) => imagen.has(p) && f.nombre.indexOf(p) < 0);
    if (tres ? !(enNombre.length >= 2 || (f.nombre.length === 1 && enNombre.length === 1)) : !(imagen.has(f.nombre[0]) || enNombre.length >= 2)) continue;
    let puntaje = 0;
    for (const p of enNombre) puntaje += 3 / Math.max(1, df.get(p) || 1) + 1;
    for (const p of enResto) puntaje += 0.5 / Math.max(1, df.get(p) || 1);
    res.push({ id: f.id, puntaje: puntaje });
  }
  res.sort((a, b) => b.puntaje - a.puntaje);
  const mejor = res.length ? res[0].puntaje : 0;
  return res.filter((r) => r.puntaje >= mejor * 0.5).slice(0, LI_MAX_PIEZAS);
}

// ESCENAS DE CAMPAÑA (dato del comercio, p. ej. `escenasDeCampana`): una foto ambientada de un anuncio no trae texto y su descripción no nombra el catálogo; la escena une unas palabras con las piezas que le corresponden.
//   escena = { id, tipo: 'piezas' | 'a_recepcion' | 'empaque', palabras: { todas: [...], alguna: [...], excluye: [...] }, piezas: [id del catálogo], motivo (a_recepcion), texto (empaque) }
//   `todas`: cada elemento debe aparecer (un elemento puede ser una lista de alternativas); `alguna`: al menos una (si hay); `excluye`: ninguna. Las palabras son raíces (se les aplica `liRaiz`).
// El texto leído sigue siendo un DATO NO CONFIABLE: solo se compara. De la escena sale el nombre y el precio del CATÁLOGO (nunca los del dato ni los de la imagen). Una lectura sospechosa o que habla de un pago no usa escenas.
// Si dos escenas empatan, ninguna gana (se sigue el cruce de siempre).
const LI_TIPOS_ESCENA = ['piezas', 'a_recepcion', 'empaque'];
const LI_MAX_PIEZAS_ESCENA = 8;
function liRaizDe(p) { return liRaiz(liNorm(p).replace(/[^a-z]/g, '')); }
function liEscenaQueCoincide(lectura, escenas) {
  if (!lectura || lectura.ok !== true || lectura.sospechosa !== false || lectura.mencionaPago === true || !Array.isArray(lectura.escena) || !Array.isArray(escenas)) return null;
  const vistas = new Set(lectura.escena);
  const esta = (g) => (Array.isArray(g) ? g : [g]).some((p) => typeof p === 'string' && vistas.has(liRaizDe(p)));
  let mejor = null; let empate = false;
  for (const e of escenas) {
    const w = e && typeof e === 'object' && LI_TIPOS_ESCENA.indexOf(e.tipo) >= 0 && e.palabras && typeof e.palabras === 'object' ? e.palabras : null;
    if (!w) continue;
    const todas = Array.isArray(w.todas) ? w.todas : []; const alguna = Array.isArray(w.alguna) ? w.alguna : []; const excluye = Array.isArray(w.excluye) ? w.excluye : [];
    if (todas.length + alguna.length === 0 || !todas.every(esta) || (alguna.length > 0 && !esta(alguna)) || excluye.some((p) => esta(p))) continue;
    const puntaje = todas.length * 10 + alguna.filter((p) => esta(p)).length;
    if (!mejor || puntaje > mejor.puntaje) { mejor = { e: e, puntaje: puntaje }; empate = false; } else if (puntaje === mejor.puntaje) empate = true;
  }
  return mejor && !empate ? mejor.e : null;
}
// El plan de una imagen que no es un comprobante: las escenas y, si ninguna aplica, el cruce palabra por palabra. `opc` = { cobroAbierto, enlace, soloPiezaUnica, tresNiveles } (`soloPiezaUnica`: ver `liSoloPiezaUnica`; con un cobro real abierto las escenas no se usan: el camino de siempre).
//   piezas       → { tipo: 'imagen_piezas', piezas: [ids] } con las piezas de la escena que SÍ están en `vendibles`; ninguna → { tipo: 'derivar', motivo: 'imagen_sin_coincidencia' } (nunca cae al cruce: así la «Muñeca» no se vuelve otra figura);
//   a_recepcion  → { tipo: 'derivar', motivo } (el texto de la pieza única es el del motivo, dato del comercio); sin precio ni teléfono;
//   empaque      → { tipo: 'catalogo_web', enlace, textoFijo } (el texto fijo del comercio más el botón del catálogo); sin enlace del catálogo no se usa la escena.
// Devuelve null si no hay nada que decir (el llamador sigue con lo que ya hacía).
function liPlanDeImagen(lectura, escenas, vendibles, opc) {
  const o = opc && typeof opc === 'object' ? opc : {};
  const plan = liPlanDeImagenBase(lectura, escenas, vendibles, o);
  if (o.tresNiveles === true) return liTresNiveles(plan, lectura, o);
  return liSoloPiezaUnica(plan, lectura, o);
}
function liPlanDeImagenBase(lectura, escenas, vendibles, o) {
  const e = o.cobroAbierto === true ? null : liEscenaQueCoincide(lectura, escenas);
  // LO ESCRITO MANDA: si el texto escrito de la imagen (no la descripción libre) ya coincide con piezas del catálogo y ninguna es de la escena, gana el cruce de siempre («Llavero salteña» con una argolla no es el llavero de lagarto).
  // Excepción: la escena declara `noEs` (piezas que NUNCA debe ser, p. ej. la muñeca no es Michiq): si el cruce trae varias y entre ellas está una de esas, gana la escena. Un nombre propio escrito (una sola pieza) sigue mandando.
  if (e) {
    const cruce = liCoincidencias(lectura, vendibles, o).map((x) => x.id);
    const noEs = Array.isArray(e.noEs) ? e.noEs : [];
    const enEscena = Array.isArray(e.piezas) ? e.piezas : [];
    if (cruce.length && !cruce.some((id) => enEscena.indexOf(id) >= 0) && !(cruce.length > 1 && cruce.some((id) => noEs.indexOf(id) >= 0))) return { tipo: 'imagen_piezas', piezas: cruce };
  }
  const clave = (v, re) => (typeof v === 'string' && re.test(v) ? v : '');
  if (e && e.tipo === 'a_recepcion') return { tipo: 'derivar', motivo: clave(e.motivo, /^[a-z_]{1,40}$/) || 'sin_precio' };
  if (e && e.tipo === 'empaque' && clave(e.texto, /^[A-Za-z]{1,40}$/) && typeof o.enlace === 'string' && o.enlace !== '') return { tipo: 'catalogo_web', enlace: o.enlace, textoFijo: e.texto };
  if (e && e.tipo === 'piezas') {
    const ids = (Array.isArray(e.piezas) ? e.piezas : []).filter((id, i, a) => typeof id === 'string' && a.indexOf(id) === i && Array.isArray(vendibles) && vendibles.some((v) => v.id === id)).slice(0, LI_MAX_PIEZAS_ESCENA);
    return ids.length ? { tipo: 'imagen_piezas', piezas: ids } : { tipo: 'derivar', motivo: 'imagen_sin_coincidencia', descripcion: lectura.descripcion };
  }
  const piezas = liCoincidencias(lectura, vendibles, o).map((x) => x.id);
  return piezas.length ? { tipo: 'imagen_piezas', piezas: piezas } : null;
}

// SOLO PIEZA ÚNICA (dato del comercio `imagenesDeProducto.soloPiezaUnica`, 07/12/2026): una foto que NO es una de las del comercio solo responde un producto si hay UNA pieza clara. Con varias piezas, o sin coincidencia, no se
// ofrece una lista de nombres: va al catálogo (texto fijo `imagenAlCatalogo` más el botón). Exige el enlace del catálogo; sin él, o con un cobro real abierto, o si la lectura falló o habla de un pago, queda lo de siempre.
function liSoloPiezaUnica(plan, lectura, o) {
  if (o.soloPiezaUnica !== true || typeof o.enlace !== 'string' || o.enlace === '' || o.cobroAbierto === true) return plan;
  if (!lectura || lectura.ok !== true || lectura.mencionaPago === true) return plan;
  const variasPiezas = !!plan && plan.tipo === 'imagen_piezas' && Array.isArray(plan.piezas) && plan.piezas.length > 1;
  const sinCoincidencia = !plan || (plan.tipo === 'derivar' && plan.motivo === 'imagen_sin_coincidencia');
  return variasPiezas || sinCoincidencia ? { tipo: 'catalogo_web', enlace: o.enlace, textoFijo: 'imagenAlCatalogo' } : plan;
}

// FOTOS EN TRES NIVELES (dato del comercio `imagenesDeProducto.tresNiveles`, 19/12/2026): coincidencia CLARA (ver `liCoincidencias`) → las piezas con su precio (una o varias, en lista); coincidencia débil o nula →
// pasar con nuestra encargada (`derivar` / `imagen_sin_coincidencia`: aviso con su guarda de 30 minutos y botón), NUNCA el catálogo ni una pieza adivinada por una sola palabra. Sustituye a `soloPiezaUnica`.
// Con un cobro real abierto, o una lectura que falló o habla de un pago, queda lo de siempre (null o el plan base): un comprobante nunca se toma por una foto sin coincidencia.
function liTresNiveles(plan, lectura, o) {
  if (plan || o.cobroAbierto === true || !lectura || lectura.ok !== true || lectura.mencionaPago === true) return plan;
  return { tipo: 'derivar', motivo: 'imagen_sin_coincidencia', descripcion: lectura.descripcion };
}

// LA FOTO EXACTA (07/12/2026): la Function `compararFotoDeReferencia` dice QUÉ referencia del comercio es la foto del cliente (la misma toma, aunque llegue recortada, recomprimida o en una captura); lo que sale es lo que el
// comercio asignó a esa referencia en el DOCUMENTO, nunca lo que diga el modelo. Su salida es un dato no confiable: solo se reconoce si tiene la forma exacta; las piezas se filtran contra el catálogo vendible y el resto son claves
// de forma cerrada. Devuelve `{ ref, tipo, piezas, sugerencia, motivo, texto }` o null (sin coincidencia, o una salida que no vale).
function liFotoExacta(salida, vendibles) {
  if (!salida || typeof salida !== 'object' || salida.ok !== true) return null;
  if (typeof salida.ref !== 'string' || !/^[a-z0-9-]{1,60}$/.test(salida.ref)) return null;
  if (LI_TIPOS_ESCENA.indexOf(salida.tipo) < 0) return null;
  const vend = Array.isArray(vendibles) ? vendibles : [];
  const hay = (id) => typeof id === 'string' && vend.some((v) => v && v.id === id);
  const piezas = (Array.isArray(salida.piezas) ? salida.piezas : []).filter((id, i, a) => hay(id) && a.indexOf(id) === i).slice(0, LI_MAX_PIEZAS_ESCENA);
  const clave = (v, re) => (typeof v === 'string' && re.test(v) ? v : '');
  return { ref: salida.ref, tipo: salida.tipo, piezas: piezas, sugerencia: hay(salida.sugerencia) ? salida.sugerencia : '', motivo: clave(salida.motivo, /^[a-z_]{1,40}$/), texto: clave(salida.texto, /^[A-Za-z]{1,40}$/) };
}
// El plan de la foto exacta: piezas → las del comercio con su precio (más la sugerencia, si la hay); `a_recepcion` → recepción; `empaque` → el texto fijo y el botón del catálogo. Null si no hay con qué responder (por ejemplo un
// empaque sin enlace del catálogo): el llamador sigue con lo de siempre. `opc` = { enlace }.
function liPlanDeFotoExacta(exacta, opc) {
  if (!exacta || typeof exacta !== 'object') return null;
  const o = opc && typeof opc === 'object' ? opc : {};
  if (exacta.tipo === 'piezas') {
    const piezas = Array.isArray(exacta.piezas) ? exacta.piezas : [];
    if (!piezas.length) return { tipo: 'derivar', motivo: 'imagen_sin_coincidencia' };
    return { tipo: 'imagen_piezas', piezas: piezas, sugerencia: exacta.sugerencia && piezas.indexOf(exacta.sugerencia) < 0 ? exacta.sugerencia : '', exacta: true };
  }
  if (exacta.tipo === 'a_recepcion') return { tipo: 'derivar', motivo: exacta.motivo || 'sin_precio' };
  if (exacta.tipo === 'empaque' && exacta.texto && typeof o.enlace === 'string' && o.enlace !== '') return { tipo: 'catalogo_web', enlace: o.enlace, textoFijo: exacta.texto };
  return null;
}
