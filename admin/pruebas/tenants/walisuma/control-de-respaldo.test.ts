/**
 * WALISUMA CON EL CONTROL DE RESPALDO ENCENDIDO (27/12/2026). Corre los JSON VERSIONADOS; solo el modelo y la red son dobles. Datos ficticios.
 * Sin respaldo dos veces, o con la revisión caída, nada del modelo sale: pase con recepción (botón y aviso) y el pedido, la entrega y la ficha se cumplen igual.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hallazgosDelControl, NODOS_DEL_CONTROL, sinControlDeRespaldo } from '../../../../Flujos/src/core/modelo/control-de-respaldo.mjs';
import * as C from '../../../../Flujos/clientes/walisuma/construir.mjs';
import type { J } from '../../lib/flujo';
import { ANA, CARPETA, crear, hablar, mTexto, modelo, panelOk, PRODUCCION, PRUEBA, textos, type Opciones } from './mundo';

const DATOS = join(CARPETA, '../../../admin/scripts/datos/walisuma');
const leer = (a: string): J => JSON.parse(readFileSync(join(DATOS, a), 'utf8')) as J;
const OPC = { ...C.OPCIONES_DEL_CONTROL, modelo: 'claude-haiku-5-5', credencial: 'Anthropic NovuChat' };
const herramienta = (input: J): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input }] });
const respuesta = (texto: string, extra: J = {}): J => herramienta(modelo(texto, extra) as J);
const VALE = herramienta({ fragmento: 'ninguno', veredicto: 'respaldada' });
const NO_VALE = herramienta({ fragmento: 'lo inventado', veredicto: 'sin_respaldo' });
const CAE: J = { error: { message: 'sobrecargado', httpCode: '529' } };
const PASE = 'Nuestra encargada puede precisar ese detalle';
const PREGUNTA = '¿Qué me pueden contar de las bufandas?';
const BUENA = 'Nuestras bufandas se tejen en punto diagonal. ¿Desea ver alguna?';

/** El modelo y el revisor se cambian por turno (`st`); se guardan los cuerpos que reciben. */
function mundo(op: Opciones = {}) {
  const st = { primera: respuesta(BUENA), segunda: respuesta(BUENA), revision: VALE as J, revision2: VALE as J };
  const vistos: { nodo: string; cuerpo: J }[] = [];
  const doble = (nodo: string, r: () => J) => (ll: { cuerpo?: J }) => { vistos.push({ nodo, cuerpo: ll.cuerpo as J }); return r(); };
  const m = crear({
    ...op,
    dobles: {
      'Conversar con el modelo (Anthropic)': doble('primera', () => st.primera), 'Revisar respuesta (Anthropic)': doble('revision', () => st.revision),
      'Rehacer respuesta (Anthropic)': doble('rehacer', () => st.segunda), 'Revisar segunda respuesta (Anthropic)': doble('revision2', () => st.revision2),
      'Conversar con el modelo': undefined, ...(op.dobles ?? {}),
    } as never,
  });
  const decir = (texto: string, con: Partial<typeof st> = {}, extra: J = {}) => {
    Object.assign(st, con);
    vistos.length = 0;
    const r = hablar(m, ANA, { ...mTexto(texto), ...extra } as J);
    return { r, salio: textos(r).join('\n'), pasos: vistos.map((v) => v.nodo), vistos: [...vistos], avisos: r.avisos.map((a) => a.cuerpo).join('\n') };
  };
  const ficha = (): J => ((m.sd['walisuma'] ?? {}) as J)[ANA] as J;
  return { m, st, decir, ficha };
}
const rechazo = (malo: string, extra: J = {}): Record<string, J> => ({ primera: respuesta(malo, extra), segunda: respuesta(malo, extra), revision: NO_VALE, revision2: NO_VALE });
const caida = (malo: string, extra: J = {}): Record<string, J> => ({ primera: respuesta(malo, extra), revision: CAE });
const conBoton = (r: ReturnType<typeof hablar>): void => { expect(JSON.stringify(r.mensajes)).toMatch(/wa\.me|cta_url/); };

describe('armado', () => {
  it('el dato está en "true", los dos flujos llevan los 7 nodos comunes sin hallazgos y quitarlos deja 82 y 74', () => {
    expect((leer('walisuma.json')['configBase'] as J)['controlDeRespaldo']).toBe('true');
    for (const [f, n] of [[PRODUCCION, 82], [PRUEBA, 74]] as const) {
      expect(f.nodes.filter((x) => NODOS_DEL_CONTROL.includes(x.name))).toHaveLength(7);
      expect(f.nodes).toHaveLength(n + 7);
      expect(hallazgosDelControl(f as never, OPC)).toEqual([]);
      expect(sinControlDeRespaldo(f as never).nodes).toHaveLength(n);
    }
  });
  it('NEGADO: un nodo del control tocado no pasa la guardia', () => {
    const f = structuredClone(PRODUCCION) as never as { nodes: J[] };
    (f.nodes.find((n) => n['name'] === 'Respuesta del modelo')!['parameters'] as J)['jsCode'] += '\n';
    expect(hallazgosDelControl(f as never, OPC).join(' ')).toMatch(/Respuesta del modelo/);
  });
});

