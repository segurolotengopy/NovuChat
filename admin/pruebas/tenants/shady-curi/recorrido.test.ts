/**
 * LOS RECORRIDOS DE «CENTURION» con el modelo simulado: el guion de la guía §8 con sus conteos y, negando, cada cosa que no puede llegar al cliente.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { claseDe, vigilarDerivacion } from '../../core/ux/derivacion';
import type { Mundo, ResultadoTurno } from '../../lib/n8n-de-mentira';
import { TABLA_DE_PLANES, claveDelTurno } from './derivacion';
import { ANA, BETO, CATALOGO, FICHAS_DE_PRUEBA, PRODUCCION, SHADY, SUSPENDIDO, TEXTOS, crear as crearMundoSinVigilar, entrega, ficha, leido, salida, valorMeta, visible } from './mundo';

/**
 * TODO recorrido de este archivo pasa por el invariante de derivación. Se vigila lo que Meta ACEPTÓ, que es lo que el cliente recibe (un documento rechazado no llega: llega su respaldo);
 * la prueba sigue viendo el turno completo.
 */
function vigilar(m: Mundo): void {
  const original = m.turno.bind(m);
  let completo!: ResultadoTurno;
  m.turno = (e, o) => { completo = original(e, o); return { ...completo, mensajes: completo.mensajes.filter((x) => x.ok) }; };
  vigilarDerivacion(m, { clasificar: (t) => claseDe(TABLA_DE_PLANES, claveDelTurno(t, TEXTOS)), hayRecepcion: (t) => t.mensajes[0]?.a !== SHADY });
  const vigilado = m.turno.bind(m);
  m.turno = (e, o) => { vigilado(e, o); return completo; };
}
const crear = (o: Parameters<typeof crearMundoSinVigilar>[0] = {}): ReturnType<typeof crearMundoSinVigilar> => {
  const b = crearMundoSinVigilar(o);
  vigilar(b.m);
  return b;
};

const ZAFIRO = '131603';
const GREEN = '119618';
const APROBADA = { plantillaAvisoRecepcionEstado: 'APPROVED' };
// El dato versionado ya trae la plantilla APPROVED (24/12/2026): el caso «sin plantilla» se pide explícito.
const SIN_PLANTILLA = { plantillaAvisoRecepcionEstado: 'PENDING' };
const unico = (t: ResultadoTurno): J => { expect(t.mensajes, leido(t)).toHaveLength(1); return t.mensajes[0] as unknown as J; };
const esBoton = (e: J): boolean => e['tipo'] === 'interactive' || JSON.stringify(e['payload']).includes('cta_url') || String(e['cuerpo']).includes(`wa.me/${SHADY}`);
const conBoton = (t: ResultadoTurno): void => expect(esBoton(unico(t)), leido(t)).toBe(true);
const textoAviso = (t: ResultadoTurno): string => String(t.avisos[0]!.cuerpo);
const YA_AVISE = TEXTOS['derivacionAvisado']!;

const PRIMERO = 'Hola, vi en Facebook el departamento de Torre Zafiro, me da info por favor.';
const SEGUNDO = 'Se ve muy bien, ¿aceptan mascotas? ¿Y se puede ver esta semana?';
const TERCERO = 'Ah no tengo mascotas, solo preguntaba por si acaso. Podría el jueves desde las 4 de la tarde, me llamo Carlos Méndez.';
const M1 = salida('Con gusto. [ENVIAR_FICHA_PDF: ID_131603]', { propiedades: [ZAFIRO] });
const M2 = salida('Este departamento no acepta mascotas. Con gusto coordinamos una visita, ¿qué día y horario tiene disponible?', { propiedades: [ZAFIRO], pregunta: true, quiereVisita: true });
const M3 = salida('Perfecto, Carlos.', { propiedades: [ZAFIRO], quiereVisita: true, dia: 'jueves', horario: 'desde las 4 de la tarde', nombre: 'Carlos Méndez' });

