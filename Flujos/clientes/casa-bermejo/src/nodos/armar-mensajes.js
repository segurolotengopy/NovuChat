// ARMAR MENSAJES: lo que sale al cliente, armado por CÓDIGO. UN mensaje por turno (el QR agrega su resumen y su imagen cuando se emite), o ninguno. 
// La decisión es de `vxResolver` (la misma que tomó «Armar avisos»); aquí se arman los mensajes y se escribe la ficha. Según el plan:
//   puerta «suspendido»     el texto neutro del comercio (sin revelar el motivo);   «uso_extendido»  el aviso fijo con el botón para escribirle a recepción (y «Armar avisos» avisó);
//   «bloqueado»             pausa por Tomar: NO SALE NADA (cero envío, cero modelo, cero descarga);
//   «baja»                  el pedido de no recibir más mensajes: UN texto fijo de confirmación y nada más;
//   «cortes», «identidad», «audio_fijo», «archivo», «imagen_otra», «anuncio»   textos fijos (el producto del anuncio y su precio salen del catálogo);
//   «catalogo»              (B2) el catálogo por CÓDIGO, sin modelo: lista de categorías, productos de una categoría (lista interactiva: hasta 10 filas, o páginas de 9 + «Ver más»), varias categorías en texto con viñetas completo, el botón «Ver catálogo» (dato `enlaceCatalogo`): en el MISMO mensaje con un texto y, con una LISTA, en un SEGUNDO mensaje (+1 mensaje, 0,0113 USD, decisión de Andres del 27/11/2026); el toque de una fila ya lo resolvió «Decidir turno»;
//   «modelo»                la redacción del modelo, revisada, más el resumen del pedido que calcula el código;
//   «qr»                    el resumen del pedido y el QR REAL del comercio (imagen por id de medio, nunca por enlace) con el monto del carrito; «qr_pendiente» el recordatorio del QR abierto;
//   «comprobante»           «llegó y los datos coinciden» (NUNCA «acreditado» ni «verificado»), con el botón; si NO coinciden (`no_cuadra`) se nombran TODAS las diferencias y pasa a recepción (aviso + botón), sin pedir otro; «comprobante_pedir» pide una foto más nítida;
//   «pedido_sin_cobro»      sin QR de cobro real: el pedido queda anotado y lo coordina recepción (aviso + botón);
//   «derivar»               pasar con recepción: el aviso MÁS el botón para escribirle directo. «Ya avisé» solo sale si «Enviar aviso» devolvió un `wamid` real.
// SOLO SE OFRECE LO QUE SE CUMPLE: ninguna promesa de «te aviso luego», «te llamamos» o «te escribirán»; el único ofrecimiento es pasar con recepción.
// El botón de recepción va SOLO al derivar. Todo texto pasa por `vxSeguro` (NIEGA_IA y palabras prohibidas del cobro). La ficha (`casabermejo[<messages[0].from>]`) se escribe AQUÍ, una vez por turno;
// «Resumen del turno» devuelve a la ficha lo que no salió. NIT y CI no se guardan en ningún lado.
const c = vxContexto();
c.modeloResp = cnPrimero('Conversar con el modelo');
c.cancelo = cnNodo('Avisar al servidor') ? pnlCobroCerrado(cnPrimero('Avisar al servidor')) : undefined;
// La respuesta de `pedirAliasArs` (Argentina) sale del mismo nodo; si no corrió, es `{}` y el turno pasa con recepción (nunca queda sin definir).
c.aliasPedir = cnNodo('Avisar al servidor') ? (cnPrimero('Avisar al servidor') || {}) : {};
const d = vxResolver(c);
const { cfg, base, t, puerta, from, ahora, ficha: fichaAntes } = c;
const prueba = cfg.modoPrueba === true;
const telPrueba = String(cfg.telefonoDePrueba || '');
const negocio = vxNombreNegocio(cfg);
const sinSalida = (resumen) => [{ json: { sinMensajes: true, para: '', payload: null, texto: '', respaldo: '', reportar: false, from: from, plan: resumen.plan, resumen: resumen } }];
if (!cnClaveValida(from)) return sinSalida({ plan: 'nada', mensajes: 0, categoria: '', llamadasModelo: 0 });

const entregado = (j) => { const m = j && j.messages; return Array.isArray(m) && !!m[0] && typeof m[0].id === 'string' && m[0].id !== ''; };
// El aviso al comercio: «ya avisé» exige un `wamid` real de «Enviar aviso» (en modo prueba sin envío de verdad, cuenta como salido).
const av = cnPrimero('Armar avisos') || {};
const avisoPlaneado = av.planeado === true;
const avisoEnviado = avisoPlaneado && (cnTodos('Enviar aviso').some(entregado) || (prueba && cfg.enviarDeVerdad !== true));
const salio = avisoEnviado ? true : (av.repetido === true ? 'repetido' : false);

// El tratamiento es dato del comercio: con «usted», todo texto fijo del flujo sale en usted (`utAUsted`). LOS TEXTOS DE ESTE NODO son DATO del comercio (E5 · G, 18/12/2026): las frases `g.*` de «Config base», en su clave propia `frasesSalida` (el integrador las separó de `frases` por el tope de 20000 caracteres por clave; `ctFrase`, marcadores `{CLAVE}` de una sola pasada; cada valor entra como texto, igual que en la concatenación de antes); `fgT` elige el par tú/usted por el trato.
const usted = base.tratamiento === 'usted'; const fg = (clave, valores) => ctFrase(ctPlantilla(vdDato('frasesSalida'), 'g.' + clave), valores === undefined ? {} : valores); const fgT = (clave, valores) => fg(clave + (usted ? 'Usted' : 'Tu'), valores);
const texto = (cuerpo, extra) => { const x = vxSeguro(cuerpo, usted); return cmMensaje('cliente', cmTexto(x), x, x, Object.assign({ tipoReporte: 'text' }, extra || {})); };
// El botón de recepción: el contacto designado del comercio (o el número de recepción de la consola).
const contacto = cnDigitos(/^REEMPLAZAR_/.test(String(base.contactoAviso || '')) ? '' : base.contactoAviso) || cnDigitos(cfg.numeroRecepcion);
const conRecepcion = (cuerpo) => cmContactoConBoton({ numero: contacto, desde: from, cuerpo: vxSeguro(cuerpo, usted), botonTexto: fg('botonEscribir'), saludo: fgT('saludoRecepcion', { NEGOCIO: String(negocio) }), textoDelRespaldo: fgT('respaldoRecepcion') });

// -----------------------------------------------------------------------------
// EL CATÁLOGO por código (B2, 27/11/2026; Estándar 1.1 a 2.5 y 3.4). El enlace sale del dato `enlaceCatalogo` del comercio (`c.enlace`, https validado): con un TEXTO va en el MISMO mensaje (botón «Ver catálogo» si el texto cabe en 1000; si no, el texto entero con la dirección al final);
// con una LISTA interactiva va en un SEGUNDO mensaje con el botón (WhatsApp no junta lista y botón): +1 mensaje por lista (0,0113 USD), aceptado por Andres el 27/11/2026. Sin enlace, nada lo promete y no se agrega nada.
// Topes: texto de 4000 (el cuerpo de la lista de texto se corta en 3000 por producto entero para dejar lugar a la remisión y al enlace), cuerpo interactivo de 1024.
// -----------------------------------------------------------------------------
const enlaceCat = typeof c.enlace === 'string' ? c.enlace : '';
const montoCat = (cent) => vcMonto(cent, c.mercado === 'AR' ? 'ARS' : 'BOB');
const LIMITE_LISTA_TEXTO = 3000;
const lineaEnlace = fgT('lineaEnlace');
// Un texto con el catálogo: botón si cabe; si no, la dirección en una línea al final (siempre sale el enlace cuando el comercio lo tiene).
const textoConEnlace = (cuerpo) => {
  const x = vxSeguro(cuerpo, usted);
  const m = cmMensaje('cliente', cmTexto(x), x, x, { tipoReporte: 'text' });
  if (enlaceCat === '' || (x.length <= 1000 && cwConBotonCatalogo(m, enlaceCat))) return m;
  const y = slCortarEnOracion(x, 4000 - lineaEnlace.length - enlaceCat.length - 2).trimEnd() + '\n\n' + lineaEnlace + enlaceCat;
  return cmMensaje('cliente', cmTexto(y), y, y, { tipoReporte: 'text' });
};
// Una lista interactiva (cuerpo ≤1024, SIN enlace: WhatsApp no junta lista y botón) con el texto con viñetas como respaldo. El botón «Ver catálogo» va en un SEGUNDO mensaje (`conBotonAparte`).
const listaSola = (cuerpo, boton, titulo, filas, respaldoExtra) => {
  const cuerpoL = slCortarEnOracion(vxSeguro(cuerpo, usted), 1024).trimEnd();
  const extraL = respaldoExtra ? (usted ? utAUsted(respaldoExtra) : respaldoExtra) : '';   // el respaldo (pieza común, en tuteo) también sale en el tratamiento del comercio
  return cmMensaje('cliente', cmLista(cuerpoL, boton, titulo, filas), cuerpoL, cuerpoL + (extraL ? '\n\n' + extraL : ''), { tipoReporte: 'interactive', conBoton: true });
};
// DECISIÓN DE ANDRES (27/11/2026, «Botón en otro mensaje»): cuando sale una LISTA interactiva del catálogo, después va un SEGUNDO mensaje con el botón «Ver catálogo» (cta_url, pieza común `cwMensajeBotonCatalogo`; lista primero, botón después: el nodo de envío recorre los ítems en orden).
// COSTO ACEPTADO: +1 mensaje (0,0113 USD) cada vez que sale una lista con enlace. Sin enlace del comercio, nada se agrega. Decidido (Andres): el botón aparte sale solo con la PRIMERA página (la lista de categorías y la primera de una categoría); las páginas de «Ver más» (pag ≥ 1) no lo repiten, para no agregar mensajes de más.
const conBotonAparte = (lista, pag) => {
  // «UNA VEZ» (Andres, 28/11/2026): el botón aparte sale con la PRIMERA lista de la conversación; si el catálogo ya se ofreció (`ficha.catalogoOfrecido`, que caduca con la ficha), las listas siguientes van sin él. Costo: +1 mensaje por conversación como máximo.
  if (lista === null || enlaceCat === '' || pag > 0 || fichaAntes.catalogoOfrecido === true) return [lista];
  const b = cwMensajeBotonCatalogo(enlaceCat);
  if (b === null) return [lista];
  const cuerpoB = vxSeguro(b.texto, usted);
  return [lista, cmMensaje('cliente', cmEnlace(cuerpoB, fg('botonVerCatalogo'), enlaceCat), cuerpoB, cuerpoB + '\n\n' + enlaceCat, { tipoReporte: 'interactive', conBoton: true, botonAparte: true })];
};
// Lo que sigue al texto del respaldo de `icMensajeLista` (que repite su cuerpo al principio).
const respaldoDe = (r) => (r.respaldo.indexOf(r.texto) === 0 ? r.respaldo.slice(r.texto.length).trim() : r.respaldo);
const categoriasVivas = () => lcCategorias(c.vendibles);
// Las categorías en viñetas, para el cuerpo de un botón (≤ 800 caracteres: el resto, con «… y N más»).
const categoriasEnVinetas = () => {
  const cs = categoriasVivas();
  const lineas = [];
  let largo = 0;
  for (const ct of cs) {
    const l = '– ' + ct.nombre;   // «–» y no «•»: la viñeta «•» es de UN producto con su precio (ux-catalogo 3.2); sin conteos «(7)»: transmiten poca variedad (Silvana, 01/12/2026)
    if (largo + l.length + 1 > 800) break;
    lineas.push(l); largo += l.length + 1;
  }
  return lineas.join('\n') + (lineas.length < cs.length ? '\n… y ' + (cs.length - lineas.length) + ' más' : '');
};
// La lista de categorías (interactiva, de hasta 10 filas con «Ver más»); el botón del catálogo va aparte.
// Con `catId` (el área que el cliente ya consultó) la lista es de los productos de ESA área, no «Tenemos productos en N categorías».
const mensajeCategorias = (intro, pag, catId, sinRepetir) => {   // `sinRepetir` (Silvana n.º 11, 17/12): el cuerpo ya nombra los modelos de ESA área en viñetas: no se le agrega encima «Estos son los productos de …»
  const r = icMensajeLista(c.vendibles, montoCat, { pag: pag, catId: catId });
  if (r === null) return null;
  const area = catId ? categoriasVivas().find((ct) => ct.id === catId) : undefined;
  // (o) Sin áreas en el catálogo la lista de «categorías» trae productos: el toque los AGREGA (no muestra un detalle), así que el texto dice «para agregarlo», igual que el de una categoría.
  return listaSola((intro.trim() !== '' ? intro.trim() + '\n\n' : '') + (sinRepetir === true && area && intro.trim() !== '' ? '' : r.texto.replace('Elige uno para ver su detalle.', () => fg('listaElegirAgregar'))), fg('botonVerOpciones'), area ? lcCortar(area.nombre, 24).cabeza : fg('tituloCategorias'), r.filas, respaldoDe(r));   // el texto que se reemplaza es el de la pieza común `icMensajeLista`, no un dato
};
// Las categorías (ids `cat:…`) de los productos que se ofrecieron en el turno: si es UNA sola, esa es el área que el cliente consultó (`areaConsultada`).
const areaConsultada = () => { const cs = catsDe(d.ofrecidos || []); return cs.length === 1 ? cs[0] : undefined; };
const catsDe = (ids) => Array.from(new Set(ids.map((id) => c.vendibles.find((v) => v.id === id)).filter((v) => v).map((v) => 'cat:' + lcSlugCategoria(lcLinea(String(v.area || '').split(' · ')[0]) || 'Otros'))));
// El adjunto de una lista de categorías a un pedido (en el MISMO mensaje del turno): bloques con viñetas, completos o con remisión expresa. Con el método del texto libre encendido y el texto de Haiku, no se agrega (sale entero).
const adjuntoDeCatalogo = (slugs) => {
  const b = icRespaldo(c.vendibles, slugs, montoCat, 2400);
  if (b.texto === '') return '';
  const faltan = b.total - b.mostrados;
  return b.texto + (faltan > 0 ? '\n\n' + fg(enlaceCat !== '' ? 'adjuntoRestoConEnlace' : 'adjuntoRestoSinEnlace', { TOTAL: String(b.total), MOSTRADOS: String(b.mostrados) }) : '');
};