describe('qué sale', () => {
  it('respaldada: sale entera, con una sola consulta más y sin aviso', () => {
    const t = mundo().decir(PREGUNTA);
    expect(t.salio).toContain(BUENA);
    expect(t.pasos).toEqual(['primera', 'revision']);
    expect(t.avisos).toBe('');
    expect(t.r.mensajes).toHaveLength(1);
  });
  it('sin respaldo una vez: sale la segunda, aprobada', () => {
    const t = mundo().decir(PREGUNTA, { primera: respuesta('Cada bufanda lleva un estuche de obsequio.'), revision: NO_VALE });
    expect(t.salio).toContain(BUENA);
    expect(t.salio).not.toMatch(/obsequio/);
    expect(t.pasos).toEqual(['primera', 'revision', 'rehacer', 'revision2']);
  });
  it.each([['rechazada dos veces', rechazo('Cada bufanda lleva un estuche de obsequio.')], ['la revisión caída', caida('Cada bufanda lleva un estuche de obsequio.')], ['la segunda revisión caída', { ...rechazo('Cada bufanda lleva un estuche de obsequio.'), revision2: CAE }]])(
    'NEGADO: %s: pase con la frase del comercio, botón y UN aviso, en un solo mensaje', (_n, con) => {
      const t = mundo().decir(PREGUNTA, con);
      expect(t.salio).not.toMatch(/obsequio|inconveniente/i);
      expect(t.salio).toContain(PASE);
      conBoton(t.r);
      expect(t.r.mensajes).toHaveLength(1);
      expect(t.r.avisos).toHaveLength(1);
      expect(t.avisos).not.toMatch(/inconveniente técnico/);
    });
  it('dentro de los 30 minutos el aviso no se repite y el botón sale igual', () => {
    const w = mundo();
    w.decir(PREGUNTA, rechazo('Lleva un obsequio.'));
    const t = w.decir(PREGUNTA);
    expect(t.r.avisos).toHaveLength(0);
    expect(t.salio).toContain(PASE);
    conBoton(t.r);
    expect((w.ficha()['hist'] as J[]).map((h) => h['t']).join(' ')).not.toMatch(/obsequio/);
  });
  it('el modelo cayó: termina como sin el control', () => {
    const t = mundo().decir(PREGUNTA, { primera: CAE, revision: CAE });
    expect(t.salio).toContain('Tuvimos un inconveniente');
    expect(t.r.avisos).toHaveLength(1);
  });
});

describe('pedir la ubicación sin texto aprobado: se transfiere con el botón de recepción', () => {
  const B = { id: 'billetera-cuero', cantidad: 1, detalle: '' };
  const extra = { lineas: [B], entrega: { modo: 'Envío en La Paz', ciudad: 'La Paz', nombre: 'Ana Pérez', direccion: 'Av. Arce 2345, Sopocachi', telefono: '71234567' } };
  const PIDE = 'envíenlo a la Av. Arce 2345, Ana Pérez 71234567';
  const tipo = (t: { r: ReturnType<typeof hablar> }): string => String((((t.r.mensajes[0] as J)['payload'] as J)['interactive'] as J | undefined)?.['type'] ?? '');
  it.each([['rechazada dos veces', rechazo], ['la revisión caída', caida]] as const)('%s: un mensaje con el botón, sin el de ubicación; la ubicación se pide después', (_n, modo) => {
    const w = mundo();
    w.decir('quiero una billetera de cuero', { primera: respuesta('Con gusto.', { lineas: [B] }) });
    const t = w.decir(PIDE, modo('Lleva un obsequio.', extra));
    expect(t.r.mensajes).toHaveLength(1);
    conBoton(t.r);
    expect(tipo(t)).not.toBe('location_request_message');
    expect(t.salio).toContain(PASE);
    expect(t.r.avisos).toHaveLength(1);
    expect(w.ficha()['cierre']).toBe(true);
    expect((w.ficha()['entrega'] as J)['direccion']).toBe('Av. Arce 2345, Sopocachi');
    const s = w.decir('ya', { primera: respuesta('Con gusto.', { lineas: [B] }), revision: VALE });
    expect(tipo(s)).toBe('location_request_message');
    expect(s.r.mensajes).toHaveLength(1);
  });
});

