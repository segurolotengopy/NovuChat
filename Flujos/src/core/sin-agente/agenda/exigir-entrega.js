// ENTREGA (regla I-ENTREGA, «se entrega lo que se promete»): un mensaje del turno cuenta como entregado SOLO si Meta devolvió `messages[0].id`, por el envío principal o por su respaldo en texto. Si
// alguno no salió por ninguno de los dos (al paciente, a recepción o al doctor), la ejecución termina en ERROR en vez de en `success`. Lo llama el ÚLTIMO nodo del flujo: cuando corre, el envío, el
// reporte de lo que sí salió y las demás ramas ya terminaron. El error no lleva teléfono, nombre ni texto. Con el envío saltado (modo prueba sin `enviarDeVerdad`) o con el nodo de envío DESACTIVADO
// (deja pasar su entrada) no hay respuesta de Meta que verificar.
function cnExigirEntrega(items) {
  if (!cnNodo('Enviar a WhatsApp')) return;
  const principales = cnTodos('Enviar a WhatsApp');
  if (principales.some((j) => j.sinMensajes === false)) return;
  const conId = (j) => String((((j && j.messages) || [])[0] || {}).id || '') !== '';
  const esperados = items.filter((i) => i && i.sinMensajes !== true).length;
  const entregados = principales.filter(conId).length + cnTodos('Enviar respaldo').filter(conId).length;
  if (entregados < esperados) {
    throw new Error('Entrega fallida: ' + (esperados - entregados) + ' de ' + esperados + ' mensaje(s) del turno sin entregar, ni por el envío ni por su respaldo en texto.');
  }
}