// «Hola, soy Oscar» recibe el saludo con su nombre (no se guarda en la ficha).
// Batería de Silvana CB-46 (20/12/2026): «Soy Matías de Mendoza» (con «Soy» en mayúscula, como se escribe al empezar un mensaje) también es una presentación; con un lugar de la lista de Argentina el saludo lo nombra y dice que se envía a toda Argentina (mismo mensaje, 0 agregados).
const textoSaludo = String(c.plan.textoCliente || '').replace(/(^|[\s,.!¡¿])(Soy|Me llamo|Mi nombre es)(?=\s)/g, (m, a, b) => a + b.toLowerCase());
const presentacion = /\b(soy|me llamo|mi nombre es)\s+(\p{Lu}\p{L}+)[\s,]+(?:de|desde)\s+([^,.;!?\n]+)/iu.exec(textoSaludo);   // «soy Matías de Mendoza»: el lugar solo vale si es DESDE donde escribe, no el destino de un envío
const lugarSaludo = !fichaAntes.saludado && presentacion !== null && ceMercadoDePrefijo(from) === 'AR' ? atLugarNombrado(presentacion[3], (vdDato('catalogoExterno').lugaresDeEnvio || {}).AR || [], vcNorm, true) : '';
const nombreSaludo = fichaAntes.saludado ? '' : vxNombreDeSaludo(lugarSaludo === '' || presentacion === null ? textoSaludo : textoSaludo.replace(presentacion[0], presentacion[1] + ' ' + presentacion[2]), c.vendibles);   // con un lugar de la lista, «soy Matías de Mendoza» se lee como «soy Matías» (el nombre válido es un tramo solo)
const lugarDelSaludo = nombreSaludo !== '' ? lugarSaludo : '';
const saludo = vdSaludo(lugarDelSaludo !== '' ? fgT('saludoLugar' + (/\b(?:live|en vivo|del vivo|transmision)\b/.test(vcNorm(textoSaludo)) ? 'Live' : ''), { NOMBRE: String(nombreSaludo), NEGOCIO: String(negocio), LUGAR: lugarDelSaludo }) : nombreSaludo !== '' ? fg('saludoConNombre', { NOMBRE: String(nombreSaludo), NEGOCIO: String(negocio) }) : fg('saludoSinNombre', { NEGOCIO: String(negocio) }), base, String(nombreSaludo), fg('saludoConNombre', { NOMBRE: String(nombreSaludo), NEGOCIO: String(negocio) }));
// Con el saludo de nombre y lugar del código («Soy Matías de Mendoza») el modelo no saluda de nuevo: se quita la frase de bienvenida con que abre su texto («¡Hola Matías, buen día!», «¡Hola Matías, bienvenido desde Mendoza! 👋»: saludos, nombres propios, «desde/de/a» + nombre propio y los emojis que la cierran), una o dos veces, solo cuando queda algo detrás. Si la frase sigue con otra cosa («¡Hola Matías, qué bueno que nos escribes desde Mendoza!», «Hola, ¿qué buscas?»), se quita solo el saludo y el vocativo hasta la coma, y lo demás queda entero con su mayúscula. Sin saludo, el texto queda como estaba.
const SALUDO_DE_MODELO = /^\s*¡?(?:[Hh]ola|[Bb]uen(?:os)? [Dd][ií]as?|[Bb]uenas(?: [Tt]ardes| [Nn]oches)?|[Bb]ienvenid[oa]s?)(?:[\s,]+(?:[Hh]ola|[Bb]uen(?:os)? [Dd][ií]as?|[Bb]uenas(?: [Tt]ardes| [Nn]oches)?|[Bb]ienvenid[oa]s?|\p{Lu}\p{Ll}+|(?:desde|de|a) (?:(?:el|la|los|las) )?(?:\p{Lu}\p{Ll}+|live)))*\s*[!.]+(?:\s*\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}️]*)*\s*(?=\S)/u;
const CABEZA_DE_SALUDO = /^\s*(¡?)(?:[Hh]ola|[Bb]uen(?:os)? [Dd][ií]as?|[Bb]uenas(?: [Tt]ardes| [Nn]oches)?|[Bb]ienvenid[oa]s?)(?:[\s,]+\p{Lu}\p{Ll}+)*\s*,\s*([¿¡]?)(\p{L})/u;
const sinSaludoDelModelo = (cuerpo) => { let x = String(cuerpo); for (let i = 0; i < 2; i++) { const y = x.replace(SALUDO_DE_MODELO, ''); if (y === x) break; x = y; } return x.replace(CABEZA_DE_SALUDO, (m, a, b, l) => (b !== '' ? b : a) + l.toUpperCase()); };
const conSaludo = (cuerpo) => (fichaAntes.saludado ? cuerpo : saludo + '\n\n' + (lugarDelSaludo !== '' ? sinSaludoDelModelo(cuerpo) : cuerpo));
// YA SALUDADO (conversación real de Silvana del 20/12/2026, 22:15 y 22:18: «Precio» → «¡Hola! Te cuento los precios…»): el texto del MODELO no abre con otro saludo a mitad de la conversación; se quitan el saludo
// y el vocativo con `sinSaludoDelModelo` y lo demás sale entero. Si el cliente saluda en ESTE turno («Hola, ¿tienen freezers?»), el saludo del modelo se queda. Los textos fijos del comercio no pasan por aquí. 0 mensajes agregados.
const clienteSaluda = /^(?:hola|ola|holi|holis|buen|buena|buenas|buenos|que tal|hey)\b/.test(vcNorm(String(c.plan.textoCliente || '')));
const sinSaludoRepetido = (x) => (typeof x === 'string' && (fichaAntes.saludado === true ? !clienteSaluda : lugarDelSaludo === '') ? sinSaludoDelModelo(x) : x);   // primer turno sin lugar (botón de Andres, 21/12/2026, «Quitar el segundo ¡Hola!»): el saludo del código ya va arriba; con lugar lo quita `conSaludo`
// Una pregunta de la tienda que vino CON otra cosa («¿dónde están ubicados? ¿eres un bot?», «… quiero pagar»): la respuesta de la tienda (del dato del comercio, por código) va ANTEPUESTA en el mismo mensaje de cualquier respuesta del turno (0 mensajes agregados).
// `Decidir turno` solo marca la pregunta (`plan.ubicacion`, `plan.horario`) cuando hay dato; aquí se vuelve a comprobar: sin dato no se antepone nada, jamás una dirección ni un horario inventados.
const uTienda = vxTi.ubicacion(c.base, cnPrimero('Traer catálogo'), cfg);
const pideUA = c.plan.tipo !== 'ubicacion_tienda' && c.plan.ubicacion === true;
const pideHA = c.plan.tipo !== 'ubicacion_tienda' && c.plan.horario === true;
const uTiendaSola = (pideUA || pideHA) && vxTi.tieneDato(uTienda, pideUA, pideHA) ? vxTi.respuesta(uTienda, pideUA, pideHA, true) : '';   // CB-39 (lote 3): solo lo de la tienda, sin el dato fijo del comercio
const uAntes = [uTiendaSola, typeof c.plan.datoTexto === 'string' && d.contestaDato !== true ? slCortarEnOracion(c.plan.datoTexto, 900).trimEnd() : ''].filter((x) => x !== '').join('\n\n');   // B9, B15 y B20 (15/12/2026): el dato del comercio (envíos, confianza) o lo que el código sabe del pedido va antepuesto en el MISMO mensaje
const antepone = (cuerpo) => (uAntes === '' ? cuerpo : /\?[^\p{L}\p{N}]*$/u.test(uAntes) && String(cuerpo).trim() === vxIcx.preguntaFija(c).trim() ? uAntes : uAntes + '\n\n' + cuerpo);   // tanda aparte (21/12/2026): si lo antepuesto ya termina en una pregunta del código (la oferta de cotizar el envío), no se le suma la pregunta genérica «¿Qué producto buscas?»
// La NOTA del cliente (una por pedido, hasta 500 caracteres): va UNA sola vez, debajo del resumen y rotulada. Las piezas y el total tienen prioridad: la nota ocupa lo que sobra del cuerpo (1.024 en un mensaje con botones) y, si no cabe entera, termina en «…» (nunca oculta una pieza).
const notaDe = (d) => (typeof d.nota === 'string' && d.nota !== '' ? fg('notaDelCliente', { NOTA: vxNs.notaMostrable(d.nota) ? d.nota : fgT('notaAnotada') }) : '');
// Decisión de Andres (27/11/2026, D-1): si la nota no cabe, se recorta y termina en el aviso literal; el resumen que acompaña al QR (4.096) la lleva ENTERA. Con menos espacio que el aviso más unas pocas letras, no se muestra (las piezas, el total y el botón van primero).
const AVISO_NOTA = fg('notaRecortada');
// DECISIÓN DE ANDRES (27/11/2026, «Oculta al cliente, clara a la tienda»): una nota con palabras de pago («pago acreditado», «el anticipo ya está pagado») NO se repite al cliente en NINGÚN mensaje (ni en el de «Confirmar pedido» ni junto al QR): ve «queda anotada con su/tu pedido» en el trato del comercio;
// a la tienda llega con el rótulo «Nota escrita por el cliente (no es un estado de pago): …» (`vxLineasPedido`). La red de «pago acreditado / verificado / recibimos tu pago» no se toca.
const notaCabe = (nota, libre) => (nota === '' || libre < 1 ? '' : (nota.length <= libre ? nota : (libre - AVISO_NOTA.length - (nota.length - Array.from(nota).length) >= 30 ? utRecortarPuntos(nota, libre - AVISO_NOTA.length - (nota.length - Array.from(nota).length)).trimEnd() + AVISO_NOTA : '')));
const notaFicha = (d) => (typeof d.nota === 'string' ? d.nota : fichaAntes.nota);
// El resumen del pedido que cabe en `tope` caracteres: con un pedido grande se quitan líneas de piezas («… y N piezas más») y NUNCA el total ni lo que va detrás (los datos, «Corregir datos»).
function ajustarResumen(resumen, tope) {
  if (resumen.length <= tope) return resumen;
  const filas = resumen.split('\n');
  const total = filas.pop();
  for (let k = filas.length - 1; k >= 0; k--) {
    const r = filas.slice(0, k).concat([fg(filas.length - k === 1 ? 'resumenMasUno' : 'resumenMasVarios', { N: String(filas.length - k) }), total]).join('\n');
    if (r.length <= tope) return r;
  }
  return total;
}