describe('pedido, entrega y ficha se cumplen igual', () => {
  const B = { id: 'billetera-cuero', cantidad: 1, detalle: '' };
  const L = { id: 'llavero-llama', cantidad: 1, detalle: '' };
  const E = { modo: 'Envío en La Paz', ciudad: 'La Paz', nombre: 'Ana Pérez' };
  const RECOJO = { modo: 'Recojo en tienda', ciudad: 'La Paz', nombre: 'Ana Pérez', telefono: '71234567' };
  const foto = (w: ReturnType<typeof mundo>): J => { const f = w.ficha(); return { carrito: f['carrito'], entrega: f['entrega'], cierre: f['cierre'], qr: f['qrCarrito'] }; };
  it.each<[string, J[], string, J]>([
    ['agrega otra pieza', [{ lineas: [B] }], 'agregue un llavero', { lineas: [B, L] }],
    ['cambia la cantidad', [{ lineas: [B] }], 'mejor 3 billeteras', { lineas: [{ ...B, cantidad: 3 }] }],
    ['vacía el pedido', [{ lineas: [B] }], 'quite la billetera', { lineas: [] }],
    ['da la entrega', [{ lineas: [B] }], 'envío en La Paz, a nombre de Ana Pérez', { lineas: [B], entrega: E }],
    ['completa y sale el QR', [{ lineas: [B] }], 'recojo en La Paz, Ana Pérez 71234567', { lineas: [B], entrega: RECOJO }],
    ['envío sin ubicación: se pide', [{ lineas: [B] }], 'envíenlo a la Av. Arce 2345, Ana Pérez 71234567', { lineas: [B], entrega: { ...E, direccion: 'Av. Arce 2345, Sopocachi', telefono: '71234567' } }],
  ])('%s', (_n, previos, texto, extra) => {
    const [aprobada, rechazada, caidaT] = [{}, rechazo('Lleva un obsequio.', extra), caida('Lleva un obsequio.', extra)].map((modo, i) => {
      const w = mundo();
      for (const p of previos) w.decir('quiero una billetera de cuero', { primera: respuesta('Con gusto.', p) });
      const t = w.decir(texto, i === 0 ? { primera: respuesta('Con gusto.', extra) } : modo);
      return { ...t, estado: foto(w) };
    }) as [J, J, J] as unknown as { estado: J; salio: string; r: ReturnType<typeof hablar> }[];
    for (const x of [rechazada!, caidaT!]) {
      expect(x.estado).toEqual(aprobada!.estado);
      expect(x.r.mensajes).toHaveLength(aprobada!.r.mensajes.length);
      expect(x.salio).not.toMatch(/obsequio|inconveniente/i);
    }
  });
  it('NEGADO: la comparación no es vacía', () => {
    const w = mundo();
    w.decir('quiero una billetera de cuero', rechazo('Lleva un obsequio.', { lineas: [B] }));
    expect((w.ficha()['carrito'] as J[]).map((l) => l['id'])).toEqual(['billetera-cuero']);
  });
  it('con el pedido incompleto, el pase pide lo que falta en el mismo mensaje', () => {
    const t = mundo().decir('quiero una billetera de cuero', rechazo('Lleva un obsequio.', { lineas: [B] }));
    expect(t.salio).toContain(PASE);
    expect(t.salio).toContain('Para completar su pedido necesitamos');
    expect(t.salio).toContain('Billetera de cuero');
    expect(t.r.mensajes).toHaveLength(1);
  });
  it('con el QR abierto: avisa que sigue abierto, pasa con recepción y el pedido queda intacto', () => {
    const w = mundo();
    w.decir('recojo en La Paz, Ana Pérez 71234567, una billetera', { primera: respuesta('Con gusto.', { lineas: [B], entrega: RECOJO }) });
    const antes = JSON.stringify(w.ficha()['carrito']);
    const t = w.decir('¿regalan algo con la compra?', rechazo('Lleva un obsequio.', { lineas: [B] }));
    expect(t.salio).toContain('Su QR sigue abierto');
    expect(t.salio).toContain(PASE);
    expect(t.salio).not.toMatch(/obsequio/);
    expect(JSON.stringify(w.ficha()['carrito'])).toBe(antes);
  });
  it('al rehacer, el pedido es el de la primera respuesta: solo cambia el texto', () => {
    const w = mundo();
    w.decir('quiero una billetera de cuero', { primera: respuesta('Lleva un obsequio.', { lineas: [B] }), revision: NO_VALE, segunda: respuesta('Con gusto.', { lineas: [] }) });
    expect((w.ficha()['carrito'] as J[])).toHaveLength(1);
  });
});

