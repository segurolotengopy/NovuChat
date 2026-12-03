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
// NIEGA_IA IMPLÍCITA (revisión del PR #1020; Etapa 4, 02/12/2026): lo que `NIEGA_IA_NORMALIZADO` no cubre sale de la pieza común `Flujos/src/core/texto/niega-ia-implicita.js`. Presentarse como una persona con NOMBRE PROPIO («soy Carla, de ventas», «me llamo Carla»)
// o decir que «le atiende un asesor / una persona / nuestra encargada» es una negación implícita de ser una IA. «Soy el asistente de atención y ventas» y «esto lo atiende directamente nuestra encargada» (derivación) NO caen.
// Aquí solo quedan los DATOS: la marca del comercio (`marcaParaNegacion`, sobre texto normalizado) y las palabras que no son un nombre de persona (`palabrasNoNombre`: artículos, la marca, cargos, ciudades y zonas de las tiendas).
let WL_NIEGA_EXTRA_CACHE = null;
function wlNiegaExtra() {
  const marca = wlCampo('marcaParaNegacion', 'marca');
  if (!WL_NIEGA_EXTRA_CACHE || WL_NIEGA_EXTRA_CACHE.marca !== marca) WL_NIEGA_EXTRA_CACHE = { marca: marca, re: ctNiegaIaImplicitaExpresion(marca) };
  return WL_NIEGA_EXTRA_CACHE.re;
}
function wlNiegaConNombre(texto) {
  return ctNiegaConNombre(texto, wlDato('palabrasNoNombre'));
}

// Lo que el cliente ve cuando manda algo que este canal no lee (sticker, ubicación, contacto, mensaje no soportado o un medio sin id): texto cortés fijo, sin modelo, una sola invitación y ninguna promesa.
// Un número de otro país (prefijo no permitido en «Config del negocio»): un texto fijo, sin modelo, sin medios y sin promesas. PROVISIONAL: el texto definitivo lo decide el comercio.
// INALCANZABLE desde el 10/11/2026: el comercio decidió que «todos se atienden igual» y el dato `prefijosPermitidos` trae todos los dígitos iniciales (1 a 9), así que `fueraDePais` queda en falso. Se conserva por si el comercio vuelve a restringir países.


// Un texto que el flujo escribe por su cuenta pasa por aquí: si cayera en NIEGA_IA o afirmara un pago (`CB_PROHIBIDAS`, de `cobro.js`), sale el mínimo.
// SIN la pieza común `identidad.js` (`ctConIA`): decisión 2 de Andres (18/11/2026), dice que es una IA SOLO si le preguntan (texto fijo `wlTextoFijo('identidad')`) y nunca lo niega (`NIEGA_IA_NORMALIZADO`).
// Excepción PERMANENTE declarada en `admin/pruebas/core/ux/identidad.ts` (`EXCEPCIONES_DE_IDENTIDAD`, dueño Andres, 19/11/2026).
function wlSeguro(texto, permiso) {
  return ctSeguro(texto, {
    minimo: () => wlTextoFijo('saludoMinimo'),
    niegaIa: (t) => NIEGA_IA_NORMALIZADO.test(wlNorm(t)) || wlNiegaExtra().test(wlNorm(t)) || wlNiegaConNombre(t),
    prohibidas: CB_PROHIBIDAS,
    canon: cbCanon,
    permitida: () => (permiso === WL_PERMISO_CONFIRMADO ? wlFraseConfirmado() : null),
    quitarPermitida: /^pedido confirmado(?: wal-\d{6}-\d{3})?/,
  });
}
// Violencia o miedo: no es parte del servicio de este negocio. El gancho existe porque los nodos comunes lo piden; aquí no marca nada (`ctSinRiesgo`, core).
function wlEsRiesgo() {
  return ctSinRiesgo();
}

const WL_VENTANA_CONSULTA_MS = 30 * 60 * 1000;
const WL_VENTANA_RECEPCION_MS = 23.5 * 60 * 60 * 1000;   // la ventana de servicio de Meta es de 24 h; margen de media hora: dentro va texto libre, fuera va plantilla
const WL_MINUTOS_QR = 15;         // el plazo de la regla 2 del cobro: lo manda el servidor; aquí solo es una guarda para no abrir dos QR seguidos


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
// La ubicación del pin de WhatsApp: el pedido (con el botón «Enviar ubicación») y el agradecimiento.
// El anuncio de Meta (por su `source_id`): la bienvenida por código; las piezas y sus precios salen del catálogo.
// Las piezas que coinciden con una imagen (foto o anuncio): los nombres y precios salen del catálogo.
// La factura después del pago (decisiones 9 y 10): los datos se pasan SOLO en el aviso a nuestra encargada; el texto al cliente nunca repite el NIT.
// Fuera de horario NO se promete un plazo («a la brevedad») que ningún mecanismo cumple: se dice el horario de nuestra encargada, que es un dato.
// Pasar con nuestra encargada (decisión 6): la introducción del motivo + (aviso salió) «Pasamos su consulta a nuestra encargada; también puede escribirle directamente con el botón» / (no salió) «No pudimos avisar…».
// `salio`: true (hay un `wamid` real), false (no salió) o 'repetido' (ya se avisó hace menos de 30 minutos por el mismo motivo).
function wlTextoDerivacion(motivo, salio, descripcion) {
  // La decisión es la pieza común `cvTextoDerivacion` (core/conversacion/derivacion-texto.js); aquí solo queda cómo se lee cada dato de Walisuma.
  return cvTextoDerivacion(motivo, salio, descripcion, {
    intros: wlDato('derivacionIntros'),
    introPorMotivo: wlIntro,
    introPorOmision: () => wlIntro('quiere_hablar'),
    motivoConDescripcion: 'imagen_sin_coincidencia',
    introConDescripcion: (d) => wlFrase('imagenSinCoincidencia', { DESCRIPCION: d }),
    motivosDelPedido: ['pedido_sin_cobro', 'envio_a_cotizar'],
    motivosDeFactura: ['factura_datos'],
    que: { pedido: () => wlFrase('queSuPedido'), factura: () => wlFrase('queDatosFactura'), consulta: () => wlFrase('queSuConsulta') },
    frases: {
      salio: (intro, que) => wlFrase('derivacionSalio', { INTRO: intro, QUE: que }),
      repetido: (intro) => wlFrase('derivacionRepetido', { INTRO: intro }),
      noSalio: (intro) => wlFrase('derivacionNoSalio', { INTRO: intro }),
    },
  });
}

// EL ENMASCARADO DE NÚMEROS: la pieza común `ctEnmascarar` (core/texto/enmascarar.js). UNA sola fuente: `wlCuerpoModelo` la llama antes del modelo y `construir.mjs` inyecta la MISMA flecha en la expresión del cuerpo de «Reportar mensaje (entrante)»
// (marca `@@wl-enmascarar@@`, con el prefijo `wal` del código de pedido). Un NIT o un CI nunca llega crudo al modelo ni al reporte.
const wlEnmascarar = (texto, conservarCelular) => ctEnmascarar(texto, conservarCelular, 'wal');

