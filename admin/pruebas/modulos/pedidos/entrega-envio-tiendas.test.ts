/**
 * MÓDULO PEDIDOS · ENTREGA, ENVÍO Y TIENDAS (`entrega.js`, `envio.js`, `tiendas.js`; Etapa 5 de la migración de la venta digital, 02/12/2026).
 * Las piezas no saben nada de ningún comercio: aquí se prueban con un comercio INVENTADO (dos ciudades, «Alfa Norte» y «Beta Sur»). Cada regla trae su caso negado.
 * Mensajes por conversación: 0 (son funciones puras que deciden texto que otro nodo ya envía).
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const M = cargarFuente<Record<string, Fn>>([
  'Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/venta-digital/carrito.js', 'Flujos/src/modulos/pedidos/tiendas.js', 'Flujos/src/modulos/pedidos/entrega.js', 'Flujos/src/modulos/pedidos/envio.js',
], ['tdCrearTiendas', 'tdPreguntaUbicacion', 'peCrearEntrega', 'peEntregaBase', 'peEntregaTrasPedido', 'peNombreCompleto', 'peRespuestaAlNombre', 'peModos', 'peTelefono', 'pvCrearEnvio', 'pvUmbralBs', 'pvFueraDeHorario', 'pvHorarioTiendas', 'pvPreguntaEnvio']);

const norm = (t: unknown): string => String(t ?? '').normalize('NFKC').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const frase = (k: string, v?: J): string => (v ? `${k}${JSON.stringify(v)}` : k);
const entregaDeFicha = (v: J | null | undefined): J => ({ modo: '', ciudad: '', direccion: '', nombre: '', telefono: '', ubicacion: null, ...(v ?? {}) });
const ubicacion = (v: J | null | undefined): J | null => (v && Number.isFinite(v['lat']) && Number.isFinite(v['lng']) ? { lat: v['lat'], lng: v['lng'] } : null);
const CONFIG = { ciudades: [{ nombre: 'Alfa Norte', clave: 'AlfaNorte', lat: -10, lng: -60 }, { nombre: 'Beta Sur', clave: 'BetaSur', lat: -20, lng: -70 }], radioKm: 50, otrasCiudades: ['Gama', 'Épsilon'] };
const BASE = { tiendaAlfaNorte: 'Calle Uno 10', tiendaBetaSur: 'Av. Dos 20', tiendaAlfaNorteCoordenadas: '-10.5,-60.5', tiendaBetaSurCoordenadas: '-20.25,-70.75', modosDeEntrega: 'Envío en Alfa Norte, Recojo en tienda, Envío nacional' };
const tiendas = (config: unknown = CONFIG): J => M['tdCrearTiendas']!({ norm, frase, ubicacion, config: () => config });
const entregaDe = (T: J = tiendas()): J => M['peCrearEntrega']!({ norm, frase, entregaDeFicha, paraMemoria: (t: string) => t, nombraTienda: T['nombraTienda'] });

describe('tiendas: las ciudades, la dirección y el mapa de cada tienda son DATO del comercio', () => {
  it('la tienda se nombra por la ciudad del dato; cada ciudad lee SOLO su dirección y su mapa', () => {
    const T = tiendas();
    expect(T['nombraTienda']('recojo en Beta Sur')).toBe(true);
    expect(T['nombraTienda']('recojo en otra parte')).toBe(false);
    expect(T['direccionTienda'](BASE, 'Beta Sur')).toBe('Av. Dos 20');
    expect(T['direccionTienda'](BASE, 'Alfa Norte')).toBe('Calle Uno 10');
    expect(T['enlaceTienda'](BASE, 'Beta Sur')).toBe('https://www.google.com/maps/search/?api=1&query=-20.25%2C-70.75');
    expect(T['enlaceTienda'](BASE, 'Alfa Norte')).toContain('-10.5%2C-60.5');
  });
  it('NEGADO: una ciudad sin tienda, un marcador o unas coordenadas mal formadas dan vacío; nunca el mapa de otra tienda', () => {
    const T = tiendas();
    expect(T['direccionTienda'](BASE, 'Gama')).toBe('');
    expect(T['enlaceTienda'](BASE, 'Gama')).toBe('');
    expect(T['direccionTienda']({ ...BASE, tiendaBetaSur: 'REEMPLAZAR_DIRECCION' }, 'Beta Sur')).toBe('');
    for (const malas of ['-20.25;-70.75', 'REEMPLAZAR_X', '-120.25,-70.75', '95.1,-70.75', 'https://x.test/mapa', '']) expect(T['enlaceTienda']({ ...BASE, tiendaBetaSurCoordenadas: malas }, 'Beta Sur'), malas).toBe('');
    expect(T['enlaceTienda']({ tiendaAlfaNorteCoordenadas: BASE.tiendaAlfaNorteCoordenadas }, 'Beta Sur')).toBe('');
  });
  it('si un texto nombra dos tiendas, gana la ÚLTIMA del dato (la misma preferencia que tenía el flujo que subió)', () => {
    expect(tiendas()['direccionTienda'](BASE, 'Alfa Norte o Beta Sur')).toBe('Av. Dos 20');
  });
  it('«¿dónde queda?»: la ciudad que dice el cliente, si no la de la entrega, si no TODAS; sin mapas, vacío', () => {
    const T = tiendas();
    expect(T['textoUbicacion'](BASE, 'donde queda la tienda de beta sur', '')).toMatch(/^tiendaConDireccionYMapa\{"CIUDAD":"Beta Sur"/);
    expect(T['textoUbicacion'](BASE, 'donde queda', 'Alfa Norte').split('\n')).toHaveLength(1);
    expect(T['textoUbicacion'](BASE, 'donde queda', '').split('\n')).toHaveLength(2);
    expect(T['textoUbicacion'](BASE, 'donde queda alfa norte y beta sur', '').split('\n')).toHaveLength(2);
    expect(T['textoUbicacion']({ tiendaAlfaNorteCoordenadas: BASE.tiendaAlfaNorteCoordenadas }, 'donde queda', '')).toMatch(/^tiendaConMapa\{"CIUDAD":"Alfa Norte"/);
    expect(T['textoUbicacion']({}, 'donde queda', '')).toBe('');
    expect(M['tdPreguntaUbicacion']('donde queda la tienda')).toBe(true);
    expect(M['tdPreguntaUbicacion']('quiero una manta')).toBe(false);
  });
  it('la ciudad de un pedido del catálogo web: el pin manda sobre el texto; una calle con nombre de ciudad no cuenta; otra ciudad se nombra como el dato', () => {
    const T = tiendas();
    expect(T['ciudadDelCarrito']({ ubicacion: { lat: -10.1, lng: -60.1 }, direccion: 'Calle Beta Sur 5' })).toBe('Alfa Norte');
    expect(T['ciudadDelCarrito']({ ubicacion: { lat: -20.1, lng: -70.1 } })).toBe('Beta Sur');
    expect(T['ciudadDelCarrito']({ direccion: 'Calle Beta Sur 5', referencia: '' })).toBe('');
    expect(T['ciudadDelCarrito']({ direccion: 'Av. Principal 3, Beta Sur' })).toBe('Beta Sur');
    expect(T['ciudadDelCarrito']({ direccion: 'Av. Principal 3, Épsilon' })).toBe('Épsilon');
    expect(T['ciudadDelCarrito']({ direccion: 'Alfa Norte y Beta Sur' })).toBe('');
    // NEGADO: un pin lejos de todas las tiendas no inventa una ciudad
    expect(T['ciudadDelCarrito']({ ubicacion: { lat: 40, lng: 40 } })).toBe('');
  });
  it('NEGADO: sin el dato `tiendas`, o mal formado, falla en voz alta (nunca una tienda inventada)', () => {
    for (const mala of [null, {}, { ...CONFIG, ciudades: [] }, { ...CONFIG, radioKm: 0 }, { ...CONFIG, otrasCiudades: 'Gama' }, { ...CONFIG, ciudades: [{ nombre: 'X', clave: 'a b', lat: 1, lng: 1 }] }]) {
      expect(() => tiendas(mala)['nombraTienda']('x'), JSON.stringify(mala)).toThrow(/dato «tiendas»/);
    }
  });
});

describe('entrega: lo que falta para cerrar el pedido', () => {
  const E = entregaDe();
  const completa = { modo: 'Envío en Alfa Norte', ciudad: 'Alfa Norte', direccion: 'Av. Principal 123', nombre: 'Ana Pérez', telefono: '71234567' };
  it('un envío completo no deja nada por pedir; el recojo no pide dirección pero sí la tienda', () => {
    expect(E['faltaEntrega'](completa)).toEqual([]);
    expect(E['entregaCompleta'](completa)).toBe(true);
    expect(E['faltaEntrega']({ modo: 'Recojo en tienda', ciudad: 'Beta Sur', nombre: 'Ana Pérez', telefono: '71234567' })).toEqual([]);
    expect(E['faltaEntrega']({ modo: 'Recojo en tienda', ciudad: 'Gama', nombre: 'Ana Pérez', telefono: '71234567' })).toEqual(['faltaTienda']);
  });
  it('NEGADO: cada dato que falta se pide por su frase, en el orden de siempre; una dirección sin número no es exacta', () => {
    expect(E['faltaEntrega']({})).toEqual(['faltaModo', 'faltaCiudad', 'faltaNombre', 'faltaTelefono']);
    expect(E['faltaEntrega']({ ...completa, nombre: 'Ana', telefono: '123' })).toEqual(['faltaNombre', 'faltaTelefono']);
    expect(E['faltaEntrega']({ ...completa, direccion: 'Zona Sur 4to anillo' })).toEqual(['faltaDireccion']);
    expect(E['faltaEntrega']({ ...completa, direccion: 'Zona Sur', dirCat: true })).toEqual([]);
    expect(E['direccionExacta']('Calle Luna s/n')).toBe(true);
    expect(E['direccionExacta']('Av. Principal 123')).toBe(true);
    expect(E['direccionExacta']('centro')).toBe(false);
    expect(E['entregaCompleta'](null)).toBe(false);
  });
  it('el envío sin el pin de ubicación se pide; el recojo no', () => {
    expect(E['faltaUbicacion'](completa)).toBe(true);
    expect(E['faltaUbicacion']({ ...completa, ubicacion: { lat: -10, lng: -60 } })).toBe(false);
    expect(E['faltaUbicacion']({ modo: 'Recojo en tienda' })).toBe(false);
    expect(E['entregaTexto'](completa)).toBe('Alfa Norte · Envío en Alfa Norte');
    expect(E['entregaTexto']({})).toBe('entregaACoordinar');
  });
  it('mezclar: lo vacío no pisa lo sabido, el modo sale de la lista, el recojo limpia la dirección, un NIT no entra a la ficha', () => {
    const antes = { ...completa, modo: 'Envío en Alfa Norte', ubicacion: { lat: -10, lng: -60 } };
    const modos = M['peModos'](BASE);
    expect(modos).toEqual(['Envío en Alfa Norte', 'Recojo en tienda', 'Envío nacional']);
    const a = E['mezclarEntrega'](antes, { modo: '', ciudad: '', direccion: '', nombre: '', telefono: '' }, modos, '5917' + '1234567');
    expect(a).toEqual(antes);
    expect(E['mezclarEntrega'](antes, { modo: 'recojo en tienda' }, modos, '5917' + '1234567')).toMatchObject({ modo: 'Recojo en tienda', direccion: '' });
    expect(E['mezclarEntrega'](antes, { modo: 'volando' }, modos, '5917' + '1234567')['modo']).toBe('Envío en Alfa Norte');
    expect(E['mezclarEntrega'](antes, { direccion: 'NIT 12345678 calle 5' }, modos, '5917' + '1234567')['direccion']).not.toMatch(/12345678/);
    expect(E['mezclarEntrega'](antes, { telefono: 'MISMO' }, modos, '59100000011')['telefono']).toBe('59100000011'); // «MISMO» = el número de este chat
    expect(E['mezclarEntrega']({ ...antes, telefono: '' }, { telefono: 'MISMO' }, modos, '59100000011')['telefono']).toBe('59100000011');
    expect(M['peTelefono']('abc', '591')).toBe('');
    expect(M['peTelefono']('+591 7123-4567', '')).toBe('5917' + '1234567');
    expect(M['peEntregaBase']()).toEqual({ modo: '', ciudad: '', direccion: '', nombre: '', telefono: '', ubicacion: null });
    expect(M['peModos']({ modosDeEntrega: 'REEMPLAZAR_MODOS' })).toEqual([]);
  });
});

describe('entrega: el nombre de quien recibe (01/01/2027)', () => {
  const E = entregaDe();
  const mezclar = (antes: J, nombre: string, turno?: J): J => E['mezclarEntrega']({ ...antes }, { nombre }, [], '59100000011', turno);
  const turno = (texto: string, mas: J = {}): J => ({ texto, pidioNombre: false, preguntado: false, ...mas });
  it('completo = dos palabras sin cifras', () => {
    for (const v of ['Ana Pérez', 'maría josé núñez', "Ana D'Ávila"]) expect(M['peNombreCompleto']!(v), v).toBe(true);
    for (const v of ['', 'Ana', 'Ana [nº]', 'Ana 2', 'Ana .', null]) expect(M['peNombreCompleto']!(v), String(v)).toBe(false);
  });
  it('sin los datos del turno (catálogo web) conserva lo de siempre: el nombre nuevo reemplaza, el vacío conserva', () => {
    expect(mezclar({ nombre: 'Ana Pérez' }, 'Ana')['nombre']).toBe('Ana');
    expect(mezclar({ nombre: 'Ana Pérez' }, '')['nombre']).toBe('Ana Pérez');
    expect(mezclar({ nombrePropuesto: 'Ana Pérez' }, '')).toMatchObject({ nombre: '', nombrePropuesto: 'Ana Pérez' });
  });
  it('une solo si se acaba de pedir; nunca pisa el completo con una parte; la corrección explícita reemplaza', () => {
    expect(mezclar({ nombre: 'Ana' }, 'Pérez', turno('Pérez', { pidioNombre: true }))['nombre']).toBe('Ana Pérez');
    expect(mezclar({ nombre: 'Ana' }, 'Pérez', turno('mi apellido es Pérez, perdón', { pidioNombre: true }))['nombre']).toBe('Ana Pérez');
    expect(mezclar({ nombre: 'Ana' }, 'Luis', turno('Luis'))['nombre']).toBe('Luis');
    expect(mezclar({ nombre: 'Ana' }, 'Luis', turno('perdón, es Luis', { pidioNombre: true }))['nombre']).toBe('Luis');
    expect(mezclar({ nombre: 'Ana María Pérez' }, 'Ana Pérez', turno('soy Ana Pérez, sigo aquí'))['nombre']).toBe('Ana Pérez');
    expect(mezclar({ nombre: 'Ana María Pérez' }, 'Ana Pérez', turno('Ana Pérez'))['nombre']).toBe('Ana María Pérez');
  });
  it('lo que queda tras un pedido: solo el nombre completo, por confirmar', () => {
    expect(M['peEntregaTrasPedido']!({ modo: 'Recojo', ciudad: 'X', direccion: 'Calle 1', nombre: 'Ana Pérez', telefono: '71234567' })).toEqual({ modo: '', ciudad: '', direccion: '', nombre: '', telefono: '', ubicacion: null, nombrePropuesto: 'Ana Pérez' });
    expect(M['peEntregaTrasPedido']!({ nombre: 'Ana' })).not.toHaveProperty('nombrePropuesto');
    expect(M['peEntregaTrasPedido']!(null)).not.toHaveProperty('nombrePropuesto');
  });
  it('la respuesta a «¿A nombre de …?»: listas cerradas, y ante la duda no confirma', () => {
    const r = (t: string): string => M['peRespuestaAlNombre']!(t, 'Ana Pérez', norm);
    for (const t of ['sí', 'Si', 'sí, por favor', 'ok', 'correcto', 'a mi nombre', 'sí, a nombre de Ana Pérez', 'Sí recojo en Beta Sur', 'sí, ese nombre']) expect(r(t), t).toBe('si');
    for (const t of ['no', 'No, es para otra persona', 'a nombre de otra persona', 'sí, pero es para otra persona']) expect(r(t), t).toBe('no');
    for (const t of ['', 'si tienen en azul', '¿sí?', 'sí, pero cambie la ciudad', 'sí, a nombre de Luis Rojas', 'sí, es para mi hermana', 'quiero pagar', 'ok, quiero la bufanda']) expect(r(t), t).toBe('');
  });
});

describe('envío: el umbral de gratuidad, el horario y las frases', () => {
  const E = entregaDe();
  const V = M['pvCrearEnvio']!({ frase, intro: (m: string) => `intro:${m}`, esEnvio: E['esEnvio'], esRecojo: E['esRecojo'], entregaDeFicha });
  it('gratis solo con envío y total >= umbral (incluido); bajo el umbral o sin umbral, a cotizar; recojo sin envío', () => {
    expect(V['envioDe']({ modo: 'Envío en Alfa Norte' }, 50000, 500)).toBe('gratis');
    expect(V['envioDe']({ modo: 'Envío en Alfa Norte' }, 49999, 500)).toBe('cotizar');
    expect(V['envioDe']({ modo: 'Envío en Alfa Norte' }, 90000, 0)).toBe('cotizar');
    expect(V['envioDe']({ modo: 'Recojo en tienda' }, 90000, 500)).toBe('recojo');
    expect(V['envioDe']({ modo: '' }, 90000, 500)).toBe('cotizar');
    expect(M['pvUmbralBs']({ envioGratisDesdeBs: 500 })).toBe(500);
    for (const malo of [0, -5, 1.5, 'REEMPLAZAR_UMBRAL', undefined]) expect(M['pvUmbralBs']({ envioGratisDesdeBs: malo }), String(malo)).toBe(0);
  });
  it('las frases del costo: gratis, a cotizar con o sin QR, y la dirección del recojo con horario y mapa', () => {
    expect(V['fraseEnvio']('gratis', 500, '', false, '', '')).toBe('envioSinCosto');
    expect(V['fraseEnvio']('cotizar', 500, '', false, '', '')).toBe('qrSoloPiezas');
    expect(V['fraseEnvio']('cotizar', 500, '', true, '', '')).toBe('intro:envio_a_cotizar');
    expect(V['fraseEnvio']('recojo', 500, 'Calle Uno 10', false, 'de 9 a 18', 'https://m.test/x')).toBe('recojoEnConHorario{"DIRECCION":"Calle Uno 10","HORARIO":"de 9 a 18"} ubicacionDeLaTienda{"ENLACE":"https://m.test/x"}');
    expect(V['fraseEnvio']('recojo', 500, '', false, '', '')).toBe('');
    expect(V['textoPoliticaEnvio'](500)).toMatch(/^politicaEnvioConUmbral/);
    expect(V['textoPoliticaEnvio'](0)).toBe('politicaEnvioSinUmbral');
  });
  it('el horario: fuera de los días y horas del dato; sin datos válidos, nunca fuera de horario (hora de La Paz, UTC-4)', () => {
    const base = { horarioDias: '1,2,3,4,5', horarioApertura: '10:00', horarioCierre: '19:00' };
    const lunes10 = Date.UTC(2026, 11, 7, 14, 0); // lunes 07/12/2026 10:00 en UTC-4
    expect(M['pvFueraDeHorario'](lunes10, base)).toBe(false);
    expect(M['pvFueraDeHorario'](lunes10 - 60_000, base)).toBe(true);
    expect(M['pvFueraDeHorario'](lunes10 + 9 * 3_600_000, base)).toBe(true);
    expect(M['pvFueraDeHorario'](Date.UTC(2026, 11, 6, 16, 0), base)).toBe(true); // domingo
    expect(M['pvFueraDeHorario'](lunes10, {})).toBe(false);
    expect(M['pvFueraDeHorario'](lunes10, { ...base, horarioCierre: '09:00' })).toBe(false);
    expect(M['pvHorarioTiendas']({ horarioTiendas: 'de lunes a viernes' })).toBe('de lunes a viernes');
    expect(M['pvHorarioTiendas']({ horarioTiendas: 'REEMPLAZAR_HORARIO' })).toBe('');
  });
  it('¿pregunta por el envío del pedido? El verbo «te envío el comprobante» no cuenta', () => {
    expect(M['pvPreguntaEnvio']('hacen envios a domicilio')).toBe(true);
    expect(M['pvPreguntaEnvio']('te envio el comprobante ahora')).toBe(false);
    expect(M['pvPreguntaEnvio']('quiero una manta')).toBe(false);
  });
});
