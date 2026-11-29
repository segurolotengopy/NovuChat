/**
 * MEDICIÓN del Demo B contra el estándar del asistente de venta (encargo del 28/11/2026). NO registra el flujo en `ADAPTADORES` ni lo quita de `SIN_ADAPTADOR`
 * (eso es de `core/ux/estandar-venta.ts`, que este archivo no toca): corre `medir` y `PUNTOS` con el adaptador propio (`./adaptador-estandar.ts`, que ejecuta los nodos
 * reales del JSON de producción con el modelo simulado) y deja cada incumplimiento a la vista.
 *
 * Un punto que el flujo incumple hoy se declara en `INCUMPLE_HOY` con el MENSAJE EXACTO que salió, y la prueba lo EXIGE tal cual: si el flujo se arregla, la prueba falla
 * («SOBRA») y se borra la línea. Nada se desactiva ni se excusa. NO se arregla el flujo aquí.
 *
 * Cómo se lee: el modelo simulado dice lo que la prueba le manda (incluso «No encuentro eso en nuestro catálogo.»); lo que se mide es lo que el cliente RECIBE
 * (`Responder al cliente`, `Responder con botón`, `Enviar QR de cobro`). Con el agente real el texto lo escribe Gemini; el estándar exige que el CÓDIGO lo impida
 * (el prompt no es una barrera), por eso un modelo que niega el catálogo y el flujo que deja pasar el texto es un incumplimiento del flujo, no de la prueba.
 */
import { describe, expect, it } from 'vitest';
import { ENLACE, PIDE_LISTADO, PUNTOS, medir, type Medicion } from '../../core/ux/estandar-venta';
import { adaptadorDemoB as a } from './adaptador-estandar';

const NIEGA = 'No encuentro eso en nuestro catálogo.';
const TEXTO_LARGO = 'Con gusto te ayudo. Tenemos muchas piezas. Todas son hechas a mano. Puedes pedir la que quieras. Dime cuál te interesa.';
const SIN_LISTA = 'no responde con el catálogo (ni lista, ni botón, ni viñetas)';

/** Punto → los problemas exactos que el flujo tiene HOY (los que `medir` + `PUNTOS` devuelven). Los puntos que no figuran cumplen. */
export const INCUMPLE_HOY: Record<string, string[]> = {
  '1.1': PIDE_LISTADO.flatMap((g) => [`«${g}» niega el catálogo: «${NIEGA}»`, `«${g}» ${SIN_LISTA}`]),
  '1.2': [
    'el saludo no trae el botón del catálogo',
    '«catálogo» no trae el botón del catálogo',
    'una pieza que no existe no remite al botón del catálogo',
    'con un QR en curso, «catálogo» no trae el botón (el botón sale SIEMPRE que lo pidan)',
  ],
  '2.2': ['«¿qué accesorios tienen?» ni muestra todos los productos de la categoría ni remite expresamente al catálogo'],
  '2.3': ['«¿qué tienen?» no sale como lista interactiva', 'sin lista no hay toque que resolver'],
  '3.1': [`«hola, quiero información de las piezas»: párrafo con más de 2 oraciones: «${TEXTO_LARGO.slice(0, 50)}…»`],
  // 3.2: `medir` marca «no se puede medir» porque su `modeloLlamado` solo mira el nodo `Conversar con el modelo` y el Demo B tiene `AI Agent NovuChat`. Es un límite de
  // la medición, no un incumplimiento del flujo; el punto se mide de verdad en «3.2 con el criterio del agente» más abajo.
  '3.2': ['3.2 no se puede medir: el flujo no deja pasar texto del modelo con pedido'],
  '4.2': ['el saludo sale solo como texto, sin botones ni lista'],
};

const m: Medicion = medir(a);

