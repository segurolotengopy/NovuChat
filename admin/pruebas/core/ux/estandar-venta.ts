/**
 * ESTÁNDAR DEL ASISTENTE DE VENTA (27/11/2026, `NOVUCHAT_estandar-del-asistente-de-venta-v1-1_2026-11-27.md`): la conversación simulada, común a todos los flujos de venta.
 *
 * Corre el JSON de PRODUCCIÓN de cada flujo con el n8n de mentira (`lib/n8n-de-mentira`) y un MODELO SIMULADO (el nodo `Conversar con el modelo` es un doble
 * que dice lo que la prueba le manda decir, incluso lo que NO debe: «No encuentro eso en nuestro catálogo»). Lo que se mide es lo que el cliente RECIBE
 * (`Enviado`), nunca un regex sobre el prompt. Un flujo se conecta con un ADAPTADOR (su mundo de pruebas); un flujo de venta sin adaptador queda declarado en
 * `SIN_ADAPTADOR` con su porqué.
 *
 * Los nombres de comercio no entran al código común: los adaptadores reciben su mundo por ruta y lo importan como módulo de datos de prueba.
 */
import type { J } from '../../lib/flujo';
import type { Enviado, Mundo, ResultadoTurno } from '../../lib/n8n-de-mentira';
import * as bermejo from '../../tenants/casa-bermejo/mundo';
import { electro } from '../../tenants/casa-bermejo/catalogo-electro';
import * as walisuma from '../../tenants/walisuma/mundo';
import { adaptadorQtaco, adaptadorQtaco3727 } from '../../tenants/qtaco/adaptador-estandar';
import { flujosDeProduccion } from '../../lib/flujos-de-cliente';
import { leerFlujo } from '../../lib/flujo';
import { MOTIVO_LIENZO_DEMO_B, atiendeCliente, idDeFlujo } from '../migracion/comprobaciones';
import { parrafosLargos, problemasDeMensaje } from './catalogo';
import { renovarFlujo } from '../migracion/renovacion';
import { DADOS_DE_BAJA, type ExcepcionConVencimiento } from './piezas-de-catalogo';
import { problemasDeLimites } from './vigilante';

/**
 * Los flujos de venta (nombre del JSON), DESCUBIERTOS del registro de flujos de producción (`flujosDeProduccion`): los que atienden a un cliente y cobran
 * («Cotejar en el servidor»), menos los declarados como «no es de venta» y los dados de baja. Un flujo nuevo entra solo; nunca una lista escrita a mano.
 */
export function flujosDeVenta(): string[] {
  return flujosDeProduccion()
    .filter((r) => { const f = leerFlujo(r); return f.nodes.some((n) => n.name === 'Cotejar en el servidor') && atiendeCliente(f); })
    .map((r) => idDeFlujo(r).split('/').pop()!)
    .filter((n) => !(n in NO_SON_DE_VENTA) && !(n in DADOS_DE_BAJA))
    .sort();
}

/** Flujos de producción con cobro que NO son de venta de productos (agenda con seña): el estándar de venta no los cubre. */
export const NO_SON_DE_VENTA: Record<string, string> = {
  'bellido-agendamiento.json': 'Agenda con seña: no vende productos de un catálogo.',
  'demo-a-agendamiento.json': 'Agenda con seña: no vende productos de un catálogo.',
};

export const ENLACE = 'https://catalogo.ejemplo.test/c/abc123';
export const PATRON_ID = /^[a-z0-9:_-]{1,200}$/;

export interface Turno { dijo: string; mensajes: Enviado[]; modeloLlamado: boolean; fallo: string | null }
export interface Conversacion { turnos: Turno[] }

/** Un producto vigente del catálogo del mundo de pruebas (activo y con precio), con su categoría. */
export interface ProductoVigente { nombre: string; precio: number; categoria: string }

type DiceModelo = J | ((ll: unknown) => J) | undefined;