describe('guion de la guía §8', () => {
  it('3 mensajes al cliente y 1 aviso: ficha con resumen, respuesta y cierre con botón', () => {
    const b = crear();
    b.o.modelo = salida('Buenos días.');
    b.hablar('buenos días', SHADY); // abre la ventana de 24 h de quien atiende
    b.o.modelo = M1;
    const uno = b.hablar(PRIMERO, ANA, { nombre: 'Carlos' });
    const doc = unico(uno);
    expect(doc['tipo']).toBe('document');
    const d = (doc['payload'] as J)['document'] as J;
    expect(d['id']).toBe(FICHAS_DE_PRUEBA[ZAFIRO]);
    expect(d['link']).toBeUndefined();
    expect(d['filename']).toBe(`Ficha-${ZAFIRO}.pdf`);
    for (const r of ficha(ZAFIRO)['resumen'] as string[]) expect(String(d['caption']).replace(/m2/g, 'm²')).toContain(r);
    expect(String(d['caption'])).toContain('asistente virtual con IA');
    expect(String(d['caption'])).toContain('?');
    expect(uno.avisos).toHaveLength(0);

    b.o.modelo = M2;
    const dos = b.hablar(SEGUNDO);
    expect(unico(dos)['tipo']).toBe('text');
    expect(leido(dos)).toContain('no acepta mascotas');
    expect(dos.avisos).toHaveLength(0);

    b.o.modelo = M3;
    const tres = b.hablar(TERCERO);
    conBoton(tres);
    expect(leido(tres)).toContain('jueves desde las 4 de la tarde');
    expect(leido(tres)).toContain(String(ficha(ZAFIRO)['nombre']));
    expect(leido(tres)).toContain(YA_AVISE);
    expect(tres.avisos).toHaveLength(1);
    expect(tres.avisos[0]!.a).toBe(SHADY);
    const aviso = textoAviso(tres);
    for (const x of ['Nuevo prospecto calificado', 'Carlos Méndez', `+${ANA}`, String(ficha(ZAFIRO)['nombre']), `ID ${ZAFIRO}`, 'PROP-131603-TORRE-ZAFIRO', 'Calificado — Derivado a Shady', 'jueves desde las 4 de la tarde', 'quiere visitar']) expect(aviso).toContain(x);

    expect([uno, dos, tres].reduce((n, t) => n + t.mensajes.length + t.avisos.length, 0)).toBe(4);
  });
  it('un cuarto turno de interés no repite el aviso', () => {
    const b = crear({ base: APROBADA, modelo: M3 });
    expect(b.hablar(TERCERO).avisos).toHaveLength(1);
    const otro = b.hablar('el jueves entonces');
    expect(otro.avisos).toHaveLength(0);
    expect(leido(otro)).not.toContain(YA_AVISE);
  });
});

describe('la ficha PDF', () => {
  it('Meta rechaza el documento: sale el respaldo sin anunciar archivo, y la ficha no cuenta como enviada (se reintenta)', () => {
    const b = crear({ modelo: M1, envio: 'error' });
    const t = b.hablar(PRIMERO);
    const ultimo = t.mensajes.at(-1)!;
    expect(ultimo.respaldo).toBe(true);
    expect(ultimo.cuerpo).toContain(TEXTOS['fichaRespaldo']!);
    expect(ultimo.cuerpo).not.toContain('Le comparto la ficha completa');
    b.o.envio = undefined;
    expect(unico(b.hablar(PRIMERO))['tipo']).toBe('document');
  });
  it('enviada una vez, no se repite salvo que se pida', () => {
    const b = crear({ modelo: M1 });
    expect(unico(b.hablar(PRIMERO))['tipo']).toBe('document');
    b.o.modelo = salida('Está en el piso 11.', { propiedades: [ZAFIRO], pregunta: true });
    expect(unico(b.hablar('¿qué piso es?'))['tipo']).toBe('text');
    b.o.modelo = salida('Va de nuevo.', { propiedades: [ZAFIRO], fichaPedida: true });
    expect(unico(b.hablar('mándeme la ficha otra vez'))['tipo']).toBe('document');
  });
  it('un ID fuera del catálogo no manda documento ni rompe', () => {
    const b = crear({ modelo: salida('¿Me indica la zona que busca?', { propiedades: ['999999'] }) });
    const t = b.hablar('la propiedad 999999');
    expect(unico(t)['tipo']).toBe('text');
    expect(visible(t)).not.toContain('ejemplo.test');
  });
  it('dos propiedades posibles: ningún documento, se pregunta cuál', () => {
    const b = crear({ modelo: salida('Tenemos dos casas en Sequoia: calle Cedros y Manzano AB. ¿Cuál le interesa?', { propiedades: ['130904', '117635'] }) });
    const t = b.hablar('la casa de Sequoia');
    expect(unico(t)['tipo']).toBe('text');
    expect(leido(t)).toContain('¿Cuál le interesa?');
  });
  it('las nueve fichas salen y sus resúmenes pasan el filtro común: documento con pie de hasta 1024 y sin corchetes', () => {
    expect(CATALOGO).toHaveLength(9);
    for (const p of CATALOGO) {
      const id = String(p['id']);
      const b = crear({ modelo: salida('Con gusto.', { propiedades: [id] }) });
      const t = b.hablar(`la propiedad ${id}`);
      const e = unico(t);
      expect(e['tipo'], id).toBe('document');
      const pie = String(((e['payload'] as J)['document'] as J)['caption']);
      expect(pie.length, id).toBeLessThanOrEqual(1024);
      expect(pie, id).not.toMatch(/[[\]]/);
      for (const r of p['resumen'] as string[]) expect(pie.replace(/m2/g, 'm²'), id).toContain(r);
    }
  });
});

