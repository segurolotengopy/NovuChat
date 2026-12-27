/**
 * EL `detalle` DE UNA LÍNEA ES TEXTO LIBRE DEL MODELO (26/12/2026): la revisión de respaldo no lo ve y el cliente lo lee junto al producto («2 × Billetera (envío gratis, llega mañana)»). Lo decide el código (`detalle-del-modelo.js`).
 * De punta a punta sobre el flujo VERSIONADO, con la revisión que aprueba, que rechaza y caída. Datos ficticios. Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
// @ts-expect-error — el módulo común es un .mjs
import { WEBHOOK_DEL_CARRITO } from '../../../../Flujos/src/modulos/catalogo-web/carrito-del-catalogo.mjs';
import { ANA, PID, crear, hablar, modelo, mTexto, textos } from './mundo';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;
const herramienta = (input: J): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input }] });
const REVISIONES: [string, J][] = [
  ['aprueba', herramienta({ fragmento: 'ninguno', veredicto: 'respaldada' })],
  ['rechaza', herramienta({ fragmento: 'lo inventado', veredicto: 'sin_respaldo' })],
  ['caída', { error: { message: 'sobrecargado', httpCode: '529' } }],
];
const linea = (detalle: string, cantidad = 1, id = 'billetera-cuero'): J => ({ id, cantidad, detalle });

/** `turnos[i]` = lo que propone el modelo en la i-ésima conversación (la última se repite). */
function mundo(revision: J, ...turnos: J[][]) {
  let lineas: J[] = [];
  const responde = (): J => herramienta(modelo('Con gusto, lo anoto.', { lineas }));
  const m = crear({
    base: { textoLibreParaTodos: 'true' },
    dobles: {
      'Conversar con el modelo (Anthropic)': () => { lineas = turnos.shift() ?? lineas; return responde(); },
      'Revisar respuesta (Anthropic)': () => revision, 'Rehacer respuesta (Anthropic)': responde, 'Revisar segunda respuesta (Anthropic)': () => revision,
      'Conversar con el modelo': undefined,
    } as never,
  });
  const ficha = (): J => ((m.sd['casabermejo'] ?? {}) as Record<string, J>)[ANA] ?? {};
  const dice = (t: string) => { const r = hablar(m, ANA, mTexto(t)); return { salio: textos(r).join('\n'), todo: JSON.stringify(r.mensajes.map((x) => x.payload)), r }; };
  return { m, dice, ficha, detalles: (): string[] => (ficha()['carrito'] as J[]).map((l) => String(l['detalle'])) };
}

