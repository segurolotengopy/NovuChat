// =============================================================================
// WL (prefijo `wl`): lo PROPIO del flujo de venta de Walisuma (tenant `walisuma`)
// =============================================================================
// ESQUELETO (PR-2). Se pega DELANTE de `_comun.js` (de `venta-digital/src/nodos/`) y del código de cada nodo, DESPUÉS de la base común de las ventas digitales (`venta-digital/src/`: `cobro.js`, `avisos.js` y
// `conversacion.js`, prefijos `cb`, `av` y `vd`). Aquí quedan SOLO los datos y los textos de Walisuma, y el objeto `CN_TENANT` con el que los nodos comunes leen lo que es del tenant (la clave de su ficha y cómo se
// lee la ficha). JavaScript plano: sin `require`, `URL`, `Buffer` ni `crypto`, y nada de red.
//
// Lo que PR-3 agrega a este archivo: la guía de voz y el prompt de la conversación, el lector del panel (catálogo, cobro y campañas de `configuracionFlujo`), los textos de la venta y del aviso al comercio. La guía de voz
// no está en el repositorio: la pone quien diseña la conversación (no se inventa aquí).
//
// REGLAS QUE ESTA LIBRERÍA HACE CUMPLIR (el prompt NO es una barrera):
//   - un texto fijo del flujo nunca dice «acreditado», «verificado» ni «recibimos tu pago», y nunca niega ser una IA (`wlSeguro`); «Pedido confirmado» solo lo dice el CÓDIGO (excepción acotada);
//   - todo texto fijo trata al cliente de USTED y habla en primera persona del plural (decisión 11 de Andres, 18/11/2026);
//   - la clave de la ficha de un teléfono es SIEMPRE `messages[0].from` (la fija el nodo «Normalizar entrada»); dos teléfonos nunca comparten ficha.

// -----------------------------------------------------------------------------
// NOMBRES DE TRANSICIÓN (Etapa 6, 02/12/2026): la ficha, los datos del comercio y el motor del turno subieron a `core/sin-agente/ficha-venta.js` (`fv`) y a `modulos/venta-digital/{ficha,motor}.js` (`vd`).
// Las funciones de las Etapas 4 y 5 y los nodos (Etapa 7) siguen llamándolas por su nombre de siempre: estas líneas solo apuntan el nombre viejo a la pieza común. La Etapa 7 las borra al renombrar a los llamadores.
// -----------------------------------------------------------------------------
const wlNorm = fvNorm;
const wlTextoAgrupado = fvTextoAgrupado;
const wlRecordarIds = fvRecordarIds;
const wlBarrer = fvBarrer;
const wlMediaId = fvMediaId;
const wlDato = vdDato;
const wlTextoFijo = vdTextoFijo;
const wlIntro = vdIntro;
const wlCampo = vdCampo;
const wlOpciones = vdOpciones;
const wlFrase = vdFrase;
const wlPrefijoDeFrase = vdPrefijoDeFrase;
const WL_PERMISO_CONFIRMADO = VD_PERMISO_CONFIRMADO;
const wlFraseConfirmado = vdFraseConfirmado;
const wlEntregaDeFicha = vdEntregaDeFicha;
const wlNombreNegocio = vdNombreNegocio;
const wlQuiereHablar = vdQuiereHablar;
const wlCuerpoModelo = vdCuerpoModelo;
const wlParaMemoria = vdParaMemoria;
const wlContexto = vdContexto;
const wlDerivar = vdDerivar;
const wlResolver = vdResolver;
const WL_RECUERDOS = VD_RECUERDOS;

const WL_MODELO = 'gemini-3.5-flash-lite';