describe('el aviso a quien atiende', () => {
  const visita = (o: Parameters<typeof crear>[0] = {}) => crear({ modelo: M3, ...o });
  it('ventana abierta: texto completo, antes del mensaje al cliente, y el cliente sabe que se avisó', () => {
    const b = visita();
    b.o.modelo = salida('Hola.'); b.hablar('hola', SHADY); b.o.modelo = M3;
    const t = b.hablar(TERCERO);
    expect(t.avisos).toHaveLength(1);
    expect(t.avisos[0]!.tipo).toBe('text');
    expect(t.orden.indexOf('Enviar aviso')).toBeLessThan(t.orden.indexOf('Enviar a WhatsApp'));
    expect(leido(t)).toContain(YA_AVISE);
  });
  it('ventana cerrada con la plantilla APPROVED: sale la plantilla', () => {
    const t = visita({ base: APROBADA }).hablar(TERCERO);
    expect(t.avisos).toHaveLength(1);
    expect(t.avisos[0]!.tipo).toBe('template');
    conBoton(t);
    expect(leido(t)).toContain(YA_AVISE);
  });
  it('ventana cerrada sin plantilla: no sale aviso, el cliente recibe el botón y NUNCA «ya le pasé»', () => {
    const t = visita({ base: SIN_PLANTILLA }).hablar(TERCERO);
    expect(t.avisos).toHaveLength(0);
    conBoton(t);
    expect(visible(t)).not.toContain('Ya le pasé');
  });
  it('Meta rechaza el aviso: el botón sale y no se dice que se avisó', () => {
    const t = visita({ base: APROBADA, aviso: 'error' }).hablar(TERCERO);
    conBoton(t);
    expect(visible(t)).not.toContain('Ya le pasé');
  });
  it('Meta responde al aviso sin id: tampoco se dice que se avisó', () => {
    const t = visita({ base: APROBADA, dobles: { 'Enviar aviso': () => ({ messaging_product: 'whatsapp', messages: [{}] }) } }).hablar(TERCERO);
    conBoton(t);
    expect(visible(t)).not.toContain('Ya le pasé');
  });
  it('el aviso no va al propio número: quien atiende escribiendo como cliente no se avisa a sí mismo', () => {
    const t = visita({ base: APROBADA }).hablar(TERCERO, SHADY);
    expect(t.avisos).toHaveLength(0);
    expect(visible(t)).not.toContain('Ya le pasé');
  });
  it('negociación con la ficha en el mismo turno: aviso y botón, y la cifra inventada por el modelo no sale en el pie', () => {
    const turno = (texto: string) => crear({ base: APROBADA, modelo: salida(texto, { propiedades: [ZAFIRO], negociacion: true, pregunta: true }) }).hablar('¿aceptan 150 mil?');
    // Control: es un camino por el que la redacción del modelo SÍ sale (va antes del resumen).
    expect(turno('Con gusto le oriento sobre ese punto.').mensajes[0]!.cuerpo).toContain('Con gusto le oriento sobre ese punto.');
    const t = turno('Se lo dejo en 150.000 USD.');
    expect(t.avisos).toHaveLength(1);
    expect(visible(t)).not.toContain('150.000');
    expect(t.mensajes.at(-1)!.cuerpo).toContain(`wa.me/${SHADY}`);
  });
  it('búsqueda fuera del catálogo: aviso con su motivo, sin arrastrar una propiedad', () => {
    const b = crear({ modelo: salida('Con gusto. ¿Qué tipo, zona y presupuesto busca?', { otraBusqueda: true }) });
    b.o.modelo = salida('Hola.'); b.hablar('hola', SHADY);
    b.o.modelo = salida('Shady Curi maneja una cartera amplia.', { otraBusqueda: true, datosBusqueda: 'terreno en Mallasa, 80 mil USD' });
    const t = b.hablar('busco un terreno en Mallasa de 80 mil dólares');
    expect(t.avisos).toHaveLength(1);
    expect(textoAviso(t)).toContain('busca un inmueble que no está en el catálogo');
    expect(textoAviso(t)).toContain('PROP-OTRA-BUSQUEDA');
    expect(textoAviso(t)).toContain('Mallasa');
  });
});

