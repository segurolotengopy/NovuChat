// =============================================================================
// MÓDULO PRODUCTOS · INTENCIÓN DE CATÁLOGO EXTERNA (prefijo `icx`): ¿qué pide el cliente del catálogo vivo de NovuTienda?
// =============================================================================
// E4, pieza C-2 (16/12/2026): sube desde el código propio de un comercio (sus funciones de intención de catálogo), SIN cambiar su lógica. Zona: módulo Productos.
// Se pega DETRÁS de `lista-de-catalogo.js` (`lcCategorias`), `intencion-de-catalogo.js` (`icPideListado`), `intencion-de-catalogo-opciones.js` (`icPideCatalogoConOpciones`) y `palabra-tolerante.js` (`ptCasiIgual`),
// que esta pieza LLAMA y no copia. NO edita ninguna de ellas (otros flujos las incluyen): la opción `externa` vive aquí. Funciones puras: sin `require`, red, reloj ni globales de Node.
//
// `icxPideCatalogoConOpciones(n, op)`: con `op.externa !== true` es IDÉNTICA a `icPideCatalogoConOpciones(n, op)` (la delegación es literal). Con `op.externa === true` aplica la regla del catálogo externo
// («catálogo» o «qué venden / ofrecen / manejan / tienen…»), sobre un texto que quien llama YA normalizó (minúsculas, sin tildes ni signos).
//
// Lo que lee: todo entra por la fábrica `icxCrear(d)`:
//   d = { norm, frase, sinonimos, rolHumano, puntuar, agotadoNombrado }
//   norm(texto)             normaliza el texto;            frase(clave, valores)   completa la frase `clave` del comercio (`vdFrase`);
//   sinonimos()             el DATO del tenant: { palabraDelCliente: 'palabraDeLaCategoria' } (dato, nunca léxico común: qué palabra del cliente se lee como la de una categoría lo decide el comercio); falla si no es un objeto de textos;
//   rolHumano(n)            ¿el texto normalizado pide una persona (vendedor, asesor…)?;     puntuar(texto, vendibles) y agotadoNombrado(palabras, agotados): de `coincidencias.js`.
// Frases del comercio que usa (DATO del tenant): preguntaFijaTu / preguntaFijaUsted; catalogoCategorias {CATEGORIAS} {PREGUNTA}; catalogoCategoriasMas {CATEGORIAS} {PREGUNTA}; catalogoCategoriasUnion {PRIMERAS} {ULTIMA}.
// Los léxicos del castellano (relleno, objeto, órdenes, quejas, cosas que no son una pieza) se quedan aquí: son del idioma, no de un comercio.
// Cero mensajes por conversación (solo decide texto que otro nodo ya envía). Sin ningún texto ni nombre de cliente.
// SE FUSIONA CON LA PIEZA BASE cuando los demás flujos que pegan `intencion-de-catalogo-opciones.js` se regeneren. Dueño: «Novuchat rearquitectura». Fecha límite: 2027-01-31.

