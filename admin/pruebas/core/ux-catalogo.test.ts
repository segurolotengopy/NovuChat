/**
 * EL ESTÁNDAR DEL ASISTENTE DE VENTA COMO INVARIANTE GLOBAL (27/11/2026; `NOVUCHAT_estandar-del-asistente-de-venta-v1-1_2026-11-27.md`, secciones
 * 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 3.1, 3.2, 3.4 y 4.2, más 4.3 en el vigilante común), más las invariantes 4 y 5 de la batería del chat de NovuChat subidas a lo común (párrafos de 2 oraciones
 * como máximo = 3.1; toda pregunta por opciones sale con botón o lista = UX-5).
 *
 * Cada punto corre sobre los flujos de venta de `flujosDeProduccion()` con el n8n de mentira y un MODELO SIMULADO (incluso uno que niega el catálogo):
 * se mide lo que el cliente RECIBE, no un regex del prompt (`ux/estandar-venta.ts`). Lo que un flujo hoy incumple va a `EXCEPCIONES` con su porqué; la prueba
 * exige que (a) todo incumplimiento tenga su excepción y (b) toda excepción siga incumpliendo (si ya cumple, SOBRA y hay que borrarla). La lista solo baja:
 * `TOPE_EXCEPCIONES` es la cuenta medida el 27/11/2026. Un flujo de venta sin conversación simulada común queda en `SIN_ADAPTADOR` (también solo baja).
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from './fuente-vm';
import { flujosDeProduccion } from '../lib/flujos-de-cliente';
import { leerFlujo } from '../lib/flujo';
import { atiendeCliente, idDeFlujo } from './migracion/comprobaciones';
import { idsDeOpciones, problemasDeLimites, estadoUxNuevo, violacionesDeTurno, toqueDeEntrada, vigilarUx } from './ux/vigilante';
import type { Mundo } from '../lib/n8n-de-mentira';
import { esInteractivo, parrafosLargos, preguntaPorOpciones, problemasDeMensaje } from './ux/catalogo';
import { ADAPTADORES, ENLACE, NO_SON_DE_VENTA, PUNTOS, dosCategorias, SIN_ADAPTADOR, flujosDeVenta, medir, problemasDeBotonAparte, type Medicion, type Turno } from './ux/estandar-venta';
import { leerFuentes } from './fuente-vm';
import { LIMITE_DE_RENOVACION, TOPE_DE_RENOVADAS, limiteDe, problemasDeRenovacion, renovarFlujo } from './migracion/renovacion';
import { ARCHIVOS_DE_PIEZAS, DADOS_DE_BAJA, SIN_PIEZAS_COMUNES, VENCE_MAXIMO, piezasFaltantes, problemasDeVencimiento, type ExcepcionConVencimiento } from './ux/piezas-de-catalogo';

const nombreDe = (ruta: string): string => idDeFlujo(ruta).split('/').pop()!;

const SIN_PIEZA = 'No usa las piezas comunes del catálogo (`lista-de-catalogo.js`, `intencion-de-catalogo.js`, `boton-del-catalogo.js`); la adopción es de su dueño.';
const SIN_PARTIDOR = 'No parte los párrafos del modelo con la pieza común (`ctParrafos`); su texto largo llega tal cual.';
const ex = (json: string, motivo: string): ExcepcionConVencimiento => ({ motivo, ...renovarFlujo(json) });
const QTACO_32 = 'El código (no el modelo) escribe las viñetas: el punto 3.2 corta el nombre en el paréntesis («Tacos de Birria (orden de 3)»), no entiende la línea del resumen («• 2 × …: Bs subtotal») y exige texto libre del modelo, que este flujo no tiene. Los problemas exactos están en `INCUMPLE` (`tenants/qtaco/estandar-venta-medicion.test.ts`).';
/** Excepciones declaradas: `<punto>|<flujo>` → porqué y vencimiento (el de la tanda de renovación de su flujo, `migracion/renovacion.ts`). SOLO BAJA. */
export const EXCEPCIONES: Record<string, ExcepcionConVencimiento> = {
  'walisuma.json|1.1': ex('walisuma.json', 'El listado lo contesta el modelo tras el saludo y puede negar el catálogo. ' + SIN_PIEZA + ' (Walisuma NO se migra en este PR.)'),
  'walisuma.json|2.3': ex('walisuma.json', 'No manda lista interactiva de catálogo; un toque de fila viejo llega al modelo. ' + SIN_PIEZA + ' (Walisuma NO se migra en este PR.)'),
  'walisuma.json|3.1': ex('walisuma.json', SIN_PARTIDOR + ' (Walisuma NO se migra en este PR.)'),
  'venta-minima.qtaco.json|3.2': ex('venta-minima.qtaco.json', QTACO_32),
  'venta-minima.qtaco-3727.json|3.2': ex('venta-minima.qtaco-3727.json', QTACO_32),
};
// 3 de Walisuma + 4 de Q'Taco (25/12/2026). El tope subió UNA vez porque los dos Q'Taco dejaron `SIN_ADAPTADOR`, donde no se medía NINGÚN punto: hoy se miden los 12 y quedan declarados 2 por flujo. 28/12/2026: 7 → 5, el punto 2.2 mide a Q'Taco con SUS productos (`Adaptador.categoriaPropia`) y los dos flujos cumplen.
export const TOPE_EXCEPCIONES = 5;
export const TOPE_SIN_ADAPTADOR = 2; // el Demo B y CEAMI, emparejada con él (B3a, decisión de la dueña del core, 29/11/2026)