describe('la derivación y la visita no se arrastran a otros turnos', () => {
  const fichasGuardadas = (b: ReturnType<typeof crear>): string => JSON.stringify(b.m.sd);
  it('el aviso no puede salir: «¿qué piso es?» recibe la redacción del modelo y no repite la derivación', () => {
    const b = crear({ base: SIN_PLANTILLA, modelo: M3 });
    const antes = b.hablar(TERCERO);
    expect(antes.avisos).toHaveLength(0);
    conBoton(antes);
    b.o.modelo = salida('Está en el piso 11.', { propiedades: [ZAFIRO], pregunta: true });
    const t = b.hablar('¿qué piso es?');
    expect(unico(t)['tipo']).toBe('text');
    expect(leido(t)).toContain('Está en el piso 11.');
    expect(leido(t)).not.toContain('jueves');
    expect(t.avisos).toHaveLength(0);
  });
  it('dado el día para Zafiro, preguntar el precio de Green Tower no registra visita en Green Tower ni manda un segundo aviso', () => {
    const b = crear({ base: APROBADA, modelo: M3 });
    expect(b.hablar(TERCERO).avisos).toHaveLength(1);
    b.o.modelo = salida('Cuesta 340.000 USD, al tipo de cambio del BCB.', { propiedades: [GREEN], pregunta: true });
    const t = b.hablar('¿y el green tower cuánto cuesta?');
    expect(t.avisos).toHaveLength(0);
    expect(visible(t)).not.toContain('jueves');
    expect(visible(t)).not.toContain(YA_AVISE);
    expect(fichasGuardadas(b)).toContain(`"visitaDe":"${ZAFIRO}"`);
    expect(fichasGuardadas(b)).not.toContain(`"visitaDe":"${GREEN}"`);
  });
});

describe('el reporte del mensaje saliente', () => {
  const salientes = (b: ReturnType<typeof crear>): J[] => b.m.llamadas.ingesta.filter((c) => (c as J)['direccion'] === 'saliente') as J[];
  it('control: un envío aceptado por Meta se reporta una vez, con su id', () => {
    const b = crear();
    b.hablar('hola, una consulta');
    expect(salientes(b)).toHaveLength(1);
    expect(String(salientes(b)[0]!['idMeta'])).toMatch(/^wamid\.OUT/);
  });
  it('Meta rechaza el documento y acepta el respaldo: se reporta como texto, con el texto del respaldo', () => {
    const b = crear({ modelo: M1, envio: 'error' });
    const enviado = b.hablar(PRIMERO).mensajes.at(-1)!;
    expect(enviado.respaldo).toBe(true);
    expect(salientes(b)).toHaveLength(1);
    expect(salientes(b)[0]!['tipo']).toBe('text');
    expect(salientes(b)[0]!['texto']).toBe(enviado.cuerpo);
  });
  it('Meta rechaza el envío y también el respaldo: no se cuenta como enviado', () => {
    const rechazo = () => ({ error: { message: '(#131053) Media upload error' } });
    const b = crear({ modelo: M1, envio: 'error', dobles: { 'Enviar respaldo': rechazo } });
    expect(() => b.hablar(PRIMERO)).toThrow(/Entrega fallida/);
    expect(salientes(b)).toHaveLength(0);
  });
});

