// CONFIG DEL NEGOCIO: lo configurable del negocio, en UN solo nodo.
//
// LA CONSOLA MANDA, PERO NUNCA DEJA AL CLIENTE SIN RESPUESTA. `Traer configuración` devuelve la respuesta completa (código y cuerpo, `neverError`) y aquí se decide con el código:
//   200 + tenantId -> configuración del panel; sus valores PISAN a los de `Config base`;
//   409            -> SUSPENDIDO: es una respuesta válida, no un error;
//   otra           -> no se pudo saber -> respaldo de `Config base`.
//
// DE LA CONSOLA salen SOLO: el nombre del negocio, el número de recepción, los prefijos permitidos, la atención (los umbrales de uso extendido) y los ANUNCIOS (a lo más 20, solo en la rama 200). El catálogo y el cobro NO pasan por este nodo.

const incrustada = cnPrimero('Config base') || {};
const carga = cnPrimero('Carga de entrada') || {};
const primero = $input.first();
const resp = (primero && primero.json) || {};
const codigo = Number(resp.statusCode);
let cuerpo = resp.body === undefined ? {} : resp.body;
if (typeof cuerpo === 'string') { try { cuerpo = JSON.parse(cuerpo); } catch (e) { cuerpo = {}; } }
if (!cuerpo || typeof cuerpo !== 'object') cuerpo = {};

// DATOS EN VIVO: las claves que este flujo admite cambiar sin PR. Van sobre «Config base», DEBAJO de la consola.
// Sin `datosDelAsistente` en la respuesta, `base` es lo incrustado. El cobro, los precios y el catálogo no entran.
const CLAVES_EN_VIVO_DE_VENTA_DIGITAL = ['nombreNegocio', 'promptVoz', 'promptVozB', 'tiendaLaPaz', 'tiendaSantaCruz',
  'tiendaLaPazCoordenadas', 'tiendaSantaCruzCoordenadas', 'horarioTiendas', 'horarioDias', 'horarioApertura',
  'horarioCierre', 'horarioCierresPorTienda', 'piezasDestacadas'];
// Lo vivo se aplica SOLO si la respuesta es del tenant propio (dato del armado `tenantId`): sin ese dato o con otro tenant, manda lo incrustado.
// `clavesSinDatosEnVivo` (dato del armado) deja fuera las claves que este comercio todavía no puede cambiar en vivo.
const tenantPropio = typeof incrustada.tenantId === 'string' && incrustada.tenantId !== '' && cuerpo.tenantId === incrustada.tenantId;
const excluidas = String(incrustada.clavesSinDatosEnVivo || '').split(',');
const claves = CLAVES_EN_VIVO_DE_VENTA_DIGITAL.filter((k) => excluidas.indexOf(k) < 0);
const base = typeof datosEnVivo === 'function' && codigo === 200 && tenantPropio
  ? datosEnVivo(incrustada, cuerpo, claves)
  : incrustada;
// Solo lo que cambió: los nodos siguientes lo leen encima de «Config base» (`cnPrimero`).
const datosVivos = base === incrustada ? undefined : Object.fromEntries(
  CLAVES_EN_VIVO_DE_VENTA_DIGITAL.filter((k) => base[k] !== incrustada[k]).map((k) => [k, base[k]]));

// DATOS DE CONFIGURACIÓN (`datosDeConsola`): van encima de los datos en vivo y solo con la respuesta 200 del comercio propio.
const deConfiguracion = codigo === 200 && tenantPropio && typeof datosDeConsola === 'function' ? datosDeConsola(base, cuerpo.datosDeConsola) : {};
const vivos = Object.keys(deConfiguracion).length ? { ...datosVivos, ...deConfiguracion } : datosVivos;

const util = (v) => (typeof v === 'string' && v.trim() !== '') ? v.trim() : undefined;
const soloLlenos = (o) => Object.fromEntries(Object.entries(o).filter((par) => par[1] !== undefined));
// Un marcador sin llenar (`REEMPLAZAR_…`) no es un valor.
const valor = (v) => (typeof v === 'string' && !/^REEMPLAZAR_/.test(v.trim())) ? v.trim() : '';
// Texto de la consola que va al prompt o a un mensaje: una línea, sin corchetes ni llaves ni los delimitadores del turno.
const linea = (v, max) => String(v === undefined || v === null ? '' : v)
  .replace(/<<<|>>>/g, '').replace(/[\[\]{}]/g, '')
  .replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, max);

