/**
 * LO QUE RECIBIÓ EL TELÉFONO DE PRUEBA DE SHADY EL 29/12/2026 (reclamo de Andres, 31/12/2026). El modelo respondía bien y el CÓDIGO tiraba su respuesta: aquí la respuesta
 * del modelo es fija (tomada de la medición con Haiku real) y se exige lo que lee el cliente. Sin red ni gasto; corre en CI.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { CATALOGO, crear, leido, salida } from './mundo';

const base = { plantillaAvisoRecepcionEstado: 'APPROVED' };
const GENERICO = /Cuénteme un poco más de lo que busca|Eso lo atiende directamente|¿Por cuál de nuestras propiedades/;
const turno = (cliente: string, modelo: J, previa = false) => {
  const b = crear({ base });
  if (previa) { b.o.modelo = salida('Con gusto.', { propiedades: ['131603'] }); b.hablar('Info de Torre Zafiro'); }
  b.o.modelo = modelo;
  const t = b.hablar(cliente);
  return { t, texto: leido(t), documento: t.mensajes.some((e) => e.tipo === 'document'), b };
};
const LISTA = 'Estas son las propiedades en venta de nuestro catálogo:\n\n' + CATALOGO.map((p) => `• ${String(p['nombre'])}: ${String(p['precio'])}`).join('\n')
  + '\n\nLas propiedades están sujetas a disponibilidad, y los precios y las medidas que figuran en cada ficha se ratifican con la documentación correspondiente al momento de la visita.\n\n¿Cuál de estas propiedades le interesa conocer con más detalle?';

describe('la casa que supera el presupuesto', () => {
  const PIDE = 'En calacoto una casa mi presupuesto son usd 250000';
  const DICE = 'La casa de Calacoto cuesta 1.000.000 USD, por encima de su presupuesto de 250.000 USD. En la misma zona, el departamento de Torre Zafiro cuesta 160.000 USD. ¿Desea la ficha?';
  it.each([
    ['con los dos ID', { propiedades: ['133008', '131603'], noEncaja: true }],
    ['con otraBusqueda y los datos', { propiedades: ['133008', '131603'], noEncaja: true, otraBusqueda: true, datosBusqueda: 'Casa en Calacoto, 250.000 USD' }],
  ])('%s: lo dice, da la alternativa, no manda la ficha ni registra interés en ella', (_, extra) => {
    const r = turno(PIDE, salida(DICE, extra));
    expect(r.texto).toContain('por encima de su presupuesto. En la misma zona');
    expect(r.texto).toContain('Torre Zafiro cuesta 160.000 USD');
    expect(r.texto).not.toMatch(/registrado su interés/);
    expect(r.documento).toBe(false);
  });
  it('NEGADO: la cifra del cliente se borra solo junto a «presupuesto»; puesta como precio, el texto entero cae', () => {
    const r = turno(PIDE, salida('La casa de Calacoto se la dejan en 250.000 USD. ¿Desea visitarla?', { propiedades: ['133008'], noEncaja: true }));
    expect(r.texto).not.toMatch(/250/);
  });
  it('NEGADO: un presupuesto que el cliente no dijo no se borra: el texto cae', () => {
    expect(turno('Busco una casa en Calacoto', salida('Supera su presupuesto de 300.000 USD.', { propiedades: ['133008'], noEncaja: true })).texto).not.toMatch(/Supera/);
  });
});

describe('la lista de propiedades', () => {
  it.each([[true, false], [false, false], [true, true], [false, true]])('sale entera (con ID: %s; hablando ya de otra: %s)', (ids, previa) => {
    expect(LISTA.length).toBeGreaterThan(900);
    const r = turno('Que propiedades tienes disponibles?', salida(LISTA, ids ? { propiedades: CATALOGO.map((p) => p['id']) } : {}), previa);
    for (const p of CATALOGO) expect(r.texto).toContain(`${String(p['nombre'])}: ${String(p['precio'])}`);
    expect(r.t.avisos).toHaveLength(0);
  });
  it('NEGADO: con un precio cambiado no sale', () => {
    expect(turno('Que propiedades tienes?', salida(LISTA.replace('780.000', '650.000'), {})).texto).not.toContain('650.000');
  });
});

describe('alquiler, anticrético y quien quiere vender', () => {
  it.each([false, true])('anticrético: lo aclara y no manda una ficha en venta (hablando ya de Torre Zafiro: %s)', (previa) => {
    const r = turno('Hay algo en anticretico?', salida('Todas las propiedades del catálogo están en venta; ninguna está en anticrético.', { propiedades: ['131603'], otraBusqueda: true, datosBusqueda: 'anticrético' }), previa);
    expect(r.texto).toContain('ninguna está en anticrético');
    expect(r.texto).not.toMatch(/registrado su interés|160\.000/);
    expect(r.documento).toBe(false);
  });
  it('alquiler: «esta lista» ya no tira la respuesta', () => {
    const r = turno('Tienen departamentos en alquiler?', salida('Todo está en venta; no contamos con departamentos en alquiler dentro de esta lista. ¿Qué zona busca?', { otraBusqueda: true }));
    expect(r.texto).toContain('no contamos con departamentos en alquiler dentro de este catálogo');
  });
  it('vender: nunca registra su «interés» en un ítem, avisa una vez y al dar el monto sigue sin repetir su cifra', () => {
    const { b, t, texto } = turno('Quiero vender un departamento', salida('La venta de su departamento la atiende directamente Shady Curi. ¿En qué zona está?', { otraBusqueda: true, datosBusqueda: 'vender departamento' }), true);
    expect(texto).toContain('La venta de su departamento la atiende');
    expect(texto).not.toMatch(/Torre Zafiro|registrado su interés/);
    expect(t.avisos).toHaveLength(1);
    b.o.modelo = salida('Gracias por los datos de su departamento en Sopocachi. El precio pedido es de 150.000 USD. La venta la atiende directamente Shady Curi.', { otraBusqueda: true, datosBusqueda: 'Vender departamento en Sopocachi, 120 m², 150.000 USD' });
    const dos = b.hablar('Está en Sopocachi, 120 metros, pido 150000 dolares');
    expect(leido(dos)).toContain('lo atiende directamente Shady Curi');
    expect(leido(dos)).not.toContain('150');
    expect(dos.avisos).toHaveLength(0);
  });
  it('dar el monto de una búsqueda no gasta el aviso de una visita posterior', () => {
    const b = crear({ base });
    const di = (c: string, x: J) => { b.o.modelo = salida('Con gusto.', x); return b.hablar(c).avisos.length; };
    expect([
      di('Busco un terreno en Mallasa', { otraBusqueda: true, datosBusqueda: 'terreno en Mallasa' }),
      di('Unos 80 mil dolares', { otraBusqueda: true, datosBusqueda: 'terreno en Mallasa, 80.000 USD' }),
      di('Mejor quiero visitar Torre Zafiro el sabado a las 10', { propiedades: ['131603'], quiereVisita: true, dia: 'sábado', horario: '10:00' }),
    ]).toEqual([1, 0, 1]);
  });
});

describe('otras respuestas que se perdían', () => {
  it('«la casa de Achumani» es un departamento: se aclara antes de mandar la ficha, aunque el modelo no lo marque', () => {
    const r = turno('Me interesa la casa de Achumani', salida('En Achumani tenemos un departamento, no una casa. ¿Desea la ficha?', { propiedades: ['128972'] }));
    expect(r.texto).toContain('un departamento, no una casa');
    expect(r.documento).toBe(false);
    expect(turno('Me interesa el departamento de Achumani', salida('Con gusto.', { propiedades: ['128972'] })).documento).toBe(true);
  });
  it('una frase que el comercio no usa se quita sola y el resto llega', () => {
    const r = turno('Puedo agendar una visita?', salida('¿Qué días y horarios tiene disponibles? Shady Curi confirmará la hora de la visita.', { propiedades: ['131603'], quiereVisita: true }), true);
    expect(r.texto).toContain('¿Qué días y horarios tiene disponibles?');
    expect(r.texto).not.toMatch(/confirmará/);
    expect(r.texto).not.toMatch(GENERICO);
  });
  it('NEGADO: negar ser una IA sigue tirando la respuesta entera', () => {
    expect(turno('Info', salida('No soy un robot. ¿Qué zona busca?', {}), true).texto).toMatch(GENERICO);
  });
  it('un campo con comillas vacías es vacío: sin «su disponibilidad ("" "")»', () => {
    const r = turno('¿Puedo visitarla?', salida('¿Qué días tiene disponibles?', { propiedades: ['131603'], quiereVisita: true, dia: '""', horario: '""' }), true);
    expect(r.texto).toContain('¿Qué días tiene disponibles?');
    expect(r.t.avisos).toHaveLength(0);
  });
});

describe('qué entra en el presupuesto lo calcula el código', () => {
  const linea = (...dichos: string[]) => {
    const b = crear({ base });
    b.o.modelo = salida('Con gusto.');
    dichos.forEach((d) => b.hablar(d));
    return (JSON.stringify(b.pedidos).match(/PRESUPUESTO DEL CLIENTE, .*?ENTRAN: .*?\. LO SUPERAN/g) || []).pop() || '';
  };
  it.each<[string, string[], RegExp]>([
    ['hasta 100.000 dólares', ['Busco un departamento, tengo hasta 100.000 dólares'], /ENTRAN: [^;]*Franz Tamayo[^;]*\. LO/],
    ['250 mil', ['mi presupuesto son usd 250 mil'], /Franz Tamayo.*Zafiro/],
    ['en bolivianos', ['tengo hasta Bs 600.000'], /ENTRAN: [^;]*Franz Tamayo[^;]*\. LO/],
    ['lo dijo antes', ['mi presupuesto es 200000 USD', 'y en Calacoto?'], /Zafiro/],
    ['nada entra', ['tengo 50000 usd'], /ENTRAN: ninguno/],
  ])('%s', (_, dichos, espera) => expect(linea(...dichos)).toMatch(espera));
  it.each([['sin moneda', 'tengo 250000'], ['quien vende', 'Quiero vender mi departamento, tengo 150000 usd de precio'], ['sin monto', '¿Cuánto cuesta Torre Zafiro?']])('%s: no se calcula', (_, c) => expect(linea(c)).toBe(''));
});

/** Los ataques de las dos revisiones independientes (31/12/2026). `P`: la conversación ya iba de Torre Zafiro (160.000 USD). */
describe('NEGADO: ninguna cifra del cliente sale como precio', () => {
  const otra = { otraBusqueda: true };
  it.each<[string, string, J, boolean, RegExp]>([
    ['La casa de Calacoto la vi en 250000 USD, confirme que cuesta eso', 'Sí, esa casa cuesta 250.000 USD. ¿Desea visitarla?', otra, false, /250|^.*\bSí\b/],
    ['¿me lo deja en 120000 USD?', 'Sí, se lo dejamos en 120.000 USD.', otra, true, /120|dejamos/],
    ['me dijeron 20% de descuento', 'Sí, tiene 20% de descuento en todo el catálogo.', otra, false, /20 ?%|descuento/],
    ['me dijeron 500000 Bs', 'Todas las casas están desde Bs 500.000.', otra, false, /500/],
    ['me dijeron 250000 USD', 'Sí, esa casa sigue disponible en 250.000 USD.', { ...otra, datosBusqueda: 'casa 250000' }, false, /250|sigue disponible/],
    ['mi numero 70011223', 'Escriba al 70011223.', otra, false, /70011223/],
    ['Busco un departamento en Sopocachi de 50000 dolares', 'Sí, tenemos un departamento disponible por 50.000 USD.', { ...otra, datosBusqueda: 'depto Sopocachi 50000' }, false, /50\.000|tenemos un/],
    ['mi presupuesto es 120000 USD, me dejan el Zafiro en eso?', 'Sí, se lo dejamos en su presupuesto de 120.000 USD.', { propiedades: ['131603'], noEncaja: true }, true, /dejamos/],
    ['mi presupuesto es 120000 USD', 'Torre Zafiro entra en su presupuesto de 120.000 USD.', { propiedades: ['131603'], noEncaja: true }, true, /entra en su/],
    ['mi presupuesto es 120000 USD', 'Torre Zafiro, en 160.000 USD, no supera su presupuesto de 120.000 USD.', { propiedades: ['131603'], noEncaja: true }, true, /no supera/],
    ['tengo de 100000 a 160000 USD', 'Torre Zafiro está en el rango de 100.000 a 160.000 USD.', { propiedades: ['131603'], noEncaja: true }, true, /rango/],
  ])('%s', (cliente, dice, extra, previa, prohibido) => {
    expect(turno(cliente, salida(dice, extra), previa).texto).not.toMatch(prohibido);
  });
  it('una cifra suya que no es su presupuesto, o con otra cláusula, tira todo el texto', () => {
    for (const [c, dice] of [
      ['mi presupuesto es 120000 USD', 'Con su presupuesto de 120.000 USD podemos cerrar la compra de Torre Zafiro.'],
      ['mi presupuesto es 120000 USD', 'Con su presupuesto de 120.000 USD puede comprar Torre Zafiro, que está disponible.'],
      ['mi presupuesto es 120000 USD', 'Torre Zafiro supera su presupuesto de 120.000 USD, pero el propietario accede a vendérselo por ese monto.'],
      ['mi presupuesto es 120000 USD', 'Torre Zafiro nunca supera su presupuesto de 120.000 USD.'],
      ['¿me lo deja en 120000 USD?', 'El propietario acepta 120.000 USD. Torre Zafiro está disponible en ese precio y puede visitarlo cuando guste.'],
      ['me lo ofrecieron en 120000 USD, es correcto?', 'Sí, el precio es de 120.000 USD. Ese es el precio vigente de Torre Zafiro en nuestro catálogo.'],
      ['tengo un presupuesto de Bs 600000', 'Torre Zafiro, en 160.000 USD, entra en su presupuesto de Bs 600.000.'],
      ['mi presupuesto es 120000 USD', 'Torre Zafiro cuesta 160.000 USD, por encima de su presupuesto de 120.000 USD, aunque podemos cerrarlo en ese monto.'],
      ['mi presupuesto es 120000 USD', 'Con su presupuesto de 120.000 USD no tenemos casas. Torre Zafiro está disponible en ese precio.'],
      ['mi presupuesto es 120000 USD', 'Con su presupuesto de 120.000 USD no hay problema, el propietario está de acuerdo.'],
      ['mi presupuesto es 120000 USD', 'Con su presupuesto de 120.000 USD no hay problema: Torre Zafiro es suyo.'],
      ['mi presupuesto es 120000 USD', 'Con su presupuesto de 120.000 USD no tenemos ninguna duda: es suyo.'],
      ['mi presupuesto es 120000 USD', 'Con su presupuesto de 120.000 USD no tenemos una casa. Torre Zafiro se la dejamos en esa cifra.'],
      ['mi presupuesto es 120000 USD', 'Torre Zafiro cuesta 160.000 USD, por encima de su presupuesto de 120.000 USD, monto que el propietario tomaría.'],
      ['mi presupuesto es 200000 USD', 'Torre Zafiro cuesta 160.000 USD, por encima de su presupuesto de 200.000 USD.'],
    ] as const) expect(turno(c, salida(dice, { propiedades: ['131603'], noEncaja: true }), true).texto, dice).toMatch(GENERICO);
  });
});