// NIEGA_IA (prohibición 4 de CLAUDE.md): ningún texto que ve el cliente puede negar que es una IA. La expresión es la pieza común `NIEGA_IA_NORMALIZADO` (`Flujos/src/core/texto/niega-ia-normalizado.js`, incluida en `librerias`); se aplica al texto NORMALIZADO (`wlNorm`).
// NIEGA_IA PROPIA de Walisuma (revisión del PR #1020): lo que `NIEGA_IA_NORMALIZADO` (pieza común de core) no cubre. Presentarse como una persona con NOMBRE PROPIO
// («soy Carla, de ventas», «me llamo Carla») o decir que «le atiende un asesor / una persona / nuestra encargada» es una negación implícita de ser una IA. Se prueba sobre el texto NORMALIZADO.
// «Soy el asistente de atención y ventas» y «esto lo atiende directamente nuestra encargada» (derivación) NO caen: la primera nombra al asistente, la segunda no dice que quien escribe sea ella.
const WL_NIEGA_IA_EXTRA = /\b(?:le|lo|la|te) (?:atiende|esta atendiendo|escribe|responde|contesta) (?:un |una |nuestra |nuestro |el |la )?(?:asesor\w*|persona\w*|encargad[oa]s?|ejecutiv\w*|vendedor\w*|agente|operador\w*)\b(?! en (?:la )?tienda)|\bsoy (?!el |la |un |una |su |tu |asistente\b|del\b|de\b|parte\b)[a-z]{2,20} (?:del equipo|de ventas|de atencion|de walisuma|de la tienda|de servicio|de la marca|su asesor\w*|su encargad[oa])\b|\b(?:le|te) (?:saluda|escribe|habla) (?!el asistente|un asistente|nuestra |nuestro |el equipo)[a-z]{2,20}(?: [a-z]{2,20})?,? (?:del equipo|de ventas|de atencion|de walisuma)\b/;
// Y presentarse con un NOMBRE PROPIO, mirado en el texto SIN normalizar (mayúscula inicial): «Soy Carla.», «Hola, soy Carla 😊», «Le saluda Carla», «Le atiende Carla.», «Me llamo Carla».
// «Soy el asistente…» / «la asistente» no caen; «Me llamó la atención…» tampoco (la tilde de «llamó» y la minúscula de «la»).
// (quinta pasada) Presentarse o FIRMAR con un nombre de persona es una negación implícita de ser una IA. Una función con reglas simples, mirada en el texto SIN normalizar:
//   - «soy <Nombre>» (también «soy la encargada Carla», «Soy CARLA») y «Habla <Nombre>» al comienzo de una oración → negación;
//   - «le/te atiende|saluda|habla|escribe <Nombre>» → negación, SALVO que siga «en la tienda / en la sucursal» (describe a quien atiende en la tienda: «Le atiende Rosa en la tienda.»);
//   - «Aquí <Nombre>» y las despedidas («Saludos», «Un saludo», «Atentamente», «Atte.», «Cordialmente», «Con gusto») + <Nombre> → negación SOLO si el nombre cierra la oración
//     (punto, fin, guion, «aquí» o una coma seguida de minúscula) y no le sigue otra palabra con mayúscula («Aquí, Bufanda Vicuña Clásica: …» no cae);
//   - «me llamo» / «mi nombre es» + cualquier palabra (sin exigir mayúscula) que no sea «el/la asistente».
// <Nombre> = una palabra con mayúscula inicial (o toda en mayúsculas) que NO está en `wlDato('palabrasNoNombre')` (artículos, la marca, cargos, ciudades y zonas de las tiendas).
// RIESGO RESIDUAL declarado: un nombre de persona que coincide con una palabra de esa lista, o una firma sin despedida ni «soy» («— Carla»), no se detecta.
function wlNiegaConNombre(texto) {
  const t = String(texto === undefined || texto === null ? '' : texto).normalize('NFKC');
  const NOMBRE = '(\\p{Lu}(?:\\p{Ll}{1,20}|\\p{Lu}{1,20}))(?![\\p{L}\\p{N}])';
  const CARGO = '(?:(?:[Ll]a|[Ee]l)\\s+)?(?:(?:encargad[oa]|se[nñ]orita|se[nñ]ora|se[nñ]or|asesora?|vendedora?|ejecutiv[oa])\\s+)?';
  const ANTES = '(?:^|[\\s¡¿,.;:!(\\-–—])';
  const reglas = [
    [ANTES + '(?:[Ss]oy|SOY)\\s+' + CARGO + NOMBRE, 'siempre'],
    ['(?:^|[.!?¡¿\\n]\\s{0,3})[Hh]abla\\s+' + CARGO + NOMBRE, 'siempre'],
    [ANTES + '(?:[Ll]e|[Tt]e)\\s+(?:atiende|saluda|habla|escribe)\\s+' + CARGO + NOMBRE, 'sin_tienda'],
    [ANTES + '[Aa]qu[ií],?\\s+' + NOMBRE, 'cierra'],
    [ANTES + '(?:[Ss]aludos|[Uu]n saludo|[Aa]tentamente|[Aa]tte\\.?|[Cc]ordialmente|[Cc]on gusto)[,.:]?\\s+' + NOMBRE, 'cierra'],
  ];
  const plegar = (x) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  for (const [fuente, modo] of reglas) {
    const re = new RegExp(fuente, 'gu');
    let m;
    while ((m = re.exec(t)) !== null) {
      if (wlDato('palabrasNoNombre').indexOf(plegar(m[1])) >= 0) continue;
      const despues = t.slice(m.index + m[0].length);
      if (modo === 'siempre') return true;
      if (modo === 'sin_tienda') { if (/^\s+en\s+(?:la\s+|nuestra\s+)?(?:tienda|sucursal)\b/i.test(despues)) continue; return true; }
      if (/^\s+\p{Lu}/u.test(despues)) continue;
      if (/^(?:\s*(?:[.!?…\-–—)]|$)|\s+aqu[ií](?![\p{L}])|,\s*\p{Ll})/u.test(despues)) return true;
    }
  }
  return /(?:^|[\s¡¿,.;:!(])[Mm](?:e llamo|i nombre es)\s+(?!(?:el|la)\s+asistente|asistente)\p{L}{2,20}/u.test(t);
}

