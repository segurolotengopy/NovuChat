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
    ['solo con la casa', { propiedades: ['133008'], noEncaja: true }],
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
  it('vender: nunca registra su «interés» en un ítem; al dar el monto sale un segundo aviso, y ninguno más', () => {
    const { b, t, texto } = turno('Quiero vender un departamento', salida('La venta de su departamento la atiende directamente Shady Curi. ¿En qué zona está?', { otraBusqueda: true, datosBusqueda: 'vender departamento' }), true);
    expect(texto).toContain('La venta de su departamento la atiende');
    expect(texto).not.toMatch(/Torre Zafiro|registrado su interés/);
    expect(t.avisos).toHaveLength(1);
    b.o.modelo = salida('Gracias. Shady Curi revisará su departamento en Sopocachi, con un precio pedido de 150.000 USD.', { otraBusqueda: true, datosBusqueda: 'Vender departamento en Sopocachi, 120 m², 150.000 USD' });
    const dos = b.hablar('Está en Sopocachi, 120 metros, pido 150000 dolares');
    expect(leido(dos)).toContain('150.000 USD');
    expect(leido(dos)).toContain('Ya le pasé sus datos');
    expect(dos.avisos).toHaveLength(1);
    expect(b.hablar('Son 120 metros, 150000 dolares').avisos).toHaveLength(0);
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
  it('ofrecer que Shady lo contacte es una promesa sin respaldo: esa oración no sale', () => {
    const r = turno('¿Es negociable?', salida('El precio de la ficha es 160.000 USD. ¿Desea que Shady Curi le contacte para tratarlo?', { propiedades: ['131603'], negociacion: true }), true);
    expect(r.texto).toContain('160.000 USD');
    expect(r.texto).not.toMatch(/contacte/);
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
