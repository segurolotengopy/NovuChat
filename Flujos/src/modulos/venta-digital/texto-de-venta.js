// =============================================================================
// TEXTO DE VENTA DIGITAL (módulo `venta-digital`, prefijo `vd`): el texto seguro, la derivación y la revisión de lo que redacta el modelo
// =============================================================================
// Etapa 7a de la migración de un tenant de venta digital (03/12/2026). Sale de la librería propia de ese tenant. Se pega DESPUÉS de `ficha.js` (`vdDato`, `vdCampo`, `vdTextoFijo`, `vdFrase`, `vdIntro`, `vdFraseConfirmado`) y de `motor.js`,
// de `cobro.js` (`CB_PROHIBIDAS`, `cbCanon`), de `core/texto/{niega-ia-normalizado,niega-ia-implicita,seguro,enmascarar,frase}.js`, de `core/conversacion/derivacion-texto.js` y de `core/texto/filtro-redaccion-opciones.js` (con el paquete `filtro`),
// y ANTES de `piezas-de-venta.js`. Las funciones se resuelven al correr, así que el orden solo importa para las constantes.
// Sin texto ni nombre de cliente: todo lo que varía por negocio viene de «Config base» (`datosDelTenant`) y, si falta o tiene una forma rara, el flujo FALLA en voz alta (nunca sale un texto inventado ni vacío).
// JavaScript plano: sin `require`, `URL`, `Buffer` ni `crypto`, y nada de red.
//
// REGLAS QUE ESTA LIBRERÍA HACE CUMPLIR (el prompt NO es una barrera):
//   - un texto fijo del flujo nunca dice «acreditado», «verificado» ni «recibimos tu pago», y nunca niega ser una IA (`vdSeguro`); «Pedido confirmado» solo lo dice el CÓDIGO (excepción acotada);
//   - un NIT o un CI nunca llega crudo al modelo ni al reporte (`vdEnmascarar`).

// Las ventanas de tiempo del flujo de venta.
const VD_VENTANA_CONSULTA_MS = 30 * 60 * 1000;
const VD_VENTANA_RECEPCION_MS = 23.5 * 60 * 60 * 1000;   // la ventana de servicio de Meta es de 24 h; margen de media hora: dentro va texto libre, fuera va plantilla
const VD_MINUTOS_QR = 15;         // el plazo de la regla 2 del cobro: lo manda el servidor; aquí solo es una guarda para no abrir dos QR seguidos

// El uso extendido de la puerta común tutea en su texto por defecto: el flujo compara contra ESTE texto para saber si la consola no trajo uno propio y, en ese caso, usa el suyo (de usted). Es el literal exacto de
// `core/sin-agente/turno/puerta-del-turno.js`; una prueba de igualdad lo vigila.
const VD_TEXTO_USO_EXTENDIDO_COMUN = 'Gracias por tu paciencia. Para atenderte mejor, una persona del equipo va a continuar esta conversación.';
// Quién puede prometer un aviso en la redacción del modelo (las promesas de aviso nunca se permiten; esto solo dice a quién se le atribuyen).
const VD_QUIEN_PROMETE = ['recepcion', 'el equipo', 'una persona', 'la tienda'];

// NIEGA_IA (prohibición 4 de CLAUDE.md): ningún texto que ve el cliente puede negar que es una IA. La expresión es la pieza común `NIEGA_IA_NORMALIZADO` (`Flujos/src/core/texto/niega-ia-normalizado.js`); se aplica al texto NORMALIZADO (`fvNorm`).
// NIEGA_IA IMPLÍCITA: lo que `NIEGA_IA_NORMALIZADO` no cubre sale de la pieza común `Flujos/src/core/texto/niega-ia-implicita.js`. Presentarse como una persona con NOMBRE PROPIO («soy Carla, de ventas», «me llamo Carla»)
// o decir que «le atiende un asesor / una persona / nuestra encargada» es una negación implícita de ser una IA. «Soy el asistente de atención y ventas» y «esto lo atiende directamente nuestra encargada» (derivación) NO caen.
// Aquí solo quedan los DATOS: la marca del comercio (`marcaParaNegacion`, sobre texto normalizado) y las palabras que no son un nombre de persona (`palabrasNoNombre`: artículos, la marca, cargos, ciudades y zonas de las tiendas).
let VD_NIEGA_EXTRA_CACHE = null;
function vdNiegaExtra() {
  const marca = vdCampo('marcaParaNegacion', 'marca');
  if (!VD_NIEGA_EXTRA_CACHE || VD_NIEGA_EXTRA_CACHE.marca !== marca) VD_NIEGA_EXTRA_CACHE = { marca: marca, re: ctNiegaIaImplicitaExpresion(marca) };
  return VD_NIEGA_EXTRA_CACHE.re;
}
function vdNiegaConNombre(texto) {
  return ctNiegaConNombre(texto, vdDato('palabrasNoNombre'));
}