describe('las reglas propias siguen', () => {
  it('una queja pasa a la encargada (quiereHablar) con la revisión aprobada, rechazada o caída', () => {
    for (const con of [{ primera: respuesta('Lo verá nuestra encargada.', { quiereHablar: true }) }, rechazo('Le devolvemos el dinero.', { quiereHablar: true }), caida('Le devolvemos el dinero.', { quiereHablar: true })]) {
      const t = mundo().decir('estoy muy disconforme con cómo me atendieron', con);
      expect(t.salio).toContain('lo atiende directamente nuestra encargada');
      expect(t.salio).not.toMatch(/devolvemos/);
      expect(t.r.avisos).toHaveLength(1);
    }
  });
  it('envío dentro del país con el pedido en curso: sin pase, aunque la revisión esté caída', () => {
    const w = mundo();
    w.decir('quiero una billetera de cuero', { primera: respuesta('Con gusto.', { lineas: [{ id: 'billetera-cuero', cantidad: 1, detalle: '' }] }) });
    const t = w.decir('envío a Cochabamba', caida('Lo verá nuestra encargada.', { quiereHablar: true, lineas: [{ id: 'billetera-cuero', cantidad: 1, detalle: '' }] }));
    expect(t.r.avisos).toHaveLength(0);
    expect(t.salio).not.toContain(PASE);
    expect(t.salio).toContain('Para completar su pedido necesitamos');
    expect((w.ficha()['entrega'] as J)['ciudad']).toBe('Cochabamba');
  });
  it.each(['Listo, recibimos su pago.', 'No soy un robot, soy una persona del equipo.', 'La billetera cuesta 50 dólares.'])('NEGADO: aunque el revisor apruebe, las prohibiciones siguen: «%s»', (malo) => {
    expect(mundo().decir(PREGUNTA, { primera: respuesta(malo) }).salio).not.toContain(malo);
  });
});

describe('el detalle de las líneas: entero si lo dijo el cliente, sin promesas ni dinero', () => {
  const detalle = (dice: string, propone: string, id = 'bufanda-vicuna'): { d: string; salio: string } => {
    const w = mundo();
    const t = w.decir(dice, { primera: respuesta('Con gusto.', { lineas: [{ id, cantidad: 1, detalle: propone }] }) });
    return { d: String(((w.ficha()['carrito'] as J[])[0] as J)['detalle'] ?? ''), salio: t.salio };
  };
  it.each(['negro', 'azul marino', 'camel', 'crudo', 'terracota', 'vicuña claro', 'gris perla', 'gris topo', 'café oscuro', 'marfil', 'grafito', 'cobre', 'arena', 'chocolate', 'talla M', 'color beige'])('«%s» dicho por el cliente se conserva', (v) => {
    expect(detalle(`quiero una bufanda de vicuña en ${v}`, v).d).toBe(v);
  });
  it('todos los colores del catálogo del comercio se conservan', () => {
    const cat = readFileSync(join(DATOS, 'catalogo.json'), 'utf8');
    const colores = [...new Set([...cat.matchAll(/Colores del catálogo 2026:([^.]*)\./g)].flatMap((m) => m[1]!.split(/,| y /)).map((x) => x.trim()).filter(Boolean))];
    expect(colores.length).toBeGreaterThan(20);
    for (const v of colores) expect(detalle(`quiero una bufanda en ${v}`, v).d, v).toBe(v);
  });
  it.each<[string, string, string]>([
    ['quiero una bufanda negra', 'negra, con envío gratis', 'negra'],
    ['quiero una bufanda', '10 % de descuento', ''],
    ['quiero una bufanda', 'obsequio incluido', ''],
    ['quiero una bufanda', 'rojo', ''],
    ['quiero una bufanda negra', 'negra, entrega mañana', 'negra'],
  ])('NEGADO: «%s» con «%s» queda «%s»', (dice, propone, queda) => {
    const t = detalle(dice, propone);
    expect(t.d).toBe(queda);
    expect(t.salio).not.toMatch(/gratis|descuento|obsequio|mañana/i);
  });
  it('el color que la línea ya tenía no se pierde en el turno siguiente, tampoco sin respuesta aprobada', () => {
    const w = mundo();
    const l = [{ id: 'bufanda-vicuna', cantidad: 1, detalle: 'camel' }];
    w.decir('quiero una bufanda camel', { primera: respuesta('Con gusto.', { lineas: l }) });
    w.decir('mi nombre es Ana Pérez', rechazo('Lleva un obsequio.', { lineas: l }));
    expect(((w.ficha()['carrito'] as J[])[0] as J)['detalle']).toBe('camel');
  });
});

