// MÓDULO PEDIDOS — LOS DOS AVISOS AL COMERCIO: CONSULTA y CONFIRMACIÓN (orden de Andres, 28/12/2026). «Código para las dos» (18/11/2026; sube de Walisuma a común el 22/11/2026).
// Se INCLUYE en los flujos que lo usan (construir.mjs, paquete `aviso-plantilla`), nunca se copia. Funciones puras, sin red ni globales de Node.
//
// POR QUÉ. Fuera de la ventana de 24 h de Meta el aviso solo sale por plantilla. Una simple consulta salía con la plantilla de PEDIDOS (`aviso_pedido_equipo`, 10 variables), cuyo texto FIJO dice que
// se registró un pedido y que el cliente envió su comprobante: al comercio le llegó una pregunta como si fuera un pedido pagado, en un solo párrafo.
//
// REGLA DURA: la plantilla cuyo texto fijo afirma un comprobante (`AP_PLANTILLA_DE_COMPROBANTE`, o la que el dato ponga en `avisoPedidoPlantilla`) solo sale cuando el comprobante LLEGÓ. Una consulta, jamás.
// Las plantillas son DATO de «Config base» (nombre y estado; solo APPROVED sale, nunca se inventa): `avisoConsultaPlantilla`/`avisoConsultaEstado`, `avisoConfirmacionPlantilla`/`avisoConfirmacionEstado`,
// `avisoPedidoPlantilla`/`avisoPedidoEstado` (10 variables, anterior), `avisoRespaldoPlantilla`/`avisoRespaldoEstado` (4 variables) y `avisoPlantillaIdioma`.
// Confirmado el 29/12/2026 (WhatsApp-Modular leyó las plantillas en Meta): el texto fijo de la de respaldo (`pedido_registrado`) no afirma un comprobante, en los dos comercios que la usan.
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
// Caracteres para TODAS las variables juntas en las plantillas anteriores: 1.024 menos su texto fijo sin los marcadores (leído en Meta por WhatsApp-Modular el 29/12/2026; el comercio con menos lugar manda:
// la de 10 da 455 y 465, la de 4 da 860 y 926). Las dos nuevas dan 877 (consulta) y 862 (confirmación), que `apVariables` calcula sobre su propio texto.
const AP_DISPONIBLE = { pedido: 455, respaldo: 860 };
// Qué se recorta, en orden (posición de la variable): primero las piezas, luego la dirección y lo que la acompaña. NUNCA el número de pedido, el total, el nombre, el WhatsApp, el estado del comprobante, el banco ni la operación.
const AP_ORDEN_DE_RECORTE = { pedido: [7, 6, 2, 5], respaldo: [0, 2] };
const AP_PRODUCTOS_EN = { pedido: 7, respaldo: 0 };
const AP_PRODUCTOS_CORTADOS = '… (recortado; detalle completo en Pedidos)';
// Último recurso, cuando ni recortando cabe: el valor entero remite a Pedidos.
const AP_EN_PEDIDOS = 'ver en Pedidos';
// Comillas que podrían cerrar la cita «…» de un texto escrito por el cliente (angulares, tipográficas, rectas y sus parecidas). Se quitan del mensaje y del nombre.
const AP_COMILLAS = /[«»‹›“”„‟"〝〞〟《》〈〉❝❞❮❯＂≪≫⟨⟩⟪⟫″‶˝ʺˮ]/g;
// Relleno invisible (rellenos hangul y el braille en blanco): no son «espacios» y servirían para empujar un falso «Comprobante:» a otra línea de la pantalla. Se cambian por un espacio en TODOS los campos y formas.
function apSinRelleno(v) {
  const s = String(v === undefined || v === null ? '' : v);
  const t = s.replace(/[\u115f\u1160\u3164\uffa0\u2800]+/g, ' ');
  return t === s ? s : t.replace(/ {2,}/g, ' ').trim();
}
function apSinComillas(v) {
  return apSinRelleno(v).replace(AP_COMILLAS, ' ').replace(/ {2,}/g, ' ').trim();
}
function apLargo(t) {
  return Array.from(String(t)).length;
}
// Recorte que SE DICE, por puntos de código (nunca un emoji partido). Si el texto cierra una cita, la comilla de cierre no se pierde.
function apCortar(v, max, marca) {
  const t = String(v);
  if (apLargo(t) <= max) return t;
  const fin = marca || AP_RECORTE;
  const cierre = t.endsWith('»') ? '»' : '';
  return avLimpio(t, Math.max(1, max - fin.length - cierre.length)) + fin + cierre;
}
// La variable de productos acortada a `max`. Con nota del cliente (`nota` = { base: productos sin la nota, frase }), la nota no sale cortada: se remite a Pedidos con la frase, que no se recorta nunca.
function apProductos(valor, max, nota) {
  // La {{1}} del puente de una consulta (termina cerrando la cita) no son piezas: se recorta como cualquier texto.
  if (!nota) return apCortar(valor, max, String(valor).endsWith('»') ? AP_RECORTE : AP_PRODUCTOS_CORTADOS);
  return apCortar(avLimpio(apSinRelleno(nota.base), 4000), Math.max(60, max - apLargo(nota.frase)), AP_PRODUCTOS_CORTADOS) + nota.frase;
}
function apUnaLinea(v) {
  return apSinRelleno(v).replace(/[\r\n\t\u000b\u000c\u0085\u2028\u2029]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}
// Una sola pasada: un «{2}» dentro de un valor no se vuelve a sustituir.
function apRellenar(familia, valores) {
  return AP_TEXTOS[familia].replace(/\{(\d)\}/g, (_, n) => valores[Number(n) - 1]);
}
// Una variable limpia (`avLimpio`, `avisos.js`) y con tope; si no cabe, termina diciendo que se recortó.
function apCampo(v, max) {
  return apCortar(avLimpio(apSinRelleno(v), 4000), max) || '—';
}
// Las variables de una plantilla nueva, en su orden y dentro de los topes. Se recorta primero lo que más crece (productos o mensaje).
function apVariables(familia, campos) {
  const nombres = AP_VARIABLES[familia];
  const i = nombres.indexOf('productos');
  const nota = i >= 0 && campos.nota ? campos.nota : null;
  const valores = nombres.map((k) => avLimpio(apSinRelleno(campos[k]), 4000) || '—').map((v, j) => (j === i && apLargo(v) > AP_TOPE_CAMPO ? apProductos(v, AP_TOPE_CAMPO, nota) : apCortar(v, AP_TOPE_CAMPO)));
  const sobra = () => apLargo(apRellenar(familia, valores)) - AP_TOPE_MENSAJE;
  for (const k of ['productos', 'mensaje', 'motivo', 'entrega']) {
    const j = nombres.indexOf(k);
    if (j < 0 || sobra() <= 0) continue;
    const max = Math.max(j === i ? 60 : 40, apLargo(valores[j]) - sobra());
    valores[j] = j === i ? apProductos(valores[j], max, nota) : apCortar(valores[j], max);
  }
  return valores;
}
// Las listas de las plantillas anteriores (10 y 4 variables) dentro del tope del mensaje completo. Si todo cabe, salen sin tocar.
function apTopar(forma, lista, nota) {
  const sinRelleno = lista.map(apSinRelleno);
  const limpias = sinRelleno.map((v) => avLimpio(v, 4000) || '—');
  const sobra = (vs) => vs.reduce((n, v) => n + apLargo(v), 0) - AP_DISPONIBLE[forma];
  if (sobra(limpias) <= 0 && limpias.every((v) => apLargo(v) <= AP_TOPE_CAMPO)) return sinRelleno.some((v, i) => v !== lista[i]) ? sinRelleno : lista;
  const ip = AP_PRODUCTOS_EN[forma];
  const acortar = (v, i, max) => (i === ip ? apProductos(v, max, nota) : apCortar(v, max));
  const valores = limpias.map((v, i) => (apLargo(v) > AP_TOPE_CAMPO ? acortar(v, i, AP_TOPE_CAMPO) : v));
  for (const i of AP_ORDEN_DE_RECORTE[forma]) {
    if (sobra(valores) > 0) valores[i] = acortar(valores[i], i, Math.max(i === ip ? 60 : 40, apLargo(valores[i]) - sobra(valores)));
  }
  for (const i of AP_ORDEN_DE_RECORTE[forma]) {
    const corto = i === ip ? (nota ? 'ver el detalle en Pedidos' + nota.frase : 'ver el detalle en Pedidos') : AP_EN_PEDIDOS;
    if (sobra(valores) > 0 && apLargo(valores[i]) > apLargo(corto) && !valores[i].endsWith('»')) valores[i] = corto;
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
    // La de pedidos puesta por error como consulta, confirmación o respaldo se salta SIEMPRE (también con comprobante: iría con otra cantidad de variables) y la búsqueda sigue.
    if (c[2] !== 'pedido' && (nombre === AP_PLANTILLA_DE_COMPROBANTE || nombre === texto(b.avisoPedidoPlantilla))) continue;
    return { nombre: nombre, idioma: idioma, variables: c[3], forma: c[2] };
  }
  return null;
}
// Los parámetros de la plantilla elegida: `p` = { nueva, p10, p4, nota } (las tres listas ya armadas). Las de 10 y 4 pasan por el tope del mensaje completo.
function apParametrosDe(pl, p) {
  if (pl.forma !== 'pedido' && pl.forma !== 'respaldo') return p.nueva;
  return apTopar(pl.forma, pl.forma === 'pedido' ? p.p10 : p.p4, p.nota || null);
}

// EL ESTADO DEL PAGO lo arma el CÓDIGO según el hecho (nunca el modelo ni un dato). `o` = { comprobante, resultado, diferencias }. NUNCA dice que el dinero entró: quien lo confirma es el banco.
const AP_REVISAR = { aproximado: 'los datos casi coinciden', no_cuadra: 'los datos NO coinciden', sin_cotejo: 'no se pudo cotejar', en_revision: 'el monto no coincide con el pedido tras varios intentos' };
function apEstadoDelPago(o) {
  if (!o || o.comprobante !== true) return 'sin comprobante aún';
  const base = 'llegó; falta confirmarlo en el banco';
  const difs = [].concat(o.diferencias === undefined || o.diferencias === null ? [] : o.diferencias).filter((x) => typeof x === 'string' && x !== '')
    .map((x) => x.replace(/\ba (?:tu|su) pedido\b/g, 'al pedido').replace(/\b(tu|su) pedido\b/g, 'el pedido'));
  const detalle = difs.length ? difs.join(', ') : (Object.prototype.hasOwnProperty.call(AP_REVISAR, o.resultado) ? AP_REVISAR[o.resultado] : '');
  return detalle !== '' ? base + '. Revisar: ' + detalle : base;
}

// LOS DOS AVISOS YA ARMADOS: { nueva (variables de la plantilla nueva), p4 (puente `pedido_registrado`), texto (libre) }.
// CONSULTA. `v` = { recibidaMs, nombre, whatsapp, motivo, mensaje }, ya limpios. PUENTE hasta aprobar la nueva: el texto fijo de `pedido_registrado` habla de un pedido, por eso {{1}} empieza diciendo que no lo es,
// y el mensaje del cliente va entre «…» (sin comillas propias): no puede fingir «Total:» ni «Comprobante:». {{4}} no afirma ni niega un comprobante: la consulta puede tratar de uno. NUNCA hay lista de 10.
function apAvisoConsulta(v) {
  const campos = { recibida: apFechaLaPaz(v.recibidaMs), nombre: apSinComillas(v.nombre) || 'sin nombre', whatsapp: v.whatsapp, motivo: v.motivo || 'consulta', mensaje: apSinComillas(v.mensaje).replace(/(?:(?:https?:\/\/|www\.)\s*)+$/i, '').trim() };   // un «https://» o «www.» suelto al final se comería la comilla de cierre (filtro de enlaces)
  // En la plantilla nueva y en el texto libre el mensaje también va citado; el puente (`p4`) arma su propia cita.
  const citado = Object.assign({}, campos, { mensaje: campos.mensaje === '' ? '' : '«' + campos.mensaje + '»' });
  return {
    nueva: apVariables('consulta', citado),
    p4: [apCampo('CONSULTA, no es un pedido: ' + campos.motivo + (campos.mensaje !== '' ? ' · Mensaje del cliente: «' + campos.mensaje + '»' : ''), AP_TOPE_CAMPO), '—',
      'no aplica · cliente: ' + campos.nombre + ' (' + campos.whatsapp + ')', 'no aplica, es una consulta; ver el motivo'],
    texto: apTextoDeAviso('consulta', citado),
  };
}
// CONFIRMACIÓN. `v` = { numero, nombre, whatsapp, productos, productosTexto, nota, total, entrega, comprobante, factura, banco, operacion, rotuloPedido, cotejo }, ya limpios.
// `productos` va a las plantillas; `productosTexto`, al texto libre; `nota` = { base, frase } si hay nota del cliente. `rotuloPedido` es la {{1}} de la plantilla de 10 y `cotejo` la {{4}} de la de respaldo.
// Banco, operación y factura (solo si existen) van DENTRO de «Comprobante» y «Total»: las plantillas nuevas ya están enviadas a Meta y no cambian. El NIT viaja solo en el aviso de factura.
function apAvisoConfirmacion(v) {
  const nombre = apSinComillas(v.nombre) || 'sin nombre';
  const con = (base, pares) => pares.reduce((t, par) => (apSinComillas(par[1]) !== '' && par[1] !== '—' ? t + ' · ' + par[0] + ': ' + apSinComillas(par[1]) : t), base);
  const completo = Object.assign({}, v, { nombre: nombre, total: con(v.total, [['factura', v.factura]]), comprobante: con(v.comprobante, [['banco', v.banco], ['operación', v.operacion]]) });
  return {
    nueva: apVariables('confirmacion', completo),
    p10: [v.rotuloPedido, v.total, v.entrega, nombre, v.whatsapp, '—', '—', v.productos, '—', '—'],
    p4: [v.productos, v.total, v.entrega + ' · ' + nombre + ' (' + v.whatsapp + ')', v.cotejo],
    nota: v.nota || null,
    texto: apTextoDeAviso('confirmacion', Object.assign({}, completo, { productos: v.productosTexto })),
  };
}
// El SEGUNDO aviso (datos de factura, después de un comprobante): no es ninguno de los dos; solo texto libre, un campo por línea. `campos` = [[rótulo, valor], …].
function apTextoDeFactura(campos) {
  return ['Datos de factura del pedido'].concat(campos.map((c) => c[0] + ': ' + (apUnaLinea(c[1]) || '—'))).join('\n');
}
