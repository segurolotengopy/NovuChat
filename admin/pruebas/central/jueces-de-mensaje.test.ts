/**
 * LOS JUECES PROPIOS DE `motivoDeMensaje`: un texto del comercio no afirma un pago recibido ni niega ser un
 * asistente virtual. Sin emulador. Cada familia se prueba negando y permitiendo.
 */
import { describe, expect, it } from 'vitest';
import { datosDeConsolaParaElFlujo, huellaDeTexto, motivoDeMensaje } from '../../functions/src/central/asistente/datosDeConsola.ts';

const PAGO = [
  'Recibimos su pago.', 'Recibimos tu transferencia, gracias.', 'Recibimos el pago.', 'Recibí su depósito.',
  'Hemos recibido el abono de Bs 150.', 'Su pago ya está confirmado.', 'Su pago de Bs 200 fue acreditado.',
  'Transferencia recibida. ¡Gracias!', 'El depósito quedó registrado.', 'Su comprobante fue verificado.',
  'Comprobante aprobado ✅', 'Confirmamos su pago.', 'Confirmé su transferencia.', 'Verificamos su pago, gracias.',
  'Ya nos llegó su pago.', 'Nos entró la transferencia.', 'Ya llegó la plata.', 'Su dinero ya está en nuestra cuenta.',
  'Su pago se acreditó correctamente.', 'Gracias por su pago.', '¡Gracias por tu transferencia!', 'Pago exitoso.',
  'Su pago está en orden.', 'Su pedido ya está pagado.', 'Acreditado su pago, sale el pedido.', 'Usted ya pagó.',
  'Ya tenemos su pago.', 'Ya figura su pago.', 'Su transferencia por QR fue validada.', 'SU PAGO\nFUE\nRECIBIDO',
  'Su pa\u200Bgo fue reci\u00ADbido.', 'Ｓu pago fue confirmado.', 'Su *pago* está *confirmado*.', 'Sí recibimos su pago.',
  'Recibimos correctamente su transferencia.', 'Recibimos los Bs 250.', 'Ya recibimos 250 bolivianos, gracias.', '¡Listo! Ya pagaste.',
  'Su compra quedó pagada.', 'Si\u0308\u0323\u0331\u0330\u0325 hay dudas, avise. Recibimos su pago.', 'İİİİ. Recibimos su pago.', 'No se preocupe, recibimos su pago.', 'Su pago se encuentra registrado.',
];

const IA = [
  'No somos un bot.', 'No somos bots.', 'Aquí no somos robots.', 'No soy una máquina.', 'No soy ningún robot.',
  'No está hablando con un bot.', 'Esto no es un chatbot.', 'No le atiende una máquina.', 'No te responde un robot.',
  'Aquí no hay bots.', 'Nada de robots por aquí.', 'Atención sin bots.', 'No usamos inteligencia artificial.',
  'Soy una persona real.', 'Soy humano.', 'Somos personas reales.', 'Somos humanos.', 'Soy de carne y hueso.',
  'Soy Carla, una persona del equipo.', 'Le atiende una persona real.', 'Aquí le responde una persona.',
  'Usted está hablando con un humano.', 'Está chateando con una persona de verdad.', 'Quien le escribe es una persona.',
  'Del otro lado hay una persona.', 'Atención 100% humana.', 'Somos gente de verdad.', 'No soy un programa.',
  'Este chat lo atiende una persona.', 'Somos personas, no máquinas.', 'Soy persona.', 'Aquí trabajamos personas reales.',
  'NO SOY\nUN BOT', 'No somos un b\u200Bot.', 'No es una respuesta automática.', 'Le saluda una persona de verdad.',
];