// El prefijo de las letras del código de pedido («XXX-AAMMDD-NNN») que asigna el servidor: el dato `codigosDelPedido.prefijo`, validado por `vdFormaCodigoPedido` (de 2 a 6 letras mayúsculas). Sin él, error en voz alta.
function vdPrefijoDelCodigo() {
  vdFormaCodigoPedido();
  return vdDato('codigosDelPedido').prefijo;
}
// «Pedido confirmado» con o sin el código del pedido, al comienzo del texto canónico (minúsculas): es lo único que se quita del texto cuando hay permiso.
function vdQuitarConfirmado() {
  return new RegExp('^pedido confirmado(?: ' + vdFormaCodigoPedido().toLowerCase() + ')?');
}

// Un texto que el flujo escribe por su cuenta pasa por aquí: si cayera en NIEGA_IA o afirmara un pago (`CB_PROHIBIDAS`, de `cobro.js`), sale el mínimo.
// SIN la pieza común `identidad.js` (`ctConIA`): dice que es una IA SOLO si le preguntan (texto fijo `vdTextoFijo('identidad')`) y nunca lo niega (`NIEGA_IA_NORMALIZADO`).
// Excepción PERMANENTE declarada en `admin/pruebas/core/ux/identidad.ts` (`EXCEPCIONES_DE_IDENTIDAD`).
function vdSeguro(texto, permiso) {
  return ctSeguro(texto, {
    minimo: () => vdTextoFijo('saludoMinimo'),
    niegaIa: (t) => NIEGA_IA_NORMALIZADO.test(fvNorm(t)) || vdNiegaExtra().test(fvNorm(t)) || vdNiegaConNombre(t),
    prohibidas: CB_PROHIBIDAS,
    canon: cbCanon,
    permitida: () => (permiso === VD_PERMISO_CONFIRMADO ? vdFraseConfirmado() : null),
    quitarPermitida: vdQuitarConfirmado(),
  });
}

// Pasar con la encargada: la introducción del motivo + (aviso salió) «Pasamos su consulta…; también puede escribirle directamente con el botón» / (no salió) «No pudimos avisar…».
// `salio`: true (hay un `wamid` real), false (no salió) o 'repetido' (ya se avisó hace menos de 30 minutos por el mismo motivo).
function vdTextoDerivacion(motivo, salio, descripcion) {
  // La decisión es la pieza común `cvTextoDerivacion` (core/conversacion/derivacion-texto.js); aquí solo queda cómo se lee cada dato del comercio.
  return cvTextoDerivacion(motivo, salio, descripcion, {
    intros: vdDato('derivacionIntros'),
    introPorMotivo: vdIntro,
    introPorOmision: () => vdIntro('quiere_hablar'),
    motivoConDescripcion: 'imagen_sin_coincidencia',
    introConDescripcion: (d) => vdFrase('imagenSinCoincidencia', { DESCRIPCION: d }),
    motivosDelPedido: ['pedido_sin_cobro', 'envio_a_cotizar'],
    motivosDeFactura: ['factura_datos'],
    que: { pedido: () => vdFrase('queSuPedido'), factura: () => vdFrase('queDatosFactura'), consulta: () => vdFrase('queSuConsulta') },
    frases: {
      salio: (intro, que) => vdFrase('derivacionSalio', { INTRO: intro, QUE: que }),
      repetido: (intro) => vdFrase('derivacionRepetido', { INTRO: intro }),
      noSalio: (intro) => vdFrase('derivacionNoSalio', { INTRO: intro }),
    },
  });
}

// EL ENMASCARADO DE NÚMEROS: la pieza común `ctEnmascarar` (core/texto/enmascarar.js). UNA sola fuente: `vdCuerpoModelo` la llama antes del modelo y el armador inyecta la MISMA flecha en la expresión del cuerpo de
// «Reportar mensaje (entrante)» (marca `@@vd-enmascarar@@`, con el prefijo del código de pedido en minúsculas). Un NIT o un CI nunca llega crudo al modelo ni al reporte.
const vdEnmascarar = (texto, conservarCelular) => ctEnmascarar(texto, conservarCelular, vdPrefijoDelCodigo().toLowerCase());

// Voz de la marca y presión de tiempo / existencias: nada de esto sale del modelo. Se prueba contra el texto NORMALIZADO (minúsculas, sin tildes).
// Las frases prohibidas de la voz (dato `frasesProhibidasVoz` de «Config base»: alternativas de una expresión regular, sin banderas).
let VD_PROHIBIDOS_VOZ_CACHE = null;
function vdProhibidosVoz() {
  const fuente = vdDato('frasesProhibidasVoz').join('|');
  if (!VD_PROHIBIDOS_VOZ_CACHE || VD_PROHIBIDOS_VOZ_CACHE.fuente !== fuente) VD_PROHIBIDOS_VOZ_CACHE = { fuente: fuente, re: new RegExp(fuente) };
  return VD_PROHIBIDOS_VOZ_CACHE.re;
}

