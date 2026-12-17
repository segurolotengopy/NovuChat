// =============================================================================
// COBRO DE DEMOSTRACION (prefijo `cd`): pieza comun del modulo Cobros, en JavaScript plano (29/11/2026)
// =============================================================================
// Funciones de LIBRERIA: se pegan delante del nodo que las llama (hoy, «Menú por código»), detras de `core/sin-agente/mensajes.js`. Sin `require`,
// `URL`, `Buffer` ni `crypto`, sin retorno de nivel superior, no llama a la red y no conoce a ningun cliente: los campos que pide son un DATO.
//
// QUE HACE, en tres pasos y sin el modelo:
//   1. pide los campos que diga el dato (`campos`) en UN mensaje y guarda la respuesta tal cual (limpia, hasta 120 por campo);
//   2. envia la imagen de demostracion (el QR de demostracion del item: `qrMediaId` o `qrUrl`) con el ROTULO de cobro simulado del core como pie;
//   3. al recibir una imagen o un documento responde un texto FIJO y pide UN aviso al negocio.
//
// PROHIBICION 3 DE CLAUDE.md, HECHA CODIGO:
//   - El rotulo NO es un dato de esta pieza ni del comercio: es `captionQr` y `rotuloDemo` del item, que `core/venta/config-del-negocio.js` repone
//     SIEMPRE desde «Config base» en modo simulado (`COBRO_SIMULADO_DE_RESPALDO`) y vacia en cobro real. Sin rotulo no hay cobro de demostracion.
//   - Los dos modos son excluyentes: con cobro REAL (`cobroRealActivo === 'si'`) o con un QR real pendiente esta pieza no actua.
//   - El texto del paso 3 dice que LLEGO LA IMAGEN y que quien confirma el pago es el negocio. Nunca afirma un pago: una imagen se edita.
//   - Ningun texto promete algo sin mecanismo.
//
//   - Lo que ESCRIBE EL CLIENTE (los campos) y el nombre del negocio (editable) se repiten solo si no traen una frase prohibida («Ana, pago
//     acreditado»): se miran con la red COMUN de palabras que el asistente jamas dice (`avProhibidas()` y `avCanon()` de
//     `core/sin-agente/avisos.js`, la misma red que `CB_PROHIBIDAS` de los flujos de venta), no con una lista propia. Si la traen, se dice
//     una forma neutra («los datos que enviaste», «el negocio»).
//   - Mientras se espera la imagen del comprobante, un TEXTO («ya pagué») recibe por codigo el pedido de la imagen: no va al agente.
//
// ESTADO: por numero de origen (`from`), en la memoria estatica del flujo (`sd.cd`), con vencimiento de 2 horas (Andres, 02/12/2026: antes 30 minutos; el comprobante de CEAMI llegó a los 36 y ya había vencido). Sin servidor.
// COSTO: 0 mensajes agregados por turno (cada paso REEMPLAZA la respuesta del turno); 1 aviso al negocio por comprobante recibido.
// Necesita, pegados ANTES, `core/sin-agente/mensajes.js` y `core/sin-agente/avisos.js` (la red comun).

const CD_VENCE_MS = 2 * 60 * 60 * 1000;
const CD_TOPE_VALOR = 120;
const CD_TOPE_CAMPOS = 4;
const CD_TOPE_ETIQUETA = 60;
const CD_TOPE_NUMEROS = 500;
const CD_NEUTRO = 'los datos que enviaste';
const CD_PEDIR_IMAGEN = 'Para cerrar este cobro de demostración, envía aquí la imagen (foto o captura) del comprobante.';

// ¿El texto trae una frase de la red COMUN de palabras prohibidas? Se mira en la forma canonica y en la sin puntuacion, como en venta.
function cdProhibida(t) {
  const re = avProhibidas();
  return re.test(avCanon(t)) || re.test(avNorm(t));
}
// El nombre del negocio, solo si se puede repetir; si no, '' (y quien lo usa dice «el negocio»).
function cdNegocio(it) {
  const n = String(it && it.nombreNegocio !== undefined && it.nombreNegocio !== null ? it.nombreNegocio : '').trim();
  return n !== '' && !cdProhibida(n) ? n : '';
}

// Una linea, sin caracteres de control, con tope.
function cdLimpio(t, max) {
  const s = String(t === undefined || t === null ? '' : t).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, max).join('').trim();
}

// Los campos del dato, validados: de 1 a 4 etiquetas de texto (o `{ etiqueta }`), no vacias y de hasta 60. Devuelve la lista o `null`.
function cdCampos(dato) {
  if (!Array.isArray(dato) || dato.length < 1 || dato.length > CD_TOPE_CAMPOS) return null;
  const salida = [];
  for (const c of dato) {
    const crudo = c !== null && typeof c === 'object' && !Array.isArray(c) ? c.etiqueta : c;
    if (typeof crudo !== 'string') return null;
    const etiqueta = cdLimpio(crudo, CD_TOPE_ETIQUETA + 1);
    if (etiqueta === '' || etiqueta.length > CD_TOPE_ETIQUETA) return null;
    salida.push(etiqueta);
  }
  return salida;
}