// --- ATENCIÓN: los umbrales de uso extendido (el servidor decide; este nodo obedece) ---
const at = (codigo === 200 && cuerpo.atencion && typeof cuerpo.atencion === 'object') ? cuerpo.atencion : {};
const atencion = {
  atencionEstado: ['normal', 'operador', 'bloqueado'].indexOf(at.estado) >= 0 ? at.estado : 'normal',
  atencionMensajeFijo: util(at.mensajeFijo)
    || 'Gracias por tu paciencia. Para atenderte mejor, una persona del equipo va a continuar esta conversación.',
  atencionAvisarRecepcion: ['operador', 'bloqueado'].indexOf(at.avisarRecepcion) >= 0 ? at.avisarRecepcion : '',
  atencionRespuestas: (typeof at.respuestasEnVentana === 'number' && Number.isFinite(at.respuestasEnVentana)) ? at.respuestasEnVentana : 0,
  atencionVenceEn: util(at.ventanaVenceEn) || '',
};

// --- Lo de `Config base` (respaldo) ---
const deBase = {
  nombreNegocio: linea(valor(base.nombreNegocio), 60),
  numeroRecepcion: cnDigitos(valor(base.numeroRecepcion)),
  prefijosPermitidos: valor(base.prefijosPermitidos) || '591',
  mensajeComercioSuspendido: linea(valor(base.mensajeComercioSuspendido), 300)
    || 'Gracias por escribirnos. En este momento la atención por este medio está en pausa; vuelve a escribirnos.',
};

let cfg;
if (codigo === 409) {
  cfg = {
    ...deBase, ...atencion,
    estadoComercio: 'suspendido',
    // Texto neutro del panel: no menciona pagos ni deudas.
    mensajeComercioSuspendido: linea(util(cuerpo.mensajeCortesia), 300) || deBase.mensajeComercioSuspendido,
    configDeLaConsola: false, panelDice: 'no operativo',
  };
} else if (!(codigo === 200 && typeof cuerpo.tenantId === 'string')) {
  cfg = {
    ...deBase, ...atencion,
    estadoComercio: 'operativo', configDeLaConsola: false, panelSinRespuesta: true, codigoDelPanel: Number.isFinite(codigo) ? codigo : 0,
  };
} else {
  const dn = cuerpo.datosDelNegocio && typeof cuerpo.datosDelNegocio === 'object' ? cuerpo.datosDelNegocio : {};
  const op = cuerpo.operacion && typeof cuerpo.operacion === 'object' ? cuerpo.operacion : {};
  const recepcion = util(op.numeroRecepcion);
  const deLaConsola = soloLlenos({
    nombreNegocio: util(dn.nombreNegocio) ? linea(dn.nombreNegocio, 60) : undefined,
    // Solo dígitos: es el destino del botón a una persona.
    numeroRecepcion: recepcion ? (cnDigitos(recepcion) || undefined) : undefined,
    prefijosPermitidos: Array.isArray(op.prefijosPermitidos) && op.prefijosPermitidos.length ? op.prefijosPermitidos.join(',') : undefined,
  });
  const estadoDeLaConsola = util(cuerpo.estadoComercio);
  // LOS ANUNCIOS (campañas vigentes de la Consola, con sus titulares, su ángulo y su producto): el módulo común `anuncio-por-titular.js` (en «Preparar imagen») decide por CÓDIGO si la imagen de un cliente es de uno de ellos.
  // A lo más 20; solo objetos (lo que no lo es se descarta). Sin anuncios en la respuesta, la lista va vacía y todo queda como antes.
  const anuncios = Array.isArray(cuerpo.anuncios) ? cuerpo.anuncios.filter((a) => a && typeof a === 'object' && !Array.isArray(a)).slice(0, 20) : [];
  // EL VÍNCULO CON LOS ANUNCIOS (Ad ID y texto): solo los vigentes, con sus Ad ID (hasta 5, 8 a 32 dígitos); `Normalizar entrada` los compara. Sin `campanas` o con el panel caído, ninguno.
  const adIdsDe = (k) => (Array.isArray(k.adIds) ? k.adIds.map((a) => String(a)).filter((a) => /^[0-9]{8,32}$/.test(a)).slice(0, 5) : []);
  const campanasActivas = JSON.stringify((Array.isArray(cuerpo.campanas) ? cuerpo.campanas : [])
    .map((k) => (k && typeof k === 'object' ? { k, texto: typeof k.texto === 'string' && k.texto.trim() !== '' && k.texto.length <= 300 ? k.texto.trim() : '', adIds: adIdsDe(k) } : null))
    .filter((x) => x && (x.texto !== '' || x.adIds.length > 0))
    .filter(({ k }) => {
      const desde = Date.parse(String(k.inicio || ''));
      const hasta = Date.parse(String(k.fin || ''));
      const ahora = Date.now();
      return Number.isFinite(desde) && Number.isFinite(hasta) && desde <= ahora && ahora < hasta;
    })
    .slice(0, 10)
    .map((x) => ({ id: String(x.k.id || '').slice(0, 60), texto: x.texto, adIds: x.adIds })));
  cfg = {
    ...deBase, ...deLaConsola, ...atencion, anuncios, campanasActivas,
    estadoComercio: estadoDeLaConsola === 'activo' ? 'operativo' : (estadoDeLaConsola ? 'suspendido' : 'operativo'),
    configDeLaConsola: true,
    // INTERRUPTOR DE LA RAFAGA: el servidor agrega `rafagaApagada: true` SOLO si el comercio la apago; la lee «¿Esperar ráfaga?».
    rafagaApagada: cuerpo.rafagaApagada === true ? true : undefined,
  };
}