const TEXTO = (t: string) => ({ texto: t, payload: { type: 'text' } });
const LISTA = (t: string) => ({ texto: t, payload: { type: 'interactive', interactive: { type: 'list' } } });

describe('las piezas puras: párrafos y preguntas por opciones', () => {
  it('3.1 dos oraciones por párrafo pasan; tres juntas son un párrafo largo (NIEGA)', () => {
    expect(parrafosLargos('Hola. Bienvenido a la tienda.\n\nTenemos de todo. Mira el catálogo.')).toEqual([]);
    expect(parrafosLargos('Hola. Bienvenido a la tienda. Tenemos de todo. Mira el catálogo.')).toHaveLength(1);
    expect(parrafosLargos('Uno es esto. Dos es aquello. Tres es lo otro.')).toHaveLength(1);
  });
  it('3.1 una lista con viñetas o de varias líneas no se parte; vacío y no textual no rompen', () => {
    expect(parrafosLargos('• Mesa — Bs 100\n• Silla — Bs 50\n• Cama — Bs 900')).toEqual([]);
    expect(parrafosLargos('Hola. Esto. Aquello.\nOtra línea.')).toEqual([]);
    expect(parrafosLargos('')).toEqual([]);
    expect(parrafosLargos(undefined as unknown as string)).toEqual([]);
  });
  it('UX-5 detecta «¿A o B?» y la enumeración numerada; NIEGA: una pregunta abierta o sí/no no lo es', () => {
    expect(preguntaPorOpciones('¿Quieres ver los planes o prefieres hablar con el equipo?')).toBe(true);
    expect(preguntaPorOpciones('Elige:\n1) Planes\n2) Equipo')).toBe(true);
    expect(preguntaPorOpciones('¿Cómo te llamas?')).toBe(false);
    expect(preguntaPorOpciones('¿Quieres que te muestre los planes?')).toBe(false);
    expect(preguntaPorOpciones('')).toBe(false);
  });
  it('UX-5 NIEGA: una pregunta por opciones en texto plano es un problema; con lista, no; un párrafo largo en una lista sigue siéndolo', () => {
    const q = '¿Quieres ver el catálogo o prefieres hablar con alguien?';
    expect(problemasDeMensaje(TEXTO(q))).toEqual(['pregunta por opciones sin botón ni lista']);
    expect(problemasDeMensaje(LISTA(q))).toEqual([]);
    expect(esInteractivo(TEXTO(q))).toBe(false);
    expect(problemasDeMensaje(LISTA('Uno es esto. Dos es aquello. Tres es lo otro.'))).toHaveLength(1);
  });
  it('lo que arma el helper de catálogo común cumple las dos reglas', () => {
    const ic = cargarFuente<{ icMensajeLista: (v: unknown[], m: (c: number) => string) => { texto: string; respaldo: string; payload: { interactive: { type: string } } } | null }>([
      'Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/core/texto/parrafos.js', 'Flujos/src/modulos/productos/lista-de-catalogo.js', 'Flujos/src/modulos/productos/intencion-de-catalogo.js',
    ], ['icMensajeLista']);
    const v = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, nombre: `Producto ${i}`, area: `Cat ${i % 4}`, precioCentavos: 1000 + i }));
    const m = ic.icMensajeLista(v, (c) => 'Bs ' + c / 100)!;
    expect(problemasDeMensaje({ texto: m.texto, payload: { type: 'interactive', interactive: { type: m.payload.interactive.type } } })).toEqual([]);
    expect(parrafosLargos(m.respaldo)).toEqual([]);
  });
});

