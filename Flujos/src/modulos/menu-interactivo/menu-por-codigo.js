// =============================================================================
// MENU INTERACTIVO POR DATOS, ANTES DEL AGENTE (nodo «Menú por código», prefijo `mi`; 29/11/2026)
// =============================================================================
// Se pega DETRAS de `core/sin-agente/mensajes.js`, `core/texto/parrafos.js`, `core/conversacion/aviso-recepcion.js`, `core/sin-agente/avisos.js`
// (la red comun de palabras prohibidas) y `modulos/cobros/cobro-de-demostracion.js` (en ese orden). Es un nodo Code «run once for all items»: sin `require`, `URL`, `Buffer` ni `crypto`,
// no llama a la red y no conoce a ningun cliente. Nunca un texto ni un nombre de cliente: el menu ENTERO es un dato del tenant (`menu`, que el
// armado escribe en «Config base» desde `admin/scripts/datos/<tenant>/config-base.json` y llega por el item).
//
// SIN EL DATO `menu` EL NODO NO HACE NADA: devuelve cada item tal cual llego. Un flujo que no lo declara queda igual turno a turno.
// Con un dato INVALIDO tampoco actua: deja pasar el turno y lo anota en `avisos` (`menu_invalido: …`), sin romperlo.
//
// EL DATO: { saludo (1 a 1024), boton (1 a 20), titulo? (hasta 24, el de la seccion), filas: de 1 a 10 de
//            { id, titulo (1 a 24), descripcion? (hasta 72), accion: 'responder' | 'recepcion' | 'cobro', texto? (hasta 1024), campos? (solo `cobro`) } }
// Son los limites de la Cloud API de Meta para una lista. Aqui se RECHAZA lo que no cabe: no se recorta en silencio el texto de un comercio.
//
// QUE HACE (sin llamar al modelo):
//   - el primer mensaje de texto de una conversacion (24 h por numero) y todo saludo reciben el saludo mas la lista;
//   - el toque de una fila (`mi:<id>`) se resuelve por codigo; un toque viejo (un id que ya no existe) recibe la lista otra vez;
//   - `responder`: el texto del dato, en parrafos;
//   - `recepcion`: pasar con una persona = el boton para escribirle directo MAS el aviso al negocio (el «quien» lo escribe `apCliente` de core);
//   - `cobro`: delega en la pieza comun `cobro-de-demostracion.js`; si no se puede (cobro real, sin rotulo o sin imagen), pasa con una persona;
//   - el texto libre va al agente.
//
// SALIDA: el MISMO item con `porCodigo`, `mensajeCodigo` ({ payload, texto, respaldo }), `respuesta`, `memoriaCliente`, `memoriaAsistente`; cuando
// hay aviso, `avisarDueno` y `textoAvisoTransferencia` (el camino de aviso que el lienzo ya tiene) y `avisoPlantilla` (la plantilla de core, o null).
// Cuando responde a una imagen (el comprobante de demostracion) apaga `esMedioVisual` para que el turno no entre ademas a la rama de medios.
// COSTO: 0 mensajes agregados por turno (el codigo reemplaza la respuesta del agente); 1 aviso al negocio por derivacion o por comprobante.

const MI_PREFIJO = 'mi:';
const MI_ACCIONES = ['responder', 'recepcion', 'cobro'];
const MI_CONVERSACION_MS = 24 * 60 * 60 * 1000;
const MI_TOPE_NUMEROS = 2000;
const MI_TITULO_SECCION = 'Opciones';
const MI_TOQUE_VIEJO = 'Esa opción salió del menú. Elige una de estas.';
const MI_TEXTO_RECEPCION = 'Te paso con una persona del equipo. Toca el botón para escribirle directo.';
const MI_TEXTO_SIN_COBRO = 'Para ver el cobro, toca el botón y escríbele directo a una persona del equipo.';

