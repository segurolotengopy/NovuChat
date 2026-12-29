// MÓDULO PEDIDOS — LOS DOS AVISOS AL COMERCIO: CONSULTA y CONFIRMACIÓN (orden de Andres, 28/12/2026). «Código para las dos» (18/11/2026; sube de Walisuma a común el 22/11/2026).
// Se INCLUYE en los flujos que lo usan (construir.mjs, paquete `aviso-plantilla`), nunca se copia. Funciones puras, sin red ni globales de Node.
//
// POR QUÉ. Fuera de la ventana de 24 h de Meta el aviso solo sale por plantilla. Una simple consulta salía con la plantilla de PEDIDOS (`aviso_pedido_equipo`, 10 variables), cuyo texto FIJO dice que
// se registró un pedido y que el cliente envió su comprobante: al comercio le llegó una pregunta como si fuera un pedido pagado, en un solo párrafo.
//
// REGLA DURA: la plantilla cuyo texto fijo afirma un comprobante (`AP_PLANTILLA_DE_COMPROBANTE`, o la que el dato ponga en `avisoPedidoPlantilla`) solo sale cuando el comprobante LLEGÓ. Una consulta, jamás.
// Las plantillas son DATO de «Config base» (nombre y estado; solo APPROVED sale, nunca se inventa): `avisoConsultaPlantilla`/`avisoConsultaEstado`, `avisoConfirmacionPlantilla`/`avisoConfirmacionEstado`,
// `avisoPedidoPlantilla`/`avisoPedidoEstado` (10 variables, anterior), `avisoRespaldoPlantilla`/`avisoRespaldoEstado` (4 variables) y `avisoPlantillaIdioma`.
// POR CONFIRMAR (WhatsApp-Modular): que el texto fijo de la plantilla de respaldo no afirme un comprobante.
const AP_PLANTILLA_DE_COMPROBANTE = 'aviso_pedido_equipo';

