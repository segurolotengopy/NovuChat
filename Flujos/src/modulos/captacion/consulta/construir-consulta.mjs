// =============================================================================
// ARMADOR del «catálogo consultable con ficha en documento» (módulo `captacion`)
// =============================================================================
// El cliente solo escribe un manifiesto (`crearArmadorDeConsulta`): su plantilla, sus datos y sus opciones. Las librerías, los nodos del módulo y los injertos comunes se ponen aquí.
// Marcas que entiende la plantilla: `@@vd:<nodo común>`, `@@cq:<nodo del módulo>`, `@@medio:<paquete>`, `@@cred:<clave>`, `@@dato:<ruta>@@` y `@@vd-enmascarar@@`.
// Sin importar de otros módulos ni de `Flujos/clientes/`: `comun` (los `cn*`), `reemplazarTextos` y el miniCRM (`crm.pieza`) entran por el manifiesto.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { armarVariante, leerProyecto } from '../../../core/sin-agente/construir.mjs';
import { MARCADOR_URL_DEL_RELE, PREFIJO_CREDENCIAL_RELE, hallazgosDelEnvioRele, injertar, parametrosDeMensajeRele } from '../../../core/sin-agente/envio.mjs';
import { injertarReporteProtegido } from '../../../core/sin-agente/reporte-protegido.mjs';
import { hallazgosDeLaRevision, injertarRevisionDeTexto, NODOS_DE_LA_REVISION, protegeEnFicha, sinRevisionDeTexto } from '../../../core/sin-agente/revision-de-texto.mjs';
import { injertarReceptor, leerReceptorDeOrigen, NODOS_DEL_RECEPTOR } from '../../../core/receptor/receptor.mjs';
import { REINTENTO_GET_RELE, hallazgosDelGuardado, injertarGuardado, numeroDelAncla, urlDescargaRele } from '../../../core/sin-agente/guardado.mjs';
import { hallazgosDelIndicador, injertarIndicador } from '../../../core/indicador/indicador-escritura.mjs';
import { hallazgosDeLaRafaga, injertarRafaga } from '../../../core/rafaga/rafaga.mjs';
import { textosDeHallazgos as hallazgosDeExpresionesN8n } from '../../../core/sin-agente/expresiones.mjs';
import { problemasDeReferencias } from '../../../core/sin-agente/referencias.mjs';
import { aplicarDatosDelManifiesto, declararDatosEnVivo } from '../../../core/datos/datos-del-tenant.mjs';
import { hallazgosDelModelo, injertarModeloClaude, LLAMADA_DE_VENTA } from '../../../core/modelo/modelo.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
const SRC = join(AQUI, '../../..');
const CONSOLA = 'https://us-east1-novuchat-demo.cloudfunctions.net';
const NODO_PRUEBA = 'Entrada de prueba';
const CORTE = '\n\nAHORA: ';
const MARCADOR = /^REEMPLAZAR_[A-Z0-9_]+$/;

const src = (...rutas) => rutas.map((r) => join(SRC, r));
// Lo que lleva todo nodo (el orden importa: `consulta.js` usa `fv*` y `ct*`).
const LIBRERIAS = src('core/texto/identidad.js', 'core/texto/niega-ia-implicita.js', 'core/texto/seguro.js', 'core/sin-agente/ficha-venta.js', 'modulos/captacion/consulta/consulta.js');
const MENSAJES = 'core/sin-agente/mensajes.js';
const AVISO = 'core/conversacion/aviso-recepcion.js';
const BAJA = 'core/conversacion/baja.js';
const PROTEGIDO = 'core/conversacion/turno-protegido.js';
const NODOS_DEL_MODULO = {
  // El filtro trae el lector de importes con que se calcula qué entra en el presupuesto.
  'decidir-turno': src(BAJA, AVISO, 'core/texto/filtro-redaccion-opciones.js', 'core/conversacion/proteccion-de-conversacion.js', PROTEGIDO),
  'armar-avisos': src(MENSAJES, AVISO, PROTEGIDO),
  'armar-mensajes': src('core/texto/niega-ia-normalizado.js', MENSAJES, 'core/texto/filtro-redaccion.js', 'core/texto/filtro-redaccion-opciones.js', BAJA, PROTEGIDO),
  'registrar-turno': [],
};
const NODOS_COMUNES = {
  'carga-de-entrada': 'core/sin-agente/turno/carga-de-entrada.js',
  'config-del-negocio': ['core/datos/datos-en-vivo.js', 'core/sin-agente/venta-digital/config-del-negocio.js'],
  'normalizar-entrada': ['core/conversacion/proteccion-de-conversacion.js', 'core/sin-agente/venta-digital/normalizar-entrada.js'],
  'puerta-del-turno': 'core/sin-agente/turno/puerta-del-turno.js',
};
const MEDIOS = {
  'm-transcripcion': src('core/medios/preparar-transcripcion.js'),
  'm-imagen': src('core/medios/anuncio-por-titular.js', 'core/medios/preparar-imagen.js'),
  'm-no-aceptado': src('core/medios/medio-no-aceptado.js'),
};