// El dato `redaccion` del comercio, validado (sin él, o con una forma rara, error en voz alta):
//   maximo (entero de 100 a 4096: caracteres de la redacción del modelo), maxOraciones (entero de 1 a 20) y piezasQueParecenPago (palabras del catálogo que el filtro de datos de pago tomaría por una billetera digital).
//   Opcional: negacionesFueraDeCatalogo (lista de alternativas de expresión regular, sobre texto normalizado, de las oraciones que el turno «fuera de catálogo» no puede decir; ver `vdSinNegacionDeDisponibilidad`).
//   Opcional: negativaSinRespaldo = { respaldos: [cadenas de expresión regular, sobre texto normalizado, de lo que el comercio SÍ puede negar], formasAdicionales?: [cadenas de expresión regular, sobre texto normalizado, de formas de negativa propias del comercio] } (la lista de respaldos puede ir vacía). Ausente, la función queda apagada; ver `vdNegativaSinRespaldo`. Sin `formasAdicionales`, las formas son las de la pieza común.
//   Opcional: negativaSinRespaldo.temasAdicionales (lista de cadenas de expresión regular, sobre texto normalizado, de temas que el comercio no negocia por el modelo: «precio», «descuento»…; la negativa que los toca se quita y el turno pasa a recepción).
//   Opcional: promesaAPase (booleano): el texto del modelo que promete una acción futura de la encargada, del equipo o de «nosotros» se convierte en un pase real (frase `consultaSinDato`, botón y aviso); ver `vdPromesaDelModelo`.
//   Opcional: piezaNegada (booleano; solo con negativaSinRespaldo): si el modelo niega una pieza que el cliente nombró y existe en el catálogo vivo, se la lista con su precio y el turno pasa a recepción (ver `vdNegativaSinRespaldo`). Ausente o falso, la conducta es la de siempre.
// Devuelve { maximo, maxOraciones, piezas, lista, negaciones, negativa, piezaNegada }: `negativa` es null (apagada) o { respaldos: RegExp|null }; `lista` son las palabras de `piezasQueParecenPago` (las enmascara `cmRedaccionConOpciones`); `piezas` es la misma lista como expresión (banderas `gi`), o null si está vacía.
let VD_REDACCION_CACHE = null;
function vdRedaccionDelComercio() {
  const d = vdDato('redaccion');
  if (d === null || typeof d !== 'object' || Array.isArray(d)) throw new Error('Falta el dato «redaccion» (objeto) en los datos del comercio');
  if (!Number.isInteger(d.maximo) || d.maximo < 100 || d.maximo > 4096) throw new Error('«redaccion.maximo» debe ser un entero de 100 a 4096 en los datos del comercio');
  if (!Number.isInteger(d.maxOraciones) || d.maxOraciones < 1 || d.maxOraciones > 20) throw new Error('«redaccion.maxOraciones» debe ser un entero de 1 a 20 en los datos del comercio');
  const lista = d.piezasQueParecenPago;
  if (!Array.isArray(lista) || lista.some((p) => typeof p !== 'string' || !/^[a-zñáéíóú]{3,30}$/.test(p))) throw new Error('«redaccion.piezasQueParecenPago» debe ser una lista de palabras en minúsculas (de 3 a 30 letras) en los datos del comercio');
  let negaciones = null;
  if (d.negacionesFueraDeCatalogo !== undefined) {
    const neg = d.negacionesFueraDeCatalogo;
    if (!Array.isArray(neg) || neg.length === 0 || neg.some((x) => typeof x !== 'string' || x === '')) throw new Error('«redaccion.negacionesFueraDeCatalogo» debe ser una lista de cadenas no vacías en los datos del comercio');
    try { negaciones = new RegExp(neg.join('|')); } catch (e) { throw new Error('«redaccion.negacionesFueraDeCatalogo» trae una expresión regular inválida en los datos del comercio'); }
  }
  let negativa = null;
  if (d.negativaSinRespaldo !== undefined) {
    const n = d.negativaSinRespaldo;
    if (n === null || typeof n !== 'object' || Array.isArray(n) || !Array.isArray(n.respaldos) || n.respaldos.some((x) => typeof x !== 'string' || x === '')) throw new Error('«redaccion.negativaSinRespaldo» debe ser un objeto con la lista «respaldos» de cadenas no vacías en los datos del comercio');
    let formas = null;
    if (n.formasAdicionales !== undefined) {
      if (!Array.isArray(n.formasAdicionales) || n.formasAdicionales.length === 0 || n.formasAdicionales.some((x) => typeof x !== 'string' || x === '')) throw new Error('«redaccion.negativaSinRespaldo.formasAdicionales» debe ser una lista de cadenas con texto en los datos del comercio');
      try { formas = new RegExp(n.formasAdicionales.join('|')); } catch (e) { throw new Error('«redaccion.negativaSinRespaldo.formasAdicionales» trae una expresión regular inválida en los datos del comercio'); }
    }
    let temas = null;
    if (n.temasAdicionales !== undefined) {
      if (!Array.isArray(n.temasAdicionales) || n.temasAdicionales.length === 0 || n.temasAdicionales.some((x) => typeof x !== 'string' || x === '')) throw new Error('«redaccion.negativaSinRespaldo.temasAdicionales» debe ser una lista de cadenas con texto en los datos del comercio');
      try { temas = new RegExp(n.temasAdicionales.join('|')); } catch (e) { throw new Error('«redaccion.negativaSinRespaldo.temasAdicionales» trae una expresión regular inválida en los datos del comercio'); }
    }
    try { negativa = { respaldos: n.respaldos.length === 0 ? null : new RegExp(n.respaldos.join('|')), formasAdicionales: formas, temas: temas }; } catch (e) { throw new Error('«redaccion.negativaSinRespaldo» trae una expresión regular inválida en los datos del comercio'); }
  }
  if (d.piezaNegada !== undefined && typeof d.piezaNegada !== 'boolean') throw new Error('«redaccion.piezaNegada» debe ser verdadero o falso en los datos del comercio');
  const piezaNegada = d.piezaNegada === true && negativa !== null;
  if (d.promesaAPase !== undefined && typeof d.promesaAPase !== 'boolean') throw new Error('«redaccion.promesaAPase» debe ser verdadero o falso en los datos del comercio');
  const promesaAPase = d.promesaAPase === true;
  if (d.sinCantidadesEnPalabras !== undefined && typeof d.sinCantidadesEnPalabras !== 'boolean') throw new Error('«redaccion.sinCantidadesEnPalabras» debe ser verdadero o falso en los datos del comercio');
  const sinCantidades = d.sinCantidadesEnPalabras === true;
  let existencias = null;
  if (d.existencias !== undefined) {
    const e = d.existencias;
    if (e === null || typeof e !== 'object' || Array.isArray(e) || !Array.isArray(e.consulta) || e.consulta.length === 0 || e.consulta.some((x) => typeof x !== 'string' || x === '') || typeof e.conPieza !== 'string' || e.conPieza === '' || typeof e.sinPieza !== 'string' || e.sinPieza === '') throw new Error('«redaccion.existencias» debe ser un objeto con «consulta» (lista de cadenas), «conPieza» y «sinPieza» (textos) en los datos del comercio');
    let re = null;
    try { re = new RegExp(e.consulta.join('|')); } catch (x) { throw new Error('«redaccion.existencias.consulta» trae una expresión regular inválida en los datos del comercio'); }
    existencias = { consulta: re, conPieza: e.conPieza, sinPieza: e.sinPieza };
  }
  const fuente = lista.join('|');
  if (VD_REDACCION_CACHE && VD_REDACCION_CACHE.fuente === fuente) return { maximo: d.maximo, maxOraciones: d.maxOraciones, piezas: VD_REDACCION_CACHE.re, lista: lista, negaciones: negaciones, negativa: negativa, piezaNegada: piezaNegada, sinCantidades: sinCantidades, existencias: existencias, promesaAPase: promesaAPase };
  const re = lista.length === 0 ? null : new RegExp('(?:' + fuente + ')s?(?! (?:digital|digitales|movil|moviles|electronica|electronicas|virtual|virtuales)\\b)', 'gi');
  VD_REDACCION_CACHE = { fuente: fuente, re: re };
  return { maximo: d.maximo, maxOraciones: d.maxOraciones, piezas: re, lista: lista, negaciones: negaciones, negativa: negativa, piezaNegada: piezaNegada, sinCantidades: sinCantidades, existencias: existencias, promesaAPase: promesaAPase };
}

