/**
 * Q'TACO, SEGUNDA RONDA DEL ESTÁNDAR (29/11/2026): PARIDAD FRASE POR FRASE CON `main`.
 *
 * La compuerta independiente encontró que «quiero un X» y «¿tienen X?» se contestaban con «no figura» ANTES de la respuesta por intención y le quitaban «Escribir al local» a reclamos y pedidos
 * de un responsable. Regla: lo que ya tenía respuesta en `main` (reclamo, persona, horario, dirección, delivery, promociones, identidad, respuesta por intención, «menú») responde EXACTAMENTE igual;
 * «no figura» solo para una pieza que se pide como producto. Cada frase se corre en «hola» + la frase, con la respuesta por intención ACTIVA (como está en producción) e INACTIVA, y se compara con lo que
 * contestó `main`: capturado en `fixtures/venta-minima-qtaco-main-frases.json` (`VM_GENERAR_MAIN=1` + `VM_JSON_MAIN` y `VM_JSON_MAIN_3727` lo vuelven a capturar; con esas dos variables y sin la bandera se corre `main` en vivo).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Flujo, J } from './lib/flujo';
import type { Enviado, ResultadoTurno } from './lib/n8n-de-mentira';
import { crear, leer, panel, QTACO, texto, turno } from './lib/venta-minima-mundo';

const ENLACE = 'https://catalogo.ejemplo.test/c/q-taco';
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
const RL: J = {
  activo: true,
  acuse: '¡Gracias a ti! 🌮 Aquí estoy si necesitas algo más.',
  textoSeguimiento: 'El seguimiento del pedido lo hace directamente el local. Si quieres consultarlo, toca «Escribir al local».',
  textoRechazo: 'Eso no lo puedo responder por aquí.',
  textoHumor: 'Mejor te cuento qué te puedo ofrecer. ¿Qué te gustaría hacer?',
  textoQueja: 'Lamento que hayas tenido esa experiencia. Si quieres contárselo al local, toca «Escribir al local».',
};

/** Las frases donde la rama NO debe cambiar nada respecto de `main`, con la intención que el modelo (simulado) daría con la respuesta por intención activa. */
export const IGUAL_QUE_MAIN: Array<[string, string, ('rl' | '')?]> = [
  ['tienen wifi?', 'otro'], ['¿tienen wifi?', 'otro'], ['¿tienen estacionamiento?', 'otro'], ['tienen parqueo?', 'otro'], ['¿hay estacionamiento?', 'otro'], ['necesito un baño', 'otro'],
  ['necesito un gerente', 'queja'], ['quiero un reembolso', 'queja'], ['quiero un supervisor', 'queja'], ['quiero una disculpa', 'queja'], ['quiero un responsable', 'queja'], ['quiero un reclamo', 'queja'],
  ['quiero un televisor', 'otro', 'rl'], ['busco un trabajo', 'otro'], ['necesito un empleo', 'otro'], ['quiero un humano', 'otro'], ['quiero un asesor', 'otro'],
  ['quiero una factura', 'otro'], ['quiero un descuento', 'otro'], ['necesito un número', 'otro'],
  ['¿tienen menú?', 'carta'], ['tienen menu?', 'carta'], ['¿hay menú?', 'carta'], ['¿qué menú tienen?', 'carta'], ['que menu tienen', 'carta'],
  ['a qué hora abren', 'horario'], ['dónde quedan', 'direccion'], ['hacen delivery', 'modalidades'], ['tienen promociones', 'carta'], ['eres una persona?', 'identidad'], ['quiero hablar con una persona', 'otro'],
];
/** Frases que SÍ pidieron una pieza y hoy contestan «no figura» (solo con la respuesta por intención INACTIVA; con ella activa las toma el modelo, como en `main`). */
export const NO_FIGURA: string[] = ['quiero una pizza', 'quiero un sushi', 'quisiera una hamburguesa', 'quiero unas alitas'];

