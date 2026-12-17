/**
 * Q'TACO, SEGUNDA RONDA DEL ESTÁNDAR (29/11/2026): lo que la compuerta independiente pidió corregir, con su negativo.
 *
 *   R2   un plato que SÍ está, mal escrito («orchata», «nachoz»), nunca da «no figura»: pregunta cuál (lista), no elige (pieza común `palabra-tolerante`, incluida, no copiada).
 *   R3   «menú» en un restaurante es la carta, nunca «"menú" no figura» (con y sin la respuesta por intención).
 *   (a)  la lista dice lo que hace el toque; con un resumen por confirmar el toque dice qué se agregó y el total nuevo.
 *   (b)  «productos de limpieza» no abre la carta.   F1  «la lista de precios» y «quiero ver todo» sí; «eso es todo», «lista para recoger» no.
 *   (c)  el texto del QR dice «Bs N».
 *   M5   la caducidad de 24 h de la marca del botón de la carta, con una prueba que MATA la mutación «sin caducidad» (la tapaba el bloque del servidor de 24 h).
 *
 * La paridad frase por frase con `main` (R1) está en `venta-minima-estandar-paridad.test.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ejecutar, type Flujo, type J } from './lib/flujo';
import type { Enviado, ResultadoTurno } from './lib/n8n-de-mentira';
import { boton, crear, estadoDe, idDeBoton, leer, panel, QTACO, texto, turno } from './lib/venta-minima-mundo';

const ENLACE = 'https://catalogo.ejemplo.test/c/q-taco';
const DIA = 24 * 60;
const CLIENTE = '59100000011';
const it_ = (id: string, nombre: string, precio: number, area: string): J => ({ id, nombre, precio, area, descripcion: `desc ${nombre}` });
const CARTA: J[] = [
  it_('nachos', 'Nachos Supremos', 58, 'Entradas'),
  it_('queso', 'Queso Fundido', 75, 'Entradas'),
  it_('birria3', 'Tacos de Birria (orden de 3)', 55, 'Birria'),
  it_('birria1', 'Taco de Birria (unidad)', 21, 'Birria'),
  it_('suiza', 'Enchiladas Suizas', 55, 'Platos fuertes'),
  it_('horchata', 'Horchata', 20, 'Bebidas'),
  it_('gaseosas', 'Gaseosas', 16, 'Bebidas'),
  it_('promo', 'Promo Dúo', 69, 'Promociones'),
];
const CON_NACHOS_DOBLES = [...CARTA, it_('nachos2', 'Nachos Dobles', 62, 'Entradas')];
const RL: J = {
  activo: true,
  acuse: '¡Gracias a ti! 🌮 Aquí estoy si necesitas algo más.',
  textoSeguimiento: 'El seguimiento del pedido lo hace directamente el local. Si quieres consultarlo, toca «Escribir al local».',
  textoRechazo: 'Eso no lo puedo responder por aquí.',
  textoHumor: 'Mejor te cuento qué te puedo ofrecer. ¿Qué te gustaría hacer?',
  textoQueja: 'Lamento que hayas tenido esa experiencia. Si quieres contárselo al local, toca «Escribir al local».',
};
const FLUJOS: Array<[string, Flujo]> = [['qtaco', QTACO], ['qtaco3727', leer('venta-minima.qtaco-3727.json')]];

function mundo(op: { flujo?: Flujo; carta?: J[]; rl?: boolean; panelExtra?: J } = {}) {
  return crear({}, op.flujo ?? QTACO, {}, {
    'Traer configuración': () => ({ statusCode: 200, body: { ...panel(), catalogo: op.carta ?? CARTA, catalogoWeb: { activo: true, enlace: ENLACE }, ...(op.rl ? { respuestaLibre: RL } : {}), ...(op.panelExtra ?? {}) } }),
  });
}
type Mundial = ReturnType<typeof mundo>;
const di = (w: Mundial, t: string): ResultadoTurno => turno(w, texto(t));
const mLista = (id: string): J => ({ type: 'interactive', interactive: { type: 'list_reply', list_reply: { id, title: 'x', description: '' } } });
const interactivo = (e: Enviado): J | undefined => (e.payload['type'] === 'interactive' ? (e.payload['interactive'] as J) : undefined);
const filasDe = (e: Enviado): J[] => ((interactivo(e)?.['action']?.sections ?? []) as J[]).flatMap((s) => (s['rows'] ?? []) as J[]);
const todo = (t: ResultadoTurno): string => t.mensajes.map((e) => e.cuerpo).join('\n');
const botones = (t: ResultadoTurno): number => t.mensajes.filter((e) => interactivo(e)?.['type'] === 'cta_url').length;
const extraccion = (producto: string, cantidad: number): J => ({ lineas: [{ producto, cantidad, forma: 'unidad', detalle: '' }], entrega: 'recojo', direccion: '', referencia: '', nombre: '', quiereHablar: false });

describe('R2: un plato que SÍ está, mal escrito, nunca da «no figura»', () => {
  for (const [nombre, flujo] of FLUJOS) {
    it(`${nombre}: «quiero una orchata» → «¿Te refieres a *Horchata*?» con la lista de un plato (un solo mensaje, sin modelo)`, () => {
      const w = mundo({ flujo });
      di(w, 'hola');
      const t = di(w, 'quiero una orchata');
      expect(todo(t)).not.toContain('lo que ofrecemos');
      expect(t.mensajes).toHaveLength(1);
      expect(t.llamadas.extraer).toHaveLength(0);
      expect(t.mensajes[0]!.cuerpo).toContain('¿Te refieres a *Horchata*?');
      expect(filasDe(t.mensajes[0]!).map((f) => f['id'])).toEqual(['pro:horchata']);
    });
  }
  it('«quiero unos nachoz» → Nachos Supremos; el toque lo suma al pedido (nada se suma solo)', () => {
    const w = mundo();
    di(w, 'hola');
    const t = di(w, 'quiero unos nachoz');
    expect(todo(t)).not.toContain('lo que ofrecemos');
    expect(filasDe(t.mensajes[0]!).map((f) => f['id'])).toEqual(['pro:nachos']);
    expect(estadoDe(w)['carrito'] ?? []).toEqual([]);
    const toque = turno(w, mLista('pro:nachos'));
    expect(toque.fallo).toBeNull();
    expect(todo(toque)).toContain('Nachos Supremos');
    expect((estadoDe(w)['carrito'] as unknown[]).length).toBe(1);
  });
  it('si la tolerante casa con MÁS de un plato, pregunta cuál (lista con los dos) y no elige', () => {
    const w = mundo({ carta: CON_NACHOS_DOBLES });
    di(w, 'hola');
    const t = di(w, 'quiero unos nachoz');
    expect(todo(t)).not.toContain('lo que ofrecemos');
    expect(filasDe(t.mensajes[0]!).map((f) => f['id'])).toEqual(['pro:nachos', 'pro:nachos2']);
    expect(t.mensajes[0]!.cuerpo).toContain('¿Cuál de estos quieres?');
    expect(estadoDe(w)['carrito'] ?? []).toEqual([]);
  });
  it('LA EXACTA MANDA: «nachos» no pasa por la tolerante; una pieza que no está («pizza») sigue diciendo «no figura»', () => {
    const w = mundo({ carta: CON_NACHOS_DOBLES });
    di(w, 'hola');
    expect(todo(di(w, 'quiero unos nachos'))).not.toContain('¿Cuál de estos');
    const otro = mundo();
    di(otro, 'hola');
    expect(todo(di(otro, 'quiero una pizza'))).toContain('Sobre "pizza", esto es lo que ofrecemos');
  });
  it('con la respuesta por intención activa (producción) lo toma el modelo, como en main: tampoco dice «no figura»', () => {
    const w = mundo({ rl: true });
    w.estado.extraccion = { intencion: 'otro' };
    di(w, 'hola');
    expect(todo(di(w, 'quiero una orchata'))).not.toContain('lo que ofrecemos');
  });
});

describe('R3: «menú» en un restaurante es la carta, NUNCA «"menú" no figura»', () => {
  for (const [nombre, flujo] of FLUJOS) {
    for (const rl of [false, true]) {
      for (const frase of ['¿tienen menú?', '¿hay menú?', '¿qué menú tienen?', 'tienen menu', 'menú', 'menu principal']) {
        it(`${nombre} · ${rl ? 'con' : 'sin'} respuestaLibre · «${frase}» → la carta`, () => {
          const w = mundo({ flujo, rl });
          w.estado.extraccion = { intencion: 'carta' };
          di(w, 'hola');
          const t = di(w, frase);
          expect(todo(t), frase).not.toContain('lo que ofrecemos');
          expect(todo(t), frase).toMatch(/carta/i);
        });
      }
    }
  }
});

describe('menores de la compuerta', () => {
  it('(a) la lista de una categoría dice lo que hace el toque («agregarlo a tu pedido»), nunca «ver su detalle»', () => {
    const w = mundo();
    di(w, 'hola');
    const t = di(w, '¿qué bebidas tienen?');
    expect(t.mensajes[0]!.cuerpo).toContain('Elige uno para agregarlo a tu pedido.');
    expect(todo(t)).not.toContain('ver su detalle');
  });
  it('(a) con un resumen por confirmar, el toque dice QUÉ se agregó y muestra el total nuevo (no cambia el pedido en silencio)', () => {
    const w = mundo();
    di(w, 'hola');
    w.estado.extraccion = extraccion('tacos de birria', 4);
    const antes = di(w, 'quiero 4 tacos de birria');
    expect(estadoDe(w)['paso']).toBe('pedido_confirmar');
    expect(todo(antes)).toContain('Bs 84');
    const t = turno(w, mLista('pro:horchata'));
    expect(t.fallo).toBeNull();
    expect(t.mensajes[0]!.cuerpo).toContain('Agregué 1 × Horchata a tu pedido.');
    expect(todo(t)).toContain('Bs 104');
  });
  it('(b) «productos de limpieza» NO abre la carta: «no figura» (sin la respuesta por intención) o el modelo (con ella); «productos» suelto, «de birria», «de la carta» y «de la casa» sí son la carta', () => {
    const w = mundo();
    di(w, 'hola');
    const t = di(w, 'productos de limpieza');
    expect(todo(t)).toContain('Sobre "limpieza", esto es lo que ofrecemos');
    expect(todo(t)).not.toContain('Toca «Ver la carta»');
    const rl = mundo({ rl: true });
    rl.estado.extraccion = { intencion: 'otro' };
    di(rl, 'hola');
    expect(di(rl, 'productos de limpieza').mensajes[0]!.cuerpo).toBe(RL['textoRechazo']);
    for (const frase of ['productos', 'productos de birria', 'productos de la carta', 'los productos de la casa']) {
      const v = mundo();
      di(v, 'hola');
      expect(todo(di(v, frase)), frase).not.toContain('lo que ofrecemos');
    }
    expect(todo(di(mundo(), 'productos'))).toContain('Toca «Ver la carta»');
  });
  it('F1: «la lista de precios» y «quiero ver todo» dan la carta; «eso es todo», y «lista para recoger» NO', () => {
    for (const frase of ['la lista de precios', 'me pasas la lista de precios por favor', 'quiero ver todo', 'quisiera ver toda la carta', 'a ver todo lo que tienen']) {
      const t = di(mundo(), frase);
      expect(t.llamadas.extraer, frase).toHaveLength(0);
      expect(todo(t), frase).toContain('Toca «Ver la carta»');
    }
    for (const frase of ['eso es todo', 'lista para recoger', 'ya estoy lista']) {
      expect(todo(di(mundo(), frase)), frase).not.toContain('Toca «Ver la carta»');
    }
  });
  it('F1: con un resumen por confirmar, «quiero ver todo» no cambia nada', () => {
    const w = mundo();
    di(w, 'hola');
    w.estado.extraccion = extraccion('tacos de birria', 4);
    di(w, 'quiero 4 tacos de birria');
    expect(todo(di(w, 'quiero ver todo'))).not.toContain('Toca «Ver la carta»');
    expect(estadoDe(w)['paso']).toBe('pedido_confirmar');
  });
  for (const [nombre, flujo] of FLUJOS) {
    it(`(c) ${nombre}: el texto del QR dice «Bs N» (F6); el monto del cobro (136) y el total no cambian`, () => {
      const w = mundo({ flujo });
      di(w, 'hola');
      w.estado.extraccion = { lineas: [{ producto: 'nachos supremos', cantidad: 2, forma: '', detalle: '' }, { producto: 'horchata', cantidad: 1, forma: '', detalle: '' }], entrega: 'recojo', direccion: '', referencia: '', nombre: '', quiereHablar: false };
      const resumen = di(w, 'quiero 2 nachos supremos y una horchata');
      const qr = turno(w, boton(idDeBoton(resumen, 'Confirmar pedido'), 'Confirmar pedido'));
      const pie = todo(qr);
      expect(pie).toContain('Total a pagar con este QR: Bs 136 (solo la comida)');
      expect(pie).not.toMatch(/\d Bs\b/);
      const abierto = qr.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado') ?? {};
      expect(abierto['monto']).toBe(136);
    });
  }
});

// ============================================================================================ la mutación «quitar la caducidad de 24 h»
const RAIZ_VM = fileURLToPath(new URL('../../Flujos/clientes/venta-minima/src', import.meta.url));
const COMUN_JS = readFileSync(join(RAIZ_VM, 'lib/comun.js'), 'utf8');
const SESION_JS = readFileSync(join(RAIZ_VM, '../../../src/core/sin-agente/sesion.js'), 'utf8');
type Fn = (...a: any[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const L = ejecutar(`${COMUN_JS}\n${SESION_JS}\nreturn [{ json: { vmCartaBotonVigente, vmLeerEstado, vmVenceEnMin } }];`, [{}], {}, {})[0] as unknown as { vmCartaBotonVigente: Fn; vmLeerEstado: Fn; vmVenceEnMin: Fn };
const MIN = 60_000;
const HORA = 60 * MIN;
const T0 = Date.UTC(2026, 9, 5, 14);

describe('CADUCIDAD de la marca del botón «Ver la carta» (24 h): la prueba que mata la mutación «sin caducidad»', () => {
  it('vmCartaBotonVigente: a 23 h 59 vigente; a 24 h 01 NO; sin marca o con un reloj anterior, no', () => {
    const v = L.vmCartaBotonVigente;
    expect(v(T0, T0 + 24 * HORA - MIN)).toBe(true);
    expect(v(T0, T0 + 24 * HORA + MIN)).toBe(false);
    expect(v(T0, T0 + 72 * HORA)).toBe(false);
    expect(v(0, T0)).toBe(false);
    expect(v(T0, T0 - 1)).toBe(false);
  });
  it('la marca SOBREVIVE al vencimiento del estado de 60 min (a 90 min y a 23 h 59) y se pierde a las 24 h 01', () => {
    const sd = { estados: { [CLIENTE]: { paso: 'menu', ultimoMensajeMs: T0, cartaBotonMs: T0 } } };
    const a = L.vmLeerEstado(sd, CLIENTE, T0 + 24 * HORA - MIN);
    expect(a.paso).toBe('inicio'); // el estado venció (60 min): empezó de nuevo…
    expect(a.cartaBotonMs).toBe(T0); // …pero la marca sigue
    expect(L.vmLeerEstado(sd, CLIENTE, T0 + 90 * MIN).cartaBotonMs).toBe(T0);
    expect(L.vmLeerEstado(sd, CLIENTE, T0 + 24 * HORA + MIN).cartaBotonMs).toBe(0);
  });
  it('vmVenceEnMin alarga el bloque por la marca (hasta lo que le queda) y, vencida la marca, no alarga', () => {
    expect(L.vmVenceEnMin({ estado: { paso: 'menu', cartaBotonMs: T0 }, pedidos: {} }, T0)).toBe(1440);
    expect(L.vmVenceEnMin({ estado: { paso: 'menu', cartaBotonMs: T0 }, pedidos: {} }, T0 + 23 * HORA)).toBe(60);
    expect(L.vmVenceEnMin({ estado: { paso: 'menu', cartaBotonMs: T0 }, pedidos: {} }, T0 + 25 * HORA)).toBe(60);
  });
  it('CON UN PEDIDO GUARDADO (el bloque del servidor dura 72 h): a ~23 h 58 NO vuelve el botón; pasadas las 24 h SÍ (la caducidad no la tapa el servidor)', () => {
    const w = mundo({ panelExtra: { cobro: { activo: false } } });
    expect(botones(di(w, 'hola'))).toBe(1);
    w.estado.extraccion = extraccion('nachos supremos', 1);
    const resumen = di(w, 'quiero 1 nachos supremos');
    const conf = turno(w, boton(idDeBoton(resumen, 'Confirmar pedido'), 'Confirmar pedido'));
    expect(conf.fallo).toBeNull();
    expect(Object.keys(w.sesion.estado(CLIENTE) as J).length).toBeGreaterThan(0);
    w.mundo.avanzar(DIA - 6); // ~23 h 58 desde que salió el botón (cada turno del mundo de mentira gasta un minuto)
    const dentro = di(w, 'hola');
    expect(botones(dentro), todo(dentro)).toBe(0);
    w.mundo.avanzar(10); // pasadas las 24 h
    const fuera = di(w, 'hola');
    expect(botones(fuera), todo(fuera)).toBe(1);
  });
});