describe('I-B: el botón aparte de la lista (con enlace, la lista va seguida de un cta_url; «Ver más» no lo repite)', () => {
  const LISTA_E = { cuerpo: 'Elige.', payload: { type: 'interactive', interactive: { type: 'list' } } };
  const BOTON_E = { cuerpo: 'Mira todo el catálogo.', payload: { type: 'interactive', interactive: { type: 'cta_url', action: { parameters: { url: ENLACE } } } } };
  const turno = (dijo: string, ...mensajes: unknown[]): Turno => ({ dijo, mensajes: mensajes as never, modeloLlamado: false, fallo: null });
  const med = (parcial: Partial<Medicion>): Medicion => ({ listado: turno('¿qué tienen?', LISTA_E, BOTON_E), categoriaGrande: null, verMas: null, ...parcial }) as Medicion;
  it('NIEGA: lista + cta_url y un «Ver más» solo con lista cumple', () => {
    expect(problemasDeBotonAparte(med({ categoriaGrande: turno('tv', LISTA_E, BOTON_E), verMas: turno('mas', LISTA_E) }))).toEqual([]);
  });
  it('NIEGA: una lista sola (sin el botón aparte) es un problema, en el listado y en la categoría grande', () => {
    expect(problemasDeBotonAparte(med({ listado: turno('¿qué tienen?', LISTA_E) }))).toHaveLength(1);
    expect(problemasDeBotonAparte(med({ categoriaGrande: turno('tv', LISTA_E) }))).toHaveLength(1);
  });
  it('NIEGA: el botón con otra dirección, o antes de la lista, no cuenta como «seguida de su botón»', () => {
    const otro = { ...BOTON_E, payload: { type: 'interactive', interactive: { type: 'cta_url', action: { parameters: { url: 'https://otro.test' } } } } };
    expect(problemasDeBotonAparte(med({ listado: turno('¿qué tienen?', LISTA_E, otro) }))).toHaveLength(1);
    expect(problemasDeBotonAparte(med({ listado: turno('¿qué tienen?', BOTON_E, LISTA_E) }))).toHaveLength(1);
  });
  it('NIEGA: «Ver más» que repite el botón, o que no trae la página siguiente, es un problema', () => {
    expect(problemasDeBotonAparte(med({ verMas: turno('mas', LISTA_E, BOTON_E) }))).toHaveLength(1);
    expect(problemasDeBotonAparte(med({ verMas: turno('mas', BOTON_E) }))).toHaveLength(2);
  });
  it('el punto I-B está en el estándar y 3.1 mide la categoría de más de 10 productos y su «Ver más»', () => {
    expect(PUNTOS.some((p) => p.id === 'I-B')).toBe(true);
    const largo = 'Estos son los productos de Televisores. Elige uno de la lista. Son 23; toca «Ver más» para seguir.';
    const t = turno('tv', { cuerpo: largo, payload: { type: 'interactive', interactive: { type: 'list' } } });
    const m = { ...medir_vacia(), categoriaGrande: t } as Medicion;
    expect(PUNTOS.find((p) => p.id === '3.1')!.evaluar(m)).toHaveLength(1);
  });
});
/** Una medición con turnos vacíos (solo para evaluar un punto con los turnos que la prueba arma). */
function medir_vacia(): Medicion {
  const v: Turno = { dijo: '', mensajes: [], modeloLlamado: false, fallo: null };
  return { listados: [], saludo: v, pideCatalogo: v, noEncuentra: v, conQr: v, categoria: v, categoriaPropia: null, listado: v, toqueVigente: null, toquesViejos: [], textoLargo: v, conVinetas: v, variasCategorias: null, categoriaGrande: null, verMas: null };
}

const BOTONES = (...ids: string[]) => ({ type: 'interactive', interactive: { type: 'button', body: { text: 'x' }, action: { buttons: ids.map((id) => ({ type: 'reply', reply: { id, title: 'Opción' } })) } } });
const msgA = (a: string, cuerpo: string, payload: Record<string, unknown>) => ({ a, cuerpo, payload });
const toqueEntrada = (from: string, id: string) => ({ body: { value: { messages: [{ from, interactive: { type: 'button_reply', button_reply: { id } } }] } } });