type Foto = { n: number; mensajes: Array<{ tipo: string; cuerpo: string; botones: string[] }>; extraer: number; avisos: number };
const botonesDe = (e: Enviado): string[] => {
  const i = e.payload['interactive'] as J | undefined;
  if (!i) return [];
  const a = (i['action'] ?? {}) as J;
  if (i['type'] === 'button') return ((a['buttons'] ?? []) as J[]).map((b) => String((b['reply'] as J)['title']));
  if (i['type'] === 'cta_url') return [String((a['parameters'] as J)['display_text'])];
  if (i['type'] === 'list') return ((a['sections'] ?? []) as J[]).flatMap((s) => ((s['rows'] ?? []) as J[]).map((r) => String(r['title'])));
  return [];
};
const foto = (t: ResultadoTurno): Foto => ({
  n: t.mensajes.length,
  mensajes: t.mensajes.map((e) => ({ tipo: `${e.payload['type']}/${String((e.payload['interactive'] as J | undefined)?.['type'] ?? '')}`, cuerpo: e.cuerpo, botones: botonesDe(e) })),
  extraer: t.llamadas.extraer.length,
  avisos: t.avisos.length,
});

function correr(flujo: Flujo, frase: string, rl: boolean, intencion: string): Foto {
  const w = crear({}, flujo, {}, { 'Traer configuración': () => ({ statusCode: 200, body: { ...panel(), catalogo: CARTA, catalogoWeb: { activo: true, enlace: ENLACE }, ...(rl ? { respuestaLibre: RL } : {}) } }) });
  w.estado.extraccion = { intencion };
  turno(w, texto('hola'));
  return foto(turno(w, texto(frase), true));
}

const MAIN_QTACO = process.env['VM_JSON_MAIN'] ? (JSON.parse(readFileSync(process.env['VM_JSON_MAIN'], 'utf8')) as Flujo) : null;
const MAIN_3727 = process.env['VM_JSON_MAIN_3727'] ? (JSON.parse(readFileSync(process.env['VM_JSON_MAIN_3727'], 'utf8')) as Flujo) : null;
const RUTA = new URL('./fixtures/venta-minima-qtaco-main-frases.json', import.meta.url);
type Captura = Record<string, Record<string, Foto>>;
const clave = (frase: string, rl: boolean): string => `${rl ? 'rl' : 'sin-rl'}|${frase}`;
function capturar(flujo: Flujo): Record<string, Foto> {
  const out: Record<string, Foto> = {};
  for (const rl of [false, true]) for (const [f, i, soloRl] of IGUAL_QUE_MAIN) if (rl || soloRl !== 'rl') out[clave(f, rl)] = correr(flujo, f, rl, i);
  return out;
}
if (process.env['VM_GENERAR_MAIN'] === '1' && MAIN_QTACO && MAIN_3727) {
  writeFileSync(RUTA, JSON.stringify({ qtaco: capturar(MAIN_QTACO), qtaco3727: capturar(MAIN_3727) } satisfies Captura, null, 2) + '\n');
}
const MAIN: Captura = MAIN_QTACO && MAIN_3727 ? { qtaco: capturar(MAIN_QTACO), qtaco3727: capturar(MAIN_3727) } : (JSON.parse(readFileSync(RUTA, 'utf8')) as Captura);

const FLUJOS: Array<[string, Flujo]> = [['qtaco', QTACO], ['qtaco3727', leer('venta-minima.qtaco-3727.json')]];
describe('PARIDAD con main: lo que ya tenía respuesta responde EXACTAMENTE igual (con la respuesta por intención activa e inactiva)', () => {
  for (const [nombre, flujo] of FLUJOS) {
    for (const rl of [false, true]) {
      for (const [frase, intencion, soloRl] of IGUAL_QUE_MAIN) {
        if (!rl && soloRl === 'rl') continue; // «quiero un televisor» sin respuesta por intención: «no figura» (el ejemplo del estándar F3); con ella, como main
        it(`${nombre} · ${rl ? 'con' : 'sin'} respuestaLibre · «${frase}» = main`, () => {
          const antes = MAIN[nombre]![clave(frase, rl)]!;
          expect(correr(flujo, frase, rl, intencion)).toEqual(antes);
        });
      }
    }
  }
});

describe('«no figura» solo para una pieza pedida como producto', () => {
  for (const frase of NO_FIGURA) {
    it(`«${frase}» sin respuestaLibre → «no figura» (sin modelo); con ella, la toma el modelo como en main`, () => {
      const sin = correr(QTACO, frase, false, 'otro');
      expect(sin.mensajes[0]!.cuerpo, frase).toContain('es lo que ofrecemos');
      expect(sin.extraer).toBe(0);
      const con = correr(QTACO, frase, true, 'otro');
      expect(con.mensajes[0]!.cuerpo, frase).not.toContain('lo que ofrecemos');
      expect(con.mensajes[0]!.cuerpo).toBe(RL['textoRechazo']);
    });
  }
});
