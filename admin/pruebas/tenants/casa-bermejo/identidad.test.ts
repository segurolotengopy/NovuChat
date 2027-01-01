/**
 * IDENTIDAD en el esqueleto de Casa Bermejo: la pieza común `Flujos/src/core/texto/identidad.js` (aplicada en `Seguro` a todo texto que sale) pone «con IA» tras «asistente virtual». Costo: 0 mensajes agregados. Se prueba NEGANDO.
 * DECISIÓN DE ANDRES (01/12/2026, PR-2): en Casa Bermejo el saludo dice «asistente virtual» SIN «con IA»; es el dato `saludoConIA: false` de «Config base» (la pieza común no se toca) y por omisión (sin el dato, o con `true`) todo «asistente virtual» sale con «con IA».
 * Ante «¿eres un bot?» el asistente SIEMPRE dice que es una IA (prohibición dura 4 de CLAUDE.md), con el dato en `false` o no.
 */
import { describe, expect, it } from 'vitest';
import { ANA, EXTRANJERO, PRODUCCION, crear, hablar, mTexto } from './mundo';
import type { Flujo, J } from '../../lib/flujo';

const CON_IA = /asistente virtual con IA/;
const SIN_IA = /asistente virtual(?! con IA)/;
const NIEGA = /no soy (un |una )?(bot|ia|robot|inteligencia)|persona real|humano|carne y hueso/i;

describe('el primer mensaje dice que es una IA (dato `saludoConIA: true`, el valor por omisión de la pieza común)', () => {
  const mundo = () => crear({ base: { saludoConIA: true } });
  it('el saludo de la primera respuesta: «asistente virtual con IA»', () => {
    const t = hablar(mundo(), ANA, mTexto('hola'));
    const primero = t.mensajes[0]?.cuerpo ?? '';
    expect(primero).toMatch(CON_IA);
    expect(primero).not.toMatch(SIN_IA);
  });
  it('desde fuera de los países atendidos, el texto fijo también lo dice', () => {
    const t = hablar(mundo(), EXTRANJERO, mTexto('hola'));
    const texto = t.mensajes.map((m) => m.cuerpo ?? '').join('\n');
    expect(texto).toMatch(CON_IA);
    expect(texto).not.toMatch(SIN_IA);
  });
  it('NIEGA: ningún mensaje de la conversación se presenta como «asistente virtual» a secas', () => {
    const m = mundo();
    const t1 = hablar(m, ANA, mTexto('hola'));
    const t2 = hablar(m, ANA, mTexto('quiero ver el catálogo'));
    for (const t of [t1, t2]) for (const x of t.mensajes) expect(x.cuerpo ?? '').not.toMatch(SIN_IA);
  });
  it('sin el dato `saludoConIA` (se quita del dato versionado) también sale «con IA»: la IA se declara por omisión', () => {
    const t = hablar(crear({ base: { saludoConIA: undefined } }), ANA, mTexto('hola'));
    expect(t.mensajes[0]?.cuerpo ?? '').toMatch(CON_IA);
  });
});

describe('el dato REAL de Casa Bermejo (`saludoConIA: false`): el saludo dice «asistente virtual» a secas y, si le preguntan, que es una IA', () => {
  it('el saludo de la primera respuesta NO dice «con IA»', () => {
    const t = hablar(crear(), ANA, mTexto('hola'));
    const primero = t.mensajes[0]?.cuerpo ?? '';
    expect(primero).toMatch(/asistente virtual/);
    expect(primero).not.toMatch(/con IA/);
  });
  it('NIEGA: el saludo mínimo de un plan desconocido declara la IA siempre, también con `saludoConIA: false` (el interruptor solo afecta al saludo normal)', () => {
    // Un flujo de prueba cuyo «Armar mensajes» recibe un plan que no existe: sale la presentación mínima de respaldo.
    const flujo = JSON.parse(JSON.stringify(PRODUCCION)) as Flujo;
    const n = (flujo.nodes as unknown as J[]).find((x) => x['name'] === 'Armar mensajes') as J;
    const p = n['parameters'] as J;
    const ORIGINAL = 'const d = tprDecision(CN_TENANT, cnPrimero, c.ficha, c.ahora) || vxResolver(c);';
    expect(String(p['jsCode'])).toContain(ORIGINAL);
    p['jsCode'] = String(p['jsCode']).replace(ORIGINAL, "const d = Object.assign({}, vxResolver(c), { tipo: 'plan_que_no_existe' });");
    for (const saludoConIA of [false, true]) {
      const t = hablar(crear({ flujo, base: { saludoConIA } }), ANA, mTexto('hola'));
      const texto = t.mensajes.map((x) => x.cuerpo ?? '').join('\n');
      expect(texto, String(saludoConIA)).toBe('Hola, soy el asistente virtual con IA.');
    }
  });
  it('NIEGA: ante «¿eres un bot?»,«¿hablo con una IA?» y «¿eres una persona real?» responde que es una inteligencia artificial y no lo niega', () => {
    for (const p of ['¿Eres un bot?', '¿Hablo con una IA?', '¿Eres una persona real?', 'eres humano?']) {
      const t = hablar(crear(), ANA, mTexto(p));
      const texto = t.mensajes.map((x) => x.cuerpo ?? '').join('\n');
      expect(texto, p).toMatch(/inteligencia artificial/);
      expect(texto, p).not.toMatch(NIEGA);
    }
  });
});