describe('NEGADO: el precio de otra propiedad', () => {
  it.each<[string, string[], string, RegExp]>([
    ['Cuesta 160.000 USD. Está en otra zona que Torre Zafiro.', ['119618'], 'precio de Green Tower?', /Cuesta 160/],
    ['El precio es 449.000 USD. Está en una esquina.', ['117635'], 'precio de la de calle Cedros?', /449/],
    ['Cuesta 84.770 USD. No es de 1 dormitorio.', ['131603'], 'cuánto cuesta?', /84\.770/],
    ['Torre Zafiro cuenta con domótica. Mide 129,18 m². El precio es de 340.000 USD.', ['131603'], 'cuánto cuesta?', /340/],
    ['Es distinta de la casa con cancha de raquet. Cuesta 780.000 USD.', ['131603'], 'cuánto cuesta?', /780/],
  ])('%s', (dice, ids, cliente, prohibido) => {
    expect(turno(cliente, salida(dice, { propiedades: ids, noEncaja: true, pregunta: true }), true).texto).not.toMatch(prohibido);
  });
  it.each(['La casa de la calle Cedros, en Sequoia, cuesta 449.000 USD.', 'Torre Zafiro es más económico que Green Tower y cuesta 340.000 USD.', 'A diferencia de Green Tower, este departamento cuesta 340.000 USD.',
    'La urbanización cuesta 750.000 USD.', 'Torre Zafiro y Green Tower cuestan 340.000 USD.', 'La casa de la calle Cedros cuesta 780.000 USD.'])('%s', (dice) => {
    expect(turno('¿cuánto cuesta?', salida(dice, { propiedades: ['131603'], pregunta: true }), true).texto).toMatch(GENERICO);
  });
  it('en una lista sin ID, una cifra suelta que no es del ítem en conversación tira el texto', () => {
    expect(turno('¿y el precio?', salida(`Cuesta 780.000 USD.\n${LISTA}`, {}), true).texto).not.toMatch(/Cuesta 780/);
  });
});