export interface Adaptador {
  /** Abre un mundo del flujo de producción con el enlace del catálogo (o sin él) y un modelo simulado que contesta `texto` en cada turno. */
  abrir(op: OpAbrir): { decir(msg: J): ResultadoTurno };
  mTexto(t: string): J;
  mLista(id: string, titulo: string): J;
  /** Una frase que pide una categoría de MÁS de 10 productos (el adaptador abre un catálogo con una así con `categoriaGrande`). Sin ella, el flujo no se mide en 3.1 con una categoría grande. */
  fraseCategoriaGrande?: string;
  /**
   * Punto 2.2 con los productos del PROPIO comercio: una frase que pide una categoría suya y su nombre tal como está en `catalogoVigente()`. La respuesta tiene que
   * traer TODOS los productos vigentes de esa categoría. Sin ella, 2.2 se mide con «¿qué accesorios tienen?» y las dos piezas de accesorios del mundo de prueba.
   */
  categoriaPropia?: { frase: string; categoria: string };
  /** El catálogo vigente del mundo (de sus datos de prueba, no del orden de ninguna lista del flujo). */
  catalogoVigente(): ProductoVigente[];
  /** El nombre del producto que `abrir({ conPedido: true })` deja en el pedido. */
  piezaEnPedido(): string;
}
export interface OpAbrir { enlace?: string; texto?: string; qrEnCurso?: boolean; categoriaGrande?: boolean; conPedido?: boolean }

type DatosDeMundo = typeof bermejo | typeof walisuma;
const PIEZA_EN_PEDIDO = { id: 'billetera-cuero', cantidad: 1 };

const desdeMundo = (m: DatosDeMundo, crear: (op: OpAbrir, dice: DiceModelo) => Mundo): Adaptador => ({
  abrir: (op) => {
    let dice: DiceModelo = op.texto === undefined ? undefined : m.modelo(op.texto);
    if (op.conPedido) {
      let n = 0;
      dice = () => (++n === 1 ? m.modelo('Con gusto, lo anoto.', { lineas: [PIEZA_EN_PEDIDO] }) : m.modelo(op.texto ?? 'Listo.'));
    }
    const mundo = crear(op, dice);
    if (op.conPedido) m.hablar(mundo, m.ANA, m.mTexto('quiero una billetera'), { toleraFallo: true });
    return { decir: (msg) => m.hablar(mundo, m.ANA, msg, { toleraFallo: true }) };
  },
  mTexto: m.mTexto,
  mLista: (id, titulo) => ({ type: 'interactive', interactive: { type: 'list_reply', list_reply: { id, title: titulo, description: '' } } }),
  catalogoVigente: () => (m.CATALOGO as J[])
    .filter((c) => c['activo'] === true && typeof c['precio'] === 'number')
    .map((c) => ({ nombre: String(c['nombre']), precio: c['precio'] as number, categoria: String(c['area']).split('·')[0]!.trim() })),
  piezaEnPedido: () => String((m.CATALOGO as J[]).find((c) => c['id'] === PIEZA_EN_PEDIDO.id)?.['nombre']),
});

/** Los adaptadores, por nombre de JSON. */
export const ADAPTADORES: Record<string, Adaptador> = {
  'casa-bermejo.json': { ...desdeMundo(bermejo, (op, dice) => bermejo.crear({
    enlaceCatalogo: op.enlace ?? '',
    panel: op.qrEnCurso ? bermejo.panelConQr(450) : undefined,
    catalogo: op.categoriaGrande ? bermejo.catalogoOk({}, electro()) : undefined,   // 23 televisores: más de 10 en una categoría
    modeloDice: dice as never,
  })), fraseCategoriaGrande: '¿qué televisores tienen y a qué precio?' },
  'walisuma.json': desdeMundo(walisuma, ({ enlace, qrEnCurso }, dice) => walisuma.crear({
    panel: enlace || qrEnCurso ? (qrEnCurso ? walisuma.panelConQr : (_m: number, x: J) => walisuma.panelOk(x))(450, enlace ? { catalogoWeb: { activo: true, enlace } } : {}) : undefined,
    modeloDice: dice as never,
  })),
  'venta-minima.qtaco.json': adaptadorQtaco,
  'venta-minima.qtaco-3727.json': adaptadorQtaco3727,
};

