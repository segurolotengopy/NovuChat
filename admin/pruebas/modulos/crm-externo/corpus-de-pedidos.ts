/** Frases INVENTADAS para medir la red amplia de `pedidoDeBaja.ts`. Ninguna viene de una conversación real. */

/** Pedidos de no recibir mensajes, con otras palabras, erratas y sin tildes. La red tiene que verlos TODOS. */
export const PEDIDOS: readonly string[] = [
  'Ya no quiero recibir publicidad', 'no quiero mas promociones', 'Basta de spam por favor', 'dejen de enviarme cosas', 'No me interesa, no insistan',
  'Eliminen mi número de su lista', 'borren mis datos', 'saquen mi telefono de su base', 'Retiren mi contacto por favor', 'quiero que quiten mi número',
  'quiero darme de baja', 'Solicito la baja', 'baja', 'Cancelar suscripción', 'quiero cancelar la suscripcion', 'déjenme tranquila', 'dejame tranquilo ya',
  'No me busquen más', 'ya no me hablen', 'no vuelvan a hablarme', 'no quiero que me llamen nunca más', 'No deseo recibir información', 'no deseo ser contactada',
  'Prefiero que no se comuniquen conmigo', 'eviten mandarme mensajes', 'Por favor absténganse de escribirme', 'paren con los mensajes', 'paren de una vez',
  'Suspendan los envíos a este número', 'mensajes no, gracias', 'no más ofertas', 'ni un mensaje más', 'Estoy harta de sus mensajes', 'me cansé de tanta publicidad',
  'no autorizo el uso de mi número', 'nunca di mi consentimiento', 'respeten mi privacidad', 'olvídense de mí', 'los voy a bloquear', 'voy a denunciarlos por acoso',
  'no les di permiso para escribirme', 'sin publicidad por favor', 'No, gracias, no me interesa', 'quítame de tu lista de difusión', 'sácame del grupo de promociones',
  'desuscribirme', 'unsubscribe', 'Stop messages please', "don't text me again", 'nome escrivan mas', 'no me manden mas mensages', 'ya no me yamen', 'noooo me escribannn',
  'n o m e e s c r i b a n', 'n0 m4s mens4jes', 'nadie me escriba de ahí', 'me molestan mucho sus mensajes', 'ya basta', '🛑', 'dejen de fastidiar',
  'No quiero saber nada de ustedes', 'no me sigan insistiendo', 'cese de envíos por favor', 'que ya no me lleguen sus avisos', 'no quiero que me anden escribiendo a cada rato',
  'Remover mi número', 'este número ya no es de esa persona, bórrenlo de sus registros', 'pueden dejar de mandarme recordatorios?', 'desactiven las notificaciones', 'no acepto mensajes comerciales',
  // Segunda tanda, escrita después de la primera versión de la red.
  'dejen de joder', 'Ya pues, no molesten', 'por favor no me anden mandando nada', 'borren mi contacto', 'me pueden sacar de la lista?', 'quisiera que eliminen mi información', 'no estoy interesada', 'ya no soy cliente, no me contacten', 'cuántas veces tengo que decir que no quiero mensajes', 'respeten, no quiero promociones', 'ya no quiero nada con ustedes', 'no quiero seguir recibiendo esto', 'cómo hago para que no me lleguen más mensajes', 'dejen mi número en paz', 'No escribir más', 'no me manden nada', 'ya no quiero que me escriban', 'Quiten mi cel', 'quiero salir de esta lista', 'dejen de llamar a este número', 'no necesito sus servicios, gracias', 'no vuelvan a comunicarse', 'número equivocado, no escriban', 'me salgo', 'ya no quiero estar en su base de datos', 'hasta cuándo me van a escribir', 'otra vez ustedes, ya les dije que no', 'cortenla con los mensajes', 'no tengo interés', 'dejen de insistir',
  // Tercera tanda.
  'no quiero que me sigan contactando por whatsapp', 'Déjenme en paz por favor', 'porfa ya no me escriban a este numero', 'yo no pedí esta información', 'no recuerdo haberme inscrito, retírenme', 'eliminar mi registro', 'no me gusta que me manden cosas', 'qué pesados, ya paren', 'no quiero más de esto', 'dejen descansar', 'no me vuelvan a escribir jamás', 'quiero que me olviden', 'ya no más por favor', 'ya no uso sus servicios, no me avisen', 'les pido que no me llamen al trabajo', 'por qué me siguen escribiendo', 'no soy su cliente', 'quiten este número de su sistema', 'me están acosando', 'den de baja mi número',
  // Cuarta tanda, de la revisión.
  'no me spameen', 'no estoy de acuerdo con que me escriban', 'no quiero que tengan mi número', 'ya no deseo información', 'STOP ya', 'no me incluyan', 'quiero retirarme',
];