describe('el vigilante común (sube las copias de tenants/<t>/vigilante-ux.ts): 3.1, 3.4, 4.3 y UX-5', () => {
  it('3.4 NIEGA: texto de más de 4096, cuerpo interactivo de más de 1024, botón de más de 20, 4 botones, 11 filas, título de fila de 25 y clave `link`', () => {
    expect(problemasDeLimites({ type: 'text', text: { body: 'x'.repeat(4096) } })).toEqual([]);
    expect(problemasDeLimites({ type: 'text', text: { body: 'x'.repeat(4097) } })).toHaveLength(1);
    expect(problemasDeLimites({ type: 'interactive', interactive: { type: 'button', body: { text: 'x'.repeat(1025) }, action: { buttons: [] } } })).toHaveLength(1);
    expect(problemasDeLimites({ type: 'interactive', interactive: { type: 'button', body: { text: 'x' }, action: { buttons: [{ reply: { id: 'a', title: 'x'.repeat(21) } }] } } })).toHaveLength(1);
    expect(problemasDeLimites(BOTONES('a', 'b', 'c', 'd'))).toHaveLength(1);
    expect(problemasDeLimites(BOTONES('a', 'b', 'c'))).toEqual([]);
    const fila = (t: string, d = '') => ({ id: 'cat:x', title: t, description: d });
    const lista = (rows: unknown[]) => ({ type: 'interactive', interactive: { type: 'list', body: { text: 'x' }, action: { sections: [{ rows }] } } });
    expect(problemasDeLimites(lista(Array.from({ length: 11 }, () => fila('a'))))).toHaveLength(1);
    expect(problemasDeLimites(lista([fila('x'.repeat(25))]))).toHaveLength(1);
    expect(problemasDeLimites(lista([fila('a', 'x'.repeat(73))]))).toHaveLength(1);
    expect(problemasDeLimites(lista([fila('x'.repeat(24), 'x'.repeat(72))]))).toEqual([]);
    expect(problemasDeLimites({ type: 'text', text: { body: 'x' }, link: 'https://a.test' })).toHaveLength(1);
  });
  it('4.3 NIEGA: un botón ya pulsado que reaparece en un mensaje posterior, por teléfono; otro teléfono no cuenta', () => {
    const e = estadoUxNuevo();
    expect(violacionesDeTurno(e, null, [msgA('591', 'Elige.', BOTONES('planes'))])).toEqual([]);
    expect(violacionesDeTurno(e, ['591', 'planes'], [msgA('591', 'Listo.', BOTONES('equipo'))])).toEqual([]);
    expect(violacionesDeTurno(e, null, [msgA('591', 'Otra vez.', BOTONES('planes'))])).toHaveLength(1);
    expect(violacionesDeTurno(e, null, [msgA('592', 'Otra persona.', BOTONES('planes'))])).toEqual([]);
    expect(idsDeOpciones(BOTONES('a', 'b'))).toEqual(['a', 'b']);
    expect(toqueDeEntrada(toqueEntrada('591', 'planes'))).toEqual(['591', 'planes']);
    expect(toqueDeEntrada({ body: { value: { messages: [{ from: '591', text: { body: 'hola' } }] } } })).toBeNull();
  });
  it('3.1 y UX-5 NIEGA dentro del turno: párrafo largo y pregunta por opciones en texto plano', () => {
    const e = estadoUxNuevo();
    const t = { type: 'text', text: { body: 'x' } };
    expect(violacionesDeTurno(e, null, [msgA('591', 'Hola. Tenemos de todo. Mira lo que quieras.', t)]).some((x) => x.startsWith('3.1'))).toBe(true);
    expect(violacionesDeTurno(e, null, [msgA('591', '¿Quieres planes o prefieres hablar con el equipo?', t)])).toEqual(['UX-5 pregunta por opciones sin botón ni lista']);
    expect(violacionesDeTurno(e, null, [msgA('591', '¿Quieres planes o prefieres hablar con el equipo?', BOTONES('a', 'b'))])).toEqual([]);
  });
  it('vigilarUx envuelve el turno, lo cuenta y rompe ante una violación', () => {
    const turnos = [
      { mensajes: [msgA('591', 'Hola. Bienvenido.', { type: 'text' })] },
      { mensajes: [msgA('591', 'Uno es esto. Dos es aquello. Tres es lo otro.', { type: 'text' })] },
    ];
    let i = 0;
    const mundo = { turno: () => turnos[i++] } as unknown as Mundo;
    const c = vigilarUx(mundo);
    expect(() => mundo.turno({})).not.toThrow();
    expect(() => mundo.turno({})).toThrow(/vigilante de UX violado/);
    expect(c.turnos).toBe(2);
  });
});