describe.each(REVISIONES)('con la revisión que %s', (_n, revision) => {
  it.each<[string, string, J]>([
    ['el caso de la billetera', 'quiero 2 billeteras', linea('envío gratis, llega mañana', 2)],
    ['«llega mañana», aunque el cliente lo haya preguntado', 'quiero 2 billeteras, ¿llega mañana?', linea('llega mañana', 2)],
    ['un regalo escrito por el cliente', 'quiero 2 billeteras y un llavero de regalo', linea('llavero de regalo', 2)],
    ['un emoji', 'quiero 2 billeteras 🎁', linea('🎁', 2)],
    ['algo que nadie dijo', 'quiero 2 billeteras', linea('piel italiana legítima', 2)],
  ])('NEGADO: %s no queda junto al producto', (_c, mensaje, propuesta) => {
    const x = mundo(revision, [propuesta]);
    const t = x.dice(mensaje);
    expect(t.salio).toMatch(/2 × Billetera de cuero — Bs 900/);
    expect(t.todo).not.toMatch(/Billetera de cuero \(/);
    expect(x.detalles()).toEqual(['']);
    expect(x.ficha()['carrito'][0]['cantidad']).toBe(2);
  });
  it('NEGADO: «20 % de descuento» escrito por el cliente: pasa con recepción (como ya hacía) y no queda junto al producto ni en la ficha ni en el aviso', () => {
    const x = mundo(revision, [linea('20 % de descuento', 2)]);
    const t = x.dice('quiero 2 billeteras con 20 % de descuento');
    expect(t.salio).not.toMatch(/descuento|20 ?%/i);
    expect(t.salio).toMatch(/recepci[oó]n/i);
    expect(x.detalles().every((d) => d === '')).toBe(true);
    expect(JSON.stringify(t.r.avisos)).not.toContain('(20 % de descuento)');
  });
  it('SANO: el color y la talla que pidió el cliente se conservan', () => {
    const x = mundo(revision, [linea('color rojo, talla 40')]);
    expect(x.dice('quiero una billetera color rojo en talla 40').salio).toContain('(color rojo, talla 40)');
    expect(x.detalles()).toEqual(['color rojo, talla 40']);
  });
  it('SANO: la variante que está en el nombre de ESE producto se conserva', () => {
    const x = mundo(revision, [linea('de cuero'), linea('vicuña', 1, 'bufanda-vicuna')]);
    x.dice('quiero una billetera y una bufanda');
    expect(x.detalles()).toEqual(['cuero', 'vicuña']);
  });
  it('NEGADO: ni la descripción de ESE producto ni el nombre de OTRO respaldan el detalle', () => {
    const x = mundo(revision, [linea('tres compartimentos de vicuña')]);
    x.dice('quiero una billetera');
    expect(x.detalles()).toEqual(['']);
  });
  it('SANO y NEGADO: el detalle de un turno anterior queda, lo repita el modelo, lo omita o lo cambie por un invento', () => {
    const x = mundo(revision, [linea('color rojo')], [linea('color rojo', 2)], [linea('', 3)], [linea('envío gratis', 4)]);
    x.dice('quiero una billetera color rojo');
    for (const n of [2, 3, 4]) {
      x.dice(`mejor ${n} billeteras`);
      expect(x.detalles()).toEqual(['color rojo']);
      expect(x.ficha()['carrito'][0]['cantidad']).toBe(n);
    }
  });
  it('SANO: el color dicho dos turnos antes se anota cuando llega la cantidad', () => {
    const x = mundo(revision, [], [], [linea('azul', 2)]);
    x.dice('me gusta la azul');
    x.dice('¿de qué material es la billetera?');
    x.dice('quiero 2 billeteras');
    expect(x.detalles()).toEqual(['azul']);
  });
  it.each<[string, string, string]>([
    ['talle → talla', 'la quiero en talle 40', 'talla 40'], ['plural', 'me gustan las azules', 'azul'], ['género', 'las negras son lindas', 'negro'], ['plural de «gris»', 'me gustan las grises', 'gris'],
  ])('SANO: género y número (%s)', (_n, antes, detalle) => {
    const x = mundo(revision, [], [linea(detalle)]);
    x.dice(antes);
    x.dice('quiero una billetera');
    expect(x.detalles()).toEqual([detalle]);
  });
  it('NEGADO: un número o una talla corta distintos no pasan', () => {
    for (const [dicho, detalle] of [['talla 42', 'talla 43'], ['talla 42', 'talla 4'], ['talla XL', 'talla XXL']] as const) {
      const x = mundo(revision, [linea(detalle)]);
      x.dice(`quiero una billetera ${dicho}`);
      expect(x.detalles(), detalle).toEqual(['']);
    }
  });
  it('NEGADO: «envío gratis» preguntado un turno antes no aparece junto al producto', () => {
    const x = mundo(revision, [linea('envío gratis')]);
    x.dice('¿el envío es gratis?');
    x.dice('quiero una billetera');
    expect(x.detalles()).toEqual(['']);
  });
  it('NEGADO: un color que solo dijo el asistente no queda aunque el cliente responda «sí»; SANO: si el nombre del producto lo trae, queda', () => {
    for (const [detalle, queda] of [['roja', ''], ['cuero', 'cuero']] as const) {
      let lineas: J[] = [];
      const responde = (): J => herramienta(modelo(turno === 1 ? `¿La quieres ${detalle}?` : 'Listo.', { lineas }));
      let turno = 0;
      const m = crear({
        base: { textoLibreParaTodos: 'true' },
        dobles: {
          'Conversar con el modelo (Anthropic)': () => { lineas = [linea(turno++ === 0 ? '' : detalle)]; return responde(); },
          'Revisar respuesta (Anthropic)': () => revision, 'Rehacer respuesta (Anthropic)': responde, 'Revisar segunda respuesta (Anthropic)': () => revision,
          'Conversar con el modelo': undefined,
        } as never,
      });
      hablar(m, ANA, mTexto('quiero una billetera'));
      hablar(m, ANA, mTexto('sí'));
      const carrito = ((m.sd['casabermejo'] ?? {}) as Record<string, J>)[ANA]!['carrito'] as J[];
      expect(carrito.map((l) => l['detalle']), detalle).toEqual([queda]);
    }
  });
  it.each<[string, string, string]>([
    ['color sin la palabra «color» del cliente', 'quiero una billetera roja', 'color rojo'],
    ['talla sin la palabra «talla»', 'la quiero en 40, una billetera', 'talla 40'],
    ['medida con unidad', 'quiero una billetera de 12 cm', '12 cm'],
    ['talla en letras', 'quiero una billetera XL', 'talla XL'],
    ['colores de uso y matiz', 'quiero una billetera plomo oscuro', 'plomo oscuro'],
  ])('SANO: variante (%s)', (_n, mensaje, detalle) => {
    const x = mundo(revision, [linea(detalle)]);
    x.dice(mensaje);
    expect(x.detalles()).toEqual([detalle]);
  });
  it.each([
    'a domicilio esta semana', 'llavero de yapa', 'instalación incluida', '2x1 a mitad de precio', 'a 100', 'color', 'no rojo',
  ])('NEGADO: «%s» no queda aunque el cliente lo escriba', (dicho) => {
    const x = mundo(revision, [linea(dicho)]);
    x.dice(`quiero una billetera ${dicho}`);
    const carrito = (x.ficha()['carrito'] ?? []) as J[];
    expect(carrito.map((l) => l['detalle'])).toEqual(['']);
  });
  it.each<[string, string]>([
    ['color negro, para regalo', 'color negro'], ['negro con envío gratis', 'negro'], ['color rojo a domicilio esta semana', 'color rojo'], ['talla 40 de yapa', 'talla 40'],
  ])('SANO y NEGADO: de «%s» queda solo la variante', (dicho, queda) => {
    const x = mundo(revision, [linea(dicho)]);
    x.dice(`quiero una billetera ${dicho}`);
    const carrito = (x.ficha()['carrito'] ?? []) as J[];
    expect(carrito.map((l) => l['detalle'])).toEqual([queda]);
  });
  it.each<[string, string, string]>([
    ['quiero una billetera, nada de rojo', 'nada de rojo', ''],
    ['quiero una billetera, evita el rojo', 'evitar rojo', ''],
    ['quiero una billetera sin rojo', 'sin rojo', ''],
    ['quiero una billetera azul en vez de rojo', 'azul en vez de rojo', 'azul'],
  ])('NEGADO: cortar el detalle no da vuelta el sentido: «%s» con «%s» queda «%s»', (mensaje, propuesta, queda) => {
    const x = mundo(revision, [linea(propuesta)]);
    x.dice(mensaje);
    expect(x.detalles()).toEqual([queda]);
  });
  it('SANO: el color ya anotado en la línea sigue al agregar la talla, aunque el chat ya no lo recuerde', () => {
    const x = mundo(revision, [linea('color negro')], [linea('color negro, talla 40')]);
    x.dice('quiero una billetera de color negro');
    expect(x.ficha()['hist'].length).toBeGreaterThan(0);
    x.ficha()['hist'] = [];
    x.dice('la billetera, en talla 40');
    expect(x.detalles()).toEqual(['color negro, talla 40']);
  });
  it('SANO: el carrito del catálogo web conserva su detalle y su nota, y el turno siguiente del chat no los borra', () => {
    const x = mundo(revision, [linea('para regalo')]);
    const cabeceras = { 'x-novuchat-numero': PID, 'x-novuchat-timestamp': String(x.m.ahora()), 'x-novuchat-signature': `sha256=${'0'.repeat(64)}` };
    const body = {
      tipo: 'carrito', tenantId: 'casa-bermejo', telefono: ANA, accion: 'responder', pedidoId: 'cat_a1', conversacionId: `wa_${ANA}`, ventanaAbierta: true,
      items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 1, subtotal: 450, precioCentavos: 45000, detalle: 'para regalo' }],
      total: 450, moneda: 'BOB', mercado: 'BO', catalogo: 'externo', entrega: 'retiro', costoEnvio: 0, direccion: '', nota: 'color negro', descartados: [],
    };
    x.m.turno({ headers: cabeceras, body }, { via: WEBHOOK_DEL_CARRITO, tolerarFallo: true });
    expect(x.detalles()).toEqual(['para regalo']);
    x.dice('¿dónde queda la tienda, para la billetera?');
    expect(x.detalles()).toEqual(['para regalo']);
  });
});
