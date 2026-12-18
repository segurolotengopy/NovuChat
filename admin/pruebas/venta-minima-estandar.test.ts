/**
 * Q'TACO FRENTE AL ESTÁNDAR DEL ASISTENTE DE VENTA (decisiones de Andres, 28/11/2026): conversaciones COMPLETAS con el n8n de mentira sobre el JSON versionado.
 *
 *   F1  «productos», «todo», «lista» (solos, o como pregunta por la carta) → la carta, por código (`icIntencion`), sin llamar al modelo. «eso es todo» y «lista para recoger», NO.
 *   F2  Botón «Ver la carta» (cta_url del `catalogoWeb.enlace`) como SEGUNDO mensaje del saludo, UNA vez por conversación (marca `cartaBotonMs`, 24 h). +1 mensaje (0,0113 USD) como máximo por conversación.
 *   F3  Una pieza que no existe («quiero un televisor»): «Sobre "televisor", esto es lo que ofrecemos: estas son las categorías que tenemos.» + la lista de categorías; el botón solo si aún no salió. Nunca «no tenemos X».
 *   F4  Una categoría pedida («¿qué bebidas tienen?») → la lista interactiva de sus productos (9 filas + «Ver más»), el toque resuelto por código y el toque viejo con una respuesta clara; el texto con viñetas es su respaldo.
 *   F6  El precio visible al cliente: «Bs 116» (no «116 Bs»). El total del cobro y los datos internos no cambian.
 *
 * Cada punto con su negativo. La equivalencia con el flujo de ANTES (mismo total, mismas líneas, mismo número de mensajes salvo el +1 declarado) se prueba contra una conversación de venta completa
 * cuyo resultado se capturó corriendo el JSON de `main` (28/11/2026) en este mismo mundo (`ANTES`); con `VM_JSON_MAIN=<ruta al venta-minima.qtaco.json de main>` (y `VM_JSON_MAIN_3727=<ruta al venta-minima.qtaco-3727.json de main>`) se corren los DOS flujos en vivo y se comparan (`VM_GENERAR_ANTES=1` vuelve a escribir la captura).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Flujo, J } from './lib/flujo';
import type { Enviado, ResultadoTurno } from './lib/n8n-de-mentira';
import { boton, crear, estadoDe, idDeBoton, leer, panel, QTACO, REC, texto, turno } from './lib/venta-minima-mundo';

const ENLACE = 'https://catalogo.ejemplo.test/c/q-taco';
const DIA = 24 * 60;
const it_ = (id: string, nombre: string, precio: number, area: string): J => ({ id, nombre, precio, area, descripcion: `desc ${nombre}` });
const EXTRAS = Array.from({ length: 12 }, (_, i) => it_(`ex${String(i + 1).padStart(2, '0')}`, `Extra número ${i + 1}`, 5 + i, 'Extras'));
const CARTA: J[] = [
  it_('nachos', 'Nachos Supremos', 58, 'Entradas'),
  it_('queso', 'Queso Fundido', 75, 'Entradas'),
  it_('birria3', 'Tacos de Birria (orden de 3)', 55, 'Birria'),
  it_('birria1', 'Taco de Birria (unidad)', 21, 'Birria'),
  it_('suiza', 'Enchiladas Suizas', 55, 'Platos fuertes'),
  it_('horchata', 'Horchata', 20, 'Bebidas'),
  it_('gaseosas', 'Gaseosas', 16, 'Bebidas'),
  it_('promo', 'Promo Dúo', 69, 'Promociones'),
  ...EXTRAS,
];

function mundo(op: { enlace?: string | null; carta?: J[]; flujo?: Flujo; envios?: Parameters<typeof crear>[0]; panelExtra?: J; config?: J } = {}) {
  const enlace = op.enlace === undefined ? ENLACE : op.enlace;
  const cuerpo = (): J => ({ ...panel(), catalogo: op.carta ?? CARTA, ...(enlace ? { catalogoWeb: { activo: true, enlace } } : {}), ...(op.panelExtra ?? {}) });
  // El 3727 lleva el miniCRM: sus nodos de la planilla (Google Sheets) responden vacíos; el vivo no los tiene y los dobles sobran.
  const planilla = Object.fromEntries(['Buscar teléfono en planilla', 'Leer IDs de la planilla', 'Leer encabezados de la planilla', 'Agregar fila', 'Actualizar fila'].map((n) => [n, () => ({})]));
  return crear(op.envios ?? {}, op.flujo ?? QTACO, op.config ?? {}, { ...planilla, 'Traer configuración': () => ({ statusCode: 200, body: cuerpo() }) });
}
type Mundial = ReturnType<typeof mundo>;
const di = (w: Mundial, t: string): ResultadoTurno => turno(w, texto(t));
const mLista = (id: string): J => ({ type: 'interactive', interactive: { type: 'list_reply', list_reply: { id, title: 'x', description: '' } } });
const toca = (w: Mundial, id: string): ResultadoTurno => turno(w, mLista(id));
const interactivo = (e: Enviado): J | undefined => (e.payload['type'] === 'interactive' ? (e.payload['interactive'] as J) : undefined);
const esLista = (e: Enviado): boolean => interactivo(e)?.['type'] === 'list';
const esCta = (e: Enviado): boolean => interactivo(e)?.['type'] === 'cta_url';
const urlDe = (e: Enviado): string => String(interactivo(e)?.['action']?.parameters?.url ?? '');
const filasDe = (e: Enviado): J[] => ((interactivo(e)?.['action']?.sections ?? []) as J[]).flatMap((s) => (s['rows'] ?? []) as J[]);
const conBotonDeLaCarta = (t: ResultadoTurno): Enviado[] => t.mensajes.filter((e) => esCta(e) && urlDe(e) === ENLACE);
const textos = (t: ResultadoTurno): string => t.mensajes.map((e) => e.cuerpo).join('\n');
const sinModelo = (t: ResultadoTurno): void => { expect(t.llamadas.extraer).toHaveLength(0); expect(t.fallo).toBeNull(); };
const saludo = (e: Enviado | undefined): boolean => !!e && interactivo(e)?.['type'] === 'button' && /^¡Hola!|^¿Qué te gustaría hacer/.test(e.cuerpo.trim());

// ============================================================================================ F1
describe('F1: «productos», «todo», «lista» piden la carta, por código y sin modelo', () => {
  const PIDEN = ['productos', 'todo', 'lista', 'Todo', 'Lista', 'listado', 'la lista por favor', 'productos por favor', 'catálogo', 'carta'];
  for (const frase of PIDEN) {
    it(`«${frase}» → la carta con su botón (un solo mensaje), sin llamar al modelo`, () => {
      const w = mundo();
      const t = di(w, frase);
      sinModelo(t);
      expect(t.mensajes, textos(t)).toHaveLength(1);
      expect(conBotonDeLaCarta(t)).toHaveLength(1);
      expect(t.mensajes[0]!.cuerpo).toContain('Toca «Ver la carta»');
    });
  }
  it('sin enlace válido, la carta sale en texto (solo se ofrece lo que se cumple)', () => {
    for (const enlace of [null, 'http://catalogo.ejemplo.test/x', `https://wa.me/${REC}`]) {
      const t = di(mundo({ enlace }), 'productos');
      expect(textos(t), String(enlace)).toContain('Esta es nuestra carta');
      expect(conBotonDeLaCarta(t), String(enlace)).toHaveLength(0);
    }
  });
  const NO_PIDEN = ['eso es todo', 'lista para recoger', 'todo bien', 'ya estoy lista', 'gracias a todos', 'estamos listos', 'listo'];
  for (const frase of NO_PIDEN) {
    it(`NEGATIVO: «${frase}» NO es pedir la carta: sigue su camino de siempre (el saludo)`, () => {
      const t = di(mundo(), frase);
      expect(t.fallo).toBeNull();
      expect(textos(t), frase).not.toContain('Toca «Ver la carta»');
      expect(textos(t), frase).not.toContain('Esta es nuestra carta');
      expect(saludo(t.mensajes[0]), frase).toBe(true);
    });
  }
  it('NEGATIVO: «todo» o «lista» con el pedido ya en marcha (resumen por confirmar) no mandan la carta', () => {
    const w = mundo();
    di(w, 'hola');
    w.estado.extraccion = { lineas: [{ producto: 'tacos de birria', cantidad: 4, forma: 'unidad', detalle: '' }], entrega: 'recojo', direccion: '', referencia: '', nombre: '', quiereHablar: false };
    di(w, 'quiero 4 tacos de birria');
    expect(estadoDe(w)['paso']).toBe('pedido_confirmar');
    for (const frase of ['todo', 'lista']) {
      const t = di(w, frase);
      expect(textos(t), frase).not.toContain('Toca «Ver la carta»');
      expect(textos(t), frase).not.toContain('Esta es nuestra carta');
    }
  });
  it('NEGATIVO: un pedido que nombra la carta («quiero pedir de la carta») sigue siendo un pedido (llama al modelo)', () => {
    const t = di(mundo(), 'quiero pedir de la carta');
    expect(t.llamadas.extraer).toHaveLength(1);
  });
});

// ============================================================================================ F2
describe('F2: el botón «Ver la carta» sale como segundo mensaje del saludo, UNA vez por conversación', () => {
  it('la primera vez: el saludo y, aparte, el botón con el enlace del comercio; las siguientes en la misma conversación, solo el saludo', () => {
    const w = mundo();
    const uno = di(w, 'hola');
    expect(uno.mensajes).toHaveLength(2);
    expect(saludo(uno.mensajes[0])).toBe(true);
    expect(conBotonDeLaCarta(uno)).toHaveLength(1);
    expect(uno.mensajes[1]!.cuerpo).toBe('Mira toda la carta con fotos y precios.');
    expect(interactivo(uno.mensajes[1]!)?.['action']?.parameters?.display_text).toBe('Ver la carta');
    const dos = di(w, 'hola');
    expect(dos.mensajes).toHaveLength(1);
    expect(conBotonDeLaCarta(dos)).toHaveLength(0);
    expect(estadoDe(w)['cartaBotonMs']).toBeGreaterThan(0);
  });
  it('CADUCIDAD: la marca dura 24 h desde que salió el botón; pasadas, vuelve a salir (aunque el estado venza antes, a los 60 min)', () => {
    const w = mundo();
    expect(conBotonDeLaCarta(di(w, 'hola'))).toHaveLength(1);
    w.mundo.avanzar(90); // el estado de la conversación venció (60 min) pero la marca sigue vigente
    const dentro = di(w, 'hola');
    expect(saludo(dentro.mensajes[0]) && dentro.mensajes[0]!.cuerpo.startsWith('¡Hola! 👋 Gracias por escribir')).toBe(true); // saludo completo: el estado empezó de nuevo
    expect(dentro.mensajes).toHaveLength(1);
    w.mundo.avanzar(DIA - 90 + 5); // ya pasaron más de 24 h desde el botón
    const fuera = di(w, 'hola');
    expect(fuera.mensajes).toHaveLength(2);
    expect(conBotonDeLaCarta(fuera)).toHaveLength(1);
  });
  it('justo antes de las 24 h NO vuelve a salir (negativo del borde)', () => {
    const w = mundo();
    di(w, 'hola');
    w.mundo.avanzar(DIA - 10);
    expect(di(w, 'hola').mensajes).toHaveLength(1);
  });
  it('sin enlace válido nada cambia: el saludo sale solo, con o sin marca', () => {
    for (const enlace of [null, 'http://catalogo.ejemplo.test/x', `https://wa.me/${REC}`, 'https://localhost/x']) {
      const w = mundo({ enlace });
      const t = di(w, 'hola');
      expect(t.mensajes, String(enlace)).toHaveLength(1);
      expect(saludo(t.mensajes[0]), String(enlace)).toBe(true);
      expect(estadoDe(w)['cartaBotonMs'] ?? 0, String(enlace)).toBe(0);
    }
  });
  it('el botón que ya salió en la carta cuenta: tras «carta», el saludo no lo repite', () => {
    const w = mundo();
    expect(conBotonDeLaCarta(di(w, 'carta'))).toHaveLength(1);
    const t = di(w, 'hola');
    expect(t.mensajes).toHaveLength(1);
    expect(conBotonDeLaCarta(t)).toHaveLength(0);
  });
  it('COSTO: en una conversación larga el botón aparte sale UNA sola vez (+1 mensaje como máximo)', () => {
    const w = mundo();
    const guion = ['hola', '¿qué tienen?', '¿qué bebidas tienen?', 'quiero un televisor', '¿tienen televisores?', 'hola', 'hola'];
    const aparte = guion.map((g) => di(w, g)).flatMap((t) => t.mensajes.filter((e) => esCta(e) && e.cuerpo === 'Mira toda la carta con fotos y precios.'));
    expect(aparte).toHaveLength(1);
  });
});

// ============================================================================================ F3
describe('F3: una pieza que no existe → «no figura» + las categorías, nunca «no tenemos X»', () => {
  it('«quiero un televisor»: «Sobre "televisor", esto es lo que ofrecemos: estas son las categorías que tenemos.» con la lista de categorías y, la primera vez, el botón', () => {
    const w = mundo();
    const t = di(w, 'quiero un televisor');
    sinModelo(t);
    expect(t.mensajes).toHaveLength(2);
    expect(esLista(t.mensajes[0]!)).toBe(true);
    expect(t.mensajes[0]!.cuerpo).toBe('Sobre "televisor", esto es lo que ofrecemos: estas son las categorías que tenemos.');
    expect(filasDe(t.mensajes[0]!).map((f) => f['id'])).toEqual(['cat:entradas', 'cat:birria', 'cat:platos-fuertes', 'cat:bebidas', 'cat:promociones', 'cat:extras']);
    expect(conBotonDeLaCarta(t)).toHaveLength(1);
    expect(textos(t)).not.toMatch(/no tenemos|no encuentro/i);
  });
  it('si el botón ya salió en la conversación: «no figura» + categorías, SIN el botón', () => {
    const w = mundo();
    di(w, 'hola');
    const t = di(w, 'quiero un televisor');
    expect(t.mensajes).toHaveLength(1);
    expect(esLista(t.mensajes[0]!)).toBe(true);
    expect(conBotonDeLaCarta(t)).toHaveLength(0);
  });
  it('sin enlace, la misma respuesta sin botón (un solo mensaje)', () => {
    const t = di(mundo({ enlace: null }), 'quiero un televisor');
    expect(t.mensajes).toHaveLength(1);
    expect(t.mensajes[0]!.cuerpo).toContain('Sobre "televisor", esto es lo que ofrecemos');
  });
  it('por el camino del modelo (con un pedido en marcha) dice lo mismo: el producto que extrajo y no está en la carta no figura', () => {
    const w = mundo();
    di(w, 'hola');
    di(w, 'carta');
    w.estado.extraccion = { lineas: [{ producto: 'pizza hawaiana', cantidad: 1, forma: '', detalle: '' }], entrega: 'recojo', direccion: '', referencia: '', nombre: '', quiereHablar: false };
    const t = di(w, 'una pizza hawaiana');
    expect(t.llamadas.extraer).toHaveLength(1);
    expect(t.mensajes[0]!.cuerpo).toBe('Sobre "pizza hawaiana", esto es lo que ofrecemos: estas son las categorías que tenemos.');
    expect(esLista(t.mensajes[0]!)).toBe(true);
    expect(textos(t)).not.toMatch(/no tenemos/i);
  });
  it('NEGATIVO: lo que sí está en la carta, una ayuda o lo que el negocio excluye NO se dice que «no figura»', () => {
    for (const frase of ['quiero un taco', 'quiero una horchata', 'quiero unos nachos', 'quiero una ayuda', 'quiero un pedido', 'quiero un descuento', 'quiero algo']) {
      const t = di(mundo(), frase);
      expect(textos(t), frase).not.toContain('lo que ofrecemos');
    }
  });
  it('NEGATIVO: lo que el negocio EXCLUYE a propósito (palabras o áreas excluidas) no se dice que «no figura»: conserva su camino de siempre', () => {
    const config = { areasExcluidas: 'cocteleria,cervezas', palabrasExcluidas: 'helado,cerveza,michelada' };
    for (const frase of ['quiero un helado', 'quiero una cerveza', '¿tienen helados?']) expect(textos(di(mundo({ config }), frase)), frase).not.toContain('lo que ofrecemos');
    // POSITIVO del mismo mundo: lo que no está excluido ni en la carta sí figura como ausente.
    expect(textos(di(mundo({ config }), 'quiero un televisor'))).toContain('lo que ofrecemos');
  });
  it('NEGATIVO: «¿tienen tacos?» (hay Tacos de Birria) no dice «no figura»; «¿tienen delivery?» tampoco (es un servicio)', () => {
    for (const frase of ['¿tienen tacos?', '¿tienen delivery?', '¿tienen mesas?', '¿tienen reservas?']) expect(textos(di(mundo(), frase)), frase).not.toContain('lo que ofrecemos');
  });
});

// ============================================================================================ F4
describe('F4: una categoría pedida sale completa (lista interactiva; viñetas de respaldo), con el toque resuelto por código', () => {
  it('«¿qué bebidas tienen?» → la lista de sus productos (id `pro:`, precio «Bs N») y el botón la primera vez', () => {
    const w = mundo();
    const t = di(w, '¿qué bebidas tienen?');
    sinModelo(t);
    expect(esLista(t.mensajes[0]!)).toBe(true);
    expect(filasDe(t.mensajes[0]!).map((f) => [f['id'], f['title'], f['description']])).toEqual([['pro:horchata', 'Horchata', 'Bs 20'], ['pro:gaseosas', 'Gaseosas', 'Bs 16']]);
    expect(conBotonDeLaCarta(t)).toHaveLength(1);
    expect(t.mensajes).toHaveLength(2);
    const otra = di(w, '¿qué birria tienen?');
    expect(otra.mensajes).toHaveLength(1);
    expect(filasDe(otra.mensajes[0]!).map((f) => f['id'])).toEqual(['pro:birria3', 'pro:birria1']);
  });
  it('el respaldo (si Meta rechaza la lista) trae una viñeta «• nombre — Bs N» por línea, la categoría entera', () => {
    const w = mundo({ envios: { 'Enviar a WhatsApp': 'error explícito (media ID vencido)' } });
    const t = di(w, '¿qué bebidas tienen?');
    const respaldo = t.mensajes.find((e) => e.respaldo);
    expect(respaldo, textos(t)).toBeDefined();
    expect(respaldo!.cuerpo.split('\n').filter((l) => l.startsWith('•'))).toEqual(['• Horchata — Bs 20', '• Gaseosas — Bs 16']);
  });
  it('varias categorías a la vez: TODAS, completas, en un texto con una viñeta por producto (y el botón en el mismo mensaje)', () => {
    const t = di(mundo(), '¿qué bebidas y qué birria tienen?');
    sinModelo(t);
    const lineas = textos(t).split('\n').filter((l) => l.startsWith('•'));
    expect(lineas).toEqual(['• Tacos de Birria (orden de 3) — Bs 55', '• Taco de Birria (unidad) — Bs 21', '• Horchata — Bs 20', '• Gaseosas — Bs 16']);
    expect(t.mensajes).toHaveLength(1);
    expect(conBotonDeLaCarta(t)).toHaveLength(1);
  });
  it('una categoría de más de 10 productos: 9 filas y «Ver más»; el toque de «Ver más» da el resto (sin «Ver más»); elegir un producto lo suma al pedido', () => {
    const w = mundo();
    const t = di(w, '¿qué extras tienen?');
    const filas = filasDe(t.mensajes[0]!);
    expect(filas).toHaveLength(10);
    expect(filas[9]!['id']).toBe('mas:extras:1');
    const mas = toca(w, 'mas:extras:1');
    sinModelo(mas);
    expect(filasDe(mas.mensajes[0]!).map((f) => f['id'])).toEqual(['pro:ex10', 'pro:ex11', 'pro:ex12']);
    const elige = toca(w, 'pro:ex11');
    sinModelo(elige);
    expect((estadoDe(w)['carrito'] as J[]).map((l) => [l['nombre'], l['cantidad'], l['precio']])).toEqual([['Extra número 11', 1, 15]]);
    expect(elige.mensajes[0]!.cuerpo).toContain('¿Es para delivery o para recoger en el local?'); // el pedido sigue su camino de siempre
  });
  it('el toque de una categoría de la lista de categorías da sus productos, sin modelo', () => {
    const w = mundo();
    const lista = di(w, '¿qué tienen?');
    expect(esLista(lista.mensajes[0]!)).toBe(true);
    expect(lista.mensajes[0]!.cuerpo).toBe('Tenemos productos en 6 categorías. Elige una para ver qué hay.');
    const t = toca(w, 'cat:bebidas');
    sinModelo(t);
    expect(filasDe(t.mensajes[0]!).map((f) => f['id'])).toEqual(['pro:horchata', 'pro:gaseosas']);
  });
  it('un toque viejo (producto, categoría o página que ya no existen) recibe una respuesta clara, sin modelo y sin romper', () => {
    for (const id of ['pro:ya-no-existe', 'cat:ya-no-existe', 'mas:cats:99', 'mas:extras:77', 'pro:']) {
      const t = toca(mundo(), id);
      sinModelo(t);
      expect(t.mensajes.length, id).toBeGreaterThan(0);
      expect(textos(t), id).toContain('Esa opción ya no está vigente');
    }
  });
  it('un toque de la lista con un comprobante esperándose no mueve el cobro (se muestra el recordatorio)', () => {
    const w = mundo();
    di(w, 'hola');
    w.estado.extraccion = { lineas: [{ producto: 'tacos de birria', cantidad: 4, forma: 'unidad', detalle: '' }], entrega: 'recojo', direccion: '', referencia: '', nombre: '', quiereHablar: false };
    const resumen = di(w, 'quiero 4 tacos de birria');
    turno(w, boton(idDeBoton(resumen, 'Confirmar pedido'), 'Confirmar pedido'));
    expect(estadoDe(w)['paso']).toBe('esperando_comprobante');
    const carritoAntes = JSON.stringify(estadoDe(w)['carrito']);
    const t = toca(w, 'pro:horchata');
    expect(t.fallo).toBeNull();
    expect(estadoDe(w)['paso']).toBe('esperando_comprobante');
    expect(JSON.stringify(estadoDe(w)['carrito'])).toBe(carritoAntes);
  });
  it('NEGATIVO: un pedido que nombra una categoría («quiero 2 bebidas», «quiero tacos de birria, ¿qué tienen de postre?») sigue su camino (el modelo)', () => {
    const w = mundo();
    di(w, 'hola');
    turno(w, boton('m|pedido', 'Hacer un pedido'));
    w.estado.extraccion = { lineas: [{ producto: 'tacos de birria', cantidad: 1, forma: 'unidad', detalle: '' }], entrega: 'recojo', direccion: '', referencia: '', nombre: '', quiereHablar: false };
    const t = di(w, 'quiero tacos de birria, ¿qué tienen de postre?');
    expect(t.llamadas.extraer).toHaveLength(1);
    expect(t.mensajes.some(esLista)).toBe(false);
    // …y sin la carta en juego, «quiero 2 bebidas» también es un pedido (el modelo), no la lista de bebidas.
    const w2 = mundo();
    w2.estado.extraccion = { lineas: [{ producto: 'horchata', cantidad: 2, forma: '', detalle: '' }], entrega: 'recojo', direccion: '', referencia: '', nombre: '', quiereHablar: false };
    const dos = di(w2, 'quiero 2 horchatas');
    expect(dos.llamadas.extraer).toHaveLength(1);
    expect(dos.mensajes.some(esLista)).toBe(false);
  });
});

// ============================================================================================ carta, no catálogo
describe('«carta» es el término de Q\'Taco: ninguna respuesta de las piezas comunes dice «catálogo»', () => {
  it('lista, aviso de «no figura», viñetas, remisión y botón dicen «carta»', () => {
    const w = mundo();
    const todo = ['hola', '¿qué tienen?', '¿qué bebidas tienen?', '¿qué bebidas y qué birria tienen?', 'quiero un televisor', 'productos'].map((g) => di(w, g))
      .concat([toca(w, 'cat:bebidas'), toca(w, 'pro:ya-no-existe')]);
    // Lo que LEE el cliente (cuerpo, botones, títulos y filas); la dirección del enlace del comercio (`catalogo.ejemplo.test`) es un dato, no una palabra.
    const visible = (e: Enviado): string => [e.cuerpo, String(interactivo(e)?.['action']?.parameters?.display_text ?? ''), String(interactivo(e)?.['action']?.button ?? ''),
      ...((interactivo(e)?.['action']?.sections ?? []) as J[]).flatMap((x) => [String(x['title']), ...((x['rows'] ?? []) as J[]).flatMap((f) => [String(f['title']), String(f['description'])])])].join('\n');
    for (const t of todo) for (const e of t.mensajes) expect(visible(e)).not.toMatch(/cat[aá]logo/i);
  });
});

// ============================================================================================ F6
describe('F6: el precio visible al cliente es «Bs N»; el total del cobro y los datos internos no cambian', () => {
  it('el resumen: «• 2 × Nachos Supremos: Bs 116» y «Total de la comida: Bs 116.» (nunca «116 Bs»); el cobro abre con monto 116 y las líneas de siempre', () => {
    const w = mundo();
    di(w, 'hola');
    w.estado.extraccion = { lineas: [{ producto: 'nachos supremos', cantidad: 2, forma: '', detalle: '' }], entrega: 'recojo', direccion: '', referencia: '', nombre: '', quiereHablar: false };
    const resumen = di(w, 'quiero 2 nachos supremos');
    expect(resumen.mensajes[0]!.cuerpo).toContain('• 2 × Nachos Supremos: Bs 116');
    expect(resumen.mensajes[0]!.cuerpo).toContain('Total de la comida: Bs 116.');
    expect(textos(resumen)).not.toMatch(/\d Bs\b/);
    const qr = turno(w, boton(idDeBoton(resumen, 'Confirmar pedido'), 'Confirmar pedido'));
    const abierto = qr.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado');
    expect(abierto?.['monto']).toBe(116);
    expect(JSON.stringify(abierto?.['lineas'])).toContain('nachos');
    expect((estadoDe(w)['pedido'] as J)['total']).toBe(116);
  });
  it('la carta en texto (sin enlace) y la pregunta «orden o sueltos» también lo dicen «Bs N»', () => {
    const w = mundo({ enlace: null });
    const carta = di(w, 'carta');
    expect(carta.mensajes[0]!.cuerpo).toContain('• Nachos Supremos — Bs 58');
    expect(textos(carta)).not.toMatch(/\d Bs\b/);
  });
});

// ============================================================================================ el MISMO pedido de punta a punta
/** Una venta completa (saludo, carta, pedido, confirmación y QR) y lo que de ella importa: mensajes por turno, total, líneas y cobro. Los precios se normalizan a la forma de ANTES («N Bs»). */
function ventaCompleta(flujo: Flujo, enlace: string | null) {
  const w = mundo({ flujo, enlace });
  const normal = (s: string): string => s.replace(/\bBs (\d+(?:,\d+)?)/g, '$1 Bs');
  const turnos: Array<{ n: number; tipos: string[]; cuerpos: string[] }> = [];
  const anota = (t: ResultadoTurno): ResultadoTurno => { turnos.push({ n: t.mensajes.length, tipos: t.mensajes.map((e) => `${e.payload['type']}/${String(interactivo(e)?.['type'] ?? '')}`), cuerpos: t.mensajes.map((e) => normal(e.cuerpo)) }); return t; };
  anota(di(w, 'hola'));
  anota(di(w, 'carta'));
  w.estado.extraccion = { lineas: [{ producto: 'nachos supremos', cantidad: 2, forma: '', detalle: '' }, { producto: 'horchata', cantidad: 1, forma: '', detalle: '' }], entrega: 'recojo', direccion: '', referencia: '', nombre: '', quiereHablar: false };
  const resumen = anota(di(w, 'quiero 2 nachos supremos y una horchata'));
  const qr = anota(turno(w, boton(idDeBoton(resumen, 'Confirmar pedido'), 'Confirmar pedido')));
  const abierto = qr.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado') ?? {};
  const pedido = (estadoDe(w)['pedido'] ?? {}) as J;
  return { turnos, cobro: { monto: abierto['monto'], lineas: abierto['lineas'], referenciaConPedido: !!abierto['referencia'] }, total: pedido['total'], paso: estadoDe(w)['paso'] };
}
// Capturado corriendo el JSON de `main` (28/11/2026) en este mismo mundo, con y sin enlace del catálogo web. `VM_JSON_MAIN` lo vuelve a correr en vivo.
const ANTES = JSON.parse(readFileSync(new URL('./fixtures/venta-minima-qtaco-antes-del-estandar.json', import.meta.url), 'utf8')) as { conEnlace: ReturnType<typeof ventaCompleta>; sinEnlace: ReturnType<typeof ventaCompleta> };