// ¿Se puede hacer el cobro de DEMOSTRACION con este item? Solo en modo simulado, con los dos rotulos del core y con una imagen que mandar.
function cdMedio(it) {
  const id = String(it.qrMediaId === undefined || it.qrMediaId === null ? '' : it.qrMediaId).trim();
  if (/^[0-9]{5,40}$/.test(id)) return { id: id };
  const url = String(it.qrUrl === undefined || it.qrUrl === null ? '' : it.qrUrl).trim();
  if (/^https:\/\/[^\s]+$/.test(url) && url.length <= 2000) return { link: url };
  return null;
}
function cdDisponible(it) {
  if (!it || typeof it !== 'object') return false;
  if (String(it.cobroRealActivo || '') === 'si' || String(it.cobroPendiente || '') === 'si') return false;
  if (typeof it.captionQr !== 'string' || it.captionQr.trim() === '') return false;
  if (typeof it.rotuloDemo !== 'string' || it.rotuloDemo.trim() === '') return false;
  return cdMedio(it) !== null;
}

// La memoria: `sd.cd[from] = { paso, campos, valores, t }`. Lo vencido se borra al leer; el tamaño queda acotado.
function cdMemoria(sd) {
  if (!sd.cd || typeof sd.cd !== 'object' || Array.isArray(sd.cd)) sd.cd = {};
  return sd.cd;
}
function cdClave(from) {
  return String(from === undefined || from === null ? '' : from).replace(/\D/g, '');
}
function cdEstado(sd, from, ahoraMs) {
  const m = cdMemoria(sd);
  for (const k of Object.keys(m)) {
    const e = m[k];
    if (!e || typeof e.t !== 'number' || !(ahoraMs - e.t >= 0) || ahoraMs - e.t >= CD_VENCE_MS) delete m[k];
  }
  const clave = cdClave(from);
  return clave !== '' && Object.prototype.hasOwnProperty.call(m, clave) ? m[clave] : null;
}
function cdCancelar(sd, from) {
  const m = cdMemoria(sd);
  const clave = cdClave(from);
  if (clave !== '' && Object.prototype.hasOwnProperty.call(m, clave)) delete m[clave];
}
function cdIniciar(sd, from, ahoraMs, campos) {
  const clave = cdClave(from);
  if (clave === '' || !Array.isArray(campos) || !campos.length) return false;
  cdEstado(sd, from, ahoraMs);
  const m = cdMemoria(sd);
  const claves = Object.keys(m);
  if (claves.length >= CD_TOPE_NUMEROS) {
    claves.sort((a, b) => m[a].t - m[b].t);
    for (const k of claves.slice(0, claves.length - CD_TOPE_NUMEROS + 1)) delete m[k];
  }
  m[clave] = { paso: 'campos', campos: campos.slice(0, CD_TOPE_CAMPOS), valores: [], t: ahoraMs };
  return true;
}

// El texto que pide los campos, todos en un mensaje.
function cdTextoPedirCampos(campos) {
  if (campos.length === 1) return 'Para continuar, escribe ' + campos[0] + '.';
  return 'Para continuar, escribe en un solo mensaje, separados por coma:\n\n' + campos.map((c) => '• ' + c).join('\n');
}

// La respuesta del cliente, partida en hasta `n` valores por coma, punto y coma o salto de linea; el ultimo se queda con el resto.
function cdPartir(texto, n) {
  const partes = String(texto === undefined || texto === null ? '' : texto).split(/[,;\n]/).map((p) => cdLimpio(p, 400)).filter((p) => p !== '');
  const valores = [];
  for (let i = 0; i < n; i++) {
    if (i < n - 1) valores.push(cdLimpio(partes[i] || '', CD_TOPE_VALOR));
    else valores.push(cdLimpio(partes.slice(i).join(', '), CD_TOPE_VALOR));
  }
  return valores;
}

// Los valores tal como se pueden repetir: el que trae una frase prohibida queda vacio y su lugar se marca en `omitidos`.
function cdValoresSeguros(valores) {
  const omitidos = valores.map((v) => cdProhibida(v));
  return { valores: valores.map((v, i) => (omitidos[i] ? '' : v)), omitidos: omitidos };
}
const cdHayOmitido = (omitidos) => Array.isArray(omitidos) && omitidos.some((o) => o === true);