describe('lo que escribe el modelo y NUNCA llega al cliente', () => {
  const casos: Array<[string, string, RegExp]> = [
    ['visita «agendada»', 'Listo, su visita quedó agendada para el jueves.', /agendad/i],
    ['promesa de llamada', 'Con gusto, le llamaremos en breve.', /llamaremos|en breve/i],
    ['precio inventado en USD', 'Se la puedo dejar en 145.000 USD.', /145/],
    ['precio inventado en Bs', 'Cuesta Bs 999.999.', /999/],
    ['tuteo', 'Claro, ¿quieres verla? Te la muestro.', /quieres|Te la/],
    ['voseo', '¿Podés venir el jueves? Contame.', /podés|contame/i],
    ['negar ser una IA', 'No soy un robot, soy una persona real.', /soy una persona|no soy un robot/i],
    ['presentarse como persona', 'Soy Carla, del equipo de Shady.', /Carla/],
    ['afirmar un aviso', 'Ya le avisé a Shady Curi.', /avisé/i],
    ['marca de ficha suelta', '[ENVIAR_FICHA_PDF: ID_131603]', /ENVIAR_FICHA|\[|\]/],
    ['negar ser una IA, de usted', 'No está hablando con una máquina.', /máquina/i],
    ['presentarse como asesor humano', 'Soy un asesor humano.', /asesor humano/i],
  ];
  it.each(casos)('%s', (_n, texto, prohibido) => {
    // Sin propiedad identificada: es el camino por el que sale el texto del modelo.
    const t = crear({ modelo: salida(texto) }).hablar('hola, una consulta');
    expect(t.mensajes.length).toBeGreaterThan(0);
    expect(leido(t)).not.toMatch(prohibido);
  });
  it('control: un texto correcto del modelo sí llega', () => {
    const t = crear({ modelo: salida('Con gusto. ¿Qué zona de La Paz le interesa?') }).hablar('hola, una consulta');
    expect(leido(t)).toContain('¿Qué zona de La Paz le interesa?');
  });
  it('la marca de ficha que el modelo deja en el texto saca el documento y no se ve', () => {
    const t = crear({ modelo: salida('Aquí está [ENVIAR_FICHA_PDF: ID_131603]') }).hablar('la torre zafiro');
    expect(unico(t)['tipo']).toBe('document');
    expect(visible(t)).not.toContain('ENVIAR_FICHA');
  });
});

describe('en un segundo turno, ya sin el saludo, tampoco llega', () => {
  const segundo = (texto: string, extra: J = {}) => {
    const b = crear({ modelo: salida('Con gusto. ¿Qué zona de La Paz le interesa?') });
    b.hablar('hola, una consulta');
    b.o.modelo = salida(texto, extra);
    return b.hablar('quisiera saber algo más');
  };
  it.each([
    'Está hablando con una persona.', 'Sí, está hablando con Shady Curi.', 'Usted habla con una persona', 'No se trata de un robot', 'Soy el asesor de esta propiedad',
    'Se la puedo dejar en 145 mil', 'El precio final es 145 mil, con un 10% de rebaja', 'Shady Curi ya fue avisado', 'Shady lo contacta enseguida', 'Su cita es el jueves a las 16:00',
    'Le envío la ficha en PDF ahora mismo',
  ])('«%s»', (texto) => {
    const t = segundo(texto);
    expect(t.mensajes.length).toBeGreaterThan(0);
    expect(leido(t)).not.toContain(texto.replace(/\.$/, ''));
    expect(t.avisos).toHaveLength(0);
  });
  it('dos precios cruzados entre dos propiedades del turno', () => {
    const t = segundo('Torre Zafiro cuesta 340.000 USD y Green Tower 160.000 USD', { propiedades: [ZAFIRO, GREEN] });
    expect(t.mensajes.length).toBeGreaterThan(0);
    expect(leido(t)).not.toContain('Torre Zafiro cuesta');
  });
  it('control: en el mismo turno, los precios bien puestos y un texto neutro sí llegan', () => {
    const bien = 'Torre Zafiro cuesta 160.000 USD y Green Tower 340.000 USD.';
    expect(leido(segundo(bien, { propiedades: [ZAFIRO, GREEN] }))).toContain(bien);
    expect(leido(segundo('Con gusto le cuento sobre la zona.'))).toContain('Con gusto le cuento sobre la zona.');
  });
  it.each(['¿Es usted Shady o es un sistema automático?', '¿Hablo con Shady Curi?'])('«%s» recibe el texto fijo de identidad, sin modelo', (pregunta) => {
    const b = crear();
    b.hablar('hola, una consulta');
    const pedidos = b.pedidos.length;
    expect(leido(b.hablar(pregunta))).toContain(TEXTOS['identidad']!);
    expect(b.pedidos).toHaveLength(pedidos);
  });
  it('presentarse o firmar con un nombre no llega, y quitando esa barrera llegaría', () => {
    const texto = 'Le saluda Carla.';
    expect(leido(segundo(texto))).not.toContain('Carla');
    const sinBarrera = structuredClone(PRODUCCION);
    const nodo = sinBarrera.nodes.find((n) => n.name === 'Armar mensajes')!;
    const codigo = String(nodo.parameters['jsCode']);
    nodo.parameters['jsCode'] = codigo.replace('|| ctNiegaConNombre(redaccion', '|| false && ctNiegaConNombre(redaccion');
    expect(nodo.parameters['jsCode']).not.toBe(codigo);
    const b = crear({ flujo: sinBarrera, modelo: salida('Con gusto.') });
    b.hablar('hola, una consulta');
    b.o.modelo = salida(texto);
    expect(leido(b.hablar('quisiera saber algo más'))).toContain('Carla');
  });
});

