/**
 * AYUDA Y MANUAL DE LA CONSOLA (`web/src/central/lib/ayuda.ts`).
 *
 * Lo que se hace cumplir, negando:
 *  - ninguna pantalla sin ayuda: cada ruta de `App.tsx` y cada pestaña del registro tiene su sección;
 *  - la ayuda no miente sobre los rótulos: cada nombre entre «» que no sea «Próximamente» existe tal cual en el
 *    código de la consola (si alguien renombra un botón, esto falla);
 *  - es texto para el cliente: de usted, sin tuteo ni voseo;
 *  - el manual le muestra a cada quien las pantallas de su menú, y a nadie las del operador de NovuChat;
 *  - el botón está en la cabecera (todas las pantallas) y el manual en el menú.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { IDS_MODULOS, pestanasDe } from '../../functions/src/registro.ts';
import { tramoDeTitulo } from '../../web/src/core/lib/tramoDeTitulo.ts';
import { AYUDA_DEL_MANUAL, SECCIONES_DE_AYUDA, ayudaDe, seccionDelInicio, seccionesPara } from '../../web/src/central/lib/ayuda.ts';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'src');
const APP = readFileSync(join(WEB, 'App.tsx'), 'utf8');

/** Todo el código de la consola menos la propia ayuda, más el registro (de ahí salen los títulos de las pestañas). */
function fuentes(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    if (statSync(ruta).isDirectory()) return fuentes(ruta);
    // Fuera la propia ayuda y sus dos vistas: un rótulo no se respalda con el texto que lo cita.
    const propia = ['lib/ayuda.ts', 'componentes/Ayuda.tsx', 'paginas/Manual.tsx'].some((f) => ruta.endsWith(join(...f.split('/'))));
    return /\.tsx?$/.test(n) && !propia ? [ruta] : [];
  });
}
const CODIGO = [...fuentes(WEB), join(WEB, '..', '..', 'functions', 'src', 'registro.ts'),
  join(WEB, '..', '..', 'functions', 'src', 'central', 'reclamos.ts')]
  .map((f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } }).join('\n')
  // Sin comentarios: un rótulo que solo vive en un comentario no está en la pantalla.
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const todas = [...SECCIONES_DE_AYUDA, AYUDA_DEL_MANUAL];
const textosDe = (s: (typeof todas)[number]): string[] => [
  ...s.resumen, ...(s.pasos ?? []), ...(s.consejos ?? []), ...(s.siFalla ?? []),
  ...(s.elementos ?? []).filter((e) => !e.proximamente).flatMap((e) => [e.que]),
];

describe('ayuda · ninguna pantalla sin su sección', () => {
  // Rutas que solo desvían a otra pantalla (nombres viejos): no son pantallas.
  const DESVIOS = new Set(['uso', 'cierres', 'funcionarios']);
  const rutas = [...APP.matchAll(/<Route path="([^"*]+)"/g)].map((m) => m[1] ?? '');

  it('App.tsx declara rutas y la lista se lee bien', () => {
    expect(rutas.length).toBeGreaterThan(20);
    expect(rutas).toContain('/negocio/:tenantId/conversaciones/:conversacionId?');
  });

  for (const ruta of rutas) {
    const limpia = ruta.replace(/\/:conversacionId\?$/, '').replace(':tenantId', 't');
    const tramo = tramoDeTitulo(limpia);
    if (DESVIOS.has(tramo)) continue;
    it(`${ruta} tiene ayuda`, () => {
      const s = ayudaDe(tramo);
      expect(s, `falta la sección «${tramo}» en lib/ayuda.ts`).not.toBeNull();
      expect(s?.resumen.length).toBeGreaterThan(0);
    });
  }

  it('cada pestaña del registro tiene su sección', () => {
    const pestanas = pestanasDe(IDS_MODULOS);
    expect(pestanas.length).toBeGreaterThan(4);
    for (const p of pestanas) expect(ayudaDe(p.ruta), `pestaña «${p.ruta}» sin ayuda`).not.toBeNull();
  });

  it('una ruta que no existe no inventa ayuda', () => {
    expect(ayudaDe('no-existe')).toBeNull();
    expect(ayudaDe('uso')).toBeNull();
  });

  it('los ids no se repiten y cada sección tiene título y resumen', () => {
    const ids = todas.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of todas) {
      expect(s.titulo.trim()).not.toBe('');
      expect(s.resumen.length).toBeGreaterThan(0);
    }
  });
});