// Palabras que no dicen QUÉ se busca (saludos, verbos de preguntar o pedir, artículos, relleno).
const ICX_RELLENO = new Set(['hola', 'buenas', 'buenos', 'dias', 'tardes', 'noches', 'buen', 'dia', 'tarde', 'noche', 'que', 'q', 'ke', 'cual', 'cuales', 'cuantos', 'cuantas', 'tienen', 'tiene', 'tienes', 'venden', 'vende', 'manejan', 'maneja', 'hay', 'ofrecen', 'ofrece', 'cuentan', 'disponen', 'existen', 'quiero', 'quisiera', 'necesito', 'busco', 'ver', 'veo', 'verlo', 'verlos', 'me', 'mi', 'mis', 'nos', 'les', 'le', 'te', 'se', 'lo', 'los', 'la', 'las', 'el', 'de', 'del', 'un', 'una', 'unos', 'unas', 'y', 'e', 'o', 'u', 'a', 'al', 'en', 'con', 'sin', 'por', 'para', 'favor', 'gracias', 'porfa', 'pueden', 'puedes', 'puede', 'podrian', 'podria', 'podrias', 'puedo', 'mandame', 'mandenme', 'mandeme', 'manda', 'manden', 'mande', 'envia', 'enviame', 'envienme', 'muestra', 'muestrame', 'muestren', 'muestrenme', 'pasa', 'pasas', 'pasame', 'pasen', 'pasenme', 'dame', 'deme', 'dime', 'otros', 'otras', 'otro', 'otra', 'demas', 'mas', 'tambien', 'ahora', 'ya', 'solo', 'son', 'es', 'esta', 'estan', 'eso', 'esos', 'esa', 'esas', 'esto', 'estos', 'estas', 'su', 'sus', 'tu', 'tus', 'como', 'cuanto', 'cuesta', 'cuestan', 'costo', 'valor', 'sale', 'salen', 'alguno', 'alguna', 'algunos', 'algunas', 'si', 'muy', 'ustedes', 'uds', 'usted', 'tienda', 'negocio', 'completo', 'completa', 'completos', 'precios', 'opciones', 'disponibles', 'disponible', 'barato', 'baratos', 'barata', 'baratas', 'economico', 'economicos', 'mejor', 'mejores', 'precio', 'gustaria', 'saber', 'preguntar', 'consultar', 'averiguar', 'consulta', 'pregunta']);
// Las palabras que piden VER lo que se vende (lista, catálogo, todo…): sin una categoría, son «mostrar el catálogo».
const ICX_OBJETO = new Set(['lista', 'listas', 'listado', 'catalogo', 'catalogos', 'productos', 'todo', 'todos', 'todas', 'carta', 'link', 'enlace', 'pagina', 'web', 'sitio', 'inventario']);
// Un pedido de catálogo COMPLETO (el mensaje entero, ya sin tildes ni signos): «ver el catálogo», «quiero ver la lista», «muéstrame los productos», «la carta», «qué venden». Con un dato pendiente solo esto cuenta como consulta.
const ICX_FRASE_CERRADA = /^(?:(?:hola|por favor|porfa) )?(?:(?:(?:quiero|quisiera|puedo|podria|podrian) )?(?:ver|mirar|conocer|revisar) |(?:muestrame|mostrame|muestrenme|pasame|mandame|enviame) |(?:me )?(?:muestras|muestra|pasas|mandas|envias) )?(?:(?:la|el|los|las|toda la|todo el|su|tu) )?(?:(?:lista|listas|listado|catalogo|catalogos|carta|cartas|productos?|todo|todos)(?: de productos| completa| completo)?|(?:que|q|ke) (?:cosas |mas |otras cosas )?(?:tienen|venden|ofrecen|manejan|hay))(?: por favor| porfa)?$/;
const ICX_PIDE_ENLACE = /\b(?:catalogos?|carta|link|enlace|pagina|sitio|web)\b/;
const ICX_PIDE_LISTA = /\b(?:lista|listas|listado|productos|todo|todos|todas|inventario)\b|\b(?:que|q|ke) (?:tienen|tiene|venden|vende|ofrecen|manejan|hay)\b/;
const ICX_ORDEN = /\b(?:quiero|quisiera|necesito|busco|dame|deme|llevo|llevar|llevarme|compro|comprar|pido|pedir|ordenar|encargar|reservar|agrega\w*|anade\w*|suma\w*|pon|ponme|separa\w*)\b/;
const ICX_QUIERO_VER = /\b(?:quiero|quisiera|me gustaria|puedo|podria|podrian|podemos|queremos)\s+(?:ver|saber|preguntar|consultar|averiguar)\b/;
const ICX_QUEJA = /\b(?:roto|rota|rotos|falla\w*|fallo|garantia|reclamo|devolver|devolucion|cambiar|cambio|problema\w*|llego|llegaron|danad\w*|defectuos\w*|reparar|reparacion|instalar|instalacion|servicio tecnico)\b/;
const ICX_PREGUNTA = /\b(?:tienen|tiene|tienes|venden|vende|manejan|maneja|hay|ofrecen|ofrece|cuentan|disponen|existen)\b/;
const ICX_CONTINUA = /\b(?:otros|otras|otro|otra|demas|restantes|siguientes|resto|mas)\b/;
// Cosas que se preguntan con «¿tienen…?» y no son una pieza (servicios, pagos, datos de la tienda): no son «una pieza que no tenemos».
const ICX_NO_PIEZA = new Set(['delivery', 'envio', 'envios', 'factura', 'facturas', 'descuento', 'descuentos', 'garantia', 'tarjeta', 'tarjetas', 'cuotas', 'credito', 'ofertas', 'oferta', 'promocion', 'promociones', 'stock', 'horario', 'horarios', 'ubicacion', 'direccion', 'sucursal', 'sucursales', 'whatsapp', 'telefono', 'numero', 'pago', 'pagos', 'qr', 'efectivo', 'transferencia', 'recojo', 'retiro', 'servicio', 'servicios', 'instagram', 'facebook', 'tiktok', 'mapa', 'wifi', 'estacionamiento', 'parqueo', 'baño', 'bano', 'atencion', 'cambios', 'devoluciones', 'reserva', 'apartado', 'menu', 'menus']);
// La cláusula que PIDE una lista dentro de un mensaje que además hace un pedido («quiero la heladera y mándenme la lista de aires»): la cláusula y el resto.
const ICX_CLAUSULA_LISTA = /[\s,;]*(?:y\s+)?(?:m[aá]nd\w*|env[ií]\w*|p[aá]s\w*|mu[eé]str\w*|d[aá]me|deme|dime|quiero ver|quisiera ver)\b[^.?!]*?\b(?:lista|listado|cat[aá]logo|precios)\b[^.?!]*/i;
// ¿El cliente pide el catálogo («¿qué venden?», «catálogo»)? Es avance y nunca deriva.
const ICX_RE_PIDE_CATALOGO = /\b(?:catalogo|que (?:venden|ofrecen|manejan|tienen|productos tienen|hay en la tienda))\b/;