describe('el registro de flujos de venta (descubierto de `flujosDeProduccion`, no escrito a mano)', () => {
  const produccion = flujosDeProduccion();
  const nombres = new Set(produccion.map(nombreDe));
  const venta = flujosDeVenta();
  it('I1: la lista de flujos de venta sale del registro: nunca vacía, sin los dados de baja ni los «no es de venta», y cada declaración nombra un flujo que existe', () => {
    expect(venta.length).toBeGreaterThan(0);
    for (const n of venta) expect(nombres.has(n), n).toBe(true);
    for (const n of Object.keys(DADOS_DE_BAJA)) { expect(nombres.has(n), `${n} dado de baja debe existir (si ya se retiró, bórrelo)`).toBe(true); expect(venta, n).not.toContain(n); }
    for (const n of Object.keys(NO_SON_DE_VENTA)) { expect(nombres.has(n), n).toBe(true); expect(venta, n).not.toContain(n); }
  });
  it('I1 NIEGA: todo flujo de producción con cobro («Cotejar en el servidor») que atiende clientes es de venta, «no es de venta» o dado de baja: no hay hueco', () => {
    const huecos = produccion.filter((r) => leerFlujo(r).nodes.some((n) => n.name === 'Cotejar en el servidor') && atiendeCliente(leerFlujo(r)))
      .map(nombreDe).filter((n) => !venta.includes(n) && !(n in NO_SON_DE_VENTA) && !(n in DADOS_DE_BAJA));
    expect(huecos, 'declare el flujo en NO_SON_DE_VENTA o en DADOS_DE_BAJA (con su porqué)').toEqual([]);
  });
  it('I1: Q\'Taco (con adaptador desde el 25/12/2026) y Demo B (declarado sin adaptador, con su porqué) ENTRAN a la lista de venta, no quedan fuera por omisión', () => {
    for (const n of ['venta-minima.qtaco.json', 'venta-minima.qtaco-3727.json']) { expect(venta, n).toContain(n); expect(n in ADAPTADORES, n).toBe(true); }
    expect(venta).toContain('demo-b-venta-cobro.json'); expect('demo-b-venta-cobro.json' in SIN_ADAPTADOR).toBe(true);
  });
  it('todo flujo de venta tiene su adaptador o su declaración en SIN_ADAPTADOR (con porqué), y ninguno está en los dos; la lista solo baja', () => {
    for (const n of venta) expect(n in ADAPTADORES !== n in SIN_ADAPTADOR, n).toBe(true);
    for (const n of Object.keys(SIN_ADAPTADOR)) expect(venta, `${n} está en SIN_ADAPTADOR pero no es un flujo de venta del registro`).toContain(n);
    expect(Object.keys(SIN_ADAPTADOR).length).toBeLessThanOrEqual(TOPE_SIN_ADAPTADOR);
  });
});

describe('I2: las piezas comunes del catálogo las USA todo flujo de venta, o figura en una excepción con vencimiento', () => {
  const venta = flujosDeVenta();
  const rutaDe = (n: string): string => flujosDeProduccion().find((r) => nombreDe(r) === n)!;
  for (const n of venta) {
    it(`${n}: ${n in SIN_PIEZAS_COMUNES ? 'excepción declarada y sigue sin usarlas (si ya las usa, SOBRA)' : 'usa la intención, la lista y el botón comunes'}`, () => {
      const faltan = piezasFaltantes(leerFlujo(rutaDe(n)));
      if (n in SIN_PIEZAS_COMUNES) expect(faltan.length, `la excepción de ${n} SOBRA: ya usa las piezas comunes; bórrela`).toBeGreaterThan(0);
      else expect(faltan, `${n} no usa las piezas comunes del catálogo: conéctelas o declare la excepción con su porqué y su vencimiento`).toEqual([]);
    });
  }
  it('toda excepción de piezas nombra un flujo de venta del registro; la lista no crece', () => {
    for (const n of Object.keys(SIN_PIEZAS_COMUNES)) expect(venta, n).toContain(n);
    expect(Object.keys(SIN_PIEZAS_COMUNES).length).toBeLessThanOrEqual(1); // 28/12/2026: 5 → 1, la cuenta real (Walisuma)
  });
  // CONTRAPRUEBAS: con las piezas anuladas la invariante falla (antes pasaba en verde).
  const nodoCon = (codigo: string) => ({ nodes: [{ name: 'Armar mensajes', type: 'n8n-nodes-base.code', parameters: { jsCode: codigo } }], connections: {} }) as never;
  const COMPLETO = 'const i = icIntencion(t, v); const m = icMensajeLista(v, monto); cwConBotonCatalogo(m, url); const b = cwMensajeBotonCatalogo(url);';
  const LAS_CUATRO = ['intención de catálogo', 'lista de catálogo', 'botón del catálogo', 'botón aparte de la lista'];
  it('NIEGA: un flujo que llama a las cuatro piezas no tiene faltantes', () => {
    expect(piezasFaltantes(nodoCon(COMPLETO))).toEqual([]);
    expect(piezasFaltantes(nodoCon('icPideListado(t); icMensajeLista(v, m); cwConBotonCatalogo(x, u); cwMensajeBotonCatalogo(u);'))).toEqual([]);
  });
  it('NIEGA: sin las piezas, o con una pieza solo declarada o solo en un comentario, falla y dice cuál falta', () => {
    expect(piezasFaltantes(nodoCon('return [];'))).toEqual(LAS_CUATRO);
    expect(piezasFaltantes(nodoCon(COMPLETO.replace('cwConBotonCatalogo(m, url);', '')))).toEqual(['botón del catálogo']);
    expect(piezasFaltantes(nodoCon('function icIntencion(a) { return a; } function icMensajeLista() {} function cwConBotonCatalogo() {} function cwMensajeBotonCatalogo() {}'))).toHaveLength(4);
    expect(piezasFaltantes(nodoCon('// icIntencion(t) icMensajeLista(v) cwConBotonCatalogo(m) cwMensajeBotonCatalogo(m)\n/* icIntencion(t) */ return [];'))).toHaveLength(4);
  });
  it('NIEGA (I-B): un flujo que no llama al botón aparte (cwMensajeBotonCatalogo) lo tiene como faltante, aunque llame a las otras tres', () => {
    expect(piezasFaltantes(nodoCon(COMPLETO.replace(' const b = cwMensajeBotonCatalogo(url);', '')))).toEqual(['botón aparte de la lista']);
  });
  it('NIEGA (I-A): un flujo que INCLUYE el texto de las piezas y no las llama sigue sin usarlas; si las llama, sí', () => {
    const piezas = leerFuentes(ARCHIVOS_DE_PIEZAS);
    expect(piezasFaltantes(nodoCon(`${piezas}\nreturn [];`))).toEqual(LAS_CUATRO);
    expect(piezasFaltantes(nodoCon(`${piezas}\n${COMPLETO}`))).toEqual([]);
  });
  it('NIEGA: anular la pieza en un flujo real que figura sin excepción hace fallar la invariante (se simula quitando las llamadas)', () => {
    const real = leerFlujo(rutaDe(venta[0]!));
    const anulado = JSON.parse(JSON.stringify(real).replace(/cwMensajeBotonCatalogo|cwConBotonCatalogo|icMensajeLista|icIntencion|icPideListado/g, 'anulada')) as never;
    expect(piezasFaltantes(anulado)).toHaveLength(4);
  });
});