// UN texto fijo por un medio (foto, ubicación, sticker, archivo, audio no entendido) EN MEDIO DE LA ENTREGA: lleva además la pregunta fija del paso (y su lista, si el dato es de lista), nunca solo el texto del medio. Mismo mensaje: 0 mensajes más. La ficha no cambia (su `pide` sigue vigente).
const medioConPaso = (cuerpo) => {
  const paso = fichaAntes.carrito.length > 0 ?vxPreguntaDelPaso(fichaAntes.entrega, c.mercado, undefined, usted) : '';
  if (paso === '') return [texto(cuerpo)];
  const pideP = vxPideDeEntrega(fichaAntes.entrega, c.mercado);
  const it = vxInteractivoDePide(pideP, fichaAntes.entrega);
  const cuerpoP = vxSeguro(cuerpo + '\n\n' + paso, usted);
  if (it === null) return [texto(cuerpo + '\n\n' + paso)];
  const respaldoP = cuerpoP + '\n\n' + fgT('escribeOpcion', { OPCIONES: it.filas.map((x) => x.title).join(', ') });
  return [cmMensaje('cliente', cmLista(cuerpoP, it.boton, it.titulo, it.filas), cuerpoP, respaldoP, { tipoReporte: 'interactive', conBoton: true })];
};
let tipoDePlan = d.tipo;
let msgs = [];          // los mensajes de este turno (casi siempre uno)
let llamadasModelo = 0;
let nuevos = {};        // lo que cambia en la ficha
let ev = {};            // lo que se devuelve a la ficha si el envío no sale
// La memoria de la charla (sin números largos: NIT, CI, teléfonos): el turno COMPLETO, lo que escribió el cliente (entero, aunque parte la haya contestado la tienda) y lo que se le respondió. El estado «el asistente pidió el nombre» sale de aquí:
// un turno que se deriva o que cambia de tema tiene que dejarlo en la memoria, o el siguiente turno decide con un estado viejo.
const recordar = (delCliente, delAsistente) => {
  const hist = fichaAntes.hist.concat([{ r: 'u', t: vxParaMemoria(delCliente), ms: ahora }, { r: 'm', t: vxParaMemoria(delAsistente), ms: ahora }]).filter((x) => x.t !== '');
  nuevos.hist = hist.slice(-VX_RECUERDOS);
  ev.hist = fichaAntes.hist;
};
if (puerta.ruta === 'suspendido') {
  tipoDePlan = 'suspendido';
  msgs = [texto(puerta.texto)];
} else if (puerta.ruta === 'uso_extendido') {
  // «bloqueado» (pausa por Tomar) no responde nada; «operador» responde el aviso fijo CON el botón (el texto promete que una persona continúa y «Armar avisos» avisó).
  tipoDePlan = puerta.responder === true && String(puerta.texto || '').trim() !== '' ? 'uso_extendido' : 'bloqueado';
  if (tipoDePlan === 'uso_extendido') {
    msgs = [conRecepcion(puerta.texto)];
    // A lo más UN aviso de «una persona continúa» cada 30 minutos por teléfono: si salió, se anota (y se devuelve si el envío no sale).
    if (salio === true) { nuevos.avisoConsultaMs = ahora; ev.avisoConsultaMs = fichaAntes.avisoConsultaMs; }
  }
} else if (puerta.ruta === 'sigue') {
  if (tipoDePlan === 'nada') tipoDePlan = 'nada';
  else if (tipoDePlan === 'otro') tipoDePlan = 'cortes';
}
if (puerta.ruta === 'sigue') {
  if (tipoDePlan === 'cortes') {
    msgs = medioConPaso(conSaludo(vdTextoFijo('cortes')));
  } else if (tipoDePlan === 'despedida' || tipoDePlan === 'texto_codigo') { msgs = [c.plan.texto_codigo === 'dudaCancelar' ? cmMensaje('cliente', cmBotones(vxSeguro(vdTextoFijo(c.plan.ar === true ? 'd.dudaCancelarAr' : 'd.dudaCancelar'), usted), [{ id: 'anular:si:' + cfHuella(fichaAntes.carrito, vxEntregaDeFicha(fichaAntes.entrega), fichaAntes.pedidos), title: vdTextoFijo('d.anularSi') }, { id: 'anular:no', title: vdTextoFijo('d.anularNo') }]), vdTextoFijo('d.dudaCancelar'), vdTextoFijo('d.dudaCancelar'), { tipoReporte: 'interactive', conBoton: true }) : texto(atTexto(c.plan, { frase: fgT, monto: montoCat, total: vcTotalCentavos(vcLineas(fichaAntes.carrito, c.vendibles, vxTopesDelCarrito()).lineas), nombres: pedConNombres(fichaAntes.carrito, c.vendibles).map((l) => l.nombre) }))]; } else if (tipoDePlan === 'baja') {
    // La confirmación de la baja: UN texto fijo (sin saludo, sin botón, sin aviso); el `no_contactar` ya viajó con el entrante (si fue una nota de voz, `t.texto` iba vacío: el evento viaja en el reporte de ESTE mensaje saliente). La ficha y el carrito no se tocan.
    msgs = [texto(bjTextoBaja(c.base && c.base.tratamiento === 'usted' ? vdTextoFijo('bajaUsted') : undefined), d.porVoz === true ? { evento: 'no_contactar' } : undefined)];
  // UBICACIÓN Y HORARIO DE LA TIENDA (25/11/2026): la dirección en texto, el enlace de Maps como botón «Ver ubicación» y el horario: UN mensaje, todo del dato del comercio (nada inventado). Un `cmEnlace` solo deja pasar https.
  } else if (tipoDePlan === 'ubicacion_tienda') {
    const u = vxTi.ubicacion(c.base, cnPrimero('Traer catálogo'), cfg);
    const pideU = c.plan.ubicacion === true || (c.plan.ubicacion === undefined && c.plan.horario !== true);
    const pideH = c.plan.horario === true;
    if (!vxTi.tieneDato(u, pideU, pideH)) {
      // No debería pasar (Decidir turno ya derivó sin dato): jamás una dirección ni un horario inventados; pasa con recepción.
      tipoDePlan = 'derivar';
      msgs = [conRecepcion(conSaludo(vxTextoDerivacion(pideU && !u.hayDato ? 'ubicacion_sin_dato' : 'horario_sin_dato', false)))];
    } else if (pideU && u.mapa !== '') {
      const cuerpoUb = vxSeguro(conSaludo(vxTi.respuesta(u, pideU, pideH, false)), usted);
      msgs = [cmMensaje('cliente', cmEnlace(cuerpoUb, fg('botonVerUbicacion'), u.mapa), cuerpoUb, cuerpoUb + '\n\n' + u.mapa, { tipoReporte: 'interactive', conBoton: true })];
    } else msgs = [texto(conSaludo(vxTi.respuesta(u, pideU, pideH, false)))];
  } else if (tipoDePlan === 'identidad') {
    msgs = [texto(antepone(vdTextoFijo('identidad').replace('{NEGOCIO}', negocio)))];
  } else if (tipoDePlan === 'audio_fijo') {
    msgs = medioConPaso(conSaludo(d.causa === 'largo' ? vdTextoFijo('audioLargo') : vdTextoFijo('audioNoEntendido')));
  } else if (tipoDePlan === 'archivo') {
    msgs = medioConPaso(conSaludo(d.pesado === true ? vdTextoFijo('archivoPesado') : vdTextoFijo('archivoNoAbierto')));
  } else if (tipoDePlan === 'imagen_otra') {
    msgs = medioConPaso(conSaludo(d.documento === true ? vdTextoFijo('documento') : vdTextoFijo('imagen')));
  } else if (tipoDePlan === 'anuncio') {
    // El producto del anuncio sale POR CÓDIGO y su precio, del catálogo: nunca del modelo ni de la imagen.
    const v = c.vendibles.find((x) => x.id === d.producto);
    if (v) {
      msgs = [texto(conSaludo(fg('anuncio', { PRODUCTO: String(v.nombre), PRECIO: String(vcMonto(v.precioCentavos, v.moneda)) })))];
      nuevos.mostrados = fichaAntes.mostrados.filter((x) => x !== v.id).concat([v.id]).slice(-15); ev.mostrados = fichaAntes.mostrados;
    } else {
      tipoDePlan = 'derivar';
      msgs = [conRecepcion(conSaludo(vxTextoDerivacion('quiere_hablar', false)))];
    }
  } else if (tipoDePlan === 'campana') {
    // PR-3: la campaña de aires. Los modelos de la marca con su precio vivo (moneda del país), la guía y la entrega salen de DATOS del comercio (`kaTexto`); sin modelos «Decidir turno» ya pasó con recepción. El botón «Ver modelos» abre la lista de toda la categoría (`cat:`); «Ver catálogo» aparte, una vez por conversación.
    const cuerpoK = vxSeguro(conSaludo(kaTexto({ modelos: kaModelos(c.vendibles, base.campanaArea, base.campanaMarca), guia: base.campanaGuia, entrega: base.campanaEntrega, monto: montoCat, usted: usted })), usted);
    const botonK = [{ id: 'cat:' + lcSlugCategoria(String(base.campanaArea).split(' · ')[0]), title: fg('botonVerModelos') }];
    msgs = conBotonAparte(cmMensaje('cliente', cmBotones(slCortarEnOracion(cuerpoK, 1024), botonK), cuerpoK, cuerpoK, { tipoReporte: 'interactive', conBoton: true }), 0);
    nuevos.catalogoOfrecido = enlaceCat !== '' ? true : fichaAntes.catalogoOfrecido;
    recordar(c.plan.textoCliente, fg('memoriaCampana'));
  } else if (tipoDePlan === 'grupo') {
    // El grupo de WhatsApp (Emil, 09/12/2026): UN mensaje, la imagen del QR con el enlace en el pie (o solo el texto si no hay imagen). 0 mensajes agregados: reemplaza la respuesta.
    const cuerpoG = conSaludo(fgT(/\b(?:live|en vivo|del vivo|transmision)\b/.test(vcNorm(String(c.plan.textoCliente || ''))) ? 'grupoLive' : 'grupo', { ENLACE: String(base.grupoEnlace) }));
    msgs = [/^https:\/\//.test(String(base.grupoImagen || '')) ? cmMensaje('cliente', Object.assign(cmBase('image'), { image: { link: base.grupoImagen, caption: slCortarEnOracion(cuerpoG, 1024) } }), cuerpoG, cuerpoG, { tipoReporte: 'image' }) : texto(cuerpoG)];
    recordar(c.plan.textoCliente, fg('memoriaGrupo'));
  } else if (tipoDePlan === 'modelo') {
    llamadasModelo = c.plan.tipo === 'modelo' ? 1 : 0;   // el toque de «Confirmar pedido» o de un botón de entrega lo decide el código: 0 llamadas
    // Una pregunta de la tienda que vino CON otra cosa («¿dónde están ubicados? quiero una billetera»): la respuesta de la tienda va ANTEPUESTA, en este mismo mensaje (`antepone`).
    const dTexto = ctParrafos(typeof d.texto === 'string' ? slConGrupo(sinSaludoRepetido(d.texto), base.grupoEnlace, (e) => fgT(/\b(?:live|en vivo|del vivo|transmision)\b/.test(vcNorm(String(c.plan.textoCliente || ''))) ? 'grupoLive' : 'grupo', { ENLACE: e }), c.plan.grupo === true) : d.texto);   // párrafos separados de 2 oraciones como máximo (Estándar 3.1, pieza común). Silvana n.º 3 (17/12): el enlace del grupo sale SOLO del dato (`grupoEnlace`); con la pregunta compuesta (`plan.grupo`, de «Decidir turno») la frase con el enlace va en este MISMO mensaje; un enlace de grupo ajeno no sale
    const textoTurno = antepone(c.plan.qrPregunta === true && d.cancelarCobro !== true && typeof dTexto === 'string' ? sqConRecordatorio(dTexto, vdFrase(usted ? 'd.qrRecordatorioUsted' : 'd.qrRecordatorioTu')) : dTexto);   // QR abierto y una PREGUNTA (`sqSalida`, pieza de D; integrador 18/12/2026): la respuesta y, al final, la línea que retoma el comprobante, en el mismo mensaje
    const baseModelo = textoTurno + (d.resumen ? '\n\n' + d.resumen : '');
    const anuladoModelo = d.qrAnulado === true ? '\n\n' + fg('qrAnulado') : '';
    const notaModelo = d.resumen ? notaCabe(notaDe(d), 1000 - conSaludo(baseModelo + anuladoModelo).length - 2) : '';
    const cuerpoModelo = conSaludo(textoTurno + (d.resumen ? '\n\n' + d.resumen : '') + (notaModelo !== '' ? '\n\n' + notaModelo : '') + (d.qrAnulado === true ? '\n\n' + fg('qrAnulado') : ''));
    // El botón «Ver catálogo» (B2; la «D7» del 24/11/2026 está derogada) lo pone, al final del turno, el bloque del enlace (más abajo). Lo que el mensaje puede llevar aquí es UN botón de respuesta que el código cumple: «Confirmar pedido» (pedido listo) o los de entrega (solo falta el modo).
    // B2: un pedido CON una cláusula de lista («quiero la heladera y mándenme la lista de aires»): el MISMO mensaje lleva lo del pedido y la lista completa (o con remisión); los botones de entrega vuelven en el turno siguiente (no tapan la lista).
    const adjunto = !(slTextoLibre(d) && vxMetodoLibre(c)) && c.plan.adjunto && Array.isArray(c.plan.adjunto.cats) && c.plan.adjunto.cats.length ? adjuntoDeCatalogo(c.plan.adjunto.cats.map((x) => 'cat:' + x)) : '';
    if (d.pasoPedido) {
      // M3.4: la pregunta con «Sí, hacer pedido» / «Ver otros modelos» (+1 mensaje por conversación, solo cuando sale); el carrito sigue vacío hasta el toque `pro:`.
      const cuerpoPp = vxSeguro(cuerpoModelo, usted);
      msgs = [cmMensaje('cliente', cmBotones(cuerpoPp, ppBotones(d.pasoPedido.id, lcSlugCategoria(lcLinea(d.pasoPedido.area.split(' · ')[0]) || 'Otros'))), cuerpoPp, cuerpoPp, { tipoReporte: 'interactive', conBoton: true })];
      ev.pasoPedido = fichaAntes.pasoPedido;
    } else if (adjunto !== '') {
      msgs = [textoConEnlace(cuerpoModelo + '\n\n' + adjunto)];
    } else if (d.confirmable === true) {
      // El pedido está listo: el MISMO mensaje lleva el botón «Confirmar pedido» (0 mensajes más); tocarlo emite el QR en el mismo turno. Antes del QR el cliente VE los datos capturados (modo, nombre y, en el envío, departamento o provincia, ciudad, aclaración y documento)
      // y tiene un segundo botón de respuesta, «Corregir datos» (el mismo mensaje: 0 mensajes agregados): un dato mal leído nunca llega al cobro sin que el cliente lo vea. Si el texto es largo se recorta ÉL, nunca los datos ni las instrucciones.
      const datos = vxDatosResumen(d.entrega, c.mercado, uTienda.direccion, uTienda.mapa);   // R54: con el retiro, la dirección de la tienda va en los datos
      const lineaCorregir = fgT('corregir', { BOTON: String(vdDato('entregaPorPasos').titulos.corregir) });
      // El cuerpo cabe en 1.024 caracteres con la instrucción de `cfCuerpo` al final. Orden de sacrificio con un pedido grande: primero el texto del modelo, luego las líneas de piezas del resumen («… y N piezas más», siempre con el total), luego el saludo y la respuesta de la tienda;
      // NUNCA se corta el enlace del mapa ni los datos de entrega ni «Corregir datos» (un dato mal leído no puede llegar al cobro sin que el cliente lo vea).
      const sitio = 1024 - cfInstruccion(usted).length - 2;
      const anulado = d.qrAnulado === true ? '\n\n' + fg('qrAnulado') : '';
      const fijoCola = [datos, lineaCorregir].filter((x) => typeof x === 'string' && x !== '').join('\n\n') + anulado;
      // La cabeza: saludo + respuesta de la tienda (si la hay) + texto del modelo. La respuesta de la tienda se CONSERVA: primero se acorta el resumen de piezas («… y N piezas más») para dejarle lugar;
      // solo si ni con el resumen mínimo (el total) cabe, se suelta la respuesta de la tienda y, al final, el saludo.
      const armarCabeza = (conTienda, conSaludoPrimero) => (conSaludoPrimero && !fichaAntes.saludado ? saludo + '\n\n' : '') + (conTienda && uAntes !== '' ? uAntes + '\n\n' : '');
      // `extra` = lo que `vxSeguro` AGREGA al texto ya armado («asistente virtual» pasa a «asistente virtual con IA»): el espacio de la nota y de las piezas se calcula sobre el cuerpo YA armado (revisión 27/11, N-1), nunca sobre el texto antes de ese ajuste.
      const reservaTexto = dTexto.length <= 200 ? dTexto.length + 2 : 0, reservaRc = d.recepcion === true ? Math.min(dTexto.length + 2, 600) : 0;   // lo que se dice de la cantidad no se recorta: ceden las piezas del resumen
      const colaCon = (reserva, extra) => {
        const r = typeof d.resumen === 'string' && d.resumen !== '' ? ajustarResumen(d.resumen, Math.max(0, sitio - extra - fijoCola.length - 2 - reserva - reservaRc)) : '';
        // La nota CEDE ante el texto corto del turno («¿Quieres confirmar tu pedido?»): se le reserva su lugar (hasta 80 caracteres) antes de repartir lo que sobra a la nota.
        const n = r !== '' ? notaCabe(notaDe(d), Math.max(0, sitio - extra - fijoCola.length - reserva) - r.length - 6 - reservaTexto) : '';
        return (r !== '' ? r + '\n\n' : '') + (n !== '' ? n + '\n\n' : '') + fijoCola;
      };
      const armarCrudo = (extra) => {
        let fijo = armarCabeza(true, true);
        let cola = colaCon(fijo.length, extra);
        if (fijo.length + cola.length + 2 > sitio - extra) { fijo = armarCabeza(false, true); cola = colaCon(fijo.length, extra); }
        if (fijo.length + cola.length + 2 > sitio - extra) { fijo = armarCabeza(false, false); cola = colaCon(fijo.length, extra); }
        const sitioTexto = sitio - extra - cola.length - 2 - fijo.length;
        const textoModelo = dTexto.length > sitioTexto ? (sitioTexto > 1 ? slCortarEnOracion(dTexto, sitioTexto - 1).trimEnd() + '…' : '') : dTexto;
        const cabezaCorta = (fijo + textoModelo).trimEnd();
        return (cabezaCorta !== '' ? cabezaCorta + '\n\n' : '') + cola;
      };
      let extraSeguro = 0;
      let crudoCf = armarCrudo(0);
      for (let k = 0; k < 4 && vxSeguro(crudoCf, usted).length > sitio; k++) { extraSeguro += vxSeguro(crudoCf, usted).length - sitio; crudoCf = armarCrudo(extraSeguro); }
      const cuerpoCf = vxSeguro(cfCuerpo(crudoCf, usted), usted);
      // El documento (CI) viaja en el mensaje al cliente, pero el texto que se REPORTA a la conversación del comercio lo lleva enmascarado.
      const docEntrega = vxEntregaDeFicha(d.entrega).documento;
      const corto = d.pendiente !== true ? '' : vxSeguro(slCortarEnOracion([uAntes, d.texto].filter(Boolean).join('\n\n'), 850) + '\n\n' + vdTextoFijo('d.pendiente').replace('{PIEZAS}', () => pedConNombres(d.lineas, c.vendibles).map((l) => l.cantidad + ' × ' + l.nombre).join(', ').slice(0, 150)).replace('{TOTAL}', () => montoCat(vcTotalCentavos(d.lineas))), usted); const reportado = corto || vxEnmascararDocumento(cuerpoCf, docEntrega);
      msgs = [cmMensaje('cliente', cmBotones(corto || cuerpoCf, [cfBoton(d.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '', precioCentavos: l.precioCentavos })), vxEntregaDeFicha(d.entrega), fichaAntes.pedidos), { id: EP_ID_CORREGIR, title: vdDato('entregaPorPasos').titulos.corregir }]), reportado, corto || cuerpoCf, { tipoReporte: 'interactive', conBoton: true })];   // Turno que no cambia el pedido ni la entrega (prueba real del 24/12/2026): la respuesta del modelo y una línea del pendiente, con sus botones.
    } else if (d.botonesEntrega === true && vxBotonesDeEntrega(c.modos).length > 0) {
      // Lo único que falta es el modo de entrega: el MISMO mensaje lleva «Recojo en tienda» y «Envío» (0 mensajes más); tocar uno lo anota sin modelo. Si el texto no pregunta por la entrega, la pregunta la agrega el código.
      const pregunta = /\b(recib|entrega|retir|recoj|envi)/.test(vcNorm(d.texto)) ? '' : fg('preguntaEntrega');
      const cuerpoBe = vxSeguro(pregunta === '' ? cuerpoModelo : (cuerpoModelo.length > 1024 - pregunta.length - 2 ? slCortarEnOracion(cuerpoModelo, Math.max(0, 1024 - pregunta.length - 3)).trimEnd() + '…' : cuerpoModelo) + '\n\n' + pregunta, usted);
      msgs = [cmMensaje('cliente', cmBotones(cuerpoBe, vxBotonesDeEntrega(c.modos)), cuerpoBe, cuerpoBe, { tipoReporte: 'interactive', conBoton: true })];
    } else if (vxInteractivoDePide(d.pide, d.entrega) !== null) {
      // El dato que pide el código es de una LISTA (departamento, región, provincia): el MISMO mensaje lleva la lista (0 mensajes más); el texto libre nunca fija una opción de lista.
      // El cuerpo cabe en 1.024: si no cabe se quita el resumen de piezas y, si aún no, se conserva la COLA (la pregunta va al final).
      const it = vxInteractivoDePide(d.pide, d.entrega);
      let cuerpoIt = cuerpoModelo;
      if (cuerpoIt.length > 1024) cuerpoIt = conSaludo(textoTurno);
      if (cuerpoIt.length > 1024) cuerpoIt = '…' + cuerpoIt.slice(-1020).trimStart();
      cuerpoIt = vxSeguro(cuerpoIt, usted);
      const respaldoLista = cuerpoIt + '\n\n' + fgT('escribeOpcion', { OPCIONES: it.filas.map((x) => x.title).join(', ') });
      msgs = [cmMensaje('cliente', cmLista(cuerpoIt, it.boton, it.titulo, it.filas), cuerpoIt, respaldoLista, { tipoReporte: 'interactive', conBoton: true })];
    } else if (vxEsRetiro(vxEntregaDeFicha(d.entrega).modo) && Array.isArray(d.pide) && d.pide.includes('nombre') && uTienda.mapa !== '') {
      // RECOJO: la pregunta del nombre lleva el botón «Ver ubicación» de la TIENDA (Maps de NovuTienda), en el mismo mensaje (0 más). Sin mapa válido, texto como siempre.
      const cuerpoR = vxSeguro(cuerpoModelo.length > 1024 ? '…' + cuerpoModelo.slice(-1020).trimStart() : cuerpoModelo, usted);
      msgs = [cmMensaje('cliente', cmEnlace(cuerpoR, fg('botonVerUbicacion'), uTienda.mapa), cuerpoR, cuerpoR + '\n\n' + uTienda.mapa, { tipoReporte: 'interactive', conBoton: true })];
    } else if (!slTextoLibre(d) && d.listaCategorias === true && mensajeCategorias(cuerpoModelo, 0) !== null) {   // Silvana n.º 7 (17/12): con el texto aprobado del modelo y el pedido vacío (`d.textoLibre`, de `vxResolverModelo`) sale ESE texto, no un texto fijo
      // D-A (Andres, 28/11/2026): el 2.º mensaje vago seguido responde con la LISTA de categorías (interactiva) y, con enlace válido, el botón «Ver catálogo» aparte (+1 ya aceptado). Nunca recepción en este paso.
      nuevos.catalogoOfrecido = enlaceCat !== '' ? true : fichaAntes.catalogoOfrecido;
      msgs = conBotonAparte(mensajeCategorias(cuerpoModelo, 0), 0);
    } else if (!slTextoLibre(d) && d.sinPieza === true && categoriasVivas().length > 0 && enlaceCat !== '') {
      // B2: sin pieza no se niega el catálogo: el mismo mensaje trae las categorías y, con enlace, el botón «Ver catálogo».
      // Con enlace del comercio: la pregunta fija + las categorías + el botón «Ver catálogo» (decisión del 28/11/2026). Sin enlace válido no se entra aquí (la pregunta fija sale sola, sin prometer el botón).
      nuevos.catalogoOfrecido = true;
      // El saludo de la primera vez (Silvana, 01/12/2026): presentación y marcas del comercio (dato), rubros del catálogo vivo SIN conteos, invitación al catálogo; después, solo los rubros y la pregunta.
      const rubros = categoriasVivas().map((ct) => ct.nombre);
      msgs = [(fichaAntes.catalogoOfrecido === true ? texto : textoConEnlace)(antepone(ttSaludo({ saludo: base.saludoDeConsola && saludo, nombre: nombreSaludo, negocio: negocio, presentacion: base.presentacionTienda, rubros: rubros, saludado: fichaAntes.saludado === true, pregunta: dTexto })))];
    } else if (!slTextoLibre(d) && d.remiteCatalogo === true && categoriasVivas().length > 0 && mensajeCategorias(cuerpoModelo, 0, areaConsultada()) !== null) {
      // «Hay más modelos relacionados con su consulta» se COMPLETA con la lista del ÁREA consultada (o, si no es una sola, la de categorías) y, solo si es la primera lista de la conversación, el botón «Ver catálogo» ("Una vez", +1 como máximo).
      nuevos.catalogoOfrecido = enlaceCat !== '' ? true : fichaAntes.catalogoOfrecido;
      msgs = conBotonAparte(mensajeCategorias(cuerpoModelo, 0, areaConsultada(), true), 0);   // Silvana n.º 11 (17/12): con la lista de UN rubro, el cuerpo es el de las coincidencias (los modelos en viñetas, «Hay más modelos…», «¿Cuál te interesa?») sin «Estos son los productos de …» repetido debajo
    } else msgs = [texto(cuerpoModelo)]; if (d.recepcion === true) msgs[0] = pedMensajeConRecepcion(msgs[0], conRecepcion, d.confirmable === true, fg('botonRecepcion'));
    nuevos.carrito = d.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle }));
    nuevos.nota = notaFicha(d); ev.nota = fichaAntes.nota;
    nuevos.entrega = d.entrega;
    nuevos.cierre = d.cierre === true;
    if (d.aparte !== undefined) { nuevos.aparte = d.aparte === true; ev.aparte = fichaAntes.aparte; }   // F1: la marca del armado «aparte»
    // QUÉ DATO PIDIÓ EL CÓDIGO en este mensaje (séptima ronda): lo decide `vxResolverModelo` del estado de la entrega y garantiza que la pregunta sale en el texto; el turno siguiente decide por esto, no por el texto del modelo.
    nuevos.pide = Array.isArray(d.pide) ? d.pide : [];
    nuevos.mostrados = d.lineas.map((l) => l.id).concat(fichaAntes.mostrados.filter((x) => !d.lineas.some((l) => l.id === x))).slice(0, 15);
    // La memoria de la charla: sin números largos (NIT, CI, teléfonos).
    // El turno COMPLETO: lo que escribió el cliente entero (`textoCompleto`, aunque la tienda haya contestado una parte) y lo que se le respondió, con la respuesta de la tienda.
    recordar(typeof c.plan.textoCompleto === 'string' && c.plan.textoCompleto !== '' ? c.plan.textoCompleto : c.plan.textoCliente, d.texto + (uAntes !== '' ? ' ' + fg('memoriaTienda') : ''));   // la respuesta de la tienda es dato de otro: a la memoria va una marca fija, nunca su texto (volvería al modelo sin <<< >>>); el texto del asistente primero: la memoria es corta y el estado («pidió el nombre») sale de él
    if (d.patch) Object.assign(nuevos, d.patch);
    for (const k of ['carrito', 'entrega', 'cierre', 'mostrados', 'hist', 'qrHastaMs', 'qrCarrito', 'pedidoCatalogo', 'pide']) ev[k] = fichaAntes[k];
  } else if (tipoDePlan === 'catalogo') {
    // B2: el catálogo por CÓDIGO (0 llamadas al modelo). Nunca «no encuentro eso» ni un recorte en silencio; el enlace del comercio va en el mismo mensaje. El pedido en curso no se toca.
    const cats = categoriasVivas();
    const ajenas = c.plan.ajenas || [], faltan = Array.isArray(d.faltan) ? (ajenas.length ? ajenas : d.faltan).map((x) => String(x).slice(0, 40)).filter((x) => x !== '') : [];
    // DECISIÓN DE ANDRES (28/11/2026): lo que el cliente nombra y no está en el catálogo lo dice la PIEZA COMÚN (`icAvisoNoFigura`, `icTextoNoFigura`: tope de elementos, sin groserías, con tildes), NUNCA «No tenemos X» ni «No encuentro eso» ni un equivalente. Bermejo no escribe esa frase. Con un pedido en curso no llega aquí: sigue el camino de siempre.
    const noFiguraCat = icTextoNoFigura(faltan);
    const noTenemos = icAvisoNoFigura(faltan);
    const conIntro = (a, b) => [a, b, ajenas.length && VX_OFRECE_SIN_PASE !== null ? String(vdDato('catalogoExterno').ofrecerRecepcionPorMarca || '') : ''].filter((x) => x !== '').join('\n\n');   // con una marca que no se vende se OFRECE recepción, como pregunta (dato del comercio), solo donde el «sí» avisa y manda el botón
    const hist = (txt) => recordar(typeof c.plan.textoCliente === 'string' ? c.plan.textoCliente : '', txt);
    const slugsVigentes = (Array.isArray(d.cats) ? d.cats : []).filter((x) => cats.some((ct) => ct.id === 'cat:' + x));
    const vista = d.vista === 'categoria' && slugsVigentes.length === 0 ? 'categorias' : (d.vista === 'productos_pag' && slugsVigentes.length === 0 ? 'toque_viejo' : d.vista);
    const botonOLista = (intro) => (enlaceCat !== '' ? textoConEnlace(conSaludo(conIntro(intro, fg('nuestrasCategorias', { CATEGORIAS: categoriasEnVinetas() })))) : mensajeCategorias(conSaludo(intro).trim(), 0));
    if (vista === 'enlace') {
      msgs = [botonOLista('')];
    } else if (vista === 'sin_pieza') {
      // La lista de categorías (interactiva) y, DESPUÉS, el botón «Ver catálogo» (+1 mensaje ya aceptado); sin enlace válido, solo la lista.
      // F2: una pieza que el catálogo tiene pero hoy no se vende se dice AGOTADA con su nombre del catálogo (sin precio y sin ninguna promesa de aviso o de fecha); «no figura» queda solo para lo que no existe.
      const agotado = typeof d.agotado === 'string' ? d.agotado.replace(/["«»]/g, '').slice(0, 80).trim() : '';
      const introSinPieza = agotado !== '' ? fg('agotado', { PIEZA: agotado }) : noFiguraCat;
      const lista0 = mensajeCategorias(conSaludo(introSinPieza !== '' ? introSinPieza : vxIcx.preguntaFija(c)).trim(), 0);
      msgs = lista0 === null ? [botonOLista(introSinPieza)] : conBotonAparte(lista0, 0);
    } else if (vista === 'toque_viejo') {
      msgs = [botonOLista(fg('opcionNoDisponible'))];
    } else if (vista === 'categorias') {
      msgs = conBotonAparte(mensajeCategorias(conSaludo('').trim(), Number.isInteger(d.pag) ? d.pag : 0), Number.isInteger(d.pag) ? d.pag : 0);
    } else if (vista === 'productos_pag') {
      const slugP = slugsVigentes[0];
      const catP = cats.find((ct) => ct.id === 'cat:' + slugP);
      const r = icMensajeLista(c.vendibles, montoCat, { catId: 'cat:' + slugP, pag: Number.isInteger(d.pag) ? d.pag : 0 });
      if (r === null) msgs = [botonOLista(fg('opcionNoDisponible'))];
      else {
        // «Ver más» (páginas de 9): sin el botón aparte (solo la primera página lo lleva). La ficha anota cuántos van para que «los demás» siga donde quedó.
        msgs = [listaSola(ctParrafos(fg('productosDe', { CATEGORIA: String(catP.nombre) }) + (r.hayMas ? ' ' + fg('verMasSeguir') : '')), fg('botonVerOpciones'), catP.nombre, r.filas, respaldoDe(r))];
        nuevos.lista = { cat: slugP, n: r.hayMas ? (r.pag + 1) * 9 : catP.n };
      }
    } else if (slugsVigentes.length === 1) {
      const slug = slugsVigentes[0];
      const cat = cats.find((ct) => ct.id === 'cat:' + slug);
      // «Los demás» / «¿y otros?» siguen la última lista de ESTA categoría (estado de la conversación, `ficha.lista`): la página siguiente, sin repetir; si ya salieron todos, se dice.
      const yaMostrados = d.continuar === true && fichaAntes.lista && fichaAntes.lista.cat === slug ? fichaAntes.lista.n : 0;
      if (d.continuar === true && yaMostrados >= cat.n) {
        msgs = [textoConEnlace(conSaludo(conIntro(noTenemos, fg('eranTodos', { CATEGORIA: String(cat.nombre), N: String(cat.n) }))))];
        nuevos.lista = { cat: slug, n: cat.n };
      } else {
        // Hasta 10 productos: lista interactiva con TODOS; más de 10: páginas de 9 + la fila «Ver más» (pieza común, el toque lo resuelve el código), hasta el final.
        const pag = cat.n > 10 && yaMostrados > 0 ? Math.floor(yaMostrados / 9) : 0;
        const r = icMensajeLista(c.vendibles, montoCat, { catId: 'cat:' + slug, pag: pag });
        msgs = r === null ? [null] : conBotonAparte(listaSola(conSaludo(conIntro(noTenemos, ctParrafos(fg('productosDe', { CATEGORIA: String(cat.nombre) }) + (r.hayMas ? ' ' + fg('verMasSon', { N: String(cat.n) }) : '')))), fg('botonVerOpciones'), cat.nombre, r.filas, respaldoDe(r)), r.pag);
        if (r !== null) nuevos.lista = { cat: slug, n: r.hayMas ? (r.pag + 1) * 9 : cat.n };
      }
    } else {
      // Varias categorías a la vez: todas, completas, en un solo mensaje, o con remisión expresa al catálogo (Estándar 2.4).
      const b = icRespaldo(c.vendibles, slugsVigentes.map((x) => 'cat:' + x), montoCat, LIMITE_LISTA_TEXTO);
      const falta = b.total - b.mostrados;
      const incompletas = b.categorias.filter((x) => x.mostrados < x.total).map((x) => x.nombre);
      const cola = falta > 0 ? '\n\n' + fg(enlaceCat !== '' ? 'variasFaltanConEnlace' : 'variasFaltanSinEnlace', { TOTAL: String(b.total), MOSTRADOS: String(b.mostrados), CATEGORIAS: incompletas.join(', ') }) : '';
      msgs = [textoConEnlace(conSaludo(conIntro(noTenemos, b.texto + cola)))];
      nuevos.lista = { cat: '', n: 0 };
    }
    if (nuevos.lista !== undefined) ev.lista = fichaAntes.lista;
    if (msgs.length === 1 && msgs[0] === null) msgs = [texto(conSaludo(vxIcx.preguntaFija(c)))];
    hist(fg('memoriaCatalogo'));
    nuevos.catalogoOfrecido = enlaceCat !== '' ? true : fichaAntes.catalogoOfrecido;
  } else if (tipoDePlan === 'qr') {
    // Nunca un QR sin monto del carrito, sin URL válida de la imagen o sin un id de pedido válido: se pasa con recepción (sin decir que se avisó: aquí no hay aviso).
    const lineas = pedConNombres(d.lineas, c.vendibles);
    if (!Number.isSafeInteger(d.total) || d.total <= 0 || d.monto !== d.total / 100 || !cbUrlSegura(d.qrUrl) || !/^[A-Za-z0-9]{3,40}$/.test(String(d.pedidoId || ''))) {
      tipoDePlan = 'derivar';
      msgs = [conRecepcion(conSaludo(vdIntro('monto_invalido') + ' ' + fg('escribeARecepcion')))];
    } else {
      const resumen = (d.desdeCatalogo === true ? fg('qrDelCatalogo') + '\n\n' : '') + (d.cambioDePedido ? (d.cancelarCobro === true ? fgT('qrActualizadoAnulado') + '\n\n' : fg('qrActualizado') + '\n\n') : '') + fg('qrResumen') + '\n\n' + vcResumen(lineas) + (notaDe(d) !== '' ? '\n\n' + notaDe(d) : '') + '\n\n' + fg('qrEntrega', { ENTREGA: String(vxEntregaTexto(d.entrega)) }) + (vxEsRetiro(vxEntregaDeFicha(d.entrega).modo) && uTienda.direccion !== '' ? ' ' + fg('qrRetiraEn', { DIRECCION: String(/[.!?]$/.test(uTienda.direccion) ? uTienda.direccion : uTienda.direccion + '.') }) : '') + ' ' + fg('qrTotalSinEntrega') + '\n\n' + fg('qrAbajo');
      const pie = vxSeguro(fg('qrPie', { MONTO: String(vcMonto(d.total)), PEDIDO: String(d.pedidoId) }), usted);
      const respaldo = fg('qrRespaldo');
      const imagen = cmMensaje('cliente', Object.assign(cmBase('image'), { image: { link: d.qrUrl, caption: pie } }), pie, respaldo, { tipoReporte: 'image' });
      // El evento que ABRE el cobro: `qr_enviado`, con `referencia` (el pedido) y `monto` (el del carrito, en bolivianos). Cobro real: regla 2 (15 minutos, 3 intentos).
      imagen.evento = 'qr_enviado'; imagen.reglaCobro = 2; imagen.referencia = String(d.pedidoId); imagen.monto = d.monto;
      // Para que el servidor cree el pedido `wa_<referencia>`: el catálogo es externo (NovuTienda) y el servidor no puede recalcularlo, así que viajan el precio y el nombre del CATÁLOGO, calculados aquí.
      // Líneas con la forma CERRADA del catálogo externo (`vxLineasPedido`): id, nombre, cantidad, precio y moneda salen del carrito del código, nunca del modelo.
      { const ls = vxLineasPedido(d.lineas, from); if (ls) { imagen.lineas = ls; { const nt = vxNs.notaParaServidor(d.nota, 'qr_enviado', ls); if (nt !== '') imagen.nota = nt; } imagen.entrega = pqrEntrega({ entrega: d.entrega.modo, direccion: vxDireccionPedido(d.entrega, ceMercadoDePrefijo(from) || 'BO') }); { const ct = pcContacto(vxEntregaDeFicha(d.entrega).nombre, vxEntregaDeFicha(d.entrega).celular); if (ct) imagen.entrega.contacto = ct; } } }
      // K2: el pedido del checkout web que este QR reemplaza (solo un `cat_…` con su forma); la ficha lo suelta una vez emitido el QR.
      if (/^cat_[A-Za-z0-9_-]{1,56}$/.test(String(d.reemplaza || '')) && imagen.lineas) imagen.reemplaza = String(d.reemplaza);
      // F1: hay un pedido confirmado ANTERIOR que sigue abierto: el servidor (S1) no lo marca «reemplazado». Solo viaja con `true`.
      if (d.aparte === true && imagen.lineas) imagen.aparte = true;
      msgs = [texto(conSaludo(antepone(resumen))), imagen];
      nuevos.pedidoCatalogo = ''; ev.pedidoCatalogo = fichaAntes.pedidoCatalogo;
      nuevos.carrito = d.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle }));
      nuevos.nota = notaFicha(d); ev.nota = fichaAntes.nota;
      nuevos.entrega = d.entrega; nuevos.cierre = false; nuevos.pide = []; ev.pide = fichaAntes.pide;
      nuevos.pedidos = fichaAntes.pedidos + 1; nuevos.aparte = false; ev.aparte = fichaAntes.aparte;
      nuevos.qrHastaMs = ahora + VX_MINUTOS_QR * 60 * 1000;
      nuevos.qrCarrito = d.lineas.map((l) => { const o = { id: l.id, cantidad: l.cantidad, precioCentavos: l.precioCentavos, detalle: l.detalle }; if (l.moneda === 'BOB' || l.moneda === 'ARS') o.moneda = l.moneda; return o; }); // con la moneda: `vcMismoCarrito` la compara
      for (const k of ['carrito', 'entrega', 'cierre', 'pedidos', 'qrHastaMs', 'qrCarrito', 'pedidoCatalogo']) ev[k] = fichaAntes[k];
    }
  } else if (tipoDePlan === 'qr_pendiente') {
    msgs = [texto(conSaludo(antepone(fg('qrAbierto', { MONTO: String(vcMonto(d.total)) }))))];
    nuevos.carrito = d.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle })); nuevos.nota = notaFicha(d); ev.nota = fichaAntes.nota; nuevos.entrega = d.entrega; ev.carrito = fichaAntes.carrito; ev.entrega = fichaAntes.entrega;
  } else if (tipoDePlan === 'pedido_sin_cobro') {
    const lineas = pedConNombres(d.lineas, c.vendibles);
    Object.assign(nuevos, d.patch); for (const k of Object.keys(d.patch)) ev[k] = fichaAntes[k];
    // Argentina: el pedido se crea en el servidor con `pedido_sin_cobro` (sin QR, sin monto): mismas líneas de forma cerrada y la entrega. Solo viaja si el envío fue aceptado (lo decide el reporte saliente).
    // Bolivia sin QR configurado no lo emite (el evento es de Argentina). El contador sube para que dos pedidos seguidos no repitan la referencia.
    const ls = d.mercado === 'AR' && /^[A-Za-z0-9]{3,40}$/.test(String(d.pedidoId || '')) ? vxLineasPedido(d.lineas, from) : null;
    // El texto que ofrece «pagar» (el alias llega en el turno siguiente) solo sale si el pedido se reportó Y el aviso a recepción salió; si no, sigue el de siempre (el pago lo coordina recepción) sin prometer nada.
    const ofreceAlias = base.cobroPorAliasAr === true && ls !== null && (salio === true || salio === 'repetido');   // sin ese dato del comercio: recepción con el botón, sin «Pagar» (Andres, 23/12/2026)
    const cabeza = antepone(fg('anotePedido') + '\n\n' + vcResumen(lineas) + (notaDe(d) !== '' ? '\n\n' + notaDe(d) : '')) + '\n\n';
    if (ofreceAlias) {
      // Argentina: el ofrecimiento de pagar es un BOTÓN de respuesta (`pedido:alias`, «Pagar»): nunca se le pide escribir «pagar». Un mensaje no puede llevar a la vez un botón de respuesta y el enlace a recepción: el aviso a recepción ya salió.
      // Si el botón no sale, el respaldo es el texto de siempre (el pago lo coordina recepción), sin prometer nada.
      // El cuerpo del botón NO nombra «el botón» de recepción (el único botón es «Pagar»): solo dice que el aviso salió. El respaldo en texto sí lleva el enlace a recepción.
      const colaAl = salio === 'repetido' ? fg('avisoRepetido') : fg('avisoSalio');
      const cuerpoAl = vxSeguro(conSaludo(cabeza + vdIntro('pedido_ar_alias') + '\n\n' + colaAl.trim()), usted);
      const respaldoAl = conRecepcion(conSaludo(cabeza + vxTextoDerivacion('pedido_ar', salio))).respaldo;
      msgs = [cmMensaje('cliente', cmBotones(cuerpoAl, [{ id: AA_ID_PAGAR, title: fg('botonPagar') }]), cuerpoAl, respaldoAl, { tipoReporte: 'interactive', conBoton: true })];
    } else msgs = [conRecepcion(conSaludo(cabeza + vxTextoDerivacion(d.mercado === 'AR' ? 'pedido_ar' : 'pedido_sin_cobro', salio)))];
    if (ls !== null) {
      msgs[0].evento = 'pedido_sin_cobro'; msgs[0].referencia = String(d.pedidoId); msgs[0].lineas = ls;
      { const nt = vxNs.notaParaServidor(d.nota, 'pedido_sin_cobro', ls); if (nt !== '') msgs[0].nota = nt; }
      msgs[0].entrega = pqrEntrega({ entrega: d.entrega.modo, direccion: vxDireccionPedido(d.entrega, ceMercadoDePrefijo(from) || 'BO') });
      { const ct = pcContacto(vxEntregaDeFicha(d.entrega).nombre, vxEntregaDeFicha(d.entrega).celular); if (ct) msgs[0].entrega.contacto = ct; }
      nuevos.pedidos = fichaAntes.pedidos + 1; ev.pedidos = fichaAntes.pedidos;
      // «pagar» en el turno siguiente pide el alias de ESTE pedido (`wa_<referencia>`, el id que el servidor le da).
      Object.assign(nuevos, { aliasPedidoId: 'wa_' + String(d.pedidoId), aliasEstado: 'pedido', aliasVenceMs: 0, aliasMontoCent: Number.isSafeInteger(d.total) ? d.total : 0, aliasAr: '' });
      for (const k of ['aliasPedidoId', 'aliasEstado', 'aliasVenceMs', 'aliasMontoCent', 'aliasAr']) ev[k] = fichaAntes[k];
    }
  } else if (tipoDePlan === 'alias_texto') {
    // El alias, el monto exacto y los minutos que quedan los pone el CÓDIGO con lo que devolvió el servidor; sin saludo ni botón: es la respuesta a «pagar».
    msgs = [texto(d.texto)];
    Object.assign(nuevos, d.patch); for (const k of Object.keys(d.patch)) ev[k] = fichaAntes[k];
  } else if (tipoDePlan === 'alias_cerrado') {
    // El cobro por alias está apagado (409 `cerrado`): vuelve el comportamiento de antes. El pedido ya está anotado y el pago lo coordina recepción; no se promete nada ni se dice que se avisó.
    msgs = [conRecepcion(conSaludo(vxTextoDerivacion('alias_cerrado', false)))];
  } else if (tipoDePlan === 'alias_pedir') {
    // Sin respuesta del servidor (no debería pasar: el nodo corrió): pasa con recepción, sin prometer.
    msgs = [conRecepcion(conSaludo(vxTextoDerivacion('alias_problema', salio)))];
  } else if (tipoDePlan === 'comprobante') {
    msgs = [conRecepcion(vxTextoComprobante(d.resultado, d.diferencia, d.totalTexto, salio, usted))];
    Object.assign(nuevos, d.patch); for (const k of Object.keys(d.patch)) ev[k] = fichaAntes[k];
    // Un comprobante que NO coincide: el aviso a recepción sale a lo más una vez cada 30 minutos; se anota solo si salió (y se devuelve si el envío no sale).
    if (d.resultado === 'no_cuadra' && salio === true) { nuevos.avisoNoCuadraMs = ahora; ev.avisoNoCuadraMs = fichaAntes.avisoNoCuadraMs; }
  } else if (tipoDePlan === 'comprobante_pedir') {
    msgs = [texto(vxTextoComprobante(d.resultado, d.diferencia, d.totalTexto, salio))];
  } else if (tipoDePlan === 'derivar') {
    // Pasar con recepción: el aviso MÁS el botón. «Ya avisé» solo con un `wamid` real; un motivo sin aviso nunca lo dice.
    const cuerpo = d.motivo === 'no_cancelo' ? vdIntro(d.introClave === 'no_cancelo_anular' ? 'no_cancelo_anular' : 'no_cancelo') + ' ' + fg('escribeARecepcion')
      : d.motivo === 'comprobante_en_revision' ? vxTextoEnRevision(c) : vxTextoDerivacion(d.motivo, salio) + (d.motivo === 'envio_a_cotizar' && vxQrAbierto(c) ? '\n\n' + vdFrase(usted ? 'd.qrRecordatorioUsted' : 'd.qrRecordatorioTu') : '');   // 23/12/2026: con el QR abierto, la derivación conserva el recordatorio
    const entero = sinSaludoRepetido(d.textoUtil), textoUtil = typeof c.plan.datoClave === 'string' && conSaludo(antepone(rxConTextoUtil(entero, cuerpo))).length <= 1000 ? qdSinContestacion(c.plan.datoClave, entero) : entero;   /* CB-39: si el dato fijo cede por tamaño, la respuesta del modelo sale entera */   // ya saludado, sin otro «¡Hola!» del modelo (ver `sinSaludoRepetido`)
    const util = typeof textoUtil === 'string' ? textoUtil.trim() : '', conUtil0 = rxConTextoUtil(textoUtil, cuerpo);
    const conUtil = conUtil0 === cuerpo && d.motivo === 'no_sabe' && util !== '' && conSaludo(util).length <= 1000 ? util : conUtil0, conFijo = conSaludo(antepone(conUtil));   // CB-39: si Haiku no cabe CON el texto fijo del pase («Ya avisé a recepción…»), sale él solo con el botón (su texto ya ofrece a recepción; el aviso se envía igual): nunca se pierde su respuesta
    // CB-39: la respuesta de Haiku sale ENTERA; si con el dato fijo del comercio delante (envíos, confianza) no cabe en el cuerpo de 1.024, el dato fijo cede (Haiku ya lo dice) y no se corta el pase a recepción.
    msgs = [conRecepcion(rxPaseQueCabe(util, cuerpo, conUtil, conFijo, (x) => conSaludo(uTiendaSola !== '' ? uTiendaSola + '\n\n' + x : x), OP_TEMA_ENVIO.test(vcNorm(c.plan.textoCliente)) ? (b) => OP_TEMA_ENVIO.test(vcNorm(b)) : undefined))];   // compuerta 2 del #1371: lo útil del modelo va antes del pase (`redaccion-ampliada.js`)
    // R58: desde ahora y por un rato, el asistente no ofrece sumar otra pieza (`vxResolverModelo`).
    // I2 (Andres, 28/11/2026, «Sigue vendiendo»): la ventana la abren SOLO el pedido de una persona y los errores reales; factura, descuento y medio de pago no cargado avisan igual (mismo texto, mismo aviso) pero el asistente sigue atendiendo. B13 (botón de Andres, 15/12/2026): el pedido CORPORATIVO sí abre la ventana de 2 h, como las demás derivaciones.
    if (d.motivo !== 'sin_avance' && d.motivo !== 'factura' && d.motivo !== 'ubicacion_sin_dato' && d.motivo !== 'horario_sin_dato' && d.sinVentana !== true) { nuevos.derivadoMs = ahora; ev.derivadoMs = fichaAntes.derivadoMs; }   // «ubicacion_sin_dato» y «horario_sin_dato» (#1151, misma familia que factura: falta un dato, se avisa y se sigue vendiendo) tampoco la abren; comprobante, `pago_con_problema` y `no_cancelo` SÍ. D-B (Andres, 28/11/2026): el pase a recepción por falta de avance NO abre la ventana de 2 h: si después el cliente pide algo concreto, se atiende normal
    // La memoria también registra la derivación (lo que dijo el cliente, entero, y lo que se le respondió): sin esto, el turno siguiente decidiría con un estado viejo («el asistente pidió el nombre»).
    recordar(typeof c.plan.textoCompleto === 'string' && c.plan.textoCompleto !== '' ? c.plan.textoCompleto : c.plan.textoCliente, cuerpo + (uAntes !== '' ? ' ' + fg('memoriaTienda') : ''));
    // `pide` PERSISTE al derivar (26/11/2026): el dato que se estaba pidiendo sigue pedido; la lista o el botón del mensaje anterior siguen valiendo y el turno siguiente vuelve a pedir el MISMO dato.
    if (salio === true && d.aviso && d.aviso.tipo === 'consulta') { const campo = d.aviso.clave === 'sin_avance' ? 'avisoSinAvanceMs' : 'avisoConsultaMs'; nuevos[campo] = ahora; ev[campo] = fichaAntes[campo]; }
    // Un pedido cambiado cuyo cobro no se pudo cerrar: el pedido nuevo se conserva (el QR viejo sigue abierto y el cliente ya sabe que no pague con él).
    // Derivar por un `quiereHablar` del modelo NO borra lo que el cliente ya dio: se guardan las piezas y la entrega capturadas (3.ª revisión independiente, 24/11/2026).
    if (d.entrega && fichaAntes.carrito.length === 0) nuevos.entrega = d.entrega;   // lo dicho antes del pedido no se pierde si el turno pasa con recepción
    if (d.guardaPedido === true && Array.isArray(d.lineas) && d.entrega) { nuevos.carrito = d.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle })); nuevos.nota = notaFicha(d); ev.nota = fichaAntes.nota; nuevos.entrega = d.entrega; ev.carrito = fichaAntes.carrito; ev.entrega = fichaAntes.entrega; }
    if (d.motivo === 'no_cancelo' && Array.isArray(d.lineas)) { nuevos.carrito = d.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle })); nuevos.nota = notaFicha(d); ev.nota = fichaAntes.nota; nuevos.entrega = d.entrega; ev.carrito = fichaAntes.carrito; ev.entrega = fichaAntes.entrega; }
    if (d.motivo === 'comprobante_sin_cotejo' && d.patch) { /* sin cotejo: el comprobante llegó; recepción lo ve */ }
    if (d.patch && typeof d.patch === 'object') { Object.assign(nuevos, d.patch); for (const k of Object.keys(d.patch)) ev[k] = fichaAntes[k]; }
  } else if (tipoDePlan !== 'nada') {
    // Un plan desconocido jamás deja al cliente sin respuesta: la presentación mínima.
    msgs = [texto(ctConIA(vdTextoFijo('saludoMinimo')))];   // el mínimo declara siempre la IA, aunque `saludoConIA` sea false
  }
}