// «SOLO SE OFRECE LO QUE SE CUMPLE» (B3a, 29/11/2026): el texto de una fila `recepcion` sale ANTES de que se intente el aviso, y el aviso sale
// UNA vez por telefono cada 24 h; en el segundo toque (o si Meta lo rechaza) no hay aviso. Por eso ese texto NUNCA anuncia que se aviso a nadie
// ni que alguien escribira, llamara o atendera: solo ofrece el boton para escribir directo (como `Procesar respuesta` con una transferencia
// repetida). Un dato que lo anuncia no se acepta. Lineal: alternativas sin cuantificadores anidados.
const MI_ANUNCIA_AVISO = /(?<![\p{L}])(?:avis[eé]|avisamos|avisaremos|avisar[eé]|avisado|notifiqu[eé]|notificamos|notificado|(?:te|le)\s+(?:van\s+a\s+|vamos\s+a\s+|va\s+a\s+)?(?:contactar|llamar|escribir|atender)(?:[aá]n?|emos|[eé])?(?![\p{L}])|te\s+(?:contacta|llama|escribe|atiende)(?:r[aá]n?)?(?![\p{L}])|est[aá]n?\s+al\s+tanto|se\s+comunicar[aá]n?|te\s+atenderemos|muy\s+pronto|en\s+breve)/iu;
const miTextoDe = (v) => (typeof v === 'string' ? v.trim() : '');

// El dato tal como llega: un objeto, o el TEXTO JSON que escribe el armado. Lo que no se entiende es `undefined`; lo ausente, `null`.
function miLeer(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'string') {
    try { return JSON.parse(v); } catch (e) { return undefined; }
  }
  return v;
}

// LAS MARCAS DEL GUION (22/12/2026): `{NEGOCIO}`, `{DIRECCION}` y `{HORARIO}` en el saludo, el titulo y el texto de las filas se reemplazan, literal, por el nombre, la direccion y el horario de la
// consola (`it.nombreNegocio`, `it.direccion`, `it.horarioAtencion`, ya combinados con «Config base» por «Config del negocio»). Nada se recorta: si tras reemplazar algo no cabe, `miValidar` lo rechaza como siempre,
// salvo el titulo de la seccion, que con una marca y mas de 24 caracteres vuelve al titulo por defecto. Marca con valor vacio: se quita sin dobles espacios. Sin marcas, el dato sale igual.
// UNA sola pasada: un valor que contiene otra marca NO se vuelve a expandir; con funcion, `$&` y llaves del valor salen literales.
const MI_MARCAS = { NEGOCIO: 'nombreNegocio', DIRECCION: 'direccion', HORARIO: 'horarioAtencion' };
function miMarcas(texto, it) {
  if (typeof texto !== 'string') return texto;
  let vacia = false;
  const t = texto.replace(/\{(NEGOCIO|DIRECCION|HORARIO)\}/g, (_, k) => {
    const valor = miTextoDe(it[MI_MARCAS[k]]);
    if (valor === '') vacia = true;
    return valor;
  });
  return vacia ? t.replace(/ {2,}/g, ' ') : t;
}
function miExpandir(dato, it) {
  if (dato === null || typeof dato !== 'object' || Array.isArray(dato)) return dato;
  const sale = Object.assign({}, dato);
  sale.saludo = miMarcas(dato.saludo, it);
  if (typeof dato.titulo === 'string') {
    const t = miMarcas(dato.titulo, it);
    sale.titulo = t !== dato.titulo && miTextoDe(t).length > 24 ? MI_TITULO_SECCION : t;
  }
  if (Array.isArray(dato.filas)) {
    sale.filas = dato.filas.map((f) => (f !== null && typeof f === 'object' && !Array.isArray(f) && typeof f.texto === 'string' ? Object.assign({}, f, { texto: miMarcas(f.texto, it) }) : f));
  }
  return sale;
}

