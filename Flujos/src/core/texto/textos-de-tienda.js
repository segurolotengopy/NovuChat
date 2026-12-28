// CORE · TEXTO · TEXTOS DE TIENDA (prefijo `tt`, 02/12/2026). Funciones PURAS para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node (ni `URL`), sin retorno de nivel superior.
// Qué trae: el saludo de un comercio con catálogo (presentación, rubros en vivo, invitación al catálogo), el enlace del catálogo con el país del cliente y el mensaje del alias de pago. Todo lo propio del comercio (nombre, presentación, marcas, alias, titular, enlace) llega por PARÁMETRO como dato; aquí solo la forma. Sin textos ni nombres de un cliente.
// Los textos van en tuteo; quien trata de «usted» los pasa por su conversor (`utAUsted`) o usa el parámetro `usted` donde existe. 0 mensajes: no agrega ni quita envíos.
const TT_TOPE_RUBROS = 8;
// El enlace del catálogo con `pais=ar` o `pais=bo` según el mercado del cliente («AR» o «BO»; otro valor no lo toca). Respeta los demás parámetros y el fragmento; reemplaza un `pais` que ya traiga. Sin `URL` (no existe en n8n).
function ttEnlaceConPais(enlace, mercado) {
  const url = typeof enlace === 'string' ? enlace : '';
  const pais = mercado === 'AR' ? 'ar' : (mercado === 'BO' ? 'bo' : '');
  if (url === '' || pais === '') return url;
  const [sinFragmento, ...fragmento] = url.split('#');
  const i = sinFragmento.indexOf('?');
  const parametros = (i < 0 ? '' : sinFragmento.slice(i + 1)).split('&').filter((p) => p !== '' && !/^pais=/i.test(p));
  return (i < 0 ? sinFragmento : sinFragmento.slice(0, i)) + '?' + parametros.concat(['pais=' + pais]).join('&') + (fragmento.length ? '#' + fragmento.join('#') : '');
}
// Los rubros del catálogo vivo en una frase natural, SIN conteos: «aires acondicionados, televisores y heladeras». Con la inicial en minúscula (una sigla como «TV» no se toca); más de `tope`: los primeros y «y más».
function ttRubros(nombres, tope) {
  const max = Number.isInteger(tope) && tope > 0 ? tope : TT_TOPE_RUBROS;
  const xs = (Array.isArray(nombres) ? nombres : []).map((n) => String(n === undefined || n === null ? '' : n).trim().replace(/^\p{Lu}(?=\p{Ll})/u, (m) => m.toLowerCase())).filter((n) => n !== '');
  const v = xs.slice(0, max);
  if (v.length === 0) return '';
  return xs.length > max ? v.join(', ') + ' y más' : (v.length > 1 ? v.slice(0, -1).join(', ') + ' y ' + v[v.length - 1] : v[0]);
}
// El saludo. `o`: { nombre (con el que el cliente se presentó, o ''), negocio, presentacion (dato del comercio), rubros (nombres de las categorías vivas), saludado (ya se saludó), pregunta (la pregunta fija del código) }.
// La primera vez: presentación cálida, lo que vende el comercio, los rubros y la invitación al catálogo (el botón «Ver catálogo» lo pone quien llama). Las siguientes: los rubros y la pregunta. Hasta 4 emojis en total contando los de la presentación.
// `saludo` (opcional): el que el comercio escribió en la consola, en lugar de la primera línea.
function ttSaludo(o) {
  const rubros = ttRubros(o.rubros);
  const tenemos = rubros !== '' ? 'Tenemos ' + rubros + '.' : '';
  if (o.saludado === true) return [tenemos, o.pregunta].filter((x) => x !== '').join('\n\n');
  const nombre = String(o.nombre || '').trim();
  return [
    o.saludo || '¡Hola' + (nombre !== '' ? ', ' + nombre : '') + '! 👋 Bienvenido/a a *' + o.negocio + '*, soy tu asistente virtual 🤖',
    String(o.presentacion || '').trim(),
    tenemos,
    '🛍️ Puedes ver todos nuestros productos con fotos y precios en el catálogo, o dime directamente: *¿qué producto buscas hoy?*',
  ].filter((x) => x !== '').join('\n\n');
}
// El mensaje del alias de pago (cobro por transferencia). `o`: { monto (texto ya formateado), alias, titular (o ''), enlace (https o ''), minutos }. Con titular: «a nombre de …»; con enlace: el enlace de pago y la frase de que envíe igual la captura del comprobante.
// Nunca dice que el pago está acreditado ni verificado: el comprobante se cotejará aparte. Sin titular ni enlace sale el texto de siempre.
function ttTextoDeAlias(o, usted) {
  const t = (tuteo, delUsted) => (usted === true ? delUsted : tuteo);
  const enlace = typeof o.enlace === 'string' ? o.enlace : '';
  const titular = typeof o.titular === 'string' ? o.titular : '';
  return t('Para pagar tu pedido de ', 'Para pagar su pedido de ') + o.monto + t(', transfiere a este alias:', ', transfiera a este alias:') + '\n\n' + o.alias + (titular !== '' ? '\na nombre de ' + titular : '')
    + (enlace !== '' ? '\n\n' + t('También puedes pagar con este enlace: ', 'También puede pagar con este enlace: ') + enlace : '')
    + '\n\n' + t('El monto es exacto y tienes ', 'El monto es exacto y tiene ') + o.minutos + (enlace !== '' ? ' minutos para pagar. ' : ' minutos para transferir. ')
    + t('Cuando lo hagas, envíame', 'Cuando lo haga, envíeme') + ' la foto del comprobante por este chat'
    + (enlace !== '' ? t('; si pagas por el enlace, envíame igual la captura del comprobante.', '; si paga por el enlace, envíeme igual la captura del comprobante.') : '.');
}
