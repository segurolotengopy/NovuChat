// MODULO miniCRM (`crm`): la ficha de cada contacto en una Hoja de Google NATIVA del cliente. Este archivo corre DENTRO de un nodo Code de n8n:
// JavaScript puro, sin require, sin URL, sin Buffer ni crypto (no existen en el sandbox), y sin el nombre de ningun cliente. El mapa de columnas
// es DATO del tenant: el constructor lo inyecta en la linea marcada de abajo (debe aparecer exactamente una vez). Lo propio de la captacion
// (calificar, resumir) llega como argumento (`adaptador`), nunca se importa.
// MENSAJES POR CONVERSACION: 0. Escribir en la hoja no envia WhatsApp.
// UNA FILA POR CONVERSACION (Andres, 08/11/2026; reemplaza la regla de 48 h): la conversacion es la MISMA del cobro, ventana FIJA de 24 h desde el primer
// mensaje de consulta del cliente (`conversacionDesdeMs` = `atencion.conversacionDesde`, que devuelve la ingesta). Asi el CRM se valida contra la consola.
//
// REGLAS FIJAS (Andres, 28 a 30/10/2026): se actualiza la fila MAS RECIENTE del telefono (mayor row_number); un negocio por fila; las columnas del
// equipo (valor, responsable, estado, proxima accion, extras) NUNCA se pisan -- el estado inicial se escribe solo al CREAR la fila--; con
// `crm.activo === false` no se escribe ni se consulta Google.
const CRM_MAPA = null; // @@crm-mapa

// Los campos del contrato de columnas v1 que son del bot (espejo de `COLUMNAS_V1` de Functions; una prueba los compara).
const CRM_CAMPOS_BOT = ['id', 'fecha', 'nombre', 'empresa', 'telefono', 'etapaInicial', 'origen', 'calificacion', 'resumen', 'interes',
  'ultimaInteraccion', 'etapaSugerida', 'idCampana', 'noContactar', 'ultimaActualizacionBot', 'estadoRecordatorio',
  'clasificacion', 'quePidio', 'diaPreferido', 'horarioPreferido', 'derivacion', 'ventana24h',
  'servicioElegido', 'agendo', 'fechaCita'];
const CRM_CAMPOS_EQUIPO = ['valor', 'responsable', 'estado', 'proximaAccion', 'diagnostico'];
// De los del equipo, los que el mapa debe declarar siempre (columna o null); `diagnostico` es opcional: solo existe en las planillas que la traen.
const CRM_EQUIPO_DECLARADO = ['valor', 'responsable', 'estado', 'proximaAccion'];
// Los campos sin los cuales la logica de la fila no puede escribir. `interes` es opcional (hay planillas sin columna de rubro).
const CRM_CAMPOS_OBLIGATORIOS = ['id', 'fecha', 'nombre', 'empresa', 'telefono', 'etapaInicial', 'origen', 'calificacion', 'resumen'];

// LA CLASIFICACION DEL LEAD, POR CODIGO Y POR HECHOS (nunca por lo que diga el modelo). Cada senal es un booleano que deja el flujo;
// solo `=== true` cuenta. Precedencia: no es paciente > Caliente > Frio > Tibio (el resto: llego por anuncio o escribio y no avanzo).
//   Caliente   acepto agendar, pidio la ubicacion o pidio que lo llamen.
//   Frio       pregunto el precio y cerro la conversacion.
//   No es lead proveedor o persona que no es paciente.
//   `inicioCompra` (senal neutra para quien vende en vez de agendar): el flujo emitio un cobro o recibio un comprobante. Cuenta como Caliente.
const CRM_SENALES = ['aceptoAgendar', 'pidioUbicacion', 'pidioLlamada', 'inicioCompra', 'llegoPorAnuncio', 'preguntoPrecioYCerro', 'noEsPaciente'];
const CRM_CLASIFICACIONES = ['No es lead', 'Frío', 'Tibio', 'Caliente'];
function crmClasificar(s) {
  const h = s !== null && typeof s === 'object' ? s : {};
  if (h.noEsPaciente === true) return 'No es lead';
  if (h.aceptoAgendar === true || h.pidioUbicacion === true || h.pidioLlamada === true || h.inicioCompra === true) return 'Caliente';
  if (h.preguntoPrecioYCerro === true) return 'Frío';
  return 'Tibio';
}
// Prioridad de atencion de cada clasificacion; lo que no es una clasificacion conocida no tiene prioridad.
const CRM_PRIORIDAD_DE = { 'Caliente': 'Alta', 'Tibio': 'Media', 'Frío': 'Baja', 'No es lead': 'N/A' };
function crmPrioridad(clasificacion) {
  return typeof clasificacion === 'string' && Object.hasOwn(CRM_PRIORIDAD_DE, clasificacion) ? CRM_PRIORIDAD_DE[clasificacion] : 'N/A';
}
// La ventana de 24 h de WhatsApp se cierra 24 h despues del ultimo mensaje del cliente (milisegundos). Dato ilegible = null.
function crmVentana24h(ultimaInteraccionMs) {
  return typeof ultimaInteraccionMs === 'number' && Number.isFinite(ultimaInteraccionMs) ? ultimaInteraccionMs + 24 * 3600 * 1000 : null;
}

// Mismo contrato que `neutralizarTexto` de Functions (una prueba compara ambas sobre la misma tabla): sin controles ni caracteres de formato,
// acotado, y un apostrofo delante si la hoja lo tomaria por formula.
function crmNeutralizarTexto(valor, largoMax) {
  if (typeof valor !== 'string') return '';
  const max = largoMax === undefined ? 500 : largoMax;
  const limpio = valor
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
    .replace(/\p{Cf}/gu, '')
    .slice(0, max);
  return /^[\s ]*[=+\-@]/.test(limpio) ? "'" + limpio : limpio;
}

// SERVICIO ELEGIDO (opcional, lista cerrada): cualquier otro valor se descarta. AGENDO: solo «Sí» o «No».
const CRM_SERVICIOS_ELEGIDOS = ['Emergencia', 'Recién nacido', 'Control niño sano', 'Vacunas y/o otros'];
const crmServicioElegido = (v) => (typeof v === 'string' && CRM_SERVICIOS_ELEGIDOS.indexOf(v.trim()) >= 0 ? v.trim() : '');
const crmAgendo = (v) => (v === 'Sí' || v === 'No' ? v : '');

