// =============================================================================
// MÓDULO PEDIDOS · FACTURA (prefijo `pf`): los datos de factura (NIT o CI y razón social) que un cliente manda DESPUÉS del pago de una venta digital, y el aviso a la encargada del comercio.
// =============================================================================
// Etapa 5 de la migración de la venta digital (02/12/2026): sube desde el código propio de un comercio. Se INCLUYE en los flujos que lo piden (`construir.mjs`), nunca se copia, DESPUÉS de `cobro.js` (`cbLinea`). Funciones PURAS.
// El NIT o el CI SOLO viaja en el aviso de factura a la encargada del comercio (`pfResolverFactura`): ninguna función lo guarda en la ficha, la memoria, la planilla ni se lo pasa al modelo.
// Sin nombres de comercio: el prefijo del código de pedido (dato `codigosDelPedido.prefijo`) y las palabras de las piezas que vende el comercio (dato `piezasDelPedidoNuevo`) llegan por parámetro. Opciones: ninguna. Cero mensajes.
// La ventana para capturar los datos de factura después del «Pedido confirmado» (desde `ultimoPedido.ms`).
const PF_VENTANA_FACTURA_MS = 24 * 60 * 60 * 1000;
// «Sin factura», «no necesito», «a mi nombre nomás» (S/N y NIT 0). Solo se mira con una factura pedida tras el pago.
// Acotado: «no necesito nada más, gracias» NO es «sin factura»; «a mi nombre nomás» y las respuestas cortas solo cuentan como el mensaje entero.
function pfSinFactura(n) {
  const t = String(n || '');
  // «NIT 0» = sin factura (S/N y NIT 0).
  if (/^(?:mi )?(?:nit|ci)(?: es)? 0(?: gracias)?$/.test(t)) return true;
  return /\bsin (la )?factura\b|\bno (necesito|quiero|requiero|preciso|me hace falta|hace falta)( la| una| de)? factura\b|\bfactura no\b/.test(t)
    || /^(a mi nombre( nomas| no mas| nada mas| noma)?|asi nomas|no gracias|no hace falta|no la necesito|no necesito|no es necesario|no)( gracias)?$/.test(t);
}
function pfPideFactura(n) {
  return /\b(factura|facturar|facturacion|nit|n i t|razon social|ci|c i|carnet|cedula)\b|\b(?:nit|ci)\d/.test(String(n || ''));
}
// Lo que NO es un dato de factura aunque traiga un número: un teléfono, una dirección o un pedido nuevo.
// Con la ETIQUETA (NIT, CI, razón social) solo descartan las palabras de teléfono: «NIT 1234567 para mi pedido» o «Textiles Zona Sur SRL NIT …» SÍ son datos de factura.
const PF_NO_ES_FACTURA_TELEFONO = /\b(telefono|telf|tel|celular|cel|whatsapp|wsp|numero de contacto)\b/;
const PF_NO_ES_FACTURA = /\b(telefono|telf|tel|celular|cel|whatsapp|wsp|numero de contacto|calle|avenida|av|zona|direccion|barrio|edificio|piso|depto|departamento|envio|envien|enviar|pedido|comprar|agregar|agrega|unidad|unidades|pieza|piezas)\b/;
// ¿El mensaje trae ADEMÁS un pedido nuevo? («quiero otro pedido, 2 cojines, NIT …», «mi carnet es … y quiero 2 mantas»): entonces no se toma como datos de factura;
// el texto va al modelo (con el número enmascarado) para no perder el pedido, y el código vuelve a pedir los datos de factura en un mensaje aparte de él.
// `piezas` = las palabras de las piezas del comercio (dato, expresiones sin banderas: «cojines?», «mantas?»…), tras 1 o 2 dígitos.
function pfTraePedidoNuevo(n, piezas) {
  const t = String(n || '');
  const lista = (Array.isArray(piezas) ? piezas : []).filter((u) => typeof u === 'string' && /^[\p{L}\p{N}?| ]+$/u.test(u) && u !== '');
  return /\b(?:otro|nuevo|un) pedido\b/.test(t) || /\b(?:quiero|quisiera|deseo|dame|deme|agrega\w*|agregue\w*|ademas)\b(?! (?:la |una |mi )?factura)[^]{0,40}?\b\d{1,2} [a-z]{4,}/.test(t)
    || (lista.length > 0 && new RegExp('\\b\\d{1,2} (?:' + lista.join('|') + ')\\b').test(t));
}
// d = { norm, prefijo, piezas }: `norm` normaliza un texto, `prefijo()` es el prefijo del código de pedido del comercio (dato `codigosDelPedido.prefijo`, letras y dígitos) y `piezas()` las palabras de sus piezas.
function pfCrearFactura(d) {
  // Los datos de factura en el texto del cliente: un NIT o CI (5 a 15 dígitos) y la razón social (lo que queda sin las etiquetas). null si no hay número.
  // Solo se usa con una factura PEDIDA tras el pago y el resultado va SOLO al aviso de la encargada: ni ficha, ni memoria, ni planilla, ni modelo.
  function datosFactura(texto) {
    const prefijo = String(d.prefijo());
    if (!/^[A-Za-z0-9]{1,10}$/.test(prefijo)) throw new Error('El dato «codigosDelPedido.prefijo» falta o no es válido en los datos del comercio');
    // NFKC (dígitos de ancho completo) y FUERA el código del pedido (<PREFIJO>-AAMMDD-NNN, cualquier mayúscula): nunca se toma como NIT.
    const t = cbLinea(String(texto === undefined || texto === null ? '' : texto), 300).normalize('NFKC').replace(new RegExp(prefijo + '-\\d{6}-\\d{3}', 'gi'), ' ');
    const n = d.norm(t);
    const celular = (x) => /^(?:591)?[67]\d{7}$/.test(x);
    if (pfTraePedidoNuevo(n, d.piezas())) return null;
    // SOLO una etiqueta FUERTE captura (NIT, N.I.T., CI, carnet, cédula, razón social), también pegada al número. «Factura» sola NUNCA captura:
    // «¿y la factura del pedido 251119-001?» o «la factura que sea por 12500 Bs» no son un NIT.
    const et = /(?:^|[^a-záéíóúñ])(n\.?\s?i\.?\s?t|c\.?\s?i\.?|carnet|c[eé]dula|raz[oó]n\s+social)(?![a-záéíóúñ])/i.exec(t);
    if (et) {
      // El número que SIGUE a la etiqueta: primero el grupo sin espacios; si es corto («NIT 1020 3040 5»), el que cruza espacios y separadores.
      const resto = t.slice(et.index + et[0].length);
      const corto = /^[^\d]{0,30}?(\d(?:[.\/-]?\d){4,14})(?!\d)/.exec(resto);
      const largo = /^[^\d]{0,30}?(\d(?:[\s.,\/_–—-]{0,2}\d){4,14})(?!\d)/.exec(resto);
      const m = corto || largo || /(?:^|[^\d])(\d(?:[.\/-]?\d){4,14})(?!\d)/.exec(t);
      if (!m) return null;
      const nit = m[1].replace(/\D/g, '');
      if (!/^\d{5,15}$/.test(nit)) return null;
      // Con etiqueta, la palabra de teléfono solo descarta un número con forma de celular («NIT 1234567 tel 71234567» sí es factura).
      if (celular(nit) && PF_NO_ES_FACTURA_TELEFONO.test(n)) return null;
      // La razón social: sin el número, las etiquetas, el teléfono, el complemento del CI (LP, SC, CB…) ni las palabras de un pedido o una entrega.
      const razon = t.replace(m[1], ' ').replace(/(?:^|\s)(?:tel|telf|cel|celular|tel[eé]fono|whatsapp)\b[^,;]*/gi, ' ').replace(/\b(?:env[ií]\w*|entreg\w*|pedido)\b[^,;]*/gi, ' ')
        .replace(/\b(raz[oó]n social|nombre completo|nombre|n\.?\s?i\.?\s?t|nit|c\.?\s?i\.?|carnet|c[eé]dula|documento|n[uú]mero|factura|mi|es|y|a nombre de|por favor|gracias|LP|SC|CB|OR|PT|TJ|CH|BN|PA)\b/gi, ' ')
        .replace(/\d[\d\s.-]*/g, ' ').replace(/[:;,.#°º()\[\]{}"'«»-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
      return { razonSocial: /\p{L}{2,}/u.test(razon) ? razon : '', nit: nit };
    }
    // Sin etiqueta: solo un mensaje que es SOLO un nombre y un número (sin teléfono, dirección ni pedido), y nunca un celular («Ana 71234567»).
    if (PF_NO_ES_FACTURA.test(n) || /\bfactura\b/.test(n)) return null;
    const solo = /^([\p{L}' -]{2,80})[\s,;:-]+(\d(?:[.-]?\d){4,14})\.?$/u.exec(t.trim()) || /^(\d(?:[.-]?\d){4,14})[\s,;:-]+([\p{L}' -]{2,80})\.?$/u.exec(t.trim());
    if (!solo) return null;
    const numero = /\d/.test(solo[1]) ? solo[1] : solo[2];
    const nombre = /\d/.test(solo[1]) ? solo[2] : solo[1];
    const nit = numero.replace(/\D/g, '');
    if (!/^\d{5,15}$/.test(nit) || celular(nit)) return null;
    return { razonSocial: nombre.replace(/\s+/g, ' ').trim().slice(0, 80), nit: nit };
  }
  return { datosFactura, traePedidoNuevo: (n) => pfTraePedidoNuevo(n, d.piezas()) };
}
// Los datos de factura tras el pago: UN aviso a la encargada con la razón social y el NIT (lo único que los lleva) y la ficha pasa a «dada» (sin los datos). `c` = el contexto del turno ({ plan, ficha }).
function pfResolverFactura(c) {
  const p = c.plan;
  const up = c.ficha.ultimoPedido || { codigo: '', ref: '', ms: 0, factura: 'pedida' };
  // «Sin factura»: 0 avisos extra. La encargada ya recibió, en el aviso del pedido, «S/N - NIT 0» como valor por defecto; si el cliente envía datos llegan en el segundo aviso.
  if (p.tipo === 'factura_sin') return { tipo: 'factura_sin', aviso: null, patch: { ultimoPedido: Object.assign({}, up, { factura: 'sin' }) } };
  if (p.tipo === 'factura_pedir') return { tipo: 'factura_pedir', aviso: null };
  const razon = cbLinea(p.razonSocial, 80);
  const nit = /^\d{5,15}$/.test(String(p.nit || '')) ? String(p.nit) : '';
  if (!nit) return { tipo: 'factura_pedir', aviso: null };
  return { tipo: 'factura_datos', motivo: 'factura_datos', aviso: { tipo: 'factura', clave: 'factura', codigo: up.codigo, ref: up.ref, razonSocial: razon, nit: nit, repetido: false }, patch: { ultimoPedido: Object.assign({}, up, { factura: 'dada' }) } };
}