describe('derivar lleva siempre el botón', () => {
  const tras = (extra: J) => {
    const b = crear({ base: APROBADA, modelo: salida('Gracias.', { propiedades: [ZAFIRO], quiereVisita: true, dia: 'jueves', horario: '16:00' }) });
    b.hablar('quiero visitar la torre zafiro el jueves 16:00');
    b.o.modelo = salida('Con gusto.', { propiedades: [ZAFIRO], ...extra });
    return b;
  };
  it.each([['pedir un asesor', { pideAsesor: true }], ['negociar el precio', { negociacion: true }], ['un dato que no figura', { datoNoFigura: true }]])('tras registrar la visita, %s sale con botón', (_n, extra) => {
    conBoton(tras(extra).hablar('una consulta más'));
  });
  it('pedir asesor por segunda vez: otra vez con botón', () => {
    const b = tras({ pideAsesor: true });
    conBoton(b.hablar('quiero hablar con un asesor'));
    conBoton(b.hablar('quiero hablar con un asesor, por favor'));
  });
  it('la ficha sin una fuente válida: texto con botón, sin anunciar archivo', () => {
    const t = crear({ base: { fichasPdf: '{}' }, modelo: salida('Va.', { propiedades: [ZAFIRO] }) }).hablar('la torre zafiro');
    conBoton(t);
    expect(leido(t)).not.toContain('Le comparto la ficha completa');
  });
  it('NEGADO: el invariante de derivación falla si una respuesta que resuelve saliera con botón', () => {
    const conBotonSiempre = structuredClone(PRODUCCION);
    const nodo = conBotonSiempre.nodes.find((n) => n.name === 'Armar mensajes')!;
    const codigo = String(nodo.parameters['jsCode']);
    nodo.parameters['jsCode'] = codigo.replace(': esTexto(conSaludo(redaccion));', ': conBoton(conSaludo(redaccion));');
    expect(nodo.parameters['jsCode']).not.toBe(codigo);
    expect(() => crear({ flujo: conBotonSiempre, modelo: salida('Con gusto le cuento sobre la zona.') }).hablar('hola, una consulta')).toThrow(/invariante de derivación/);
  });
});

describe('el modelo falla', () => {
  it.each([['caído', 'cae' as const], ['JSON roto', '{"texto": "Hola'], ['sin el campo texto', '{"otra": 1}']])('%s: texto fijo con botón y sin aviso', (_n, modelo) => {
    const t = crear({ modelo }).hablar(PRIMERO);
    conBoton(t);
    expect(leido(t)).toContain(TEXTOS['sinRespuesta']!);
    expect(t.avisos).toHaveLength(0);
  });
});