// ---- ENVÍO POR EL RELÉ (dato del tenant `envio: { canal: 'rele', cliente }` y `credenciales.rele`). Sin ese dato, nada de esto corre y el armado sale por Graph.
const esRele = (datos) => (datos.envio || {}).canal === 'rele';
const CREDENCIAL_RELE = new RegExp(`^${PREFIJO_CREDENCIAL_RELE}[a-z0-9-]+$`);
const ID_DEL_MEDIO = "{{ String($('Normalizar entrada').first().json.mediaId || '').replace(/[^A-Za-z0-9_-]/g, '') }}";
// El relé exige `?telefono=<phone_number_id>` en los GET de medios; en prueba, como el indicador, el número esperado manda sobre el del cuerpo.
const N_ENTRANTE = "$('Normalizar entrada').first().json";
const N_CONFIG = "$('Config del negocio').first().json";
const TELEFONO_DEL_MEDIO = `{{ String(${N_CONFIG}.modoPrueba === true && ${N_CONFIG}.phoneNumberIdEsperado ? ${N_CONFIG}.phoneNumberIdEsperado : ${N_ENTRANTE}.phoneNumberId).replace(/\\D/g, '') }}`;
const EXIGE_URL_DE_META = "String($json.url || '').startsWith('https://lookaside.fbsbx.com/') && ";

/** Los nodos propios de la plantilla que hablan con Meta pasan al relé: el aviso a recepción y la lectura del medio entrante (info y contenido). */
function pasarPlantillaAlRele(flujo, datos, archivo) {
  const tomar = (nombre) => {
    const n = nodo(flujo, nombre);
    if (!n) throw new Error(`${archivo}: la plantilla no trae «${nombre}»`);
    return n;
  };
  const credencialDelRele = () => ({ httpHeaderAuth: { id: '', name: '@@cred:rele' } });
  const aviso = tomar('Enviar aviso');
  const A = "$('Armar avisos').first().json";
  aviso.parameters = parametrosDeMensajeRele({
    cliente: datos.envio.cliente, credenciales: { rele: datos.credenciales.rele }, rol: 'aviso',
    pnidExpresion: `${A}.phoneNumberId`, payloadExpresion: `${A}.payload`, destinoExpresion: `${A}.para`, nExpresion: `${A}.n`, lote: {},
  });
  aviso.credentials = credencialDelRele();
  for (const [nombre, sufijo] of [['Obtener URL del medio (general)', ''], ['Descargar medio', '/contenido']]) {
    const n = tomar(nombre);
    n.parameters.url = `=${MARCADOR_URL_DEL_RELE}/v1/envio/medios/${ID_DEL_MEDIO}${sufijo}?telefono=${TELEFONO_DEL_MEDIO}`;
    n.parameters.options = { ...n.parameters.options, redirect: { redirect: { followRedirects: false } } };
    n.credentials = credencialDelRele();
    Object.assign(n, REINTENTO_GET_RELE);
  }
  // El relé informa el medio sin URL: el tamaño se sigue exigiendo igual.
  const tamano = tomar('¿Tamaño aceptable?').parameters.conditions.conditions[0];
  if (!String(tamano.leftValue).includes(EXIGE_URL_DE_META)) throw new Error(`${archivo}: «¿Tamaño aceptable?» no tiene la forma esperada`);
  tamano.leftValue = tamano.leftValue.replace(EXIGE_URL_DE_META, '');
}