// Las CANTIDADES DE EXISTENCIAS escritas en palabras («tenemos dos», «quedan tres unidades», «hay cinco piezas», «solo una unidad»): el modelo no sabe cuántas hay y el comercio no las publica. Se prueba sobre texto normalizado (`fvNorm`).
// Solo la usa `vdRedaccion` y solo con el dato `redaccion.sinCantidadesEnPalabras` (los dígitos con «quedan \d» los cubren las frases prohibidas de cada comercio). `queda/quedan/restan` + número bastan (salvo plazos: días, horas…);
// `hay/tenemos/contamos con/disponemos de` + número piden una unidad de existencia o cerrar la oración, para no atrapar «tenemos dos colores» ni «hay tres tiendas».
const VD_NUMERO_PALABRA = '(?:\\d+|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte|veinti\\w+|treinta|cuarenta|cincuenta|cien|ciento)';
const VD_UNIDAD_EXISTENCIA = '(?:unidad(?:es)?|piezas?|ejemplar(?:es)?|disponibles?|en stock|en existencias?)';
const VD_PARTICULA_CANTIDAD = '(?:(?:solo|solamente|apenas|unicamente|aun|todavia|ya|nada mas|tan solo)\\s+)?';
const VD_CANTIDAD_EN_PALABRAS = new RegExp([
  '\\b(?:queda|quedan|restan|resta)\\s+' + VD_PARTICULA_CANTIDAD + VD_NUMERO_PALABRA + '\\b(?!\\s+(?:dias?|horas?|minutos?|semanas?|meses|plazo))',
  '\\b(?:hay|tenemos|tengo|contamos con|disponemos de|disponibles)\\s+' + VD_PARTICULA_CANTIDAD + VD_NUMERO_PALABRA + '\\b(?:\\s+' + VD_UNIDAD_EXISTENCIA + '\\b|\\s*(?:[.,;:!?]|$))',
  '\\b(?:solo|solamente|apenas|unicamente|tan solo)\\s+' + VD_NUMERO_PALABRA + '\\s+(?:unidad(?:es)?|piezas?|ejemplar(?:es)?)\\b',
  '\\b' + VD_NUMERO_PALABRA + '\\s+(?:unidad(?:es)?|piezas?|ejemplar(?:es)?)\\s+(?:disponibles?|en stock|en existencias?)\\b',
  '\\buna\\s+(?:unica|sola)\\s+(?:unidad|pieza)\\b',
].join('|'));
function vdCantidadEnPalabras(norm) {
  return VD_CANTIDAD_EN_PALABRAS.test(String(norm || ''));
}
// Toda forma de hablar de EXISTENCIAS (cantidad en palabras o en cifras, «pocas unidades», «la única que queda», «se está agotando»): con el dato `sinCantidadesEnPalabras` el texto se rechaza y la respuesta de existencias la da el código (`vdRespuestaExistencias` forzada).
const VD_EXISTENCIAS = new RegExp([
  VD_CANTIDAD_EN_PALABRAS.source,
  '\\b(?:queda|quedan|resta|restan|hay|tenemos|tengo|contamos con|disponemos de)\\s+' + VD_PARTICULA_CANTIDAD + VD_NUMERO_PALABRA + '(?=$|\\s+(?:unidades?|piezas?|ejemplares?|disponibles?|en\\s+(?:tienda|stock|existencias?|deposito|almacen|la\\s+paz|santa\\s+cruz|cochabamba|el\\s+alto|sucre|oruro|potosi|tarija|trinidad|cobija)\\b|de\\s+(?:esa|ese|esta|este|esas|esos|estas|estos)\\b|que\\s+quedan?))',
  // La cifra no es un precio ni un plazo ni una cantidad de modelos: tras ella viene la unidad («3 unidades disponibles») o «en tienda / en stock» directo.
  '(?<!\\b(?:bs|bob)\\s)\\b(?:\\d+|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\\s+(?:(?:unidades?|piezas?|ejemplares?)\\s+(?:disponibles?|en stock|en existencias?|en tienda)|en stock|en existencias?|en tienda)\\b',
  '\\b(?:quedan?|restan?)\\s+(?:muy\\s+)?(?:pocas|pocos|algunas|algunos|varias|varios|escasas|escasos|contadas|contados|limitadas|limitados)\\b(?=\\s+(?:unidades?|piezas?|ejemplares?|de\\s+(?:esa|ese|esta|este|esas|esos|estas|estos)\\b)|\\s*$)',
  '\\b(?:hay|tenemos|contamos con|disponemos de)\\s+(?:muy\\s+)?(?:pocas|pocos|algunas|algunos|varias|varios|escasas|contadas|limitadas)\\s+(?:unidades?|ejemplares?|en stock|en existencias?|en tienda|disponibles?)\\b',
  '\\b(?:pocas|escasas|contadas|limitadas)\\s+(?:unidades|piezas|ejemplares)\\b|\\b(?:unidades|existencias|stock)\\s+(?:limitad|contad|escas|reducid)\\w*',
  '\\b(?:es|son)\\s+(?:la|el|las|los)\\s+(?:unic|ultim)[oa]s?\\b(?:\\s+(?:unidad(?:es)?|piezas?|ejemplar(?:es)?))?\\s+(?:que\\s+)?(?:queda|quedan|tenemos|hay|disponibles?)\\b',
  '\\b(?:la|el)\\s+(?:unica|unico|ultima|ultimo)\\s+(?:unidad|ejemplar)\\b|\\b(?:la|el)\\s+(?:unica|ultima)\\s+pieza\\s+que\\s+(?:queda|tenemos|hay)\\b|\\b(?:solo|solamente|apenas|unicamente)\\s+(?:queda|quedan|hay|tenemos)\\s+(?:' + VD_NUMERO_PALABRA + '|pocas|pocos|algunas|algunos)\\b(?=\\s*(?:[.,;:!?]|$)|\\s+(?:unidades?|piezas?|ejemplares?|disponibles?|en\\s+(?:stock|tienda|existencias?)))',
  '\\b(?:se\\s+esta|se\\s+estan|esta|estan)\\s+agotando\\b|\\bpor\\s+agotarse\\b|(?<!\\bno\\s)\\b(?:esta|estan|queda|quedan)\\s+agotad[oa]s?\\b|\\bse\\s+(?:agoto|agotaron)\\b|\\bsin\\s+(?:stock|existencias)\\b',
].join('|'));
function vdHablaDeExistencias(texto) {
  const r = vdRedaccionDelComercio();
  return r.sinCantidades && cmOraciones(String(texto || '')).some((o) => VD_EXISTENCIAS.test(fvNorm(o)));
}
// La promesa de una acción futura de la encargada, del equipo o de «nosotros» en el texto del modelo (dato `redaccion.promesaAPase`; pieza común `pdPromesaDiferida`). Devuelve { hay, resto }: `resto` es el texto sin la promesa.
// Quien llama la convierte en un pase real (frase `consultaSinDato`, botón y aviso). Apagada, { hay: false, resto: texto }.
function vdPromesaDelModelo(texto) {
  const r = vdRedaccionDelComercio();
  if (!r.promesaAPase) return { hay: false, resto: String(texto || '') };
  return pdPromesaDiferida(String(texto || ''));
}