// Valida el dato. Devuelve `{ ok: true, menu }` (normalizado) o `{ ok: false, motivo }`.
function miValidar(dato) {
  const mal = (motivo) => ({ ok: false, motivo: motivo });
  if (dato === null || typeof dato !== 'object' || Array.isArray(dato)) return mal('no es un objeto');
  const saludo = miTextoDe(dato.saludo);
  if (saludo === '' || saludo.length > 1024) return mal('saludo vacio o de mas de 1024');
  const boton = miTextoDe(dato.boton);
  if (boton === '' || boton.length > 20) return mal('boton vacio o de mas de 20');
  const titulo = dato.titulo === undefined ? MI_TITULO_SECCION : miTextoDe(dato.titulo);
  if (titulo === '' || titulo.length > 24) return mal('titulo de la seccion vacio o de mas de 24');
  if (!Array.isArray(dato.filas) || dato.filas.length < 1) return mal('sin filas');
  if (dato.filas.length > 10) return mal('mas de 10 filas');
  const filas = [];
  const vistos = {};
  for (let i = 0; i < dato.filas.length; i++) {
    const f = dato.filas[i];
    const n = 'fila ' + (i + 1);
    if (f === null || typeof f !== 'object' || Array.isArray(f)) return mal(n + ': no es un objeto');
    const id = typeof f.id === 'string' ? f.id : '';
    if (!/^[a-z0-9_-]{1,40}$/.test(id)) return mal(n + ': id invalido');
    if (vistos[id] === true) return mal(n + ': id repetido');
    vistos[id] = true;
    const t = miTextoDe(f.titulo);
    if (t === '' || t.length > 24) return mal(n + ': titulo vacio o de mas de 24');
    const d = f.descripcion === undefined ? '' : (typeof f.descripcion === 'string' ? f.descripcion.trim() : null);
    if (d === null || d.length > 72) return mal(n + ': descripcion de mas de 72 o que no es texto');
    if (MI_ACCIONES.indexOf(f.accion) < 0) return mal(n + ': accion desconocida');
    const x = f.texto === undefined ? '' : (typeof f.texto === 'string' ? f.texto.trim() : null);
    if (x === null || x.length > 1024) return mal(n + ': texto de mas de 1024 o que no es texto');
    if (f.accion === 'responder' && x === '') return mal(n + ': la accion responder necesita texto');
    if (f.accion === 'recepcion' && MI_ANUNCIA_AVISO.test(x)) return mal(n + ': el texto de recepcion anuncia un aviso o un contacto que el flujo no garantiza');
    let campos = null;
    if (f.accion === 'cobro') {
      campos = cdCampos(f.campos);
      if (!campos) return mal(n + ': la accion cobro necesita de 1 a 4 campos de texto de hasta 60');
    }
    // Prohibicion 3: ningun texto del dato afirma un pago («verificado», «acreditado», «recibimos tu pago»…). Red COMUN (`cdProhibida`).
    if (cdProhibida(t) || cdProhibida(d) || cdProhibida(x) || (campos && campos.some((c) => cdProhibida(c)))) return mal(n + ': trae una frase prohibida');
    filas.push({ id: id, titulo: t, descripcion: d, accion: f.accion, texto: x, campos: campos });
  }
  if (cdProhibida(saludo) || cdProhibida(boton) || cdProhibida(titulo)) return mal('el saludo, el boton o el titulo traen una frase prohibida');
  return { ok: true, menu: { saludo: saludo, boton: boton, titulo: titulo, filas: filas } };
}

// AVISO AL NEGOCIO POR PASAR CON UNA PERSONA: UNO por telefono cada 24 h (Andres, 02/10/2026), con el MISMO estado que `Procesar respuesta`
// (`sd.avisosTransferencia[from]`, que marca `Marcar aviso de transferencia` solo si Meta acepto el aviso). Aqui solo se LEE y se limpia lo vencido;
// el boton para escribir directo sale siempre. Devuelve true si corresponde avisar.
function miAvisoPermitido(sd, from, ahoraMs) {
  const VENTANA_MS = 24 * 60 * 60 * 1000;
  if (!sd.avisosTransferencia || typeof sd.avisosTransferencia !== 'object') sd.avisosTransferencia = {};
  for (const k of Object.keys(sd.avisosTransferencia)) {
    if (ahoraMs - Number(sd.avisosTransferencia[k]) >= VENTANA_MS) delete sd.avisosTransferencia[k];
  }
  const previo = Number(sd.avisosTransferencia[from]);
  return !(Number.isFinite(previo) && ahoraMs - previo < VENTANA_MS);
}

const miMensajeTexto = (t) => ({ payload: cmTexto(t), texto: t, respaldo: t });