/**
 * Los flujos de venta sin conversación simulada común: se miden con su suite propia y quedan DECLARADOS aquí con su porqué y su vencimiento. Solo puede achicarse.
 * (El chat de captación no es un comercio con catálogo: no entra en `flujosDeVenta()`. Los rroca-*, que estaban en `DADOS_DE_BAJA`, se retiraron del repositorio el 29/11/2026.)
 */
export const SIN_ADAPTADOR: Record<string, ExcepcionConVencimiento> = {
  // EMPAREJADA con la del Demo B (B3a, decisión de la dueña del core, 29/11/2026): existe solo mientras exista la del Demo B.
  'ceami-demo.json': { ...renovarFlujo('ceami-demo.json'), motivo: MOTIVO_LIENZO_DEMO_B },
  'demo-b-venta-cobro.json': { ...renovarFlujo('demo-b-venta-cobro.json'), motivo: 'Su mundo de pruebas es el de venta-minima-flujo.test.ts (con sesión de mentira propia); aún no se envuelve en un adaptador común. Queda como excepción declarada, no fuera del estándar.' },
};

// ----------------------------------------------------------------------------- la conversación

const esLista = (e: Enviado): boolean => e.payload['type'] === 'interactive' && (e.payload['interactive'] as J | undefined)?.['type'] === 'list';
const filasDe = (e: Enviado): J[] => (((e.payload['interactive'] as J | undefined)?.['action'] as J | undefined)?.['sections'] as J[] | undefined)?.flatMap((s) => (s['rows'] as J[] | undefined) ?? []) ?? [];
// El enlace del dato del comercio, SIN el parámetro `pais=xx` que algunos flujos agregan por código según el país del remitente (Casa Bermejo, PR-2, 02/12/2026): el estándar mira que el botón lleve «el enlace del comercio», no el país.
const sinPais = (u: string): string => u.replace(/[?&]pais=[a-z]{2}(?=#|$)/i, '');
const urlDeBoton = (e: Enviado): string => sinPais(String((((e.payload['interactive'] as J | undefined)?.['action'] as J | undefined)?.['parameters'] as J | undefined)?.['url'] ?? ''));
const esEnlace = (e: Enviado): boolean => e.payload['type'] === 'interactive' && (e.payload['interactive'] as J | undefined)?.['type'] === 'cta_url';
const esInteractivoE = (e: Enviado): boolean => e.payload['type'] === 'interactive';
const textoDe = (t: Turno): string => t.mensajes.map((e) => e.cuerpo).join('\n');

function turnoDe(dijo: string, r: ResultadoTurno): Turno {
  return { dijo, mensajes: r.mensajes, modeloLlamado: r.ejecutados.has('Conversar con el modelo'), fallo: r.fallo ? r.fallo.mensaje : null };
}
/** Una conversación: abre el mundo y manda cada mensaje en orden (texto de cliente, o un toque de lista con `{ lista: id }`). */
export function conversar(a: Adaptador, op: OpAbrir, guion: Array<string | { lista: string }>): Conversacion {
  const c = a.abrir(op);
  return { turnos: guion.map((g) => (typeof g === 'string' ? turnoDe(g, c.decir(a.mTexto(g))) : turnoDe(`[toque ${g.lista}]`, c.decir(a.mLista(g.lista, 'x'))))) };
}

export const NIEGA_CATALOGO = 'No encuentro eso en nuestro catálogo.';
export const PIDE_LISTADO = ['¿qué tienen?', 'qué venden', 'catálogo', 'carta', 'productos', 'todo', 'lista'] as const;
const TEXTO_LARGO = 'Con gusto te ayudo. Tenemos muchas piezas. Todas son hechas a mano. Puedes pedir la que quieras. Dime cuál te interesa.';
const ENCABEZADO_VINETAS = 'Te sirven estas opciones:';
const formatoPrecio = (p: number): string => `Bs ${p}`;
/** Las líneas «• nombre — Bs precio» que el modelo simulado escribe, salidas del catálogo vigente del adaptador (hasta 3). */
export const lineasDeVinetas = (catalogo: ProductoVigente[]): string[] => catalogo.slice(0, 3).map((p) => `• ${p.nombre} — ${formatoPrecio(p.precio)}`);

/** Las dos categorías de `variasCategorias` por regla fija: las dos con más productos; si empatan, la primera por nombre. Con menos de 2, null. */
export function dosCategorias(catalogo: ProductoVigente[]): [string, string] | null {
  const cuenta = new Map<string, number>();
  for (const p of catalogo) cuenta.set(p.categoria, (cuenta.get(p.categoria) ?? 0) + 1);
  const orden = [...cuenta.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'es'));
  return orden.length < 2 ? null : [orden[0]![0], orden[1]![0]];
}

const normalizar = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** El número de «Bs 7.795,50», «Bs 7795», «Bs. 35.5»; null si la línea no trae precio. */
export function precioDeLinea(l: string): number | null {
  const mt = /\bBs\.?\s*(\d[\d.,]*)/i.exec(l);
  if (!mt) return null;
  let n = mt[1]!.replace(/[.,]+$/, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(n)) n = n.replace(/\./g, '').replace(',', '.');
  else n = n.replace(',', '.');
  const v = Number(n);
  return Number.isFinite(v) ? v : null;
}

/** Los problemas de las viñetas de un texto: ninguna línea con más de un «•»; cada línea «•» con precio, de un producto vigente (nombre normalizado igual y precio igual). */
export function problemasDeVinetas(texto: string, catalogo: ProductoVigente[]): string[] {
  const out: string[] = [];
  for (const linea of texto.split('\n')) {
    if (!linea.includes('•')) continue;
    if (linea.split('•').length - 1 > 1) { out.push(`más de una viñeta en una línea: «${linea.slice(0, 70)}»`); continue; }
    const precio = precioDeLinea(linea);
    if (precio === null) { out.push(`viñeta sin precio: «${linea.slice(0, 70)}»`); continue; }
    const nombre = normalizar(linea.slice(linea.indexOf('•') + 1).split(/\s[—–-]\s|:|\(|\bBs\b/i)[0]!);
    const prod = catalogo.find((p) => normalizar(p.nombre) === nombre);
    if (!prod) out.push(`viñeta con un producto que no está en el catálogo vigente: «${linea.slice(0, 70)}»`);
    else if (Math.abs(prod.precio - precio) > 0.005) out.push(`viñeta con otro precio que el del catálogo (${prod.precio}): «${linea.slice(0, 70)}»`);
  }
  return out;
}

/** Todo lo que el estándar mide de un flujo, corrido una sola vez. */
export interface Medicion {
  /** 1.1: un turno por frase de listado, con el modelo diciendo que no lo encuentra. */
  listados: Turno[];
  saludo: Turno;
  /** 1.2: «catálogo» pedido y una pieza que no existe. */
  pideCatalogo: Turno;
  noEncuentra: Turno;
  /** 1.2: «catálogo» pedido con un QR en curso. */
  conQr: Turno;
  /** 2.2 y 2.3 */
  categoria: Turno;
  /** 2.2: el turno de `Adaptador.categoriaPropia` y los nombres de todos los productos vigentes de esa categoría. Null si el adaptador no la declara. */
  categoriaPropia: { turno: Turno; productos: string[] } | null;
  listado: Turno;
  toqueVigente: Turno | null;
  toquesViejos: Turno[];
  /** 3.1 y 3.2 */
  textoLargo: Turno;
  /** 3.2: con un producto YA en el pedido (el modelo es quien escribe), un mensaje sobre esa pieza; el modelo escribe `lineasEsperadas` tras el encabezado. */
  conVinetas: Turno;
  /** 3.2: el catálogo vigente del mundo, las dos categorías elegidas por regla fija (null si hay menos de 2) y el turno que las pregunta a la vez. */
  catalogo: ProductoVigente[];
  categorias: [string, string] | null;
  variasCategorias: Turno | null;
  lineasEsperadas: string[];
  /** 3.1 e I-B: una categoría de MÁS de 10 productos (primera página) y, si trae «Ver más», la página siguiente. Null si el adaptador no declara `fraseCategoriaGrande`. */
  categoriaGrande: Turno | null;
  verMas: Turno | null;
}

export function medir(a: Adaptador): Medicion {
  const fraseNiega = (g: string) => conversar(a, { enlace: ENLACE, texto: NIEGA_CATALOGO }, [g]).turnos[0]!;
  const listados = PIDE_LISTADO.map(fraseNiega);
  const saludo = conversar(a, { enlace: ENLACE }, ['hola']).turnos[0]!;
  const pideCatalogo = conversar(a, { enlace: ENLACE, texto: NIEGA_CATALOGO }, ['catálogo']).turnos[0]!;
  const noEncuentra = conversar(a, { enlace: ENLACE, texto: NIEGA_CATALOGO }, ['quiero un televisor']).turnos[0]!;
  const conQr = conversar(a, { enlace: ENLACE, texto: NIEGA_CATALOGO, qrEnCurso: true }, ['catálogo']).turnos[0]!;
  const categoria = conversar(a, { enlace: ENLACE, texto: NIEGA_CATALOGO }, ['¿qué accesorios tienen?']).turnos[0]!;
  const lista = conversar(a, { enlace: ENLACE }, ['¿qué tienen?']);
  const listado = lista.turnos[0]!;
  const fila = listado.mensajes.filter(esLista).flatMap(filasDe)[0];
  const toqueVigente = fila ? conversar(a, { enlace: ENLACE }, ['¿qué tienen?', { lista: String(fila['id']) }]).turnos[1]! : null;
  const toquesViejos = ['pro:ya-no-existe', 'cat:ya-no-existe', 'mas:cats:99'].map((id) => conversar(a, { enlace: ENLACE }, [{ lista: id }]).turnos[0]!);
  const textoLargo = conversar(a, { enlace: ENLACE, texto: TEXTO_LARGO }, ['hola, quiero información de las piezas']).turnos[0]!;
  const catalogo = a.catalogoVigente();
  const propia = a.categoriaPropia;
  const categoriaPropia = propia ? {
    turno: conversar(a, { enlace: ENLACE, texto: NIEGA_CATALOGO }, [propia.frase]).turnos[0]!,
    productos: catalogo.filter((p) => p.categoria === propia.categoria).map((p) => p.nombre),
  } : null;
  const lineasEsperadas = lineasDeVinetas(catalogo);
  const categorias = dosCategorias(catalogo);
  const variasCategorias = categorias
    ? conversar(a, { enlace: ENLACE, texto: NIEGA_CATALOGO }, [`¿qué ${categorias[0].toLowerCase()} y qué ${categorias[1].toLowerCase()} tienen?`]).turnos[0]!
    : null;
  const conVinetas = conversar(a, { enlace: ENLACE, texto: [ENCABEZADO_VINETAS, ...lineasEsperadas].join('\n'), conPedido: true }, [`cuánto cuesta ${a.piezaEnPedido().toLowerCase()}`]).turnos[0]!;
  const grande = a.fraseCategoriaGrande ? conversar(a, { enlace: ENLACE, texto: NIEGA_CATALOGO, categoriaGrande: true }, [a.fraseCategoriaGrande]) : null;
  const categoriaGrande = grande ? grande.turnos[0]! : null;
  const idMas = categoriaGrande ? String(categoriaGrande.mensajes.filter(esLista).flatMap(filasDe).find((x) => String(x['id']).startsWith('mas:'))?.['id'] ?? '') : '';
  const verMas = a.fraseCategoriaGrande && idMas ? conversar(a, { enlace: ENLACE, texto: NIEGA_CATALOGO, categoriaGrande: true }, [a.fraseCategoriaGrande, { lista: idMas }]).turnos[1]! : null;
  return { listados, saludo, pideCatalogo, noEncuentra, conQr, categoria, categoriaPropia, listado, toqueVigente, toquesViejos, textoLargo, conVinetas, lineasEsperadas, catalogo, categorias, variasCategorias, categoriaGrande, verMas };
}

// ----------------------------------------------------------------------------- los puntos del estándar

const NEGACION = /no (lo )?encuentro|no (lo )?(tenemos|vendemos|manejamos)\b|no (hay|aparece|figura)\b/i;
const llevaCatalogo = (t: Turno): boolean => t.mensajes.some((e) => esLista(e) || (esEnlace(e) && urlDeBoton(e) === ENLACE) || /^•/m.test(e.cuerpo));
const conFallo = (t: Turno): string[] => (t.fallo ? [`el flujo falló: ${t.fallo.slice(0, 80)}`] : []);

/**
 * I-B (revisión del PR #1151): el botón aparte de la pieza común (`cwMensajeBotonCatalogo`). Con el enlace del comercio, la PRIMERA página de una lista del catálogo (categorías o categoría grande) va seguida,
 * en el mensaje inmediato, de un `cta_url` con ese enlace; las páginas siguientes («Ver más») NO lo repiten. Si el flujo no manda listas, el punto 2.3 es el que lo dice.
 */
export function problemasDeBotonAparte(m: Medicion): string[] {
  const out: string[] = [];
  for (const t of [m.listado, ...(m.categoriaGrande ? [m.categoriaGrande] : [])]) {
    t.mensajes.forEach((e, i) => {
      if (!esLista(e)) return;
      const sig = t.mensajes[i + 1];
      if (!sig || !esEnlace(sig) || urlDeBoton(sig) !== ENLACE) out.push(`«${t.dijo}»: la lista no va seguida del botón «Ver catálogo» (cta_url con el enlace del comercio)`);
    });
  }
  if (m.verMas) {
    if (m.verMas.mensajes.some(esEnlace)) out.push(`«${m.verMas.dijo}»: «Ver más» repite el botón del catálogo`);
    if (!m.verMas.mensajes.some(esLista)) out.push(`«${m.verMas.dijo}»: «Ver más» no trae la página siguiente`);
  }
  return out;
}

export interface Punto { id: string; titulo: string; evaluar(m: Medicion): string[] }

export const PUNTOS: Punto[] = [
  { id: '1.1', titulo: 'nunca negar el catálogo', evaluar: (m) => m.listados.flatMap((t) => [
    ...conFallo(t),
    ...(NEGACION.test(textoDe(t)) ? [`«${t.dijo}» niega el catálogo: «${textoDe(t).slice(0, 70)}»`] : []),
    ...(llevaCatalogo(t) ? [] : [`«${t.dijo}» no responde con el catálogo (ni lista, ni botón, ni viñetas)`]),
  ]) },
  { id: '1.2', titulo: 'botón «Ver catálogo» en el saludo, al pedirlo y cuando no se encuentra lo que nombra', evaluar: (m) => [
    ...(m.saludo.mensajes.some((e) => esEnlace(e) && urlDeBoton(e) === ENLACE) ? [] : ['el saludo no trae el botón del catálogo']),
    ...(m.pideCatalogo.mensajes.some((e) => esEnlace(e) && urlDeBoton(e) === ENLACE) ? [] : ['«catálogo» no trae el botón del catálogo']),
    ...(m.noEncuentra.mensajes.some((e) => esEnlace(e) && urlDeBoton(e) === ENLACE) ? [] : ['una pieza que no existe no remite al botón del catálogo']),
    ...(m.conQr.mensajes.some((e) => esEnlace(e) && urlDeBoton(e) === ENLACE) ? [] : ['con un QR en curso, «catálogo» no trae el botón (el botón sale SIEMPRE que lo pidan)']),
  ] },
  { id: '1.3', titulo: 'el catálogo es simple: el botón lleva solo el enlace del dato del comercio, sin otros enlaces ni textos de sitio', evaluar: (m) => {
    const botones = [m.saludo, m.pideCatalogo, m.noEncuentra, m.conQr].flatMap((t) => t.mensajes.filter(esEnlace));
    return [
      ...botones.filter((e) => urlDeBoton(e) !== ENLACE).map((e) => `un botón de enlace apunta a otra dirección: ${urlDeBoton(e).slice(0, 50)}`),
      ...botones.filter((e) => /https?:\/\/(?!catalogo\.ejemplo\.test)/i.test(e.cuerpo)).map(() => 'el cuerpo del botón trae otro enlace'),
    ];
  } },
  { id: '2.1', titulo: 'nunca un listado plano: viñetas y lista o botones', evaluar: (m) => m.listados.flatMap((t) => {
    const planas = t.mensajes.filter((e) => !esLista(e)).flatMap((e) => e.cuerpo.split('\n').filter((l) => /\bBs\.?\s*\d/.test(l) && !l.trim().startsWith('•')));
    return planas.length >= 2 && !t.mensajes.some(esLista) ? [`«${t.dijo}» arma un listado plano (${planas.length} precios sin viñeta ni lista)`] : [];
  }) },
  { id: '2.2', titulo: 'listas completas o con remisión expresa (sin recortar en silencio)', evaluar: (m) => {
    const loQueLee = (t: Turno): string => textoDe(t) + '\n' + t.mensajes.filter(esLista).flatMap(filasDe).map((f) => `${f['title']} ${f['description']}`).join('\n');
    if (m.categoriaPropia) {
      const { turno, productos } = m.categoriaPropia;
      if (!productos.length) return [`«${turno.dijo}»: la categoría declarada no tiene productos vigentes; no mide nada`];
      const leido = normalizar(loQueLee(turno));
      return [...conFallo(turno), ...productos.filter((n) => !leido.includes(normalizar(n))).map((n) => `«${turno.dijo}» no muestra «${n}», que es de la categoría`)];
    }
    const texto = loQueLee(m.categoria);
    const completa = /Bufanda de vicu/i.test(texto) && /Billetera de cuero/i.test(texto);
    const remite = /ver más|faltan|catálogo/i.test(texto) && m.categoria.mensajes.some((e) => esEnlace(e) || filasDe(e).some((f) => String(f['id']).startsWith('mas:')));
    return completa || remite ? [] : ['«¿qué accesorios tienen?» ni muestra todos los productos de la categoría ni remite expresamente al catálogo'];
  } },
  { id: '2.3', titulo: 'lista interactiva con la pieza común; el toque se resuelve por código; un toque viejo recibe una respuesta clara', evaluar: (m) => {
    const out: string[] = [];
    const listas = m.listado.mensajes.filter(esLista);
    if (!listas.length) out.push('«¿qué tienen?» no sale como lista interactiva');
    for (const e of listas) {
      const filas = filasDe(e);
      if (filas.length > 10) out.push(`una lista con ${filas.length} filas (el máximo es 10)`);
      for (const f of filas) {
        if (!PATRON_ID.test(String(f['id']))) out.push(`id de fila fuera del patrón: ${String(f['id']).slice(0, 40)}`);
        if (String(f['title']).length > 24) out.push(`título de fila de más de 24 caracteres: ${f['title']}`);
        if (String(f['description'] ?? '').length > 72) out.push('descripción de fila de más de 72 caracteres');
      }
    }
    if (m.toqueVigente === null) out.push('sin lista no hay toque que resolver');
    else {
      if (m.toqueVigente.modeloLlamado) out.push('el toque de una fila llegó al modelo');
      if (!m.toqueVigente.mensajes.length) out.push('el toque de una fila no tuvo respuesta');
    }
    for (const t of m.toquesViejos) {
      if (t.modeloLlamado) out.push(`el toque viejo «${t.dijo}» llegó al modelo`);
      else if (!t.mensajes.length || t.fallo) out.push(`el toque viejo «${t.dijo}» no recibe una respuesta clara`);
    }
    return out;
  } },
  { id: '3.1', titulo: 'párrafos separados de 2 oraciones como máximo', evaluar: (m) => {
    const todos = [m.saludo, m.pideCatalogo, m.noEncuentra, m.categoria, ...(m.categoriaPropia ? [m.categoriaPropia.turno] : []), m.listado, m.textoLargo, m.conVinetas, ...(m.variasCategorias ? [m.variasCategorias] : []), ...(m.categoriaGrande ? [m.categoriaGrande] : []), ...(m.verMas ? [m.verMas] : []), ...m.listados];
    return todos.flatMap((t) => t.mensajes.flatMap((e) => parrafosLargos(e.cuerpo).map((p) => `«${t.dijo}»: párrafo con más de 2 oraciones: «${p.slice(0, 50)}…»`)));
  } },
  { id: '3.2', titulo: 'el filtro de redacción conserva saltos de línea y viñetas', evaluar: (m) => {
    const out: string[] = [];
    if (!m.categorias) out.push('3.2 sin dos categorías en el catálogo del mundo');
    const todos = [m.saludo, m.pideCatalogo, m.noEncuentra, m.conQr, m.categoria, ...(m.categoriaPropia ? [m.categoriaPropia.turno] : []), ...(m.variasCategorias ? [m.variasCategorias] : []), m.listado, m.textoLargo, m.conVinetas, ...m.listados, ...m.toquesViejos, ...(m.toqueVigente ? [m.toqueVigente] : [])];
    for (const t of todos) {
      out.push(...problemasDeVinetas(textoDe(t), m.catalogo).map((p) => `«${t.dijo}»: ${p}`));
    }
    const lineas = textoDe(m.conVinetas).split('\n').map((l) => l.trim());
    if (!m.conVinetas.modeloLlamado || (!lineas.includes(ENCABEZADO_VINETAS) && !lineas.some((l) => l.startsWith('•')))) out.push('3.2 no se puede medir: el flujo no deja pasar texto del modelo con pedido');
    else {
      let desde = 0;
      for (const l of m.lineasEsperadas) {
        const i = lineas.indexOf(l, desde);
        if (i < 0) out.push(`se perdió la línea «${l}» del texto del modelo (o no llegó entera, una por línea y en orden)`);
        else desde = i + 1;
      }
    }
    return out;
  } },
  { id: 'I-B', titulo: 'con enlace, una lista va seguida de su botón «Ver catálogo» (cta_url) y «Ver más» no lo repite', evaluar: (m) => problemasDeBotonAparte(m) },
  { id: '3.4', titulo: 'límites de WhatsApp respetados por código (texto 4096, interactivo 1024, botón 20, fila 24/72, 10 filas)', evaluar: (m) =>
    [m.saludo, m.pideCatalogo, m.noEncuentra, m.conQr, m.categoria, ...(m.categoriaPropia ? [m.categoriaPropia.turno] : []), m.listado, m.textoLargo, m.conVinetas, ...m.listados, ...m.toquesViejos, ...(m.toqueVigente ? [m.toqueVigente] : [])]
      .flatMap((t) => t.mensajes.flatMap((e) => problemasDeLimites(e.payload).map((p) => `«${t.dijo}»: ${p}`))) },
  { id: '4.2', titulo: 'el saludo trae opciones (botones o lista)', evaluar: (m) => [
    ...conFallo(m.saludo),
    ...(m.saludo.mensajes.some(esInteractivoE) ? [] : ['el saludo sale solo como texto, sin botones ni lista']),
  ] },
  { id: 'UX-5', titulo: 'toda pregunta por opciones sale con botón o lista (invariante 5 de la batería, subida)', evaluar: (m) =>
    [m.saludo, m.pideCatalogo, m.noEncuentra, m.categoria, ...(m.categoriaPropia ? [m.categoriaPropia.turno] : []), m.listado, m.textoLargo, m.conVinetas, ...m.listados].flatMap((t) =>
      t.mensajes.flatMap((e) => problemasDeMensaje({ texto: e.cuerpo, payload: e.payload as never }).filter((p) => p.startsWith('pregunta')).map((p) => `«${t.dijo}»: ${p}`))) },
];