describe('I3: toda excepción vence el 31/01/2027 a más tardar (las renovadas, en la fecha de su tanda), y vencida falla', () => {
  const TODAS: Array<[string, Record<string, ExcepcionConVencimiento>]> = [
    ['EXCEPCIONES por punto', EXCEPCIONES], ['SIN_ADAPTADOR', SIN_ADAPTADOR], ['SIN_PIEZAS_COMUNES', SIN_PIEZAS_COMUNES], ['DADOS_DE_BAJA', DADOS_DE_BAJA],
  ];
  // DADOS_DE_BAJA puede quedar vacía con todo derecho (ningún comercio dado de baja sigue en el repositorio); las demás no.
  const PUEDEN_QUEDAR_VACIAS = new Set(['DADOS_DE_BAJA']);
  for (const [nombre, mapa] of TODAS) {
    it(`${nombre}: todas con porqué y vigentes hoy`, () => {
      if (!PUEDEN_QUEDAR_VACIAS.has(nombre)) expect(Object.keys(mapa).length, nombre).toBeGreaterThan(0);
      expect(problemasDeVencimiento(mapa)).toEqual([]);
      for (const e of Object.values(mapa)) expect(e.vence <= limiteDe(e, VENCE_MAXIMO)).toBe(true);
    });
  }
  /** El día de las contrapruebas: fijo. Con el reloj real, el 01/02/2027 fallarían ellas mismas (hallado al simular esa fecha, 28/12/2026). */
  const EN_VIGOR = new Date('2026-12-28T12:00:00Z');
  it('las renovadas de los cuatro mapas llevan la fecha de su tanda y no pasan de su tope', () => {
    const juntas = Object.fromEntries(TODAS.flatMap(([nombre, mapa]) => Object.entries(mapa).map(([k, v]) => [`${nombre} · ${k}`, v])));
    expect(problemasDeRenovacion(juntas, TOPE_DE_RENOVADAS.catalogo)).toEqual([]);
    expect(Object.keys(juntas)).toHaveLength(TOPE_DE_RENOVADAS.catalogo);
  });
  it('NIEGA: una renovada pasa hasta el límite de la renovación, no un día más, y vencida falla', () => {
    const r = (vence: string) => ({ a: e({ vence, renovada: 'demo-a' }) });
    expect(problemasDeVencimiento(r(LIMITE_DE_RENOVACION), new Date('2026-12-28T12:00:00Z'))).toEqual([]);
    expect(problemasDeVencimiento(r('2027-03-29'), new Date('2026-12-28T12:00:00Z'))).toEqual([expect.stringContaining('después del tope 2027-03-28')]);
    expect(problemasDeVencimiento(r(LIMITE_DE_RENOVACION), new Date('2027-03-29T12:00:00Z'))).toEqual([expect.stringContaining('VENCIÓ')]);
  });
  const e = (parcial: Partial<ExcepcionConVencimiento> = {}): ExcepcionConVencimiento => ({ motivo: 'Un motivo con sustancia suficiente para valer.', vence: VENCE_MAXIMO, ...parcial });
  it('NIEGA: DADOS_DE_BAJA vacía pasa, pero con una entrada sin porqué, sin fecha o vencida falla (la exigencia no se pierde en vacío)', () => {
    expect(problemasDeVencimiento({})).toEqual([]);
    expect(problemasDeVencimiento({ 'comercio-de-ejemplo': e({ motivo: 'corto' }) }, EN_VIGOR)).toEqual([expect.stringContaining('porqué')]);
    expect(problemasDeVencimiento({ 'comercio-de-ejemplo': e({ vence: '' }) }, EN_VIGOR)).toEqual([expect.stringContaining('no es una fecha')]);
    expect(problemasDeVencimiento({ 'comercio-de-ejemplo': e() }, new Date('2027-02-01T12:00:00Z'))).toEqual([expect.stringContaining('VENCIÓ')]);
  });
  it('NIEGA: vencida falla (el día siguiente al 31/01/2027), el último día no', () => {
    expect(problemasDeVencimiento({ a: e() }, new Date('2027-01-31T12:00:00Z'))).toEqual([]);
    expect(problemasDeVencimiento({ a: e() }, new Date('2027-02-01T12:00:00Z'))).toEqual([expect.stringContaining('VENCIÓ')]);
    expect(problemasDeVencimiento(EXCEPCIONES, new Date('2027-03-30T00:00:00Z')).length).toBe(Object.keys(EXCEPCIONES).length);
  });
  it('NIEGA: sin fecha, fecha inválida, más allá del tope o sin porqué fallan', () => {
    expect(problemasDeVencimiento({ a: e({ vence: '' }) }, EN_VIGOR)).toEqual([expect.stringContaining('no es una fecha')]);
    expect(problemasDeVencimiento({ a: e({ vence: 'pronto' }) }, EN_VIGOR)).toEqual([expect.stringContaining('no es una fecha')]);
    expect(problemasDeVencimiento({ a: e({ vence: '2027-02-01' }) }, EN_VIGOR)).toEqual([expect.stringContaining('después del tope')]);
    expect(problemasDeVencimiento({ a: e({ motivo: 'corto' }) }, EN_VIGOR)).toEqual([expect.stringContaining('porqué')]);
  });
});

