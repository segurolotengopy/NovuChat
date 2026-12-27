// EL DETALLE DE UNA LÍNEA QUE PROPONE EL MODELO (26/12/2026, reclamo de Andres sobre lo que el asistente inventa). El `detalle` es texto libre del modelo, la revisión de respaldo no lo ve y el cliente lo lee junto al producto en el resumen (y va a la ficha y al pedido).
// Se acepta solo si TODAS sus palabras con contenido están en lo que escribió el cliente (este turno o los que el modelo recuerda, nunca lo que dijo el asistente), en el nombre o la descripción de ESE producto o en el detalle que la línea ya tenía; y aun así queda vacío si habla de envío, regalo, rebaja, plazo o garantía: junto al producto se leería como una confirmación.
// Un detalle idéntico al que la línea ya tenía no se toca (así pasan las líneas que arma el código: carrito del sitio, botones y ficha). La línea y la cantidad se conservan siempre.
const DD_VACIAS = new Set('a al con de del e el en la las los o para por que sin u un una unas unos y'.split(' '));
const DD_PROMESA = /\b(?:envi|flete|delivery|gratis|gratuit|sin costo|sin cargo|regal|obsequi|descuent|rebaj|promo|porcent|por ciento|plazo|llega|entreg|demor|manana|hoy\b|horas?\b|dias?\b|garant)/;
// Raíz corta para género y número (talla/talle, negro/negras, azul/azules). Los números y las palabras de hasta tres letras («42», «XL») se comparan exactos.
const ddRaiz = (w) => (w.length < 4 || /\d/.test(w) ? w : w.replace(/s$/, '').replace(/[aeo]$/, ''));
// `recuerdos` = la memoria que ve el modelo (`kxRecientes`): de ella SOLO cuentan los turnos del cliente (`r: 'u'`).
function ddDetallesDichos(lineas, textoCliente, vendibles, antes, recuerdos) {
  const delCliente = [textoCliente].concat((Array.isArray(recuerdos) ? recuerdos : []).filter((h) => h && h.r === 'u').map((h) => h.t));
  if (!Array.isArray(lineas)) return lineas;
  return lineas.map((l) => {
    if (!l || typeof l !== 'object' || typeof l.detalle !== 'string' || l.detalle === '') return l;
    const d = vcNorm(l.detalle);
    const previos = antes.filter((x) => x.id === l.id && x.detalle).map((x) => x.detalle);
    if (d !== '' && previos.some((x) => vcNorm(x) === d)) return l;
    const v = vendibles.find((x) => x.id === l.id) || {};
    const dichas = new Set(vcNorm(delCliente.concat([v.nombre, v.descripcion], previos).join(' ')).split(' ').flatMap((w) => [w, ddRaiz(w)]));
    const palabras = d.split(' ').filter((w) => w !== '' && !DD_VACIAS.has(w));
    const vale = palabras.length > 0 && palabras.every((w) => dichas.has(w) || dichas.has(ddRaiz(w))) && !DD_PROMESA.test(d) && !/[%\p{Extended_Pictographic}]/u.test(l.detalle.normalize('NFKC'));
    return vale ? l : Object.assign({}, l, { detalle: '' });
  });
}