// Lo que el cliente ve cuando manda algo que este canal no lee (sticker, ubicación, contacto, mensaje no soportado o un medio sin id): texto cortés fijo, sin modelo, una sola invitación y ninguna promesa.
// Un número de otro país (prefijo no permitido en «Config del negocio»): un texto fijo, sin modelo, sin medios y sin promesas. PROVISIONAL: el texto definitivo lo decide el comercio.
// INALCANZABLE desde el 10/11/2026: el comercio decidió que «todos se atienden igual» y el dato `prefijosPermitidos` trae todos los dígitos iniciales (1 a 9), así que `fueraDePais` queda en falso. Se conserva por si el comercio vuelve a restringir países.

// -----------------------------------------------------------------------------
// LOS DATOS DEL COMERCIO (Etapa 2 de la migración, 30/11/2026). Los textos fijos, las intros de derivación, los motivos de aviso, las frases prohibidas, las palabras del catálogo, la guía de voz y el botón
// ya NO están en este archivo: viven en `admin/scripts/datos/walisuma/config-base.json`, y el armado (lector común `Flujos/src/core/datos/datos-del-tenant.mjs`) los escribe en «Config base», cada clave como
// texto JSON. Aquí solo se leen en tiempo de ejecución. Sin el dato, el flujo falla en voz alta: nunca sale un texto inventado ni vacío.
// -----------------------------------------------------------------------------

// Un texto que el flujo escribe por su cuenta pasa por aquí: si cayera en NIEGA_IA o afirmara un pago (`CB_PROHIBIDAS`, de `cobro.js`), sale el mínimo.
// SIN la pieza común `identidad.js` (`ctConIA`): decisión 2 de Andres (18/11/2026), dice que es una IA SOLO si le preguntan (texto fijo `wlTextoFijo('identidad')`) y nunca lo niega (`NIEGA_IA_NORMALIZADO`).
// Excepción PERMANENTE declarada en `admin/pruebas/core/ux/identidad.ts` (`EXCEPCIONES_DE_IDENTIDAD`, dueño Andres, 19/11/2026).
function wlSeguro(texto, permiso) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  if (NIEGA_IA_NORMALIZADO.test(wlNorm(t)) || WL_NIEGA_IA_EXTRA.test(wlNorm(t)) || wlNiegaConNombre(t)) return wlTextoFijo('saludoMinimo');
  const permitida = permiso === WL_PERMISO_CONFIRMADO ? wlFraseConfirmado() : null;
  const resto = permitida && permitida.test(t) ? cbCanon(t).replace(/^pedido confirmado(?: wal-\d{6}-\d{3})?/, ' | ') : cbCanon(t);
  if (CB_PROHIBIDAS.test(resto)) return wlTextoFijo('saludoMinimo');
  return t;
}
// Violencia o miedo: no es parte del servicio de este negocio. El gancho existe porque los nodos comunes lo piden; aquí no marca nada.
function wlEsRiesgo() {
  return false;
}