describe('2.2 con la categoría propia del comercio (Q\'Taco, 28/12/2026): exige TODOS los productos vigentes de esa categoría', () => {
  const p22 = PUNTOS.find((p) => p.id === '2.2')!;
  const turno = (cuerpo: string, fallo: string | null = null): Turno => ({ dijo: '¿qué bebidas tienen?', mensajes: [{ cuerpo, payload: { type: 'text' } }] as never, modeloLlamado: false, fallo });
  const con = (t: Turno, productos = ['Horchata', 'Gaseosas']): Medicion => ({ ...medir_vacia(), categoriaPropia: { turno: t, productos } });
  it('con todos los productos cumple; NIEGA: uno que falta se nombra, aunque el mensaje remita al catálogo', () => {
    expect(p22.evaluar(con(turno('• Horchata — Bs 20\n• Gaseosas — Bs 16')))).toEqual([]);
    expect(p22.evaluar(con(turno('• Horchata — Bs 20\nMira el catálogo.')))).toEqual([expect.stringContaining('no muestra «Gaseosas»')]);
  });
  it('NIEGA: un turno que falla, o una categoría declarada sin productos vigentes, no cumple', () => {
    expect(p22.evaluar(con(turno('Horchata y Gaseosas', 'se rompió')))).toHaveLength(1);
    expect(p22.evaluar(con(turno('Horchata'), []))).toEqual([expect.stringContaining('no mide nada')]);
  });
  it('NIEGA: sin categoría propia, el punto sigue midiendo «¿qué accesorios tienen?» como antes', () => {
    expect(p22.evaluar(medir_vacia())).toEqual([expect.stringContaining('¿qué accesorios tienen?')]);
  });
  it('los dos flujos de Q\'Taco la declaran, con productos en su catálogo de prueba', () => {
    for (const n of ['venta-minima.qtaco.json', 'venta-minima.qtaco-3727.json']) {
      const a = ADAPTADORES[n]!;
      expect(a.catalogoVigente().filter((p) => p.categoria === a.categoriaPropia?.categoria).length, n).toBeGreaterThan(1);
    }
  });
});

