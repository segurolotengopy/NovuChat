// ENTREGA (regla I-ENTREGA, «se entrega lo que se promete»): un mensaje del turno cuenta como entregado SOLO si Meta devolvió `messages[0].id`, por el envío principal o por su respaldo en texto. Si
// alguno no salió por ninguno de los dos (al paciente, a recepción o al doctor), la ejecución termina en ERROR en vez de en `success`. Lo llama el ÚLTIMO nodo del flujo: cuando corre, el envío, el
// reporte de lo que sí salió y las demás ramas ya terminaron. El error no lleva teléfono, nombre ni texto. Con el envío saltado (modo prueba sin `enviarDeVerdad`) no hay nada que verificar.
// Un nodo de envío que deja pasar su entrada (desactivado, o falla del nodo con «continuar») SOLO se tolera en modo prueba: en producción es un mensaje que no salió.
// Con `urgente` el error es SOLO el código fijo `ENTREGA_URGENTE_FALLIDA`: el flujo de errores (`core/barridos/armar-alerta.js`) lo reconoce por coincidencia exacta y alerta como urgente. Sin «:»
// ni conteos: el nodo Code de n8n parte el mensaje en los dos puntos y le agrega « [line N]».
function cnExigirEntrega(items, urgente) {
  if (!cnNodo('Enviar a WhatsApp')) return;
  const principales = cnTodos('Enviar a WhatsApp');
  if (cnCfg().modoPrueba === true && principales.some((j) => j.sinMensajes === false)) return;
  const conId = (j) => String((((j && j.messages) || [])[0] || {}).id || '') !== '';
  const esperados = items.filter((i) => i && i.sinMensajes !== true).length;
  const entregados = principales.filter(conId).length + cnTodos('Enviar respaldo').filter(conId).length;
  if (entregados < esperados) {
    if (urgente === true) throw new Error('ENTREGA_URGENTE_FALLIDA');
    throw new Error('Entrega fallida: ' + (esperados - entregados) + ' de ' + esperados + ' mensaje(s) del turno sin entregar, ni por el envío ni por su respaldo en texto.');
  }
}