// Por el relé cada mensaje lleva su número (`cmNumerar`, para la Idempotency-Key) y la ficha sale SOLO por id de medio: el relé descarta todo `link`, así que un
// enlace daría un documento sin medio; con esto sale el texto con el botón de contacto. El código del nodo no cambia: se envuelve.
const NODOS_NUMERADOS = ['armar-avisos', 'armar-mensajes'];
function envolverParaElRele(nombre, codigo) {
  const porId = nombre === 'armar-mensajes';
  return [
    ...(porId ? ['const cqDocumentoConEnlace = cqDocumento;'] : []),
    'const cqTurno = () => {',
    ...(porId ? ["const cqDocumento = (item, fuente, pie) => (/^\\d{6,25}$/.test(String(fuente)) ? cqDocumentoConEnlace(item, fuente, pie) : null);"] : []),
    codigo,
    '};',
    'return cmNumerar(cqTurno().map((i) => i.json)).map((json) => ({ json }));',
  ].join('\n');
}

/** Lo que no puede quedar en un flujo que va por el relé. */
function hallazgosDelCanalRele(flujo) {
  const h = [...hallazgosDelEnvioRele(flujo)];
  const base = `=${MARCADOR_URL_DEL_RELE}/v1/envio/`;
  // La única URL al relé que no empieza literalmente por la base es la descarga del guardado (una expresión): se exige exacta.
  let descargaDelGuardado = null;
  try { descargaDelGuardado = urlDescargaRele(MARCADOR_URL_DEL_RELE, numeroDelAncla((flujo.nodes || []).find((n) => n.name === 'Reportar mensaje (entrante)'))); } catch (e) { h.push(String(e.message)); }
  for (const n of flujo.nodes) {
    const { jsCode, ...p } = n.parameters || {};
    if (['graph.facebook.com', 'lookaside.fbsbx.com'].some((anfitrion) => JSON.stringify(p).includes(anfitrion))) h.push(`«${n.name}»: llama a Meta directo en un flujo que va por el relé`);
    if (Object.values(n.credentials || {}).some((c) => /graph/i.test(String(c.name)))) h.push(`«${n.name}»: lleva la credencial de Graph en un flujo que va por el relé`);
    const claves = ((p.headerParameters || {}).parameters || []).map((x) => x.name);
    const url = String(p.url || '');
    if (String(p.method) === 'POST' && url.includes('/v1/envio/') && !claves.includes('Idempotency-Key')) h.push(`«${n.name}»: POST al relé sin Idempotency-Key`);
    const conCredencialDelRele = Object.values(n.credentials || {}).some((c) => String(c.name).startsWith(PREFIJO_CREDENCIAL_RELE));
    if (conCredencialDelRele && !url.startsWith(base) && !(n.name === 'Descargar medio (guardado)' && url === descargaDelGuardado)) h.push(`«${n.name}»: lleva la credencial del relé y su URL no empieza por el marcador del relé`);
    if (String(p.method || 'GET') === 'GET' && url.includes('/v1/envio/medios/') && !url.includes('?telefono=')) h.push(`«${n.name}»: GET de medios al relé sin ?telefono`);
    if (['Obtener URL del medio (general)', 'Descargar medio'].includes(n.name) && (((p.options || {}).redirect || {}).redirect || {}).followRedirects !== false) h.push(`«${n.name}»: no puede seguir redirecciones`);
  }
  return h;
}

const nodo = (flujo, nombre) => flujo.nodes.find((n) => n.name === nombre);
const asignaciones = (flujo) => Object.fromEntries((nodo(flujo, 'Config base')?.parameters.assignments.assignments || []).map((a) => [a.name, a.value]));