// `n` ya viene normalizado por quien llama. Sin `externa: true` es `icPideCatalogoConOpciones(n, op)` tal cual.
function icxPideCatalogoConOpciones(n, op) {
  if (op !== null && typeof op === 'object' && op.externa === true) return ICX_RE_PIDE_CATALOGO.test(String(n === undefined || n === null ? '' : n));
  return icPideCatalogoConOpciones(n, op);
}

// MARCA AJENA (30/12/2026): `marcas` es un DATO opcional del comercio con marcas que se preguntan y no trabaja; una que figure en el catálogo vivo (agotada o no) nunca cuenta como ajena. Sin el dato, [].
// Devuelve la marca COMO ESTÁ EN EL DATO (nunca el texto del cliente), que es lo que se repite en «Sobre "X", esto es lo que ofrecemos:». `norm` normaliza como en la fábrica.
function icxMarcasAjenas(texto, vendibles, agotados, marcas, norm) {
  if (!Array.isArray(marcas) || !marcas.length) return [];
  const n = ' ' + norm(texto) + ' ';
  const catalogo = ' ' + [].concat(Array.isArray(vendibles) ? vendibles : [], Array.isArray(agotados) ? agotados : []).map((v) => norm([v && v.nombre, v && v.area, v && v.descripcion].filter((x) => typeof x === 'string').join(' '))).join(' ') + ' ';
  return marcas.filter((m) => typeof m === 'string' && /^[\p{L}\p{N} .-]{2,30}$/u.test(m) && norm(m) !== '' && n.includes(' ' + norm(m) + ' ') && !catalogo.includes(' ' + norm(m) + ' ')).slice(0, 3);
}