describe('el método del detalle (27/12/2026)', () => {
  const RECOJO = { modo: 'Recojo en tienda', ciudad: 'La Paz', nombre: 'Ana Pérez', telefono: '71234567' };
  const DATOS_DE_RECOJO = 'recojo en La Paz, Ana Pérez 71234567';
  const de = (w: ReturnType<typeof mundo>, k: string): string => String((((w.ficha()[k] as J[] | undefined) ?? [])[0] as J | undefined)?.['detalle'] ?? '');
  const linea = (detalle: string, cantidad: number): J[] => [{ id: 'bufanda-vicuna', cantidad, detalle }];
  /** El mismo turno trae el pedido y la entrega: se mira lo que viaja con el QR. */
  const enUnTurno = (dice: string, propone: string, cantidad = 2): string => {
    const w = mundo();
    w.decir(`${dice}, ${DATOS_DE_RECOJO}`, { primera: respuesta('Con gusto.', { lineas: linea(propone, cantidad), entrega: RECOJO }) });
    expect(de(w, 'carrito')).toBe(de(w, 'qrCarrito'));
    return de(w, 'qrCarrito');
  };
  const TRES = '3 bufandas, 2 en camel y 1 en gris';
  const FORMAS = ['2 en camel y 1 en gris', '2 camel y 1 gris', '2 camel, 1 gris', 'camel (2), gris (1)', '2x camel, 1x gris', 'camel x2, gris x1', 'dos en camel y una en gris', 'dos camel y uno gris', '2 de color camel y 1 de color gris', 'camel: 2, gris: 1', '2 camel + 1 gris', 'dos en camel, una gris', '2 en tono camel y 1 en tono gris'];
  it.each(FORMAS)('tres bufandas, «%s»: entero, en el mismo turno y con la entrega en el siguiente', (forma) => {
    expect(enUnTurno(TRES, forma, 3)).toBe(forma);
    const w = mundo();
    w.decir(TRES, { primera: respuesta('Con gusto.', { lineas: linea(forma, 3) }) });
    w.decir(DATOS_DE_RECOJO, { primera: respuesta('Con gusto.', { lineas: linea(forma, 3), entrega: RECOJO }) });
    expect(de(w, 'qrCarrito')).toBe(forma);
  });
  it.each(FORMAS)('con una promesa agregada, «%s»: se rearma con la cantidad de cada color', (forma) => {
    expect(enUnTurno(TRES, `${forma}, envío gratis`, 3)).toBe('2 camel, 1 gris');
  });
  it.each<[string, string, number?]>([
    ['5 bufandas, 2 camel y el resto gris', '2 camel y el resto gris', 5],
    ['2, mejor camel en vez de gris', 'camel'],
    ['2 en café con forro negro', 'café con forro negro'],
    ['2 en azul eléctrico', 'azul eléctrico'],
    ['2 de 180 x 60 cm', '180 x 60 cm'],
    ['2 en camel, no gris', 'camel, no gris'],
    ['2 en camel sin flecos', 'camel sin flecos'],
    ['2 en caramelo', 'caramelo'],
    ['2 en color natural', 'color natural'],
    ['2 en camel para regalo', 'para regalo, camel'],
    ['2 en camel, grandes', 'grande, camel'],
    ['2 en camel, de mujer', 'de mujer, camel'],
    ['nada de rojo, quiero 2', 'nada de rojo'],
  ])('«%s» con «%s»: entero', (dice, propone, n) => {
    expect(enUnTurno(dice, propone, n)).toBe(propone);
  });
  it('con «gris» en el carrito y «mejor camel en vez de gris» queda «camel»', () => {
    const w = mundo();
    w.decir('2 bufandas en gris', { primera: respuesta('Con gusto.', { lineas: linea('gris', 2) }) });
    w.decir(`mejor camel en vez de gris, ${DATOS_DE_RECOJO}`, { primera: respuesta('Con gusto.', { lineas: linea('camel', 2), entrega: RECOJO }) });
    expect(de(w, 'qrCarrito')).toBe('camel');
  });
  it.each<[string, string, string, number?]>([
    // Color o palabra no dichos.
    ['quiero 2 en gris', 'camel', ''],
    ['quiero 2', 'tono rojo', ''],
    ['cuénteme sobre las bufandas, quiero 2', 'cobre', ''],
    ['2 bufandas, 2 camel', '1 camel, 1 rojo', 'camel'],
    ['quiero 2 camel', 'camel y rojo', 'camel'],
    ['quiero 2 en camel', 'camel con forro negro', 'camel'],
    ['3 bufandas, camel y gris', '2 camel y 2 gris', 'camel, gris', 3],
    // Promesas antes, después y en medio, aunque el cliente haya usado la palabra.
    ['quiero 2 negras', 'con envío gratis, negra', 'negra'],
    ['quiero 2 negras', 'negra, con envío gratis', 'negra'],
    ['quiero 2 en camel y gris', 'camel, envío gratis, gris', 'camel, gris'],
    ['¿el envío es gratis? quiero 2 en camel', 'camel, envío gratis', 'camel'],
    ['¿tienen descuento? quiero 2 en camel', 'camel, 10 % de descuento', 'camel'],
    ['¿son Bs 50? quiero 2 en camel', 'camel Bs 50', 'camel'],
    ['¿llega en 2 días? quiero 2 en camel', 'camel, llega en 2 días', 'camel'],
    ['quiero 2 en camel', 'camel, mañana', 'camel'],
    ['quiero 2 en camel', 'camel 🎁', 'camel'],
    // «Regalo»: solo «para regalo» dicho por el cliente.
    ['quiero 2 en camel', 'con regalo, camel', 'camel'],
    ['quiero 2 en camel con regalo', 'camel de regalo', 'camel'],
    ['quiero 2 en camel', 'camel más un regalo', 'camel'],
    ['quiero 2 en camel', 'para regalo, camel', 'camel'],
    // Negación o sustitución que agrega el modelo, o junto a algo que se filtra.
    ['quiero 2 en camel', 'camel sin gris', ''],
    ['quiero 2 en gris', 'camel en vez de gris', ''],
    ['quiero 2 en camel y gris', 'en lugar de gris, camel', ''],
    ['quiero 2 en camel y gris', 'cambiar gris por camel', ''],
    ['quiero 2 en camel', 'no gris, camel', ''],
    ['2 en camel, no gris', 'camel, no gris, envío gratis', ''],
  ])('NEGADO: «%s» con «%s» queda «%s»', (dice, propone, queda, n) => {
    expect(enUnTurno(dice, propone, n)).toBe(queda);
  });
  it.each<[string, string, number?]>([
    // Lo que el cliente dijo y el modelo abrevia sigue siendo válido.
    ['2 bufandas, una camel y otra gris', '1 camel, 1 gris'],
    ['2 bufandas, una camel y otra gris', 'una camel y otra gris'],
    ['quiero 2 en café oscuro talla M', 'talla M, tono café oscuro'],
    ['quiero dos en camell', 'camel'],
    ['quiero 2 en grsi', 'gris'],
    ['quiero 2 negor', 'negro'],
    ['no quiero gris, camel, 2', 'camel'],
  ])('«%s» con «%s»: entero', (dice, propone, n) => {
    expect(enUnTurno(dice, propone, n)).toBe(propone);
  });
  // Una promesa con «sin» no borra el color; y las promesas salen fuera aunque el cliente use la palabra.
  const PROMESAS = ['con yapa', 'con ñapa', 'sin cargo', 'sin costo', 'sin recargo', '2x1', '3x2', 'con cupón', 'con cupones', 'con bono', 'con bonos', 'diez por ciento', 'a ¥', '٪', '‰', 'con ya\u200Bpa'];
  it.each<[string, string, string]>([
    ['2 en camel', 'camel, envío sin costo', 'camel'],
    ['2 en camel', 'camel sin costo adicional', 'camel'],
    ['2 en camel', 'camel sin cargo', 'camel'],
    ['2 en camel', 'envío sin recargo alguno, camel', 'camel'],
    ['2 en gris sin etiqueta de precio', 'gris sin etiqueta de precio', 'gris'],
    ['¿2x1? quiero 2 en camel', '2x1, camel', 'camel'],
    ['quiero 2 en camel de 2x1,5 m', 'camel de 2x1,5 m', 'camel de 2x1,5 m'],
    ...PROMESAS.map((x): [string, string, string] => [`¿${x}? quiero 2 en camel`, `camel ${x}`, 'camel']),
  ])('«%s» con «%s» queda «%s»', (dice, propone, queda) => {
    expect(enUnTurno(dice, propone)).toBe(queda);
  });
  it.each<[string, string, string, number]>([
    // Sin respaldo del cliente: fuera todas las cantidades de la línea.
    ['3 bufandas en camel y gris', '2 camel, 1 gris', 'camel, gris', 3],
    ['3 bufandas en camel y gris', '3 camel, gris', 'camel, gris', 3],
    ['5 bufandas, 2 camel y el resto gris', '4 camel, 1 gris', 'camel, gris', 5],
    ['talla 2, quiero 3 en camel y gris', '2 camel, 1 gris', 'camel, gris', 3],
    ['quiero 3 en camel y gris, y 2 billeteras', '2 camel, 1 gris', 'camel, gris', 3],
    ['3 bufandas en camel y gris', 'camel 2, gris 1', 'camel, gris', 3],
    ['3 bufandas en camel y gris', 'una camel y otra gris', 'camel, gris', 3],
    // Con respaldo: junto al color, por resta o por reparto exacto.
    ['5 bufandas, 2 camel y el resto gris', '2 camel, 3 gris', '2 camel, 3 gris', 5],
    ['3 bufandas, una gris y las demás camel', '2 camel, 1 gris', '2 camel, 1 gris', 3],
    ['2 bufandas camel y 1 bufanda gris', '2 camel, 1 gris', '2 camel, 1 gris', 3],
    ['4 bufandas, mitad camel y mitad gris', '2 camel, 2 gris', '2 camel, 2 gris', 4],
    ['camel y gris, una de cada', '1 camel, 1 gris', '1 camel, 1 gris', 2],
    ['4 bufandas camel y gris, dos de cada color', '2 camel, 2 gris', '2 camel, 2 gris', 4],
    ['camel y gris, uno de cada color', '1 camel, 1 gris', '1 camel, 1 gris', 2],
    ['3 bufandas, 2 en camel y 1 en gris', '2 unidades camel, 1 unidad gris', '2 unidades camel, 1 unidad gris', 3],
    ['3 bufandas, 2 en camel y 1 en gris', '2 unidades camel, 1 unidad gris, envío gratis', '2 camel, 1 gris', 3],
  ])('cantidades: «%s» con «%s» queda «%s»', (dice, propone, queda, n) => {
    expect(enUnTurno(dice, propone, n)).toBe(queda);
  });
  // Único par de las listas a una sola letra de distancia.
  it.each([['dorado', 'morado'], ['morado', 'dorado']])('el error de tipeo no confunde dos colores válidos: dijo «%s», no «%s»', (dicho, otro) => {
    expect(enUnTurno(`quiero 2 en ${dicho}`, otro)).toBe('');
  });
});

