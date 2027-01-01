/**
 * EL REPORTE DE UN TURNO PROTEGIDO (`core/conversacion/turno-protegido.js`). El ítem de «Armar mensajes» trae `protegido` ('nueva' o 'sigue') y el servidor tiene que
 * enterarse en la misma vuelta, salga o no el mensaje. Sin nodos ni llamadas de más: se amplían las tres expresiones de la cadena común que ya existen.
 *   - Meta aceptó el mensaje: el reporte de siempre, más `pase` y, si la marca es nueva, `evento: 'no_contactar'` con `riesgo`. Un `pase` o un `evento` propios del turno (un pago) quedan como están: ahí solo se suma `riesgo`.
 *   - No lo aceptó (ni el respaldo): el evento `transferido`, que no es un mensaje: no cuenta, no se guarda en el hilo y deja la misma marca.
 * Sin `protegido` en el ítem, cada expresión da exactamente lo mismo que antes. Lo llaman solo los armadores cuyos comercios pueden encender la protección.
 */
const M = "$('Armar mensajes').first().json";
const ACEPTADO = '!!($json && !$json.error && ($json.idMeta || (Array.isArray($json.messages) && $json.messages[0] && $json.messages[0].id)))';
const dentro = (expresion) => {
  const x = /^=\{\{ ([\s\S]*) \}\}$/.exec(String(expresion));
  if (!x) throw new Error('reporte protegido: la expresión de la cadena común no tiene la forma esperada');
  return x[1];
};

export function injertarReporteProtegido(flujo) {
  const nodo = (nombre) => {
    const n = (flujo.nodes || []).find((x) => x.name === nombre);
    if (!n) throw new Error(`reporte protegido: falta «${nombre}»`);
    return n;
  };
  for (const nombre of ['¿Reportar? (saliente)', '¿Meta aceptó?']) {
    const c = nodo(nombre).parameters.conditions.conditions[0];
    c.leftValue = `={{ (${dentro(c.leftValue)}) || (${M}.reportar === true && !!${M}.protegido) }}`;
  }
  const reporte = nodo('Reportar mensaje (saliente)').parameters;
  reporte.jsonBody = `={{ ((m, cuerpo, aceptado) => !m.protegido ? cuerpo : JSON.stringify(aceptado ? ((c) => Object.assign({ pase: { motivo: 'atencion_personal' } }, c, m.protegido === 'nueva' ? { evento: c.evento || 'no_contactar', riesgo: true } : {}))(JSON.parse(cuerpo)) `
    + `: { telefono: m.para, direccion: 'saliente', evento: 'transferido', motivo: 'atencion_personal', riesgo: m.protegido === 'nueva' ? true : undefined }))(${M}, ${dentro(reporte.jsonBody)}, ${ACEPTADO}) }}`;
  // Por el relé, un envío incierto detiene la ejecución: antes, en la rama de más arriba, sale el reporte si el turno es protegido.
  const salidas = ((flujo.connections['¿Qué hacer con el envío?'] || {}).main || [])[2];
  if (salidas && salidas.some((s) => s.node === 'Detener por envío incierto')) salidas.unshift({ node: '¿Reportar? (saliente)', type: 'main', index: 0 });
  return flujo;
}