// «Ana Perez (Sala Azul)»: el primer valor y, entre parentesis, los demas que no esten vacios. Si algun valor se omitio, la forma neutra.
function cdQuien(valores, omitidos) {
  if (cdHayOmitido(omitidos)) return CD_NEUTRO;
  const llenos = (Array.isArray(valores) ? valores : []).filter((v) => typeof v === 'string' && v !== '');
  if (!llenos.length) return '';
  return llenos[0] + (llenos.length > 1 ? ' (' + llenos.slice(1).join(', ') + ')' : '');
}
// «alumno: Ana Perez · sala: Sala Azul», para el aviso al negocio. Un valor omitido no se repite tampoco aqui.
function cdDetalle(campos, valores, omitidos) {
  return campos.map((c, i) => c + ': ' + (Array.isArray(omitidos) && omitidos[i] === true ? 'omitido (traía una frase no permitida)' : (valores[i] || 'sin dato'))).join(' · ');
}

// El mensaje con la imagen de demostracion. El pie EMPIEZA por el rotulo del core, entero; los datos anotados van despues.
function cdMensajeImagen(it, valores, omitidos) {
  const medio = cdMedio(it);
  const rotulo = String(it.captionQr);
  const quien = cdQuien(valores, omitidos);
  const pie = rotulo + (quien ? '\n\nDatos anotados: ' + quien + '.' : '');
  const payload = { messaging_product: 'whatsapp', recipient_type: 'individual', to: '', type: 'image', image: Object.assign({ caption: cmRecorte(pie, 1024) }, medio) };
  return { payload: payload, texto: pie, respaldo: pie };
}

// El texto FIJO al recibir la imagen del comprobante. Dice lo que paso (llego una imagen) y quien confirma; lleva el rotulo de demostracion del core.
function cdTextoComprobante(valores, negocio, rotulo, omitidos) {
  const quien = cdQuien(valores, omitidos);
  return 'Llegó la imagen del comprobante' + (quien ? (quien === CD_NEUTRO ? ' con ' : ' de ') + quien : '') + '.\n\n'
    + 'Quien confirma el pago es ' + (negocio || 'el negocio') + ': yo solo dejo constancia de que la imagen llegó.\n\n'
    + String(rotulo);
}

// UN TURNO con un cobro de demostracion en curso para este numero. Devuelve `null` si esta pieza no responde el turno (y el turno sigue su camino), o
// `{ mensaje, memoriaCliente, aviso }`: `mensaje` es `{ payload, texto, respaldo }` y `aviso` es el motivo del aviso al negocio ('' si no hay aviso).
//   x = { it, sd, ahoraMs, texto, tipo }
function cdPaso(x) {
  const it = x.it || {};
  const estado = cdEstado(x.sd, it.from, x.ahoraMs);
  if (!estado) return null;
  // Si entre un paso y otro el cobro dejo de ser de demostracion (paso a real, o se quedo sin rotulo), se abandona: nunca los dos modos a la vez.
  if (!cdDisponible(it)) { cdCancelar(x.sd, it.from); return null; }
  const tipo = String(x.tipo || 'text');
  const esArchivo = tipo === 'image' || tipo === 'document';
  if (estado.paso === 'campos') {
    const texto = String(x.texto || '').trim();
    if (tipo !== 'text' || texto === '') {
      const t = 'Antes de la imagen necesito los datos.\n\n' + cdTextoPedirCampos(estado.campos);
      return { mensaje: { payload: cmTexto(t), texto: t, respaldo: t }, memoriaCliente: esArchivo ? 'Envié un archivo.' : 'Envié un mensaje sin texto.', aviso: '' };
    }
    const seguros = cdValoresSeguros(cdPartir(texto, estado.campos.length));
    estado.valores = seguros.valores;
    estado.omitidos = seguros.omitidos;
    estado.paso = 'comprobante';
    estado.t = x.ahoraMs;
    return { mensaje: cdMensajeImagen(it, estado.valores, estado.omitidos), memoriaCliente: cdHayOmitido(estado.omitidos) ? 'Envié los datos.' : cdLimpio(texto, 300), aviso: '' };
  }
  if (estado.paso === 'comprobante' && esArchivo) {
    const t = cdTextoComprobante(estado.valores, cdNegocio(it), it.rotuloDemo, estado.omitidos);
    const aviso = 'Llegó la imagen de un comprobante en el cobro de DEMOSTRACIÓN (simulado, no mueve dinero). ' + cdDetalle(estado.campos, estado.valores, estado.omitidos)
      + '. El asistente no confirma pagos.';
    cdCancelar(x.sd, it.from);
    return { mensaje: { payload: cmTexto(t), texto: t, respaldo: t }, memoriaCliente: 'Envié la imagen del comprobante.', aviso: aviso };
  }
  // Esperando la imagen, un TEXTO («ya pagué», «listo») no va al agente: el codigo pide la imagen. Sin aviso, y el estado no se renueva.
  if (estado.paso === 'comprobante' && tipo === 'text') {
    return { mensaje: { payload: cmTexto(CD_PEDIR_IMAGEN), texto: CD_PEDIR_IMAGEN, respaldo: CD_PEDIR_IMAGEN }, memoriaCliente: 'Escribí un mensaje en vez de enviar la imagen del comprobante.', aviso: '' };
  }
  return null;
}