// La PREGUNTA POR EXISTENCIAS («¿cuántas quedan?»): con el dato `redaccion.existencias` el CÓDIGO responde EN POSITIVO, sin cifras ni negativas («no compartimos cifras…» es una negativa): la pieza con su precio VIVO del catálogo y, si no hay una sola, el texto sin pieza.
// Orden de la pieza (tanda 5; hallazgo de las 12:40: con un pedido en curso y otra pieza consultada, respondía la del pedido): 1) la que el cliente nombra en este mensaje; 2) la charla de atrás hacia adelante (mensajes del cliente y del asistente): la primera
// que nombra piezas decide, y si nombra varias, `sinPieza`; 3) la única pieza mostrada que no está en el pedido; 4) la última línea del pedido. Quien llama agrega la frase de pasar con recepción y el aviso, que son reales. Sin el dato, devuelve ''.
// Con `forzar` (el modelo habló de existencias) se responde aunque el cliente no haya preguntado.
function vdRespuestaExistencias(c, lineas, forzar) {
  const r = vdRedaccionDelComercio();
  if (r.existencias === null) return '';
  if (forzar !== true && !r.existencias.consulta.test(fvNorm(c.plan.textoCliente))) return '';
  const vendibles = Array.isArray(c.vendibles) ? c.vendibles : [];
  const nombradas = (t) => vdPiezasNombradas(t, vendibles).piezas;
  const porId = (id) => vendibles.find((v) => v && v.id === id) || null;
  let pieza = null;
  let varias = false;
  const ahora = nombradas(c.plan.textoCliente);
  if (ahora.length === 1) pieza = ahora[0];
  else if (ahora.length > 1) varias = true;
  if (!pieza && !varias) {
    const hist = Array.isArray(c.ficha.hist) ? c.ficha.hist : [];
    for (let i = hist.length - 1; i >= 0; i--) {
      if (hist[i].r !== 'u' && hist[i].r !== 'm') continue;
      const n = nombradas(hist[i].t);
      if (n.length === 1) { pieza = n[0]; break; }
      if (n.length > 1) { varias = true; break; }
    }
  }
  if (!pieza && !varias && Array.isArray(c.ficha.mostrados)) {
    const enLineas = Array.isArray(lineas) ? lineas : [];
    const fuera = c.ficha.mostrados.filter((x) => !enLineas.some((l) => l.id === x));
    if (fuera.length === 1) pieza = porId(fuera[0]);
  }
  if (!pieza && !varias && Array.isArray(lineas) && lineas.length > 0) pieza = porId(lineas[lineas.length - 1].id);
  if (!pieza) return r.existencias.sinPieza;
  return r.existencias.conPieza.replace('{PIEZA}', pieza.nombre).replace('{PRECIO}', vcMonto(pieza.precioCentavos));
}