describe('el Demo B frente al estándar del asistente de venta (sin registrar; incumplimientos declarados)', () => {
  it('la medición corre sobre el JSON de producción sin romperse: ningún turno falla y el catálogo del mundo tiene dos categorías', () => {
    const turnos = [m.saludo, m.pideCatalogo, m.noEncuentra, m.conQr, m.categoria, m.listado, m.textoLargo, m.conVinetas, ...m.listados, ...m.toquesViejos];
    expect(turnos.filter((t) => t.fallo).map((t) => `${t.dijo}: ${t.fallo}`)).toEqual([]);
    expect(turnos.every((t) => t.mensajes.length === 1)).toBe(true);
    expect(m.categorias).not.toBeNull();
  });
  for (const p of PUNTOS) {
    const declarado = p.id in INCUMPLE_HOY;
    it(`${p.id} ${p.titulo} — ${declarado ? 'INCUMPLE HOY (declarado con su mensaje exacto)' : 'cumple'}`, () => {
      const problemas = p.evaluar(m);
      if (process.env['VER_MEDICION'] === '1') console.log(`[${p.id}] ${problemas.length ? problemas.join('\n   ') : 'cumple'}`);
      if (declarado) expect(problemas, `«${p.id}» ya no incumple (o cambió el mensaje): SOBRA la declaración o hay que actualizarla`).toEqual(INCUMPLE_HOY[p.id]);
      else expect(problemas).toEqual([]);
    });
  }
});

describe('escenarios propios del Demo B que `medir` no cubre (el flujo tiene un agente, no «Conversar con el modelo»)', () => {
  const agenteCorrio = (r: unknown): boolean => (r as { ejecutados: Set<string> }).ejecutados.has('AI Agent NovuChat');
  const enviados = (r: unknown): { nodo: string; tipo: string; cuerpo: string }[] => (r as { mensajes: { nodo: string; tipo: string; cuerpo: string }[] }).mensajes;

  it('3.2 con el criterio del agente: el texto del agente con pedido llega ENTERO (encabezado y tres viñetas, una por línea, en orden): CUMPLE', () => {
    const r = a.abrir({ enlace: ENLACE, texto: ['Te sirven estas opciones:', ...m.lineasEsperadas].join('\n'), conPedido: true }).decir(a.mTexto(`cuánto cuesta ${a.piezaEnPedido().toLowerCase()}`));
    expect(agenteCorrio(r)).toBe(true);
    const c = structuredClone(m);
    c.conVinetas.modeloLlamado = true; // el agente corrió (verificado arriba): `medir` solo reconoce el nodo `Conversar con el modelo`
    expect(PUNTOS.find((p) => p.id === '3.2')!.evaluar(c)).toEqual([]);
    expect(enviados(r)[0]!.cuerpo.split('\n')).toEqual(['Te sirven estas opciones:', ...m.lineasEsperadas]);
  });

  it('2.3 INCUMPLE HOY: un toque de lista viejo (pro:, cat:, mas:cats:) LLEGA AL AGENTE y recibe lo que el agente diga, no una respuesta clara por código', () => {
    for (const id of ['pro:ya-no-existe', 'cat:ya-no-existe', 'mas:cats:99']) {
      const r = a.abrir({ enlace: ENLACE, texto: 'Con gusto. ¿Qué pieza te interesa?' }).decir(a.mLista(id, 'x'));
      expect(agenteCorrio(r), `«${id}» llegó al agente`).toBe(true);
      expect(enviados(r).map((e) => e.cuerpo)).toEqual(['Con gusto. ¿Qué pieza te interesa?']);
    }
  });

  it('1.2 INCUMPLE HOY aun con el modelo cooperando: con [ENVIAR_CATALOGO] y enlace, la dirección sale como TEXTO en el mensaje del agente, no como botón «Ver catálogo»', () => {
    const r = a.abrir({ enlace: ENLACE, texto: 'Mira nuestro catálogo. [ENVIAR_CATALOGO]' }).decir(a.mTexto('catálogo'));
    const e = enviados(r);
    expect(e.map((x) => [x.nodo, x.tipo])).toEqual([['Responder al cliente', 'text']]);
    expect(e[0]!.cuerpo).toContain(ENLACE);
    expect(e.some((x) => x.tipo === 'interactive')).toBe(false);
  });

  it('1.2 INCUMPLE HOY: sin enlace y con [ENVIAR_CATALOGO], el flujo no ofrece catálogo ni botón (solo sigue por chat, sin promesa)', () => {
    const e = enviados(a.abrir({ texto: 'Mira nuestro catálogo. [ENVIAR_CATALOGO]' }).decir(a.mTexto('catálogo')));
    expect(e).toHaveLength(1);
    expect(e[0]!.cuerpo).toContain('Te tomo el pedido por acá mismo');
    expect(e[0]!.cuerpo).not.toContain('http');
  });
});