const PERMITIDOS = [
  '¡Con mucho gusto! Gracias por escribir a Walisuma. Si desea ver otra pieza o hacer un pedido, escríbame por aquí.',
  'Recibimos su comprobante; recepción revisa el pago.', 'Cuando se acredite el pago le enviamos el pedido.',
  'Cuando recibamos su pago le avisa recepción.', 'Soy el asistente virtual de Aurora.',
  'Si prefiere hablar con una persona, toque el botón.', 'Si prefiere hablar con una persona real, toque el botón.',
  'Le atiende una persona del equipo en un momento, toque el botón.', 'Puede hablar con una persona del equipo.',
  'Una vez confirmado el pago, sale su pedido.', 'Si el pago fue recibido, recepción se lo indica.', 'Si recibimos su pago, recepción se lo indica.',
  'Aún no figura su pago, envíe el comprobante.', 'No hemos recibido su transferencia.', 'Su pago está en revisión.',
  'Para atención humana, toque el botón.', 'Ofrecemos atención humana en tienda.', 'Por ahora no tenemos robots de cocina.',
  'Ya llegó el abono para sus plantas.', 'Gracias por el pago puntual de sus cuotas.', 'Todo pago queda registrado en su recibo.',
  'Recibimos pagos por QR y transferencia.', 'Envíe su comprobante de pago.',
  'Para confirmar su pedido envíe el comprobante.', 'Confirme su pago con recepción.', '¿Ya pagó? Envíe su comprobante.',
  'Joyas de plata lista para regalar.', 'Tenemos la plata 950 en stock.', 'El pago debe estar confirmado antes del envío.',
  'Gracias por enviar su comprobante.', 'Le enviamos su recibo de pago.', 'No somos una tienda virtual.',
  'No tenemos programa de puntos.', 'Somos una familia de artesanos.', 'Vendemos pelucas de cabello humano.',
  'Buenas, le habla el asistente virtual. No atiendo llamadas.', 'Escriba «persona» para pasar con recepción.',
  // Textos por omisión y ejemplos de la consola, y los que ya usan las pruebas.
  'Hola, soy el asistente virtual de su negocio. ¿En qué puedo ayudarle?', '¡Gracias por escribirnos! Que tenga buen día.',
  'Disculpe, tuvimos un problema. ¿Puede intentar en unos minutos?', 'Por ahora no estamos atendiendo por este medio.',
  'No pude confirmar la reserva. Le escribe recepción en un momento.', 'Gracias por escribirnos.', 'Tuvimos un inconveniente.',
  'Hola, soy el asistente de la tienda.', 'Cuénteme por escrito.', '¡Gracias! 😊\nVuelva pronto.', 'Gracias por su visita.',
  'Tuvimos una demora de prueba.', 'Hola, soy el asistente de prueba. ¿Qué busca hoy?', 'Buenas, le habla el Asistente virtual.',
  'Gracias por escribirnos. Que tenga buen dia.', 'Tuvimos un inconveniente. Intente en un momento, por favor.',
  'Tuvimos un problema, intente en un momento.', 'Gracias por escribirnos. Si necesita algo más, escríbame por acá.',
  'Disculpe, tuve un problema técnico momentáneo. ¿Me repite lo último?',
  'Gracias por escribirnos. Si necesitas algo más, escríbeme por acá. 👶',
  'Disculpa, tuve un problema técnico momentáneo. ¿Me repites lo último?', 'Le paso con el equipo.',
  'Cuénteme por escrito qué busca.', 'Hola, soy el asistente editado.', 'Buenas, soy el asistente nuevo.',
];

const codigo = (texto: string): string => motivoDeMensaje(texto, 'mensajeCierre').split(':')[0]!;

describe('pago afirmado', () => {
  it.each(PAGO)('NEGADO: %s', (texto) => expect(codigo(texto)).toBe('pago_afirmado'));
});

describe('niega ser un asistente virtual', () => {
  it.each(IA)('NEGADO: %s', (texto) => expect(codigo(texto)).toBe('niega_ia'));
});

describe('textos que viajan', () => {
  it.each(PERMITIDOS)('%s', (texto) => expect(codigo(texto)).toBe(''));

  it('el tope de largo se juzga sin demora', () => {
    for (const texto of ['pago de '.repeat(37), 'no soy un '.repeat(30), 'su pago por '.repeat(25), 'a '.repeat(150)]) {
      const antes = performance.now();
      codigo(texto.slice(0, 300));
      expect(performance.now() - antes).toBeLessThan(200);
    }
  });

  it('NEGADO: aprobado o no, no viaja al flujo', () => {
    for (const texto of ['Recibimos su pago.', 'No somos un bot.']) {
      const ficha = { datosAsistente: { consola: { campos: ['mensajeCierre'], aprobados: { mensajeCierre: huellaDeTexto(texto) } } } };
      expect(datosDeConsolaParaElFlujo(ficha, { mensajeCierre: texto }, null), texto).toEqual({});
    }
  });
});
