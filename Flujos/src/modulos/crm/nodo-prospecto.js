// PROSPECTO PARA LA PLANILLA: deja pasar a la planilla SOLO el prospecto que «Armar mensajes» decidio guardar
// (`guardarPlanilla`: hay id y hoja en `Config base` y la ficha cambio). Si no hay ninguno, no devuelve nada y Google ni se
// consulta. Quien ya es cliente nunca llega aca: `ccProspecto` lo deja en null.
//
// `crm.activo === false` en la configuracion de la consola APAGA el modulo: no devuelve nada y Google ni se consulta. Ausente o ilegible = encendido.
//
// EL ORDEN IMPORTA (`executionOrder: v1`). Esta rama cuelga de «Armar mensajes» por debajo del envio al cliente y del CRM, y por
// encima de «Confirmar envío»: guardar no demora la respuesta. Si Meta rechazo el mensaje y «Confirmar envío» termina en error,
// la fila ya quedo guardada: el dato del prospecto es real aunque la respuesta no haya salido.
// MENSAJES: ninguno.
let crmCfg = null;
try {
  const r = $('Traer configuración').first().json || {};
  let cuerpo = r.body === undefined ? r : r.body;
  if (typeof cuerpo === 'string') cuerpo = JSON.parse(cuerpo);
  crmCfg = cuerpo && typeof cuerpo === 'object' ? cuerpo.crm : null;
} catch (e) { crmCfg = null; }
if (!crmActivo(crmSanearConfig(crmCfg))) return [];

// UNA FILA POR CONVERSACION (contrato de la ingesta, `atencion` de la respuesta 200 de «Reportar mensaje (entrante)», ya aplicado este mensaje):
//   `conversacionDesde` = ISO UTC con Z, sin fracciones, o null: el inicio de la conversacion del cobro (ventana fija de 24 h);
//   `conversacionNueva` = true solo si ESTE mensaje abrio conversacion (o bloque nuevo; el CRM NO crea fila por bloque, solo por conversacion).
// El ancla se acota a [ahora - 24 h - 5 min, ahora + 5 min]; fuera de ahi o ilegible = null: el modulo actualiza la fila mas reciente SIN crear.
let desdeMs = null;
let conversacionNueva = false;
// RESPUESTA A LA CAMPANA SALIENTE (solo si el mapa del tenant declara `campanaSaliente`): la senal la CONFIRMA el servidor en la misma respuesta de «Reportar mensaje (entrante)»
// (`campanaSaliente.resultado`: `respuesta` = «Si» aplicado; `baja` o `ya_baja` = «No»). Cualquier otro valor, o la ausencia, no es senal. Un «No» nunca llega a la planilla por el
// armado del turno (la ruta de baja no guarda ficha): por eso se toma de aqui.
let resultadoCampana = '';
try {
  const r = $('Reportar mensaje (entrante)').first().json || {};
  let cuerpo = r.body === undefined ? r : r.body;
  if (typeof cuerpo === 'string') cuerpo = JSON.parse(cuerpo);
  const cs = cuerpo && typeof cuerpo === 'object' && cuerpo.campanaSaliente && typeof cuerpo.campanaSaliente === 'object' ? cuerpo.campanaSaliente.resultado : null;
  if (typeof CRM_MAPA !== 'undefined' && CRM_MAPA && CRM_MAPA.campanaSaliente) resultadoCampana = cs === 'respuesta' ? 'si' : (cs === 'baja' || cs === 'ya_baja' ? 'no' : '');
} catch (e) { resultadoCampana = ''; }
try {
  const r = $('Reportar mensaje (entrante)').first().json || {};
  let cuerpo = r.body === undefined ? r : r.body;
  if (typeof cuerpo === 'string') cuerpo = JSON.parse(cuerpo);
  const a = cuerpo && typeof cuerpo === 'object' ? cuerpo.atencion : null;
  if (a && typeof a === 'object') {
    desdeMs = crmDesdeVentana(a.conversacionDesde, Date.now());
    conversacionNueva = a.conversacionNueva === true;
  }
} catch (e) { desdeMs = null; conversacionNueva = false; }

// LA CAMPANA DE ESTE MENSAJE (Andres, 17/11/2026): el Ad ID y el id de la campana que dejo `Normalizar entrada` viajan con el prospecto SOLO si el productor no los trae; el modulo los escribe
// en la columna opcional `idCampana` al CREAR la fila. Sin `Normalizar entrada` o sin campana, vacios.
let adIdDelMensaje = '';
let campanaIdDelMensaje = '';
try {
  const n = $('Normalizar entrada').first().json || {};
  adIdDelMensaje = typeof n.adId === 'string' ? n.adId : '';
  campanaIdDelMensaje = typeof n.campanaId === 'string' ? n.campanaId : '';
} catch (e) { adIdDelMensaje = ''; campanaIdDelMensaje = ''; }