// EL BOTÓN «VER CATÁLOGO» en el MISMO mensaje del turno (0 mensajes más), desde el dato `enlaceCatalogo` del comercio (la «D7» está derogada, 27/11/2026): en el SALUDO (4.2: el saludo trae opciones; también cuando el cliente vuelve a saludar), cuando el cliente pide «catálogo» o «categorías» sin pedido en curso (ni uno ni otro con datos de entrega pendientes), y siempre que lo que el modelo escribió mencione el catálogo, un enlace
// o una página (el código cumple lo que el texto dice), también con un pedido o un QR en curso. Un texto de más de 1000 caracteres sale ENTERO, con la dirección en una línea al final (como `textoConEnlace`): nunca se corta. Sin enlace del comercio, nada lo promete.
if (puerta.ruta === 'sigue' && msgs.length === 1 && enlaceCat !== '' && fichaAntes.catalogoOfrecido === true && dvEsListaDeCategorias(msgs[0]) && dvPideProductos(c.plan.textoCliente, vcNorm)) msgs = [textoConEnlace(conSaludo(fg('nuestrasCategorias', { CATEGORIAS: categoriasEnVinetas() })))];   /* decisión de Andres (23/12/2026): desde la 2.ª vez, UN mensaje con las categorías en texto y el botón */ if (puerta.ruta === 'sigue' && msgs.length === 1 && enlaceCat !== '' && msgs[0] && msgs[0].payload && msgs[0].payload.type === 'text' && String(msgs[0].texto).indexOf(enlaceCat) < 0) {
  const sinDatos = !(d.pide || []).length && !(fichaAntes.pide || []).length, esSaludo = (fichaAntes.saludado !== true || (clienteSaluda && sinDatos)) && ['modelo', 'cortes', 'anuncio'].indexOf(tipoDePlan) >= 0;
  const mencionaEnlace = tipoDePlan === 'modelo' && dvPrometeEnlace(d.texto, vcNorm);
  if (esSaludo || mencionaEnlace || (tipoDePlan === 'modelo' && sinDatos && (d.lineas || []).length === 0 && dvPideCatalogo(c.plan.textoCliente, vcNorm))) {
    if (msgs[0].texto.length <= 1000 && cwConBotonCatalogo(msgs[0], enlaceCat)) nuevos.catalogoOfrecido = true;
    else {
      const y = slCortarEnOracion(msgs[0].texto, 4000 - lineaEnlace.length - enlaceCat.length - 2).trimEnd() + '\n\n' + lineaEnlace + enlaceCat;
      msgs[0].payload = cmTexto(y); msgs[0].texto = y; msgs[0].respaldo = y;
      nuevos.catalogoOfrecido = true;
    }
  }
}