// Un elemento de una lista de la consola: un texto recortado de hasta 40 caracteres, neutralizado. Lo demas (largo, numero, objeto) se descarta (null).
function crmElemento(v) {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (!t || t.length > 40) return null;
  const n = crmNeutralizarTexto(t, 40);
  return n === '' ? null : n;
}

// `config/crm` de la consola, saneado: solo `activo`, `moneda` (1 a 5 caracteres) y `listas` (etapas, origenes; hasta 20 cada una).
function crmSanearConfig(c) {
  const o = c !== null && typeof c === 'object' && !Array.isArray(c) ? c : {};
  const moneda = typeof o.moneda === 'string' ? o.moneda.trim() : '';
  const listas = {};
  const l = o.listas !== null && typeof o.listas === 'object' ? o.listas : {};
  for (const k of ['etapas', 'origenes']) {
    if (!Array.isArray(l[k])) continue;
    listas[k] = l[k].map(crmElemento).filter((x) => x !== null).slice(0, 20);
  }
  return { activo: o.activo !== false, moneda: moneda.length >= 1 && moneda.length <= 5 ? crmNeutralizarTexto(moneda, 5) : '', listas };
}

// Solo `activo === false` apaga; ausente o ilegible = encendido.
function crmActivo(c) {
  return c === null || typeof c !== 'object' || c.activo !== false;
}

const crmTituloValido = (t) => typeof t === 'string' && t.trim() === t && t.length >= 1 && t.length <= 60 && !/^[=+\-@]/.test(t);
const crmLetraValida = (l) => typeof l === 'string' && /^[A-Z]$/.test(l);

const CRM_CAMPANA_COLUMNAS = ['fechaEnvio', 'resultado', 'fechaRespuesta', 'nombre'];
const CRM_CAMPANA_RESULTADOS = ['si', 'no', 'sinRespuesta', 'pendiente', 'rechazado'];
const CRM_CAMPANA_NO_ENVIADO = ['invalido', 'cerrada', 'fechaIlegible', 'prueba', 'baja', 'bloqueada', 'noContactar', 'riesgo', 'fueraDeVentana', 'sinConversacion', 'otraLinea', 'reciente', 'omitido'];
const crmObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// Valida `crm.campanaSaliente`; devuelve los errores y deja en `letras` las de sus columnas. `usa` es el registrador de letras y titulos del mapa.
function crmValidarCampanaSaliente(c, usa, letras) {
  const e = [];
  if (!crmObjeto(c)) return ['campanaSaliente debe ser un objeto'];
  for (const k of Object.keys(c)) if (k !== 'columnas' && k !== 'resultados') e.push('campanaSaliente.' + k + ' no es un campo valido');
  if (!crmObjeto(c.columnas)) e.push('campanaSaliente.columnas debe ser un objeto');
  else {
    for (const k of Object.keys(c.columnas)) if (CRM_CAMPANA_COLUMNAS.indexOf(k) < 0) e.push('campanaSaliente.columnas.' + k + ' no es una columna de campana');
    for (const k of CRM_CAMPANA_COLUMNAS) {
      const col = c.columnas[k];
      if (!crmObjeto(col)) { e.push('falta campanaSaliente.columnas.' + k); continue; }
      usa(col.letra, col.titulo, 'campanaSaliente.columnas.' + k);
      if (crmLetraValida(col.letra)) letras.push(col.letra);
    }
  }
  if (!crmObjeto(c.resultados)) { e.push('campanaSaliente.resultados debe ser un objeto'); return e; }
  const r = c.resultados;
  for (const k of Object.keys(r)) if (CRM_CAMPANA_RESULTADOS.indexOf(k) < 0 && k !== 'noEnviado') e.push('campanaSaliente.resultados.' + k + ' no es un resultado');
  for (const k of CRM_CAMPANA_RESULTADOS) if (!crmTituloValido(r[k])) e.push('campanaSaliente.resultados.' + k + ' no es un texto valido (1 a 60 caracteres, sin empezar por = + - @)');
  if (r.noEnviado !== undefined) {
    if (!crmObjeto(r.noEnviado)) e.push('campanaSaliente.resultados.noEnviado debe ser un objeto');
    else for (const k of Object.keys(r.noEnviado)) {
      if (CRM_CAMPANA_NO_ENVIADO.indexOf(k) < 0) e.push('campanaSaliente.resultados.noEnviado.' + k + ' no es un motivo');
      else if (!crmTituloValido(r.noEnviado[k])) e.push('campanaSaliente.resultados.noEnviado.' + k + ' no es un texto valido');
    }
  }
  return e;
}

