// CANCELAR UNA RESERVA QUE YA SALIÓ (módulo Agenda; prefijo `crv`, sin dependencias). El flujo no puede anular una solicitud que ya se avisó al comercio: si el
// cliente pide cancelar «mi reserva» y NO hay un borrador en curso, se pasa con recepción (aviso + botón «Escribir al local») SIN afirmar que quedó cancelada.
// No depende de recordar la reserva: puede haber salido días atrás, y la memoria de la conversación ya venció. Con un borrador en curso, se descarta como siempre.

// ¿Es la cancelación de una reserva ya enviada? `cancelacion` es lo que entendió el flujo ('reserva' = «cancela mi reserva»); `previo`, el estado guardado.
function crvEnviada(cancelacion, previo, reservasOn) {
  return cancelacion === 'reserva' && reservasOn === true && !!previo && !previo.reserva && String(previo.paso || '').indexOf('reserva') !== 0;
}

// Lo que acompaña a la derivación: el motivo del aviso (con las palabras del cliente) y el texto al cliente. `conComprobante`: hay un pedido esperando su comprobante.
function crvDerivacion(dicho, conComprobante) {
  return {
    motivo: 'cancelar una reserva ya enviada',
    avisoExtra: { motivo: ('Quiere cancelar su reserva: «' + String(dicho || '').replace(/\s+/g, ' ').trim()).slice(0, 200) + '»' },
    textoPropio: 'Para cancelar tu reserva, toca «Escribir al local» y lo coordinas directamente con nuestro equipo.'
      + (conComprobante ? ' Tu pedido sigue esperando el comprobante.' : ''),
  };
}