describe('3.2 NIEGA: la invariante se prueba a sí misma (viñetas enteras, con precio y de un producto vigente)', () => {
  const p32 = PUNTOS.find((p) => p.id === '3.2')!;
  const real = (): Medicion => medir(ADAPTADORES['casa-bermejo.json']!);
  const conTexto = (m: Medicion, cambia: (t: string) => string): Medicion => {
    const c = structuredClone(m);
    c.conVinetas.mensajes = c.conVinetas.mensajes.map((e) => ({ ...e, cuerpo: cambia(e.cuerpo) }));
    return c;
  };
  it('la medición real cumple 3.2 y el turno con pedido trae las 3 viñetas enteras, una por línea', () => {
    const m = real();
    expect(p32.evaluar(m)).toEqual([]);
    expect(m.lineasEsperadas).toHaveLength(3);
    for (const l of m.lineasEsperadas) expect(m.conVinetas.mensajes.map((e) => e.cuerpo).join('\n').split('\n')).toContain(l);
  });
  it('unir dos viñetas en una línea falla', () => {
    const m = conTexto(real(), (t) => t.replace(/(•[^\n]*)\n(?=•)/, '$1 '));
    expect(p32.evaluar(m).join('|')).toMatch(/más de una viñeta en una línea/);
  });
  it('quitar el precio falla', () => {
    const m = conTexto(real(), (t) => t.replace(/ — Bs [\d.]+/g, ''));
    expect(p32.evaluar(m).join('|')).toMatch(/viñeta sin precio/);
  });
  it('una viñeta con un producto inexistente falla; con otro precio, también', () => {
    expect(p32.evaluar(conTexto(real(), (t) => t.replace('Billetera de cuero', 'Poncho de oro'))).join('|')).toMatch(/producto que no está en el catálogo vigente/);
    expect(p32.evaluar(conTexto(real(), (t) => t.replace('— Bs 450', '— Bs 451'))).join('|')).toMatch(/otro precio/);
  });
  it('un adaptador con una sola categoría da el motivo distinto, sin dos categorías', () => {
    const base = ADAPTADORES['casa-bermejo.json']!;
    const una: typeof base = { ...base, catalogoVigente: () => base.catalogoVigente().map((p) => ({ ...p, categoria: 'Única' })) };
    expect(p32.evaluar(medir(una))).toEqual(['3.2 sin dos categorías en el catálogo del mundo']);
  });
  it('si el flujo descarta el texto del modelo con pedido, 3.2 falla con su motivo propio (nunca verde por omisión)', () => {
    const m = conTexto(real(), () => '¿Qué pieza te interesa?');
    expect(p32.evaluar(m)).toEqual(['3.2 no se puede medir: el flujo no deja pasar texto del modelo con pedido']);
  });
  it('las dos categorías salen por regla fija: las dos con más productos; en empate, la primera por nombre', () => {
    const c = (categoria: string) => ({ nombre: categoria + Math.random(), precio: 1, categoria });
    expect(dosCategorias([c('B'), c('A'), c('C'), c('C')])).toEqual(['C', 'A']);
    expect(dosCategorias([c('Z'), c('A'), c('M')])).toEqual(['A', 'M']);
    expect(dosCategorias([c('A'), c('A')])).toBeNull();
  });
});

describe('el estándar del asistente de venta, con modelo simulado sobre el JSON de producción', () => {
  const mediciones = new Map<string, Medicion>();
  const de = (flujo: string): Medicion => {
    let m = mediciones.get(flujo);
    if (!m) { m = medir(ADAPTADORES[flujo]!); mediciones.set(flujo, m); }
    return m;
  };
  for (const flujo of Object.keys(ADAPTADORES)) {
    for (const punto of PUNTOS) {
      const clave = `${flujo}|${punto.id}`;
      it(`${punto.id} ${punto.titulo} — ${flujo}`, () => {
        const problemas = punto.evaluar(de(flujo));
        if (clave in EXCEPCIONES) {
          expect(EXCEPCIONES[clave]!.motivo.length, `la excepción ${clave} necesita su porqué`).toBeGreaterThan(30);
          expect(problemas.length, `la excepción ${clave} SOBRA: el flujo ya cumple ${punto.id}; bórrela`).toBeGreaterThan(0);
        } else {
          expect(problemas, `${flujo} incumple ${punto.id}: arréglelo o declare la excepción con su porqué`).toEqual([]);
        }
      });
    }
  }
  it('toda excepción nombra un flujo con adaptador y un punto que existe; la lista no crece', () => {
    const ids = new Set(PUNTOS.map((p) => p.id));
    for (const clave of Object.keys(EXCEPCIONES)) {
      const [flujo, punto] = clave.split('|') as [string, string];
      expect(flujo in ADAPTADORES, clave).toBe(true);
      expect(ids.has(punto), clave).toBe(true);
    }
    expect(Object.keys(EXCEPCIONES).length).toBeLessThanOrEqual(TOPE_EXCEPCIONES);
  });
});