// El saludo (u otro cuerpo) con la lista de filas. El respaldo, si Meta rechaza la lista, es el mismo cuerpo con las opciones escritas.
function miMensajeLista(menu, cuerpo) {
  const filas = menu.filas.map((f) => ({ id: MI_PREFIJO + f.id, title: f.titulo, description: f.descripcion }));
  const escritas = menu.filas.map((f) => '• ' + f.titulo).join('\n');
  return { payload: cmLista(cuerpo, menu.boton, menu.titulo, filas), texto: cuerpo, respaldo: cuerpo + '\n\n' + escritas + '\n\nEscribe la opción que buscas.' };
}

// La conversacion de un numero: `sd.mi[from] = ms` de su ultimo menu. Acotado.
function miYaSaludado(sd, from, ahoraMs) {
  if (!sd.mi || typeof sd.mi !== 'object' || Array.isArray(sd.mi)) sd.mi = {};
  const t = Object.prototype.hasOwnProperty.call(sd.mi, from) ? sd.mi[from] : undefined;
  return typeof t === 'number' && ahoraMs - t >= 0 && ahoraMs - t < MI_CONVERSACION_MS;
}
function miMarcarSaludado(sd, from, ahoraMs) {
  if (!sd.mi || typeof sd.mi !== 'object' || Array.isArray(sd.mi)) sd.mi = {};
  if (from === '') return;
  sd.mi[from] = ahoraMs;
  const claves = Object.keys(sd.mi);
  for (const k of claves) {
    if (typeof sd.mi[k] !== 'number' || ahoraMs - sd.mi[k] >= MI_CONVERSACION_MS) delete sd.mi[k];
  }
  const resto = Object.keys(sd.mi);
  if (resto.length > MI_TOPE_NUMEROS) {
    resto.sort((a, b) => sd.mi[a] - sd.mi[b]);
    for (const k of resto.slice(0, resto.length - MI_TOPE_NUMEROS)) delete sd.mi[k];
  }
}

// PASAR CON UNA PERSONA: el boton para escribirle directo y, si hay a quien avisar, el aviso. Nunca una promesa sin mecanismo.
function miRecepcion(it, cuerpo, motivo) {
  const negocio = cdNegocio(it);
  const m = cmContactoConBoton({
    numero: it.numeroDueno, desde: it.from, cuerpo: cuerpo, botonTexto: 'Escribir',
    saludo: 'Hola, escribo desde el asistente' + (negocio ? ' de ' + negocio : '') + '.',
  });
  // `transferencia`: este aviso respeta la ventana de 24 h por telefono (el del comprobante de demostracion no: es otro hecho).
  return { mensaje: { payload: m.payload, texto: m.texto, respaldo: m.respaldo }, aviso: m.conBoton === true ? motivo : '', transferencia: true };
}

