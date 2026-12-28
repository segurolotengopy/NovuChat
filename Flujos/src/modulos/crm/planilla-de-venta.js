// =============================================================================
// MÓDULO miniCRM · DECISIÓN DE GUARDAR EL PROSPECTO DE UNA VENTA DIGITAL (`crmPlanillaDeVenta`)
// =============================================================================
// Complementa a `prospecto-de-venta.js` (`crmProspectoDeVenta`): decide SI el turno ya resuelto de una venta sin agente se guarda en la planilla y, si sí, con qué prospecto.
// Se INCLUYE (paquete `crm-venta` del `construir.mjs` del flujo), nunca se copia. Es la misma regla que aplica el armado de Walisuma, para los flujos de venta que no comparten ese «Armar mensajes».
// Función pura. `guardarPlanilla` solo si TODO esto se cumple:
//   hay id y hoja de la planilla (sin id, el flujo ni consulta Google);  no es el modo prueba;  la puerta del turno dejó seguir (nada de suspendido, uso extendido ni cliente pausado por Tomar);
//   el número no es de otro país (`t.fueraDePais`, fuera de los prefijos del comercio: un flujo que no le responde con un texto propio no tiene un plan para ese caso);  hay un mensaje;  y el plan no es «nada», «suspendido», «uso_extendido» ni «bloqueado».
// LA PLANILLA NUNCA TUMBA LA ATENCIÓN: si calcular el prospecto lanzara por un dato inesperado, el turno igual responde y simplemente no se escribe en la hoja. Mensajes: ninguno (0 por conversación).
// x = { cfg, prueba, puerta, t, from, msgs, tipoDePlan, plan, fichaAntes, avisoSalio, ahoraMs }   →   { guardarPlanilla, prospectoPlanilla }   (con x nulo: no se guarda nada)
function crmPlanillaDeVenta(x) {
  const sin = { guardarPlanilla: false, prospectoPlanilla: null };
  if (!x || typeof x !== 'object') return sin;
  const cfg = x.cfg && typeof x.cfg === 'object' ? x.cfg : {};
  const t = x.t && typeof x.t === 'object' ? x.t : {};
  const planillaOk = String(cfg.planillaProspectosId || '').trim() !== '' && String(cfg.planillaProspectosHoja || '').trim() !== '';
  if (!planillaOk || x.prueba === true || !x.puerta || x.puerta.ruta !== 'sigue' || t.fueraDePais === true || !Array.isArray(x.msgs) || x.msgs.length === 0) return sin;
  if (['nada', 'suspendido', 'uso_extendido', 'bloqueado', 'proteger'].indexOf(x.tipoDePlan) >= 0) return sin;
  try {
    const p = crmProspectoDeVenta({ from: x.from, tipo: x.tipoDePlan, plan: x.plan, fichaAntes: x.fichaAntes, anuncio: t.anuncio === true, avisoSalio: x.avisoSalio === true, nombrePerfil: t.nombrePerfil, ahoraMs: x.ahoraMs });
    return p && typeof p === 'object' ? { guardarPlanilla: true, prospectoPlanilla: p } : sin;
  } catch (e) { return sin; }
}