// El turno «fuera de catálogo» responde EN POSITIVO: quita del texto del modelo las oraciones que niegan la disponibilidad (dato opcional `redaccion.negacionesFueraDeCatalogo`, sobre el texto normalizado).
// Sin el dato, devuelve el texto igual. Si no queda ninguna oración, devuelve '' (entonces sale el texto fijo positivo).
function vdSinNegacionDeDisponibilidad(texto) {
  const r = vdRedaccionDelComercio();
  const t = typeof texto === 'string' ? texto : '';
  if (r.negaciones === null) return t;
  return cmOraciones(t).filter((o) => !r.negaciones.test(fvNorm(o))).join(' ').trim();
}

// Una negativa del modelo sin respaldo en los datos («no hacemos envíos al exterior») NO se dice: se quita y el turno deriva a recepción (dato opcional `redaccion.negativaSinRespaldo`; pieza común `ctNegativaSinRespaldo`).
// Sin el dato, la función está apagada: { hay: false, resto: texto }.
// Con `redaccion.piezaNegada` y piezas que el cliente nombró (`vendibles` = el catálogo vivo), la pieza también cuenta como tema: si el modelo niega una pieza que SÍ existe, además de `hay` devuelve `piezas` (hasta 3, con su precio vivo) para que quien llama las liste. Sin ese dato, la salida es la de siempre.
function vdNegativaSinRespaldo(texto, consulta, vendibles) {
  const r = vdRedaccionDelComercio();
  const t = typeof texto === 'string' ? texto : '';
  if (r.negativa === null) return { hay: false, resto: t };
  const op = { norm: fvNorm, oraciones: cmOraciones, respaldos: r.negativa.respaldos, consulta: typeof consulta === 'string' ? consulta : '' };
  if (r.negativa.formasAdicionales !== null) op.formasAdicionales = r.negativa.formasAdicionales;
  if (r.negativa.temas !== null) op.temas = r.negativa.temas;
  const base = ctNegativaSinRespaldo(t, op);
  if (!r.piezaNegada) return base;
  const nombradas = vdPiezasNombradas(op.consulta, vendibles);
  if (nombradas.piezas.length === 0) return base;
  const conPiezas = ctNegativaSinRespaldo(t, Object.assign({}, op, { temas: r.negativa.temas === null ? nombradas.temas : new RegExp(r.negativa.temas.source + '|' + nombradas.temas.source) }));
  if (!conPiezas.hay) return base;
  return base.hay ? base : { hay: true, resto: conPiezas.resto, piezas: nombradas.piezas };
}

