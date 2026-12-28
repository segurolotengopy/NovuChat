// =============================================================================
// MÓDULO PEDIDOS · ENTREGA POR PASOS (prefijo `ep`, constantes `EP_`) · etapa E4 de la migración del primer flujo de venta digital con código propio (A1, 16/12/2026)
// =============================================================================
// Qué es: la ENTREGA de un pedido de venta digital, un dato por paso, decidida por CÓDIGO y no por el modelo: el modo (recojo o envío) por botón o por frase inequívoca, el departamento solo por lista (Bolivia),
// la provincia, la ciudad y la dirección en un mensaje (Argentina), la ciudad y la aclaración opcional, el nombre completo, el documento (CI o DNI) y el celular de quien recoge; qué dato falta, cuál es la
// pregunta del paso, el resumen que ve el cliente, la dirección que viaja al pedido y el enmascarado de los datos personales en lo que se reporta. Es la parte «entrega» que antes vivía en `bm-venta.js` y `bm.js`
// de ese flujo, subida SIN CAMBIAR LA CONDUCTA (la prueba de equivalencia la compara con un golden grabado de ese código).
// Zona: MÓDULO (pedidos). No es núcleo común: la enciende un tenant con su manifiesto.
//
// Se pega DESPUÉS de: `core/texto/frase.js` (la fábrica recibe `d.frase`, que usa `ctFrase`), `core/texto/celular.js` (`celExtraer`, `celEnmascararNumero`), `core/texto/utilidades-de-texto.js` (`utCapitalizarNombre`),
// `modulos/pedidos/destino-unico.js` (`duLugaresDeLaCiudad`) y `core/texto/nombre-y-documento.js` (A2, core: los léxicos `ND_NO_NOMBRE_COMUN` y `ND_NO_NOMBRE_FUERTE`, dos `Set` de palabras ya normalizadas, se leen como globales
// al CORRER una función, no al cargar). Nada de lo que viene de otro módulo o del cliente se llama por su nombre: entra por `d`. Ninguna pieza común llama a una función `bm*`.
//
// Datos que lee (por `d`, nunca por `vdDato` ni `cnPrimero`): `entregaPorPasos` { pasos { retiro, envio_BO, envio_AR }, etiquetas, modosPorOmision, titulos, listas.departamento { boton, titulo } }, el dato `departamentos`
// (lista de [id, título]) y las frases `entrega*` del tenant (`frases`; las preguntas en el par `<clave>Tu` / `<clave>Usted`). Todo texto que ve el cliente o el comercio es dato: aquí solo quedan los LÉXICOS del castellano
// (las expresiones que reconocen «recojo», «envío», «dirección», las palabras de consulta), declarados abajo, y los separadores de puntuación (`, `, ` · `, salto de línea).
// Mensajes por conversación: 0 agregados, 0 quitados (no envía nada: devuelve texto y decisiones). Sin texto ni nombre de cliente. JavaScript plano: sin `require`, red, reloj ni `Date`. Los errores salen en voz alta.
//
// LA FÁBRICA: `epCrear(d)` devuelve { esEnvio, esRetiro, modos, mezclar, modoDeBoton, botones, ofreceBotones, sinConfirmacion, esConsulta, fraseDeModo, modoDicho, ciudadYAclaracion, destinoConAclaracion, provinciaCiudadDireccion, entregaDeTurno, pidioDato,
// pasosDe, datoFalta, etiquetaDeDato, pasoActual, falta, completa, pide, preguntaDeDato, preguntaDelPaso, interactivoDePide, lugar, direccionPedido, datosResumen, enmascararDocumento, enmascararContacto, entregaTexto,
// filasDeLista, idDeLista, tituloDeId }. Constantes: EP_ID_RETIRO, EP_ID_ENVIO, EP_ID_CORREGIR, EP_RE_VERBO_PEDIR (y los léxicos EP_RE_*).
//
// `d` (se valida al crear; lo que falte o tenga mala forma lanza un error que dice qué):
//   norm(texto)              → texto sin tildes ni mayúsculas, una sola línea (el `vcNorm` común).
//   linea(texto, max)        → una línea corta sin caracteres de control ni «<>&» (el `cbLinea` común).
//   frase(clave, valores)    → la frase del tenant con sus marcadores `{CLAVE}` completados (`ctFrase(ctPlantilla(frases, clave), valores)`); lanza si falta la clave.
//   usted()                  → true si el comercio trata de usted; solo se usa cuando quien llama no dice el trato (`usted` omitido en una pregunta).
//   pasos()                  → { retiro: [[dato…]…], envio_BO: […], envio_AR: […] } (el dato `entregaPorPasos.pasos`).
//   listas()                 → { departamento: { boton, titulo, filas: [[id, título]…] } } (la lista cerrada: `entregaPorPasos.listas` más el dato `departamentos`).
//   modosPorOmision()        → los modos cuando el comercio no declara los suyos (el dato `entregaPorPasos.modosPorOmision`).
//   titulos()                → { retiro, envio, corregir }: los títulos de los botones (de a lo más 20 caracteres).
//   etiquetas()              → las etiquetas de lo que falta (`entregaPorPasos.etiquetas`): nombreRetiro, nombreEnvio, documentoBO, documentoAR, documentoCortoBO, documentoCortoAR, celular, departamento, provincia, ciudad, direccion, aclaracion.
//   leyendaSitio             → la expresión (con la marca `g`) de la leyenda que pega el sitio («El precio final y el envío se confirman por WhatsApp»): en ese texto «envío» no es una elección del cliente (`NS_LEYENDA_SITIO` de B2).
//   entregaDeFichaBase(v)    → la entrega normalizada de la ficha (todos los campos, vacíos si falta); lo da quien incluye la pieza, y con `v` vacío devuelve la base.
//   paraMemoria(texto)       → el texto con los números largos enmascarados, como el que entra a la memoria de la charla (E3b).
// Lo de A2 (core, `nombre-y-documento.js`) que se ASUME, con su forma, todo ya cerrado por el integrador sobre sus propias dependencias (cada función las lleva por dentro):
//   nombreValido(valor, textoCliente, minPalabras, vendibles, conDato) → '' o el nombre validado (envuelve `ndNombreValido(valor, textoCliente, minPalabras, coincide, conDato)` con `coincide = (t) => hay coincidencias de t en `vendibles``).
//   nombreDeSaludo(texto, vendibles)             → no lo usa esta pieza; se acepta por compatibilidad.
//   documentoDelTexto(texto, aceptaSuelto, mercado, celularListo) → { valor, rotulado } (el `ndDocumentoDelTexto`; sin `mercado` ni `celularListo` basta `.valor`).
//   textoLibreValido(texto, max, esCiudad)       → '' o el texto (envuelve `ndTextoLibreValido(texto, max, esCiudad, coincide)` con `coincide = (t) => ep.fraseDeModo(t, true) !== ''`, que el integrador resuelve con la `ep` ya creada).
//   esControl(texto)                             → ¿palabra de control (cortesía, pagar, pedir una persona, pedir un descuento)? (envuelve `ndEsControl` con quierePagar, quiereHablar y pideDescuento).
//   puntuarCoincidencias(texto, vendibles, sinTope) → arreglo de coincidencias con el catálogo (de C-1 o de E3a); la pieza solo mira si trae alguna.
//   fuerte                                       → (opcional) el `Set` de palabras fuertes de A2 (`nd.fuerte`: las de core más los rótulos del documento del comercio); sin él se usa `ND_NO_NOMBRE_FUERTE` de core.
//   quiereHablar y quierePagar NO los usa esta pieza (solo la envoltura de `esControl`).
// =============================================================================
// La pregunta por el PLAZO del envío («¿cuándo sería el envío?», «¿cuánto tarda?») y un dato rotulado (documento o celular con cifras): solo juntos dejan leer los datos de un mensaje con pregunta.
const EP_RE_PLAZO = /\b(?:cuando|cuanto (?:tarda|demora|tardan|demoran)|en cuanto tiempo)\b.*\b(?:envio|despacho|llega|llegan|entrega)/;
const EP_RE_DATO_ROTULADO = /\b(?:dni|doc(?:umento)?|c[eé]dula|ci|cel(?:ular)?|tel(?:[eé]fono)?)\b[\s:.]*\+?\d/i;
const EP_ID_RETIRO = 'entrega:retiro';
const EP_ID_ENVIO = 'entrega:envio';
const EP_ID_CORREGIR = 'pedido:corregir';
// --- LÉXICOS del castellano (no son texto de ningún cliente): lo que reconoce una elección de modo, una consulta o la mención de un dato. ---
const EP_RE_ENVIO_MODO = /\b(envio|envios|enviar|enviarlo|envienlo|enviemelo|enviamelo|mandenlo|mandarlo|domicilio|delivery|courier|encomienda|flota|terminal)\b/;
const EP_RE_RETIRO_MODO = /\b(retiro|retirar|recojo|recoger|recoge|tienda)\b/;
// La COLA de confirmación de un mensaje de datos («Juan Pérez, CI 4412345, Cochabamba ¿está bien?»): no es una pregunta al asistente, es el cliente pidiendo que lo lea.
const EP_COLA_CONFIRMA = /(?<!\s)[,;.]?(?:\s*¿)?\s*(?:est[aá] bien|est[aá] correcto|es correcto|correcto|est[aá] ok|ok|verdad|de acuerdo)\s*\?+\s*$/i;
// El nombre que el cliente DICE con su rótulo («Mi nombre es Hacen Torrez»): son palabras de un nombre, no de una consulta.
const EP_RE_NOMBRE_DICHO = /(?:[Mm]i nombre es|[Mm]e llamo|[Ee]l nombre es|[Mm]i nombre|[Aa] nombre de)\s*:?\s+(?:[A-ZÁÉÍÓÚÑ][\p{L}'.-]*\s*){1,4}/u;
const EP_PREFIJO_FRASE = '(?:(?:hola|buenas|buenos dias|buenas tardes|buenas noches|ok|listo|bueno|no mejor|mejor|entonces|ya|ahora mejor|cambio a|cambiar a|cambiemos a) )*';
const EP_CIERRE_FRASE = '(?: (?:por favor|gracias))?$';
const EP_RE_RETIRO = new RegExp('^' + EP_PREFIJO_FRASE + '(?:(?:lo|la|los|las|me) )?(?:(?:quiero|quisiera|prefiero|voy a|paso a|pasare a) )?(?:(?:lo|la|los|las|me) )?(?:recojo|recoger|recogerlo|recogerla|recogerlos|recogere|retiro|retirar|retirarlo|retirarla|retirarlos|retirare)(?: (?:en|de|por)(?: (?:la|el))? (?:tienda|local|sucursal|persona))?' + EP_CIERRE_FRASE);
const EP_NUCLEO_ENVIO = '(?:envio|envios|enviar|enviarlo|envialo|envienlo|enviamelo|enviemelo|enviarmelo|envien|envie|mandalo|mandenlo|mandamelo|mandenmelo|mandarlo|manden|domicilio|delivery|flota|terminal|encomienda)';
const EP_RE_ENVIO = new RegExp('^' + EP_PREFIJO_FRASE + '(?:(?:quiero|quisiera|prefiero|necesito|pido|con|por|a|en|el|un|mi) )*' + EP_NUCLEO_ENVIO + '(?: (?:por|a|en|de|con))?(?: (?:la |el )?(?:flota|terminal|domicilio|encomienda))?' + EP_CIERRE_FRASE);
const EP_RE_ENVIO_DESTINO = new RegExp('^' + EP_PREFIJO_FRASE + '(?:(?:quiero|quisiera|prefiero|necesito|pido|con|por|el|un|mi|que|me|lo|la|los|las|se) )*' + EP_NUCLEO_ENVIO + '(?: (?:a|hasta|para|en) [a-z]+(?: [a-z]+)?)?(?: (?:por|con) (?:la |el )?(?:flota|terminal|domicilio|encomienda))?' + EP_CIERRE_FRASE);
const EP_RE_NUCLEO_ENVIO = new RegExp('\\b' + EP_NUCLEO_ENVIO + '\\b');
// ¿El último mensaje del asistente PIDIÓ ese dato? Una oración que nombra el dato Y lo pide (con «?» o con un verbo de pedir). Nombrar el dato no basta («a nombre de Ana», «Nombre: Ana» en un resumen no piden nada).
const EP_RE_DATO_PEDIDO = {
  nombre: /\b(?:nombre completo|nombre y apellido|a nombre de quien|(?:tu|su|el|un) nombre|como (?:te llamas|se llama)|quien retira)\b/,
  ciudad: /\bciudad\b/,
  departamento: /\bdepartamento\b/,
  provincia: /\bprovincia\b/,
  direccion: /\bdireccion\b/,
  aclaracion: /\baclaracion\b/,
  documento: /\b(?:carnet|ci|dni|cedula|documento)\b/,
  celular: /\b(?:celular|cel)\b/,
};
const EP_RE_VERBO_PEDIR = /\b(?:indi\w*|dim\w*|dame|damelo|pas\w+|escrib\w*|necesit\w*|falta\w*|cual|podr\w+|puedes|puede|favor|comparte\w*|envi\w+|mand\w+|quisiera saber|elij\w*|seleccion\w*|desea|toque|toca)\b/;
// Los claves de las frases de las preguntas por dato: el par `<clave>Tu` / `<clave>Usted`.
const EP_PREGUNTA_DE = { departamento: 'departamento', provincia: 'provincia', ciudad: 'ciudad', direccion: 'direccion', aclaracion: 'aclaracion' };

function epCrear(d) {
  // ---- Lo que `d` debe traer, comprobado al crear: sin esto, error en voz alta (nunca un valor por omisión que cambie la conducta en silencio). ----
  if (d === null || typeof d !== 'object') throw new Error('epCrear: falta la fábrica de dependencias `d`');
  for (const k of ['norm', 'linea', 'frase', 'usted', 'pasos', 'listas', 'modosPorOmision', 'titulos', 'etiquetas', 'entregaDeFichaBase', 'paraMemoria', 'nombreValido', 'documentoDelTexto', 'textoLibreValido', 'esControl', 'puntuarCoincidencias']) {
    if (typeof d[k] !== 'function') throw new Error('epCrear: falta d.' + k + ' (debe ser una función)');
  }
  if (d.fuerte !== undefined && Object.prototype.toString.call(d.fuerte) !== '[object Set]') throw new Error('epCrear: d.fuerte, si viene, debe ser un Set de palabras (el `fuerte` de la pieza de nombre y documento)');
  if (Object.prototype.toString.call(d.leyendaSitio) !== '[object RegExp]' || d.leyendaSitio.global !== true) throw new Error('epCrear: d.leyendaSitio debe ser una expresión con la marca «g»');
  const norm = (t) => d.norm(t);
  const crudoDe = (t) => String(t === undefined || t === null ? '' : t);
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const F = (clave, valores) => d.frase(clave, valores === undefined ? {} : valores);
  const trato = (usted) => (usted === undefined ? d.usted() !== false : usted !== false);   // `usted` omitido = el trato del comercio
  const fichaBase = (v) => d.entregaDeFichaBase(v);
  // Las etiquetas del dato: una que falta es un error, no un texto vacío.
  const etiqueta = (clave) => {
    const e = d.etiquetas();
    if (!esObjeto(e) || typeof e[clave] !== 'string' || e[clave].trim() === '') throw new Error('Falta la etiqueta «' + clave + '» (entregaPorPasos.etiquetas) en los datos del comercio');
    return e[clave];
  };
  const docCorto = (mercado) => etiqueta(mercado === 'AR' ? 'documentoCortoAR' : 'documentoCortoBO');
  const titulo = (clave) => {
    const t = d.titulos();
    if (!esObjeto(t) || typeof t[clave] !== 'string' || t[clave].trim() === '') throw new Error('Falta el título «' + clave + '» (entregaPorPasos.titulos) en los datos del comercio');
    return t[clave];
  };
  const modosDeDefecto = () => {
    const m = d.modosPorOmision();
    if (!Array.isArray(m) || m.length === 0 || m.some((x) => typeof x !== 'string' || x.trim() === '')) throw new Error('Falta «entregaPorPasos.modosPorOmision» (lista de modos) en los datos del comercio');
    return m;
  };
  // La tabla de pasos del dato (`tabla` opcional: una prueba la reemplaza para demostrar que la lógica no cambia).
  const tablaDePasos = (tabla) => {
    const t = tabla && typeof tabla === 'object' ? tabla : d.pasos();
    for (const k of ['retiro', 'envio_BO', 'envio_AR']) {
      if (!esObjeto(t) || !Array.isArray(t[k]) || t[k].length === 0 || t[k].some((p) => !Array.isArray(p) || p.length === 0 || p.some((x) => typeof x !== 'string' || x === ''))) throw new Error('Falta «entregaPorPasos.pasos.' + k + '» (lista de pasos, cada uno con sus datos) en los datos del comercio');
    }
    return t;
  };

  // ---------------------------------------------------------------------------
  // Las listas cerradas (hoy solo el departamento de Bolivia). Los ids son estables, en minúscula: el texto libre nunca fija un departamento.
  // ---------------------------------------------------------------------------
  function listaDe(dato) {
    const ls = d.listas();
    const l = esObjeto(ls) ? ls[dato] : undefined;
    if (!esObjeto(l) || typeof l.boton !== 'string' || l.boton.trim() === '' || typeof l.titulo !== 'string' || l.titulo.trim() === ''
      || !Array.isArray(l.filas) || l.filas.length === 0 || l.filas.some((p) => !Array.isArray(p) || p.length !== 2 || typeof p[0] !== 'string' || !/^[a-z0-9:_-]+$/.test(p[0]) || typeof p[1] !== 'string' || p[1].trim() === '')) {
      throw new Error('Falta la lista «' + dato + '» (boton, titulo y filas de [id, título]) en los datos del comercio');
    }
    return l;
  }
  function idDeLista(dato, id) {
    return dato === 'departamento' && typeof id === 'string' && listaDe('departamento').filas.some((p) => p[0] === id) ? id : '';
  }
  function tituloDeId(id) {
    const x = listaDe('departamento').filas.find((p) => p[0] === id);
    return x ? x[1] : '';
  }
  function filasDeLista(dato) {
    return dato === 'departamento' ? listaDe('departamento').filas.map((p) => ({ id: p[0], title: p[1] })) : [];
  }
  // Un departamento SOLO sale de la lista: si el mensaje ENTERO es el nombre exacto de una opción (sin tildes ni mayúsculas) vale como si la hubiera tocado. Un texto que solo CONTIENE el nombre nunca fija nada. Devuelve el id o ''.
  function idPorNombreExacto(dato, texto) {
    const n = norm(texto);
    if (n === '') return '';
    const fila = filasDeLista(dato).find((p) => norm(p.title) === n);
    return fila ? fila.id : '';
  }

  // ---------------------------------------------------------------------------
  // El modo de entrega
  // ---------------------------------------------------------------------------
  function esEnvio(modo) { return EP_RE_ENVIO_MODO.test(norm(modo)); }
  function esRetiro(modo) { return EP_RE_RETIRO_MODO.test(norm(modo)) && !esEnvio(modo); }
  // Los modos que declaró el comercio (dato de «Config base», separados por coma). Sin lista (o con el marcador), los de por omisión: el modo nunca es texto libre del cliente.
  function modos(base) {
    const crudo = esObjeto(base) && typeof base.modosDeEntrega === 'string' ? base.modosDeEntrega : '';
    const lista = /^REEMPLAZAR_/.test(crudo.trim()) ? [] : crudo.split(/[,;]+/).map((x) => d.linea(x, 40)).filter((x) => x !== '').slice(0, 10);
    return lista.length ? lista : modosDeDefecto().slice();
  }
  // Mezcla lo que ya se sabía con lo que dijo el cliente este turno. Cada campo: una línea corta; el modo, uno de la lista (sin tildes ni mayúsculas); lo vacío no pisa lo sabido.
  function mezclar(antes, nueva, modosLista) {
    const a = fichaBase(antes);
    const n = esObjeto(nueva) ? nueva : {};
    // Nombre y dirección pasan por el mismo enmascarado de números largos que la memoria de la charla: un NIT o un CI no entra a la ficha.
    const campo = (v, max) => (typeof v === 'string' ? d.paraMemoria(d.linea(v, max)).slice(0, max) : '');
    const salida = Object.assign({}, a);
    const modo = campo(n.modo, 40);
    if (modo !== '') {
      // El modo es SIEMPRE uno de la lista (la del comercio o la de por omisión), comparado por la primera palabra: texto libre del cliente no entra a la ficha ni vuelve al prompt.
      const lista = modosLista.length ? modosLista : modosDeDefecto();
      const primera = (x) => norm(x).split(' ')[0];
      let hallado = lista.find((m) => norm(m) === norm(modo) || primera(m) === primera(modo));
      // «retiro», «recojo», «recoger en tienda» son el mismo modo, y «envío», «flota», «domicilio» también: el modelo no tiene que adivinar la palabra exacta de la lista.
      if (!hallado && esRetiro(modo)) hallado = lista.find((m) => esRetiro(m));
      if (!hallado && esEnvio(modo)) hallado = lista.find((m) => esEnvio(m));
      if (hallado) salida.modo = hallado;
    }
    const nombre = campo(n.nombre, 60);
    if (nombre !== '') salida.nombre = nombre;
    // El documento (cédula o DNI) no pasa por el enmascarado de la memoria: va al pedido, no a la charla.
    const documento = typeof n.documento === 'string' ? n.documento.replace(/[^0-9A-Za-z-]/g, '').slice(0, 15) : '';
    if (documento.length >= 5) salida.documento = documento;
    const celular = typeof n.celular === 'string' ? n.celular.replace(/\D/g, '').slice(0, 15) : '';
    if (celular.length >= 8) salida.celular = celular;
    // La ciudad y la aclaración se guardan TAL CUAL las escribió el cliente (sin enmascarar: una cifra de una referencia no es un documento); las listas, solo con un id de la lista (`entregaDeFichaBase` lo vuelve a comprobar).
    // (un número largo —un documento, un teléfono, un NIT— nunca entra a un texto libre, ni aunque llegue hasta aquí)
    const sinNumeroLargo = (s) => (/\d[\d .-]{4,}\d/.test(s) ? '' : s);
    if (typeof n.ciudad === 'string' && sinNumeroLargo(n.ciudad).trim() !== '') salida.ciudad = d.linea(n.ciudad, 120);
    if (typeof n.aclaracion === 'string' && sinNumeroLargo(n.aclaracion).trim() !== '') salida.aclaracion = d.linea(n.aclaracion, 120);
    if (typeof n.departamento === 'string') salida.departamento = n.departamento;   // '' lo borra el CÓDIGO (una ciudad de otro departamento): vuelve la lista
    // Argentina: la provincia y la dirección son texto del cliente, con las mismas limpiezas que la ciudad (sin números largos, recortadas).
    if (typeof n.provincia === 'string' && sinNumeroLargo(n.provincia).trim() !== '') salida.provincia = d.linea(n.provincia, 120);
    if (typeof n.direccion === 'string' && sinNumeroLargo(n.direccion).trim() !== '') salida.direccion = d.linea(n.direccion, 120);
    return fichaBase(salida);
  }
  // Los BOTONES de entrega: cuando lo único que falta del pedido es el modo, el mensaje lleva los dos botones. Tocar uno escribe el modo SIN llamar al modelo. El modo que escribe es SIEMPRE uno de la lista del comercio
  // (el primero que cumple `esRetiro` o `esEnvio`): un id inventado o un modo que el comercio no ofrece da '' y no cambia nada.
  function modoDeBoton(seleccionId, modosLista) {
    const lista = Array.isArray(modosLista) && modosLista.length ? modosLista : modosDeDefecto();
    if (seleccionId === EP_ID_RETIRO) return lista.find((m) => esRetiro(m)) || '';
    if (seleccionId === EP_ID_ENVIO) return lista.find((m) => esEnvio(m)) || '';
    return '';
  }
  // Los botones que el comercio puede cumplir (los que resuelven a un modo de su lista), en la forma que espera `cmBotones`.
  function botones(modosLista) {
    const b = [];
    if (modoDeBoton(EP_ID_RETIRO, modosLista) !== '') b.push({ id: EP_ID_RETIRO, title: titulo('retiro') });
    if (modoDeBoton(EP_ID_ENVIO, modosLista) !== '') b.push({ id: EP_ID_ENVIO, title: titulo('envio') });
    return b;
  }

  // ---------------------------------------------------------------------------
  // Los pasos y lo que falta
  // ---------------------------------------------------------------------------
  // Los pasos del modo y del país.
  function pasosDe(modo, mercado, tabla) {
    const t = tablaDePasos(tabla);
    if (esRetiro(modo)) return t.retiro;
    return mercado === 'AR' ? t.envio_AR : t.envio_BO;
  }
  // ¿Falta ese dato? (`x` es la entrega normalizada.)
  function datoFalta(dato, x, mercado) {
    if (dato === 'nombre') return x.nombre === '' || (!esRetiro(x.modo) && x.nombre.split(' ').filter((w) => w !== '').length < 2);
    if (dato === 'aclaracion') return false;   // OPCIONAL: nunca bloquea; se pregunta junto a la ciudad
    return Object.prototype.hasOwnProperty.call(x, dato) ? x[dato] === '' : false;
  }
  // Cómo se llama lo que falta (para los textos de estado y las pruebas).
  function etiquetaDeDato(dato, x, mercado) {
    if (dato === 'nombre') return etiqueta(esRetiro(x.modo) ? 'nombreRetiro' : 'nombreEnvio');
    if (dato === 'documento') return etiqueta(mercado === 'AR' ? 'documentoAR' : 'documentoBO');
    if (dato === 'celular') return etiqueta('celular');
    if (['departamento', 'provincia', 'ciudad', 'direccion', 'aclaracion'].indexOf(dato) >= 0) return etiqueta(dato);
    return dato;
  }
  // El primer paso con algo por pedir: { paso (todos sus datos), faltan (los que faltan de él) }, o null si no queda nada. Sin modo no hay pasos.
  function pasoActual(entrega, mercado, tabla) {
    const x = fichaBase(entrega);
    if (x.modo === '') return null;
    for (const paso of pasosDe(x.modo, mercado, tabla)) {
      const faltan = paso.filter((k) => datoFalta(k, x, mercado));
      if (faltan.length) return { paso: paso, faltan: faltan };
    }
    return null;
  }
  // Lo que falta para cerrar la entrega, en el orden de los pasos: etiquetas legibles.
  function falta(e, mercado, tabla) {
    const x = fichaBase(e);
    if (x.modo === '') return [etiqueta('modo')];
    const f = [];
    for (const paso of pasosDe(x.modo, mercado, tabla)) for (const k of paso) if (datoFalta(k, x, mercado) && !f.includes(etiquetaDeDato(k, x, mercado))) f.push(etiquetaDeDato(k, x, mercado));
    return f;
  }
  function completa(e, mercado, tabla) {
    return !!e && falta(e, mercado, tabla).length === 0;
  }
  // ¿Lo ÚNICO que falta es el modo de entrega (hay piezas, ningún QR abierto)? Entonces el mensaje del turno lleva los botones.
  function ofreceBotones(nPiezas, entrega, mercado, modosLista, qrAbierto) {
    if (!(nPiezas > 0) || qrAbierto === true || botones(modosLista).length === 0) return false;
    return fichaBase(entrega).modo === '';   // sin modo, `falta` devuelve solo el modo: es lo único que falta
  }
  // QUÉ DATO PIDE EL CÓDIGO: los datos que faltan del paso actual, del ESTADO de la entrega y nunca del texto del modelo.
  function pide(entrega, mercado, tabla) {
    const p = pasoActual(entrega, mercado, tabla);
    return p ? p.faltan : [];
  }

  // ---------------------------------------------------------------------------
  // Lo que el cliente dice: consulta, modo, ciudad, provincia
  // ---------------------------------------------------------------------------
  function sinConfirmacion(texto) { return crudoDe(texto).replace(EP_COLA_CONFIRMA, ''); }
  // ¿Es una CONSULTA? Por su FORMA: una pregunta («?», un interrogativo o verbo de consulta al inicio tras un saludo, «dónde queda/están/es…») o una palabra de consulta (horario, costo, garantía…). «Dirección» y «ubicación» son consulta
  // cuando se PIDEN («la dirección de la tienda»), no cuando el cliente da la suya («mi dirección es…», «dirección: …»). «Dónde» solo como pregunta, no dentro de una frase («oficina Zona Sur, donde sale a Tarija»).
  function esConsulta(texto) {
    const crudo = sinConfirmacion(crudoDe(texto).replace(d.leyendaSitio, ' ')).replace(EP_RE_NOMBRE_DICHO, ' ');
    if (/[?¿]/.test(crudo)) return true;
    const n = norm(crudo);
    const sin = n.replace(/^(?:(?:hola|buenas|buenos dias|buenas tardes|buenas noches|disculpa|disculpe|perdon|oye|una consulta|consulta) )+/, '');
    if (/^(?:que|cual|cuales|cuanto|cuanta|cuantos|cuantas|como|donde|cuando|quien|quienes|por que|porque|puedo|pueden|se puede|es posible|hay|tienen|tiene|tienes|hacen|hace|aceptan|acepta|venden|vende|atienden|abren|cierran)\b/.test(sin)) return true;
    if (/\bdonde (?:queda|quedan|estan|es|se ubica|se ubican|se encuentra|se encuentran|los encuentro)\b/.test(n)) return true;
    // La dirección que DA el cliente: «mi dirección es…», «dirección: …», «la dirección de envío es Av Corrientes 1234», «Dirección Av Corrientes 1234» (un nombre de calle y un número, no «de la tienda»).
    const propia = /\b(?:mi|nuestra) (?:direccion|ubicacion)\b|\b(?:direccion|ubicacion) (?:exacta )?es\b/.test(n) || /direcci[oó]n(?: exacta)?\s*:/i.test(crudo)
      || /\b(?:direcci[oó]n|ubicaci[oó]n)(?: (?:de|del|para)(?: (?:el|la|mi|su))? (?:env[ií]o|entrega|domicilio|casa|pedido))?(?: es)?:?\s+(?!(?:de|del|la|el|su|tu|las|los)\b)[\p{L}.]+(?:\s+[\p{L}.]+){0,3}\s+\d/iu.test(crudo);
    if (!propia && /\b(?:direccion|ubicacion|ubican|ubicados)\b/.test(n)) return true;
    return /\b(?:horario|horarios|abren|cierran|cuanto|cuanta|cuantos|cuantas|cuesta|cuestan|costo|costos|precio|precios|tarifa|tarifas|garantia|garantias|plazo|plazos|demora|demoran|tarda|tardan|descuento|descuentos|tienen|hacen|aceptan)\b/.test(n);
  }
  // LA FRASE INEQUÍVOCA de elegir el modo: el texto ENTERO (normalizado) es la elección. `conDestino` agrega «a <ciudad>» al final (solo para un tramo de un mensaje de datos).
  // 'retiro' | 'envio' | '': el texto ENTERO es una elección (sin cifras ni «?», 6 palabras o menos).
  function fraseDeModo(texto, conDestino) {
    const crudo = crudoDe(texto);
    if (/[?¿\d]/.test(crudo)) return '';
    const n = norm(crudo);
    const palabras = n === '' ? 0 : n.split(' ').length;
    if (palabras === 0 || palabras > (conDestino === true ? 9 : 6)) return '';
    if (EP_RE_RETIRO.test(n)) return 'retiro';
    if ((conDestino === true ? EP_RE_ENVIO_DESTINO : EP_RE_ENVIO).test(n)) return 'envio';
    return '';
  }
  function modoDeLista(clase, lista) {
    if (clase === 'retiro') return lista.find((m) => esRetiro(m)) || '';
    if (clase === 'envio') return lista.find((m) => esEnvio(m)) || '';
    return '';
  }
  // El modo que dice el mensaje ENTERO (frase inequívoca) y, si no, el de un tramo de un mensaje de DATOS (varios tramos con coma, con un solo modo dicho). Siempre un modo de la lista del comercio.
  function modoDicho(texto, lista, enDatos) {
    // El mensaje ENTERO es la elección, con o sin destino («envíenlo a Cochabamba»): el destino NO se lee del texto: lo pide el código en su paso (departamento por la lista, ciudad aparte).
    const entera = modoDeLista(fraseDeModo(texto, false) || fraseDeModo(texto, true), lista);
    if (entera !== '' || (enDatos !== true && (/[?¿]/.test(String(texto)) || !/\b(?:quiero|quisiera|comprar|compro|llevo|llevar|dame|deme|pedir)\b[^,;]*[,;]/i.test(String(texto))))) return entera;   // Sin que se haya pedido el modo, solo una COMPRA lo trae («quiero 1 parlante, lo recojo en tienda», 16/12/2026); una pregunta no elige
    const tramos = crudoDe(texto).split(/[,;]/).map((x) => x.trim()).filter((x) => x !== '');
    if (tramos.length < 2) return '';
    const clases = new Set(tramos.map((x) => fraseDeModo(x, true)).filter((x) => x !== ''));
    return clases.size === 1 ? modoDeLista(Array.from(clases)[0], lista) : '';
  }
  // El nombre NO es: una cortesía, una intención ni una pieza del catálogo. Las listas de palabras son del core (`ND_NO_NOMBRE_FUERTE`); aquí se une con «palabra de control» y con el catálogo.
  function nombreRechazado(t, vendibles) {
    const ws = norm(t).split(' ').filter((w) => w !== '');
    if (d.esControl(t) || ws.some((w) => (d.fuerte !== undefined ? d.fuerte : ND_NO_NOMBRE_FUERTE).has(w))) return true;
    if (Array.isArray(vendibles) && vendibles.length > 0) { const co = d.puntuarCoincidencias(t, vendibles); if (Array.isArray(co) && co.length > 0) return true; }
    return false;
  }
  // El RÓTULO que el cliente antepone a la ciudad («la ciudad es La Paz», «ciudad: La Paz», «es en La Paz», «a La Paz», «envíalo a La Paz»). Se quita solo del INICIO, sin distinguir mayúsculas ni tildes en el rótulo;
  // la ciudad conserva su escritura original. Los rótulos exigen su conector («ciudad» sola, «Ciudad del Este», «El Alto», «La Paz», «Las Lomas» no se tocan). Si el rótulo no deja nada, devuelve ''.
  const EP_RE_ROTULOS_CIUDAD = [
    /^(?:(?:la|mi|su)\s+)?ciudad(?:\s+de\s+(?:destino|entrega|env[ií]o))?\s*(?::|=|\bes\b)\s*/i,
    /^(?:env[ií]a(?:lo|me|r)?|m[aá]nda(?:lo|me)?|mandar)\s+(?:a|para|hasta)\s+(?:la\s+ciudad\s+de\s+)?/i,
    /^a\s+la\s+ciudad\s+de\s+/i,
    /^(?:es\s+en|ser[ií]a\s+en|ser[ií]a|es|en|a|para|hasta)(?:\s+|$)/i,
  ];
  function sinRotuloDeCiudad(t) {
    let r = String(t).trim();
    for (let i = 0; i < 3; i++) {
      const previo = r;
      for (const re of EP_RE_ROTULOS_CIUDAD) { const q = r.replace(re, ''); if (q !== r) { r = q.trim(); break; } }
      if (r === previo) break;
    }
    return r;
  }
  // LA CIUDAD Y LA ACLARACIÓN OPCIONAL de UN mismo mensaje. La aclaración es lo que viene DESPUÉS de la ciudad, separado por coma, punto y coma o salto de línea, o desde la primera palabra «oficina», «agencia» o «sucursal».
  // Si hay separador o «oficina/agencia/sucursal» y ANTES no queda una ciudad válida, NO se guarda ciudad ni aclaración y el código repregunta la ciudad. Sin separador, todo el texto va como ciudad.
  // Antes de guardar, el texto pasa por las intenciones que el flujo YA detecta (cancelar, pedir una persona, formas de pago, piezas del catálogo, cortesías) y por la palabra del modo de entrega; una ciudad no lleva cifras.
  // Devuelve { ciudad, aclaracion }, ambos '' si el texto no vale como ciudad.
  function ciudadYAclaracion(texto, vendibles) {
    const crudo = crudoDe(texto).replace(/\r/g, '');
    const valido = (t, esCiudad) => {
      const v = d.textoLibreValido(t, 120, esCiudad);
      // La aclaración pasa por las intenciones (pago, persona, descuento…) pero NO por las palabras del modo de entrega («envio por flota» es justo lo que se aclara) ni por el catálogo; la ciudad conserva todas sus reglas.
      if (v === '' || nombreRechazado(esCiudad ? v : norm(v).replace(/\b(?:envios?|recoger|recojo|retiro|retirar)\b/g, ' '), esCiudad ? vendibles : undefined)) return '';
      if (!esCiudad) return v;
      // Una ciudad no lleva cifras ni la palabra del modo de entrega, y una sola palabra que es el rótulo de un dato del flujo («Departamento», «Provincia», «Ciudad:») no es una ciudad.
      const n = norm(v);
      if (/\d/.test(v) || EP_RE_NUCLEO_ENVIO.test(n) || (n.indexOf(' ') < 0 && Object.keys(EP_RE_DATO_PEDIDO).some((k) => EP_RE_DATO_PEDIDO[k].test(n)))) return '';
      return v;
    };
    const corte = /[,;\n]+/.exec(crudo) || /(?:^|\s)(?=(?:oficina|agencia|sucursal)\b)/i.exec(crudo);
    if (corte) {
      const ciudad = valido(sinRotuloDeCiudad(crudo.slice(0, corte.index)), true);
      // La parte de antes vale como ciudad: la aclaración se guarda solo si también vale.
      if (ciudad === '') return { ciudad: '', aclaracion: '' };
      return { ciudad: ciudad, aclaracion: valido(crudo.slice(corte.index + corte[0].length), false) };
    }
    return { ciudad: valido(sinRotuloDeCiudad(crudo), true), aclaracion: '' };
  }
  // «Cochabamba, oficina Zona Sur» ADELANTADO, sin haber tocado la lista (auditoría de la comercial, 23/12/2026, punto 6d): el primer tramo es el nombre exacto de un departamento y la aclaración empieza por
  // oficina, agencia, sucursal, terminal o zona, sin otro destino en el texto. Devuelve { departamento, ciudad, aclaracion } o null.
  function destinoConAclaracion(texto, vendibles) {
    const ca = ciudadYAclaracion(texto, vendibles);
    const id = ca.ciudad === '' || !/^(?:oficina|agencia|sucursal|terminal|zona)\b/.test(norm(ca.aclaracion)) ? '' : idPorNombreExacto('departamento', ca.ciudad);
    return id === '' || !duLugaresDeLaCiudad(texto, listaDe('departamento').filas).every((x) => x === id) ? null : { departamento: id, ciudad: ca.ciudad, aclaracion: ca.aclaracion };
  }
  // ARGENTINA: la provincia, la ciudad y la dirección van en UN mensaje, en ESE orden y separadas por comas, punto y coma o saltos de línea.
  // `pideLista` = lo que falta, en el orden del paso: con un solo dato por pedir el mensaje ENTERO es ese dato; con varios cada tramo es un dato y la dirección (siempre la última) se queda con el resto del mensaje.
  // Con menos tramos que datos se guarda lo que vino, en orden, y el paso repregunta SOLO lo que falta. La provincia y la ciudad pasan por la validación de la ciudad; la dirección, por la del texto libre. Devuelve solo lo válido.
  function provinciaCiudadDireccion(texto, pideLista, vendibles) {
    const crudo = crudoDe(texto).replace(/\r/g, '');
    const tramos = pideLista.length === 1 ? [crudo] : crudo.split(/[,;\n]+/);
    const salida = {};
    pideLista.forEach((k, i) => {
      const t = (k === 'direccion' ? tramos.slice(i).join(', ') : (tramos[i] || '')).trim();
      const v = t === '' ? '' : (k === 'direccion' ? d.textoLibreValido(t, 120, false) : ciudadYAclaracion(t.replace(/[,;\n]+/g, ' '), vendibles).ciudad);
      if (v !== '') salida[k] = v;
    });
    return salida;
  }

  // Un BLOQUE de datos de envío en Argentina («Nombre Dni 33.444.555 Cel … Chubut - Trelew Dirección Belgrano 250 CP 9100», en una línea o en varias, SIN comas; batería de Silvana, CB-34, 19/12/2026). Solo con el rótulo
  // «dirección» y un rótulo de documento o de celular. El documento y el celular los lee el lector de siempre; aquí se separan el código postal, la dirección (lo que sigue al rótulo), «provincia - ciudad» (el guion o la barra) y el nombre
  // (lo que queda delante de la provincia; la provincia se reconoce por la lista `lugares` del comercio, del estado; sin lista, la última palabra). Devuelve { nombre, provincia, ciudad, direccion } con lo que halló, o null si no es un bloque.
  function bloqueDeEnvio(texto, lugares) {
    const t = crudoDe(texto).replace(/\s+/g, ' ').trim();
    if (!/\bdirecci[oó]n\b/i.test(t) || !/\b(?:dni|doc(?:umento)?|c[eé]dula|ci|cel(?:ular)?|tel(?:[eé]fono)?|whats\s?app)\b/i.test(t)) return null;
    let resto = t.replace(/\b(?:dni|doc(?:umento)?|c[eé]dula(?: de identidad)?|ci)\b[\s:.]*\d[\d.\- ]*\d/gi, ' ').replace(/\b(?:cel(?:ular)?|tel(?:[eé]fono)?|whats\s?app)\b[\s:.]*\+?\d[\d\s\-()]*\d/gi, ' ');
    let cp = '';
    resto = resto.replace(/\b(?:c\.?p\.?|c[oó]digo postal)\b[\s:.]*([A-Za-z]?\d{4}[A-Za-z]{0,3})\b/i, (m0, c1) => { cp = c1; return ' '; });
    const k = resto.search(/\bdirecci[oó]n\b/i);
    const antes = resto.slice(0, k).replace(/\s+/g, ' ').trim();
    const dir = resto.slice(k).replace(/^direcci[oó]n\b[\s:.]*/i, '').replace(/\s+/g, ' ').trim();
    const r = {};
    if (dir !== '') r.direccion = cp !== '' ? dir + ', CP ' + cp : dir;
    const m = /^(.*?)\s*[-–/]\s*(.+)$/.exec(antes);
    if (m) {
      r.ciudad = m[2].trim();
      const palabras = m[1].split(' ').filter((w) => w !== '');
      let kProv = 1;
      const normales = palabras.map((w) => norm(w));
      for (const l of (Array.isArray(lugares) ? lugares : []).map((x) => String(x).split(' ')).sort((x, y) => y.length - x.length)) {
        if (l.length < palabras.length && normales.slice(normales.length - l.length).join(' ') === l.join(' ')) { kProv = l.length; break; }
      }
      r.provincia = palabras.slice(palabras.length - kProv).join(' ');
      const nombre = palabras.slice(0, palabras.length - kProv).join(' ');
      if (nombre.split(' ').filter((w) => w !== '').length >= 2 && !/\d/.test(nombre)) r.nombre = nombre;
    }
    return r;
  }

  // ---------------------------------------------------------------------------
  // LO QUE ESTE TURNO AGREGA A LA ENTREGA. `nueva` es la `entrega` del modelo (dato no confiable; solo se lee su `nombre` y su `documento`); `estado` = { esperaNombre, esperaDocumento, esperaDepartamento, esperaProvincia, esperaCiudad,
  // esperaDireccion, esperaAclaracion, modoPedido, mercado, vendibles } sale de la ficha (`pide`). Devuelve { entrega (solo lo aceptado, para `mezclar`), consulta, reconocido, modoRechazado, contradice }: `reconocido` es que el CÓDIGO leyó
  // un dato (el modo, el documento, una opción de lista, la ciudad o la aclaración) y entonces un `quiereHablar` del modelo no desvía el pedido; un nombre NUNCA lo vuelve reconocido.
  // UN DATO POR PASO: solo se acepta lo que el código pidió en su último mensaje (`pide`); lo que el cliente adelante no se guarda. Excepciones acotadas: el modo (frase inequívoca) y el documento CON su rótulo.
  // ---------------------------------------------------------------------------
  function entregaDeTurno(nueva, antes, texto, modosLista, estado) {
    const m = esObjeto(nueva) ? nueva : {};
    const a = fichaBase(antes);
    const st = esObjeto(estado) ? estado : {};
    let crudo = sinConfirmacion(texto);
    const nulo = { entrega: {}, consulta: false, reconocido: false, modoRechazado: false };
    // El mensaje del SITIO: «envío» ahí no es una elección del cliente.
    if (crudo.replace(d.leyendaSitio, ' ') !== crudo) return nulo;
    if (esConsulta(texto)) {
      // Una consulta nunca es un dato, salvo en UN caso (batería de Silvana, CB-35, 19/12/2026): datos rotulados (documento o celular) seguidos de UNA pregunta por el plazo del envío («…, DNI 2876, cel 11… Y cuándo sería el envío?»).
      // Se leen los datos y la pregunta queda para quien arma el mensaje (el plazo lo contesta «Decidir turno» con el texto del comercio). Cualquier otra pregunta sigue siendo consulta y no captura nada.
      const oraciones = crudoDe(texto).split(/(?<=[.!?])\s+/);
      const preguntas = oraciones.filter((o) => /[?¿]/.test(o));
      const sinPregunta = oraciones.filter((o) => !/[?¿]/.test(o)).join(' ').trim();
      if (!(preguntas.length === 1 && EP_RE_PLAZO.test(norm(preguntas[0])) && sinPregunta !== '' && !esConsulta(sinPregunta) && EP_RE_DATO_ROTULADO.test(sinPregunta))) return Object.assign({}, nulo, { consulta: true });
      crudo = sinConfirmacion(sinPregunta);
    }
    const lista = modosLista.length ? modosLista : modosDeDefecto();
    const n = {};
    let porCodigo = false;
    const dicho = modoDicho(crudo, lista, st.modoPedido === true && a.modo === '');
    let modo = a.modo;
    if (dicho !== '' && dicho !== a.modo) { modo = dicho; n.modo = dicho; porCodigo = true; }
    const modoRechazado = typeof m.modo === 'string' && m.modo.trim() !== '' && n.modo === undefined && a.modo === '';
    const envio = esEnvio(modo);
    // Un mensaje de DATOS del retiro («recojo, Ana Pérez») en el que se fijó el modo que el asistente acababa de pedir: el nombre viene en ese mismo mensaje. En el envío los datos se piden de a uno.
    const enDatos = st.modoPedido === true && n.modo !== undefined && /[,;]/.test(crudo) && esRetiro(modo);
    // El nombre: solo si el asistente lo pidió. Un nombre ya capturado NO se pisa (solo «Corregir datos» lo borra); la excepción es el envío con un nombre de una sola palabra, que aún no sirve y se completa.
    const bloque = esEnvio(modo) && st.mercado === 'AR' ? bloqueDeEnvio(crudo, st.lugares) : null;   // el bloque rotulado de Argentina trae también el nombre
    const pidioNombre = st.esperaNombre === true || enDatos || (bloque !== null && bloque.nombre !== undefined);
    const nombreAbierto = a.nombre === '' || (envio && a.nombre.split(' ').filter((w) => w !== '').length < 2);
    // El documento (cédula o DNI) se lee ANTES que el nombre: en un paso de dos datos («Ana Pérez 4412345», «4412345 Ana Pérez», «Ana Pérez, CI 4412345») el documento es el tramo con forma de número y el nombre es el resto.
    const pidioDoc = st.esperaDocumento === true || enDatos;
    // El CELULAR se lee por código (`celExtraer`, de `core/texto/celular.js`, por mercado) y SE QUITA del texto antes de leer el documento y el nombre: «Ana Pérez 4412345 cel 71234567» da los tres datos en un turno, también con rótulos, comas o saltos de línea.
    let cel = celExtraer(crudo, st.mercado);
    // Con el celular YA guardado y el documento por pedir, otro número suelto (sin rótulo) con forma de celular es el DOCUMENTO (un CI de 8 cifras que empieza con 6 o 7): sin esto el código lo tomaba por celular y volvía a pedir el CI sin fin.
    if (a.celular !== '' && a.documento === '' && pidioDoc && cel.valor !== '' && cel.rotulado === false && cel.valor !== a.celular) cel = { valor: '', rotulado: false, resto: crudo };
    const limpio = cel.resto;
    const dd = modo !== '' ? d.documentoDelTexto(limpio, pidioDoc, st.mercado, a.celular !== '' || cel.valor !== '') : { valor: '', rotulado: false };
    // `conDato` (el mensaje trae un documento o un celular) o `respondeNombre` (el código PIDIÓ el nombre y no es consulta): solo entonces el nombre del modelo con mayúsculas mezcladas («Ana pérez») vale.
    const conDato = dd.valor !== '' || cel.valor !== ''; const respondeNombre = st.esperaNombre === true && !esConsulta(limpio);
    let nombre = '';
    if (pidioNombre && nombreAbierto && modo !== '') {
      const min = esRetiro(modo) ? 1 : 2;
      nombre = d.nombreValido(m.nombre, limpio, min, st.vendibles, conDato || respondeNombre);
      // Sin lo que devolvió el modelo, el nombre es EL RESTO del mensaje una vez quitados el celular, el tramo numérico y su rótulo (se valida igual: tramo contiguo, sin cortesías ni intenciones).
      if (nombre === '' && conDato) {
        const resto0 = limpio.replace(/\b(?:c\.?i\.?|dni|carnet(?: de identidad)?|c[eé]dula(?: de identidad)?)\b/gi, ' ').replace(dd.valor, ' ');
        const resto = resto0.replace(/[\s,;:.-]+/g, ' ').trim();
        // Aquí el resto pasa por las MISMAS listas del validador (cortesías, asentimientos, intenciones y `ND_NO_NOMBRE_COMUN`): «Ya te paso», «Está bien», «Listo, gracias» no son nombres aunque acompañen un dato.
        nombre = /\p{L}\.\p{L}/u.test(resto0) ? '' : d.nombreValido(resto, resto, min, st.vendibles, true);   // con punto interno («juan.perez.com») no hay nombre
        // Lo que sobra de una frase («mi carnet es 1234567» deja «mi es») no es un nombre: una palabra de esa frase lo descarta (las minúsculas ya no: «ana pérez» vale).
        if (nombre !== '' && nombre.split(' ').some((w) => /^(?:mi|mis|es|son|su|tu|nro|numero|num)$/.test(norm(w)) || ND_NO_NOMBRE_COMUN.has(norm(w)))) nombre = '';
      }
    }
    if (bloque !== null && bloque.nombre !== undefined && nombreAbierto && modo !== '') nombre = d.nombreValido(bloque.nombre, bloque.nombre, 2, st.vendibles, true);   // el nombre del bloque rotulado
    if (nombre !== '' && utCapitalizarNombre(nombre) !== a.nombre) n.nombre = utCapitalizarNombre(nombre);
    if (modo !== '') {
      // El documento (cédula o DNI), en el envío y en el retiro: con su rótulo en cualquier momento, o suelto solo si el código lo pidió. Lo ya capturado solo se sobrescribe si se pidió o el cliente lo rotula.
      if (dd.valor !== '') {
        if (dd.valor !== a.documento && (a.documento === '' || pidioDoc || dd.rotulado)) { n.documento = dd.valor; if (dd.rotulado) porCodigo = true; }
      } else if (a.documento === '' && pidioDoc) {
        const dm = d.documentoDelTexto(typeof m.documento === 'string' ? m.documento : '', true).valor;
        if (dm !== '' && norm(crudo).replace(/ /g, '').includes(dm.replace(/\D/g, ''))) n.documento = dm;
      }
      // El celular: con su rótulo en cualquier momento, o suelto solo mientras el código pide los datos de quien recoge. Lo ya capturado solo se sobrescribe si se pidió o el cliente lo rotula.
      if (cel.valor !== '' && cel.valor !== a.celular && (cel.rotulado || pidioDoc || pidioNombre || st.esperaCelular === true) && (a.celular === '' || st.esperaCelular === true || cel.rotulado)) { n.celular = cel.valor; porCodigo = true; }
    }
    if (envio) {
      // Las listas: solo por el nombre exacto de una opción, y solo si el código la pidió.
      if (st.esperaDepartamento === true && a.departamento === '') { const id = idPorNombreExacto('departamento', crudo); if (id !== '') { n.departamento = id; porCodigo = true; } }
      // La ciudad y la aclaración opcional (en el mismo mensaje): el texto TAL CUAL, solo si el código pidió la ciudad y el mismo mensaje no era un documento rotulado.
      const eraDocumento = n.documento !== undefined && n.documento !== a.documento;
      if (bloque !== null && st.mercado === 'AR') {
        // El bloque rotulado: cada dato por su línea y solo lo que aún falta (no se pisa lo capturado); la validez la dan los mismos validadores de siempre.
        if (a.provincia === '' && bloque.provincia !== undefined) { const v = ciudadYAclaracion(bloque.provincia, st.vendibles).ciudad; if (v !== '') n.provincia = v; }
        if (a.ciudad === '' && bloque.ciudad !== undefined) { const v = ciudadYAclaracion(bloque.ciudad, st.vendibles).ciudad; if (v !== '') n.ciudad = v; }
        if (a.direccion === '' && bloque.direccion !== undefined) { const v = d.textoLibreValido(bloque.direccion, 120, false); if (v !== '') n.direccion = v; }
        porCodigo = true;
      } else if (!eraDocumento && st.mercado === 'AR') {
        // Argentina: provincia, ciudad y dirección en un mensaje (solo lo que el código pidió y aún falta).
        const ar = provinciaCiudadDireccion(crudo, ['provincia', 'ciudad', 'direccion'].filter((k) => st['espera' + k.charAt(0).toUpperCase() + k.slice(1)] === true && a[k] === ''), st.vendibles);
        if (Object.keys(ar).length > 0) { Object.assign(n, ar); porCodigo = true; }
      } else if (!eraDocumento && st.esperaCiudad === true && a.ciudad === '') {
        const ca = ciudadYAclaracion(crudo, st.vendibles), lugares = a.departamento === '' ? [] : duLugaresDeLaCiudad(crudo, listaDe('departamento').filas);   // UN destino por envío (pieza común `destino-unico.js`)
        if (ca.ciudad !== '' && lugares.every((id) => id === a.departamento)) { n.ciudad = ca.ciudad; if (ca.aclaracion !== '') n.aclaracion = ca.aclaracion; porCodigo = true; } else if (lugares.length === 1 && lugares[0] !== a.departamento) { n.departamento = ''; porCodigo = true; }   // dos departamentos: se repregunta la ciudad; otro departamento: vuelve la lista
      }
    }
    // El paso del nombre y la cédula: si el CÓDIGO leyó los DOS en este turno, el turno está resuelto por código y un `quiereHablar` del modelo no lo desvía (el cliente ve el resumen y «Corregir datos»).
    if (n.nombre !== undefined && n.documento !== undefined) porCodigo = true;
    // Si el modelo propone un valor DISTINTO al que quedó guardado (ya capturado y el código no lo cambió), su texto («cambié su nombre a…») ya no es cierto: el turno se arma con el estado.
    const quedo = Object.assign({}, a, n);
    const clave = (k, v) => (k === 'documento' ? String(v).replace(/\D/g, '') : norm(v));
    const campos = envio ? ['nombre', 'documento'] : ['nombre'];
    const contradice = campos.some((k) => typeof m[k] === 'string' && m[k].trim() !== '' && quedo[k] !== '' && clave(k, m[k]) !== clave(k, quedo[k]));
    return { entrega: n, consulta: false, reconocido: porCodigo, modoRechazado: modoRechazado, contradice: contradice };
  }
  // ¿El último mensaje del asistente PIDIÓ ese dato (`clase`: nombre, ciudad, documento…)? Es la PREGUNTA real: una oración que nombra el dato Y lo pide (con «?» o con un verbo de pedir).
  function pidioDato(textoAsistente, clase) {
    const re = EP_RE_DATO_PEDIDO[clase];
    if (!re) return false;
    return crudoDe(textoAsistente).split(/(?<=[.!?\n])\s+/).some((oracion) => re.test(norm(oracion)) && (/[?¿]/.test(oracion) || EP_RE_VERBO_PEDIR.test(norm(oracion))));
  }

  // ---------------------------------------------------------------------------
  // Las preguntas del código y lo que ve el cliente
  // ---------------------------------------------------------------------------
  // La pregunta de cada dato (la escribe el código; el modelo no pregunta los datos de la entrega). Cada una está en las DOS formas (`<clave>Tu` / `<clave>Usted`); nunca una mezcla en un mismo mensaje.
  function preguntaDeDato(dato, x, mercado, usted) {
    const par = trato(usted) ? 'Usted' : 'Tu';
    let clave = '';
    if (Object.prototype.hasOwnProperty.call(EP_PREGUNTA_DE, dato)) clave = EP_PREGUNTA_DE[dato];
    else if (dato === 'nombre') clave = esRetiro(x.modo) ? 'nombreRetiro' : 'nombreEnvio';
    else if (dato === 'documento') clave = mercado === 'AR' ? 'documentoAR' : 'documentoBO';
    return clave === '' ? '' : F('entregaPregunta_' + clave + par);
  }
  // La pregunta del paso actual: los datos de un paso JUNTO se preguntan juntos, pero solo los que FALTAN (más la aclaración opcional mientras falte su ciudad). '' si no queda nada.
  function preguntaDelPaso(entrega, mercado, tabla, usted) {
    const p = pasoActual(entrega, mercado, tabla);
    if (!p) return '';
    const x = fichaBase(entrega);
    const par = trato(usted) ? 'Usted' : 'Tu';
    const datos = p.paso.filter((k) => p.faltan.includes(k) || (k === 'aclaracion' && x.aclaracion === '' && p.faltan.includes('ciudad')));
    // Argentina, con la provincia, la ciudad y la dirección por pedir: UNA sola pregunta, con el formato que el código lee (separadas por comas, en ese orden). Si ya hay alguno, se pide SOLO lo que falta (abajo).
    if (datos.length === 3 && datos[0] === 'provincia') return F('entregaPreguntaProvCiudadDir' + par);
    // Nombre completo, documento y celular de quien recoge (envío y recojo): UNA sola pregunta. Con los tres por pedir, la lista en viñetas; si ya hay alguno, «Ya anoté…» y se pide SOLO lo que falta.
    const quien = datos.filter((k) => k === 'nombre' || k === 'documento' || k === 'celular');
    if (quien.length > 0) {
      const doc = docCorto(mercado);
      const nombreDe = (k) => (k === 'nombre' ? F('entregaDatoNombre') : (k === 'documento' ? F('entregaDatoDocumento', { DOC: doc }) : F('entregaDatoCelular')));
      if (quien.length === 3) return F('entregaPreguntaTresDatos' + par, { DOC: doc });
      const otros = [x.documento !== '' ? F('entregaAnotoDocumento', { DOC: doc, VALOR: x.documento }) : '', x.celular !== '' ? F('entregaAnotoCelular', { VALOR: x.celular }) : ''].filter((s) => s !== '').join(', ');
      const hay = ((x.nombre !== '' ? F('entregaAnotoNombre', { NOMBRE: x.nombre }) : '') + (otros !== '' ? F('entregaAnotoOtros', { OTROS: otros }) : '')).trim();
      const resto = quien.length === 1
        ? F(quien[0] === 'celular' ? 'entregaFaltaUnoCelular' : 'entregaFaltaUno', { DATO: nombreDe(quien[0]) })
        : F('entregaFaltanVarios', { N: quien.length, DATOS: quien.map(nombreDe).join(F('entregaConectorY')) });
      return (hay !== '' ? F('entregaYaAnote', { HAY: hay }) : '') + resto;
    }
    return datos.map((k) => preguntaDeDato(k, x, mercado, usted)).filter((s) => s !== '').join(' ');
  }
  // Lo que el mensaje del turno lleva ADEMÁS del texto, según lo que se pide: una lista (solo el departamento de Bolivia) o nada (texto). Solo cuando se pide UN dato; un paso con varios datos va como texto.
  function interactivoDePide(pideLista) {
    if (!Array.isArray(pideLista) || pideLista.length !== 1 || pideLista[0] !== 'departamento') return null;
    const l = listaDe('departamento');
    return { tipo: 'lista', dato: 'departamento', boton: l.boton, titulo: l.titulo, filas: filasDeLista('departamento') };
  }
  // El lugar de destino de un envío: la provincia (Argentina) o el título del departamento (Bolivia).
  function lugar(x, mercado) {
    return mercado === 'AR' ? x.provincia : tituloDeId(x.departamento);
  }
  // La dirección del pedido para el servidor (`pqrEntrega` la recorta a 200): en un retiro, a nombre de quién; en un envío, quién recoge, su documento y el destino, para que la tienda cotice y despache.
  function direccionPedido(e, mercado) {
    const x = fichaBase(e);
    // El celular viaja al pedido junto al documento, en el envío y en el retiro; `pqrEntrega` común solo lleva tipo y dirección. Un dato vacío no se anota.
    const quien = [];
    if (x.documento !== '') quien.push(F('entregaPedidoDocumento', { DOC: docCorto(mercado), VALOR: x.documento }));
    if (x.celular !== '') quien.push(F('entregaPedidoCelular', { VALOR: x.celular }));
    const partes = esRetiro(x.modo) ? [F('entregaPedidoRetira', { NOMBRE: x.nombre })].concat(quien) : [x.nombre].concat(quien, [lugar(x, mercado), x.ciudad, x.direccion, x.aclaracion]);
    return partes.filter((p) => p !== '').join(', ').slice(0, 200);
  }
  // Los DATOS que el cliente ve antes del QR (resumen del pedido listo): el modo, el nombre y, en el envío, el destino, el documento y la aclaración. Solo lo capturado.
  function datosResumen(e, mercado, direccionTienda, mapaTienda) {
    const x = fichaBase(e);
    const l = [];
    if (x.modo !== '') l.push(F('entregaResumenModo', { VALOR: x.modo }));
    if (x.nombre !== '' && !esRetiro(x.modo) && mercado === 'AR') { let r = ''; try { r = F('entregaResumenRecibeAR', { VALOR: x.nombre }); } catch (e) { r = ''; } if (r !== '') l.push(r); else l.push(F('entregaResumenRecoge', { VALOR: x.nombre })); } else if (x.nombre !== '') l.push(F(esRetiro(x.modo) ? 'entregaResumenRetira' : 'entregaResumenRecoge', { VALOR: x.nombre }));   // CB-34: en Argentina «Recibe: <nombre>» (solo si el comercio trae la frase; los demás no cambian)
    if (x.documento !== '') l.push(F('entregaResumenDocumento', { DOC: docCorto(mercado), VALOR: x.documento }));
    if (x.celular !== '') l.push(F('entregaResumenCelular', { VALOR: x.celular }));
    // Con el RETIRO en tienda el resumen trae la dirección de la tienda y su «Ver ubicación» (el dato del comercio; sin dato, nada inventado).
    if (esRetiro(x.modo) && typeof direccionTienda === 'string' && direccionTienda.trim() !== '') l.push(F('entregaResumenRetiraEn', { VALOR: direccionTienda.trim() }));
    if (esRetiro(x.modo) && typeof mapaTienda === 'string' && mapaTienda !== '') l.push(F('entregaResumenUbicacion', { VALOR: mapaTienda }));
    if (!esRetiro(x.modo)) {
      if (mercado === 'AR') { if (x.provincia !== '') l.push(F('entregaResumenProvincia', { VALOR: x.provincia })); } else if (x.departamento !== '') l.push(F('entregaResumenDepartamento', { VALOR: tituloDeId(x.departamento) }));
      if (x.ciudad !== '') l.push(F('entregaResumenCiudad', { VALOR: x.ciudad }));
      if (x.direccion !== '') l.push(F('entregaResumenDireccion', { VALOR: x.direccion }));
      if (x.aclaracion !== '') l.push(F('entregaResumenAclaracion', { VALOR: x.aclaracion }));
    }
    return l.length ? F('entregaResumenTitulo') + '\n' + l.join('\n') : '';
  }
  // El documento (CI o DNI) en un texto que se REPORTA: sus cifras salen enmascaradas aunque estén escritas con separadores («4.412.345», «4 412 345», «4-412-345»).
  function enmascararDocumento(texto, documento) {
    return celEnmascararNumero(texto, documento, F('entregaMascaraDocumento'));
  }
  // El documento y el celular de la entrega en un texto que se REPORTA (registros y eventos). Se enmascaran los datos de las DOS fichas, la de este turno y la anterior: la pregunta del paso repite lo ya dado aunque el turno no traiga `entrega`.
  function enmascararContacto(texto, entrega, entregaAntes) {
    let t = crudoDe(texto);
    for (const e of [entrega, entregaAntes]) {
      const x = fichaBase(e);
      t = celEnmascararNumero(enmascararDocumento(t, x.documento), x.celular, F('entregaMascaraCelular'));
    }
    return t;
  }
  // `conCelular`: solo el AVISO al comercio lleva el celular de quien recoge; el «Entrega:» que ve el cliente queda sin él.
  function entregaTexto(e, conCelular) {
    const x = fichaBase(e);
    const cel = conCelular === true && x.celular !== '' ? F('entregaTextoCelular', { VALOR: x.celular }) : '';
    const partes = (esRetiro(x.modo) ? [x.modo, x.nombre, cel] : [x.direccion, x.ciudad, x.provincia !== '' ? x.provincia : tituloDeId(x.departamento), x.modo, x.aclaracion, x.nombre, cel]).filter((p) => p !== '');
    return partes.length ? partes.join(' · ') : F('entregaTextoACoordinar');
  }

  return {
    esEnvio, esRetiro, modos, mezclar, modoDeBoton, botones, ofreceBotones, sinConfirmacion, esConsulta, fraseDeModo, modoDicho, ciudadYAclaracion, destinoConAclaracion, provinciaCiudadDireccion, entregaDeTurno, pidioDato,
    pasosDe, datoFalta, etiquetaDeDato, pasoActual, falta, completa, pide, preguntaDeDato, preguntaDelPaso, interactivoDePide, lugar, direccionPedido, datosResumen, enmascararDocumento, enmascararContacto, entregaTexto,
    filasDeLista, idDeLista, tituloDeId,
  };
}