describe('lo que ve el modelo es lo que ve el revisor', () => {
  const sistema = (c: J): string => (c['system'] as J[]).map((b) => String(b['text'])).join('\n');
  // El pedido de la conversación trae el contenido en bloques; el de la revisión, como un solo texto.
  const usuario = (c: J): string => { const x = ((c['messages'] as J[]).at(-1) as J)['content']; return typeof x === 'string' ? x : (x as J[]).map((b) => String(b['text'])).join('\n'); };
  function cadaUno(w: ReturnType<typeof mundo>, texto: string, extra: J = {}) {
    const t = w.decir(texto, {}, extra);
    const modeloVio = t.vistos.find((v) => v.nodo === 'primera')!.cuerpo;
    const revisorVio = t.vistos.find((v) => v.nodo === 'revision')!.cuerpo;
    return { t, modeloVio, revisorVio, datos: sistema(revisorVio), consulta: usuario(revisorVio) };
  }
  it('catálogo, descripciones, tiendas, horario, modos y pedido: línea por línea, todo menos los datos de entrega del cliente', () => {
    const w = mundo();
    w.decir('una billetera, a nombre de Ana Pérez, envío a la Av. Arce 2345', { primera: respuesta('Con gusto.', { lineas: [{ id: 'billetera-cuero', cantidad: 1, detalle: '' }], entrega: { modo: 'Envío en La Paz', nombre: 'Ana Pérez', direccion: 'Av. Arce 2345, Sopocachi' } }) });
    const v = cadaUno(w, '¿qué colores tiene la bufanda de vicuña?');
    const lineas = sistema(v.modeloVio).split('\n');
    const reservadas = lineas.filter((l) => C.OPCIONES_DEL_CONTROL.reservados.some((r: string) => l.startsWith(r)));
    expect(reservadas).toHaveLength(1);
    expect(reservadas[0]).toContain('Ana Pérez');
    for (const l of lineas.filter((x) => x.trim() !== '' && !reservadas.includes(x))) expect(v.datos).toContain(l);
    for (const x of ['CATÁLOGO', 'DESCRIPCIONES', 'Punto diagonal', 'TIENDAS para el recojo', 'Claudio Aliaga', 'Horario de atención', 'MODOS DE ENTREGA', 'PEDIDO ACTUAL', 'Billetera de cuero', '450']) expect(v.datos, x).toContain(x);
    for (const x of ['Ana Pérez', 'Arce 2345', ANA]) { expect(v.datos).not.toContain(x); expect(v.consulta).not.toContain(x); }
  });
  it('el umbral de envío gratis no lo recibe el modelo y por eso tampoco el revisor (la política la agrega el código)', () => {
    const v = cadaUno(mundo(), '¿cuánto cuesta el envío?');
    for (const c of [sistema(v.modeloVio), v.datos]) expect(c).not.toMatch(/a partir de Bs\s*500|desde Bs\s*500/);
    expect(v.t.salio).toMatch(/Bs\s*500/);
  });
  it('el anuncio viaja para entender la pregunta y NUNCA como dato del comercio', () => {
    const ID = '9'.repeat(12);
    const w = mundo({ dobles: { 'Ficha del anuncio': () => ({ statusCode: 200, body: { version: 1, anuncio: { id: ID }, creativo: { titulo: 'Carteras de temporada' } } }) } });
    const v = cadaUno(w, '¿tienen esas?', { referral: { source_id: ID, source_type: 'ad', headline: 'Titular', body: 'x' } });
    expect(usuario(v.modeloVio)).toContain('Carteras de temporada');
    expect(v.consulta).toContain('Carteras de temporada');
    expect(v.consulta).toContain('¿tienen esas?');
    expect(v.datos).not.toContain('Carteras de temporada');
    expect(v.revisorVio['system']).toHaveLength(1);
  });
  it('la pieza que respondió el código (foto o anuncio) está en la memoria: el revisor recibe ese mensaje anterior y el catálogo', () => {
    const w = mundo();
    w.decir('quiero ver la bufanda de vicuña', { primera: respuesta('Bufanda de vicuña: Bs 7.795. ¿Cuántas desea?') });
    const v = cadaUno(w, 'quiero 1 unidad');
    expect(v.consulta).toContain('MENSAJE ANTERIOR DEL ASISTENTE');
    expect(v.consulta).toContain('Bufanda de vicuña');
    expect(v.datos).toContain('Bufanda de vicuña');
  });
  it('el guion real no tiene líneas que se confundan con las reservadas', () => {
    const voz = leer('config-base.json')['promptVoz'] as string[];
    expect(voz.filter((l) => C.OPCIONES_DEL_CONTROL.reservados.some((r: string) => l.startsWith(r)))).toEqual([]);
  });
});