// Valida el mapa de columnas del tenant: devuelve la lista de errores (vacia = valido).
function crmValidarMapa(m) {
  const e = [];
  if (m === null || typeof m !== 'object' || Array.isArray(m)) return ['el mapa no es un objeto'];
  if (!Number.isInteger(m.filaEncabezados) || m.filaEncabezados < 1 || m.filaEncabezados > 20) e.push('filaEncabezados debe ser un entero de 1 a 20');
  if (typeof m.prefijoId !== 'string' || !/^[A-Za-z0-9_][A-Za-z0-9_-]{0,9}$/.test(m.prefijoId)) e.push('prefijoId no es valido');
  if (!Number.isInteger(m.primerId) || m.primerId < 1) e.push('primerId debe ser un entero mayor que 0');
  const letras = new Map();
  const titulos = new Set();
  const usa = (letra, titulo, quien) => {
    if (!crmLetraValida(letra)) { e.push(quien + ': la letra no es valida'); return; }
    if (!crmTituloValido(titulo)) e.push(quien + ': el titulo no es valido (1 a 60 caracteres, sin empezar por = + - @)');
    if (letras.has(letra)) e.push(quien + ': la letra ' + letra + ' ya la usa ' + letras.get(letra));
    else letras.set(letra, quien);
    if (typeof titulo === 'string') {
      if (titulos.has(titulo)) e.push(quien + ': el titulo se repite');
      titulos.add(titulo);
    }
  };
  const col = m.columnas !== null && typeof m.columnas === 'object' ? m.columnas : null;
  if (!col) e.push('faltan las columnas del bot');
  const letrasBot = [];
  if (col) {
    for (const k of CRM_CAMPOS_OBLIGATORIOS) if (!col[k]) e.push('falta la columna del bot «' + k + '»');
    for (const k of Object.keys(col)) {
      if (CRM_CAMPOS_BOT.indexOf(k) < 0) { e.push('«' + k + '» no es una columna del bot'); continue; }
      usa(col[k] && col[k].letra, col[k] && col[k].titulo, 'columnas.' + k);
      if (col[k] && crmLetraValida(col[k].letra)) letrasBot.push(col[k].letra);
    }
  }
  const eq = m.equipo !== null && typeof m.equipo === 'object' ? m.equipo : null;
  if (!eq) e.push('falta el bloque «equipo»');
  const letrasEquipo = [];
  if (eq) {
    for (const k of CRM_EQUIPO_DECLARADO) {
      if (!Object.prototype.hasOwnProperty.call(eq, k)) { e.push('equipo.' + k + ' debe declararse (columna o null)'); continue; }
      if (eq[k] === null) continue;
      usa(eq[k] && eq[k].letra, eq[k] && eq[k].titulo, 'equipo.' + k);
      if (eq[k] && crmLetraValida(eq[k].letra)) letrasEquipo.push(eq[k].letra);
    }
    if (eq.diagnostico !== undefined && eq.diagnostico !== null) {
      usa(eq.diagnostico.letra, eq.diagnostico.titulo, 'equipo.diagnostico');
      if (crmLetraValida(eq.diagnostico.letra)) letrasEquipo.push(eq.diagnostico.letra);
    }
    for (const k of Object.keys(eq)) if (CRM_CAMPOS_EQUIPO.indexOf(k) < 0) e.push('equipo.' + k + ' no es un campo del equipo');
  }
  // CAMPANA SALIENTE (opcional): 4 columnas fijas para la ULTIMA campana (fecha de envio, resultado, fecha de respuesta, nombre) y los textos de cada resultado.
  // Son del equipo/consola, nunca del bot en el contrato de columnas (`bot: false`): el chat solo escribe P y Q de las filas que ya existen.
  const letrasCampana = [];
  if (m.campanaSaliente !== undefined) e.push(...crmValidarCampanaSaliente(m.campanaSaliente, usa, letrasCampana));
  const ex = m.extrasDelEquipo !== undefined && m.extrasDelEquipo !== null ? m.extrasDelEquipo : {};
  if (typeof ex !== 'object' || Array.isArray(ex)) e.push('extrasDelEquipo debe ser un objeto letra -> titulo');
  else for (const l of Object.keys(ex)) { usa(l, ex[l], 'extrasDelEquipo.' + l); if (crmLetraValida(l)) letrasEquipo.push(l); }
  // Las columnas del bot ya no son contiguas (las del equipo quedan en medio): el bot solo escribe las letras de sus campos (una letra no tiene dos
  // dueños: `usa` lo comprueba) y lo que se LEE es A..ultima letra del mapa, sin huecos, para poder comparar los encabezados letra por letra.
  const todas = letrasBot.concat(letrasEquipo, letrasCampana);
  if (todas.length) {
    const ultima = todas.slice().sort().pop();
    for (let c = 65; c <= ultima.charCodeAt(0); c++) {
      const l = String.fromCharCode(c);
      if (!letras.has(l)) e.push('la columna ' + l + ' cae dentro del rango que se lee (A a ' + ultima + ') y no esta declarada');
    }
  }
  const a = m.alCrear !== null && typeof m.alCrear === 'object' ? m.alCrear : null;
  if (!a) e.push('falta alCrear');
  else {
    for (const k of ['etapaInicial', 'origen', 'origenAnuncio']) if (crmElemento(a[k]) === null || crmElemento(a[k]) !== a[k]) e.push('alCrear.' + k + ' no es un texto valido (1 a 40 caracteres, sin empezar por = + - @)');
    // Opcionales (campaña saliente): origen y etapa de la fila que CREA quien respondió «sí»; van juntos o ninguno.
    for (const k of ['origenCampanaSaliente', 'etapaCampanaSaliente']) if (a[k] !== undefined && (crmElemento(a[k]) === null || crmElemento(a[k]) !== a[k])) e.push('alCrear.' + k + ' no es un texto valido (1 a 40 caracteres, sin empezar por = + - @)');
    if ((a.origenCampanaSaliente === undefined) !== (a.etapaCampanaSaliente === undefined)) e.push('alCrear.origenCampanaSaliente y alCrear.etapaCampanaSaliente van juntos o ninguno');
    if (a.estado !== undefined) {
      if (crmElemento(a.estado) === null || crmElemento(a.estado) !== a.estado) e.push('alCrear.estado no es un texto valido');
      if (!eq || !eq.estado) e.push('alCrear.estado exige la columna equipo.estado');
    }
  }
  return e;
}