// -----------------------------------------------------------------------------
// LA FICHA por teléfono (`staticData.global.walisuma[<messages[0].from>]`), 48 horas. NUNCA guarda un NIT ni un CI (el documento de facturación no tiene dónde vivir aquí).
//   catalogoOfrecido (ya se le ofreció el botón del catálogo en esta conversación: se ofrece UNA vez, en el mismo mensaje del saludo, del anuncio o de la primera pregunta por una pieza),
//   v, ultimoMs (cuándo escribió por última vez), ultimosIds (últimos ids de mensaje de Meta: repetidos), turnos, saludado, fueraDePaisMs (cuándo se le envió el texto de otro país),
//   carrito (lo que el cliente va pidiendo: SOLO {id, cantidad, detalle}; los precios y el total se recalculan con el catálogo en cada turno), entrega ({modo, ciudad, direccion, nombre, telefono, ubicacion}; en el recojo `ciudad` es la tienda; fichas viejas sin `telefono` se leen con ''; `ubicacion` es {lat,lng} del pin de WhatsApp o null),
//   ultimoPedido ({codigo, ref, ms, factura}: el último pedido confirmado, para el segundo aviso con los datos de factura; `factura` es 'pedida', 'dada' o 'sin'; NUNCA la razón social ni el NIT),
//   cierre (dijo que quiere pagar), pedidos (contador para el id del pedido), qrHastaMs (guarda del QR abierto: lo dice el servidor; esto evita abrir dos seguidos), qrCarrito (el carrito CON precios del QR emitido,
//   para saber si cambió), comprobanteMs, mostrados (ids de los productos de los que se habló), hist (memoria de la charla, sin números largos) y avisoConsultaMs (a lo más una consulta al comercio cada 30 minutos).
// -----------------------------------------------------------------------------
const WL_VENTANA_CONSULTA_MS = 30 * 60 * 1000;
const WL_VENTANA_RECEPCION_MS = 23.5 * 60 * 60 * 1000;   // la ventana de servicio de Meta es de 24 h; margen de media hora: dentro va texto libre, fuera va plantilla
const WL_MINUTOS_QR = 15;         // el plazo de la regla 2 del cobro: lo manda el servidor; aquí solo es una guarda para no abrir dos QR seguidos
function wlEntregaBase() {
  return { modo: '', ciudad: '', direccion: '', nombre: '', telefono: '', ubicacion: null };
}

// -----------------------------------------------------------------------------
// LA VOZ DE LA MARCA y el prompt del modelo (PR-3). Fuente: la guía de tono y voz del cliente (sofisticado, honesto y humano; primera persona del plural; sin urgencia artificial).
// El modelo CONVERSA y propone el pedido; el CÓDIGO calcula (ids contra el catálogo, cantidades, total, QR). El prompt NO es una barrera: las barreras están en `wl-venta.js`.
// El nombre del negocio y todo lo del catálogo entran por parámetro (Consola): aquí no hay precios ni productos.
// -----------------------------------------------------------------------------