// PUERTA DE LA ENTREGA (regla I-ENTREGA 3): el reporte saliente solo corre si Meta devolvió un id. Solo se reencamina la conexión de la cadena común; sus nodos quedan intactos.
function ponerPuertaDeEntrega(flujo, archivo, rele) {
  const reporta = flujo.connections['¿Reportar? (saliente)'];
  if (reporta?.main?.[0]?.length !== 1 || reporta.main[0][0].node !== 'Reportar mensaje (saliente)') throw new Error(`${archivo}: la cadena común cambió: «¿Reportar? (saliente)» ya no cuelga de «Reportar mensaje (saliente)»`);
  const [x, y] = nodo(flujo, '¿Reportar? (saliente)').position;
  flujo.nodes.push({
    id: 'meta-acepto', name: '¿Meta aceptó?', type: 'n8n-nodes-base.if', typeVersion: 2.2, position: [x + 120, y - 160],
    parameters: { options: {}, conditions: { combinator: 'and', options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 }, conditions: [
      // Por el relé el envío principal llega como lo deja «Leer respuesta del relé» (`idMeta`); el respaldo, como la respuesta del relé (`messages`).
      { id: 'c1', leftValue: rele
        ? "={{ !!($json && !$json.error && ($json.idMeta || (Array.isArray($json.messages) && $json.messages[0] && $json.messages[0].id))) }}"
        : '={{ !!($json && !$json.error && Array.isArray($json.messages) && $json.messages[0] && $json.messages[0].id) }}', rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } },
    ] } },
  });
  reporta.main[0] = [{ node: '¿Meta aceptó?', type: 'main', index: 0 }];
  // Si salió el respaldo, se reporta como texto y con su texto real, no como el documento que Meta rechazó.
  const reporte = nodo(flujo, 'Reportar mensaje (saliente)');
  const antes = "tipo: m.tipoReporte, texto: m.texto || ''";
  if (!reporte || !String(reporte.parameters.jsonBody).includes(antes)) throw new Error(`${archivo}: el reporte del saliente no tiene la forma esperada`);
  reporte.parameters.jsonBody = reporte.parameters.jsonBody.replace(antes, "tipo: $('Enviar respaldo').isExecuted ? 'text' : m.tipoReporte, texto: ($('Enviar respaldo').isExecuted ? m.respaldo : m.texto) || ''");
  flujo.connections['¿Meta aceptó?'] = { main: [[{ node: 'Reportar mensaje (saliente)', type: 'main', index: 0 }], []] };
}

/** Una entrega totalmente fallida deja la ejecución con error, en la rama más baja: corre después de la del miniCRM y la fila no se pierde. */
function ponerFalloDeEntrega(flujo, archivo) {
  const registrar = nodo(flujo, 'Registrar turno');
  if (!registrar) throw new Error(`${archivo}: la plantilla no trae «Registrar turno»`);
  const [x, y] = registrar.position;
  flujo.nodes.push({
    id: 'entrega-fallida', name: '¿Entrega fallida?', type: 'n8n-nodes-base.code', typeVersion: 2, position: [x + 240, y + 700],
    parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: "if ($('Registrar turno').first().json.entregaFallida === true) throw new Error('Entrega fallida: Meta rechazó el envío y también su respaldo en texto; el cliente quedó sin respuesta.');\nreturn [];\n" },
  });
  const salidas = flujo.connections['Registrar turno']?.main?.[0] || [];
  flujo.connections['Registrar turno'] = { main: [[...salidas, { node: '¿Entrega fallida?', type: 'main', index: 0 }]] };
}