// Lo que decide el menu para un item. `null` = no responde el codigo: el turno sigue su camino (el catalogo o el agente).
function miDecidir(it, menu, sd, ahoraMs) {
  // Un cobro REAL en curso no es de esta pieza: el comprobante y el QR pendiente siguen su camino de siempre.
  if (it.esComprobante === true || it.pagoDeclarado === true || String(it.cobroPendiente || '') === 'si') return null;
  const from = cdClave(it.from);
  if (from === '') return null;
  const sel = typeof it.seleccionId === 'string' ? it.seleccionId.trim() : '';
  const texto = String(it.textoDelTurno || it.userInput || '').trim();
  const tipo = String(it.tipo || 'text');

  if (sel !== '') {
    // El toque de otra pieza (el catalogo) no es del menu.
    if (sel.indexOf(MI_PREFIJO) !== 0) return null;
    miMarcarSaludado(sd, from, ahoraMs);
    // Elegir otra opcion abandona el cobro de demostracion que estuviera a medias.
    cdCancelar(sd, from);
    const fila = menu.filas.filter((f) => MI_PREFIJO + f.id === sel)[0];
    if (!fila) return { mensaje: miMensajeLista(menu, MI_TOQUE_VIEJO), memoriaCliente: 'Toqué una opción que ya no está en el menú.', aviso: '' };
    const cliente = 'Elegí la opción: ' + fila.titulo + '.';
    if (fila.accion === 'responder') return { mensaje: miMensajeTexto(ctParrafos(fila.texto)), memoriaCliente: cliente, aviso: '' };
    if (fila.accion === 'recepcion') {
      const r = miRecepcion(it, fila.texto ? ctParrafos(fila.texto) : MI_TEXTO_RECEPCION, 'Pide hablar con una persona (opción «' + fila.titulo + '» del menú).');
      return { mensaje: r.mensaje, memoriaCliente: cliente, aviso: r.aviso, transferencia: r.transferencia };
    }
    // `cobro`: solo de DEMOSTRACION. Si no se puede (cobro real, sin rotulo o sin imagen), se pasa con una persona: es lo unico que se puede cumplir.
    if (!cdDisponible(it) || !cdIniciar(sd, from, ahoraMs, fila.campos)) {
      const r = miRecepcion(it, MI_TEXTO_SIN_COBRO, 'Eligió «' + fila.titulo + '» y el cobro de demostración no está disponible.');
      return { mensaje: r.mensaje, memoriaCliente: cliente, aviso: r.aviso, transferencia: r.transferencia };
    }
    const pedir = (fila.texto ? ctParrafos(fila.texto) + '\n\n' : '') + cdTextoPedirCampos(fila.campos);
    return { mensaje: miMensajeTexto(pedir), memoriaCliente: cliente, aviso: '' };
  }

  // Un cobro de demostracion en curso para este numero: sus pasos van antes que el saludo.
  const paso = cdPaso({ it: it, sd: sd, ahoraMs: ahoraMs, texto: texto, tipo: tipo });
  if (paso) return paso;

  // Un medio (audio, imagen, documento) sin cobro en curso sigue su camino de siempre.
  if (tipo !== 'text' || texto === '') return null;
  if (it.esSaludo === true || !miYaSaludado(sd, from, ahoraMs)) {
    miMarcarSaludado(sd, from, ahoraMs);
    return { mensaje: miMensajeLista(menu, menu.saludo), memoriaCliente: cdLimpio(texto, 300) || 'Hola', aviso: '' };
  }
  return null;
}

const miSd = $getWorkflowStaticData('global');
const miAhora = Date.now();
const out = [];
for (const e of $input.all()) {
  const it = e.json || {};
  const dato = miLeer(it.menu);
  // SIN DATO: el item sale tal cual llego.
  if (dato === null) { out.push({ json: it }); continue; }
  const v = miValidar(miExpandir(dato, it));
  if (!v.ok) {
    const avisos = Array.isArray(it.avisos) ? it.avisos.slice() : [];
    avisos.push('menu_invalido: ' + v.motivo);
    out.push({ json: Object.assign({}, it, { avisos: avisos }) });
    continue;
  }
  const d = miDecidir(it, v.menu, miSd, miAhora);
  if (!d) { out.push({ json: it }); continue; }
  const sale = {
    porCodigo: true, mensajeCodigo: d.mensaje, respuesta: d.mensaje.respaldo, memoriaCliente: d.memoriaCliente, memoriaAsistente: d.mensaje.respaldo,
    // Respondio el codigo: el turno no entra ademas a la rama de medios.
    esMedioVisual: false, esMedioAudio: false,
  };
  // Pasar con una persona: el boton ya va en el mensaje; el aviso, solo uno por telefono cada 24 h (el mismo estado que `Procesar respuesta`).
  if (d.aviso && d.transferencia === true && !miAvisoPermitido(miSd, it.from, miAhora)) {
    sale.avisos = (Array.isArray(it.avisos) ? it.avisos.slice() : []).concat(['aviso_dueno_repetido']);
    d.aviso = '';
  }
  if (d.aviso) {
    const negocio = cdNegocio(it);
    sale.avisarDueno = true;
    sale.textoAvisoTransferencia = 'Aviso del asistente' + (negocio ? ' de ' + negocio : '') + '. Cliente: ' + apCliente(it.nombrePerfil, it.from) + '. ' + d.aviso;
    // La plantilla de aviso de CORE (la canonica): solo si esta APPROVED y la ventana de recepcion no esta abierta; si no, null y sale el texto.
    sale.avisoPlantilla = apElegirPlantilla(it, miSd, it.numeroDueno, miAhora, it.nombrePerfil, it.from, d.aviso);
  }
  out.push({ json: Object.assign({}, it, sale, { from: it.from }) });
}
return out;