// -----------------------------------------------------------------------------
// TEXTOS FIJOS (los pone el CÓDIGO; nada de esto lo redacta el modelo). De USTED y en primera persona del plural. Párrafos separados por una línea en blanco. Ninguno dice «acreditado», «verificado» ni «recibimos tu pago»;
// ninguno promete avisar, llamar ni escribir después: lo único que se ofrece es pasar con nuestra encargada (aviso al comercio MÁS el botón para escribirle directo), y «pasamos» solo sale con un `wamid` real.
// -----------------------------------------------------------------------------
// La baja (pieza común `baja.js`, `bjTextoBaja(propio)`): el texto del tenant, de usted, una línea.
// El saludo de la primera respuesta (decisión 2: sin «IA»; la identidad del MD): ofrece asesoría y el catálogo POR CHAT, sin enlace (Andres, 19/11/2026: «sin enlace por ahora»). 0 mensajes.
// El catálogo web como botón (Andres, 20/11/2026: «quiero tu catálogo» tiene que dar el catálogo). De usted; no promete nada fuera del botón.
// Cómo se paga (Andres, 20/11/2026): el cobro real es SOLO por el QR del comercio (transferencia). Es un hecho del negocio, no una promesa; para otra forma de pago, la persona escribe «hablar con una persona» y el flujo ya la pasa con recepción.
// La factura pedida ANTES de pagar (Andres, 19/11/2026): no se deriva; se dice cuándo se pide y la venta sigue.
// Acotado (revisión del PR #1020): la razón social y el NIT se piden SOLO en el mensaje de «Pedido confirmado» del pago por QR; si el pedido lo coordina la encargada (sin QR o en revisión), se le dan a ella.
// El uso extendido de la puerta común tutea en su texto por defecto («Gracias por tu paciencia…»): Walisuma usa el suyo, de usted, cuando la consola no trae uno propio.
const WL_TEXTO_USO_EXTENDIDO_COMUN = 'Gracias por tu paciencia. Para atenderte mejor, una persona del equipo va a continuar esta conversación.';
// La ventana para capturar los datos de factura después de «Pedido confirmado» (desde `ultimoPedido.ms`).
const WL_VENTANA_FACTURA_MS = 24 * 60 * 60 * 1000;
// La ubicación del pin de WhatsApp: el pedido (con el botón «Enviar ubicación») y el agradecimiento.
// El anuncio de Meta (por su `source_id`): la bienvenida por código; las piezas y sus precios salen del catálogo.
// Las piezas que coinciden con una imagen (foto o anuncio): los nombres y precios salen del catálogo.
// La factura después del pago (decisiones 9 y 10): los datos se pasan SOLO en el aviso a nuestra encargada; el texto al cliente nunca repite el NIT.
// Fuera de horario NO se promete un plazo («a la brevedad») que ningún mecanismo cumple: se dice el horario de nuestra encargada, que es un dato.
// Pasar con nuestra encargada (decisión 6): la introducción del motivo + (aviso salió) «Pasamos su consulta a nuestra encargada; también puede escribirle directamente con el botón» / (no salió) «No pudimos avisar…».
// `salio`: true (hay un `wamid` real), false (no salió) o 'repetido' (ya se avisó hace menos de 30 minutos por el mismo motivo).
function wlTextoDerivacion(motivo, salio, descripcion) {
  let intro = Object.prototype.hasOwnProperty.call(wlDato('derivacionIntros'), motivo) ? wlIntro(motivo) : wlIntro('quiere_hablar');
  // La descripción de la imagen es un dato del cliente ya saneado por `liDescripcionSegura`: va como «parece ser…», nunca como un hecho ni una orden.
  if (motivo === 'imagen_sin_coincidencia' && typeof descripcion === 'string' && descripcion !== '') intro = wlFrase('imagenSinCoincidencia', { DESCRIPCION: descripcion });
  const que = motivo === 'pedido_sin_cobro' || motivo === 'envio_a_cotizar' ? wlFrase('queSuPedido') : (motivo === 'factura_datos' ? wlFrase('queDatosFactura') : wlFrase('queSuConsulta'));
  if (salio === true) return wlFrase('derivacionSalio', { INTRO: intro, QUE: que });
  if (salio === 'repetido') return wlFrase('derivacionRepetido', { INTRO: intro });
  return wlFrase('derivacionNoSalio', { INTRO: intro });
}
// El texto de un comprobante según el resultado del cotejo (`cbResultadoVenta`). «Llegó y los datos coinciden» NO es una acreditación bancaria: quien confirma que entró el dinero es el banco, y el negocio.
// `cuadra`: la frase fija «Pedido confirmado» (con el código del servidor si vino), el aviso a nuestra encargada, «fuera de horario» si corresponde y, en el MISMO mensaje, el pedido de los datos de factura.
// El que llama pasa `WL_PERMISO_CONFIRMADO` a `wlSeguro` SOLO para este texto. `op` = { codigo, fueraDeHorario }.
function wlTextoComprobante(resultado, diferencia, totalTexto, salio, op) {
  const o = op && typeof op === 'object' ? op : {};
  if (resultado === 'cuadra') {
    const codigo = typeof o.codigo === 'string' && /^WAL-\d{6}-\d{3}$/.test(o.codigo) ? ' ' + o.codigo : '';
    const base = wlFrase('pedidoConfirmado', { CODIGO: codigo }) + ' ' + (totalTexto ? wlFrase('comprobanteCoincideConTotal', { TOTAL: totalTexto }) : wlFrase('comprobanteCoincide'));
    const conAviso = salio === true ? wlFrase('derivacionSalio', { INTRO: base, QUE: wlFrase('queSuPedido') }) : wlFrase('derivacionNoSalio', { INTRO: base });
    return conAviso + (o.fueraDeHorario === true ? ' ' + wlTextoFijo('fueraDeHorario') : '') + '\n\n' + wlTextoFijo('pideFactura');
  }
  if (resultado === 'reintentar') {
    const tramo = Array.isArray(diferencia) && diferencia.length > 1 ? cdFraseDeDiferencias(diferencia, false) : (diferencia ? wlFrase('unaDiferenciaCon', { DIFERENCIA: String(diferencia) }) : wlFrase('unaDiferencia'));
    return wlFrase('comprobanteReintentar', { DIFERENCIAS: tramo });
  }
  if (resultado === 'ilegible') return wlTextoFijo('comprobanteIlegible');
  if (resultado === 'ya_cotejado') return wlTextoDerivacion('comprobante_ya_visto', 'repetido');
  return wlTextoDerivacion('comprobante_sin_cotejo', salio);
}