describe('ayuda · los rótulos citados existen en la consola', () => {
  it('cada elemento disponible se llama como en la pantalla', () => {
    for (const s of todas) {
      for (const e of s.elementos ?? []) {
        if (e.proximamente) continue;
        expect(CODIGO.includes(e.nombre), `«${e.nombre}» (${s.id}) no está en el código de la consola`).toBe(true);
      }
    }
  });

  it('cada «cita» de los textos existe en la consola', () => {
    // Citas que no son rótulos de un control: valores de ejemplo o nombres de sección de este mismo manual.
    const NO_SON_ROTULOS = new Set(['Próximamente', 'A consultar']);
    for (const s of todas) {
      for (const t of textosDe(s)) {
        for (const m of t.matchAll(/«([^»]+)»/g)) {
          const cita = m[1] ?? '';
          if (NO_SON_ROTULOS.has(cita)) continue;
          expect(CODIGO.includes(cita), `«${cita}» (${s.id}) no está en el código de la consola`).toBe(true);
        }
      }
    }
  });

  it('lo marcado «Próximamente» lo es de verdad: se anuncia en futuro o con «por ahora»', () => {
    const prox = todas.flatMap((s) => (s.elementos ?? []).filter((e) => e.proximamente));
    expect(prox.length).toBeGreaterThan(0);
    for (const e of prox) expect(e.que, e.nombre).toMatch(/[a-z]á(?![a-záéíóúñ])|por ahora/i);
  });
});

describe('ayuda · es texto para el cliente', () => {
  it('trata de usted: sin tuteo ni voseo', () => {
    const TUTEO = /\b(tu|tus|tú|ti|te|puedes|tienes|quieres|debes|eliges|escribes|tocas|abres|usas|ves|vos|podés|tenés|querés|elegí|tocá|escribí)\b/i;
    for (const s of todas) {
      for (const t of [...textosDe(s), ...(s.elementos ?? []).map((e) => e.que)]) {
        // Los rótulos citados son de la pantalla, no del manual.
        expect(t.replace(/«[^»]+»/g, ''), `${s.id}: ${t}`).not.toMatch(TUTEO);
      }
    }
  });

  it('sin nombres de comercios ni términos internos', () => {
    const INTERNO = /\b(tenant|firestore|n8n|flujo|callable|webhook|bellido|walisuma|bermejo|taco|ceami)\b/i;
    for (const s of todas.filter((x) => !x.soloPropietario)) {
      for (const t of [s.titulo, ...textosDe(s), ...(s.elementos ?? []).map((e) => e.que)]) {
        expect(t, `${s.id}: ${t}`).not.toMatch(INTERNO);
      }
    }
  });
});

describe('ayuda de «/» · sigue a la pantalla que la persona tiene delante', () => {
  it('una cuenta: el tablero; varias: el selector; ninguna: lo general; NovuChat: sus negocios', () => {
    expect(seccionDelInicio({ propietario: false, cuentas: 1 })).toBe('inicio');
    expect(seccionDelInicio({ propietario: false, cuentas: 3 })).toBe('cuentas');
    expect(seccionDelInicio({ propietario: false, cuentas: 0 })).toBe('general-consola');
    expect(seccionDelInicio({ propietario: true, cuentas: 0 })).toBe('negocios');
  });

  it('cada destino existe, y el de quien no tiene un solo negocio está en SU manual', () => {
    for (const q of [{ propietario: false, cuentas: 1 }, { propietario: false, cuentas: 3 }, { propietario: false, cuentas: 0 }, { propietario: true, cuentas: 0 }]) {
      expect(ayudaDe(seccionDelInicio(q))).not.toBeNull();
    }
    const general = seccionesPara({ rol: null, propietario: false, rutasDeModulo: [] }).map((s) => s.id);
    expect(general).toContain('cuentas');
    expect(general).toContain('general-consola');
    expect(general).not.toContain('inicio');
  });

  it('el comercio no lee que entra con Google: esa puerta es de NovuChat', () => {
    for (const s of todas.filter((x) => ['ingresar', 'mi-cuenta', 'cuentas', 'usuarios', 'general-consola', 'general-roles'].includes(x.id))) {
      for (const t of [...textosDe(s), ...(s.elementos ?? []).map((e) => e.que)]) expect(t, s.id).not.toMatch(/google/i);
    }
  });
});