// IMPORTES EN OTRA MONEDA (27/12/2026, método elegido por Andres). Con `montosDelCatalogo` todo importe es el precio de una pieza, en bolivianos: la oración que nombra OTRA moneda y trae un número que no es un
// importe en bolivianos se QUITA, y lo demás sale. No se mira dónde está el número: a veces se pierde una oración correcta, nunca sale un importe ajeno por estar escrito de otra forma. Sin número («no en
// dólares») la oración se queda. «Pesos», «reales» y «soles» también son palabras comunes: cuentan como moneda solo junto a su cifra.
const VD_MONEDA = /(?<![a-z])(?:usdt?|eur|ars|clp|mxn|brl|pen|cop|pyg|gbp|dls|dollars?|dolar(?:es)?|euros?|libras esterlinas)(?![a-z])|[$€£]|(?<![a-z])s\/ ?\d|\d ?sus(?= ?(?:[.,;:!?)]|$))|\d ?pesos(?= ?(?:[.,;:!?)]|$))|(?<![a-z])pesos (?:argentin|chilen|mexican|colombian|uruguay)|\d[\d.,]{0,15}\d ?(?:pesos|reales|soles|guaranies)(?![a-z])/;
const VD_NUMERO = /\d|(?<![a-z])(?:dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci[a-z]+|veint[a-z]+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|[a-z]+cient[oa]s|quinient[oa]s|mil|millon(?:es)?)(?![a-z])|(?<!(?<![a-z])ni )(?<![a-z])un (?:dolar|euro)(?![a-z])/;
const VD_EN_PALABRAS = /(?<![a-z])(?:diez|veinte|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|cientos|[a-z]+cientos|quinientos|mil) (?:pesos|reales|soles|guaranies)(?![a-z])/;
const VD_EN_BOLIVIANOS = /(?<![a-z])(?:bs\.?|bob) ?\d[\d.,]{0,15}|\d[\d.,]{0,15} ?(?:bs|bob|bolivianos?)(?![a-z])\.?/g;
// La moneda en una oración y la cifra SIN moneda en otra («Precios en dólares:» y debajo «- Pieza: 130»): quitar solo la primera dejaría el 130 leyéndose como bolivianos.
// Con otra moneda nombrada sin negarla, si queda CUALQUIER número que no sea en bolivianos (salvo el de una lista, «1.») no sale nada del modelo.
const VD_MONEDA_NEGADA = new RegExp('(?<![a-z])(?:no|ni|nunca)(?: [a-z]+){0,3} (?:' + VD_MONEDA.source + ')', 'g');
function vdPlegado(o) {
  return o.normalize('NFKC').normalize('NFD').replace(/[\u0300-\u036f\p{Cf}\p{Extended_Pictographic}\p{Regional_Indicator}\u{1F3FB}-\u{1F3FF}\uFE0F\u20E3]/gu, '').toLowerCase().replace(/[*_~`\s]+/g, ' ')
    .replace(/(?<![a-z])tallas? \d[\d.,]{0,5} eur(?![a-z])/g, ' ');
}
function vdSinImportesAjenos(texto) {
  // Las oraciones con su separador, para rearmar lo que queda tal cual. No cortan: el punto de una abreviatura de moneda, los dos puntos con salto de línea, ni una pregunta que nombra otra moneda («¿En dólares? Son 50.»).
  const partes = [];
  for (const o of String(texto).split(/(?<=\n)|(?<=[.!?…]\s)/)) {
    const previa = partes.length > 0 ? partes[partes.length - 1] : '';
    const sigue = /(?::|(?<![a-z])(?:bs|bob|usd|eur|sus|aprox)\.|[$€]\.|^\s*\d{1,2}\.)\s*$/i.test(previa) || (/\?\s*$/.test(previa) && VD_MONEDA.test(vdPlegado(previa)));
    if (previa !== '' && (sigue || o.trim() === '')) partes[partes.length - 1] += o; else partes.push(o);
  }
  const quedan = partes.filter((o) => {
    const t = vdPlegado(o);
    return !(VD_EN_PALABRAS.test(t) || (VD_MONEDA.test(t) && VD_NUMERO.test(t.replace(VD_EN_BOLIVIANOS, ' '))));
  });
  if (partes.some((o) => VD_MONEDA.test(vdPlegado(o).replace(VD_MONEDA_NEGADA, ' '))) && quedan.some((o) => VD_NUMERO.test(vdPlegado(o.replace(/^\s*\d{1,2}[.)]\s/gm, '')).replace(VD_EN_BOLIVIANOS, ' ')))) return '';
  if (quedan.length === partes.length) return texto;
  const resto = quedan.join('').replace(/\n{3,}/g, '\n\n').trim();
  return resto.length < 20 ? '' : resto;   // un «Con gusto.» suelto no responde nada: sale el texto fijo
}

// El filtro de la redacción del modelo: las reglas de montos, exclamaciones, costo del envío, promesas en usted y emojis son del complemento común `filtro-redaccion-opciones.js` (`cmRedaccionConOpciones`),
// y aquí se encienden por dato (`opcionesComunes.filtroDeRedaccion` de «Config base»). Apagada, cada opción deja el filtro común tal cual.
// El texto del modelo, revisado: devuelve el texto listo o '' (entonces sale el fijo). Las promesas de aviso NUNCA se permiten aquí: el aviso a recepción lo anuncia el código, no el modelo.
function vdRedaccion(texto, textoCliente, vendibles) {
  // Con emojis elegidos en Configuración se limitan ANTES de revisar: quitados después, «$💵 50» quedaría como un importe que nadie revisó.
  const elegido = cnPrimero('Config base') || {};
  const dicho = typeof texto === 'string' ? texto.trim() : '';
  const crudo = elegido.emojisDeConsola ? cmLimitarEmojis(vdSinEmojis(dicho, elegido), elegido.topeEmojis) : dicho;
  if (crudo === '') return '';
  const f = vdOpciones('filtroDeRedaccion');
  const r = vdRedaccionDelComercio();
  const base = {
    maximo: r.maximo, permitirMontos: true, sinDatosDePago: true, sinAfirmarCompra: true, sinPromesasDeAviso: true, avisoRespaldado: false,
    quienPromete: VD_QUIEN_PROMETE, textoDelCliente: textoCliente, prohibidos: [vdProhibidosVoz()], maxOraciones: r.maxOraciones,
  };
  const revisado = cmRedaccionConOpciones(crudo, base, {
    norm: fvNorm,
    prohibidosNormalizados: [vdProhibidosVoz()],
    // Una pieza del catálogo puede parecer, para el filtro de datos de pago, una billetera digital: la palabra (dato `piezasQueParecenPago`) la enmascara el complemento común SOLO para esta revisión (el texto que sale es el pulido). La billetera digital sí queda prohibida.
    piezasQueParecenPago: r.lista,
    montosPermitidos: f.montosDelCatalogo ? (Array.isArray(vendibles) ? vendibles : []).map((v) => v.precioCentavos) : null,
    maxExclamaciones: f.unaExclamacion ? 1 : null,
    sinCostoDeEnvio: f.sinCostoDeEnvio,
    promesasEnUsted: f.promesasEnUsted,
    maxEmojis: elegido.emojisDeConsola ? elegido.topeEmojis : f.unEmoji ? 1 : null,
    cobroAbierto: f.cobroAbierto,
  });
  // Cantidades de existencias en palabras (dato `redaccion.sinCantidadesEnPalabras`): el texto se rechaza y sale el fijo.
  if (revisado !== '' && vdHablaDeExistencias(revisado)) return '';
  return vdListaEnLineas(f.montosDelCatalogo ? vdSinImportesAjenos(revisado) : revisado);
}

// Los motivos de un aviso de consulta, como los lee el comercio.
function vdAvisoConsulta(c, clave) {
  return pedAvisoConsulta(c, clave, vdCampo('motivosAviso', clave), VD_VENTANA_CONSULTA_MS);
}