// EL ENMASCARADO DE NÚMEROS (cuarta pasada de la revisión del PR #1020). UNA sola fuente: la usa `wlCuerpoModelo` antes del modelo y `construir.mjs` la inyecta, tal cual, en la expresión
// del cuerpo de «Reportar mensaje (entrante)» (marca `@@wl-enmascarar@@`). Por eso es una FLECHA sin llamadas a otras funciones del archivo. Reglas:
//   - el texto pasa por NFKC (dígitos de ancho completo → ASCII) y los códigos de pedido WAL-AAMMDD-NNN (en cualquier mayúscula) se apartan y se devuelven intactos;
//   - CON etiqueta de documento (NIT, N.I.T., CI, C.I., carnet, cédula, razón social, factura): todo número de 5 a 15 dígitos (de cualquier escritura: `\p{Nd}`), aunque venga partido por hasta 3
//     espacios, saltos, puntos, comas, barras, guiones, rayas, «·», el signo menos o espacios de ancho cero («NIT 12 345 678», «CI: 1 2 3 4 5 6 7», «1/234/567»), sale «[nº]», también si tiene forma de celular («CI 71234567»);
//   - SIN etiqueta: solo los grupos de 7 o más dígitos (sin cruzar espacios ni saltos), salvo una fecha, un celular de Bolivia (si `conservarCelular`), un número precedido por
//     «Nº», «número», «torre», «calle», «av.», «piso», «casa», «#» o «Bs», o seguido de «unidades», «piezas», «Bs» o «bolivianos». Los de 5 o 6 dígitos sin etiqueta pasan («Torre 10500»).
// RIESGO RESIDUAL declarado: SIN etiqueta no se enmascara un NIT o CI de 5 o 6 dígitos, uno de 8 dígitos que empieza en 6 o 7 (forma de celular), ni uno partido por espacios o comas
// («Ana 12,345,678», «mi tarjeta 4111 1111 1111 1111»): sin etiqueta solo se miran grupos sin espacios.
const wlEnmascarar = (texto, conservarCelular) => {
  let s = String(texto === undefined || texto === null ? '' : texto).normalize('NFKC');
  const codigos = [];
  s = s.replace(/wal-\d{6}-\d{3}/giu, (m) => { codigos.push(m); return '\u0001' + String.fromCharCode(65 + Math.min(codigos.length - 1, 25)) + '\u0001'; });
  const etiqueta = /(?:^|[^\p{L}])(?:n\.?\s?i\.?\s?t|c\.?\s?i|carnet|c[eé]dula|raz[oó]n\s+social|factura)(?![\p{L}])/iu.test(s);
  if (etiqueta) s = s.replace(/\p{Nd}(?:[\s\p{Pd}−.,·\/_​]{0,3}\p{Nd}){4,14}/gu, '[nº]');
  else {
    s = s.replace(/\+?\p{Nd}(?:[.\/\p{Pd}−]?\p{Nd}){6,}/gu, (m, i, todo) => {
      const antes = todo.slice(Math.max(0, i - 14), i).toLowerCase();
      const despues = todo.slice(i + m.length, i + m.length + 14).toLowerCase();
      const fecha = /^\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}$/.test(m) || /^\d{4}[.\/-]\d{1,2}[.\/-]\d{1,2}$/.test(m);
      const celular = conservarCelular === true && /^(?:591)?[67]\d{7}$/.test(m.replace(/[^0-9]/g, ''));
      const conPalabra = /(?:n[º°o]\.?|n[uú]mero|torre|calle|av\.?|avenida|piso|casa|#|bs\.?)\s*$/.test(antes) || /^\s*(?:unidades|unidad|piezas|bs\b|bolivianos)/.test(despues);
      return fecha || celular || conPalabra ? m : '[nº]';
    });
  }
  return s.replace(/\u0001([A-Z])\u0001/g, (x, l) => codigos[l.charCodeAt(0) - 65] || '');
};