describe('el mismo pedido de punta a punta da el MISMO total, las MISMAS líneas y el mismo número de mensajes (salvo el +1 declarado del botón del saludo)', () => {
  const AHORA_FLUJO = ventaCompleta(QTACO, ENLACE);
  const AHORA_SIN = ventaCompleta(QTACO, null);
  const ENVIVO = process.env['VM_JSON_MAIN'] ? (JSON.parse(readFileSync(process.env['VM_JSON_MAIN'], 'utf8')) as Flujo) : null;
  // Con `VM_GENERAR_ANTES=1` (y `VM_JSON_MAIN`) se vuelve a capturar el resultado del flujo de ANTES en el archivo que lee esta suite.
  if (ENVIVO && process.env['VM_GENERAR_ANTES'] === '1') {
    writeFileSync(new URL('./fixtures/venta-minima-qtaco-antes-del-estandar.json', import.meta.url), JSON.stringify({ conEnlace: ventaCompleta(ENVIVO, ENLACE), sinEnlace: ventaCompleta(ENVIVO, null) }, null, 2) + '\n');
  }

  it('con enlace: el primer turno tiene UN mensaje más (el botón); todos los demás, idénticos; mismo total, mismas líneas, mismo cobro', () => {
    const antes = ENVIVO ? ventaCompleta(ENVIVO, ENLACE) : ANTES.conEnlace;
    expect(AHORA_FLUJO.turnos[0]!.n).toBe(antes.turnos[0]!.n + 1);
    expect(AHORA_FLUJO.turnos[0]!.cuerpos[0]).toBe(antes.turnos[0]!.cuerpos[0]);
    expect(AHORA_FLUJO.turnos[0]!.cuerpos[1]).toBe('Mira toda la carta con fotos y precios.');
    expect(AHORA_FLUJO.turnos.slice(1)).toEqual(antes.turnos.slice(1));
    expect(AHORA_FLUJO.total).toBe(antes.total);
    expect(AHORA_FLUJO.cobro).toEqual(antes.cobro);
    expect(AHORA_FLUJO.paso).toBe(antes.paso);
    expect(AHORA_FLUJO.total).toBe(136); // 2 × 58 + 20
  });
  it('sin enlace: ningún turno cambia (0 mensajes de más)', () => {
    const antes = ENVIVO ? ventaCompleta(ENVIVO, null) : ANTES.sinEnlace;
    expect(AHORA_SIN.turnos).toEqual(antes.turnos);
    expect(AHORA_SIN.total).toBe(antes.total);
    expect(AHORA_SIN.cobro).toEqual(antes.cobro);
  });
  it('el 3727 (con el miniCRM) da lo mismo que el vivo: el mismo total, las mismas líneas y los mismos mensajes que el flujo de ANTES, salvo el +1 del botón', () => {
    const f3727 = leer('venta-minima.qtaco-3727.json');
    const antes = process.env['VM_JSON_MAIN_3727'] ? ventaCompleta(JSON.parse(readFileSync(process.env['VM_JSON_MAIN_3727'], 'utf8')) as Flujo, ENLACE) : ANTES.conEnlace;
    const ahora = ventaCompleta(f3727, ENLACE);
    expect(ahora.turnos[0]!.n).toBe(antes.turnos[0]!.n + 1);
    expect(ahora.turnos.slice(1)).toEqual(antes.turnos.slice(1));
    expect(ahora.total).toBe(antes.total);
    expect(ahora.cobro).toEqual(antes.cobro);
    const sin = ventaCompleta(f3727, null);
    expect(sin.turnos).toEqual(ANTES.sinEnlace.turnos);
  });
  it('el 3727 lleva EL MISMO «Decidir turno», «Plan del turno» y «Armar mensajes» que el vivo (lo probado aquí vale para los dos)', () => {
    const f3727 = leer('venta-minima.qtaco-3727.json');
    const codigo = (f: Flujo, n: string): string => String((f.nodes.find((x) => x.name === n)!.parameters as J)['jsCode']);
    for (const n of ['Decidir turno', 'Plan del turno', 'Armar mensajes']) expect(codigo(f3727, n), n).toBe(codigo(QTACO, n));
  });
});

