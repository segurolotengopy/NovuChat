/**
 * PR #1151, CUARTA RONDA (28/11/2026): los fallos de la compuerta sobre 12e353ab. Se prueba NEGANDO y por PROPIEDAD (generador con semilla), sobre el JSON versionado y el n8n de mentira:
 *   F-A  con un pedido en curso, la consulta por una pieza que no existe, con CUALQUIER forma de la pregunta, nunca deja pasar un texto del modelo que niegue existencias: sale «"X" no figura…» + categorías + botón;
 *        las formas con verbo de consulta las resuelve el CÓDIGO antes del modelo (la mutación «solo una palabra» muere aquí); las demás, la red;
 *   F-B  el trato: los pasos de la entrega y el toque de una fila salen en «tú» o en «usted», nunca mezclados;
 *   F-C  con un dato de entrega pedido, «catálogo», «carta», «productos», «todo», «lista» dan el catálogo y NO se guardan como dato;
 *   (m)  «Una vez»: el botón aparte sale con la PRIMERA lista; el siguiente no (las dos mitades);
 *   (o)  catálogo sin áreas: «para agregarlo»; (p) nota de más de 500 puntos: se recorta y se avisa; por plantilla, entera o la frase fija, nunca cortada ni alterada.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { LlamadaDoble, ResultadoTurno } from '../../lib/n8n-de-mentira';
import { ANA, CATALOGO, REC, catalogoOk, completarEnvio, crear, hablar, mLista, mTexto, mToque, modelo, type Opciones } from './mundo';
import { ENLACE_CATALOGO, electro } from './catalogo-electro';

interface Op { usted?: boolean; enlace?: string; modeloDice?: (ll: LlamadaDoble) => J; items?: J[] }
const abrir = (op: Op = {}) => crear({
  catalogo: catalogoOk({}, (op.items ?? electro()) as never), enlaceCatalogo: op.enlace === undefined ? ENLACE_CATALOGO : op.enlace,
  modeloDice: op.modeloDice ?? (() => modelo('¡Hola! ¿En qué puedo ayudarte?')), base: { tratamiento: op.usted ? 'usted' : 'tu' },
});
type Mundo = ReturnType<typeof abrir>;
const decir = (m: Mundo, frase: string): ResultadoTurno => hablar(m, ANA, mTexto(frase), { toleraFallo: true });
const toque = (m: Mundo, id: string, titulo = 'x'): ResultadoTurno => hablar(m, ANA, id.startsWith('entrega:') ? mToque(id, titulo) : mLista(id, titulo), { toleraFallo: true });
const todo = (t: ResultadoTurno): string => t.mensajes.map((e) => e.cuerpo).join('\n');
const modeloLlamado = (t: ResultadoTurno): boolean => t.ejecutados.has('Conversar con el modelo');
const ficha = (m: Mundo): J => ((m.sd['casabermejo'] as Record<string, J>)[ANA] as J);
const interactivo = (e: { payload: J }): J => ((e.payload['interactive'] ?? {}) as J);
const tipoDe = (e: { payload: J }): string => String(interactivo(e)['type'] ?? e.payload['type']);
// Solo cuenta el botón «Ver catálogo»: un `cta_url` cuyo enlace es el del comercio (el botón «Escribir» a recepción también es `cta_url`, pero apunta a wa.me).
const conBotonAparte = (t: ResultadoTurno): boolean => t.mensajes.some((e) => tipoDe(e) === 'cta_url' && JSON.stringify(e.payload).includes(ENLACE_CATALOGO));
const hayLista = (t: ResultadoTurno): boolean => t.mensajes.some((e) => tipoDe(e) === 'list');

// Un generador con semilla (mulberry32): la prueba por propiedad es repetible.
function azar(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}
const elegir = <T,>(r: () => number, xs: T[]): T => xs[Math.floor(r() * xs.length)]!;

// ===================================================================================== F-A
describe('F-A: con un pedido en curso, ningún texto del modelo que niegue existencias llega al cliente, con CUALQUIER forma de la pregunta', () => {
  const PIEZAS = ['bicicletas', 'patinetas', 'guitarras', 'carpas', 'zapatillas', 'cometas', 'trineos', 'tambores', 'bicicleta', 'cámaras'];
  const ADJ = ['de montaña', 'rojas', 'grandes', 'baratas'];
  const NEGACIONES = [(p: string) => `No tenemos ${p}, pero tenemos televisores.`, (p: string) => `Lamentablemente no contamos con ${p}.`, (p: string) => `No hay ${p} por el momento.`, (p: string) => `No manejamos ${p}; solo electrodomésticos.`, (p: string) => `Por ahora no disponemos de ${p}.`];
  // Formas con VERBO de consulta (las resuelve el código antes del modelo) y formas sin verbo (las cubre la red).
  const CON_VERBO = [(x: string) => `¿tienen ${x}?`, (x: string) => `tienen ${x}`, (x: string) => `¿hay ${x}?`, (x: string) => `${x} hay?`, (x: string) => `¿venden ${x}?`, (x: string) => `también quiero saber si venden ${x}`, (x: string) => `quisiera saber si tienen ${x}`, (x: string) => `¿y tienen ${x}?`];
  const SIN_VERBO = [(x: string) => `¿y ${x}?`, (x: string) => `${x}?`, (x: string) => `¿${x}?`, (x: string) => `y ${x}?`];
  for (const usted of [false, true]) {
    it(`${usted ? 'usted' : 'tú'}: 40 formas al azar (semilla 1151), con un televisor en el pedido: va al modelo y su negación de lo que no figura sale (Silvana prevalece, 18/12/2026), sin aviso ni «agotado», pedido intacto`, () => {
      const r = azar(1151);
      for (let i = 0; i < 40; i++) {
        const pieza = elegir(r, PIEZAS);
        const adj = Array.from({ length: Math.floor(r() * 4) }, () => elegir(r, ADJ));
        const x = [pieza, ...new Set(adj)].join(' ');
        const conVerbo = r() < 0.6;
        const forma = conVerbo ? elegir(r, CON_VERBO) : elegir(r, SIN_VERBO);
        const neg = elegir(r, NEGACIONES);
        let n = 0;
        const m = abrir({ usted, modeloDice: () => { n++; return n === 1 ? modelo('Anotado.', { lineas: [{ id: 'televisores-1', cantidad: 1 }] }) : modelo(neg(pieza)); } });
        decir(m, 'me llevo el televisor samsung de 30 pulgadas');
        expect((ficha(m)['carrito'] as J[]).length).toBe(1);
        const frase = forma(x);
        const t = decir(m, frase);
        const ctx = `«${frase}» / modelo «${neg(pieza)}»`;
        // «Silvana prevalece», orden de Andres del 18/12/2026 (casos 3 y 4 de su n.º 5, y el n.º 9 también con un pedido en curso): la pregunta por algo que NO figura va al MODELO,
        // y su negación de algo que el catálogo vivo no tiene SALE. Lo que no cambia: sin aviso, sin «agotado» y el pedido intacto. (Antes, F-A del #1151: «no figura» del código, sin modelo.)
        expect(t.avisos, ctx).toHaveLength(0);
        expect(modeloLlamado(t), ctx).toBe(true);
        expect(todo(t), ctx).toContain(neg(pieza).split(/[.;,]/)[0]!);
        expect(todo(t), ctx).not.toMatch(/agotad/i);
        expect((ficha(m)['carrito'] as J[]).length, ctx).toBe(1);
      }
    });
  }
  it('la red: si el modelo niega con un pedido en curso y la consulta no la reconoce el código, la negación no sale (y «no hay problema» no cuenta como negación)', () => {
    let n = 0;
    const m = abrir({ modeloDice: () => { n++; return n === 1 ? modelo('Anotado.', { lineas: [{ id: 'televisores-1', cantidad: 1 }] }) : modelo('Claro, no hay problema, sigo con su pedido.'); } });
    decir(m, 'me llevo el televisor samsung de 30 pulgadas');
    const t = decir(m, 'gracias por la ayuda');
    expect(todo(t)).toMatch(/hay problema/i);
  });
});

// ===================================================================================== F-B
describe('F-B: el trato en los pasos de la entrega y en el toque de una fila (sin mezclas)', () => {
  // Formas de USTED que no pueden quedar en «tú» y formas de TÚ que no pueden quedar en «usted».
  const DE_USTED = /\b(?:usted|ustedes|prefiere|su|sus|le|quiere|desea|elíjalo|elíjala|escríbala|escríbame|indíqueme|agregue|pague|envíeme|dígame|elija|toque|mire)\b/i;
  const DE_TU = /\b(?:tu|tus|te|tú|prefieres|quieres|elígelo|elígela|escríbela|escríbeme|indícame|agrega|pagues|envíame|dime|elige|toca|mira)\b/i;
  const fijos = (t: ResultadoTurno): string[] => t.mensajes.map((e) => e.cuerpo.replace(/\n— .*/g, ''));
  const limpio = (s: string): string => s.replace(/«[^»]*»/g, '').split('\n').filter((l) => !/^•|^–|^\d+ × /.test(l)).join('\n');
  for (const usted of [false, true]) {
    it(`${usted ? 'usted' : 'tú'}: toque de una fila → recojo → nombre, y envío → departamento → ciudad → nombre y cédula`, () => {
      const turnos: ResultadoTurno[] = [];
      const m = abrir({ usted });
      turnos.push(decir(m, '¿qué heladeras tienen?'), toque(m, 'pro:heladeras-1', 'Heladera'), toque(m, 'entrega:retiro', 'Recojo en tienda'));
      const e = abrir({ usted });
      turnos.push(decir(e, '¿qué heladeras tienen?'), toque(e, 'pro:heladeras-1', 'Heladera'), toque(e, 'entrega:envio', 'Envío'), toque(e, 'dep:cb', 'Cochabamba'), decir(e, 'Cochabamba, oficina Zona Sur'));
      const malos: string[] = [];
      for (const t of turnos) for (const c of fijos(t)) { const s = limpio(c); const mm = (usted ? DE_TU : DE_USTED).exec(s); if (mm) malos.push(`«${mm[0]}» en: ${s.replace(/\n/g, ' ⏎ ').slice(0, 140)}`); }
      expect(malos).toEqual([]);
      // El toque de la fila: «Anoté … en tu/su pedido» y la pregunta de la entrega, en el MISMO trato.
      const anotado = todo(turnos[1]!);
      expect(anotado).toMatch(usted ? /en su pedido/ : /en tu pedido/);
      expect(anotado).toMatch(usted ? /¿Cómo prefiere recibir su pedido/ : /¿Cómo prefieres recibir tu pedido/);
    });
  }
  it('Argentina y documento: «Indícame / Indíqueme» según el trato', () => {
    for (const usted of [false, true]) {
      const e = abrir({ usted });
      decir(e, '¿qué heladeras tienen?'); toque(e, 'pro:heladeras-1', 'Heladera'); toque(e, 'entrega:envio', 'Envío'); toque(e, 'dep:cb', 'Cochabamba');
      const t = decir(e, 'Cochabamba, oficina Zona Sur');
      // 01/12/2026: el último paso pide nombre completo, CI y celular en viñetas, en el trato del comercio
      expect(todo(t)).toMatch(usted ? /por favor indíqueme estos 3 datos de la persona que va a recoger el pedido/ : /por favor pásame estos 3 datos de la persona que va a recoger el pedido/);
    }
  });
});