// Un número de otro país: el aviso a la tienda sale UNA vez por teléfono; se anota solo si el aviso salió (en prueba sin envío de verdad cuenta como salido).
if (puerta.ruta === 'sigue' && d.aviso && d.aviso.clave === 'otro_pais' && salio === true) { nuevos.avisoPaisMs = ahora; ev.avisoPaisMs = fichaAntes.avisoPaisMs; } if (puerta.ruta === 'sigue') pedAnotarCantidad(d, salio, ahora, fichaAntes, nuevos, ev);   // la cantidad recortada: un aviso por pedido y producto
// Los contadores por ESTADO (válvula de «sin avance»): los escribe la ruta de la conversación con el pedido vacío; cualquier otro turno los reinicia.
if (puerta.ruta === 'sigue') {
  nuevos.sinAvance = (tipoDePlan === 'modelo' || tipoDePlan === 'cortes') && typeof d.sinAvance === 'number' ? d.sinAvance : 0;
  nuevos.fallos = tipoDePlan === 'modelo' && typeof d.fallos === 'number' ? d.fallos : 0;
  nuevos.ofrecidos = tipoDePlan === 'modelo' && Array.isArray(d.ofrecidos) ? d.ofrecidos : []; if (tipoDePlan === 'modelo' && d.ofrecidosSinEleccion === true) nuevos.ofrecidosSinEleccion = true; else delete nuevos.ofrecidosSinEleccion; if (tipoDePlan === 'modelo' && typeof d.ofrecidaNombrada === 'string' && d.ofrecidaNombrada !== '') nuevos.ofrecidaNombrada = d.ofrecidaNombrada; else delete nuevos.ofrecidaNombrada; nuevos.tema = vxCz.temaDelTurno(c.plan.textoCliente, c.vendibles, nuevos.ofrecidos, fichaAntes.ultimoMensajeMs > 0 && (Number(t.mensajeMs) || ahora) - fichaAntes.ultimoMensajeMs > VX_CADUCA_SIN_AVANCE_MS ? '' : fichaAntes.tema);   // lo ofrecido en ESTE turno (el «sí» del siguiente lo nombra) y si el modelo puede elegir entre ellas
  const msOf = Number(t.mensajeMs) || ahora, nuevoOf = VX_OFRECE_SIN_PASE !== null && (tipoDePlan === 'modelo' || (tipoDePlan === 'catalogo' && (c.plan.ajenas || []).length > 0)) && !av.pase ? opRecuerdo(msgs.map((m) => m.texto || '').join('\n'), vdDato('palabrasNoNombre')) : null, ofrecio = nuevoOf !== null ? Object.assign(nuevoOf, { ms: msOf }) : VX_OFRECE_SIN_PASE !== null && tipoDePlan !== 'derivar' && !av.pase ? opSigue(opDeFicha(fichaAntes.ofrecePase), c.plan.textoCliente, msOf, VX_CADUCA_SIN_AVANCE_MS) : null; if (ofrecio !== null) { nuevos.ofrecePase = ofrecio; ev.ofrecePase = null; } nuevos.ultimoMensajeMs = Number(t.mensajeMs) > 0 ? Number(t.mensajeMs) : ahora;   // la hora del MENSAJE, no la de la ejecución: un reintento de n8n no reinicia el contador
}
// La ficha: se escribe siempre (también cuando no sale nada), una vez por turno, y solo la de ESTE teléfono.
const fichas = cnMapaDeFichas(true);
if (fichas.sd) {
  const ficha = CN_TENANT.fichaVigente(cnFichaDe(fichas.mapa, from), ahora);
  fvRecordarIds(ficha, [t.mensajeId]);
  ficha.ultimoMs = ahora;
  ficha.turnos = Math.min(ficha.turnos + 1, 100000);
  if (msgs.length) ficha.saludado = true;
  for (const k of Object.keys(nuevos)) ficha[k] = nuevos[k]; if (puerta.ruta === 'sigue') for (const k of ['ofrecidosSinEleccion', 'ofrecidaNombrada', 'ofrecePase']) if (!(k in nuevos)) delete ficha[k];   // las dos marcas valen SOLO para el turno siguiente: la mezcla no borra lo que `nuevos` no trae, así que se borran aquí (revisión del PR #1417)
  fichas.mapa[from] = CN_TENANT.fichaVigente(ficha, ahora);
  fvBarrer(fichas.mapa, ahora);
  // El tope de la alerta del catálogo se consume solo con un `wamid` REAL: una corrida de prueba sin envío de verdad no lo gasta.
  if (salio === true && cnTodos('Enviar aviso').some(entregado) && typeof av.alertaCatalogo === 'string' && av.alertaCatalogo !== '') vxAnotarAlerta(fichas.sd, av.alertaCatalogo, ahora);
}

