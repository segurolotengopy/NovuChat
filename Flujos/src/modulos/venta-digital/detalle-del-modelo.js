// EL DETALLE DE UNA LÍNEA QUE PROPONE EL MODELO (26/12/2026, reclamo de Andres sobre lo que el asistente inventa). El `detalle` es texto libre del modelo, la revisión de respaldo no lo ve y el cliente lo lee junto al producto en el resumen (y va a la ficha y al pedido).
// SOLO VARIANTES (botón de Andres, 26/12/2026): lista POSITIVA, no de palabras prohibidas. Cada palabra con contenido es una etiqueta neutra («color», «talla»: sola no basta); un color o matiz, un número con etiqueta o unidad, una talla XS a XXXL o una unidad, DICHOS POR EL CLIENTE
// (este turno, los que el modelo recuerda o el detalle que la línea ya tenía; nunca lo del asistente); o una palabra del NOMBRE de ese producto. La descripción NO cuenta: es texto libre del catálogo («incluida», «envío») y con sus palabras se arma una promesa. El detalle se CORTA en la primera palabra que no vale (saltarla daría vuelta el sentido: «nada de rojo» no es «rojo»);
// si no queda ningún valor, o hay una negación que daría vuelta el sentido, queda vacío. Un detalle idéntico al que la línea ya tenía no se toca (así pasan las líneas que arma el código). La línea y la cantidad se conservan siempre.
const DD_VACIAS = new Set('a al con de del e el en la las los o para por que u un una unas unos y'.split(' '));
const DD_ETIQUETAS = new Set('color talla talle tamano medida numero modelo variante version'.split(' '));
const DD_UNIDADES = new Set('cm m pulgada pulgadas litro litros l kg w btu gb'.split(' '));
const DD_TALLAS = new Set('xs s m l xl xxl xxxl'.split(' '));
// Raíz corta para género y número (talla/talle, negro/negras, azul/azules). Los números y las palabras de hasta tres letras («42», «XL») se comparan exactos.
const ddRaiz = (w) => (w.length < 4 || /\d/.test(w) ? w : w.replace(/s$/, '').replace(/[aeo]$/, ''));
const ddConRaiz = (lista) => new Set(lista.flatMap((w) => [w, ddRaiz(w)]));
const DD_COLORES = ddConRaiz('rojo azul verde negro blanco gris plomo amarillo naranja anaranjado morado violeta lila rosa rosado fucsia guindo bordo celeste turquesa marron cafe beige crema dorado plateado claro oscuro mate brillante'.split(' '));
// `recuerdos` = la memoria que ve el modelo (`kxRecientes`): de ella SOLO cuentan los turnos del cliente (`r: 'u'`).
function ddDetallesDichos(lineas, textoCliente, vendibles, antes, recuerdos) {
  if (!Array.isArray(lineas)) return lineas;
  const delCliente = [textoCliente].concat((Array.isArray(recuerdos) ? recuerdos : []).filter((h) => h && h.r === 'u').map((h) => h.t));
  // «40cm» del cliente cuenta también como «40» y «cm».
  const dichas = ddConRaiz(vcNorm(delCliente.join(' ')).split(' ').flatMap((w) => [w].concat(/^(\d+)([a-z]+)$/.exec(w)?.slice(1) || [])));
  return lineas.map((l) => {
    if (!l || typeof l !== 'object' || typeof l.detalle !== 'string' || l.detalle === '') return l;
    const d = vcNorm(l.detalle);
    if (d !== '' && antes.some((x) => x.id === l.id && x.detalle && vcNorm(x.detalle) === d)) return l;
    const previas = ddConRaiz(antes.filter((x) => x.id === l.id && x.detalle).flatMap((x) => vcNorm(x.detalle).split(' ')));
    const dicha = (w) => [dichas, previas].some((c) => c.has(w) || c.has(ddRaiz(w)));
    const nombre = ddConRaiz(vcNorm((vendibles.find((x) => x.id === l.id) || {}).nombre || '').split(' '));
    const todas = d.split(' ');
    const conMedida = todas.some((w) => DD_ETIQUETAS.has(w) || (DD_UNIDADES.has(w) && dicha(w)));
    const valor = (w) => {
      if (DD_VACIAS.has(w) || DD_ETIQUETAS.has(w)) return false;
      if (nombre.has(w) || nombre.has(ddRaiz(w))) return true;
      const medida = /^(\d+)([a-z]+)$/.exec(w);
      if (medida) return DD_UNIDADES.has(medida[2]) && dicha(medida[1]);
      if (/^\d+$/.test(w)) return conMedida && dicha(w);   // un número suelto (cantidad o precio) no es variante
      return (DD_COLORES.has(w) || DD_COLORES.has(ddRaiz(w)) || DD_TALLAS.has(w)) && dicha(w);
    };
    const vale = (w) => valor(w) || DD_VACIAS.has(w) || DD_ETIQUETAS.has(w) || (DD_UNIDADES.has(w) && dicha(w) && todas.some((n) => /^\d+$/.test(n)));
    const fichas = l.detalle.normalize('NFKC').split(/\s+/).filter((t) => t !== '');
    const corte = fichas.findIndex((t) => /[%$\p{Extended_Pictographic}]/u.test(t) || !vcNorm(t).split(' ').every((w) => w === '' || vale(w)));
    const quedan = corte < 0 ? fichas.slice() : fichas.slice(0, corte);
    const suelta = (t, tambien) => vcNorm(t).split(' ').every((w) => w === '' || DD_VACIAS.has(w) || tambien.has(w));
    while (quedan.length && suelta(quedan[0], DD_VACIAS)) quedan.shift();
    while (quedan.length && suelta(quedan[quedan.length - 1], DD_ETIQUETAS)) quedan.pop();
    const hayValor = quedan.some((t) => vcNorm(t).split(' ').some(valor)) && !todas.some((w) => /^(?:no|ni|menos|excepto|salvo)$/.test(w));
    if (hayValor && quedan.length === fichas.length) return l;
    return Object.assign({}, l, { detalle: hayValor ? quedan.join(' ').replace(/[()\[\]]/g, '').replace(/[\s,;:.\/-]+$/, '') : '' });
  });
}