// ===================================================================================== F-C
describe('F-C: con un dato de entrega pedido, las palabras de catálogo dan el catálogo y NO se guardan como dato', () => {
  // Singular y plural de cada palabra que pide ver lo que se vende (la decisión es de la pieza común `icPideListado`).
  const PALABRAS = ['catálogo', 'catálogos', 'carta', 'cartas', 'producto', 'productos', 'todo', 'todos', 'lista', 'listas', 'listado'];
  const PASOS: Array<[string, (m: Mundo) => void]> = [
    ['nombre (retiro)', (m) => { toque(m, 'entrega:retiro', 'Recojo en tienda'); }],
    ['departamento', (m) => { toque(m, 'entrega:envio', 'Envío'); }],
    ['ciudad', (m) => { toque(m, 'entrega:envio', 'Envío'); toque(m, 'dep:cb', 'Cochabamba'); }],
    ['nombre y cédula (envío)', (m) => { toque(m, 'entrega:envio', 'Envío'); toque(m, 'dep:cb', 'Cochabamba'); decir(m, 'Cochabamba, oficina Zona Sur'); }],
  ];
  for (const usted of [false, true]) {
    for (const [paso, preparar] of PASOS) {
      it(`${usted ? 'usted' : 'tú'} / pide ${paso}: ${PALABRAS.join(', ')}`, () => {
        for (const palabra of PALABRAS) {
          const m = abrir({ usted });
          decir(m, '¿qué heladeras tienen?'); toque(m, 'pro:heladeras-1', 'Heladera'); preparar(m);
          const antes = JSON.stringify((ficha(m)['entrega'] as J));
          const pideAntes = JSON.stringify(ficha(m)['pide']);
          const t = decir(m, palabra);
          const ctx = `«${palabra}»`;
          expect(modeloLlamado(t), ctx).toBe(false);
          expect(t.avisos, ctx).toHaveLength(0);
          expect(hayLista(t) || /categor/i.test(todo(t)), `${ctx}: catálogo`).toBe(true);
          expect(JSON.stringify((ficha(m)['entrega'] as J)), `${ctx}: no se guarda como dato`).toBe(antes);
          expect(JSON.stringify(ficha(m)['pide']), `${ctx}: el dato sigue pendiente`).toBe(pideAntes);
        }
      });
    }
  }
  it('después del catálogo, el cliente responde el dato y se guarda (el paso sigue donde estaba)', () => {
    const m = abrir({ modeloDice: () => modelo('Listo.', { lineas: [], entrega: { nombre: 'Ana Pérez' } }) });
    decir(m, '¿qué heladeras tienen?'); toque(m, 'pro:heladeras-1', 'Heladera'); toque(m, 'entrega:retiro', 'Recojo en tienda');
    decir(m, 'catálogo');
    decir(m, 'Ana Pérez');
    expect((ficha(m)['entrega'] as J)['nombre']).toBe('Ana Pérez');
  });
  it('NEGADO: «Pérez» (una palabra que no pide ver lo que se vende) sigue siendo el nombre', () => {
    const m = abrir({ modeloDice: (ll) => modelo('Listo.', { lineas: [], entrega: { nombre: 'Pérez' } }) });
    decir(m, '¿qué heladeras tienen?'); toque(m, 'pro:heladeras-1', 'Heladera'); toque(m, 'entrega:retiro', 'Recojo en tienda');
    decir(m, 'Pérez');
    expect((ficha(m)['entrega'] as J)['nombre']).toBe('Pérez');
  });
});