const CRM_ESTADO_MINIMA = 'Sin seguimiento'; // el estado de una fila minima: nadie la sigue hasta que una persona la tome
// UNA FILA POR CONVERSACION. `desdeMs` = el instante en que abrio la conversacion (`atencion.conversacionDesde` de la ingesta). La fila es de ESTA conversacion si su celda
// «Se cierra la ventana de 24 h» (= desde + 24 h; se escribe al crear y no cambia) es >= `desdeMs` + 24 h, ambos truncados al minuto. Una conversacion anterior termina su
// ventana antes de que abra la siguiente, asi que nunca la alcanza. LA COMPARACION TIENE TOLERANCIA DE 5 MINUTOS (no truncado al minuto): el ancla que devuelve la ingesta en
// la apertura (la hora de la peticion) y la que devuelve despues (la hora de confirmacion guardada) difieren por la latencia, y una frontera de minuto entre las dos duplicaria
// la fila. Es segura: dos conversaciones distan al menos 24 h. Si el mapa no tiene esa columna, vale la fecha de registro CON hora (`alCrear.fechaConHora`, que se
// escribe con el `desdeMs`): es de esta conversacion si es >= `desdeMs` truncado al minuto. Dato ilegible = no. Sin ninguna de las dos no se puede decidir (no se escribe).
function crmMsDeCelda(texto) {
  const m = /^\s*(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(texto ?? ''));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 4, +m[5]) : null;
}
const CRM_TOLERANCIA_MS = 5 * 60 * 1000;
function crmIdentificadorDeConversacion(mapa) {
  if (mapa.columnas.ventana24h) return 'ventana24h';
  if (mapa.columnas.fecha && mapa.alCrear && mapa.alCrear.fechaConHora === true) return 'fecha';
  return null;
}
function crmMismaConversacion(fila, mapa, desdeMs) {
  const id = crmIdentificadorDeConversacion(mapa);
  if (id === null || typeof desdeMs !== 'number') return false;
  const celda = crmMsDeCelda(fila[mapa.columnas[id].titulo]);
  return celda !== null && celda >= (id === 'ventana24h' ? desdeMs + 24 * 3600 * 1000 : desdeMs) - CRM_TOLERANCIA_MS;
}
// El inicio de la conversacion que dice la ingesta (`atencion.conversacionDesde`, ISO UTC). Se acota a [ahora - 24 h - 5 min, ahora + 5 min]: fuera de ahi, o ilegible, es
// null (la ingesta no respondio bien: se actualiza la fila mas reciente SIN crear).
function crmDesdeVentana(conversacionDesde, ahoraMs) {
  const ms = typeof conversacionDesde === 'string' && conversacionDesde ? Date.parse(conversacionDesde) : NaN;
  return crmMsValido(ms) !== null && ms >= ahoraMs - 24 * 3600 * 1000 - 300000 && ms <= ahoraMs + 300000 ? ms : null;
}

// La fila mas RECIENTE entre las coincidencias de un telefono: la de mayor row_number (la primera si empatan).
function crmFilaMasReciente(coincidencias) {
  return (Array.isArray(coincidencias) ? coincidencias : []).reduce((m, f) => (!m || Number(f.row_number) > Number(m.row_number) ? f : m), undefined);
}

