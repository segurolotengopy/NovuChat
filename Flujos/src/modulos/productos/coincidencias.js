// =============================================================================
// MÓDULO PRODUCTOS · COINCIDENCIAS (prefijo `cz`): las piezas del catálogo que el cliente nombra
// =============================================================================
// Contrato de la fábrica `czCrear(d)` y porqué de cada regla: `coincidencias.md` (fuera del código: cada byte de aquí viaja en seis nodos).
const CZ_FUERA = new Set(['quiero', 'tienen', 'tiene', 'tienes', 'cuanto', 'cuesta', 'precio', 'para', 'con', 'los', 'las', 'del', 'que', 'por', 'hola', 'buenas', 'buenos', 'dias', 'tardes', 'noches', 'favor', 'gracias', 'como', 'cual', 'cuales', 'hay', 'esta', 'este', 'esto', 'eso', 'ese', 'sus', 'mis', 'necesito', 'busco', 'sale', 'valor', 'costo', 'comprar', 'deseo', 'quisiera', 'puedo', 'ver', 'mas', 'muy', 'son', 'ser', 'pedir', 'venden', 'vende', 'info', 'informacion']);
const CZ_CANT_PALABRAS = '(?:un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|par|docena|media docena|\\d+)';
const CZ_ASIENTO_COMPLETO = new RegExp('^(?:(?:que )?(?:si|sii|ok|okay|okey|dale|claro|bueno|listo|vale|perfecto)(?: |$))?(?:(?:esa|ese|eso|esas|esos|esa misma|ese mismo|la quiero|lo quiero|las quiero|los quiero|la llevo|lo llevo|me la llevo|me lo llevo|la compro|lo compro|me interesa|por favor|quiero esa|quiero ese|quiero ' + CZ_CANT_PALABRAS + '|' + CZ_CANT_PALABRAS + '|(?:deme|dame|denme|ponme|pon) ' + CZ_CANT_PALABRAS + ')(?: |$))*$');
const CZ_CANTIDADES = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5 };
const CZ_PULGADAS = /(?:^|[^\d.,])(\d{2,3})\s*(?:"|''|”|″|“|pulgadas?\b|pulg\b|plg\b|inch(?:es)?\b)/gi;
const CZ_OTRA_UNIDAD = /^(?:btu|kg|kgs|kilos?|kilogramos?|gr|gramos?|km|kms|kilometros?|cuadras?|toneladas?|w|watts?|l|lt|lts|litros?|ml|cc|cm|mm|m|metros?|hp|v|voltios?|a|hz|gb|tb|mah|mil|000|x|por|unidades?|piezas?|meses|anos?|dias?|horas?|bs|ars|pesos?|dolares?|usd)$/;
const CZ_PESO_O_DISTANCIA = /\b(\d+) (?:(kg|kgs|kilos?|kilogramos?)|gr|gramos?|km|kms|kilometros?|cuadras?|toneladas?)\b/g;
// Si el catálogo trae una pieza de esos kilos («lavadora de 9 kg»), el texto queda como lo escribió el cliente.
function czSinMedidas(norma, nombres) { return norma.replace(CZ_PESO_O_DISTANCIA, (m, n, kg) => (kg ? n + (new RegExp('\\b' + n + ' ?kg\\b').test(nombres) ? ' kg' : 'kg') : ' ')).replace(/\s+/g, ' ').trim(); }
function czPulgadas(t) { const s = new Set(); for (const m of String(t === undefined || t === null ? '' : t).matchAll(CZ_PULGADAS)) s.add(Number(m[1])); return s; }
function czPulgadasPedidas(texto, lista, norma) {
  const pedidas = czPulgadas(texto);
  const delCatalogo = new Set();
  for (const v of lista) for (const x of czPulgadas(v && v.nombre)) delCatalogo.add(x);
  // El número suelto cuenta solo si no lleva OTRA unidad detrás («aire de 18 BTU» habla de BTU, no de pulgadas).
  const ws = norma.split(' ');
  ws.forEach((w, i) => { if (/^\d{2,3}$/.test(w) && delCatalogo.has(Number(w)) && !CZ_OTRA_UNIDAD.test(ws[i + 1] || '')) pedidas.add(Number(w)); });
  return pedidas;
}
function czTamanoCompatible(v, pedidas) {
  if (pedidas.size === 0) return true;
  const tiene = czPulgadas(v && v.nombre);
  return tiene.size === 0 || [...tiene].some((x) => pedidas.has(x));
}

const CZ_CODIGO = /^(?=.*[a-zñ])(?=.*\d)[a-z0-9ñ]+$/;
const CZ_NO_ES_CODIGO = /^(?:\d+(?:[a-z]|x|pulg|pulgadas?|plg|in|inch|btu|btuh|kgs?|kilos?|grs?|lts?|litros?|ml|cc|cm|mm|mts?|metros?|volts?|voltios?|watts?|hz|gb|tb|db|mah|hp|hs|am|pm|ra|ro|do|da|to|ta|er|ero|era|vo|va|bs|ars|usd|mil|und?|uds?|unid|unidades)|x\d+|\d+x\d+[a-z]{0,3}|[248]k|(?:720|1080|2160)[pi]|[345]g|mp[34]|co2|(?:hdmi|usb)\d+|\d+(?:hdmi|usb)|(?:km|uv|mz|mza|nro|no|dpto|depto|int|piso|tv|tele|de|d)\d+[a-z]?)$/;

function czCrear(d) {
  if (d === null || typeof d !== 'object' || typeof d.norm !== 'function' || typeof d.frase !== 'function' || typeof d.monto !== 'function') throw new Error('czCrear: faltan las dependencias { norm, frase, monto }');
  const norm = d.norm;
  // Con `usted === false` el trato es de tú; con cualquier otro valor (también `undefined`) el trato de usted, como siempre.
  const frase = (clave, usted, valores) => d.frase(clave + (usted === false ? 'Tu' : 'Usted'), valores === undefined ? {} : valores);

  function puntuar(texto, vendibles, sinTope) {
    const entera = norm(texto).replace(/\b(?:buenos|bs) aires\b/g, ' ').replace(/\s+/g, ' ').trim(), norma = czSinMedidas(entera, (Array.isArray(vendibles) ? vendibles : []).map((v) => norm(String((v && v.nombre) || ''))).join(' | '));   // «Buenos Aires» es un lugar, no un aire acondicionado
    // «9 kg» y «18 BTU» se leen también pegados («9kg», «18btu»), como están en los nombres del catálogo.
    const juntas = norma.replace(/(\d+) (kg|btu|litros|lts|l|pulgadas|w)\b/g, '$1$2');
    const pal = [...new Set(norma.split(' ').concat(juntas === norma ? [] : juntas.split(' ')))].filter((w) => (w.length >= 3 || /\d/.test(w)) && !CZ_FUERA.has(w));
    const lista = Array.isArray(vendibles) ? vendibles : [];
    if (!pal.length || !lista.length) return null;
    const pulgadas = czPulgadasPedidas(texto, lista, entera);
    return lista.filter((v) => czTamanoCompatible(v, pulgadas)).map((v) => {
      const n = ' ' + norm(v.nombre + ' ' + (v.area || '')) + ' ';
      const unidos = n.replace(/(\d+) (kg|btu|litros|lts|l|pulgadas|w)\b/g, '$1$2');
      let p = 0;
      const m = [];
      const palabrasCat = n.split(' ').filter((x) => x !== '');
      for (const w of pal) {
        if (n.includes(' ' + w + ' ') || unidos.includes(' ' + w + ' ') || (w.length >= 5 && n.includes(' ' + w.replace(/s$/, '')))) { p += /\d/.test(w) ? 2 : 1; m.push(w); }
        // La errata o la fonética (palabra común tolerante) puntúa MENOS que la coincidencia exacta: la exacta manda.
        else if (!/\d/.test(w) && palabrasCat.some((pc) => ptCasiIgual(w, pc))) { p += 0.5; m.push(w); }
      }
      return { v: v, p: p, m: m.join(' ') };
    }).filter((x) => x.p > 0).sort((a, b) => b.p - a.p).slice(0, sinTope === true ? 1000 : 6);
  }

  function nombradas(texto, vendibles) {
    const lista = Array.isArray(vendibles) ? vendibles : [];
    const exactas = (puntuar(texto, lista, true) || []).filter((x) => x.p >= 1).map((x) => x.v.id);
    if (exactas.length > 0) return { ids: exactas, ambiguas: false, candidatas: [] };
    const tolerantes = lista.filter((v) => ptNombra(texto, v.nombre)).map((v) => v.id);
    if (tolerantes.length === 1) return { ids: tolerantes, ambiguas: false, candidatas: [] };
    return { ids: [], ambiguas: tolerantes.length > 1, candidatas: tolerantes };
  }

  function ajenasA(texto, vendibles) {
    const lista = (Array.isArray(vendibles) ? vendibles : []).filter(Boolean);
    const enCatalogo = ' ' + lista.map((v) => norm([v.nombre, v.area, v.descripcion].filter((t) => typeof t === 'string').join(' '))).join(' ') + ' ';
    const palabrasVivas = new Set(enCatalogo.split(' '));
    const junto = lista.map((v) => norm(v.nombre || '').split(' ').join('')).join(' ');   // «flip7», «tcl55»
    const n = ' ' + norm(texto) + ' ', palabras = n.split(' ').filter((w) => w !== '');
    const halladas = new Set();
    for (const marca of (typeof d.marcas === 'function' ? d.marcas() || [] : [])) {
      const m = norm(marca);
      if (m === '' || enCatalogo.includes(' ' + m + ' ')) continue;
      if (n.includes(' ' + m + ' ') || (m.length >= 6 && !m.includes(' ') && palabras.some((w) => !palabrasVivas.has(w) && ptCasiIgual(w, m)))) halladas.add(m);
    }
    for (const w of palabras) if (CZ_CODIGO.test(w) && !CZ_NO_ES_CODIGO.test(w) && !palabrasVivas.has(w) && !junto.includes(w)) halladas.add(w);
    return [...halladas];
  }
  // La marca de una pieza: la primera palabra de su nombre después del tipo («Televisor TCL 55"» → «tcl»).
  function marcaDe(v) {
    const area = norm((v && v.area) || '').split(' ').map((w) => w.replace(/(?:es|s)$/, ''));
    return norm((v && v.nombre) || '').split(' ').find((w, i) => i > 0 && !area.includes(w.replace(/(?:es|s)$/, ''))) || '';
  }
  function cubre(texto, vendibles, id) {
    const lista = Array.isArray(vendibles) ? vendibles : [];
    if (!ajenasA(texto, lista).length) return true;
    const limpio = String(texto).split(/\s+y\s+|[,;+\n](?!\d)/).filter((t) => !ajenasA(t, lista).length).join(' ');
    const marca = marcaDe(lista.find((v) => v && v.id === id));
    return marca !== '' && (' ' + norm(limpio) + ' ').includes(' ' + marca + ' ') && nombradas(limpio, lista).ids.includes(id);
  }

  function lineasQueNombra(texto, vendibles, lineas) {
    const lista = Array.isArray(vendibles) ? vendibles : [], n = ' ' + norm(texto) + ' ';
    return lineas.filter((l) => { if (cubre(texto, lista, l.id)) return true; const marca = marcaDe(lista.find((v) => v && v.id === l.id)); return marca !== '' && n.includes(' ' + marca + ' '); });
  }

  function fijarPieza(textoCliente, lineasAntes, lineasNuevas, vendibles, usted) {
    const p = puntuar(textoCliente, vendibles);
    const yaEstaba = new Set((Array.isArray(lineasAntes) ? lineasAntes : []).map((l) => l.id));
    // Antes que nada: una línea NUEVA no entra si el mensaje nombra algo que esa pieza no es (lo de las otras líneas del turno o del pedido sí cuenta).
    const ajena = lineasNuevas.filter((l) => !yaEstaba.has(l.id) && !cubre(textoCliente, vendibles, l.id));
    const propias = lineasNuevas.filter((l) => !ajena.includes(l));
    // Frenada por algo ajeno: se muestran las opciones (con una sola basta).
    const opciones = () => textoDeCoincidencias(textoCliente, vendibles, ajena.length ? 1 : undefined, usted);
    if (!p || !p.length) return ajena.length ? { lineas: propias, ambiguo: false, quitada: true, texto: '' } : { lineas: lineasNuevas, ambiguo: false, texto: '' };
    const comparten = (a, b) => a.m.split(' ').some((w) => b.m.split(' ').includes(w));
    const veredicto = new Map();
    for (const x of p) {
      const pares = p.filter((y) => comparten(x, y));
      const tope = Math.max(...pares.map((y) => y.p));
      const empate = pares.filter((y) => y.p === tope);
      const ambiguo = empate.length >= 2 && empate.every((y) => y.m === empate[0].m);
      veredicto.set(x.v.id, x.p === tope && !ambiguo ? 'si' : ambiguo && x.p === tope ? 'ambigua' : 'no');
    }
    const habia = new Set((Array.isArray(lineasAntes) ? lineasAntes : []).map((l) => l.id));
    // «la más barata»: entre piezas empatadas con las mismas palabras, la de menor precio (el precio sale del catálogo).
    if (/\bmas (?:barat[oa]s?|economic[oa]s?)\b/.test(norm(textoCliente))) {
      const ambig = p.filter((x) => veredicto.get(x.v.id) === 'ambigua');
      if (ambig.length) { ambig.sort((a, b) => a.v.precioCentavos - b.v.precioCentavos); veredicto.set(ambig[0].v.id, 'si'); for (const x of ambig.slice(1)) veredicto.set(x.v.id, 'no'); }
    }
    // «el normal», «el común», «sin inverter»: entre piezas empatadas con las mismas palabras, el cliente pide la básica (la de nombre más corto).
    if (/\b(normal|comun|basico|basica|estandar|simple|sin inverter)\b/.test(norm(textoCliente))) {
      const ambig = p.filter((x) => veredicto.get(x.v.id) === 'ambigua');
      if (ambig.length) { ambig.sort((a, b) => a.v.nombre.length - b.v.nombre.length); veredicto.set(ambig[0].v.id, 'si'); for (const x of ambig.slice(1)) veredicto.set(x.v.id, 'no'); }
    }
    const lineas = propias.filter((l) => habia.has(l.id) || veredicto.get(l.id) === 'si');
    const quitada = lineas.length < lineasNuevas.length;
    const ambiguo = [...veredicto.values()].includes('ambigua');
    return { lineas: lineas, ambiguo: ambiguo, quitada: quitada, texto: quitada ? opciones() : '' };
  }

  function agregarPorOrden(textoCliente, vendibles) {
    const n = norm(textoCliente);
    if (!/\b(agrega|agregue|agregame|agregueme|agregar|anade|anada|anademe|suma|sume|sumale|incluye|incluya|ponga|pon)\b/.test(n)) return [];
    const p = puntuar(textoCliente, vendibles);
    if (!p || !p.length) return [];
    const tope = p[0].p;
    const empate = p.filter((x) => x.p === tope);
    if (empate.length !== 1 || !cubre(textoCliente, vendibles, empate[0].v.id)) return [];
    const w = Object.keys(CZ_CANTIDADES).find((k) => new RegExp('\\b' + k + '\\b').test(n));
    return [{ id: empate[0].v.id, cantidad: w ? CZ_CANTIDADES[w] : 1, detalle: '' }];
  }

  function asiente(textoCliente) {
    const crudo = String(textoCliente || '');
    const n = norm(crudo);
    if (n === '' || /[?¿]/.test(crudo)) return false;
    // Un asentimiento real es corto: el tope de largo corta de raíz cualquier texto hecho para atascar la expresión (ReDoS).
    if (n.length > 60) return false;
    return CZ_ASIENTO_COMPLETO.test(n);
  }

  // Tras «¿Cuál de ellas?»: «la primera», «segunda»… por lista cerrada de MENSAJE COMPLETO. Devuelve el índice o -1.
  function ordinalDe(textoCliente) {
    const m = /^(?:la |el |las |los )?(?:(primera|primero|1ra|1ro)|(segunda|segundo|2da|2do)|(tercera|tercero|3ra|3ro)|(cuarta|cuarto|4ta|4to))$/.exec(norm(textoCliente));
    return m ? (m[1] ? 0 : m[2] ? 1 : m[3] ? 2 : 3) : -1;
  }

  function preguntaCual(c) {
    return d.frase(c && c.base && c.base.tratamiento === 'usted' ? 'preguntaCualUsted' : 'preguntaCualTu', {});
  }

  function idsCoincidencias(texto, vendibles) { return (puntuar(texto, vendibles) || []).map((x) => x.v.id); }

  // Lo que se le muestra al modelo: «ninguna» sin coincidencia, o `id|nombre; …`. Los textos entre paréntesis son instrucciones para el modelo, no para el cliente.
  function coincidencias(texto, vendibles) {
    const lista = Array.isArray(vendibles) ? vendibles : [];
    const p = puntuar(texto, vendibles);
    if (p === null || !lista.length) return 'ninguna';
    if (!p.length) return 'ninguna (el catálogo no tiene lo que nombra: dilo y ofrece lo que sí figura)';
    return p.map((x) => x.v.id + '|' + x.v.nombre).join('; ');
  }

  // Las coincidencias que el código muestra: solo las de mayor puntaje (las que de verdad coinciden con lo que dijo): «de 18 BTU» ofrece las de 18, no la de 12.
  function seleccion(texto, vendibles) {
    const todas = puntuar(texto, vendibles) || [];
    return { todas: todas, p: todas.filter((x) => x.p === (todas[0] ? todas[0].p : 0)) };
  }

  const NC_UNIDADES = /^(?:pulgadas?|hz|btu|fg|uhd|fhd|hd|led|qled|oled|kg|gr|litros?|lts?|puertas?|watts?|rms|gb|tb|mah|cm|mm|mts?|metros?)$/;
  function ncPalabras(x) {
    const pal = norm(x).split(' ').filter((w) => w !== '');
    let c = '';
    const bordes = new Set([0]);
    for (const w of pal) { c += w; bordes.add(c.length); }
    return { pal: pal, c: c, bordes: bordes };
  }
  function ncEn(t, clave) {
    let i = t.c.indexOf(clave);
    while (i >= 0 && !(t.bordes.has(i) && t.bordes.has(i + clave.length))) i = t.c.indexOf(clave, i + 1);
    return i;
  }
  function nombradasCompletas(texto, vendibles) {
    const lista = Array.isArray(vendibles) ? vendibles : [];
    const t = ncPalabras(texto);
    const nombres = lista.map((v) => ncPalabras(v && v.nombre));
    const halladas = [];
    lista.forEach((v, k) => {
      const pal = nombres[k].pal;
      const claves = [pal.join('')];
      for (let s = 1; s <= pal.length - 2; s++) {
        const cola = pal.slice(s);
        if (cola.some((w) => /\d/.test(w)) && cola.some((w) => /^[a-zñ]{3,}$/.test(w) && !NC_UNIDADES.test(w))) claves.push(cola.join(''));
      }
      const validas = claves.filter((cl, i) => cl.length >= 4 && (i === 0 || nombres.every((o, j) => j === k || ncEn(o, cl) < 0)));
      const pos = validas.map((cl) => ncEn(t, cl)).filter((i) => i >= 0);
      if (pos.length) halladas.push({ id: v.id, i: Math.min(...pos) });
    });
    return halladas.sort((a, b) => a.i - b.i).slice(0, 4).map((x) => x.id);
  }

  // Los ids de las piezas que el código OFRECE (hasta cuatro) para que el «sí» del cliente siguiente las nombre.
  function idsOfrecidos(texto, vendibles) { return seleccion(texto, vendibles).p.slice(0, 4).map((x) => x.v.id); }

  function textoDeCoincidencias(texto, vendibles, minimo, usted) {
    const { todas, p } = seleccion(texto, vendibles);
    if (p.length < (minimo || 2)) return '';
    const moneda = (v) => (v.moneda === 'ARS' ? 'ARS' : 'BOB');
    const hayMas = todas.length > Math.min(p.length, 4);
    const remision = hayMas ? ' ' + frase('coincidenciasMas', usted) : '';
    const pregunta = ' ' + (p.length === 1 && !hayMas ? frase('coincidenciasUna', usted) : frase('coincidenciasVarias', usted));
    const conPrecio = p.slice(0, 4).filter((x) => Number.isSafeInteger(x.v.precioCentavos) && x.v.precioCentavos > 0);
    if (conPrecio.length === 0) return '';
    if (conPrecio.length < 2) return d.frase('coincidenciasTenemosUna', { PIEZAS: conPrecio.map((x) => d.frase('coincidenciasPiezaUna', { NOMBRE: x.v.nombre, MONTO: d.monto(x.v.precioCentavos, moneda(x.v)) })).join(', ') }) + remision + pregunta;
    return d.frase('coincidenciasTenemosVarias', { LINEAS: conPrecio.map((x) => d.frase('coincidenciasVineta', { NOMBRE: x.v.nombre, MONTO: d.monto(x.v.precioCentavos, moneda(x.v)) })).join('\n'), CIERRE: (remision + pregunta).trim() });
  }

  const CZ_CANTIDAD_SOLA = new RegExp('^(?:(?:si|ok|dale|bueno|listo|perfecto) )?(?:(?:yo )?(?:quiero|quisiera|queria|necesito|dame|deme|denme|mandame|enviame|anotame|ponme|pongame|llevo|compro|me llevo|me das|me da|me mandas|me envias) )?(?:(?:comprar|llevar|pedir|encargar) )?' + CZ_CANT_PALABRAS + '(?: (?:unidad|unidades|pieza|piezas|equipo|equipos))?(?: (?:por favor|porfa|nomas|nada mas|gracias))?$');
  function cantidadSinPieza(textoCliente) {
    const crudo = String(textoCliente || '');
    const n = norm(crudo);
    if (n === '' || /[?¿]/.test(crudo) || n.length > 60) return false;
    return CZ_CANTIDAD_SOLA.test(n);
  }

  function textoCualDeLas(ids, vendibles, usted) {
    const lista = Array.isArray(vendibles) ? vendibles : [];
    const piezas = (Array.isArray(ids) ? ids : []).map((id) => lista.find((v) => v && v.id === id)).filter((v) => v && Number.isSafeInteger(v.precioCentavos) && v.precioCentavos > 0).slice(0, 4);
    if (piezas.length < 2) return '';
    return d.frase('coincidenciasTenemosVarias', { LINEAS: piezas.map((v) => d.frase('coincidenciasVineta', { NOMBRE: v.nombre, MONTO: d.monto(v.precioCentavos, v.moneda === 'ARS' ? 'ARS' : 'BOB') })).join('\n'), CIERRE: frase('coincidenciasVarias', usted) });
  }

  function unicaNombradaEntre(texto, vendibles, ids) {
    const lista = Array.isArray(vendibles) ? vendibles : [];
    const of = [...new Set(Array.isArray(ids) ? ids : [])].map((id) => lista.find((v) => v && v.id === id)).filter((v) => v);
    if (of.length < 2) return '';
    const t = ' ' + norm(texto) + ' ';
    const pal = of.map((v) => norm(v.nombre).split(' ').filter((w) => (w.length >= 3 || /\d/.test(w)) && !CZ_FUERA.has(w)));
    const nombradasAqui = of.filter((v, i) => pal[i].some((w) => !pal.some((o, k) => k !== i && o.includes(w)) && t.includes(' ' + w + ' ')));
    if (nombradasAqui.length !== 1) return '';
    const p = puntuar(texto, lista, true) || [];
    const suya = p.find((x) => x.v.id === nombradasAqui[0].id);
    return suya && p.length > 0 && suya.p === p[0].p && cubre(texto, vendibles, suya.v.id) ? suya.v.id : '';
  }

  function unicaEnContexto(texto, vendibles, ids) {
    const s = seleccion(texto, vendibles);
    if (s.todas.length < 2) return '';   // solo desempata: una pieza que el texto ya identifica sola sigue el camino de siempre
    const suyas = s.p.filter((x) => (Array.isArray(ids) ? ids : []).includes(x.v.id));
    if (suyas.length !== 1) return '';
    const palabras = suyas[0].m.split(' ');
    return s.todas.every((x) => x.m.split(' ').some((w) => palabras.includes(w))) && cubre(texto, vendibles, suyas[0].v.id) ? suyas[0].v.id : '';
  }

  function rubroDe(v) { return norm(String((v && v.area) || '').split(' · ')[0]); }
  function temaDelTurno(texto, vendibles, ofrecidos, anterior) {
    const previo = typeof anterior === 'string' ? anterior : '';
    const lista = Array.isArray(vendibles) ? vendibles : [];
    const unicos = (vs) => [...new Set(vs.map(rubroDe).filter((r) => r !== ''))];
    const singular = norm(texto).replace(/([a-z]{4,}[dlnrz])es\b/g, '$1');   // «televisores», «refrigeradores»: el plural en «-es»
    const dichos = unicos(seleccion(singular, lista).p.filter((x) => x.p >= 1).map((x) => x.v));
    if (previo !== '' && dichos.includes(previo)) return previo;
    if (dichos.length === 1) return dichos[0];
    const de = unicos((Array.isArray(ofrecidos) ? ofrecidos : []).map((id) => lista.find((v) => v.id === id)).filter((v) => v));
    if (de.length === 1) return de[0];
    return dichos.length > 1 || de.length > 1 ? '' : previo;
  }
  function idsDelTema(vendibles, tema) { return typeof tema === 'string' && tema !== '' ? (Array.isArray(vendibles) ? vendibles : []).filter((v) => rubroDe(v) === tema).map((v) => v.id) : []; }

  const CZ_RELLENO = new Set(['', 'el', 'la', 'los', 'las', 'lo', 'un', 'una', 'uno', 'de', 'del', 'ese', 'esa', 'este', 'esta', 'mismo', 'misma', 'modelo', 'si', 'ok', 'bueno', 'dale', 'entonces', 'por', 'favor', 'porfa', 'gracias', 'mejor']);
  function soloLaPieza(texto, nombre) {
    const delNombre = new Set(norm(nombre || '').split(' '));
    return !/[?¿]/.test(String(texto || '')) && norm(texto).split(' ').every((w) => delNombre.has(w) || CZ_RELLENO.has(w));
  }

  const CZ_RECHAZO = /(?:^| )(?:no|ni|tampoco|nunca|jamas|otro|otra|otros|otras)(?: |$)/;
  function rechaza(texto) { return CZ_RECHAZO.test(norm(texto)); }

  function cantidadDe(texto, nombre) {
    const delNombre = new Set(norm(nombre || '').split(' '));
    const n = norm(texto).split(' ').filter((w) => !delNombre.has(w)).join(' ');
    const cifra = /(?:^| )(\d{1,3})(?: |$)/.exec(n);
    if (cifra) return Number(cifra[1]);
    const w = Object.keys(CZ_CANTIDADES).find((k) => new RegExp('\\b' + k + '\\b').test(n));
    return w ? CZ_CANTIDADES[w] : 0;
  }

  function idPorNombreExacto(filas, texto) {
    if (!Array.isArray(filas)) throw new Error('idPorNombreExacto: las filas deben ser una lista [{ id, title }]');
    const n = norm(texto);
    if (n === '') return '';
    const fila = filas.find((p) => norm(p.title) === n);
    return fila ? fila.id : '';
  }

  // El nombre (del catálogo) de la pieza agotada que el cliente nombró, o ''. Vale solo si TODAS las palabras que dijo (de 3 letras o más) coinciden con esa pieza.
  function agotadoNombrado(palabras, agotados) {
    const lista = Array.isArray(agotados) ? agotados : [];
    if (!lista.length) return '';
    const p = puntuar(palabras.join(' '), lista) || [];
    if (!p.length) return '';
    const pedidas = palabras.filter((w) => w.length >= 3).length;
    return pedidas > 0 && p[0].m.split(' ').filter((w) => w !== '').length >= pedidas ? p[0].v.nombre : '';
  }

  return { puntuar, ajenasA, cubre, lineasQueNombra, fijarPieza, agregarPorOrden, nombradas, asiente, ordinalDe, preguntaCual, cantidadSinPieza, textoCualDeLas, unicaNombradaEntre, unicaEnContexto, temaDelTurno, idsDelTema, cantidadDe, soloLaPieza, rechaza, idsCoincidencias, coincidencias, seleccion, idsOfrecidos, nombradasCompletas, textoDeCoincidencias, idPorNombreExacto, agotadoNombrado };
}