const out = [];
$input.all().forEach((it, i) => {
  const e = it.json;
  const p = e.prospectoPlanilla;
  if (e.guardarPlanilla === true && p && typeof p === 'object' && p.telefono) {
    // «Ultima interaccion»: si el productor no la trae (captacion, chat), es el instante de este turno.
    const ult = typeof p.ultimaInteraccionMs === 'number' && Number.isFinite(p.ultimaInteraccionMs) ? p.ultimaInteraccionMs : Date.now();
    out.push({ json: Object.assign({}, adIdDelMensaje !== '' ? { adId: adIdDelMensaje } : {}, campanaIdDelMensaje !== '' ? { campanaId: campanaIdDelMensaje } : {}, p, { ultimaInteraccionMs: ult, conversacionDesdeMs: desdeMs }, resultadoCampana === 'si' ? { campanaResultado: 'si', campanaRespuestaMs: Date.now() } : {}), pairedItem: { item: i } });
  }
});
// FILA MINIMA (Andres, 08/11/2026): ESTE mensaje abrio la conversacion (`conversacionNueva`, con ancla) y NINGUN item trajo prospecto porque el flujo filtro su CONTENIDO
// (proteccion por violencia o miedo, modo prueba, otro pais, plan). Se filtra el contenido, no la fila: sale un prospecto con SOLO el telefono y `minima: true`; el modulo
// escribe telefono, fecha y «Ultima interaccion», con Etapa, Origen y clasificacion vacios y Estado «Sin seguimiento»; sin nombre, texto ni motivo. La planilla tiene que
// estar configurada (id y hoja en `Config del negocio`). Solo en la apertura: los demas turnos no consultan la hoja. Una carrera de dos mensajes simultaneos puede dar dos filas.
// El telefono sale de «Normalizar entrada» si existe; si no, del `from` del item (solo digitos, 8 a 15). Sin telefono verificado FALLA a la vista (no se inventa uno).
// RAFAGA: cada mensaje arranca su ejecucion y todas reportan; solo la primera recibe `conversacionNueva` true, pero la que RESPONDE tras la espera puede ser la del 2.o mensaje
// (con false). Por eso tambien vale una conversacion que abrio hace menos de 2 minutos; el modulo no duplica: ve la fila de esta conversacion y solo refresca.
if (!out.length && desdeMs !== null && (conversacionNueva === true || (Date.now() - desdeMs >= 0 && Date.now() - desdeMs <= 120000))) {
  let lista = false;
  try {
    const c = $('Config del negocio').first().json || {};
    lista = String(c.planillaProspectosId || '').trim() !== '' && String(c.planillaProspectosHoja || '').trim() !== '';
  } catch (e) { lista = false; }
  if (lista) {
    const solo = (v) => { const d = String(v === undefined || v === null ? '' : v).replace(/\D/g, ''); return d.length >= 8 && d.length <= 15 ? d : ''; };
    let verificado = '';
    try { verificado = solo($('Normalizar entrada').first().json.from); } catch (e) { verificado = ''; }
    let delItem = '';
    const todos = $input.all();
    for (let k = 0; k < todos.length && !delItem; k++) delItem = solo((todos[k].json || {}).from);
    if (verificado !== '' && delItem !== '' && verificado !== delItem) throw new Error('miniCRM: el telefono de la fila minima no coincide entre «Normalizar entrada» y el turno');
    const tel = verificado || delItem;
    if (tel === '') throw new Error('miniCRM: la conversacion abrio y no hay un telefono verificado para la fila minima');
    out.push({ json: Object.assign({ telefono: tel, minima: true, senales: {}, ultimaInteraccionMs: Date.now(), conversacionDesdeMs: desdeMs }, resultadoCampana === 'si' ? { campanaResultado: 'si', campanaRespuestaMs: Date.now() } : {}), pairedItem: { item: 0 } });
  }
}
// La senal de la campana sin ficha que la lleve (el «No», o un «Si» que no guardo prospecto): un item `soloCampana` con SOLO el telefono verificado. Nunca crea fila: el modulo escribe
// el resultado en las filas que el telefono ya tiene. Sin telefono verificado no sale nada (no se inventa uno). Va debajo del envio: no puede romper la respuesta.
if (resultadoCampana !== '' && !out.some((x) => x.json.campanaResultado === 'si')) {
  try {
    const d = String($('Normalizar entrada').first().json.from === undefined ? '' : $('Normalizar entrada').first().json.from).replace(/\D/g, '');
    if (d.length >= 8 && d.length <= 15) out.push({ json: { telefono: d, soloCampana: true, campanaResultado: resultadoCampana, campanaRespuestaMs: Date.now(), senales: {} }, pairedItem: { item: 0 } });
  } catch (e) { /* sin telefono verificado: sin senal */ }
}
return out;
