// =============================================================================
// MÓDULO PEDIDOS · ENVÍO (prefijo `pv`): el costo del envío de un pedido de venta digital, el umbral de envío gratis y el horario de las tiendas.
// =============================================================================
// Etapa 5 de la migración de la venta digital (02/12/2026): sube desde el código propio de un comercio. Se INCLUYE en los flujos que lo piden (`construir.mjs`), nunca se copia, DESPUÉS de `cobro.js` (`cbLinea`, `cbEsObjeto`),
// `carrito.js` (`vcMonto`) y `entrega.js`. Funciones PURAS, sin red y SIN textos de ningún comercio: las frases (`envioSinCosto`, `qrSoloPiezas`, `recojoEn`, `recojoEnConHorario`, `ubicacionDeLaTienda`, `politicaEnvioConUmbral`,
// `politicaEnvioSinUmbral` y la intro `envio_a_cotizar`) las pone quien llama. El umbral y el horario son DATOS del comercio (`envioGratisDesdeBs`, `horarioDias`, `horarioApertura`, `horarioCierre`, `horarioTiendas`).
// Opciones: ninguna. El QR cobra SOLO los productos; el envío NUNCA se suma al monto. Cero mensajes por conversación.
// El umbral de gratuidad es DATO del comercio (`envioGratisDesdeBs`, entero en Bs; incluido el umbral). Sin umbral declarado: nunca se promete gratis.
function pvUmbralBs(base) {
  const v = cbEsObjeto(base) ? Number(base.envioGratisDesdeBs) : 0;
  return Number.isSafeInteger(v) && v > 0 ? v : 0;
}
// «Fuera de horario»: fuera de los días y horas de las tiendas (dato del comercio, hora de La Paz, UTC-4 fijo) la confirmación agrega una frase fija. Sin datos válidos: nunca.
// Tercer parámetro OPCIONAL: la clave de la tienda del pedido. Con el dato `horarioCierresPorTienda` («día:ClaveTienda:HH:MM», separados por coma; día 0=domingo … 6=sábado) ese día esa tienda cierra a esa hora en vez de la general;
// una tienda sin entrada, una clave vacía o ausente, o un dato mal formado, y rige el cierre general (la conducta de siempre). Los días y la apertura siguen siendo los generales.
function pvFueraDeHorario(ahoraMs, base, claveTienda) {
  const b = cbEsObjeto(base) ? base : {};
  const porConsola = pvFueraDelDia(ahoraMs, b, claveTienda);
  if (porConsola !== null) return porConsola;
  const dias = String(b.horarioDias === undefined ? '' : b.horarioDias).split(',').map((x) => x.trim()).filter((x) => /^[0-6]$/.test(x)).map(Number);
  const hm = (v) => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(v === undefined ? '' : v).trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const desde = hm(b.horarioApertura); const hasta = hm(b.horarioCierre);
  if (!dias.length || desde === null || hasta === null || hasta <= desde || !Number.isFinite(Number(ahoraMs))) return false;
  const d = new Date(Number(ahoraMs) - 4 * 60 * 60 * 1000);
  const min = d.getUTCHours() * 60 + d.getUTCMinutes();
  let cierre = hasta;
  const clave = typeof claveTienda === 'string' ? claveTienda : '';
  if (clave !== '' && typeof b.horarioCierresPorTienda === 'string') {
    for (const e of b.horarioCierresPorTienda.split(',')) {
      const m = /^\s*([0-6]):([A-Za-z0-9]{1,40}):((?:[01]\d|2[0-3]):[0-5]\d)\s*$/.exec(e);
      const h = m ? hm(m[3]) : null;
      if (m && m[2] === clave && Number(m[1]) === d.getUTCDay() && h !== null && h > desde) cierre = h;
    }
  }
  return dias.indexOf(d.getUTCDay()) < 0 || min < desde || min >= cierre;
}
// El horario de Configuración (`horarioPorDia`: { "0": "cerrado", "1": "09:00-13:00,14:00-19:00", … }, 0 = domingo): dentro de alguno de los tramos del día
// está abierto; el cierre por tienda recorta todos sus tramos. Sin ese dato, o ilegible, `null` y rige lo de siempre.
function pvFueraDelDia(ahoraMs, b, claveTienda) {
  if (typeof b.horarioPorDia !== 'string' || !Number.isFinite(Number(ahoraMs))) return null;
  const d = new Date(Number(ahoraMs) - 4 * 60 * 60 * 1000);
  let dia;
  try { dia = JSON.parse(b.horarioPorDia)[String(d.getUTCDay())]; } catch (e) { return null; }
  if (typeof dia !== 'string') return null;
  if (dia === 'cerrado') return true;
  const hm = (v) => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const tramos = dia.split(',').map((t) => t.split('-').map(hm));
  if (tramos.some((t) => t.length !== 2 || t[0] === null || t[1] === null)) return null;
  const clave = typeof claveTienda === 'string' ? claveTienda : '';
  let cierre = null;
  for (const e of clave !== '' && typeof b.horarioCierresPorTienda === 'string' ? b.horarioCierresPorTienda.split(',') : []) {
    const m = /^\s*([0-6]):([A-Za-z0-9]{1,40}):(\d\d:\d\d)\s*$/.exec(e);
    const h = m ? hm(m[3]) : null;
    if (m && m[2] === clave && Number(m[1]) === d.getUTCDay() && h !== null) cierre = h;
  }
  const min = d.getUTCHours() * 60 + d.getUTCMinutes();
  return (cierre !== null && min >= cierre) || !tramos.some((t) => min >= t[0] && min < t[1]);
}
// El horario de las tiendas que lee el cliente (dato); '' si no hay o es un marcador.
function pvHorarioTiendas(base) {
  const t = cbEsObjeto(base) && typeof base.horarioTiendas === 'string' ? cbLinea(base.horarioTiendas, 300) : '';
  return /^REEMPLAZAR_/.test(t) ? '' : t;
}
// ¿El cliente PREGUNTA por el costo, la gratuidad, las condiciones o la cobertura del envío? Solo entonces el código agrega la política (reclamo de Silvana, 04/12/2026): elegir el modo de entrega («envío en La Paz»,
// «quiero envío», «envío a domicilio por favor», «sí, con envío») NO es preguntar. Se descartan antes los usos del verbo («te envío el comprobante», «envío mis datos»). `n` ya viene normalizado (minúsculas, sin tildes ni signos).
// Tres formas de preguntar: (1) una palabra de costo o gratuidad junto a una de envío («¿cuánto cuesta el envío?», «¿cobran envío?», «¿el delivery es gratis?», «¿cuánto sale mandarlo?»);
// (2) preguntar si el comercio lo ofrece («¿hacen envíos a Cochabamba?», «¿tienen delivery?»); (3) preguntar si llega a un lugar («¿envían al interior?», «¿mandan a Oruro?», «¿se puede enviar a…?»).
function pvPreguntaEnvio(n) {
  const t = String(n || '').replace(/\b(te|le|les|se|lo|la|los|las|me)\s+(envio|envios)\b/g, ' ').replace(/\b(envio|envios)\s+(el|la|los|las|mis|mi|un|una|tu|tus|ahora|abajo|ya)\b/g, ' ');
  const envio = /\b(envio|envios|delivery|deliveri|flete|fletes|courier|encomienda|encomiendas|a domicilio|(mandar|enviar)(melos?|melas?|selos?|selas?|lo|la|los|las))\b/.test(t);
  const costo = /\b(cuanto|cuesta|cuestan|costo|costos|cobran|cobra|cobro|tarifa|tarifas|gratis|gratuito|gratuita|sin costo|tiene costo|tienen costo|desde que monto|desde cuanto|a partir de|minimo de compra|precio|precios|quien paga|lo pago yo|pago yo|aparte|incluido|incluida|incluye|incluyen)\b/.test(t);
  if (envio && costo) return true;
  if (/\b(hacen|realizan|ofrecen|manejan|tienen|cuentan con|hay|trabajan con)\s+(\w+\s+){0,2}(envios?|delivery|deliveri|flete|fletes|courier)\b/.test(t)) return true;
  return /\b(envian|mandan|despachan|llega|llegan|hacen llegar|entregan|se puede enviar|se puede mandar|se puede despachar|pueden enviar\w*|pueden mandar\w*|pueden despachar\w*|podrian enviar\w*|podrian mandar\w*)\s+(a|al|hasta|por|en)\b/.test(t);
}
// d = { frase, intro, esEnvio, esRecojo, entregaDeFicha }.
function pvCrearEnvio(d) {
  // 'gratis' (envío y total >= umbral), 'cotizar' (envío bajo el umbral, o sin umbral declarado: nunca se promete gratis) o 'recojo' (sin envío). Lo dice el CÓDIGO; el modelo no habla del costo.
  function envioDe(entrega, totalCentavos, umbralBs) {
    const x = d.entregaDeFicha(entrega);
    if (!d.esEnvio(x.modo)) return d.esRecojo(x.modo) ? 'recojo' : 'cotizar';
    return umbralBs > 0 && Number.isSafeInteger(totalCentavos) && totalCentavos >= umbralBs * 100 ? 'gratis' : 'cotizar';
  }
  // La frase del costo del envío que va en el resumen del pedido: gratis, a cotizar (con la política de que el QR es solo por los productos) o, en el recojo, la dirección de la tienda.
  function fraseEnvio(envio, umbralBs, direccionTienda, sinQr, horario, enlace) {
    if (envio === 'gratis') return d.frase('envioSinCosto');
    // Sin QR de cobro no se habla del QR: solo del envío. El envío bajo el umbral lo cotiza y lo cobra la encargada del comercio, nunca «directo a quien lo lleva».
    if (envio === 'cotizar') return sinQr === true ? d.intro('envio_a_cotizar') : d.frase('qrSoloPiezas');
    return direccionTienda !== '' ? (horario ? d.frase('recojoEnConHorario', { DIRECCION: direccionTienda, HORARIO: horario }) : d.frase('recojoEn', { DIRECCION: direccionTienda })) + (enlace ? ' ' + d.frase('ubicacionDeLaTienda', { ENLACE: enlace }) : '') : '';
  }
  // La política fija de envíos (se agrega cuando el cliente pregunta por el envío; el modelo no la dice).
  function textoPoliticaEnvio(umbralBs) {
    return umbralBs > 0 ? d.frase('politicaEnvioConUmbral', { UMBRAL: vcMonto(umbralBs * 100) }) : d.frase('politicaEnvioSinUmbral');
  }
  return { envioDe, fraseEnvio, textoPoliticaEnvio };
}