// LAS DOS PLANTILLAS NUEVAS (textos elegidos por Andres con botón, 28/12/2026): EL ÚNICO LUGAR del orden de variables y del texto fijo. El aviso por texto libre usa ESTOS MISMOS textos: el comercio ve siempre lo mismo.
const AP_VARIABLES = {
  consulta: ['recibida', 'nombre', 'whatsapp', 'motivo', 'mensaje'],
  confirmacion: ['numero', 'nombre', 'whatsapp', 'productos', 'total', 'entrega', 'comprobante'],
};
const AP_TEXTOS = {
  consulta: '*Consulta por atender, no es un pedido*\n\nRecibida: {1}\nCliente: {2}\nWhatsApp: {3}\n\nMotivo: {4}\nMensaje del cliente: {5}\n\nEl cliente espera respuesta por WhatsApp.',
  confirmacion: '*Pedido confirmado por el cliente*\n\nPedido: {1}\nCliente: {2}\nWhatsApp: {3}\n\nProductos: {4}\nTotal: {5}\nEntrega: {6}\nComprobante: {7}\n\nRevisar el depósito en el banco antes de entregar.',
};
// Meta: ninguna variable vacía, sin saltos, tabulaciones ni 4 o más espacios; el mensaje completo, hasta 1.024 caracteres. Lo que se recorta SE DICE.
const AP_TOPE_MENSAJE = 1024;
const AP_TOPE_CAMPO = 500;
const AP_RECORTE = '… (recortado)';
function apUnaLinea(v) {
  return String(v === undefined || v === null ? '' : v).replace(/[\r\n\t\u000b\u000c\u0085\u2028\u2029]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}
// Una sola pasada: un «{2}» dentro de un valor no se vuelve a sustituir.
function apRellenar(familia, valores) {
  return AP_TEXTOS[familia].replace(/\{(\d)\}/g, (_, n) => valores[Number(n) - 1]);
}
// Una variable limpia (`avLimpio`, `avisos.js`) y con tope; si no cabe, termina diciendo que se recortó.
function apCampo(v, max) {
  const t = avLimpio(v, 4000);
  if (Array.from(t).length <= max) return t || '—';
  return avLimpio(t, max - AP_RECORTE.length) + AP_RECORTE;
}
// Las variables de una plantilla nueva, en su orden y dentro de los topes. Se recorta primero lo que más crece (productos o mensaje). Con `productosSiNoCabe` (la nota del cliente nunca sale cortada) se usa antes de recortar.
function apVariables(familia, campos) {
  const nombres = AP_VARIABLES[familia];
  const valores = nombres.map((k) => apCampo(campos[k], AP_TOPE_CAMPO));
  const sobra = () => Array.from(apRellenar(familia, valores)).length - AP_TOPE_MENSAJE;
  const i = nombres.indexOf('productos');
  if (i >= 0 && campos.productosSiNoCabe && (sobra() > 0 || valores[i].endsWith(AP_RECORTE))) valores[i] = apCampo(campos.productosSiNoCabe, AP_TOPE_CAMPO);
  for (const k of ['productos', 'mensaje', 'motivo', 'entrega', 'comprobante']) {
    const j = nombres.indexOf(k);
    if (j >= 0 && sobra() > 0) valores[j] = apCampo(valores[j], Math.max(40, Array.from(valores[j]).length - sobra()));
  }
  return valores;
}
// El texto libre (dentro de la ventana): el mismo texto de la plantilla, sin recortes. Los valores llegan ya limpios; aquí se les quita cualquier salto, así que un salto escrito por el cliente no puede fingir otro campo.
function apTextoDeAviso(familia, campos) {
  return apRellenar(familia, AP_VARIABLES[familia].map((k) => apUnaLinea(campos[k]) || '—'));
}
// «28/12/2026 17:05» en La Paz (UTC-4 fijo, sin horario de verano).
function apFechaLaPaz(ms) {
  const d = new Date(Number(ms) - 4 * 3600000);
  const dos = (n) => String(n).padStart(2, '0');
  return Number.isNaN(d.getTime()) ? '—' : dos(d.getUTCDate()) + '/' + dos(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ' ' + dos(d.getUTCHours()) + ':' + dos(d.getUTCMinutes());
}

// La plantilla que corresponde. `opc` = { familia: 'consulta' | 'confirmacion' | 'factura', comprobante }. Sin familia declarada se trata como consulta (lo más restrictivo).
// Orden: la nueva de la familia; la de 10 variables SOLO si el comprobante llegó; la de respaldo. Devuelve { nombre, idioma, variables, forma } o null.
function apPlantillaAviso(base, opc) {
  const b = base && typeof base === 'object' && !Array.isArray(base) ? base : {};
  const idioma = String(b.avisoPlantillaIdioma === undefined ? '' : b.avisoPlantillaIdioma).trim();
  if (!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(idioma)) return null;
  const familia = opc && (opc.familia === 'confirmacion' || opc.familia === 'factura') ? opc.familia : 'consulta';
  const comprobante = familia !== 'consulta' && !!opc && opc.comprobante === true;
  const texto = (v) => String(v === undefined || v === null ? '' : v).trim();
  const candidatas = [];
  if (familia === 'consulta') candidatas.push(['avisoConsultaPlantilla', 'avisoConsultaEstado', 'consulta', 5]);
  if (familia === 'confirmacion') candidatas.push(['avisoConfirmacionPlantilla', 'avisoConfirmacionEstado', 'confirmacion', 7]);
  if (comprobante) candidatas.push(['avisoPedidoPlantilla', 'avisoPedidoEstado', 'pedido', 10]);
  candidatas.push(['avisoRespaldoPlantilla', 'avisoRespaldoEstado', 'respaldo', 4]);
  for (const c of candidatas) {
    const nombre = texto(b[c[0]]);
    if (!/^[a-z0-9_]{1,100}$/.test(nombre) || texto(b[c[1]]).toUpperCase() !== 'APPROVED') continue;
    if (!comprobante && (nombre === AP_PLANTILLA_DE_COMPROBANTE || nombre === texto(b.avisoPedidoPlantilla))) continue;
    return { nombre: nombre, idioma: idioma, variables: c[3], forma: c[2] };
  }
  return null;
}
// Los parámetros de la plantilla elegida: `p` = { nueva, p10, p4 } (las tres listas ya armadas).
function apParametrosDe(pl, p) {
  return pl.forma === 'pedido' ? p.p10 : (pl.forma === 'respaldo' ? p.p4 : p.nueva);
}

// EL ESTADO DEL PAGO lo arma el CÓDIGO según el hecho (nunca el modelo ni un dato). `o` = { comprobante, resultado, diferencias }. NUNCA dice que el dinero entró: quien lo confirma es el banco.
const AP_REVISAR = { aproximado: 'los datos casi coinciden', no_cuadra: 'los datos NO coinciden', sin_cotejo: 'no se pudo cotejar', en_revision: 'el monto no coincide con el pedido tras varios intentos' };
function apEstadoDelPago(o) {
  if (!o || o.comprobante !== true) return 'sin comprobante aún';
  const base = 'llegó; falta confirmarlo en el banco';
  const difs = [].concat(o.diferencias === undefined || o.diferencias === null ? [] : o.diferencias).filter((x) => typeof x === 'string' && x !== '')
    .map((x) => x.replace(/\b(tu|su) pedido\b/g, 'el pedido'));
  const detalle = difs.length ? difs.join(', ') : (Object.prototype.hasOwnProperty.call(AP_REVISAR, o.resultado) ? AP_REVISAR[o.resultado] : '');
  return detalle !== '' ? base + '. Revisar: ' + detalle : base;
}

// LOS DOS AVISOS YA ARMADOS: { nueva (variables de la plantilla nueva), p4 (puente `pedido_registrado`), texto (libre) }.
// CONSULTA. `v` = { recibidaMs, nombre, whatsapp, motivo, mensaje }, ya limpios. PUENTE hasta aprobar la nueva: el texto fijo de `pedido_registrado` habla de un pedido, por eso {{1}} empieza diciendo que no lo es. NUNCA hay lista de 10.
function apAvisoConsulta(v) {
  const campos = { recibida: apFechaLaPaz(v.recibidaMs), nombre: v.nombre || 'sin nombre', whatsapp: v.whatsapp, motivo: v.motivo || 'consulta', mensaje: v.mensaje || '' };
  return {
    nueva: apVariables('consulta', campos),
    p4: ['CONSULTA, no es un pedido: ' + campos.motivo + (campos.mensaje !== '' ? ' · Mensaje del cliente: ' + campos.mensaje : ''), '—', 'no aplica · cliente: ' + campos.nombre + ' (' + campos.whatsapp + ')', 'sin comprobante'],
    texto: apTextoDeAviso('consulta', campos),
  };
}
// CONFIRMACIÓN. `v` = { numero, nombre, whatsapp, productos, productosSiNoCabe, productosTexto, total, entrega, comprobante, rotuloPedido, cotejo }, ya limpios.
// `productos` va a las plantillas; `productosTexto`, al texto libre. `rotuloPedido` es la {{1}} de la plantilla de 10 y `cotejo` la {{4}} de la de respaldo.
function apAvisoConfirmacion(v) {
  return {
    nueva: apVariables('confirmacion', v),
    p10: [v.rotuloPedido, v.total, v.entrega, v.nombre, v.whatsapp, '—', '—', v.productos, '—', '—'],
    p4: [v.productos, v.total, v.entrega + ' · ' + v.nombre + ' (' + v.whatsapp + ')', v.cotejo],
    texto: apTextoDeAviso('confirmacion', Object.assign({}, v, { productos: v.productosTexto })),
  };
}
// El SEGUNDO aviso (datos de factura, después de un comprobante): no es ninguno de los dos; solo texto libre, un campo por línea. `campos` = [[rótulo, valor], …].
function apTextoDeFactura(campos) {
  return ['Datos de factura del pedido'].concat(campos.map((c) => c[0] + ': ' + (apUnaLinea(c[1]) || '—'))).join('\n');
}