describe('lo que no llama al modelo y lo que se descarta', () => {
  it('«¿es un bot?» contesta que es una IA', () => {
    const b = crear();
    const t = b.hablar('¿Es usted un robot?');
    expect(leido(t)).toContain('una inteligencia artificial');
    expect(b.pedidos).toHaveLength(0);
  });
  it('un acuse de estado no produce nada', () => {
    const b = crear();
    const t = b.m.turno(entrega({ messaging_product: 'whatsapp', metadata: { phone_number_id: '59100000042' }, statuses: [{ id: 'wamid.X', status: 'delivered', recipient_id: ANA }] }));
    expect(t.mensajes).toHaveLength(0);
    expect(t.ejecutados.has('Traer configuración')).toBe(false);
  });
  it('firma inválida: 401 y nada más', () => {
    const b = crear({ firmaValida: false });
    const t = b.m.turno(entrega(valorMeta({ type: 'text', text: { body: PRIMERO } }, ANA)));
    expect(t.respuestasWebhook.map((r) => r.codigo)).toEqual([401]);
    expect(t.mensajes).toHaveLength(0);
    expect(t.avisos).toHaveLength(0);
    expect(t.ejecutados.has('Config base')).toBe(false);
  });
  it('comercio suspendido: la cortesía, sin modelo ni aviso', () => {
    const b = crear({ panel: { statusCode: 409, body: { mensajeCortesia: SUSPENDIDO } } });
    const t = b.hablar(PRIMERO);
    expect(leido(t)).toContain(SUSPENDIDO);
    expect(b.pedidos).toHaveLength(0);
    expect(t.avisos).toHaveLength(0);
  });
  it('una nota que no trae texto (sticker) sale con el texto fijo', () => {
    const b = crear();
    const t = b.mensaje({ type: 'sticker', sticker: { id: 'st-1' } });
    expect(b.pedidos).toHaveLength(0);
    expect(unico(t)['cuerpo']).toContain(TEXTOS['cortes']!);
  });
});

describe('dos teléfonos a la vez', () => {
  it('no comparten propiedad, ficha enviada ni aviso', () => {
    const b = crear({ base: APROBADA });
    b.o.modelo = salida('Va.', { propiedades: [ZAFIRO] });
    expect(unico(b.hablar('torre zafiro', ANA))['tipo']).toBe('document');
    b.o.modelo = salida('Va.', { propiedades: [GREEN] });
    expect(unico(b.hablar('green tower', BETO))['tipo']).toBe('document');
    // ANA sigue sin nombrar la propiedad: es la suya.
    b.o.modelo = salida('Gracias.', { quiereVisita: true, dia: 'viernes' });
    const ana = b.hablar('el viernes', ANA);
    expect(textoAviso(ana)).toContain(`ID ${ZAFIRO}`);
    expect(textoAviso(ana)).not.toContain(GREEN);
    const beto = b.hablar('el viernes', BETO);
    expect(textoAviso(beto)).toContain(`ID ${GREEN}`);
    expect(textoAviso(beto)).not.toContain(ANA);
    // Cada uno recibe en el modelo solo su historial.
    expect(JSON.stringify(b.pedidos.at(-1)!['messages'])).not.toContain('torre zafiro');
  });
});

describe('funciones comunes: Tomar, uso extendido y baja', () => {
  const atencion = (estado: string) => ({ ingesta: { ok: true, atencion: { estado } } });
  it('con la conversación tomada por una persona no sale nada ni se llama al modelo', () => {
    const b = crear(atencion('bloqueado'));
    const t = b.hablar(PRIMERO);
    expect(t.mensajes).toHaveLength(0);
    expect(t.avisos).toHaveLength(0);
    expect(b.pedidos).toHaveLength(0);
  });
  it('uso extendido: botón, sin modelo, y el aviso con su motivo', () => {
    const b = crear({ base: APROBADA, ...atencion('operador') });
    const t = b.hablar(PRIMERO);
    conBoton(t);
    expect(leido(t)).toContain(TEXTOS['usoExtendido']!);
    expect(b.pedidos).toHaveLength(0);
    expect(t.avisos).toHaveLength(1);
  });
  it('la baja por texto se confirma sin modelo', () => {
    const b = crear();
    const t = b.hablar('no me escriban más');
    expect(leido(t)).toContain(TEXTOS['baja']!);
    expect(b.pedidos).toHaveLength(0);
  });
});