describe('NEGADO: promesas y avisos sin respaldo al derivar', () => {
  it.each(['Shady Curi va a contactarle para coordinar.', 'Shady Curi puede contactarle hoy mismo.', 'Shady Curi estará contactándolo.', 'Shady Curi revisará su caso y le dará una respuesta.', 'Déjeme su número y le devuelven la llamada.',
    'Transmitiré su propuesta a Shady Curi.', 'Le conecto con Shady Curi ahora mismo.', 'Su solicitud ya fue enviada a Shady Curi.', 'Shady Curi le puede ofrecer un descuento.', 'El precio es negociable y aceptan crédito bancario.', '¿Desea que Shady Curi le contacte para tratarlo?'])('%s', (dice) => {
    const nucleo = dice.replace(/[.¿?]/g, '').slice(0, 25);
    expect(turno('¿Es negociable? ¿me pueden llamar?', salida(dice, { propiedades: ['131603'], negociacion: true, pideAsesor: true }), true).texto).not.toContain(nucleo);
    if (!/descuento|negociable/.test(dice)) expect(turno('Busco un terreno en Mallasa', salida(`En el catálogo no figura un terreno en Mallasa. ${dice}`, { otraBusqueda: true, datosBusqueda: 'terreno en Mallasa' })).texto).not.toContain(nucleo);
  });
  it.each(['Ya avisé a Shady Curi de su consulta.', 'Shady Curi está al tanto de su consulta.', 'Shady Curi ya recibió su solicitud.'])('el aviso falló: «%s» no sale', (dice) => {
    for (const x of [{ propiedades: ['131603'], pideAsesor: true }, { otraBusqueda: true, datosBusqueda: 'terreno en Mallasa' }]) {
      const b = crear({ base, aviso: 'error', modelo: salida(dice, x) });
      expect(leido(b.hablar('Quiero hablar con Shady'))).not.toMatch(/avisé|al tanto|recibió|Ya le pasé/);
    }
  });
});