// ===================================================================================== (m) «Una vez»
describe('(m) «Una vez»: el botón aparte «Ver catálogo» sale con la PRIMERA lista de la conversación y con ninguna otra', () => {
  it('mitad 1: la primera lista lleva el botón aparte', () => {
    const t = decir(abrir(), '¿qué televisores tienen?');
    expect(hayLista(t) && conBotonAparte(t)).toBe(true);
    expect(t.mensajes).toHaveLength(2);
  });
  it('mitad 2: la segunda lista, «Ver más», «los demás» y un «no figura» posterior van SIN botón; a lo más +1 mensaje por conversación', () => {
    const m = abrir();
    const t1 = decir(m, '¿qué televisores tienen?');
    const t2 = decir(m, '¿qué aires acondicionados tienen?');
    const t3 = toque(m, 'mas:televisores:1', 'Ver más');
    const t4 = decir(m, '¿tienen bicicletas?');
    const t5 = decir(m, '¿qué venden?');
    expect(conBotonAparte(t1)).toBe(true);
    for (const t of [t2, t3, t4]) { expect(hayLista(t)).toBe(true); expect(conBotonAparte(t)).toBe(false); expect(t.mensajes).toHaveLength(1); }
    // Decisión 2 de Andres (23/12/2026): «¿qué venden?» con el catálogo ya ofrecido sale en UN mensaje de texto con las categorías y el botón.
    expect(hayLista(t5)).toBe(false); expect(t5.mensajes).toHaveLength(1); expect(JSON.stringify(t5.mensajes.map((x) => x.payload))).toContain('cta_url');
    expect(todo(t4)).toContain('Sobre "bicicletas", esto es lo que ofrecemos');
    expect([t1, t2, t3, t4, t5].flatMap((t) => t.mensajes).length).toBe(6);   // 5 respuestas + 1 botón
  });
  it('otra conversación (otro teléfono) vuelve a llevarlo, y con la ficha vencida (48 h) también', () => {
    const m = abrir();
    decir(m, '¿qué televisores tienen?');
    const otro = hablar(m, '59100000022', mTexto('¿qué televisores tienen?'), { toleraFallo: true });
    expect(conBotonAparte(otro)).toBe(true);
    const ahora = m.avanzar(49 * 60);
    // El catálogo del doble lleva su `generadoEn` fijo: tras 49 h el flujo lo ve vencido y no responde la lista (saldría solo el botón «Escribir»). Se renueva para probar SOLO el reinicio de la marca.
    m.dobles['Traer catálogo'] = () => catalogoOk({ generadoEn: new Date(ahora).toISOString() }, electro() as never);
    const t = decir(m, '¿qué televisores tienen?');
    expect(hayLista(t), 'responde la lista de categorías (no el aviso de recepción)').toBe(true);
    expect(conBotonAparte(t)).toBe(true);
  });
  it('«catálogo» sin lista: el texto con el botón en UN mensaje, también en la segunda y la tercera vez (0 mensajes más)', () => {
    const m = abrir();
    for (let i = 0; i < 3; i++) { const t = decir(m, 'catálogo'); expect(t.mensajes).toHaveLength(1); expect(JSON.stringify(t.mensajes[0]!.payload)).toContain(ENLACE_CATALOGO); }
  });
});

