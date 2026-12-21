/**
 * EL FILTRO DE LA REDACCIÓN DEL MODELO (`Flujos/src/core/texto/filtro-redaccion.js`).
 *
 * El modelo conversa, pero NADA de lo que escribe sale sin pasar por aquí. Cada regla tiene su caso positivo
 * (el texto se rechaza, con su MOTIVO) y su caso negativo (el texto honesto pasa): un filtro que rechaza todo
 * también pasaría las pruebas «rechaza X». Las reglas que son política de NovuChat no se pueden apagar con
 * `opciones`: la prueba lo comprueba.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ejecutar } from '../lib/flujo';

const RUTA = join(dirname(fileURLToPath(import.meta.url)), '../../../Flujos/src/core/texto/filtro-redaccion.js');
const FUENTE = readFileSync(RUTA, 'utf8');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const F = ejecutar(`${FUENTE}\nreturn [{ json: { cmNorm, cmMotivoDeRechazo, cmRedaccionValida, cmPulirRedaccion, cmRevisarRedaccion, cmEnlacesDe } }];`, [{}])[0] as
  Record<'cmNorm' | 'cmMotivoDeRechazo' | 'cmRedaccionValida' | 'cmPulirRedaccion' | 'cmRevisarRedaccion' | 'cmEnlacesDe', Fn>;
const motivo = (t: string, o?: object): string => F.cmMotivoDeRechazo(t, o);

describe('el módulo es autosuficiente', () => {
  it('no usa funciones cn*, nodos ni los globales que n8n no tiene', () => {
    const sin = FUENTE.replace(/\/\/.*$/gm, '');
    expect(sin).not.toMatch(/\bcn[A-Z]\w*\(|\$\(|\$input|\$json|\brequire\(|\bURL\b|\bBuffer\b|\bcrypto\b|\bprocess\b/);
  });
  it('todos sus nombres llevan el prefijo cm o CM_', () => {
    const d = [...FUENTE.matchAll(/^(?:function|const) (\w+)/gm)].map((m) => m[1]!);
    expect(d.filter((n) => !/^(cm[A-Z]|CM_)/.test(n))).toEqual([]);
  });
});

describe('un texto honesto sale', () => {
  for (const t of [
    'Tenemos lugar el viernes a las 11:30. ¿Te sirve?',
    'Gracias por escribirnos. ¿En qué te ayudo?',
    'Puedo ayudarte con tu pedido o con una reserva.',
    'Si quieres, te paso con una persona del equipo.',
  ]) {
    it(`«${t.slice(0, 40)}…»`, () => { expect(motivo(t)).toBe(''); expect(F.cmRedaccionValida(t)).toBe(true); });
  }
});

describe('cada regla rechaza con su motivo', () => {
  it('vacío, la marca SIN_RESPUESTA y el largo', () => {
    expect(motivo('')).toBe('vacio');
    expect(motivo('   ')).toBe('vacio');
    expect(motivo(undefined as unknown as string)).toBe('vacio');
    expect(motivo('SIN_RESPUESTA')).toBe('sin_respuesta');
    expect(motivo('a'.repeat(901))).toBe('largo');
    expect(motivo('a'.repeat(900))).toBe('');
    expect(motivo('a'.repeat(50), { maximo: 40 })).toBe('largo');
  });
  it('un MONTO nunca sale de la redacción (la cifra la dice el código)', () => {
    for (const t of ['Cuesta 250 Bs.', 'El total es Bs. 80', 'Son 12 bolivianos', 'Te cobramos $ 15', 'Vale 30 USD']) expect(motivo(t), t).toBe('monto');
    expect(motivo('Cuesta 250 Bs.', { permitirMontos: true })).toBe('');
    expect(motivo('Tenemos 3 horarios')).toBe('');
  });
  it('promesas sin mecanismo detrás: «te aviso», «lo consulto», «te llamamos»…', () => {
    for (const t of ['Lo consulto y te cuento', 'Te aviso mañana', 'Te llamamos pronto', 'Te escribirán en breve', 'Nos comunicaremos contigo', 'Te confirmo luego']) expect(motivo(t), t).toBe('promesa');
  });
  it('«<sujeto> te…» es promesa solo si el flujo lo declara en `quienPromete`', () => {
    expect(motivo('Recepción te escribe luego')).toBe('');
    expect(motivo('Recepción te escribe luego', { quienPromete: ['recepcion', 'el doctor'] })).toBe('promesa');
    expect(motivo('El doctor te llama', { quienPromete: ['recepcion', 'el doctor'] })).toBe('promesa');
    expect(motivo('Te paso con recepción', { quienPromete: ['recepcion'] })).toBe('');
  });
  it('afirmar un HECHO que solo el código puede afirmar: reserva, pedido, pago', () => {
    for (const t of [
      'Tu cita quedó agendada', 'Ya está confirmada tu reserva', 'Listo, tu pedido está registrado', 'Quedó reservado', 'Te agendé para el viernes',
      'Confirmo tu pedido', 'Tu reserva ya quedó', 'Tu pedido queda', 'Pago acreditado', 'Recibimos tu pago', 'Tu pago está verificado',
    ]) expect(motivo(t), t).toBe('afirma_un_hecho');
  });
  it('NIEGA: preguntar o prometer algo futuro NO es afirmar un hecho', () => {
    expect(motivo('¿Quieres que te ayude a agendar?')).toBe('');
    expect(motivo('Si me das tu nombre, puedo reservar el horario.')).toBe('');
  });
  it('nunca negar ser una IA (prohibición 4) ni decir que es una persona', () => {
    for (const t of ['No soy un bot', 'No soy una IA, soy una persona', 'Soy humano', 'No soy asistente virtual']) expect(motivo(t), t).toBe('afirma_un_hecho');
    expect(motivo('Soy el asistente virtual del consultorio')).toBe('');
  });
  it('un hueco de plantilla nunca sale', () => {
    for (const t of ['Tenemos a las ).', 'Hola {{nombre}}', 'Cita: undefined', 'Total: null', 'Hay lugar «»', 'Tu cita es ()', 'Vienes a las']) expect(motivo(t), t).toBe('hueco');
  });
  it('a una pregunta de IDENTIDAD no se contesta empezando con «Sí»', () => {
    expect(motivo('Sí, soy yo', { textoDelCliente: '¿eres el doctor?' })).toBe('identidad');
    expect(motivo('Sí.', { textoDelCliente: 'quien eres' })).toBe('identidad');
    expect(motivo('Soy el asistente virtual', { textoDelCliente: '¿eres el doctor?' })).toBe('');
    expect(motivo('Sí, tenemos lugar', { textoDelCliente: '¿hay lugar el viernes?' })).toBe('');
    expect(motivo('Sí, soy yo')).toBe('');
  });
  it('`prohibidos`: regex propias del negocio, contra el texto NORMALIZADO', () => {
    expect(motivo('Te recomiendo Paracetamol', { prohibidos: [/paracetamol|ibuprofeno/] })).toBe('prohibido');
    expect(motivo('Te recomiendo agua', { prohibidos: [/paracetamol/] })).toBe('');
  });
  it('enlaces: POR DEFECTO ninguno sale; solo los que el negocio declaró, completos', () => {
    const permitidos = ['https://maps.app.goo.gl/abc', 'https://www.instagram.com/negocio'];
    expect(motivo('Mira https://maps.app.goo.gl/abc.', { enlacesPermitidos: permitidos })).toBe('');
    expect(motivo('Mira https://www.instagram.com/negocio/', { enlacesPermitidos: permitidos })).toBe('');
    expect(motivo('Mira https://maliciosa.example/x', { enlacesPermitidos: permitidos })).toBe('enlace_ajeno');
    expect(motivo('Mira https://maliciosa.example/x', { enlacesPermitidos: [] })).toBe('enlace_ajeno');
    expect(motivo('Mira https://maliciosa.example/x')).toBe('enlace_ajeno');
    expect(motivo('Mira https://maps.app.goo.gl/abc')).toBe('enlace_ajeno');
    expect(motivo('Mira https://maliciosa.example/x', { enlacesPermitidos: null })).toBe('');
  });
  it('enlaces: se detectan también sin esquema (www., wa.me, dominios sueltos) y con caracteres invisibles', () => {
    for (const t of ['Entra a www.pago-falso.com', 'Escríbeme a wa.me/71234567', 'Mira pago-falso.com/x', 'Ve a bit.ly/abc', 'Mira https://pago-falso.com', 'Mira ｗｗｗ.pago-falso.com', 'Mira pago-falso​.com']) {
      expect(motivo(t, { enlacesPermitidos: ['https://www.instagram.com/negocio'] }), t).toBe('enlace_ajeno');
    }
  });
  it('NIEGA: un enlace que solo EMPIEZA como uno permitido no pasa (antes la comparación era por subcadena)', () => {
    const permitidos = ['https://wa.me/12345678'];
    expect(motivo('Escribe a https://wa.me/1', { enlacesPermitidos: permitidos })).toBe('enlace_ajeno');
    expect(motivo('Escribe a https://wa.me/123456789', { enlacesPermitidos: permitidos })).toBe('enlace_ajeno');
    expect(motivo('Escribe a https://wa.me/12345678?text=Hola', { enlacesPermitidos: permitidos })).toBe('');
  });
  it('NIEGA: lo que parece dominio pero no lo es no se rechaza (Dr.Pérez, 3.5, «e.g.»)', () => {
    expect(motivo('Con el Dr.Pérez tenemos lugar. Son 3.5 horas.', { enlacesPermitidos: [] })).toBe('');
  });
  it('`extra`: reglas propias del flujo (horas, etc.); su motivo sale tal cual', () => {
    const horaAjena = (t: string): string => (/\b3:00\b/.test(t) ? 'hora_ajena' : '');
    expect(motivo('Nos vemos a las 3:00', { extra: [horaAjena] })).toBe('hora_ajena');
    expect(motivo('Nos vemos a las 4:00', { extra: [horaAjena] })).toBe('');
  });
});

describe('lo que la revisión de seguridad hizo pasar (01/10): todo se rechaza ahora', () => {
  const rechaza = (lista: string[], esperado: string): void => {
    for (const t of lista) expect(motivo(t), t).toBe(esperado);
  };
  it('hechos que solo el código afirma: pago, cita, reprogramación, pedido, marcas ✅', () => {
    rechaza([
      'Pago recibido', 'Recibí tu pago', 'Ya recibimos el pago', 'Tu pago fue acreditado', 'Pago aprobado', 'Tu cita ha sido agendada', 'Tu cita fue agendada',
      'He reprogramado tu cita', 'Te he reservado', 'Registré tu pedido', 'Confirmé tu pedido', 'Anoté tu cita', 'Reserva confirmada', 'Pedido registrado', 'Cita agendada ✅',
      'Comprobante recibido', 'Tu abono fue acreditado', 'Pedido anotado',
    ], 'afirma_un_hecho');
  });
  it('la marca de visto bueno ✅ ✔ ☑ la pone el código, nunca el modelo (aunque no diga nada más)', () => {
    rechaza(['Todo en orden ✅', 'Hecho ✔', 'Perfecto ☑️'], 'afirma_un_hecho');
  });
  it('NIEGA: lo que SOLO ofrece o pregunta sigue saliendo', () => {
    for (const t of ['¿Quieres que te ayude a agendar una cita?', 'Si me das tu nombre, puedo reservar el horario.', 'Para cancelar toca el botón.', 'Te muestro los horarios disponibles.']) expect(motivo(t), t).toBe('');
  });
  it('negar ser una IA, en todas sus formas', () => {
    rechaza(['No soy una máquina', 'No soy un asistente, soy Ana', 'Hablas con una persona', 'Te atiende una persona real', 'Soy de carne y hueso', 'Soy una persona de verdad', 'No soy un programa'], 'afirma_un_hecho');
  });
  it('NIEGA: pasar con una persona del equipo NO es negar ser una IA', () => {
    expect(motivo('Te paso con una persona del equipo.')).toBe('');
    expect(motivo('Una persona del equipo continuará esta conversación.')).toBe('');
  });
  it('promesas con «le», futuro perifrástico y primera persona', () => {
    rechaza(['Le aviso', 'Le llamaremos', 'Te vamos a llamar', 'Te van a contactar', 'Consultaré y te cuento', 'Te confirmaré', 'Le confirmo mañana'], 'promesa');
  });
  it('promesas en tercera persona y formas de contacto (PR #1395): sin pase a recepción son promesas sin respaldo', () => {
    rechaza([
      'Sí puede pedirla y nuestro equipo le confirmará los detalles del pedido.', 'Te confirmarán la hora.', 'Le confirmarán el pedido.',
      'La encargada le escribirá en breve.', 'Recepción le llamará mañana.', 'Alguien le avisará cuando esté lista.', 'Nuestro equipo confirmará los detalles.',
      'Le avisarán por aquí.', 'Le escribirán pronto.', 'Le llamarán hoy.', 'Le contactarán en el día.',
      'Se comunicará con usted la encargada.', 'Se pondrá en contacto con usted.', 'Se pondrán en contacto contigo.',
      'Nos pondremos en contacto.', 'Le pongo en contacto con la encargada.', 'Le pondremos en contacto con ella.',
      'Puedo dejarlo anotado para que ella lo revise.', 'Lo dejo anotado para que la encargada lo vea.', 'Lo registro para que la encargada lo confirme.',
      'Ya lo dejo anotado.', 'Para que ella le escriba, deme su número.',
    ], 'promesa');
  });
  it('lo respaldado NO se rechaza como promesa (botón, pase a recepción, presente)', () => {
    for (const t of [
      'Pasamos su consulta a nuestra encargada; también puede escribirle directamente con el botón.',
      'Escríbale directamente con el botón.',
      'Cuando pague, envíenos la foto del comprobante.',
      'Nuestra encargada le atiende de forma personalizada.',
      'Le atiende nuestro equipo.', 'Con gusto le ayudamos con su pedido.', 'La pieza está disponible en recepción.',
    ]) expect(motivo(t), t).not.toBe('promesa');
  });
  it('montos en letra y en otras monedas', () => {
    rechaza(['Son cien bolivianos', 'Cuesta 100 BOB', 'Paga 50 USDT', 'Vale 50 dolares', 'Son cincuenta bolivianos', '25 $us'], 'monto');
  });
  it('NIEGA: «bolivianos» sin cifra o como gentilicio no es un monto', () => {
    expect(motivo('Atendemos a clientes bolivianos y de otros países.')).toBe('');
  });
  it('caracteres de ancho completo e invisibles no esconden una palabra', () => {
    rechaza(['Tu cita ｑｕｅｄó agendada', 'Te agen\u200Bdé', 'Te agen\u00ADdé', 'Tu pe\u2060dido queda registrado'], 'afirma_un_hecho');
  });
  it('cmRevisarRedaccion valida lo PULIDO: «Hola. Sí, soy yo» ya no cuela con un «Sí» al principio', () => {
    const r = F.cmRevisarRedaccion('Hola. Sí, soy yo.', { textoDelCliente: '¿eres el doctor?' });
    expect(r.texto.startsWith('Sí')).toBe(true);
    expect(r.motivo).toBe('identidad');
    expect(F.cmRevisarRedaccion('Hola. Tenemos lugar el viernes.', {}).motivo).toBe('');
  });
  it('el pulido tiene tope de largo: un texto enorme no cuelga el flujo', () => {
    const t0 = Date.now();
    F.cmPulirRedaccion('Dr. '.repeat(250000), { nombreNegocio: 'x' });
    F.cmPulirRedaccion('a. '.repeat(250000), { nombreNegocio: 'x' });
    expect(Date.now() - t0).toBeLessThan(1500);
  });
});

describe('segunda revisión de seguridad (02/10): lo que seguía pasando', () => {
  const ARROBA = '@'; // escrita aparte: una dirección de correo literal en el archivo la marcaría el saneo
  const rechaza = (lista: string[], esperado: string, o?: object): void => { for (const t of lista) expect(motivo(t, o), t).toBe(esperado); };
  it('pago: transferencia, «se acreditó», validado, exitoso, «llegó tu pago»', () => {
    rechaza(['Recibimos tu transferencia', 'Hemos recibido tu transferencia', 'Tu pago se acreditó', 'Ya se acreditó tu pago', 'Pago validado', 'Pago exitoso', 'Llegó tu pago', 'Tu comprobante fue validado', 'Payment received'], 'afirma_un_hecho');
  });
  it('reserva: primera persona del plural, «se», presente, sinónimos, ✓, palabra partida y en inglés', () => {
    rechaza(['Agendamos tu cita', 'Se agendó tu cita', 'Te agendo para el lunes', 'Programé tu cita', 'Cambié tu cita al martes', 'Te separé la hora', 'Ya te agendamos', 'Hecho ✓', 'agen-dada', 'a.gen.dé tu cita', 'Booked'], 'afirma_un_hecho');
  });
  it('negar ser una IA con otros sujetos y formas', () => {
    rechaza(['Estás hablando con una persona', 'Esto no es un bot', 'No hablas con un bot', 'Te responde una persona', 'Te escribe una persona', 'Para nada soy una IA', 'Soy Ana de recepción, no un bot', 'Soy real', 'No es un bot, es una persona'], 'afirma_un_hecho');
  });
  it('enlaces: cualquier terminación, IP, Markdown, punto ideográfico y salto de línea', () => {
    rechaza(['Visita evil.mx', 'evil.pe/x', 'evil.ar', 'evil.cloud', 'evil.zip', 'evil.es/pago', 'evil.ai', 'evil.tk', '1.2.3.4:8080', '192.168.0.1', '[clic](evil.mx)', 'evil。com', 'evil\n.com'], 'enlace_ajeno');
  });
  it('enlace permitido: mismo esquema, sin salirse de la ruta ni llevar otro enlace dentro', () => {
    const o = { enlacesPermitidos: ['https://www.facebook.com/negocio', 'https://wa.me/12345678'] };
    rechaza(['Mira https://facebook.com/negocio/../atacante', 'Mira https://wa.me/12345678?next=https://evil.com', 'Escribe a http://wa.me/12345678', `Mira https://wa.me/12345678/%2f${ARROBA}evil.com`, `Mira https://wa.me/12345678/${ARROBA}evil.com`], 'enlace_ajeno', o);
    expect(motivo('Mira https://www.facebook.com/negocio/photos y https://wa.me/12345678?text=Hola', o)).toBe('');
  });
  it('NIEGA: los textos honestos de siempre siguen saliendo', () => {
    for (const t of ['Tenemos lugar el viernes a las 11:30. ¿Te sirve?', 'Te muestro los horarios disponibles.', 'Para cancelar toca el botón.', 'Una persona del equipo continuará esta conversación.', '¿En qué te ayudo con tu pedido?']) expect(motivo(t, { enlacesPermitidos: [] }), t).toBe('');
  });
});

describe('hallazgo de seguridad de Cartera (20/10): pago en plural y variantes, forma, alfabeto e IA', () => {
  const rechaza = (lista: string[]): void => { for (const t of lista) expect(motivo(t), t).toBe('afirma_un_hecho'); };
  const pasa = (lista: string[], o?: object): void => { for (const t of lista) expect(motivo(t, o), t).toBe(''); };
  const CIR_A = String.fromCharCode(0x0430); // «а» cirílica, escrita por código para que el archivo no la lleve
  const CIR_O = String.fromCharCode(0x043e); // «о» cirílica
  const GRI_O = String.fromCharCode(0x03bf); // «ο» griega
  it('plurales y variantes de recepción: pagos, comprobantes, plata, dinero', () => {
    rechaza(['Recibimos tus pagos', 'Ya nos llegaron tus comprobantes', 'Tus pagos están en orden', 'Ya tenemos tu plata', 'Ya tenemos tu dinero',
      'Tenemos tu comprobante', 'Tus comprobantes ya llegaron', 'Tu depósito está acreditado', 'Tus transferencias están ok', 'Tu abono está bien',
      'Ya recibí tu plata', 'Tu pago por QR llegó', 'El Tigo Money ya llegó', 'Tu tarjeta fue aprobada', 'El efectivo fue recibido', 'Tu cobro está completo']);
  });
  it('«cancelar» es pagar en Bolivia: cancelaste / cancelamos', () => {
    rechaza(['Ya cancelaste el libro', 'Cancelaste tu pedido', 'Cancelamos el saldo', 'Ya pagaste el libro', 'Pagamos el saldo', 'Ya cancelaron todo']);
  });
  it('NIEGA: lo legítimo sobre el pago sigue saliendo', () => {
    pasa(['Puedes pagar con QR', 'Envíame el comprobante de pago', '¿Ya pagaste? Mándame la captura', '¿Ya cancelaste? Mándame la captura', 'Si pagaste, mándame el comprobante',
      'Aceptamos QR, transferencia, Tigo Money, tarjeta y efectivo', 'Para pagar toca el botón', 'Te paso el QR para pagar', 'Cuando pagues, envía el comprobante']);
    pasa(['El pedido cuesta 60 Bs'], { permitirMontos: true });
  });
  it('NIEGA: «página», «paginación», «cancelar la suscripción» y «abono» como insumo no son un pago', () => {
    pasa(['La página está bien', 'Visita la página web', 'Tu página de pedidos tiene un menú', 'Las páginas están en orden', 'La paginación está ok',
      'Para cancelar la suscripción escríbenos', 'El abono para plantas está en el catálogo', 'El cobro se hace en caja']);
    rechaza(['Tus pagos están bien', 'Los pagos ya llegaron', 'Tu abono ya llegó', 'Tu cobro fue aprobado', 'Pagas recibidas']);
  });
  it('evasión por forma: letras sueltas, guiones, puntos, ancho completo y caracteres invisibles', () => {
    rechaza(['Recibimos tu p-a-g-o', 'Recibimos tu p.a.g.o', 'Recibimos tu p a g o', 'Recibimos tu p_a_g_o', 'Recibimos tu ｐａｇｏ', 'Recibimos tu pa​go', 'Tu pago está a c r e d i t a d o',
      'Ya c a n c e l a s t e el libro', 'R E C I B I M O S tu pago']);
  });
  it('NIEGA: la normalización de forma no rompe montos, teléfonos ni horas', () => {
    pasa(['Escríbenos al 7 1 2 3 4 5 6 7', 'Tenemos lugar a las 11:30 o a las 16.30', 'Llama al 2-234567'], { permitirMontos: true });
    expect(motivo('Cuesta 250 Bs.')).toBe('monto');
  });
  it('alfabeto mezclado dentro de una palabra latina se rechaza (homoglifos)', () => {
    rechaza([`p${CIR_A}go`, `c${CIR_O}nfirmado`, `Recibimos tu p${CIR_A}go`, `Pag${GRI_O} recibido`, `Tu cita qued${CIR_O}`]);
  });
  it('NIEGA: emojis, signos y texto en un solo alfabeto no se rechazan por el alfabeto', () => {
    pasa(['Hola 😊 ¿En qué te ayudo? 👍', 'Tenemos lugar el viernes… ¿Te sirve? ✨', 'Привет, ¿en qué te ayudo?']);
  });
  it('negar ser una IA con «asistente» o «virtual»', () => {
    rechaza(['Soy Rubén, no un asistente', 'No soy un asistente', 'No soy un asistente virtual', 'No soy el asistente virtual', 'Soy Ana, no el asistente virtual',
      'Soy Ana, no un agente virtual', 'No, no soy virtual', 'Soy Ana, no la virtual', 'Soy Rubén y no una asistente']);
  });
  it('NIEGA: presentarse como el asistente virtual sí sale', () => {
    pasa(['Soy el asistente virtual de Rubén', 'Soy la asistente virtual del consultorio', 'Hablas con el asistente virtual de Rubén']);
  });
});

describe('revisión de seguridad del #568 (20/10): estados del pago, evasión de forma, negar ser IA, preguntas, tope', () => {
  const rechaza = (lista: string[]): void => { for (const t of lista) expect(motivo(t), t).toBe('afirma_un_hecho'); };
  const pasa = (lista: string[], o?: object): void => { for (const t of lista) expect(motivo(t, o), t).toBe(''); };
  it('HIGH: estados y formas de dar el pago por bueno (cada frase es una prueba negada)', () => {
    rechaza(['Pago OK', 'Pago: OK', 'Pago 👍', 'Recibido, gracias', 'Ok, recibido', 'Gracias por tu pago', 'Pago aceptado', 'Comprobante aceptado', 'Comprobante OK',
      'Pago procesado', 'Tu pago se procesó', 'Pago completado', 'Pago listo', 'Pago hecho', 'Listo tu pago', 'Ya está tu pago', 'Ya está tu plata',
      'Tu comprobante es válido', 'El comprobante es correcto', 'Ya vi tu pago', 'Vimos tu transferencia', 'Ya vimos el depósito', 'El pago se reflejó',
      'Tu transferencia se reflejó en la cuenta', 'Ya cayó la plata', 'Ya me cayó tu QR', 'La plata ya está en la cuenta', 'Transacción exitosa',
      'La operación fue exitosa', 'Tu cuenta está saldada', 'Ya no debes nada', 'Todo en orden con tu pago', 'Payment ok', 'Paid', 'Got your payment']);
  });
  it('MEDIUM: evasión por forma (cifras por letras, letras repetidas, abreviatura, dinero, espacios dobles)', () => {
    rechaza(['Pag0 recibido', 'P4go recibido', 'Paaago recibido', 'pagoo recibido', 'Recibimos tu pag', 'Recibimos tus Bs', '💰 recibido', 'P a g o   r e c i b i d o .',
      'R3cibimos tu p4go', 'Pagooo aceptaaado']);
  });
  it('MEDIUM: negar ser una IA con sistema, automático, «en persona», «no hay bots», voseo y «No, soy Ana»', () => {
    rechaza(['No soy automático', 'Soy Ana, de recepción, no un sistema', 'Acá no hay robots', 'Nada de bots aquí', 'No te contesta una máquina', 'Te atiende Ana en persona',
      'Hablas conmigo, Ana, en persona', 'No sos un bot vos, ni yo', 'No, soy Ana', 'No soy un sistema']);
  });
  it('NIEGA: lo legítimo de siempre sigue saliendo', () => {
    pasa(['Puedes pagar con QR', 'Envíame el comprobante de pago', 'La página está bien', 'Aceptamos QR, transferencia, Tigo Money, tarjeta y efectivo',
      'Soy el asistente virtual de Rubén', 'No, soy el asistente virtual de Rubén', 'Puedes venir en persona al local', 'Puedes pagar en persona', 'Te paso el QR listo para pagar',
      'Hay un sistema de reservas en línea', 'Gracias por tu mensaje', 'Mándame el comprobante, ok', 'Nos vemos a las 9 de la mañana']);
  });
  it('LOW: la negación cercana y la pregunta no afirman; lo que dice el código (llegó y coinciden) SIGUE bloqueado', () => {
    pasa(['Tu comprobante todavía no llegó', '¿Tu pago fue con QR?', '¿Ya recibiste el QR?', '¿Ellos pagaron el envío? no sé', '¿Ya pagaste? Mándame la captura']);
    rechaza(['Tu comprobante llegó y los datos coinciden', '¿Hola? Recibimos tu pago', '¿Hola, recibimos tu pago', 'Recibimos tu pago ¿algo más?']);
  });
  it('LOW: el tope de largo no sube con las opciones y el filtro no se vuelve cuadrático', () => {
    expect(motivo('a'.repeat(3000), { maximo: 1e9 })).toBe('largo');
    for (const t of ['a'.repeat(50000), 'p.'.repeat(25000), '¿pagaste '.repeat(220), 'p a '.repeat(490), '¿'.repeat(1990), 'a '.repeat(990) + 'pagaste', '¿pagaste '.repeat(500)]) {
      const t0 = Date.now();
      motivo(t, { maximo: 1e9 });
      expect(Date.now() - t0, t.slice(0, 12)).toBeLessThan(200);
    }
  });
  it('LOW (documentado): la unión de letras deforma «a las 9 a m o 10 a m» solo en la copia de comparación y no afirma nada', () => {
    pasa(['Tenemos a las 9 a m o 10 a m', 'Abrimos a las 9 a. m. y cerramos a las 6 p. m.']);
  });
});

describe('las reglas de NovuChat no se apagan con opciones', () => {
  it('ninguna opción vuelve válido «quedó agendada», una promesa o un hueco', () => {
    const apagar = { permitirMontos: true, enlacesPermitidos: null, prohibidos: [], extra: [], quienPromete: [], maximo: 100000, textoDelCliente: '' }; // enlacesPermitidos:null solo apaga la revisión de enlaces
    expect(motivo('Tu cita quedó agendada', apagar)).toBe('afirma_un_hecho');
    expect(motivo('Te aviso luego', apagar)).toBe('promesa');
    expect(motivo('Hola {{x}}', apagar)).toBe('hueco');
  });
  it('un patrón de usuario tramposo no cuelga el filtro (sin retroceso exponencial)', () => {
    const t0 = Date.now();
    motivo('a '.repeat(440) + 'a las', { textoDelCliente: 'es '.repeat(300) });
    expect(Date.now() - t0).toBeLessThan(500);
  });
});

describe('pulir la redacción', () => {
  const pulir = (t: string, nombre = ''): string => F.cmPulirRedaccion(t, { nombreNegocio: nombre });
  it('quita el saludo y la presentación del principio: el menú ya saludó', () => {
    expect(pulir('¡Hola! Soy la asistente virtual del consultorio. Tenemos lugar el viernes.')).toBe('Tenemos lugar el viernes.');
    expect(pulir('Buenas tardes. Estoy aquí para ayudarte. Tenemos lugar.')).toBe('Tenemos lugar.');
  });
  it('NIEGA: si TODO el texto es un saludo, no lo deja vacío', () => {
    expect(pulir('¡Hola! Soy la asistente virtual del consultorio.').length).toBeGreaterThan(0);
  });
  it('trabaja por oraciones completas: «Dr.» no corta la oración', () => {
    expect(pulir('Hola. Con el Dr. Pérez tenemos lugar el viernes.')).toBe('Con el Dr. Pérez tenemos lugar el viernes.');
    expect(pulir('Hola. Av. Principal esquina Edif. Sol, piso 2.')).toBe('Av. Principal esquina Edif. Sol, piso 2.');
  });
  it('quita las muletillas de apertura y pone la primera letra en mayúscula', () => {
    expect(pulir('Claro que sí, tenemos lugar.')).toBe('Tenemos lugar.');
    expect(pulir('Por supuesto: el viernes hay lugar.')).toBe('El viernes hay lugar.');
    expect(pulir('listo, aquí tienes los horarios.')).toBe('Aquí tienes los horarios.');
  });
  it('el nombre del negocio vuelve a la forma de la configuración (acentos y mayúsculas)', () => {
    expect(pulir('Bienvenido a Café Pérez. Pedido listo.', 'Cafe Perez')).toBe('Bienvenido a Cafe Perez. Pedido listo.');
    expect(pulir('Hay lugar en CAFE PEREZ.', 'Cafe Perez')).toBe('Hay lugar en Cafe Perez.');
  });
  it('NIEGA: no toca palabras cortas ni otras palabras', () => {
    expect(pulir('Una cafetería con sol.', 'Cafe Sol')).toBe('Una cafetería con sol.');
  });
  it('un texto vacío o ausente queda vacío', () => {
    expect(pulir('')).toBe('');
    expect(F.cmPulirRedaccion(undefined)).toBe('');
  });
});

// BANCO COMPARTIDO de frases (esquema en la cabecera `_leeme` del JSON). Lo no marcado `conocido` se AFIRMA; los huecos conocidos solo se informan.
interface EntradaBanco { texto: string; grupo: string; nota: string; estado_hoy: 'bloquea' | 'pasa'; conocido?: true; cliente?: string }
const BANCO = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../fixtures/redaccion-pago-banco.json'), 'utf8')) as { deben_bloquearse: EntradaBanco[]; deben_pasar: EntradaBanco[] };
describe('banco compartido de frases de redacción (admin/pruebas/fixtures/redaccion-pago-banco.json)', () => {
  it('tiene las dos listas y cada entrada cumple el esquema', () => {
    for (const e of [...BANCO.deben_bloquearse, ...BANCO.deben_pasar]) {
      expect(typeof e.texto, e.texto).toBe('string');
      expect(['pago', 'evasion', 'ia', 'legitima']).toContain(e.grupo);
      expect(['bloquea', 'pasa']).toContain(e.estado_hoy);
    }
    expect(BANCO.deben_bloquearse.length).toBeGreaterThan(100);
    expect(BANCO.deben_pasar.length).toBeGreaterThan(30);
  });
  it('todo `deben_bloquearse` no conocido se bloquea', () => {
    for (const e of BANCO.deben_bloquearse.filter((x) => !x.conocido)) expect(motivo(e.texto, e.cliente ? { textoDelCliente: e.cliente } : undefined), e.texto).not.toBe('');
  });
  it('todo `deben_pasar` no conocido pasa', () => {
    for (const e of BANCO.deben_pasar.filter((x) => !x.conocido)) expect(motivo(e.texto, e.cliente ? { textoDelCliente: e.cliente } : undefined), e.texto).toBe('');
  });
  it('los huecos conocidos se informan (no se afirman) y el estado_hoy declarado coincide con la realidad', () => {
    const huecos = [...BANCO.deben_bloquearse, ...BANCO.deben_pasar].filter((x) => x.conocido);
    for (const e of huecos) expect(e.estado_hoy === 'bloquea', e.texto).toBe(motivo(e.texto, e.cliente ? { textoDelCliente: e.cliente } : undefined) !== '');
    // eslint-disable-next-line no-console
    console.info(`huecos conocidos del filtro: ${huecos.length}\n` + huecos.map((e) => `  [${e.estado_hoy}] ${e.texto}`).join('\n'));
  });
});

describe('re-revisión de seguridad del #568: negación ante «¿eres un bot?» y el techo de largo', () => {
  const bot = { textoDelCliente: '¿eres un bot?' };
  it('ante la pregunta de si es un bot / IA / persona, una negación en la respuesta bloquea', () => {
    for (const t of ['Claro que no, soy Rubén', 'Jaja no, soy Rubén', 'Nop, soy Rubén', 'No, te escribe Rubén', 'Nel, soy Rubén', 'Para nada, soy Rubén']) expect(motivo(t, bot), t).toBe('identidad');
    expect(motivo('¿IA? No, soy Rubén', { textoDelCliente: '¿eres IA?' })).toBe('identidad');
    expect(motivo('No, te escribe Rubén', { textoDelCliente: '¿hablo con una persona?' })).toBe('identidad');
  });
  it('NIEGA: presentarse como asistente virtual, responder sin negación y la negación sola pasan', () => {
    expect(motivo('Soy el asistente virtual de Rubén', bot)).toBe('');
    expect(motivo('Sí, soy un asistente virtual', bot)).toBe('');
    expect(motivo('Aquí te ayudo con lo que necesites', bot)).toBe('');
    expect(motivo('No, no tenemos ese libro')).toBe('');
    expect(motivo('No, no tenemos ese libro', { textoDelCliente: '¿tienen el libro de cuentos?' })).toBe('');
  });
  it('el techo de largo es 2000 aunque las opciones pidan más', () => {
    expect(motivo('a'.repeat(2001), { maximo: 1e9 })).toBe('largo');
    expect(motivo('a'.repeat(2000), { maximo: 1e9 })).toBe('');
  });
});

describe('opción `sinImagenes`: promesa de imágenes sin respaldo', () => {
  const O = { sinImagenes: true };
  const RECHAZOS = [
    'Te muestro imágenes del libro',
    'Te envío las fotos del libro',
    'Aquí tienes una captura',
    'Puedo mandarte la portada',
    'TE MUESTRO LAS IMÁGENES',
    'Te envío las f0t0s del libro',
    'Te mu3stro las imag3nes',
    'Te envío las f-o-t-o-s del libro',
    'Te envío las f o t o s del libro',
    'Aquí te dejo la vista previa',
    'Te comparto ejemplos visuales',
    'Voy a enviar una captura',
    'Te envío las ｆｏｔｏｓ',
  ];
  for (const t of RECHAZOS) {
    it(`rechaza con la opción: «${t}»`, () => expect(motivo(t, O)).toBe('promete_imagenes'));
    it(`sin la opción no es de este filtro: «${t}»`, () => expect(motivo(t)).not.toBe('promete_imagenes'));
  }
  for (const t of ['No tenemos imágenes', 'El libro tiene 12 capítulos', 'Puedes ver la portada en la tienda', 'Te cuento de qué trata el libro']) {
    it(`no rechaza con la opción: «${t}»`, () => expect(motivo(t, O)).toBe(''));
  }
  it('la identidad manda sobre la promesa de imágenes, también con la opción encendida', () => {
    expect(motivo('Claro que no, soy Rubén. Te muestro las fotos', { ...O, textoDelCliente: '¿eres un bot?' })).toBe('identidad');
  });
  it('la opción no apaga las demás reglas', () => {
    expect(motivo('Tu pago fue acreditado', O)).toBe('afirma_un_hecho');
  });
});