function icxCrear(d) {
  if (d === null || typeof d !== 'object' || typeof d.norm !== 'function' || typeof d.frase !== 'function' || typeof d.sinonimos !== 'function' || typeof d.rolHumano !== 'function' || typeof d.puntuar !== 'function' || typeof d.agotadoNombrado !== 'function') throw new Error('icxCrear: faltan las dependencias { norm, frase, sinonimos, rolHumano, puntuar, agotadoNombrado }');
  const norm = d.norm;

  // Los sinónimos son DATO del tenant: se leen en cada uso y, si no son un objeto de textos, falla en voz alta.
  function leerSinonimos() {
    const s = d.sinonimos();
    if (s === null || typeof s !== 'object' || Array.isArray(s)) throw new Error('icxCrear: el dato «sinonimos» del comercio debe ser un objeto { palabra: categoria }');
    for (const k of Object.keys(s)) if (typeof s[k] !== 'string' || s[k] === '') throw new Error('icxCrear: el sinónimo «' + k + '» debe ser un texto no vacío');
    return s;
  }
  // Cada palabra se lee como la de la categoría; singular y plural en «s» y en «es» («mesas» ~ «mesa», «lamparas» ~ «lampara»). La errata la decide la PIEZA COMÚN `ptCasiIgual`.
  const canon = (sin, w) => (Object.prototype.hasOwnProperty.call(sin, w) ? sin[w] : w);
  const formas = (sin, w) => {
    const c = canon(sin, w);
    const f = [c];
    if (c.length > 3 && /es$/.test(c)) f.push(c.slice(0, -2));
    if (c.length > 3 && /s$/.test(c)) f.push(c.slice(0, -1));
    return f;
  };
  const coincide = (sin, palabra, palabrasCat) => {
    const fw = formas(sin, palabra);
    return palabrasCat.some((pc) => {
      const fc = formas(sin, pc);
      return fw.some((a) => fc.some((b) => a === b || ptCasiIgual(a, b)));
    });
  };
  const palabrasDe = (nombre) => norm(nombre).split(' ').filter((w) => w.length >= 2 && !ICX_RELLENO.has(w));
  // Las palabras de un texto como las escribió el cliente (con sus tildes), para citar lo que no figura: «cámaras».
  const originalesDe = (crudo) => {
    const originales = {};
    crudo.toLowerCase().split(/[^\p{L}\p{N}]+/u).forEach((w) => { if (w !== '' && (originales[norm(w)] === undefined || /[áéíóúü]/.test(w))) originales[norm(w)] = w; });
    return originales;
  };

  // La pregunta fija del código con el pedido vacío y nada que mostrar: en el trato del comercio.
  function preguntaFija(c) {
    return d.frase(c && c.base && c.base.tratamiento === 'usted' ? 'preguntaFijaUsted' : 'preguntaFijaTu', {});
  }

  // Las categorías del catálogo vivo (la primera parte del área de cada pieza), en texto y con la misma pregunta; sin áreas, la pregunta fija.
  function textoCategorias(c) {
    const v = c && Array.isArray(c.vendibles) ? c.vendibles : [];
    const cats = [];
    for (const x of v) { const a = typeof x.area === 'string' ? x.area.split('·')[0].trim() : ''; if (a !== '' && a.length <= 40 && !cats.includes(a)) cats.push(a); }
    if (cats.length === 0) return preguntaFija(c);
    const lista = cats.slice(0, 6);
    // Más de seis categorías: remisión expresa («y otras categorías»), nunca un tope en silencio.
    if (cats.length > 6) return d.frase('catalogoCategoriasMas', { CATEGORIAS: lista.join(', '), PREGUNTA: preguntaFija(c) });
    return d.frase('catalogoCategorias', { CATEGORIAS: lista.length > 1 ? d.frase('catalogoCategoriasUnion', { PRIMERAS: lista.slice(0, -1).join(', '), ULTIMA: lista[lista.length - 1] }) : lista[0], PREGUNTA: preguntaFija(c) });
  }

  // ¿Qué pide el cliente del catálogo? null = nada que decida el código (sigue como siempre). Si no, { vista, cats, faltan, continuar, resto, agotado? }:
  //   vista 'enlace'     el enlace del catálogo («catálogo», «carta», «el link»);   'categorias'  la lista de categorías («¿qué tienen?», «lista», «todo», «productos»);
  //   vista 'categoria'  los productos de `cats` (slugs), completos o con remisión; `continuar` = los que faltan de la última lista;
  //   vista 'sin_pieza'  pregunta por algo que no es una categoría ni una pieza («¿tienen bicicletas?»): `faltan` lo nombra (o `agotado`) y salen las categorías.
  // `resto`: lo que queda del mensaje cuando una cláusula de lista vino CON un pedido (sigue al modelo; la lista se adjunta en el mismo mensaje).
  function intencion(texto, vendibles, ficha, agotados) {
    const sin = leerSinonimos();
    const crudo = String(texto === undefined || texto === null ? '' : texto);
    // «Pantallas de/para la compu» (o el celular, el monitor…) NO es una «pantalla» de la categoría de pantallas: ni se niega ni se muestra esa categoría (misma regla que `icIntencion`).
    const n = norm(crudo).replace(/\bpantallas? (?:de|del|para) (?:la |una |mi |el |un )?(?:compu\w*|computador\w*|pc|laptop\w*|notebook\w*|celular\w*|movil\w*|monitor\w*)/g, ' ').replace(/\b(?:buenos|bs\.?) aires\b/g, ' ').replace(/\s+/g, ' ').trim();   // «Buenos Aires» es un lugar, no los aires acondicionados
    const porTramo = crudo.replace(/\b(?:buenos|bs\.?) aires\b/gi, ' ').split(/[,;.\n]/).map((x) => lcCategorias(vendibles).filter((ct) => norm(x).split(' ').some((w) => w !== '' && coincide(sin, w, palabrasDe(ct.nombre)))).map((ct) => ct.id)).filter((x) => x.length > 0), variosTramos = porTramo.length >= 2 && new Set(porTramo.flat()).size >= 2 && !/\bcuanto\b/.test(n) && !(ficha && Array.isArray(ficha.pide) && ficha.pide.length > 0);   // un mensaje de VARIOS tramos que nombran categorías distintas es una consulta por tramo; con un dato pendiente, no (una dirección no es un pedido de catálogo)
    if (n === '' || n.length > 160 || (/\d/.test(n) && !variosTramos)) return null;
    // Una palabra de rol humano o de contacto («vendedor», «atienda», «asesor»…) pide una PERSONA, no una pieza: nunca es «una pieza que no figura».
    if (d.rolHumano(n)) return null;
    // Lo que no figura se CITA como lo escribió el cliente (con sus tildes); el texto «no figura» lo arma la pieza común (`icAvisoNoFigura`), nunca esta pieza.
    const originales = originalesDe(crudo);
    const citar = (ws) => ws.map((w) => originales[w] || w).join(' ');
    if (/\b(?:no|ya vi|ya vio|ya tengo|comprobante|pago|pagar|pague|qr|transferencia|deposito|captura|recibo|factura|nit|confirmo|confirmar)\b/.test(n) || ICX_QUEJA.test(n)) return null;
    const cats = lcCategorias(vendibles);
    if (!cats.length) return null;
    const palabras = n.split(' ').filter((w) => w !== '');
    // La intención de catálogo se evalúa ANTES de guardar un dato de entrega. Una sola palabra que responde a un dato que el código acaba de pedir (nombre, ciudad…) no es una consulta de catálogo,
    // SALVO que sea una palabra que pide VER lo que se vende («catálogo», «carta», «productos», «todo», «lista»…): esa nunca se guarda como nombre ni como ciudad; el pedido de datos sigue pendiente.
    // La decisión de qué palabra pide ver el catálogo es de la pieza común `icPideListado`, no de una lista propia.
    if (palabras.length <= 1 && ficha && Array.isArray(ficha.pide) && ficha.pide.length > 0 && !palabras.some((w) => ICX_OBJETO.has(w))) return icPideListado(crudo) ? { vista: 'categorias', cats: [], faltan: [], continuar: false, resto: '' } : null;
    // Con un dato de entrega PENDIENTE, un mensaje de 2 o más palabras que contiene una palabra de catálogo («María Carta», «me llamo María Carta») es el DATO, no una consulta:
    // la intención de catálogo vale solo si el mensaje ENTERO es un pedido de catálogo (una frase cerrada). Fuera de un dato pendiente no cambia nada.
    if (palabras.length >= 2 && ficha && Array.isArray(ficha.pide) && ficha.pide.length > 0 && palabras.some((w) => ICX_OBJETO.has(w)) && !ICX_FRASE_CERRADA.test(n)) return null;
    const sig = palabras.filter((w) => !ICX_RELLENO.has(w) && !ICX_OBJETO.has(w));
    const catsDe = (ws) => cats.filter((ct) => ws.some((w) => coincide(sin, w, palabrasDe(ct.nombre))));
    const slug = (ct) => ct.id.slice(4);
    const ultima = ficha && ficha.lista && typeof ficha.lista.cat === 'string' ? ficha.lista.cat : '';
    // Sin nada que nombre una categoría: «los demás», «¿y otros?» siguen la última lista.
    if (!sig.length && ICX_CONTINUA.test(n) && ultima !== '' && cats.some((ct) => slug(ct) === ultima)) return { vista: 'categoria', cats: [ultima], faltan: [], continuar: true, resto: '' };
    const hayObjeto = palabras.some((w) => ICX_OBJETO.has(w)) || /\b(?:que|q|ke) (?:tienen|tiene|venden|vende|ofrecen|manejan|hay)\b/.test(n);
    if (!sig.length) {
      // Sin palabras de objeto propias, la pieza común decide si el mensaje pide VER lo que se vende (`icPideListado`: «¿qué cosas manejan?», «listado»; con sus guardas de cierre y pago).
      if (!hayObjeto) return icPideListado(crudo) ? { vista: 'categorias', cats: [], faltan: [], continuar: false, resto: '' } : null;
      // «quiero todo», «dame todo» es un PEDIDO (comprar todo), no «mostrar el catálogo»: solo cuentan las palabras que piden ver (lista, catálogo, carta, link…).
      if (ICX_ORDEN.test(n) && !ICX_QUIERO_VER.test(n) && !/\b(?:lista|listas|listado|catalogos?|carta|link|enlace|pagina|sitio|web)\b/.test(n)) return null;
      return { vista: ICX_PIDE_ENLACE.test(n) && !ICX_PIDE_LISTA.test(n) ? 'enlace' : 'categorias', cats: [], faltan: [], continuar: false, resto: '' };
    }
    const ordena = ICX_ORDEN.test(n) && !ICX_QUIERO_VER.test(n);
    if (ordena) {
      // Un pedido CON una cláusula de lista: el modelo sigue con el pedido y el código adjunta la lista en el mismo mensaje.
      const m = ICX_CLAUSULA_LISTA.exec(crudo);
      if (!m) return null;
      const clausula = norm(m[0]).split(' ').filter((w) => !ICX_RELLENO.has(w) && !ICX_OBJETO.has(w));
      const pedidas = catsDe(clausula);
      const resto = (crudo.slice(0, m.index) + ' ' + crudo.slice(m.index + m[0].length)).replace(/\s+/g, ' ').replace(/[\s,;y]+$/i, '').trim();
      if (!pedidas.length || norm(resto) === '') return null;
      return { vista: 'categoria', cats: pedidas.map(slug), faltan: [], continuar: false, resto: resto };
    }
    const halladas = catsDe(sig);
    const pregunta = ICX_PREGUNTA.test(n);
    if (halladas.length) {
      if (!(pregunta || hayObjeto || sig.length <= 3 || variosTramos)) return null;
      // «bicis y teles»: cada tramo sin categoría ni pieza se dice («No tenemos bicis»).
      const faltan = [];
      const tramos = crudo.split(/,|;|\.|\n|\s[yeou]\s/i).map((x) => norm(x)).filter((x) => x !== '');
      if (tramos.length >= 2) {
        for (const tr of tramos) {
          const ws = tr.split(' ').filter((w) => !ICX_RELLENO.has(w) && !ICX_OBJETO.has(w));
          if (ws.length >= 1 && ws.length <= 2 && catsDe(ws).length === 0 && !ws.some((w) => ICX_NO_PIEZA.has(w)) && !(d.puntuar(ws.join(' '), vendibles) || []).length) faltan.push(citar(ws));
        }
      }
      const seguir = ultima !== '' && halladas.some((ct) => slug(ct) === ultima) && ICX_CONTINUA.test(n);
      return { vista: 'categoria', cats: halladas.map(slug), faltan: faltan, continuar: seguir, resto: '' };
    }
    // Ninguna categoría: «¿tienen bicicletas?» (algo que no figura). Si coincide con una pieza concreta del catálogo, sigue como siempre (lo atiende el modelo con las coincidencias).
    if (hayObjeto && ICX_PIDE_ENLACE.test(n)) return { vista: 'enlace', cats: [], faltan: [], continuar: false, resto: '' };
    // Una consulta («¿tienen / venden / hay…?», «quiero saber si venden…») por una pieza que NO existe la resuelve el CÓDIGO contra el catálogo, con o sin pedido en curso, de cualquier largo razonable (hasta 4 palabras que nombran la pieza):
    // sale la pieza común «"X" no figura…» con las categorías y el botón; nunca el texto del modelo. Si coincide con una pieza concreta del catálogo, sigue como siempre.
    if (pregunta && sig.length >= 1 && sig.length <= 4 && !sig.some((w) => ICX_NO_PIEZA.has(w)) && !(d.puntuar(sig.join(' '), vendibles) || []).length) {
      // Si lo pedido es una pieza que el catálogo SÍ tiene pero hoy no se vende (stock 0 o no disponible), se dice «agotado» con su nombre del catálogo; «no figura» queda SOLO para lo que no existe.
      const agotado = d.agotadoNombrado(sig, agotados);
      return { vista: 'sin_pieza', cats: [], faltan: agotado === '' ? [citar(sig)] : [], agotado: agotado, continuar: false, resto: '' };
    }
    return null;
  }

  // LA RED DE «no figura»: lo que el cliente consultó y no figura, para el texto cuando el modelo (con pedido en curso) negó una existencia. Lo nombrado se cita como lo escribió el cliente (hasta 4 palabras);
  // [] si coincide con una categoría o pieza del catálogo, si nombra algo que no es una pieza (envío, pago…) o si no queda nada que citar.
  function faltanDe(texto, vendibles) {
    const sin = leerSinonimos();
    const crudo = String(texto === undefined || texto === null ? '' : texto);
    if (d.rolHumano(norm(crudo))) return [];
    const sig = norm(crudo).split(' ').filter((w) => w !== '' && !ICX_RELLENO.has(w) && !ICX_OBJETO.has(w));
    if (!sig.length || sig.length > 4 || sig.some((w) => ICX_NO_PIEZA.has(w))) return [];
    // Las categorías salen del área de cada pieza (esta función corre también en nodos que no cargan las piezas de listas).
    const nombres = Array.from(new Set((Array.isArray(vendibles) ? vendibles : []).map((v) => String((v && (v.cat || v.area)) || '').split('·')[0].trim()).filter((x) => x !== '')));
    if (nombres.some((nm) => sig.some((w) => coincide(sin, w, palabrasDe(nm))))) return [];
    if ((d.puntuar(sig.join(' '), vendibles) || []).length) return [];
    const originales = originalesDe(crudo);
    return [sig.map((w) => originales[w] || w).join(' ')];
  }

  // ¿El cliente pide el catálogo («¿qué venden?», «catálogo»)? Es avance y nunca deriva. Decide la regla externa sobre el texto normalizado.
  function pideCatalogo(textoCliente) { return icxPideCatalogoConOpciones(norm(textoCliente), { externa: true }); }

  return { intencion, faltanDe, pideCatalogo, textoCategorias, preguntaFija };
}