const resumen = { plan: tipoDePlan === 'nada' ? (puerta.ruta || 'nada') : tipoDePlan, mensajes: 0, categoria: t.categoria || '', llamadasModelo: llamadasModelo, aviso: avisoPlaneado ? (salio === true ? 'salio' : 'no_salio') : 'ninguno' };
let numero = from; msgs = vdSinEmojis(slSinRepetidos(msgs.map((m) => slLimpiarMensaje(m, (x) => vxSeguro(x, usted)))), base);   // Silvana n.º 11 (17/12): todo lo que sale va sin entidades HTML ni mojibake, y un mensaje que repite a otro del mismo turno no sale (pieza común `salida-limpia.js`: solo quita, nunca agrega)
if (prueba) numero = telPrueba; if (ceMercadoDePrefijo(from) === 'AR' && msgs.length) { const pa = slPesosEnMensajes(msgs, fichas.mapa[from] !== undefined && fichas.mapa[from].monedaAclarada === true); msgs = pa.msgs; if (pa.aclaro && fichas.mapa[from] !== undefined) { fichas.mapa[from].monedaAclarada = true; ev.monedaAclarada = false; } }   // 2a (23/12/2026): el «+54» ve «$»
// `mensajes` se calcula DESPUÉS de decidir el número: en prueba con un teléfono no permitido (`telPrueba` vacío) no sale nada y el resumen lo dice.
const sale = msgs.length > 0 && numero !== '';
resumen.mensajes = sale ? msgs.length : 0;
if (!sale) return sinSalida(resumen);
const salida = msgs.map((m, i) => {
  m.payload.to = numero;
  const item = {
    // Lo que se REPORTA lleva el documento y el celular enmascarados («[CI]», «[CEL]»); el mensaje al cliente los lleva enteros.
    para: numero, destino: m.para, payload: m.payload, texto: vxEnmascararContacto(m.texto, d.entrega, fichaAntes.entrega), respaldo: m.respaldo,
    tipoReporte: m.tipoReporte, evento: m.evento || '', esInteractivo: m.tipoReporte === 'interactive', esAviso: false,
    // Solo lo que sale al cliente se reporta; en modo prueba, nada.
    reportar: !prueba,
    phoneNumberId: cfg.phoneNumberId, waGraphVersion: cfg.waGraphVersion || 'v26.0', from: from, sinMensajes: false,
    plan: resumen.plan, resumen: resumen, ...crmPlanillaDeVenta(i === 0 ? { cfg: cfg, prueba: prueba, puerta: puerta, t: t, from: from, msgs: msgs, tipoDePlan: tipoDePlan, plan: d, fichaAntes: fichaAntes, avisoSalio: salio === true, ahoraMs: ahora } : null),  // miniCRM: solo el ítem 0 lleva el prospecto (un turno con dos mensajes guarda UN solo)
  };
  if (m.reglaCobro === 2) item.reglaCobro = 2; if (i === 0 && av.pase && tipoDePlan !== 'alias_texto' && tipoDePlan !== 'alias_cerrado') item.pase = { motivo: av.pase.etiqueta.slice(3) };   // el reporte al servidor marca «Necesita humano» (23/12/2026)
  if (m.referencia) item.referencia = m.referencia;
  if (m.monto !== undefined) item.monto = m.monto;
  if ((m.evento === 'qr_enviado' || m.evento === 'pedido_sin_cobro') && Array.isArray(m.lineas) && m.lineas.length) { item.lineas = m.lineas; if (m.entrega) item.entrega = m.entrega; if (typeof m.nota === 'string' && m.nota !== '') item.nota = m.nota; if (m.evento === 'qr_enviado' && typeof m.reemplaza === 'string' && m.reemplaza !== '') item.reemplaza = m.reemplaza; if (m.evento === 'qr_enviado' && m.aparte === true) item.aparte = true; }
  // «Resumen del turno» lee esto del primer ítem: lo que no salió vuelve a su valor anterior.
  if (i === 0 && Object.keys(ev).length) item.revertirFicha = ev;
  // Solo el ítem del QR (`qr_enviado`) devuelve el cobro a como estaba si SU envío falla: el texto del resumen puede fallar y el QR salir (el servidor ya abrió el cobro).
  if (tipoDePlan === 'qr' && m.evento === 'qr_enviado') item.revertirSiFalloElPrincipal = { qrHastaMs: ev.qrHastaMs, pedidos: ev.pedidos, qrCarrito: ev.qrCarrito, pedidoCatalogo: ev.pedidoCatalogo, aparte: ev.aparte };
  return { json: item };
});
return salida;
