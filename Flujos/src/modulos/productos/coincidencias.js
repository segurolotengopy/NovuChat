// =============================================================================
// MÓDULO PRODUCTOS · COINCIDENCIAS (prefijo `cz`): las piezas del catálogo que el cliente nombra
// =============================================================================
// E4, pieza C-1 (16/12/2026): sube desde el código propio de un comercio (sus funciones de coincidencias), SIN cambiar su lógica. Zona: módulo Productos.
// Se pega DETRÁS de `palabra-tolerante.js` (`ptCasiIgual`, `ptNombra`), que esta pieza LLAMA y no copia. Funciones puras: sin `require`, red, reloj ni globales de Node.
//
// Entrada: `vendibles` = [{ id, nombre, area, precioCentavos, moneda }]. El precio sale SOLO de `precioCentavos`; nunca se inventa una pieza ni un precio.
// Lo que lee: nada del tenant por su cuenta. TODO entra por la fábrica `czCrear(d)`:
//   d = { norm, frase, monto }
//   norm(texto)            normaliza (minúsculas, sin tildes ni signos), p. ej. `vcNorm`;
//   frase(clave, valores)  completa la frase `clave` del comercio (`vdFrase`), con marcadores `{CLAVE}`;
//   monto(centavos, moneda) da el monto con su símbolo («Bs 3.450»).
//   sinonimos(), vocabulario() y marcas()  OPCIONALES: los sinónimos del comercio, sus palabras que no nombran pieza y las marcas que no trabaja.
// Frases del comercio que usa (DATO del tenant, par `<clave>Tu` / `<clave>Usted` donde se indica; con `usted === undefined` vale el trato de usted):
//   coincidenciasTenemosUna {PIEZAS}      coincidenciasPiezaUna {NOMBRE} {MONTO}      coincidenciasTenemosVarias {LINEAS} {CIERRE}      coincidenciasVineta {NOMBRE} {MONTO}
//   coincidenciasMas{Tu|Usted}            coincidenciasUna{Tu|Usted}                  coincidenciasVarias{Tu|Usted}                     preguntaCual{Tu|Usted}
// Los léxicos del castellano (palabras de relleno, números, ordinales, asentimientos) se quedan aquí: son del idioma, no de un comercio.
// Cero mensajes por conversación (solo decide texto que otro nodo ya envía). Sin ningún texto ni nombre de cliente.
const CZ_FUERA = new Set(['quiero', 'tienen', 'tiene', 'tienes', 'cuanto', 'cuesta', 'precio', 'para', 'con', 'los', 'las', 'del', 'que', 'por', 'hola', 'buenas', 'buenos', 'dias', 'tardes', 'noches', 'favor', 'gracias', 'como', 'cual', 'cuales', 'hay', 'esta', 'este', 'esto', 'eso', 'ese', 'sus', 'mis', 'necesito', 'busco', 'sale', 'valor', 'costo', 'comprar', 'deseo', 'quisiera', 'puedo', 'ver', 'mas', 'muy', 'son', 'ser', 'pedir', 'venden', 'vende', 'info', 'informacion']);
const CZ_CANT_PALABRAS = '(?:un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|par|docena|media docena|\\d+)';
const CZ_ASIENTO_COMPLETO = new RegExp('^(?:(?:que )?(?:si|sii|ok|okay|okey|dale|claro|bueno|listo|vale|perfecto)(?: |$))?(?:(?:esa|ese|eso|esas|esos|esa misma|ese mismo|la quiero|lo quiero|las quiero|los quiero|la llevo|lo llevo|me la llevo|me lo llevo|la compro|lo compro|me interesa|por favor|quiero esa|quiero ese|quiero ' + CZ_CANT_PALABRAS + '|' + CZ_CANT_PALABRAS + '|(?:deme|dame|denme|ponme|pon) ' + CZ_CANT_PALABRAS + ')(?: |$))*$');
const CZ_CANTIDADES = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5 };
// LAS PULGADAS (calidad del catálogo, orden de Andres del 19/12/2026 «Mientras hay las pruebas sigue mejorando la calidad de las respuestas»): «televisor de 55 pulgadas», «tv 55"», «55 pulg» piden un TAMAÑO.
// Se leen en el texto CRUDO (la normalización borra las comillas): un número de dos o tres cifras pegado a la marca de pulgadas (", '', ”, ″, «pulgadas», «pulg», «plg», «inch»).
const CZ_PULGADAS = /(?:^|[^\d.,])(\d{2,3})\s*(?:"|''|”|″|“|pulgadas?\b|pulg\b|plg\b|inch(?:es)?\b)/gi;
const CZ_OTRA_UNIDAD = /^(?:btu|kg|kgs|kilos?|kilogramos?|gr|gramos?|km|kms|kilometros?|cuadras?|toneladas?|w|watts?|l|lt|lts|litros?|ml|cc|cm|mm|m|metros?|hp|v|voltios?|a|hz|gb|tb|mah|mil|000|x|por|unidades?|piezas?|meses|anos?|dias?|horas?|bs|ars|pesos?|dolares?|usd)$/;
// UNA CIFRA CON UNIDAD DE PESO O DISTANCIA NO NOMBRA UN MODELO (auditoría de la comercial, 23/12/2026: «50 kilos» traía el televisor de 50). Los kilos se leen pegados («9 kg», «9 kilos» → «9kg», como los nombres
// del catálogo); gramos, kilómetros, cuadras y toneladas se quitan.
const CZ_PESO_O_DISTANCIA = /\b(\d+) (?:(kg|kgs|kilos?|kilogramos?)|gr|gramos?|km|kms|kilometros?|cuadras?|toneladas?)\b/g;
// Si el catálogo trae una pieza de esos kilos («lavadora de 9 kg»), el texto queda como lo escribió el cliente.
function czSinMedidas(norma, nombres) { return norma.replace(CZ_PESO_O_DISTANCIA, (m, n, kg) => (kg ? n + (new RegExp('\\b' + n + ' ?kg\\b').test(nombres) ? ' kg' : 'kg') : ' ')).replace(/\s+/g, ' ').trim(); }
function czPulgadas(t) { const s = new Set(); for (const m of String(t === undefined || t === null ? '' : t).matchAll(CZ_PULGADAS)) s.add(Number(m[1])); return s; }
// Las pulgadas que PIDE el cliente: las que escribió con su marca y, además, un número suelto («televisor 55») que es el tamaño en pulgadas de alguna pieza del catálogo. Sin tamaño pedido, conjunto vacío (no se filtra nada).
function czPulgadasPedidas(texto, lista, norma) {
  const pedidas = czPulgadas(texto);
  const delCatalogo = new Set();
  for (const v of lista) for (const x of czPulgadas(v && v.nombre)) delCatalogo.add(x);
  // El número suelto cuenta solo si no lleva OTRA unidad detrás («aire de 18 BTU» habla de BTU, no de pulgadas).
  const ws = norma.split(' ');
  ws.forEach((w, i) => { if (/^\d{2,3}$/.test(w) && delCatalogo.has(Number(w)) && !CZ_OTRA_UNIDAD.test(ws[i + 1] || '')) pedidas.add(Number(w)); });
  return pedidas;
}
// Con un tamaño pedido, una pieza cuyo nombre dice OTRO tamaño en pulgadas no coincide («55 pulgadas» nunca trae el de 32"). Una pieza sin pulgadas en el nombre (un parlante) no se descarta por esto.
function czTamanoCompatible(v, pedidas) {
  if (pedidas.size === 0) return true;
  const tiene = czPulgadas(v && v.nombre);
  return tiene.size === 0 || [...tiene].some((x) => pedidas.has(x));
}

// EL VOCABULARIO COMÚN (30/12/2026, «nunca anotar un producto cuando el mensaje nombra algo que ese producto no es»): las palabras del castellano de un pedido (artículos, verbos de pedir, cortesía,
// cantidades, medidas, adjetivos, envío y pago). Lo que NO está aquí ni en el producto (una marca, un color, una variante) detiene el agregado: se muestran las opciones. Falla a lo seguro y sin lista de marcas.
const CZ_VOCABULARIO = new Set(('a al algo algun alguna alguno ahi aqui asi aun ya y e o u ni de del desde hasta en el la los las lo le les un una unos unas uno me mi mis te tu tus se su sus nos con sin por para sobre entre segun hacia que q ke cual cuales cuanto cuanta cuantos cuantas como donde cuando quien porque pues entonces si sii no ok okay okey dale claro bueno buena buenas buenos listo vale perfecto genial excelente bien muy mas menos tan tanto poco mucho solo solamente nada todo toda todos todas tambien tampoco ademas luego despues antes ahora hoy manana tarde noche dia dias semana mes rato momento este esta esto estos estas ese esa eso esos esas aquel aquella mismo misma otro otra otros otras cada ambos ambas hola ola holi holis hey saludos senor senora senorita sr sra joven amigo amiga estimado estimada don dona gracias favor porfa porfavor porfis disculpa disculpe perdon permiso adios chau quiero quieros quisiera queria quiere queremos necesito necesitamos busco buscaba buscando deseo desearia gustaria interesa interesan interesaria llevo llevar llevare llevarme llevamos compro comprar compraria compramos pido pedir pedido pedidos ordenar orden encargar encargo reservar reserva apartar separar separame separeme agrega agregar agregue agregame agregueme anade anadir anada anademe suma sumar sume sumale sumame incluye incluir incluya pon pone ponga ponme pongame poner dame deme denme da das dan dar doy mandame mandeme mandar manda mandas mande mandan enviame enviar envia envias envie envien anota anotame anote anotar confirmo confirmar confirma cambia cambiar cambio mejor prefiero elijo escojo tomo quedo quedaria voy vamos va ir sea ser es son soy somos fuera seria estan estoy estamos hay habra tiene tienen tienes tenes tendran tendra tener venden vende vender puedo puede pueden puedes podria podrian podrias quisieramos hacer hago haga hace haz seguir sigo ver veo mirar saber decir dime digame pasame pasa pasas pasen quita quitar saca sacar elimina eliminar borra borrar retira retirar anula cancela cancelar pago pagar pagare pagaria pagado recibir recibo recoger recojo retiro retirar buscar paso pasare precio precios costo valor cuesta cuestan sale salen total monto importe plata dinero bs bob boliviano bolivianos ars peso pesos argentino argentinos qr efectivo transferencia deposito tarjeta cuotas factura nit razon nombre celular telefono numero ci carnet documento envio envios entrega entregar domicilio direccion calle avenida av zona barrio esquina casa oficina local tienda sucursal departamento ciudad provincia pais encomienda flota courier delivery producto productos articulo equipo equipos aparato aparatos modelo modelos marca marcas unidad unidades pieza piezas combo oferta ofertas promo promocion catalogo lista opcion opciones tipo tamano medida capacidad color pulgada pulgadas pulg plg inch btu frigorias frigoria litro litros lt lts kilo kilos kg gramos watts watt hz metros metro cm mm mil ciento cien dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte treinta cuarenta cincuenta sesenta setenta ochenta noventa par docena media medio primera primero primer segunda segundo tercera tercero cuarta cuarto ultima ultimo seguro segura envian envio envios mandan dale decidi decidido sirve reservame apartame separame urge jefe jefa amigo amiga living live salio estoy estamos porque lunes martes miercoles jueves viernes sabado domingo demora demoran llegar pero sino aunque igual problema inconveniente garantia regalo yapa caja bolsa envoltura mama papa esposa esposo hijo hija hermano hermana novio novia abuelo abuela familia gratis instalacion instalado instalada incluye incluida incluido evita vez mitad 2x1 llega llegan hacen paga pagan grupo cod codigo subtotal referencial final confirman whatsapp pie talla tallas xs xl xxl xxxl oscuro claro grande grandes grandote chico chica chicos chicas pequeno pequena pequenos pequenas mediano mediana medianos barato barata baratos baratas economico economica economicos caro cara nuevo nueva nuevos nuevas original originales bonito bonita lindo linda buenisimo potente portatil moderno moderna normal comun basico basica estandar simple clasico').split(' '));
// Un color es un detalle del pedido («billetera color rojo»): solo frena cuando la pieza dice en su nombre OTRO color.
const CZ_COLORES = new Set(['rojo', 'roja', 'azul', 'negro', 'negra', 'blanco', 'blanca', 'gris', 'plomo', 'verde', 'amarillo', 'amarilla', 'rosado', 'rosada', 'rosa', 'morado', 'morada', 'celeste', 'cafe', 'marron', 'beige', 'naranja', 'anaranjado', 'dorado', 'dorada', 'plateado', 'plateada', 'vino', 'guindo', 'lila', 'fucsia', 'turquesa']);
// Los rasgos corrientes de un aparato (los demás salen del catálogo vivo), lo que describe sin nombrar, el artículo que abre el grupo del producto y lo que puede ir delante de él.
const CZ_RASGOS = ['smart', 'ultra', 'full', 'hd', '4k', 'led', 'oled', 'inverter', 'no', 'frost', 'tv', 'android', 'bluetooth', 'wifi', 'inalambrico', 'digital', 'automatica', 'automatico'];
// Una sola lista para lo que describe o cierra la frase: ni es una marca ni corta el grupo del producto.
const CZ_DESCRIBE = new Set(['de', 'pulgadas', 'pulg', 'grande', 'grandes', 'chico', 'chica', 'pequeno', 'pequena', 'mediano', 'mediana', 'nuevo', 'nueva', 'linda', 'lindo', 'bonita', 'bonito', 'plana', 'plano', 'linea', 'nomas', 'urgente', 'ya', 'ahora', 'hoy', 'porfa', 'gracias']);
const CZ_ARTICULOS = new Set(['la', 'el', 'una', 'un', 'esa', 'ese', 'esta', 'este', 'las', 'los', 'unas', 'unos']);
const CZ_ABRE = new Set('quiero quisiera queria quiere necesito busco deseo llevo llevar llevare dame deme mandame enviame anotame anota anote reservame reservar separame apartame comprar compro adquirir prefiero elijo escojo tomo por me y o ya pues bueno si ok dale entonces solo nomas tambien'.split(' '));
const CZ_MEDIDA = /^\d+(?:x|k|kg|kgs|gr|btu|l|lt|lts|litros|hz|w|gb|tb|cm|mm|m|v|pulg|pulgadas|plg|ra|ro|da|do|ta|to|bs|mil)?$/;

function czCrear(d) {
  if (d === null || typeof d !== 'object' || typeof d.norm !== 'function' || typeof d.frase !== 'function' || typeof d.monto !== 'function') throw new Error('czCrear: faltan las dependencias { norm, frase, monto }');
  const norm = d.norm;
  // Con `usted === false` el trato es de tú; con cualquier otro valor (también `undefined`) el trato de usted, como siempre.
  const frase = (clave, usted, valores) => d.frase(clave + (usted === false ? 'Tu' : 'Usted'), valores === undefined ? {} : valores);

  // Las piezas del catálogo que el cliente nombra: se buscan en TODO el catálogo (palabras del texto contra las del nombre; las cifras cuentan). Sin coincidencia devuelve null (sin palabras o sin catálogo) o [].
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

  // Las piezas que el texto del cliente nombra, sin el tope de seis (para validar las líneas que propone el modelo). La coincidencia EXACTA manda sobre la tolerante.
  // Si el texto casa SOLO por tolerancia con MÁS DE UNA pieza distinta, no se elige una: `ambiguas`.
  function nombradas(texto, vendibles) {
    const lista = Array.isArray(vendibles) ? vendibles : [];
    const exactas = (puntuar(texto, lista, true) || []).filter((x) => x.p >= 1).map((x) => x.v.id);
    if (exactas.length > 0) return { ids: exactas, ambiguas: false, candidatas: [] };
    const tolerantes = lista.filter((v) => ptNombra(texto, v.nombre)).map((v) => v.id);
    if (tolerantes.length === 1) return { ids: tolerantes, ambiguas: false, candidatas: [] };
    return { ids: [], ambiguas: tolerantes.length > 1, candidatas: tolerantes };
  }

  // MARCA O MODELO QUE LA PIEZA NO ES (30/12/2026). Devuelve las palabras desconocidas que están EN EL GRUPO QUE NOMBRA EL PRODUCTO (tras el tipo, pegadas a la medida, tras el artículo que abre el grupo o
  // tras «marca»/«modelo») y las marcas ajenas DECLARADAS en cualquier lugar. Lo que viene tras «porque», «para», «con», «que», otra puntuación o una pregunta aparte no frena (salvo «que es X» y «de marca X»). `todas`: el catálogo
  // vivo, de cuyos nombres, descripciones y atributos salen los rasgos. `vocabulario`, `sinonimos` y `marcas` son DATOS opcionales del comercio.
  function ajenasA(texto, piezas, todas) {
    const sin = typeof d.sinonimos === 'function' ? d.sinonimos() || {} : {};
    const extra = new Set((typeof d.vocabulario === 'function' ? d.vocabulario() || [] : []).flatMap((x) => norm(x).split(' ')));
    const canon = (w) => (Object.prototype.hasOwnProperty.call(sin, w) ? String(sin[w]) : w);
    const formas = (w) => [w, w.replace(/s$/, ''), w.replace(/es$/, '')].flatMap((f) => [f, canon(f)]);
    const palabras = (x) => norm(x).split(' ').filter((w) => w !== '');
    const tiene = new Set(), tipos = new Set(), rasgos = new Set(CZ_RASGOS), marcasDeNombre = new Set();
    let junto = '';
    for (const v of piezas) {
      if (!v) continue;
      junto += ' ' + norm(v.nombre || '').split(' ').join('');
      for (const x of palabras([v.nombre, v.area, v.descripcion].filter((t) => typeof t === 'string').join(' '))) for (const f of formas(x)) tiene.add(f);
      for (const x of palabras(v.area || '').concat(palabras(v.nombre || '').slice(0, 1))) for (const f of formas(x)) tipos.add(f);
    }
    for (const v of Array.isArray(todas) ? todas : []) {
      if (!v) continue;
      const area = new Set(palabras(v.area || '').flatMap(formas)), nombre = palabras(v.nombre || '');
      const k = nombre.findIndex((w, i) => i > 0 && !formas(w).some((f) => area.has(f)));   // en «Televisor TCL 55"», la marca es la primera palabra después del tipo
      if (k > 0) marcasDeNombre.add(nombre[k]);
      const atributos = v.atributos !== null && typeof v.atributos === 'object' ? Object.values(v.atributos) : [];
      for (const x of nombre.concat(palabras([v.descripcion].concat(atributos).filter((t) => typeof t === 'string').join(' ')))) rasgos.add(x);
    }
    for (const m of marcasDeNombre) rasgos.delete(m);
    const casi = (w, conjunto) => !/\d/.test(w) && [...conjunto].some((x) => ptCasiIgual(w, x));
    const conocida = (w) => {
      if (w.length < 2 || CZ_MEDIDA.test(w) || extra.has(w)) return true;
      if (CZ_COLORES.has(w)) return tiene.has(w) || ![...CZ_COLORES].some((x) => tiene.has(x));
      const f = formas(w);
      return f.some((x) => CZ_VOCABULARIO.has(x) || CZ_DESCRIBE.has(x) || rasgos.has(x) || tiene.has(x)) || (w.length >= 4 && junto.includes(w)) || casi(w, tiene);   // «partybox» por «Party Box»
    };
    const halladas = new Set();
    for (const m of (typeof d.marcas === 'function' ? d.marcas() || [] : [])) {
      const n = norm(m);
      if (n !== '' && (' ' + norm(texto) + ' ').includes(' ' + n + ' ') && !n.split(' ').every((w) => tiene.has(w))) halladas.add(n);
    }
    // Los tramos del mensaje; «6,5» y «3.470» no se parten. Una pregunta aparte no frena si queda otra cosa además de ella.
    const tramos = String(texto).split(/(?<=[?!])|(?=[¿¡])|[.,;:](?!\d)|\n/).map((t) => t.trim()).filter((t) => norm(t) !== '');
    const sinPreguntas = tramos.filter((t) => !/[?¿]/.test(t));
    for (const tramo of sinPreguntas.length ? sinPreguntas : tramos) {
      // «sin X» no nombra X; «soy X» es el cliente; «un llavero de regalo» pide otra cosa de obsequio.
      const limpio = norm(tramo).replace(/\b(?:sin|soy|me llamo|mi nombre es) \S+/g, ' ').replace(/\b[a-z]+ de (?:regalo|yapa)\b/g, ' ');
      // «que es/sea/dice X» y «de marca X» nombran la marca aunque vayan tras «que» o «para».
      for (const m of limpio.matchAll(/\b(?:que (?:es|sea|dice)|de marca) (?:(?:la|el|una|un|de|marca) )*([a-z0-9ñ]+)/g)) if (!conocida(m[1])) halladas.add(m[1]);
      const t = limpio.split(/\b(?:porque|para|con|que)\b/)[0].split(' ').filter((w) => w !== '');
      t.forEach((w, i) => {
        if (conocida(w)) return;
        const tipo = (x) => x !== undefined && (formas(x).some((f) => tipos.has(f)));
        let a = i - 1;   // hacia atrás, por encima de lo que solo describe (rasgos, medidas, «grande», «de 55 pulgadas»)
        while (a >= 0 && !tipo(t[a]) && !CZ_ARTICULOS.has(t[a]) && (rasgos.has(t[a]) || tiene.has(t[a]) || CZ_MEDIDA.test(t[a]) || CZ_DESCRIBE.has(t[a]))) a--;
        const trasTipo = tipo(t[a]) || t[i - 1] === 'marca' || t[i - 1] === 'modelo';
        const abre = (k) => k < 0 || CZ_ABRE.has(t[k]);
        const trasArticulo = a >= 0 && CZ_ARTICULOS.has(t[a]) && abre(a - 1);
        const medida = (x) => x !== undefined && /^\d{2,3}(?:pulg|pulgadas|plg)?$/.test(x);
        const trasMedida = medida(t[i - 1]) || (t[i - 1] === 'pulgadas' && medida(t[i - 2]));
        const antesDeMedida = (medida(t[i + 1]) || (t[i + 1] === 'de' && medida(t[i + 2]))) && (abre(i - 1) || CZ_ARTICULOS.has(t[i - 1]));
        if (trasTipo || trasArticulo || trasMedida || antesDeMedida) halladas.add(w);
      });
    }
    return [...halladas];
  }
  // La pieza `id` se puede anotar por este texto: no nombra una marca o un modelo que ni ella ni las `otras` (las demás líneas del mismo turno o del pedido) sean.
  function cubre(texto, vendibles, id, otras) {
    const lista = Array.isArray(vendibles) ? vendibles : [];
    const ids = new Set([id].concat(Array.isArray(otras) ? otras : []));
    return ajenasA(texto, lista.filter((v) => v && ids.has(v.id)), lista).length === 0;
  }

  // Las líneas de las que se puede decir «ahora puedo anotar N de M»: si el texto nombra otra marca o modelo, solo las que además nombra por la suya (la primera palabra del nombre después del tipo);
  // «4 Chiq de 55» no recorta la pieza que ya estaba en el pedido.
  function lineasQueNombra(texto, vendibles, lineas) {
    const lista = Array.isArray(vendibles) ? vendibles : [], ids = lineas.map((l) => l.id), n = ' ' + norm(texto) + ' ';
    return lineas.filter((l) => {
      if (cubre(texto, lista, l.id, ids)) return true;
      const v = lista.find((x) => x && x.id === l.id) || {}, area = norm(v.area || '').split(' ').map((w) => w.replace(/(?:es|s)$/, ''));
      const marca = norm(v.nombre || '').split(' ').find((w, i) => i > 0 && !area.includes(w.replace(/(?:es|s)$/, '')));
      return marca !== undefined && n.includes(' ' + marca + ' ');
    });
  }

  // La pieza que el cliente pidió, fijada por CÓDIGO: una línea NUEVA solo entra si el cliente la nombró. Si nombró un TIPO que varias piezas comparten, no se agrega ninguna.
  // Devuelve { lineas, ambiguo, quitada?, texto }. Sin coincidencias no toca nada. `usted`: el trato de la lista de coincidencias (`false` = tú; sin dar, usted, como siempre).
  function fijarPieza(textoCliente, lineasAntes, lineasNuevas, vendibles, usted) {
    const p = puntuar(textoCliente, vendibles);
    const yaEstaba = new Set((Array.isArray(lineasAntes) ? lineasAntes : []).map((l) => l.id));
    // Antes que nada: una línea NUEVA no entra si el mensaje nombra algo que esa pieza no es (lo de las otras líneas del turno o del pedido sí cuenta).
    const todos = [...yaEstaba, ...lineasNuevas.map((l) => l.id)];
    const ajena = lineasNuevas.filter((l) => !yaEstaba.has(l.id) && !cubre(textoCliente, vendibles, l.id, todos));
    const propias = lineasNuevas.filter((l) => !ajena.includes(l));
    // Frenada por algo ajeno: se muestran las opciones (con una sola basta).
    const opciones = () => textoDeCoincidencias(textoCliente, vendibles, ajena.length ? 1 : undefined, usted);
    if (!p || !p.length) return ajena.length ? { lineas: propias, ambiguo: false, quitada: true, texto: '' } : { lineas: lineasNuevas, ambiguo: false, texto: '' };
    const comparten = (a, b) => a.m.split(' ').some((w) => b.m.split(' ').includes(w));
    // Una pieza es «la que pidió» si es la de mayor puntaje entre las que comparten palabras con ella y no empata con otra que dice lo mismo (mismas palabras): entonces es ambigua.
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

  // «Agrega también una lavadora de 9 kg»: una ORDEN de agregar con una sola pieza clara (el mayor puntaje sin empate) entra al pedido por código. Solo con el verbo de agregar. Devuelve [] si no hay una pieza clara.
  function agregarPorOrden(textoCliente, vendibles) {
    const n = norm(textoCliente);
    if (!/\b(agrega|agregue|agregame|agregueme|agregar|anade|anada|anademe|suma|sume|sumale|incluye|incluya|ponga|pon)\b/.test(n)) return [];
    const p = puntuar(textoCliente, vendibles);
    if (!p || !p.length) return [];
    const tope = p[0].p;
    const empate = p.filter((x) => x.p === tope);
    if (empate.length !== 1 || !cubre(textoCliente, vendibles, empate[0].v.id, p.map((x) => x.v.id).filter((id) => id !== empate[0].v.id && cubre(textoCliente, vendibles, id, [empate[0].v.id])))) return [];
    const w = Object.keys(CZ_CANTIDADES).find((k) => new RegExp('\\b' + k + '\\b').test(n));
    return [{ id: empate[0].v.id, cantidad: w ? CZ_CANTIDADES[w] : 1, detalle: '' }];
  }

  // El código arma el pedido por sí solo SOLO si el mensaje ENTERO normalizado es un asentimiento de esta gramática cerrada («sí», «ok», «dale», «la quiero», «sí, deme dos»…): nunca por fragmento.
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

  // La pregunta fija por código cuando el código ofreció VARIAS piezas y el «sí» no dice cuál: no se elige una. `c.base.tratamiento === 'usted'` es el trato del comercio; con otro valor, de tú.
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

  // Las piezas que NOMBRA un texto que el cliente LEYÓ (el del asistente), en el orden en que aparecen, hasta cuatro: lo que ese texto ofreció. Nombra una pieza su nombre completo o,
  // sin sus primeras palabras genéricas («Lámpara Marca X 40» → «Marca X 40»), un final de su nombre de dos palabras o más con una cifra y una palabra que no sea una unidad,
  // siempre que ese final no sea también el de OTRA pieza («pulgadas 4K», «144 Hz», «2 puertas» no nombran a nadie). Se compara sin espacios («PartyBox» = «Party Box»), pero
  // empezando y terminando en borde de palabra: una palabra suelta («roble») no nombra una pieza, y «120» no se lee dentro de «1200».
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

  // El texto de las piezas que coinciden, con su precio. Con DOS o más modelos con precio: una viñeta por línea; uno solo va en una oración. Un modelo sin precio no se lista. NUNCA una lista parcial sin decirlo.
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

  // «quiero 1 unidad», «dame 2», «me llevo uno», «necesito dos piezas»: el mensaje ENTERO es una CANTIDAD (con o sin verbo de pedido) y no nombra ninguna pieza. Gramática cerrada, mensaje completo,
  // tope de largo (sin ReDoS). Un asentimiento sin cantidad («sí», «esa») NO cuenta: sigue la regla de `asiente`. Sirve para no elegir por el cliente cuando se le ofrecieron VARIAS piezas.
  const CZ_CANTIDAD_SOLA = new RegExp('^(?:(?:si|ok|dale|bueno|listo|perfecto) )?(?:(?:yo )?(?:quiero|quisiera|queria|necesito|dame|deme|denme|mandame|enviame|anotame|ponme|pongame|llevo|compro|me llevo|me das|me da|me mandas|me envias) )?(?:(?:comprar|llevar|pedir|encargar) )?' + CZ_CANT_PALABRAS + '(?: (?:unidad|unidades|pieza|piezas|equipo|equipos))?(?: (?:por favor|porfa|nomas|nada mas|gracias))?$');
  function cantidadSinPieza(textoCliente) {
    const crudo = String(textoCliente || '');
    const n = norm(crudo);
    if (n === '' || /[?¿]/.test(crudo) || n.length > 60) return false;
    return CZ_CANTIDAD_SOLA.test(n);
  }

  // Tras ofrecer VARIAS piezas, el cliente da una cantidad o asiente sin decir cuál: el código pregunta cuál, LISTANDO esas piezas con su precio (hasta cuatro, en el orden ofrecido).
  // Mismas frases que las coincidencias (`coincidenciasTenemosVarias`, `coincidenciasVineta`) y, de cierre, `coincidenciasVarias` («¿Cuál te interesa?», concuerda con «modelos»). Con menos de dos piezas con precio devuelve '' (sale la pregunta sola).
  function textoCualDeLas(ids, vendibles, usted) {
    const lista = Array.isArray(vendibles) ? vendibles : [];
    const piezas = (Array.isArray(ids) ? ids : []).map((id) => lista.find((v) => v && v.id === id)).filter((v) => v && Number.isSafeInteger(v.precioCentavos) && v.precioCentavos > 0).slice(0, 4);
    if (piezas.length < 2) return '';
    return d.frase('coincidenciasTenemosVarias', { LINEAS: piezas.map((v) => d.frase('coincidenciasVineta', { NOMBRE: v.nombre, MONTO: d.monto(v.precioCentavos, v.moneda === 'ARS' ? 'ARS' : 'BOB') })).join('\n'), CIERRE: frase('coincidenciasVarias', usted) });
  }

  // Entre VARIAS piezas ofrecidas (`ids`), la ÚNICA que el texto nombra por una palabra que solo ella tiene entre las ofrecidas («el 130» entre PartyBox 130 y 330), siempre que
  // ninguna otra pieza del catálogo coincida MEJOR con el texto («el refrigerador TCL 130» no es el parlante 130). '' si no nombra ninguna, nombra dos o más, o hay menos de dos ofrecidas.
  // Sirve para resolver la respuesta a «¿Cuál te interesa?» primero entre lo ofrecido, y para saber si el cliente había preguntado por UNA sola de las piezas que luego se le ofrecieron.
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
    return suya && p.length > 0 && suya.p === p[0].p && (/[?¿]/.test(String(texto)) || cubre(texto, vendibles, suya.v.id)) ? suya.v.id : '';
  }

  // Entre las piezas que EMPATAN en lo que dice el texto, la ÚNICA de la que se venía hablando (`ids`): lo ofrecido (aunque sea una sola) o las del rubro del tema. '' si ninguna o dos o más, y si el texto
  // además nombra otra cosa (una pieza que no comparte ninguna palabra con ella: «el 130 y la billetera» no es una sola elección).
  function unicaEnContexto(texto, vendibles, ids) {
    const s = seleccion(texto, vendibles);
    if (s.todas.length < 2) return '';   // solo desempata: una pieza que el texto ya identifica sola sigue el camino de siempre
    const suyas = s.p.filter((x) => (Array.isArray(ids) ? ids : []).includes(x.v.id));
    if (suyas.length !== 1) return '';
    const palabras = suyas[0].m.split(' ');
    return s.todas.every((x) => x.m.split(' ').some((w) => palabras.includes(w))) && (/[?¿]/.test(String(texto)) || cubre(texto, vendibles, suyas[0].v.id)) ? suyas[0].v.id : '';
  }

  // EL TEMA de la conversación (decisión de Andres, 23/12/2026: viniendo de parlantes, «quiero el 130» es el parlante aunque haya turnos en medio): el rubro (el área antes de « · ») de lo último de lo que se habló.
  // Si el cliente nombra piezas de OTRO rubro, el tema cambia; si nombra varios sin el de antes, se suelta; si no nombra nada, vale el rubro único de lo ofrecido y, sin eso, el de antes.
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

  // ¿El mensaje ENTERO es solo la pieza, con artículos o cortesías («el 130», «sí, la PartyBox 330 por favor»)? Una respuesta así ELIGE; una pregunta o un comentario no.
  const CZ_RELLENO = new Set(['', 'el', 'la', 'los', 'las', 'lo', 'un', 'una', 'uno', 'de', 'del', 'ese', 'esa', 'este', 'esta', 'mismo', 'misma', 'modelo', 'si', 'ok', 'bueno', 'dale', 'entonces', 'por', 'favor', 'porfa', 'gracias', 'mejor']);
  function soloLaPieza(texto, nombre) {
    const delNombre = new Set(norm(nombre || '').split(' '));
    return !/[?¿]/.test(String(texto || '')) && norm(texto).split(' ').every((w) => delNombre.has(w) || CZ_RELLENO.has(w));
  }

  // ¿El mensaje NIEGA o RECHAZA la pieza o la orden («no quiero el 330», «ese no», «ni el 330», «tampoco», «ya no», «mejor no», «el 330 no, el otro»)? Entonces no elige nada.
  const CZ_RECHAZO = /(?:^| )(?:no|ni|tampoco|nunca|jamas|otro|otra|otros|otras)(?: |$)/;
  function rechaza(texto) { return CZ_RECHAZO.test(norm(texto)); }

  // La cantidad que el texto del cliente dice con una cifra o una palabra («2», «dos»); 0 si no dice ninguna. Las palabras del `nombre` de la pieza no cuentan («el 130» no son 130 unidades).
  function cantidadDe(texto, nombre) {
    const delNombre = new Set(norm(nombre || '').split(' '));
    const n = norm(texto).split(' ').filter((w) => !delNombre.has(w)).join(' ');
    const cifra = /(?:^| )(\d{1,3})(?: |$)/.exec(n);
    if (cifra) return Number(cifra[1]);
    const w = Object.keys(CZ_CANTIDADES).find((k) => new RegExp('\\b' + k + '\\b').test(n));
    return w ? CZ_CANTIDADES[w] : 0;
  }

  // El id de la fila de una lista cuyo título es EXACTAMENTE el texto (sin tildes ni mayúsculas); '' si no hay. `filas` = [{ id, title }]. Un texto que solo CONTIENE el nombre nunca fija nada.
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