// Quita invisibles y marcas de direccion (U+00AD, U+061C, U+200B a U+200F, U+202A a U+202E, U+2060 a U+2069, BOM): nada que el cliente no ve llega a la hoja.
const crmLimpio = (v) => String(v ?? '').replace(/[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
const crmDigitos = (v) => String(v ?? '').replace(/\D/g, '');
// Quita TODOS los bloques de signos de formula del comienzo («= =1» no queda «=1»).
const crmSeguro = (v) => crmLimpio(v).replace(/^(?:[=+\-@]\s*)+/, '');
// `Agregar fila` escribe con USER_ENTERED: el apostrofo inicial deja el texto como texto y no se ve en la celda.
const crmComoTexto = (v) => (crmSeguro(v) ? "'" + crmSeguro(v) : '');
const crmFechaLaPaz = (ahoraMs) => new Date(ahoraMs - 4 * 3600 * 1000).toISOString().slice(0, 10);
// «AAAA-MM-DD HH:MM» en La Paz (UTC-4 fijo); dato ilegible = ''.
// Solo milisegundos de 2020 a 2100: fuera de rango (segundos en vez de ms, fechas absurdas, NaN) = '' y no se escribe.
const CRM_MS_MIN = Date.UTC(2020, 0, 1);
const CRM_MS_MAX = Date.UTC(2100, 0, 1);
const crmMsValido = (ms) => (typeof ms === 'number' && Number.isFinite(ms) && !Number.isNaN(new Date(ms).getTime()) && ms >= CRM_MS_MIN && ms < CRM_MS_MAX ? ms : null);
const crmFechaHoraLaPaz = (ms) => (crmMsValido(ms) === null ? '' : new Date(ms - 4 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' '));
// Un texto libre del cliente (dia, horario, que pidio): SOLO un string (nunca «false» ni «[object Object]»), acotado ANTES de neutralizarlo.
const crmTextoCorto = (v, max) => (typeof v === 'string' ? crmLimpio(v).slice(0, max) : '');
// «Derivacion a recepcion»: true = «Sí», false = «No», un string = ese texto acotado, cualquier otra cosa = vacio.
const crmDerivacion = (v) => (v === true ? 'Sí' : v === false ? 'No' : crmTextoCorto(v, 80));

// Por que no se pudo leer: SOLO el tipo y el codigo del error, nunca su mensaje, que podria repetir un dato del cliente.
const CRM_ESTADOS_GOOGLE = /\b(PERMISSION_DENIED|NOT_FOUND|INVALID_ARGUMENT|RESOURCE_EXHAUSTED|UNAUTHENTICATED|UNAVAILABLE|FAILED_PRECONDITION|DEADLINE_EXCEEDED|INTERNAL)\b/;
function crmPorque(err) {
  if (!err || typeof err !== 'object') return 'error';
  const tipo = /^[A-Za-z]{1,40}$/.test(String(err.name ?? '')) ? err.name : 'error';
  const codigo = [err.httpCode, err.context?.httpCode, err.status, err.statusCode]
    .map((v) => String(v ?? '')).find((v) => /^\d{3}$/.test(v))
    || (/\b([45]\d{2})\b/.exec(String(err.message ?? '')) || [])[1] || '';
  const estado = (CRM_ESTADOS_GOOGLE.exec(String(err.message ?? '') + ' ' + String(err.description ?? '')) || [])[1] || '';
  return [tipo, codigo && 'HTTP ' + codigo, estado].filter(Boolean).join(' ');
}
// Un nodo de Google que fallo con `continueRegularOutput` devuelve el item de entrada con `error` al lado de `json`.
const crmFallido = (x) => x.error || (x.json && x.json.error !== undefined && x.json.row_number === undefined);
const crmFallido0 = (lista) => Array.isArray(lista) && lista.some(crmFallido);

// Los encabezados que el codigo espera, en orden de columna: A hasta la ultima letra del BOT (las del equipo que quedan en medio incluidas).
function crmLetrasDeclaradas(mapa) {
  const porLetra = {};
  for (const k of Object.keys(mapa.columnas)) porLetra[mapa.columnas[k].letra] = { titulo: mapa.columnas[k].titulo, bot: true };
  for (const k of Object.keys(mapa.equipo || {})) if (mapa.equipo[k]) porLetra[mapa.equipo[k].letra] = { titulo: mapa.equipo[k].titulo, bot: false };
  for (const l of Object.keys(mapa.extrasDelEquipo || {})) porLetra[l] = { titulo: mapa.extrasDelEquipo[l], bot: false };
  // Las columnas de campana saliente (opcionales) son de la consola y del equipo, no del bot: `bot: false` (quedan en la cola, nunca en el rango que se lee).
  const cs = mapa.campanaSaliente && mapa.campanaSaliente.columnas;
  if (cs) for (const k of Object.keys(cs)) porLetra[cs[k].letra] = { titulo: cs[k].titulo, bot: false };
  return porLetra;
}
function crmEncabezadosEsperados(mapa) {
  const porLetra = crmLetrasDeclaradas(mapa);
  const letras = Object.keys(porLetra).sort();
  const ultimaBot = letras.filter((l) => porLetra[l].bot).pop();
  return letras.filter((l) => l <= ultimaBot).map((l) => porLetra[l].titulo);
}
// Las columnas del equipo que quedan DESPUES de la ultima del bot: si el rango de lectura llega hasta ellas (el injerto lee hasta la ultima letra del BOT; la del diagnostico del equipo, que queda despues, no se lee) y llegan, deben ser las declaradas.
function crmEncabezadosCola(mapa) {
  const porLetra = crmLetrasDeclaradas(mapa);
  const letras = Object.keys(porLetra).sort();
  const ultimaBot = letras.filter((l) => porLetra[l].bot).pop();
  return letras.filter((l) => l > ultimaBot).map((l) => porLetra[l].titulo);
}
const CRM_COLUMNAS_DE_MAS = '\u0000columnas de mas';
// Primer encabezado leido que no es el esperado (letra por letra: orden y sin sobrantes), o '' si coinciden. Una fila leida lleva `row_number` aparte.
// Tras los `esperados` pueden venir, en orden, los de la `cola` (equipo, solo lectura); cualquier otro sobrante es «columnas de mas».
function crmPrimerEncabezadoDistinto(fila, esperados, cola) {
  return crmPrimerDistintoLista(Object.keys(fila).filter((k) => k !== 'row_number'), esperados, cola);
}
// Lo mismo sobre una LISTA de titulos (la fila de encabezados tal cual la devuelve Google, en orden de columna).
function crmPrimerDistintoLista(claves, esperados, cola) {
  for (let i = 0; i < esperados.length; i++) if (claves[i] !== esperados[i]) return esperados[i];
  const resto = claves.slice(esperados.length);
  const tail = Array.isArray(cola) ? cola : [];
  for (let j = 0; j < resto.length; j++) if (resto[j] !== tail[j]) return CRM_COLUMNAS_DE_MAS;
  return '';
}

// VERIFICAR ENCABEZADOS (PR-F0): antes de AGREGAR una fila nueva se comprueba la fila de encabezados COMPLETA (A hasta la ultima letra del bot),
// no solo la A. `encabezados` = los items que dejo la lectura «Leer encabezados de la planilla» (rango A{fila}:{ultima del bot}{fila+1}: la primera fila
// de datos trae los titulos como claves). Devuelve '' si coinciden, o el motivo. Lectura vacia (hoja sin filas de datos) = NO agrega (cierra en falla).
function crmVerificarEncabezados(mapa, encabezados) {
  const items = (Array.isArray(encabezados) ? encabezados : []).map((x) => x && x.json).filter((f) => f && typeof f === 'object');
  const motivo = (d) => (d === CRM_COLUMNAS_DE_MAS ? 'encabezados_distintos: columnas de más en la fila ' + mapa.filaEncabezados
    : 'encabezados_distintos: la fila ' + mapa.filaEncabezados + ' no tiene «' + d + '»');
  // FORMA ACTUAL: «Leer encabezados de la planilla» es una consulta a Google que trae SOLO la fila de encabezados ({ values: [[titulos...]] }). No depende de que la
  // primera fila de datos tenga valores hasta la ultima columna (Google y n8n omiten las celdas finales vacias de una fila de datos). Fila vacia o ilegible = NO agrega.
  const conValores = items.find((f) => Array.isArray(f.values));
  if (conValores) {
    const fila = Array.isArray(conValores.values[0]) ? conValores.values[0].map((t) => (typeof t === 'string' ? t : String(t == null ? '' : t))) : [];
    if (!fila.length || fila.every((t) => t === '')) return 'encabezados_distintos: no se pudo leer la fila ' + mapa.filaEncabezados + ' (esta vacia)';
    const d = crmPrimerDistintoLista(fila, crmEncabezadosEsperados(mapa), crmEncabezadosCola(mapa));
    return d ? motivo(d) : '';
  }
  // FORMA ANTERIOR (compatibilidad): la lectura de Sheets A{fila}:{ultima}{fila+1}, donde la primera fila de datos trae los titulos como claves.
  const filas = items.filter((f) => f.row_number !== undefined);
  if (!filas.length) return 'encabezados_distintos: no se pudo leer la fila ' + mapa.filaEncabezados + ' (la hoja necesita al menos una fila de datos)';
  const d = crmPrimerEncabezadoDistinto(filas[0], crmEncabezadosEsperados(mapa), crmEncabezadosCola(mapa));
  return d ? motivo(d) : '';
}
// CONTRATO CRM_ADAPTADOR = { calificar(prospecto), resumir(prospecto, conEstado, calificacionFinal), prioridad: [de menor a mayor] }. Lista de errores (vacia = valido).
function crmAdaptadorValido(a) {
  const e = [];
  if (!a || typeof a !== 'object') return ['falta el adaptador'];
  if (typeof a.calificar !== 'function') e.push('calificar tiene que ser una funcion');
  if (typeof a.resumir !== 'function') e.push('resumir tiene que ser una funcion');
  if (!Array.isArray(a.prioridad) || !a.prioridad.length || a.prioridad.some((x) => typeof x !== 'string')) e.push('prioridad tiene que ser una lista de textos');
  return e;
}

// La decision de la fila. `adaptador` = { calificar(prospecto), resumir(prospecto, conEstado, calificacionFinal), prioridad: [de menor a mayor] }.
// Devuelve un item por prospecto con `accionPlanilla` (agregar, actualizar o nada) y `veredictoPlanilla`; las celdas llevan el TITULO del encabezado como clave.
function crmDecidirFila(a) {
  const mapa = a.mapa;
  const adaptador = a.adaptador;
  const prospectos = a.prospectos;
  const T = (campo) => mapa.columnas[campo].titulo;
  const mapeado = (campo) => !!mapa.columnas[campo];
  const errores = crmValidarMapa(mapa);
  const out = [];
  const nada = (i, veredicto) => out.push({ json: { accionPlanilla: 'nada', veredictoPlanilla: veredicto }, pairedItem: { item: i } });
  if (errores.length) { prospectos.forEach((it, i) => nada(i, 'mapa_invalido')); return out; }
  if (crmAdaptadorValido(adaptador).length) { prospectos.forEach((it, i) => nada(i, 'adaptador_invalido')); return out; }
  const busqueda = a.busqueda;
  const lecturaIds = a.lecturaIds;
  const fallo = [...busqueda, ...lecturaIds].find(crmFallido);
  const coincidencias = busqueda.map((x) => x.json).filter((f) => f && f.row_number !== undefined);
  const ids = lecturaIds.map((x) => x.json).filter((f) => f && f.row_number !== undefined);
  const DESFASE = mapa.filaEncabezados - 1;
  const esperados = crmEncabezadosEsperados(mapa);
  const cola = crmEncabezadosCola(mapa);
  // Letra por letra, antes de escribir: A en la lectura de IDs; A hasta la ultima del bot en la fila encontrada.
  const faltan = [];
  if (ids.length && crmPrimerEncabezadoDistinto(ids[0], [T('id')])) faltan.push(crmPrimerEncabezadoDistinto(ids[0], [T('id')]) === CRM_COLUMNAS_DE_MAS ? CRM_COLUMNAS_DE_MAS : T('id'));
  if (coincidencias.length) { const d = crmPrimerEncabezadoDistinto(coincidencias[0], esperados, cola); if (d) faltan.push(d); }
  const prioridad = (v) => adaptador.prioridad.indexOf(crmLimpio(v));
  const idRe = new RegExp('^\\s*' + mapa.prefijoId.replace(/[^A-Za-z0-9]/g, '\\$&') + '(\\d+)\\s*$', 'i');

  prospectos.forEach((it, i) => {
    const p = it.json;
    if (!p || !p.telefono) return nada(i, 'sin_telefono');
    if (fallo) return nada(i, 'no_leida: ' + crmPorque(fallo.error ?? fallo.json.error));
    if (faltan.length) return nada(i, faltan[0] === CRM_COLUMNAS_DE_MAS ? 'encabezados_distintos: columnas de más en la fila ' + mapa.filaEncabezados
      : 'encabezados_distintos: la fila ' + mapa.filaEncabezados + ' no tiene «' + faltan[0] + '»');
    // RESPUESTA A LA CAMPANA SALIENTE (opcional; solo con el bloque `campanaSaliente` del mapa y la senal CONFIRMADA por el servidor: `p.campanaResultado` 'si' o 'no').
    // Escribe «Campana: resultado» y «Campana: fecha de respuesta» en TODAS las filas del telefono (un item extra por fila, `veredictoPlanilla: 'campana'`). `soloCampana`
    // (el «No», o un «Si» que no abrio fila) NUNCA agrega una fila: sin filas del telefono no escribe nada.
    const cs = mapa.campanaSaliente;
    const senalCampana = cs && (p.campanaResultado === 'si' || p.campanaResultado === 'no') ? p.campanaResultado : '';
    const filasDelTelefono = coincidencias.filter((f) => crmDigitos(f[T('telefono')]) === p.telefono);
    const itemsCampana = () => {
      if (!senalCampana) return;
      const respuesta = crmFechaHoraLaPaz(crmMsValido(p.campanaRespuestaMs) ?? a.ahoraMs);
      for (const f of filasDelTelefono) {
        const celdas = { [cs.columnas.resultado.titulo]: crmSeguro(cs.resultados[senalCampana]) };
        if (respuesta) celdas[cs.columnas.fechaRespuesta.titulo] = respuesta;
        out.push({ json: { accionPlanilla: 'actualizar', veredictoPlanilla: 'campana', row_number: Number(f.row_number) + DESFASE, ...celdas }, pairedItem: { item: i } });
      }
    };
    if (p.soloCampana === true) {
      if (!senalCampana) return nada(i, 'campana_no_declarada');
      if (!filasDelTelefono.length) return nada(i, 'campana_sin_fila');
      return itemsCampana();
    }
    // UNA FILA POR CONVERSACION: si la fila mas reciente del telefono es de esta conversacion (ver `crmMismaConversacion`) se actualiza; si no, se crea una NUEVA.
    // Sin `conversacionDesdeMs` (la ingesta no respondio) se actualiza la mas reciente SIN crear. `nuevoContacto` (la regla de 48 h) se ignora.
    // Excepcion: cancelar o reprogramar una cita (hechos verificados) actualiza la fila mas reciente SOLO en «Agendo» y «Fecha y hora de la cita» si es de otra conversacion:
    // la cita vive en la fila donde se agendo, y dejarla en «Si» con una cita ya borrada seria un dato falso. NUNCA crea fila.
    const afectaCita = p.citaCancelada === true || p.citaReprogramada === true;
    const desdeMs = crmMsValido(p.conversacionDesdeMs);
    if (desdeMs !== null && !afectaCita && crmIdentificadorDeConversacion(mapa) === null) return nada(i, 'sin_identificador_de_conversacion');
    const reciente = crmFilaMasReciente(coincidencias.filter((f) => crmDigitos(f[T('telefono')]) === p.telefono));
    const esDeEsta = !reciente || desdeMs === null || crmIdentificadorDeConversacion(mapa) === null || crmMismaConversacion(reciente, mapa, desdeMs);
    const actual = esDeEsta || afectaCita ? reciente : undefined;
    // Los hechos viajan dentro del prospecto; `cerrado` sigue siendo un pedido de una persona.
    // FILA MINIMA (Andres, 08/11/2026): la conversacion abrio y el flujo no armo prospecto porque filtro su CONTENIDO (proteccion, prueba, plan). Se crea la fila con SOLO
    // telefono, fecha, «Ultima interaccion», ventana y clasificacion generica; ni nombre, ni texto, ni motivo. Se filtra el contenido, no la fila.
    const minima = p.minima === true;
    const prospecto = { ...p, ...(p.hechos && typeof p.hechos === 'object' ? p.hechos : {}),
      pidioAsesor: p.estado === 'cerrado' || p.hechos?.pidioAsesor === true };
    const calificacion = adaptador.calificar(prospecto);
    // CAMPOS NUEVOS (todos opcionales: sin ellos la salida es la de siempre). La clasificacion y el cierre de la ventana los calcula el codigo.
    const clasificacion = p.senales !== null && typeof p.senales === 'object' && mapeado('clasificacion') ? crmClasificar(p.senales) : '';
    const ultimaMs = crmMsValido(p.ultimaInteraccionMs);
    const ventanaMs = desdeMs !== null ? desdeMs + 24 * 3600 * 1000 : crmVentana24h(ultimaMs);
    // Sin ninguna senal verdadera, la clasificacion («Tibio» por defecto) solo vale para una fila NUEVA: no pisa la de una fila ya clasificada.
    const haySenal = p.senales !== null && typeof p.senales === 'object' && CRM_SENALES.some((k) => p.senales[k] === true);
    const extras = [
      ['clasificacion', clasificacion],
      ['quePidio', crmTextoCorto(p.quePidio, 200)],
      ['diaPreferido', crmTextoCorto(p.diaPreferido, 60)],
      ['horarioPreferido', crmTextoCorto(p.horarioPreferido, 60)],
      ['derivacion', crmDerivacion(p.derivacion)],
      ['ultimaInteraccion', crmFechaHoraLaPaz(ultimaMs)],
      // Al ACTUALIZAR sin ancla (la ingesta no respondio) no se reescribe la ventana: seria un dato inventado.
      ...(desdeMs !== null || !actual ? [['ventana24h', crmFechaHoraLaPaz(ventanaMs)]] : []),
      ['servicioElegido', crmServicioElegido(p.servicioElegido)],
    ];
    // «Agendó» y «Fecha y hora de la cita» (opcionales). «Sí» viaja siempre, con su fecha (ms). «No» solo en fila NUEVA (por defecto) o por cancelacion
    // explicita (`citaCancelada === true`, que ademas limpia la fecha): un «No» de un turno posterior NUNCA pisa un «Sí» existente. La fecha solo viaja con «Sí».
    const agendoP = crmAgendo(p.agendo);
    if (agendoP === 'Sí') { extras.push(['agendo', 'Sí']); extras.push(['fechaCita', crmFechaHoraLaPaz(p.fechaCita)]); }
    const cancelo = p.citaCancelada === true && agendoP === 'No';
    for (let k = extras.length - 1; k >= 0; k--) if (extras[k][1] === '' || !mapeado(extras[k][0])) extras.splice(k, 1);

    if (actual) {
      // YA EXISTE: solo nombre, empresa, interes, calificacion y resumen, y solo si el dato nuevo no esta vacio y cambia algo. La calificacion no baja.
      const antesI = actual[T('calificacion')];
      const quedaEnI = prioridad(antesI) >= 0 && prioridad(calificacion) < prioridad(antesI) ? crmLimpio(antesI) : calificacion;
      const nuevo = { nombre: crmSeguro(p.nombre), empresa: crmSeguro(p.empresa), interes: crmSeguro(p.rubro), calificacion,
        resumen: crmSeguro(adaptador.resumir(prospecto, false, quedaEnI)) };
      const celdas = {};
      const soloCita = afectaCita && !esDeEsta;
      for (const campo of ['nombre', 'empresa', 'interes', 'calificacion', 'resumen']) {
        if (soloCita || !mapeado(campo)) continue;
        const v = nuevo[campo];
        const antes = actual[T(campo)];
        if (!v || crmLimpio(antes) === v) continue;
        // El nombre ya dado nunca se pisa con el del perfil de WhatsApp.
        if (campo === 'nombre' && p.nombreDePerfil === true && crmLimpio(antes)) continue;
        if (campo === 'calificacion' && prioridad(antes) >= 0 && prioridad(v) < prioridad(antes)) continue;
        celdas[T(campo)] = v;
      }
      for (const [campo, v] of extras) {
        if (soloCita && campo !== 'agendo' && campo !== 'fechaCita') continue;
        const antes = actual[T(campo)];
        const nuevoV = crmSeguro(v);
        if (!nuevoV || crmLimpio(antes) === nuevoV) continue;
        if (campo === 'clasificacion') {
          const previa = CRM_CLASIFICACIONES.indexOf(crmLimpio(antes));
          // «No es lead» se escribe SIEMPRE (esta fuera de la escala); el resto sube y no baja, y sin senales no toca una fila ya clasificada.
          // Un valor que escribio una persona (fuera de la escala) se sobrescribe.
          if (nuevoV !== 'No es lead' && previa >= 0 && (!haySenal || CRM_CLASIFICACIONES.indexOf(nuevoV) < previa)) continue;
          // Una fila ya «No es lead» solo vuelve a lead por una senal Caliente (aceptar agendar, pedir ubicacion o pedir que lo llamen), nunca por una debil.
          if (crmLimpio(antes) === 'No es lead' && nuevoV !== 'No es lead' && nuevoV !== 'Caliente') continue;
        }
        // Al actualizar NINGUN valor lleva apostrofo: `Actualizar fila` escribe RAW y el apostrofo se veria. Una fecha escrita asi queda como texto.
        celdas[T(campo)] = nuevoV;
      }
      // Cancelacion explicita de la cita. Si QUEDAN otras citas a ese telefono, el «Si» se mantiene: solo cambia la fecha cuando la cancelada era la de la fila
      // (pasa a la proxima que queda). Si no queda ninguna: «No» y fecha vacia (solo si hay algo que cambiar).
      if (cancelo) {
        const quedan = Number.isInteger(p.citasRestantes) && p.citasRestantes > 0;
        const proxima = crmFechaHoraLaPaz(p.proximaCitaMs);
        const eraLaDeLaFila = crmFechaHoraLaPaz(p.citaCanceladaMs) !== '' && crmLimpio(actual[T('fechaCita')]) === crmFechaHoraLaPaz(p.citaCanceladaMs);
        if (quedan && proxima) {
          if (eraLaDeLaFila && mapeado('fechaCita')) celdas[T('fechaCita')] = proxima;
        } else if (!quedan || eraLaDeLaFila) {
          if (mapeado('agendo') && crmLimpio(actual[T('agendo')]) !== 'No') celdas[T('agendo')] = 'No';
          if (mapeado('fechaCita') && crmLimpio(actual[T('fechaCita')]) !== '') celdas[T('fechaCita')] = '';
        }
      }
      // FILA MINIMA (`p.minima`): jamas toca una fila existente (solo «Ultima interaccion», y solo si pasaron 60 min).
      if (minima) for (const k of Object.keys(celdas)) if (k !== T('ultimaInteraccion')) delete celdas[k];
      // «Ultima interaccion» sola NO justifica una escritura (cuota de Google Sheets): se refresca solo si la celda tiene 60 min o mas de antiguedad, o si ya se escribe otra celda.
      if (mapeado('ultimaInteraccion') && celdas[T('ultimaInteraccion')] !== undefined) {
        const previa = crmMsDeCelda(actual[T('ultimaInteraccion')]);
        const otras = Object.keys(celdas).some((k) => k !== T('ultimaInteraccion') && !(mapeado('ventana24h') && k === T('ventana24h')));
        if (!otras && previa !== null && ultimaMs !== null && ultimaMs - previa < 3600 * 1000) { delete celdas[T('ultimaInteraccion')]; if (mapeado('ventana24h')) delete celdas[T('ventana24h')]; }
      }
      if (!Object.keys(celdas).length) { nada(i, 'sin_cambios'); itemsCampana(); return; }
      out.push({ json: { accionPlanilla: 'actualizar', veredictoPlanilla: 'actualizar', row_number: Number(actual.row_number) + DESFASE, ...celdas }, pairedItem: { item: i } });
      itemsCampana();
      return;
    }

    // Con la lectura de encabezados en el flujo (`a.encabezados`), agregar exige la fila completa; sin ella (flujos anteriores) rige la comprobacion de la A.
    if (a.encabezados !== undefined) {
      const falla = crmFallido0(a.encabezados) ? 'no_leida: ' + crmPorque(a.encabezados.find(crmFallido).error ?? a.encabezados.find(crmFallido).json.error) : crmVerificarEncabezados(mapa, a.encabezados);
      if (falla) return nada(i, falla);
    }
    // NUEVA: el ID que sigue al mayor que haya, y la fila entera. Las columnas del equipo no se escriben (salvo el estado inicial, solo aqui, al crear).
    const numeros = ids.map((f) => (idRe.exec(String(f[T('id')] ?? '')) || [])[1]).filter(Boolean).map(Number);
    const siguiente = numeros.length ? Math.max(...numeros) + 1 : mapa.primerId;
    const fila = {
      accionPlanilla: 'agregar',
      veredictoPlanilla: 'agregar',
      [T('id')]: mapa.prefijoId + siguiente,
      [T('fecha')]: mapa.alCrear.fechaConHora === true && !mapeado('ventana24h') ? crmComoTexto(crmFechaHoraLaPaz(desdeMs !== null ? desdeMs : a.ahoraMs)) : crmFechaLaPaz(a.ahoraMs),
      [T('nombre')]: minima ? '' : crmComoTexto(p.nombre),
      [T('empresa')]: minima ? '' : crmComoTexto(p.empresa),
      [T('telefono')]: "'" + p.telefono,
      // FILA MINIMA NEUTRA: sin etapa ni origen (no dice etapa ni de donde vino) y sin clasificacion; el estado dice que nadie la sigue.
      // Quien respondio «si» a la campana saliente (`p.campanaSaliente === true`) abre la fila con el origen y la etapa propios, SOLO si el mapa del tenant los declara; sin esas claves, todo igual que siempre.
      [T('etapaInicial')]: minima ? '' : (p.campanaSaliente === true && mapa.alCrear.etapaCampanaSaliente !== undefined ? mapa.alCrear.etapaCampanaSaliente : mapa.alCrear.etapaInicial),
      [T('origen')]: minima ? '' : (p.campanaSaliente === true && mapa.alCrear.origenCampanaSaliente !== undefined ? mapa.alCrear.origenCampanaSaliente : (p.anuncio ? mapa.alCrear.origenAnuncio : mapa.alCrear.origen)),
      [T('calificacion')]: minima ? '' : calificacion,
      [T('resumen')]: minima ? '' : crmComoTexto(adaptador.resumir(prospecto, true, calificacion)),
    };
    if (mapeado('interes')) fila[T('interes')] = minima ? '' : crmComoTexto(p.rubro);
    for (const [campo, v] of extras) if (!minima || ['ultimaInteraccion', 'ventana24h'].includes(campo)) fila[T(campo)] = campo === 'clasificacion' ? v : crmComoTexto(v);
    if (mapeado('agendo') && agendoP !== 'Sí' && !minima) fila[T('agendo')] = 'No';
    // EL ID DE CAMPANA (Andres, 17/11/2026): solo AL CREAR y solo si el mapa del tenant declara la columna opcional `idCampana`. Primero el Ad ID del anuncio; si no hay, el id de la campana
    // reconocida por texto. Nunca pisa una celda del equipo (la fila existente no se toca); sin columna declarada no se escribe nada ni falla.
    if (mapeado('idCampana') && !minima && (p.adId || p.campanaId)) fila[T('idCampana')] = crmNeutralizarTexto(p.adId ? p.adId : p.campanaId, 60);
    if (mapa.alCrear.estado !== undefined && mapa.equipo.estado) fila[mapa.equipo.estado.titulo] = minima ? CRM_ESTADO_MINIMA : mapa.alCrear.estado;
    // La respuesta a la campana tambien queda en la fila NUEVA («Campana: resultado» y su fecha; `Agregar fila` ignora una columna que la hoja aun no tenga) y en las anteriores del telefono.
    if (senalCampana) {
      fila[cs.columnas.resultado.titulo] = crmSeguro(cs.resultados[senalCampana]);
      const respuesta = crmFechaHoraLaPaz(crmMsValido(p.campanaRespuestaMs) ?? a.ahoraMs);
      if (respuesta) fila[cs.columnas.fechaRespuesta.titulo] = crmComoTexto(respuesta);
    }
    out.push({ json: fila, pairedItem: { item: i } });
    itemsCampana();
  });
  return out;
}