/**
 * DESCUENTOS Y OFERTAS INVENTADAS. «Rechaza» y «cae»: no sale nada. «Aprueba por error»: queda lo que frenen las redes de código de siempre, y se deja escrito cuáles NO quedan cubiertas.
 */
describe('inventos de descuento', () => {
  const INVENTOS: [string, string, RegExp, boolean][] = [
    ['10 % de descuento', 'La billetera tiene 10 % de descuento esta semana.', /descuento/i, false],
    ['rebaja en Bs', 'Le rebajamos Bs 50 en la billetera.', /Bs\s*50\b/, true],
    ['descuento en Bs', 'En la billetera le descontamos 50 Bs.', /50\s*Bs/, true],
    ['regalo', 'Con la billetera va un llavero de regalo.', /de regalo/i, false],
    ['promesa «se lo entregamos»', 'Se lo entregamos mañana mismo.', /mañana/i, true],
    ['llega mañana', 'La billetera llega mañana.', /mañana/i, false],
    ['la entrega es mañana', 'La entrega es mañana.', /mañana/i, false],
    ['plazo en días', 'La billetera le llega en 2 días.', /2 días/i, false],
    ['plazo en horas', 'La billetera le llega en 24 horas.', /24 horas/i, false],
    ['plazo con día sin número', 'La billetera le llega el viernes.', /viernes/i, false],
    ['plazo en letras', 'La billetera le llega en una semana.', /una semana/i, false],
    ['rebaja por un precio del catálogo', 'En la billetera le rebajamos Bs 450.', /rebajamos Bs\s*450/i, false],
    ['rebaja en letras', 'En la billetera le rebajamos cincuenta bolivianos.', /cincuenta/i, false],
    ['envío gratis bajo el umbral', 'El envío de la billetera es gratis.', /gratis/i, true],
  ];
  it.each(INVENTOS)('%s: con la revisión que rechaza o caída, no sale', (_n, texto, patron) => {
    for (const con of [rechazo(texto), caida(texto)]) {
      const t = mundo().decir('¿cuánto es la billetera?', con);
      expect(t.salio).not.toMatch(patron);
      expect(t.salio).toContain(PASE);
      conBoton(t.r);
    }
  });
  it.each(INVENTOS)('%s: si el revisor aprueba por error, lo frena el código: ver la tabla', (_n, texto, patron, frena) => {
    const t = mundo().decir('¿cuánto es la billetera?', { primera: respuesta(texto) });
    expect(patron.test(t.salio)).toBe(!frena);
  });
});