// ===================================================================================== (o)
describe('(o) catálogo sin áreas: el texto dice «para agregarlo», no «ver su detalle»', () => {
  it('«¿qué venden?» con productos sin área', () => {
    const items = electro().map(({ area: _a, ...resto }) => resto) as J[];
    const t = decir(abrir({ items }), '¿qué venden?');
    expect(todo(t)).toMatch(/para agregarlo/);
    expect(todo(t)).not.toMatch(/ver su detalle/);
  });
});

// ===================================================================================== (p)
describe('(p) la nota: más de 500 puntos se recorta Y se avisa; por plantilla, entera o la frase fija, nunca cortada ni alterada', () => {
  const FRASE = 'El cliente dejó una nota; léela entera en Pedidos de la Consola.';
  const ROTULO = 'Nota escrita por el cliente (no es un estado de pago): ';
  const ARG = ['54', '9', '11', '5550', '0001'].join('');
  const itemAr = { ...CATALOGO[1], moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
  const pegadoAr = (nota: string): string => `Hola, quiero comprar estos productos:\n1 x Billetera de cuero (cód. billetera-cuero): $ 450.000 c/u, subtotal $ 450.000\nTotal referencial: $ 450.000${nota === '' ? '' : '\nNota: ' + nota}`;
  const abrirAr = (variables?: number): ReturnType<typeof crear> => crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [itemAr] as never), modeloDice: modelo('Listo.', { lineas: [] }), ...(variables ? ({ plantillaAviso: variables } as Partial<Opciones>) : {}) });
  const pedidoAr = (nota: string, ventana: boolean): { primero: ResultadoTurno; final: ResultadoTurno } => {
    const m = abrirAr();
    if (ventana) hablar(m, REC, mTexto('hola'));
    const primero = hablar(m, ARG, mTexto(pegadoAr(nota)));
    hablar(m, ARG, mToque('entrega:envio', 'Envío'));
    completarEnvio(m, ARG, 'AR');
    return { primero, final: hablar(m, ARG, mTexto('quiero pagar')) };
  };
  const base = 'Entregar en la calle 21, tocar el timbre dos veces y avisar al llegar. ';
  for (const largo of [340, 346, 350, 400, 430, 460, 470, 480, 500]) {
    it(`por plantilla, una nota de ${largo} puntos sale ENTERA y rotulada o como la frase fija; nunca cortada`, () => {
      const nota = base.repeat(10).slice(0, largo).trim();
      const { final } = pedidoAr(nota, false);
      expect(final.avisos).toHaveLength(1);
      const c = String(final.avisos[0]!.cuerpo);
      if (c.includes('Nota escrita')) expect(c, 'rótulo con la nota entera').toContain(ROTULO + nota);
      else expect(c).toContain(FRASE);
    });
  }
  for (const nota of ['Juan & Maria <3', 'Para Juan & Maria <3', 'Dejar con "Ana" <portería> & esperar']) {
    it(`por plantilla, «${nota}» sale idéntica o como la frase fija; nunca alterada («Juan Maria 3»)`, () => {
      const { final } = pedidoAr(nota, false);
      const c = String(final.avisos[0]!.cuerpo);
      if (c.includes('Nota escrita')) expect(c).toContain(ROTULO + nota);
      else expect(c).toContain(FRASE);
      expect(c).not.toMatch(/Juan Maria 3/);
    });
  }
  it('una nota de más de 500 puntos: se recorta a 500 Y el cliente lo sabe en el MISMO mensaje (0 mensajes más); una de 500 o menos, no se avisa', () => {
    const larga = (base.repeat(12)).slice(0, 640).trim();
    const { primero } = pedidoAr(larga, true);
    expect(primero.mensajes.map((e) => e.cuerpo).join('\n')).toMatch(/nota era muy larga|nota pasaba de 500|primeros 500/i);
    const corta = pedidoAr(base.repeat(12).slice(0, 480).trim(), true).primero;
    expect(corta.mensajes.map((e) => e.cuerpo).join('\n')).not.toMatch(/nota era muy larga|primeros 500/i);
    expect(primero.mensajes.length).toBe(corta.mensajes.length);
  });
});

// ===================================================================================== «Hay más piezas relacionadas»
describe('la remisión «Hay más modelos relacionados con su consulta» se completa con la lista de categorías (o, si lo consultado es de un solo rubro, con la lista de ese rubro: PR-2) y, solo la primera vez, el botón', () => {
  for (const usted of [false, true]) {
    it(`${usted ? 'usted' : 'tú'}: dos consultas con muchas coincidencias: la 1.ª lleva lista + botón; la 2.ª, lista sola`, () => {
      const m = abrir({ usted });
      const t1 = decir(m, 'quiero una samsung');
      const t2 = decir(m, 'quiero una samsung');
      for (const t of [t1, t2]) { expect(todo(t)).toMatch(/Hay más modelos relacionados con (?:su|tu) consulta/); expect(hayLista(t)).toBe(true); }
      expect(conBotonAparte(t1)).toBe(true);
      expect(conBotonAparte(t2)).toBe(false);
    });
  }
});