/** Mensajes corrientes de quien agenda, pregunta o pide una persona. Los que la red ve quedan como antes de separar las causas. */
export const COMUNES: readonly string[] = [
  'Hola', 'Buenas tardes, quiero una cita', 'quiero cancelar mi cita', 'no me duele', '¿me llaman?', 'quiero hablar con recepción', 'Necesito hablar con una persona', '¿Cuánto cuesta la consulta?',
  'no puedo el lunes', '¿Tienen turno para mañana en la tarde?', 'cambiar la hora de mi cita por favor', 'para el jueves a las 10', 'Sí, confirmo', 'No, gracias', 'no sé qué día me conviene',
  '¿Dónde quedan?', '¿Atienden los sábados?', 'me pueden llamar por favor', 'llámenme cuando puedan', 'quiero que me escriba la encargada', 'prefiero hablar por teléfono', 'ya les escribí ayer',
  '¿Aceptan tarjeta?', 'mi número es otro, anoten', 'Es para mi hija de 8 años', 'no encuentro la dirección', 'estoy en la puerta', 'Voy a llegar 10 minutos tarde', '¿Hacen factura?',
  'quiero sacar una cita', 'necesito sacarme una foto', '¿Me pueden mandar la ubicación?', 'envíen el precio por favor', '¿Qué horarios hay?', 'gracias, hasta mañana', 'El cliente seleccionó la opción del menú: Cancelar cita (id: cancelar)',
  'El cliente seleccionó la opción del menú: Hablar con recepción (id: recepcion)', '¿Atienden hoy?', 'quisiera reprogramar', 'me equivoqué de día', 'no entiendo', 'eso no es lo que pregunté',
  'Quiero otra hora', 'no me contestan el teléfono', 'no me llegó el mensaje de confirmación', 'no quiero hablar con un robot, páseme con alguien', '¿Tienen alguna promoción?', 'me pidieron mandar mis datos',
  'nadie me llamó', 'quiero saber si recibieron mi mensaje', 'Mi mamá no puede ir, ¿puede ir otro día?', 'no tengo seguro', 'busco un especialista', '¿Cuánto dura?', 'está bien, los espero', 'ok', 'Perfecto', 'no, a las 4 mejor',
  'necesito mi comprobante', '¿Puedo ir sin cita?',
  // Segunda tanda.
  'no alcanzo a llegar', 'mandé el formulario', 'no sé si mandaron la dirección', '¿me avisan cuando haya turno?', 'no me sirve esa hora', 'ya no necesito la cita', 'no recibí el comprobante', 'quiero que me llamen a las 5', 'mi número de carnet es ese', 'está en la planta baja', 'me sacaron una foto ayer', 'no voy a poder ir', '¿no hay antes?', 'no me acuerdo la dirección', 'deje la puerta abierta', 'dejé mi carnet ahí', '¿puedo cancelar con tarjeta?', 'no hay problema', 'no sé cómo llegar', 'a nombre de mi esposo',
];
