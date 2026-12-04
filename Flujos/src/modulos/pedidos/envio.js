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
function pvFueraDeHorario(ahoraMs, base) {
  const b = cbEsObjeto(base) ? base : {};
  const dias = String(b.horarioDias === undefined ? '' : b.horarioDias).split(',').map((x) => x.trim()).filter((x) => /^[0-6]$/.test(x)).map(Number);
  const hm = (v) => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(v === undefined ? '' : v).trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const desde = hm(b.horarioApertura); const hasta = hm(b.horarioCierre);
  if (!dias.length || desde === null || hasta === null || hasta <= desde || !Number.isFinite(Number(ahoraMs))) return false;
  const d = new Date(Number(ahoraMs) - 4 * 60 * 60 * 1000);
  const min = d.getUTCHours() * 60 + d.getUTCMinutes();
  return dias.indexOf(d.getUTCDay()) < 0 || min < desde || min >= hasta;
}
// El horario de las tiendas que lee el cliente (dato); '' si no hay o es un marcador.
function pvHorarioTiendas(base) {
  const t = cbEsObjeto(base) && typeof base.horarioTiendas === 'string' ? cbLinea(base.horarioTiendas, 80) : '';
  return /^REEMPLAZAR_/.test(t) ? '' : t;
}
// ¿El cliente PREGUNTA por el envío del pedido (costo, gratuidad, condiciones, cobertura, empresa, cómo funciona)? Solo entonces el código agrega la política (reclamo de Silvana, 04/12/2026): elegir el modo de entrega («envío en La Paz»,
// «quiero envío», «envío a domicilio por favor», «sí, con envío») es una DECLARACIÓN y no la agrega. Se descartan antes los usos del verbo («te envío el comprobante», «envío mis datos»). `n` ya viene normalizado (minúsculas, sin tildes ni signos);
// `crudo` (opcional) es el texto como lo escribió el cliente, para ver si lleva «?». Dispara si el mensaje menciona el envío y (a) una palabra de costo o gratuidad lo acompaña, (b) pregunta si el comercio lo ofrece («¿hacen envíos?»), (c) pregunta si llega
// a un lugar («¿envían al interior?», «¿llega a Cochabamba?», «¿pueden enviar a Tarija?») o (d) ES una pregunta: lleva «?» o empieza con cómo, cuánto, qué, quién, dónde, por dónde, con qué, pueden, puede, hacen, llega o es («¿y el envío?», «¿cómo funciona el envío?»).
function pvPreguntaEnvio(n, crudo) {
  const t = String(n || '').replace(/\b(te|le|les|se|lo|la|los|las|me)\s+(envio|envios)\b/g, ' ').replace(/\b(envio|envios)\s+(el|la|los|las|mis|mi|un|una|tu|tus|ahora|abajo|ya)\b/g, ' ');
  const envio = /\b(envio|envios|delivery|deliveri|flete|fletes|courier|encomienda|encomiendas|a domicilio|mand(ar|arl\w*|arme)|envi(ar|arl\w*|arme)|envian|mandan|despachan)\b/.test(t);
  const costo = /\b(cuanto|cuesta|cuestan|costo|costos|cobran|cobra|cobro|tarifa|tarifas|gratis|gratuito|gratuita|sin costo|tiene costo|tienen costo|desde que monto|desde cuanto|a partir de|minimo de compra|precio|precios|quien paga|lo pago yo|pago yo|aparte|incluido|incluida|incluye|incluyen)\b/.test(t);
  if (envio && costo) return true;
  if (/\b(hacen|realizan|ofrecen|manejan|tienen|cuentan con|hay|trabajan con)\s+(\w+\s+){0,2}(envios?|delivery|deliveri|flete|fletes|courier)\b/.test(t)) return true;
  if (/\b(envian|mandan|despachan|llega|llegan|hacen llegar|entregan|se puede enviar|se puede mandar|se puede despachar|pueden enviar\w*|pueden mandar\w*|pueden despachar\w*|podrian enviar\w*|podrian mandar\w*)\s+(a|al|hasta|por|en)\b/.test(t)) return true;
  // Una pregunta sobre el envío que no nombra el costo. Las fotos, el catálogo, los datos o el comprobante «que se mandan» no son el envío del pedido.
  if (!envio || /\b(foto|fotos|fotografia|fotografias|catalogo|video|videos|imagen|imagenes|comprobante|qr|datos|ubicacion|pin)\b/.test(t)) return false;
  return /[?¿]/.test(String(crudo || '')) || /^(y |como |cuanto |cuantos |que |quien |donde |por donde |con que |pueden |puede |hacen |llega |llegan |es |son )/.test(t);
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
