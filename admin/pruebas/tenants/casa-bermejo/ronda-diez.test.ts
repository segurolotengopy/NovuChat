/**
 * RONDA 10 de Casa Bermejo (26/11/2026), revisión independiente de los datos del envío. Cada punto trae su caso sano y su caso NEGADO (adverso), sin listas negras nuevas.
 *  (e) el texto del modelo que PIDE dirección, teléfono, ubicación o flota no sale: sale la pregunta del paso vigente (filtro en código, no en el prompt);
 *  (d1) una ficha viva con `cierre: true` no emite un QR ante un «hola»: el QR sale solo en el turno en que se confirma;
 *  (b3) el documento con letras («LP4412345», «4412345-1A») se guarda completo y no recorta el nombre;
 *  (c) una ficha vieja con `pide` «ciudad» pide primero el departamento;
 *  (a) DECIDIDO por Andres: el nombre exacto de una opción escrito vale SOLO en el paso donde se mostró la lista (sin mayúsculas, tildes ni signos de borde), con igualdad de la opción ENTERA.
 * Mensajes por conversación: 0 agregados ni quitados.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, mLista, modelo, modeloSano, mTexto, mToque, sembrarEntrega, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Ficha = { entrega: Record<string, string>; pide: string[]; carrito: unknown[] };
const fichaDe = (m: Mund, tel = ANA): Ficha => (m.sd['casabermejo'] as Record<string, Ficha>)[tel]!;
const cuerpos = (t: Turno): string => t.mensajes.map((x) => x.cuerpo).join(' | ');
const hayQr = (t: Turno): boolean => t.mensajes.some((x) => x.tipo === 'image');
const itemAr = { ...CATALOGO[1], moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
// Lo que el asistente NUNCA pide (el texto fijo del código dice «recoge el envío en la flota»: eso no es pedir la flota).
const PROHIBIDO = /direcci[oó]n (exacta|de (entrega|env[ií]o))|su direcci[oó]n|tel[eé]fono|comparta? (su|tu|la) ubicaci[oó]n|empresa de transporte|por qu[eé] flota|qu[eé] (flota|transporte)/i;

const conEnvio = (o: Opciones): Mund => { const m = crear(o); hablar(m, ANA, mTexto('quiero una billetera')); hablar(m, ANA, mToque('entrega:envio', 'Envío')); return m; };
const conCiudadPedida = (o: Opciones): Mund => { const m = conEnvio(o); hablar(m, ANA, mLista('dep:cb', 'Cochabamba')); return m; };
// 01/12/2026: el último paso pide también el celular; aquí ya está en la ficha para que estas pruebas sigan probando el nombre y la cédula.
const conNombreYCiPedidos = (o: Opciones): Mund => {
  const m = conCiudadPedida(o);
  hablar(m, ANA, mTexto('Cochabamba, oficina Zona Sur'));
  sembrarEntrega(m, ANA, { celular: '71234567' });
  (m.sd['casabermejo'] as Record<string, { pide: string[] }>)[ANA]!.pide = ['nombre', 'documento'];
  return m;
};
const sembrar = (m: Mund, f: Record<string, unknown>): void => { m.sd['casabermejo'] = { ...((m.sd['casabermejo'] as object) ?? {}), [ANA]: { ultimoMs: m.ahora() - 1000, carrito: [{ id: 'billetera-cuero', cantidad: 1, detalle: '' }], ...f } }; };

describe('(e) el texto del modelo no puede pedir dirección, teléfono, ubicación ni flota', () => {
  const PIDEN = ['Perfecto. ¿Me indica su dirección exacta y un teléfono de contacto?', 'Listo. ¿Por qué flota prefiere que lo enviemos?', 'Gracias. Comparta su ubicación, por favor.', 'Anotado. ¿Qué empresa de transporte prefiere?', 'Envíeme su dirección de entrega.'];
  for (const texto of PIDEN) {
    it(`NEGADO: «${texto}» no sale; sale la pregunta del paso (nombre y cédula)`, () => {
      const m = conCiudadPedida({ modeloDice: modeloSano(() => ({}), texto) as Opciones['modeloDice'] });
      const t = hablar(m, ANA, mTexto('Cochabamba'));
      expect(cuerpos(t)).not.toMatch(PROHIBIDO);
      expect(cuerpos(t)).toMatch(/nombre completo/i);
      expect(fichaDe(m).pide).toEqual(['nombre', 'documento', 'celular']);   // 01/12/2026: el último paso pide los tres datos
    });
    it(`NEGADO (retiro): «${texto}» no sale; sale la pregunta de los datos de quien retira`, () => {
      const m = crear({ modeloDice: modeloSano(() => ({}), texto) as Opciones['modeloDice'] });
      hablar(m, ANA, mTexto('quiero una billetera'));
      const t = hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
      const u = hablar(m, ANA, mTexto('hola'));
      expect(cuerpos(t) + cuerpos(u)).not.toMatch(/direcci[oó]n exacta|tel[eé]fono|flota|transporte/i);
      expect(cuerpos(u)).toMatch(/Nombre completo[\s\S]*Número de CI[\s\S]*Número de celular/);   // 01/12/2026: antes «a nombre de quién»
    });
  }
  it('decisión del 26/11: en un paso de datos el texto del modelo NO sale, aunque no pida nada prohibido (sale la pregunta fija)', () => {
    const m = conCiudadPedida({ modeloDice: modeloSano(() => ({}), 'Cochabamba es un destino muy querido por nuestros clientes.') as Opciones['modeloDice'] });
    const t = cuerpos(hablar(m, ANA, mTexto('Cochabamba')));
    expect(t).not.toContain('destino muy querido');
    expect(t).toMatch(/nombre completo/i);
  });
});

describe('(d1) un `cierre: true` guardado no abre un cobro', () => {
  const ficha = { entrega: { modo: 'Retiro en tienda', nombre: 'Ana Pérez', documento: '4412345', celular: '71234567' }, cierre: true, pide: [] };
  it('NEGADO: ficha con cierre:true y retiro completo + «hola» no emite QR', () => {
    const m = crear({ modeloDice: modeloSano() as Opciones['modeloDice'] });
    sembrar(m, ficha);
    expect(hayQr(hablar(m, ANA, mTexto('hola')))).toBe(false);
  });
  it('sano (decidido, d2): con el pedido completo, «pagar» sigue valiendo en el mismo turno', () => {
    const m = crear({ modeloDice: modeloSano() as Opciones['modeloDice'] });
    sembrar(m, { ...ficha, cierre: false });
    expect(hayQr(hablar(m, ANA, mTexto('pagar')))).toBe(true);
  });
});

describe('(b3) el documento con letras se guarda completo y no recorta el nombre', () => {
  for (const [texto, documento] of [['Ana Pérez LP4412345', 'LP4412345'], ['Ana Pérez 4412345-1A', '4412345-1A'], ['Ana Pérez 4412345', '4412345'], ['Ana Pérez, CI 4412345', '4412345']] as const) {
    for (const mod of ['sano', 'dato'] as const) {
      it(`«${texto}» (${mod}): nombre «Ana Pérez» y documento «${documento}»`, () => {
        const m = conNombreYCiPedidos({ modeloDice: (mod === 'sano' ? modeloSano(() => ({ nombre: 'Ana Pérez' })) : () => modelo('Listo.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }], entrega: { nombre: texto, documento: texto } })) as Opciones['modeloDice'] });
        hablar(m, ANA, mTexto(texto));
        expect(fichaDe(m).entrega).toMatchObject({ nombre: 'Ana Pérez', documento });
      });
    }
  }
  it('«Ana Pérez ABCDEF» (letras solas) es un nombre de tres palabras para el código (ajuste n.º 10, 18/12/2026) y NO guarda un documento ni una clave pegada', () => {
    const m = conNombreYCiPedidos({ modeloDice: ((): unknown => modelo('Listo.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }], entrega: { nombre: 'Ana Pérez ABCDEF', documento: 'Ana Pérez ABCDEF' } })) as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('Ana Pérez ABCDEF'));
    expect(fichaDe(m).entrega['nombre']).toBe('Ana Pérez Abcdef');
    expect(fichaDe(m).entrega['documento']).toBe('');
  });
  it('NEGADO: un celular de 8 dígitos no es una cédula', () => {
    const m = conNombreYCiPedidos({ modeloDice: modeloSano(() => ({ nombre: 'Ana Pérez' })) as Opciones['modeloDice'] });
    sembrarEntrega(m, ANA, { celular: '' });   // con el celular ya guardado, el número sobrante sí sería el documento (bloque E de `nombre-y-celular-01-12.test.ts`, 02/12/2026)
    hablar(m, ANA, mTexto('Ana Pérez 70012345'));
    expect(fichaDe(m).entrega['documento']).toBe('');
    expect(fichaDe(m).entrega['celular']).toBe('70012345');
  });
});

describe('(c) una ficha vieja con `pide` «ciudad» pide primero el departamento', () => {
  it('NEGADO: envío sin departamento, pide [ciudad, flota] + «Cochabamba»: la ciudad queda vacía y se pide el departamento', () => {
    const m = crear({ modeloDice: modeloSano() as Opciones['modeloDice'] });
    sembrar(m, { entrega: { modo: 'Envío', nombre: 'Ana Pérez', documento: '4412345' }, pide: ['ciudad', 'flota'] });
    const t = hablar(m, ANA, mTexto('Cochabamba'));
    expect(fichaDe(m).entrega['ciudad']).toBe('');
    expect(fichaDe(m).pide).toEqual(['departamento']);
    expect(cuerpos(t)).toMatch(/departamento/i);
  });
});

describe('(a) DECIDIDO: el nombre exacto de la opción vale solo en el paso de la lista', () => {
  it('sano: en el paso del departamento, «La Paz», «la paz», «POTOSÍ» y «LA PAZ!!» fijan la opción entera (sin mayúsculas, tildes ni signos de borde)', () => {
    for (const [t, id] of [['La Paz', 'dep:lp'], ['la paz', 'dep:lp'], ['POTOSÍ', 'dep:pt'], ['LA PAZ!!', 'dep:lp'], ['  Cochabamba ', 'dep:cb']] as const) {
      const m = conEnvio({ modeloDice: modeloSano() as Opciones['modeloDice'] });
      hablar(m, ANA, mTexto(t));
      expect(fichaDe(m).entrega['departamento'], t).toBe(id);
    }
  });
  it('NEGADO: coincidencia PARCIAL o con más texto («La Paz y pago con QR», «vivo cerca de Cochabamba», «Departamento: La Paz», «dep:lp», «Cbba») no fija nada y se vuelve a mostrar la lista', () => {
    for (const t of ['La Paz y pago con QR', 'vivo cerca de Cochabamba', 'Departamento: La Paz', 'dep:lp', 'Cbba', 'La']) {
      const m = conEnvio({ modeloDice: modeloSano() as Opciones['modeloDice'] });
      const r = hablar(m, ANA, mTexto(t));
      expect(fichaDe(m).entrega['departamento'], t).toBe('');
      expect(fichaDe(m).pide, t).toEqual(['departamento']);
      expect(JSON.stringify(r.mensajes.map((x) => x.payload)), t).toContain('"list"');
    }
  });
  it('NEGADO: FUERA del paso (modo sin elegir, o ya capturado el departamento) el nombre de una opción no cambia el departamento', () => {
    const sinModo = crear({ modeloDice: modeloSano() as Opciones['modeloDice'] });
    hablar(sinModo, ANA, mTexto('quiero una billetera'));
    hablar(sinModo, ANA, mTexto('La Paz'));
    expect(fichaDe(sinModo).entrega['departamento']).toBe('');
    const yaPuesto = conCiudadPedida({ modeloDice: modeloSano() as Opciones['modeloDice'] });
    hablar(yaPuesto, ANA, mTexto('Mizque'));
    expect(fichaDe(yaPuesto).entrega['departamento']).toBe('dep:cb');
    // B19 (botón de Andres del 15/12/2026): en el paso de la ciudad, el nombre de OTRO departamento ya no se toma por la ciudad: se borra el departamento y vuelve la lista (+1 mensaje solo en este caso).
    const otro = conCiudadPedida({ modeloDice: modeloSano() as Opciones['modeloDice'] });
    hablar(otro, ANA, mTexto('Potosí'));
    expect(fichaDe(otro).entrega['departamento']).toBe('');
    expect(fichaDe(otro).pide).toEqual(['departamento']);
  });
  it('Argentina (09/12/2026): la provincia, la ciudad y la dirección escritas valen solo en su paso; una orden de pago no fija nada y lo ya capturado no se pisa', () => {
    const m = crear({ modeloDice: modeloSano() as Opciones['modeloDice'], base: {}, catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [itemAr] as never) });
    hablar(m, ARGENTINO, mTexto('quiero una billetera'));
    hablar(m, ARGENTINO, mToque('entrega:envio', 'Envío'));
    const ar = (): Record<string, string> => fichaDe(m, ARGENTINO).entrega;
    hablar(m, ARGENTINO, mTexto('Córdoba y pago con QR'));
    expect(ar()['provincia']).toBe('');
    hablar(m, ARGENTINO, mTexto('Córdoba, Río Cuarto'));
    expect(ar()).toMatchObject({ provincia: 'Córdoba', ciudad: 'Río Cuarto', direccion: '' });
    hablar(m, ARGENTINO, mTexto('Calle Mitre 120'));
    expect(ar()['direccion']).toBe('Calle Mitre 120');
    hablar(m, ARGENTINO, mTexto('NOA'));
    expect(ar()).toMatchObject({ provincia: 'Córdoba', ciudad: 'Río Cuarto', direccion: 'Calle Mitre 120' });   // fuera de su paso (ya capturadas) no se pisan
  });
});