export function crearArmadorDeConsulta(manifiesto) {
  const m = manifiesto || {};
  for (const k of ['tenant', 'carpeta', 'archivoDeDatos', 'topeDeNodos', 'comun', 'datosDelTenant', 'modelo', 'reemplazarTextos']) {
    if (!m[k]) throw new Error(`armador de consulta: falta «${k}» en el manifiesto`);
  }
  const { pieza: piezaCrm, ...opcionesCrm } = m.crm || {};
  if (m.crm && !piezaCrm) throw new Error('armador de consulta: «crm» necesita «crm.pieza» (lo que exporta `modulos/crm/construir-crm.mjs`)');
  const flujos = m.flujos || { produccion: `${m.tenant}.json`, prueba: `${m.tenant}.prueba.json` };
  const opcionesModelo = { llamadas: [LLAMADA_DE_VENTA], credencial: m.modelo.credencial, modelo: m.modelo.id, corte: CORTE, conservarReintentos: true };

  function cargarDatos(ruta = m.archivoDeDatos) {
    const datos = JSON.parse(readFileSync(ruta, 'utf8'));
    for (const [k, v] of Object.entries({ ...datos.credenciales, pruebaRuta: datos.pruebaRuta })) {
      // La credencial del relé es el NOMBRE de la credencial de n8n («AAB1 envío · <alias>»), no un secreto.
      if (k === 'rele' && esRele(datos) && CREDENCIAL_RELE.test(String(v))) continue;
      if (!MARCADOR.test(String(v))) throw new Error(`datos: «${k}» tiene que ser un marcador REEMPLAZAR_* (el repositorio es público)`);
    }
    if (datos.envio && !['graph', 'rele'].includes(datos.envio.canal)) throw new Error('datos: «envio.canal» es graph o rele');
    if (m.crm) {
      const h = piezaCrm.validarMapaCrm(datos.crm);
      if (h.length) throw new Error(`datos: el mapa del miniCRM no es válido: ${h.join('; ')}`);
    }
    return datos;
  }

  function proyectoDe(tope) {
    const carpeta = resolve(m.carpeta);
    // La raíz es el ancestro común de la carpeta del cliente y de `Flujos/`: nada de fuera se puede incluir.
    const partes = resolve(SRC, '..').split(sep);
    const otras = carpeta.split(sep);
    let i = 0;
    while (i < partes.length && partes[i] === otras[i]) i += 1;
    const comunes = [].concat(m.comun).map((r) => resolve(carpeta, r));
    const paquetes = { ...MEDIOS, ...Object.fromEntries(Object.entries(NODOS_COMUNES).map(([n, r]) => [`vd-${n}`, src(...[].concat(r))])) };
    const crm = piezaCrm ? piezaCrm.rutasPaqueteCrmSenales() : {};
    for (const k of Object.keys(crm)) paquetes[k] = [].concat(crm[k]);
    return leerProyecto(carpeta, {
      plantilla: 'flujo.plantilla.json', raiz: relative(carpeta, partes.slice(0, i).join(sep) || sep) || '.',
      librerias: LIBRERIAS, comun: comunes, paquetes,
      variantes: [{ archivo: flujos.produccion, nombre: 'datos' }, { archivo: flujos.prueba, nombre: 'datos' }],
    }, tope ? { tope } : {});
  }

  function armar(proyecto, datos, prueba, { origenReceptor, raizDatos } = {}) {
    const archivo = prueba ? flujos.prueba : flujos.produccion;
    const flujo = JSON.parse(JSON.stringify(proyecto.plantilla));
    if (!prueba) {
      flujo.nodes = flujo.nodes.filter((n) => n.name !== NODO_PRUEBA);
      delete flujo.connections[NODO_PRUEBA];
    }
    const rele = esRele(datos);
    if (rele) pasarPlantillaAlRele(flujo, datos, archivo);
    const credencial = (clave) => {
      const k = prueba && (clave === 'graph' || clave === 'gemini') ? `${clave}Prueba` : clave;
      const v = datos.credenciales[k];
      if (!v) throw new Error(`${archivo}: falta el dato «credenciales.${k}»`);
      return v;
    };
    if (m.crm) {
      const registrar = nodo(flujo, 'Registrar turno');
      if (!registrar) throw new Error(`${archivo}: la plantilla no trae «Registrar turno»`);
      const rama = piezaCrm.ramaCrm({ desde: 'Registrar turno', credencial: '@@cred:crm', paquete: 'crm-decidir-senales', x: registrar.position[0] + 240, y: registrar.position[1], ...opcionesCrm });
      flujo.nodes.push(...rama.nodes);
      Object.assign(flujo.connections, rama.connections);
      const previas = flujo.connections['Registrar turno']?.main?.[0] || [];
      flujo.connections['Registrar turno'] = { main: [[...previas, { node: rama.entrada, type: 'main', index: 0 }]] };
    }
    ponerFalloDeEntrega(flujo, archivo);
    const enmascarar = () => {
      const f = /\nconst ctEnmascarar = (\(texto, conservarCelular(?:, prefijoDeCodigo)?\) => \{[\s\S]*?\n\});\n/.exec(readFileSync(join(SRC, 'core/texto/enmascarar.js'), 'utf8'));
      if (!f) throw new Error(`${archivo}: no se encontró «ctEnmascarar»`);
      return f[1];
    };
    const conLibrerias = (codigo) => [...proyecto.librerias, ...proyecto.comun, ...codigo].join('\n\n') + '\n';
    for (const n of flujo.nodes) {
      n.parameters = m.reemplazarTextos(n.parameters, datos, `${archivo} · ${n.name}`);
      const p = n.parameters;
      if (typeof p.jsonBody === 'string') p.jsonBody = p.jsonBody.replace('@@vd-enmascarar@@', enmascarar);
      for (const c of Object.values(n.credentials || {})) {
        const x = /^@@cred:(\w+)$/.exec(String(c.name));
        if (x) c.name = x[1] === 'crm' ? `Google Sheets miniCRM (crm-${m.tenant})` : credencial(x[1]);
      }
      if (n.name === 'Config base') {
        p.assignments.assignments = Object.entries(datos.configBase || {}).map(([name, value]) => ({
          id: `cb_${name}`, name, type: typeof value, value: prueba && name === 'planillaProspectosId' ? '' : value,
        }));
      }
      const marca = typeof p.jsCode === 'string' ? /^@@(vd|cq|medio):([a-z0-9-]+)$/.exec(p.jsCode) : null;
      if (!marca) continue;
      const [, tipo, nombre] = marca;
      if (tipo === 'cq') {
        const paquetes = NODOS_DEL_MODULO[nombre];
        if (!paquetes) throw new Error(`${archivo} · ${n.name}: el módulo no trae el nodo «${nombre}»`);
        const fuentes = [...paquetes, join(AQUI, 'nodos', `${nombre}.js`)].map((r) => readFileSync(r, 'utf8').trimEnd());
        if (rele && NODOS_NUMERADOS.includes(nombre)) fuentes.push(envolverParaElRele(nombre, fuentes.pop()));
        p.jsCode = conLibrerias(fuentes);
      } else {
        const fuente = proyecto.paquetes[tipo === 'vd' ? `vd-${nombre}` : nombre];
        if (!fuente) throw new Error(`${archivo} · ${n.name}: no hay un paquete «${nombre}»`);
        p.jsCode = tipo === 'vd' ? conLibrerias(fuente) : fuente.join('\n\n') + '\n';
      }
    }
    const armado = nodo(flujo, 'Armar mensajes');
    if (!armado) throw new Error(`${archivo}: la plantilla no trae «Armar mensajes»`);
    const canal = rele ? { canal: 'rele', cliente: datos.envio.cliente } : {};
    injertar(flujo, {
      ...canal, credenciales: { ...(rele ? { rele: credencial('rele') } : { graph: credencial('graph') }), ingesta: credencial('ingesta') }, ingestaUrl: `${CONSOLA}/ingesta`,
      entrada: 'Normalizar entrada', desde: [armado.position[0] + 240, armado.position[1]],
    });
    ponerPuertaDeEntrega(flujo, archivo, rele);
    injertarReporteProtegido(flujo);
    injertarGuardado(flujo, { ...canal, guardarUrl: `${CONSOLA}/guardarMedio` });
    injertarIndicador(flujo, { ...canal, ancla: { nodo: '¿Conversar con el modelo?' } });
    const listo = JSON.parse(armarVariante({ ...proyecto, plantilla: flujo }, { archivo, nombre: prueba ? datos.nombreFlujoPrueba : datos.nombreFlujo, quitar: [] }));
    aplicarDatosDelManifiesto(listo, { flujo: archivo, tenant: m.tenant, datosDelTenant: m.datosDelTenant }, raizDatos);
    declararDatosEnVivo(listo, { tenant: m.tenant, sinClaves: m.sinDatosEnVivo });
    if (!prueba) {
      injertarReceptor(listo, opcionesDelReceptor(datos), origenReceptor ?? leerReceptorDeOrigen());
      listo.connections['Descartar repetidos'] = { main: [[{ node: 'Config base', type: 'main', index: 0 }]] };
    }
    if (m.rafaga) injertarRafaga(listo, m.rafaga);
    if (m.crm) piezaCrm.injertarCrm(listo, datos.crm);
    injertarModeloClaude(listo, opcionesModelo);
    // La protección de la conversación, encendida en los datos del comercio, revisa también lo que contesta el código. Apagada, el flujo queda igual (+0 nodos).
    if (protegeEnFicha(asignaciones(listo).ficha)) injertarRevisionDeTexto(listo, opcionesModelo);
    return JSON.stringify(listo, null, 2) + '\n';
  }

  const opcionesDelReceptor = (datos) => ({
    quitar: 'WhatsApp Trigger', destino: 'Config base', marcadorRuta: datos.receptor.ruta,
    wabaIdEsperado: datos.receptor.wabaIdEsperado, urlVerificador: datos.receptor.urlVerificador,
  });

  /** Lo que no puede faltar ni sobrar en lo armado. Devuelve la lista de hallazgos (vacía si cumple). */
  function guardias(flujo, datos, { prueba = false, origenReceptor, tope = m.topeDeNodos } = {}) {
    const h = [];
    const enTope = flujo.nodes.filter((n) => !NODOS_DE_LA_REVISION.includes(n.name)).length;   // los 2 de la revisión de texto existen solo con la protección encendida y se declaran aparte
    if (enTope > tope) h.push(`${enTope} nodos: pasa el tope de ${tope}`);
    const s = flujo.settings || {};
    if (s.executionOrder !== 'v1') h.push('settings.executionOrder tiene que ser v1');
    if (s.saveDataSuccessExecution !== 'none' || s.saveDataErrorExecution !== 'none' || s.saveExecutionProgress !== false || s.saveManualExecutions !== false) h.push('las ejecuciones no se guardan (none, none, false, false)');
    for (const n of flujo.nodes) {
      if (/whatsAppTrigger/i.test(n.type)) h.push(`«${n.name}»: un WhatsApp Trigger está prohibido`);
      if (/calendar/i.test(n.type)) h.push(`«${n.name}»: este flujo no lleva calendario`);
      if (/\/subscriptions|subscribed_apps/.test(JSON.stringify(n.parameters))) h.push(`«${n.name}»: llama a las suscripciones de Meta`);
    }
    if (prueba) {
      if (NODOS_DEL_RECEPTOR.some((n) => nodo(flujo, n))) h.push('la variante de prueba no lleva la entrada del receptor');
    } else {
      const esperado = injertarReceptor({ nodes: [{ name: 'Config base' }], connections: {} }, opcionesDelReceptor(datos), origenReceptor ?? leerReceptorDeOrigen());
      for (const e of esperado.nodes.filter((n) => NODOS_DEL_RECEPTOR.includes(n.name))) {
        if (JSON.stringify(nodo(flujo, e.name)) !== JSON.stringify(e)) h.push(`«${e.name}» falta o no es el de la entrada del receptor`);
      }
      for (const [de, c] of Object.entries(esperado.connections)) if (JSON.stringify(flujo.connections[de]) !== JSON.stringify(c)) h.push(`la conexión de «${de}» no es la de la entrada del receptor`);
    }
    const orden = (a, b) => {
      const x = nodo(flujo, a);
      const y = nodo(flujo, b);
      return !!x && !!y && y.position[1] > x.position[1] && (flujo.connections[a]?.main?.[0] || []).some((c) => c.node === b);
    };
    // La ficha se cuenta enviada después de enviar: «Registrar turno» cuelga de «Armar mensajes», debajo de la cadena de envío.
    if (!orden('Armar mensajes', 'Registrar turno')) h.push('«Registrar turno» tiene que colgar de «Armar mensajes» y estar más abajo que él');
    h.push(...hallazgosDelIndicador(flujo, { exigir: true }), ...hallazgosDelGuardado(flujo), ...hallazgosDeExpresionesN8n(flujo), ...problemasDeReferencias(flujo).map(String),
      ...hallazgosDelModelo(sinRevisionDeTexto(flujo), opcionesModelo), ...hallazgosDeLaRevision(flujo, opcionesModelo));
    if (m.rafaga) h.push(...hallazgosDeLaRafaga(flujo, { exigir: true, campos: m.rafaga.campos, fuente: m.rafaga.fuente, consumidor: m.rafaga.consumidor }));
    if (m.crm) h.push(...piezaCrm.hallazgosCrm(flujo, datos.crm));
    if (esRele(datos)) h.push(...hallazgosDelCanalRele(flujo));
    return h.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)));
  }

  /** Solo un flujo completo se publica: sin marcadores, con la plantilla del aviso aprobada y una fuente de documento por cada ítem del catálogo. */
  function guardiaDePublicacion(flujo) {
    const h = [];
    const texto = JSON.stringify((flujo.nodes || []).map((n) => { const { jsCode, ...p } = n.parameters || {}; return [p, n.credentials]; }));
    for (const x of new Set(texto.match(/REEMPLAZAR_[A-Z0-9][A-Z0-9_]*/g) || [])) h.push(`marcador sin sustituir: ${x}`);
    const base = asignaciones(flujo);
    if (base.plantillaAvisoRecepcionEstado !== 'APPROVED') h.push('la plantilla del aviso no está APPROVED');
    let catalogo = [];
    let fichas = {};
    try { catalogo = JSON.parse(base.catalogo); } catch { h.push('sin catálogo en «Config base»'); }
    try { fichas = JSON.parse(base.fichasPdf); } catch { /* se informa abajo, ítem por ítem */ }
    // Un enlace solo se publica si su anfitrión está en la lista del comercio (`configBase.anfitrionesDeFichas`, separados por coma).
    const anfitriones = String(base.anfitrionesDeFichas || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    for (const p of catalogo) {
      const fuente = String(fichas[p.id] || '');
      if (!/^(https:\/\/[^\s"'<>\\]+|\d{6,25})$/.test(fuente)) h.push(`fichasPdf no tiene un documento válido para ${p.id}`);
      else if (fuente.startsWith('https:') && nodo(flujo, 'Leer respuesta del relé')) h.push(`fichasPdf de ${p.id}: por el relé la ficha sale por id de medio de Meta, no por enlace`);
      else if (fuente.startsWith('https:') && !(URL.canParse(fuente) && anfitriones.includes(new URL(fuente).hostname))) h.push(`fichasPdf de ${p.id}: su anfitrión no está en «anfitrionesDeFichas»`);
    }
    let boton = {};
    try { boton = JSON.parse(base.botonDerivacion); } catch { /* sin botón: falta el nombre */ }
    if (!String(boton.nombre || '').trim()) h.push('falta «botonDerivacion.nombre» (quien atiende): sin él no se bloquea la suplantación');
    return h;
  }

  /** Arma las dos variantes (o las verifica sin escribir). `tope`, `origenReceptor` y `raizDatos` son para las pruebas. */
  function construir({ datos: ruta, verificar = false, tope, origenReceptor, raizDatos } = {}) {
    const datos = cargarDatos(ruta);
    const proyecto = proyectoDe(tope);
    return [false, true].map((prueba) => {
      const archivo = prueba ? flujos.prueba : flujos.produccion;
      const texto = armar(proyecto, datos, prueba, { origenReceptor, raizDatos });
      const flujo = JSON.parse(texto);
      const hallazgos = guardias(flujo, datos, { prueba, origenReceptor });
      if (hallazgos.length) throw new Error(`${archivo}: ${hallazgos.join('; ')}`);
      const destino = join(resolve(m.carpeta), archivo);
      let actual = null;
      try { actual = readFileSync(destino, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (!verificar) writeFileSync(destino, texto);
      return { archivo, nodos: flujo.nodes.length, existia: actual !== null, alDia: actual === texto };
    });
  }

  function lineaDeComandos(args = process.argv.slice(2)) {
    const valor = (k) => { const i = args.indexOf(k); return i < 0 ? undefined : args[i + 1]; };
    const sueltos = args.filter((a, i) => !['--verificar', '--publicable', '--datos', '--flujo'].includes(a) && !['--datos', '--flujo'].includes(args[i - 1]));
    if (sueltos.length) { console.error(`argumento no reconocido: ${sueltos.join(' ')}`); process.exit(2); }
    try {
      if (args.includes('--publicable')) {
        const h = guardiaDePublicacion(JSON.parse(readFileSync(valor('--flujo') || join(resolve(m.carpeta), flujos.produccion), 'utf8')));
        for (const x of h) console.error(x);
        process.exit(h.length ? 1 : 0);
      }
      const verificar = args.includes('--verificar');
      const salida = construir({ datos: valor('--datos'), verificar });
      for (const r of salida) console.log(`${r.archivo}: ${r.nodos} nodos${verificar ? (r.alDia ? ', al día' : ', DIFIERE') : ''}`);
      process.exit(verificar && salida.some((r) => !r.alDia) ? 1 : 0);
    } catch (e) {
      console.error(e.message);
      process.exit(1);
    }
  }

  return { cargarDatos, construir, guardias, guardiaDePublicacion, lineaDeComandos };
}