// ============================================================================================ las piezas se INCLUYEN, nunca se copian
describe('las piezas comunes del catálogo se incluyen byte a byte (sin copiar ni editar)', () => {
  const RAIZ = new URL('../../Flujos/', import.meta.url);
  const pieza = (r: string): string => readFileSync(new URL(r, RAIZ), 'utf8').trimEnd();
  const codigo = (f: Flujo, n: string): string => String((f.nodes.find((x) => x.name === n)!.parameters as J)['jsCode']);
  it('«Decidir turno» y «Plan del turno» del 3727 y del vivo traen cada pieza entera, en su orden', () => {
    const piezas = ['src/core/sin-agente/mensajes.js', 'src/modulos/productos/lista-de-catalogo.js', 'src/modulos/productos/intencion-de-catalogo.js', 'src/modulos/catalogo-web/boton-del-catalogo.js'];
    for (const f of [QTACO, leer('venta-minima.qtaco-3727.json'), leer('venta-minima.prueba.json'), leer('venta-minima.ensayo-demo-a.json')]) {
      for (const n of ['Decidir turno', 'Plan del turno']) {
        const c = codigo(f, n);
        let desde = 0;
        for (const p of piezas) { const i = c.indexOf(pieza(p), desde); expect(i, `${n}: ${p}`).toBeGreaterThanOrEqual(0); desde = i + 1; }
      }
    }
  });
  it('los flujos de venta mínima no pasan el tope de nodos (3727: 86)', () => {
    expect(leer('venta-minima.qtaco-3727.json').nodes).toHaveLength(86);
    expect(QTACO.nodes).toHaveLength(78);
  });
});