describe('manual · a cada quien las pantallas de su menú', () => {
  const ids = (l: Parameters<typeof seccionesPara>[0]): string[] => seccionesPara(l).map((s) => s.id);

  it('el operador NO ve configuración, usuarios ni cuenta; sí conversaciones y reclamos', () => {
    const v = ids({ rol: 'oper', propietario: false, rutasDeModulo: [] });
    for (const no of ['configuracion', 'usuarios', 'cuenta', 'pagar', 'bitacora', 'contactos', 'bloqueados']) expect(v).not.toContain(no);
    for (const si of ['inicio', 'conversaciones', 'consumo', 'reclamos', 'general-consola', 'mi-cuenta']) expect(v).toContain(si);
  });

  it('una pantalla de módulo NO se lista si el menú del negocio no la trae', () => {
    const sin = ids({ rol: 'admin', propietario: false, rutasDeModulo: [] });
    for (const no of ['agenda', 'pedidos', 'inventario', 'cobros', 'cobro', 'captacion']) expect(sin).not.toContain(no);
    const con = ids({ rol: 'admin', propietario: false, rutasDeModulo: ['agenda', 'cobros', 'cobro'] });
    for (const si of ['agenda', 'cobros', 'cobro']) expect(con).toContain(si);
    expect(con).not.toContain('pedidos');
  });

  it('el operador ve un módulo suyo (pedidos) y NO uno del administrador (agenda) aunque el menú lo traiga', () => {
    const v = ids({ rol: 'oper', propietario: false, rutasDeModulo: ['pedidos', 'agenda'] });
    expect(v).toContain('pedidos');
    expect(v).not.toContain('agenda');
  });

  it('nadie del comercio ve las pantallas del operador de NovuChat; el propietario ve todo', () => {
    const admin = ids({ rol: 'admin', propietario: false, rutasDeModulo: ['agenda'] });
    expect(admin).not.toContain('negocios');
    expect(admin).not.toContain('administrar');
    expect(ids({ rol: null, propietario: true, rutasDeModulo: [] })).toEqual(SECCIONES_DE_AYUDA.map((s) => s.id));
  });

  it('quien no tiene negocio ve solo lo general', () => {
    const v = seccionesPara({ rol: null, propietario: false, rutasDeModulo: [] });
    expect(v.length).toBeGreaterThan(3);
    expect(v.every((s) => s.roles.length === 0 && !s.soloPropietario)).toBe(true);
  });
});

describe('App.tsx · el botón en todas las pantallas y el manual en el menú', () => {
  const cabecera = APP.slice(APP.indexOf('function Cabecera'), APP.indexOf('function Entrada'));

  it('«Ayuda» vive en la cabecera, fuera del menú lateral, y también en «Ingresar»', () => {
    const antesDelMenu = cabecera.slice(0, cabecera.indexOf('<nav id="menu-lateral"'));
    expect(antesDelMenu).toContain('<BotonAyuda tenantId={tenantId}');
    expect(APP.slice(APP.indexOf('function Entrada'))).toContain('<BotonAyuda sinManual />');
  });

  it('cada ruta con pantalla pinta la cabecera (y con ella el botón)', () => {
    const conPantalla = [...APP.matchAll(/<Route path="([^"*]+)" element=\{\s*([^\n]+)/g)]
      .filter((m) => !/Desvio|Entrada/.test(m[2] ?? ''));
    expect(conPantalla.length).toBeGreaterThan(20);
    for (const m of conPantalla) expect(m[2], m[1]).toMatch(/<Cabecera \/>|<Inicio \/>/);
  });

  it('«Manual» está al pie del menú y tiene sus dos rutas', () => {
    const pie = cabecera.slice(cabecera.indexOf('className="menu-pie"'));
    expect(pie).toContain('<NavLink to={rutaDelManual(tenantId)}>Manual</NavLink>');
    expect(APP).toContain('<Route path="/manual"');
    expect(APP).toContain('<Route path="/negocio/:tenantId/manual"');
    expect(APP).toMatch(/manual: 'Manual'/);
  });
});
