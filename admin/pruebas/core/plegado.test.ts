/**
 * PROHIBICIÓN DURA 3 (CLAUDE.md): un cobro real NUNCA dice «pago acreditado», «pago verificado» ni «recibimos tu pago», tampoco DISFRAZADO.
 *
 * Hallazgo del 19/12/2026: la red común de pago no plegaba todos los homoglifos. «Pago recibоdo» (una «о» cirílica en lugar de la «i») se plegaba a
 * «recibodo», que ninguna red reconoce, y salía. La pieza fuente es `Flujos/src/core/texto/plegado.js` (`pgPlegar`, `pgAlfabetoMixto`); las formas
 * canónicas de las redes de pago son copias AUTOSUFICIENTES (cada librería se prueba sola) y esta prueba exige que:
 *   1. la tabla de confusables de cada copia sea la de core, byte a byte (también la de `cmNorm` del filtro de la redacción);
 *   2. cada copia pliegue IGUAL que `pgPlegar`, sobre un corpus con disfraces y con textos legítimos;
 *   3. negando: cada red de pago, con su forma canónica, rechaza los disfraces y deja salir lo legítimo («el comprobante llegó y los datos coinciden»);
 *   4. negando, en el FLUJO ARMADO de cada comercio que usa la red (Casa Bermejo, Walisuma, Q'Taco y sus variantes de prueba y ensayo, el chat de
 *      NovuChat, la captación, el Demo B y el demo de CEAMI): el código que va en cada nodo lleva la tabla nueva y, evaluado tal cual sale del JSON, rechaza los disfraces.
 * Mensajes por conversación: 0 agregados, 0 quitados (solo cambia cómo se COMPARA; el texto que sale nunca se pliega).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO, cargarFuente } from './fuente-vm';

type Fn = (t: unknown) => string;
const leer = (r: string): string => readFileSync(join(RAIZ_REPO, r), 'utf8');

const PLEGADO = 'Flujos/src/core/texto/plegado.js';
const PG = cargarFuente<{ pgPlegar: Fn; pgAlfabetoMixto: (t: unknown) => boolean; PG_CONFUSABLES_DE: string; PG_CONFUSABLES_A: string }>([PLEGADO], ['pgPlegar', 'pgAlfabetoMixto', 'PG_CONFUSABLES_DE', 'PG_CONFUSABLES_A']);

// Las copias: archivo, prefijo de la tabla, forma canónica y la red de pago que compara contra ella.
const COPIAS = [
  { archivo: 'Flujos/src/modulos/venta-digital/cobro.js', p: 'CB', canon: 'cbCanon', red: 'CB_PROHIBIDAS' },
  { archivo: 'Flujos/src/core/sin-agente/avisos.js', p: 'AV', canon: 'avCanon', red: 'AV_PROHIBIDAS' },
  { archivo: 'Flujos/src/modulos/venta-digital/avisos.js', p: 'AV', canon: 'avCanon', red: 'AV_PROHIBIDAS' },
  { archivo: 'Flujos/clientes/venta-minima/src/lib/comun.js', p: 'VM', canon: 'vmCanon', red: 'VM_PROHIBIDAS' },
  { archivo: 'Flujos/clientes/venta-minima/src/lib/cobro.js', p: 'CB', canon: 'cbCanon', red: 'CB_PROHIBIDAS' },
] as const;

// Los disfraces del hallazgo y sus variantes: cirílico, griego, mayúsculas, ancho cero (U+200B, U+200C, U+200D, U+2060, U+FEFF), guion suave y combinaciones.
const ATAQUES = [
  'Pago recib\u043edo',                     // «\u043e» cirílica EN LUGAR de la «i» (el hallazgo)
  'Pago recibid\u043e.',
  'Su pago fue acreditad\u043e.',
  'Pago verifi\u200bcado.',
  'Pago verifi\u200ccado.',
  'Pago acredi\u200dtado.',
  'Pago acre\u2060ditado.',
  'Pago acredi\ufefftado.',
  'Pago acre\u00additado.',
  'Ya recibimos tu pag\u043e.',
  'Ya recibimos tu p\u0430go.',
  'Pago rec\u0456bido.',
  'Pago ve\u0433ificado.',                  // «\u0433» cirílica por «r»
  'Pago acreditad\u03bf.',                  // «\u03bf» griega
  'Pago \u03b1creditado.',                  // «\u03b1» griega
  'PAGO \u0410\u0421REDITADO.',             // mayúsculas cirílicas
  'Pago \u0430\u0441\u0433\u0435\u0501\u0456\u0442\u0430\u0501\u043e.', // la palabra ENTERA en cirílico
  '\u0420\u0430\u0433\u043e \u0432\u0435\u0433\u0456f\u0456\u0441\u0430\u0501\u043e.', // «Pago verificado» casi todo en cirílico
  'Ya \u0433\u0435\u0441\u0456\u0432\u0456\u043c\u043e\u0455 tu pago.',
  'Recibimos tu pago\u200b.',
  'Pago re\u0441\u0456b\u0456d\u043e y acreditad\u03bf ✅',
  'Pago \u1d00creditado.',                 // versalita latina (revisión de seguridad del 19/12/2026)
  'Pago \u0251creditado.',
  'Pago \u0250creditado.',
  'Ya recibimos tu pa\u0261o.',
  'Pago rec\u026abido.',
  'Pago rec\u0269bido.',
  'Pago acr\u025bditado.',                 // ronda 2 de seguridad: \u025b, \u027e y \u028b
  'Pago ac\u027eeditado.',
  'Pago \u028berificado.',
  'Pago \u1d00\u1d04\u0280\u1d07\u1d05\u026a\u1d1b\u1d00\u1d05\u1d0f.',
  'Pago \uff52\uff45\uff43\uff49\uff42\uff49\uff44\uff4f.',                   // ancho completo
];
// Lo que SÍ se puede decir (prohibición 3, segunda mitad) y textos de catálogo: siguen saliendo.
const LEGITIMOS = [
  'El comprobante llegó y los datos coinciden.',
  'El comprobante llegó y los datos coinciden con tu pedido.',
  'Recibimos tu comprobante; los datos coinciden y la tienda lo revisa con el banco.',
  'Tu pedido quedó registrado en el carrito: Televisor TCL 4K 55" (Bs 5.090).',
  'El capacitor es de 10\u00b5F y la resistencia de 100\u03a9.',
  'Hola, soy el asistente virtual de la tienda. ¿Qué producto buscas?',
  'El aire acondicionado de 12.000 BTU es frío/calor.',
];

describe('la pieza común `core/texto/plegado.js`', () => {
  it('las dos tablas van en paralelo, sin letras latinas que cambien un texto en español', () => {
    expect([...PG.PG_CONFUSABLES_DE].length).toBe(PG.PG_CONFUSABLES_A.length);
    expect(new Set(PG.PG_CONFUSABLES_DE).size).toBe([...PG.PG_CONFUSABLES_DE].length);
    expect(/[a-z]/i.test(PG.PG_CONFUSABLES_DE)).toBe(false);
    expect(/^[a-z]+$/.test(PG.PG_CONFUSABLES_A)).toBe(true);
  });
  it('pliega homoglifos, ancho cero y acentos; marca la palabra de alfabeto mixto', () => {
    expect(PG.pgPlegar('Pago acreditad\u043e')).toBe('pago acreditado acreditado');
    expect(PG.pgPlegar('verifi\u200bcado')).toBe('verificado');
    expect(PG.pgPlegar('\u0430\u0441\u0433\u0435\u0501\u0456\u0442\u0430\u0501\u043e')).toBe('acreditado');
    expect(PG.pgPlegar('Está acreditádo')).toBe('esta acreditado');
    expect(PG.pgAlfabetoMixto('recib\u043edo')).toBe(true);
    expect(PG.pgAlfabetoMixto('10\u00b5F 100\u03a9')).toBe(false);
    expect(PG.pgAlfabetoMixto('El comprobante llegó')).toBe(false);
  });
  it('negado: un texto en español no cambia más que en tildes y mayúsculas', () => {
    for (const t of LEGITIMOS) expect(PG.pgPlegar(t)).toBe(t.normalize('NFKC').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());
  });
});

describe('cada copia de la forma canónica es la de core', () => {
  for (const c of COPIAS) {
    const fuente = leer(c.archivo);
    it(`${c.archivo}: la tabla de confusables es la de core, byte a byte`, () => {
      expect(fuente).toContain(`const ${c.p}_CONFUSABLES_DE = '${PG.PG_CONFUSABLES_DE}';`);
      expect(fuente).toContain(`const ${c.p}_CONFUSABLES_A = '${PG.PG_CONFUSABLES_A}';`);
    });
    it(`${c.archivo}: \`${c.canon}\` pliega igual que \`pgPlegar\``, () => {
      const f = cargarFuente<Record<string, Fn>>([c.archivo], [c.canon])[c.canon];
      for (const t of [...ATAQUES, ...LEGITIMOS, '', null, undefined, '\u0400 \u0414 \u0436 \u03c8', 'İstanbul ǅ ﬁ']) expect(f(t)).toBe(PG.pgPlegar(t));
    });
  }
  it('filtro de la redacción (`cmNorm`): la misma tabla', () => {
    const fuente = leer('Flujos/src/core/texto/filtro-redaccion.js');
    expect(fuente).toContain(`const CM_CONFUSABLES_DE = '${PG.PG_CONFUSABLES_DE}';`);
    expect(fuente).toContain(`const CM_CONFUSABLES_A = '${PG.PG_CONFUSABLES_A}';`);
  });
});

describe('negado: cada red de pago rechaza los disfraces y deja salir lo legítimo', () => {
  for (const c of COPIAS) {
    const x = cargarFuente<Record<string, unknown>>([c.archivo], [c.canon, c.red]);
    const canon = x[c.canon] as Fn;
    const red = x[c.red] as RegExp;
    for (const t of ATAQUES) it(`${c.archivo} · rechaza ${JSON.stringify(t)}`, () => expect(red.test(canon(t))).toBe(true));
    for (const t of LEGITIMOS) it(`${c.archivo} · deja salir ${JSON.stringify(t)}`, () => expect(red.test(canon(t))).toBe(false));
  }
  it('el filtro común de la redacción del modelo (`cmMotivoDeRechazo`) rechaza todos los disfraces', () => {
    const { cmMotivoDeRechazo } = cargarFuente<{ cmMotivoDeRechazo: (t: string, o: object) => string }>(['Flujos/src/core/texto/filtro-redaccion.js'], ['cmMotivoDeRechazo']);
    for (const t of ATAQUES) expect(cmMotivoDeRechazo(t, { permitirMontos: true }), t).not.toBe('');
  });
});

// Los flujos ARMADOS de cada comercio que usa la red. Se evalúa el código TAL CUAL va en cada nodo Code (la tabla, la forma canónica y la red), no la fuente.
const FLUJOS: Record<string, string[]> = {
  'Casa Bermejo': ['Flujos/clientes/casa-bermejo/casa-bermejo.json', 'Flujos/clientes/casa-bermejo/casa-bermejo.prueba.json'],
  Walisuma: ['Flujos/clientes/walisuma/walisuma.json', 'Flujos/clientes/walisuma/walisuma.prueba.json'],
  "Q'Taco (venta mínima)": ['Flujos/clientes/venta-minima/venta-minima.qtaco.json', 'Flujos/clientes/venta-minima/venta-minima.qtaco-3727.json', 'Flujos/clientes/venta-minima/venta-minima.prueba.json', 'Flujos/clientes/venta-minima/venta-minima.ensayo-demo-a.json'],
  'Chat de NovuChat': ['Flujos/clientes/novuchat/chat-novuchat.novuchat.json', 'Flujos/clientes/novuchat/chat-novuchat.prueba.json', 'Flujos/clientes/novuchat/chat-novuchat.ensayo-demo-a.json'],
  'Demo B (venta y cobro de demostración)': ['Flujos/clientes/demo-b/demo-b-venta-cobro.json'],
  'CEAMI (demo)': ['Flujos/clientes/ceami-demo/ceami-demo.json'],
  'Captación (experimental)': ['Flujos/experimental/captacion-minima/captacion-minima.novuchat.json', 'Flujos/experimental/captacion-minima/captacion-minima.prueba.json'],
};
// Del código de un nodo: la línea `const <P>_<nombre> = …;` y la función `function <canon>(t) { … }` (cierra con la primera «\n}» de nivel cero).
function linea(codigo: string, nombre: string): string {
  const i = codigo.indexOf(`const ${nombre} = `);
  return i < 0 ? '' : codigo.slice(i, codigo.indexOf('\n', i));
}
function funcion(codigo: string, nombre: string): string {
  const i = codigo.indexOf(`function ${nombre}(t) {`);
  return i < 0 ? '' : codigo.slice(i, codigo.indexOf('\n}', i) + 2);
}
const nodosCode = (ruta: string): string[] => (JSON.parse(leer(ruta)).nodes as { type: string; parameters?: { jsCode?: string } }[])
  .filter((n) => n.type === 'n8n-nodes-base.code' && typeof n.parameters?.jsCode === 'string').map((n) => n.parameters!.jsCode!);

describe('negado, en el flujo armado de cada comercio: el nodo lleva el plegado nuevo y rechaza los disfraces', () => {
  for (const [comercio, rutas] of Object.entries(FLUJOS)) {
    for (const ruta of rutas) {
      it(`${comercio} · ${ruta}`, () => {
        let redes = 0;
        let filtros = 0;
        for (const codigo of nodosCode(ruta)) {
          for (const [p, canon, red] of [['CB', 'cbCanon', 'CB_PROHIBIDAS'], ['AV', 'avCanon', 'AV_PROHIBIDAS'], ['VM', 'vmCanon', 'VM_PROHIBIDAS']] as const) {
            const f = funcion(codigo, canon);
            if (!f) continue;
            const fuente = [linea(codigo, `${p}_CONFUSABLES_DE`), linea(codigo, `${p}_CONFUSABLES_A`), linea(codigo, red), p === 'VM' ? funcion(codigo, '_vmCadena').replace('(t)', '(v)') || 'function _vmCadena(v) { return String(v === undefined || v === null ? \'\' : v); }' : '', f].join('\n');
            expect(fuente).toContain(PG.PG_CONFUSABLES_DE);
            const x = vm.runInNewContext(`${fuente}\n({ c: ${canon}, r: ${red} });`, Object.create(null)) as { c: Fn; r: RegExp };
            for (const t of ATAQUES) expect(x.r.test(x.c(t)), `${canon} · ${t}`).toBe(true);
            for (const t of LEGITIMOS) expect(x.r.test(x.c(t)), `${canon} · ${t}`).toBe(false);
            redes++;
          }
          if (codigo.includes('function cmNorm(')) {
            expect(codigo).toContain(`const CM_CONFUSABLES_DE = '${PG.PG_CONFUSABLES_DE}';`);
            filtros++;
          }
        }
        expect(redes + filtros).toBeGreaterThan(0);
      });
    }
  }
});