// --- EL MODELO y el MODO PRUEBA ---
const prueba = carga.prueba && carga.prueba.modoPrueba === true ? carga.prueba : null;
// S7: `telefonosDePrueba` (en «Config base») limita a qué números puede dirigirse una ejecución de PRUEBA: si el teléfono pedido no está en la lista, no se envía nada.
// NIEGA POR DEFECTO: sin lista, o con el marcador sin llenar, ningún teléfono está permitido en el JSON de prueba.
const permitidos = valor(base.telefonosDePrueba).split(',').map((x) => cnDigitos(x)).filter((x) => x.length >= 6);
const telefonoDePrueba = prueba ? cnDigitos(prueba.telefonoDePrueba) : '';
const telefonoPermitido = permitidos.length > 0 && permitidos.indexOf(telefonoDePrueba) >= 0;

// LA PLANILLA DEL miniCRM (módulo `crm`): el id de la hoja de Google de ESTE negocio (25 a 100 caracteres de id) y el nombre de la pestaña. Un marcador `REEMPLAZAR_*`, vacío o con otra forma vale '' y el flujo no consulta Google.
// Sin id válido no hay hoja: la pestaña también queda vacía. Con id y sin pestaña, 'Leads_CRM'.
const idDeLaPlanilla = /^[A-Za-z0-9_-]{25,100}$/.test(valor(base.planillaProspectosId)) ? valor(base.planillaProspectosId) : '';
const hojaDeLaPlanilla = idDeLaPlanilla === '' ? '' : (linea(valor(base.planillaProspectosHoja), 100) || 'Leads_CRM');

return [{ json: {
  ...cfg,
  planillaProspectosId: idDeLaPlanilla,
  planillaProspectosHoja: hojaDeLaPlanilla,
  // El modelo es un dato de `Config base` (solo un id con forma de modelo de Gemini).
  modelo: /^gemini-[a-z0-9][a-z0-9.-]{1,38}$/.test(String(base.modelo || '')) ? String(base.modelo) : 'gemini-3.5-flash-lite',
  waGraphVersion: /^v\d{1,2}\.\d{1,2}$/.test(String(base.waGraphVersion || '')) ? String(base.waGraphVersion) : 'v26.0',
  phoneNumberId: String(carga.phoneNumberId || ''),
  // El modo prueba. Solo lo trae `Carga de entrada` cuando corrió «Entrada de prueba».
  modoPrueba: prueba !== null,
  telefonoDePrueba: prueba && telefonoPermitido ? telefonoDePrueba : '',
  enviarDeVerdad: prueba ? prueba.enviarDeVerdad === true && telefonoPermitido : true,
  ...(vivos ? { datosVivos: vivos } : {}),
} }];