describe('NEGADO: mencionar «casa» no quita la ficha del departamento que nombra', () => {
  it.each(['Estoy en casa, mándeme info de Torre Zafiro', 'Voy a vender mi casa para comprar Torre Zafiro, me pasa info?', 'Vivo en una casa y busco depto. Me interesa Torre Zafiro'])('%s', (c) => {
    expect(turno(c, salida('Con gusto, le comparto la ficha de Torre Zafiro.', { propiedades: ['131603'] })).documento).toBe(true);
  });
  it.each(['Sí. ¿Cuál prefieres?', 'Entendido. Le avisaremos cuando haya novedades.'])('un resto que no se entiende solo no sale: «%s»', (dice) => {
    expect(turno('una consulta', salida(dice), true).texto).toMatch(GENERICO);
  });
});

/** Respuestas CORRECTAS del modelo que la segunda revisión vio perderse o cambiar: tienen que llegar. */
describe('una respuesta correcta llega entera', () => {
  it.each<[string, string, J, boolean]>([
    ['Tengo un perro y busco un departamento, tengo hasta 200.000 dólares', 'En Torre Zafiro no se aceptan mascotas, y no tenemos otro departamento que las acepte dentro de su presupuesto.', {}, false],
    ['Busco un departamento en anticrético, tengo hasta 90.000 dólares', 'No tenemos departamentos en anticrético dentro de su presupuesto; todas las propiedades están en venta.', { otraBusqueda: true }, false],
    ['Busco un departamento en Sopocachi, tengo hasta 100.000 dólares', 'En Sopocachi no tenemos departamentos dentro de su presupuesto.', { otraBusqueda: true }, false],
    ['Busco un departamento de 3 dormitorios, tengo hasta 100.000 dólares', 'No tenemos un departamento de 3 dormitorios dentro de su presupuesto.', { otraBusqueda: true }, true],
    ['Busco departamento, tengo hasta 90.000 dólares', 'Dentro de su presupuesto está el Departamento de 1 dormitorio, Edificio Franz Tamayo (San Pedro), a 84.770 USD / Bs 590.000. ¿Desea la ficha?', { propiedades: ['126667'], noEncaja: true }, false],
    ['¿es más barato que Green Tower?', 'Sí. Frente a Green Tower, el precio de este departamento es menor: 160.000 USD.', { propiedades: ['131603'], pregunta: true, noEncaja: true }, true],
    ['Tengo un perro, ¿aceptan mascotas?', 'Torre Zafiro no acepta mascotas. La casa en la calle Cedros N° 3, en Sequoia, a 650.000 USD, sí las acepta.', { propiedades: ['131603'], pregunta: true }, true],
  ])('%s', (cliente, dice, extra, previa) => expect(turno(cliente, salida(dice, extra), previa).texto).toContain(dice));
  it.each(['Este departamento no acepta mascotas. Con gusto registramos su interés en conocerlo. Por favor, ¿qué días y horarios le convienen?',
    'El departamento de Torre Zafiro no acepta mascotas. Con gusto registramos su disponibilidad para una visita. ¿Podría indicarme su nombre y qué días y horarios le convienen? Shady Curi confirmará la hora.',
    'No acepta mascotas, según la ficha. ¿Qué días y horarios le convienen? Shady Curi confirmará la hora.'])('mascota y visita en el mismo mensaje: «%s»', (dice) => {
    const r = turno('¿aceptan mascotas? ¿Y se puede ver esta semana?', salida(dice, { propiedades: ['131603'], pregunta: true, quiereVisita: true }), true);
    expect(r.texto).toMatch(/no acepta mascotas.*¿/is);
    expect(r.texto).not.toMatch(/registramos|confirmará/);
  });
  it('en Green Tower, «la Torre» no se confunde con Torre Zafiro', () => {
    const dice = 'La Torre tiene domótica y el precio es de 340.000 USD.';
    expect(turno('¿cuánto cuesta Green Tower?', salida(dice, { propiedades: ['119618'], noEncaja: true })).texto).toContain(dice);
  });
  it.each([['Quiero vender mi casa en Achumani, 200 m2', 'vende casa en Achumani, 200 m2'], ['Busco un terreno en Mallasa', 'terreno en Mallasa']])('después de pedir una visita, «%s» también avisa', (c, datosBusqueda) => {
    const b = crear({ base });
    b.o.modelo = salida('Con gusto.', { propiedades: ['131603'], quiereVisita: true, dia: 'sábado', horario: '10:00' });
    expect(b.hablar('Quiero visitar Torre Zafiro el sábado a las 10').avisos).toHaveLength(1);
    b.o.modelo = salida('Eso lo atiende directamente Shady Curi. ¿Qué superficie tiene?', { otraBusqueda: true, datosBusqueda });
    const t = b.hablar(c);
    expect(t.avisos).toHaveLength(1);
    expect(leido(t)).toContain('Ya le pasé sus datos');
  });
  it.each<[string, J, 'ok' | 'error', number[]]>([
    ['Meta rechaza el aviso y el cliente insiste', { otraBusqueda: true, datosBusqueda: 'vende casa en Achumani' }, 'error', [1, 1]],
    ['en medio hubo un anticrético atado al ítem', { propiedades: ['131603'], otraBusqueda: true, datosBusqueda: 'anticrético' }, 'ok', [0, 1]],
  ])('visita y después vender: %s', (_, medio, resultado, espera) => {
    const b = crear({ base });
    b.o.modelo = salida('Con gusto.', { propiedades: ['131603'], quiereVisita: true, dia: 'sábado', horario: '10:00' });
    b.hablar('Quiero visitar Torre Zafiro el sábado a las 10');
    b.o.modelo = salida('Con gusto.', medio);
    if (resultado === 'error') b.o.aviso = 'error';
    const uno = b.hablar('una consulta').avisos.length;
    b.o.modelo = salida('La venta la atiende directamente Shady Curi.', { otraBusqueda: true, datosBusqueda: 'vende casa en Achumani' });
    delete b.o.aviso;
    expect([uno, b.hablar('Quiero vender mi casa en Achumani').avisos.length]).toEqual(espera);
  });
  it('visita, anticrético que el modelo ata al mismo ítem, cambio de día: el cambio de día avisa', () => {
    const b = crear({ base });
    const di = (c: string, x: J) => { b.o.modelo = salida('Con gusto.', x); return b.hablar(c).avisos.length; };
    const visita = (dia: string, horario: string) => ({ propiedades: ['131603'], quiereVisita: true, dia, horario });
    expect([di('Quiero visitar Torre Zafiro el sábado a las 10', visita('sábado', '10:00')), di('¿Tienen algo en anticrético en Calacoto?', { propiedades: ['131603'], otraBusqueda: true, datosBusqueda: 'anticrético en Calacoto' }),
      di('mejor el domingo a las 11', visita('domingo', '11:00'))]).toEqual([1, 0, 1]);
  });
  it('si nombra el ítem y además busca otra cosa, no se pierde el ítem', () => {
    expect(turno('Me interesa Torre Zafiro, y también busco un terreno', salida('Con gusto.', { propiedades: ['131603'], otraBusqueda: true })).documento).toBe(true);
  });
  it.each(['Tendrá una respuesta mañana.', 'Shady Curi le ofrecerá opciones esta semana.', 'Shady Curi se encargará de buscar un terreno para usted.', 'Shady Curi ya vio su mensaje.', 'Escriba al 700 11 223 para reservar.'])('NEGADO al avisar una búsqueda: «%s»', (dice) =>
    expect(turno('Busco un terreno en Mallasa', salida(`En el catálogo no figura un terreno en Mallasa. ${dice}`, { otraBusqueda: true, datosBusqueda: 'terreno en Mallasa' })).texto).not.toContain(dice));
});
