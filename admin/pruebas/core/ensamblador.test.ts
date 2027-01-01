/**
 * LA PRUEBA DE IDENTIDAD DEL ENSAMBLADOR DE FLUJOS.
 *
 * Es la regla de integración del frente de modularización: nada se fusiona
 * mientras ensamblar los módulos de `Flujos/src/` y `Flujos/prompts/` no
 * reproduzca cada JSON de `Flujos/` BYTE A BYTE. Un solo byte distinto
 * significa que el ensamblador perdió algo que hoy corre en producción, y por
 * eso acá se compara con `Buffer.equals`, no con un diff tolerante.
 *
 * Qué se prueba:
 *   1. Para cada JSON con manifiesto, ensamblar reproduce el archivo tal cual.
 *   2. Para los 8 JSON, `verificar` pasa: los que no tienen manifiesto se
 *      declaran «sin manifiesto, idéntico por definición», y se dice cuáles.
 *   3. `extraer` seguido de `ensamblar` es la identidad, y `extraer` deja el
 *      manifiesto exactamente como está versionado (no deriva solo).
 *   4. Un módulo o un prompt modificado hace fallar `verificar`, y la falla
 *      nombra el punto de inyección.
 *   5. Un nodo renombrado hace fallar con un mensaje que nombra el nodo y el
 *      manifiesto; un manifiesto que apunta a un nodo del tipo equivocado,
 *      también.
 *   6. Ningún archivo de `Flujos/src/`, `Flujos/prompts/` ni
 *      `Flujos/manifiestos/` contiene un valor real: los mismos patrones de
 *      `scripts/verificar-saneo.sh` y las formas que bloquean el repositorio
 *      público (dígitos sin seis ceros, UUID, rutas con usuario del sistema).
 *   7. Los módulos del Demo A: su manifiesto apunta a su prompt propio y
 *      reparte sus módulos entre comunes y del vertical de reservas.
 *   8. La línea de comandos sale con 0 sobre el repositorio.
 *
 * No necesita emulador: lee archivos y compara bytes.
 */
import { NODOS_CODE_DEL_GUARDADO, NODOS_DEL_GUARDADO_SALIENTE } from '../../../Flujos/src/core/sin-agente/guardado.mjs';
import { afterEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import {
  cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import {
  RAIZ_FLUJOS, carpetas, rutaDentroDe, ensamblarEnMemoria, ensamblarFlujo, extraerFlujo, leerManifiesto, listarFlujos, listarFlujosConManifiestoEnSubcarpetas, rutaRelativaAFlujos,
  manifiestoInicial, rutaDeManifiesto, slug, verificarFlujo,
} from '../../scripts/ensamblar-flujo.mjs';
import { hallazgosDeLaRafaga } from '../../../Flujos/src/core/rafaga/rafaga.mjs';
import { entornoDelEmulador } from './entorno-del-hijo.ts';

const aqui = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(aqui, '..', '..', 'scripts', 'ensamblar-flujo.mjs');

/** Los de la raíz de `Flujos/` y los de subcarpetas con manifiesto (`clientes/demo-a/…`, desde la mudanza del 25/11/2026): rutas relativas a `Flujos/`. */
const FLUJOS = [...listarFlujos(), ...listarFlujosConManifiestoEnSubcarpetas()];
/** El vertical de reservas (el Demo A): vive en `Flujos/clientes/demo-a/`. */
const DEMO_A = 'clientes/demo-a/demo-a-agendamiento.json';
/** La ruta del módulo propio del nodo: la entrada, o la ÚLTIMA de la lista si el nodo se arma con varios (helpers primero). */
const rutaDe = (v: string | string[] | { archivo: string | string[] }): string => (typeof v === 'string' ? v : Array.isArray(v) ? v[v.length - 1]! : Array.isArray(v.archivo) ? v.archivo[v.archivo.length - 1]! : v.archivo); // la entrada puede ser una lista, o `{ archivo: lista, saltoFinal }` (Procesar respuesta del Demo B, 28/11/2026)
const CON_MANIFIESTO = FLUJOS.filter((f) => leerManifiesto(f) !== null);
/**
 * El archivo de un nodo Code, leído del manifiesto del Demo A y no escrito acá:
 * F2 mueve los módulos de carpeta (FL1) y la mudanza reescribe el manifiesto,
 * no una ruta armada con `join(carpetas(dir).src, …)`.
 */
const moduloDe = (nodo: string): string => {
  const v = (leerManifiesto(DEMO_A) as { codigo: Record<string, string | string[] | { archivo: string }> }).codigo[nodo];
  if (!v) throw new Error(`el manifiesto del Demo A no tiene el nodo ${nodo}`);
  return rutaDe(v);
};
/** Marcadores declarados además de `Config base` (F3a, higiene). */
const MARCADORES_DECLARADOS_APARTE: Record<string, Record<string, string>> = {
  'clientes/demo-a/demo-a-agendamiento.json': { 'Entrega del receptor': 'REEMPLAZAR_RUTA_RECEPTOR_', 'Verificar firma con el receptor': 'REEMPLAZAR_' },
  'clientes/demo-b/demo-b-venta-cobro.json': { 'Carrito del catálogo': 'REEMPLAZAR_', 'Entrega del receptor': 'REEMPLAZAR_RUTA_RECEPTOR_', 'Verificar firma con el receptor': 'REEMPLAZAR_' },
  'clientes/ceami-demo/ceami-demo.json': { 'Carrito del catálogo': 'REEMPLAZAR_', 'Entrega del receptor': 'REEMPLAZAR_RUTA_RECEPTOR_', 'Verificar firma con el receptor': 'REEMPLAZAR_' },
  'novuchat-onboarding.json': { '¿Es un mensaje?': 'REEMPLAZAR_' },
  'salida-de-persona.json': { 'Timbre': 'REEMPLAZAR_' },
  'subir-medios-rele.json': { 'Recibir PDF': 'REEMPLAZAR_', 'Subir al relé': 'REEMPLAZAR_' },
};
/** El nodo base que conserva los REEMPLAZAR_* cuando no se llama `Config base`. */
const NODO_BASE_DE: Record<string, string> = { 'demo-a-recordatorios.json': 'Config base del recordatorio', 'error-envio-incierto.json': 'Armar alerta' };
const nodoBase = (f: string): string => NODO_BASE_DE[f] ?? 'Config base';
const SIN_MANIFIESTO = FLUJOS.filter((f) => leerManifiesto(f) === null);
/** Los generados desde un lienzo (B3a): no tienen módulos propios que extraer. */
const CEAMI = 'clientes/ceami-demo/ceami-demo.json';
const DEMO_B_LIENZO = 'clientes/demo-b/demo-b-venta-cobro.json';
const CON_MANIFIESTO_PROPIO = CON_MANIFIESTO.filter((f) => (leerManifiesto(f) as { lienzo?: string }).lienzo === undefined);

/**
 * LAS COPIAS TEMPORALES. En muchas máquinas `/tmp` es memoria: `Flujos/` entero pesa decenas de MB (y cientos en la carpeta principal, con sus respaldos locales),
 * y una copia por caso sin borrar hasta el final agotó la memoria el 25/12/2026. Por eso cada copia lleva SOLO lo que el ensamblador lee, se borra al terminar su
 * caso, y al arrancar se borran los restos de una corrida cortada.
 */
const PREFIJO_TEMPORAL = 'novuchat-ensamblador-';
const DOS_HORAS_MS = 2 * 60 * 60 * 1000;
/** Borra de `base` los restos de corridas cortadas: carpetas reales (no enlaces) con el prefijo, del mismo usuario y de más de 2 horas. */
function borrarRestos(base: string, ahora = Date.now()): string[] {
  const borrados: string[] = [];
  for (const nombre of readdirSync(base)) {
    if (!nombre.startsWith(PREFIJO_TEMPORAL)) continue;
    const ruta = join(base, nombre);
    try {
      const st = lstatSync(ruta);
      if (!st.isDirectory() || st.uid !== process.getuid?.() || ahora - st.mtimeMs <= DOS_HORAS_MS) continue;
      rmSync(ruta, { recursive: true, force: true });
      borrados.push(nombre);
    } catch { /* otra corrida lo borró primero, o no se puede: no es asunto de esta prueba */ }
  }
  return borrados;
}
borrarRestos(tmpdir());

const temporales: string[] = [];
function carpetaTemporal(sufijo = ''): string {
  const dir = mkdtempSync(join(tmpdir(), PREFIJO_TEMPORAL + sufijo));
  temporales.push(dir);
  return dir;
}
const borrarTemporales = (): void => { while (temporales.length) rmSync(temporales.pop()!, { recursive: true, force: true }); };
afterEach(borrarTemporales);

/** Copia a `destino` lo que el ensamblador lee de `Flujos/`: `src/`, `prompts/`, `manifiestos/` y los JSON de flujo que lista (los de la raíz y los de subcarpeta con manifiesto). */
function copiarFlujosA(destino: string): void {
  const filter = (src: string): boolean => !src.endsWith('.local.json');
  for (const c of Object.values(carpetas(RAIZ_FLUJOS)).filter((c) => c !== RAIZ_FLUJOS)) cpSync(c, join(destino, relative(RAIZ_FLUJOS, c)), { recursive: true, filter });
  for (const f of FLUJOS) cpSync(join(RAIZ_FLUJOS, f), join(destino, f));
}
/** Una copia de `Flujos/` en un directorio temporal, para romperla sin miedo. */
function copiaDeFlujos(): string {
  const dir = carpetaTemporal();
  copiarFlujosA(dir);
  return dir;
}

const bytes = (ruta: string) => readFileSync(ruta);

describe('0. Las copias temporales no se acumulan', () => {
  it('la copia no lleva nada ajeno al ensamblador: ni respaldos, ni `.local.json`, ni `experimental/`, ni flujos sin manifiesto en subcarpetas', () => {
    const dir = copiaDeFlujos();
    expect(readdirSync(dir).sort()).toEqual(['clientes', 'manifiestos', 'prompts', 'src', ...listarFlujos()].sort());
    const archivos = readdirSync(join(dir, 'clientes'), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name)));
    expect(archivos.sort()).toEqual(listarFlujosConManifiestoEnSubcarpetas());
  });
  it('la copia del caso anterior ya no existe', () => {
    expect(temporales).toEqual([]);
  });
  it('los restos de más de 2 horas se borran; NIEGA: ni los recientes, ni otro nombre, ni un enlace', () => {
    const base = carpetaTemporal('restos-');
    const viejo = new Date(Date.now() - 3 * 60 * 60 * 1000);
    for (const n of ['novuchat-ensamblador-viejo', 'novuchat-ensamblador-nuevo', 'otra-prueba-vieja']) mkdirSync(join(base, n));
    writeFileSync(join(base, 'novuchat-ensamblador-viejo', 'x'), 'x');
    symlinkSync(join(base, 'otra-prueba-vieja'), join(base, 'novuchat-ensamblador-enlace'));
    for (const n of ['novuchat-ensamblador-viejo', 'otra-prueba-vieja']) utimesSync(join(base, n), viejo, viejo);
    expect(borrarRestos(base)).toEqual(['novuchat-ensamblador-viejo']);
    // Con el reloj 3 horas adelante el reciente también cae, y el enlace sigue sin tocarse.
    expect(borrarRestos(base, Date.now() + 3 * 60 * 60 * 1000)).toEqual(['novuchat-ensamblador-nuevo']);
    expect(readdirSync(base).sort()).toEqual(['novuchat-ensamblador-enlace', 'otra-prueba-vieja']);
  });
});

describe('Inventario: qué flujos tienen manifiesto', () => {
  it('hay 15 JSON de flujo (13, la subida de medios al relé y la sonda de Claude), y el vertical de reservas (el Demo A) tiene manifiesto', () => {
    expect(FLUJOS).toHaveLength(15);
    expect(CON_MANIFIESTO).toContain(CEAMI);
    expect(CON_MANIFIESTO).toEqual(expect.arrayContaining([DEMO_A]));
    // Desde el 28/09/2026 el Demo B y la captación también tienen manifiesto,
    // SOLO para los dos nodos de medios entrantes («Preparar transcripción» y
    // «Preparar imagen»): son el mismo módulo que en reservas, inyectado, no
    // una copia. El resto de su código sigue en el JSON (FL2).
    expect(CON_MANIFIESTO).toEqual(expect.arrayContaining(['clientes/demo-b/demo-b-venta-cobro.json', 'novuchat-onboarding.json']));
    // Los que no se ensamblan, dichos con nombre. `latido-n8n.json` queda a mano a propósito y para siempre (Andres, botón del 07/12/2026):
    // un monitor no depende de lo que vigila. Los dos barridos de agendamiento tienen manifiesto desde esa fecha.
    expect(SIN_MANIFIESTO).toEqual(['bellido-agendamiento.json', 'latido-n8n.json', 'sonda-modelo-anthropic.json', 'sonda-modelo-gemini.json']);
  });

  it('el Demo B y la captación inyectan TODOS sus nodos Code (FL2), sin prompts todavía', () => {
    for (const f of ['clientes/demo-b/demo-b-venta-cobro.json', 'novuchat-onboarding.json']) {
      const m = leerManifiesto(f) as Record<string, any>;
      const a = leerManifiesto(DEMO_A) as Record<string, any>;
      const j = JSON.parse(readFileSync(join(RAIZ_FLUJOS, f), 'utf8')) as { nodes: { name: string; type: string }[] };
      // Los 3 nodos Code de la rama común del GUARDADO de medios (11/11/2026) NO se inyectan por manifiesto: los arma `injertarGuardado` con su cabecera propia y
      // `guardado-obligatorio.test.ts` comprueba que incluyen guardado-preparar/reintento/resultado.js tal cual.
      // El Code de la rama del guardado de la imagen SALIENTE (16/11/2026) tampoco: lo arma `injertarGuardadoSaliente` con su propia cabecera.
      const code = j.nodes.filter((n) => n.type === 'n8n-nodes-base.code' && !(NODOS_CODE_DEL_GUARDADO as string[]).includes(n.name) && !(NODOS_DEL_GUARDADO_SALIENTE as string[]).includes(n.name) && n.name !== 'Agrupar ráfaga').map((n) => n.name).sort();
      expect(Object.keys(m.codigo).sort(), f).toEqual(code);
      // Los medios: el MISMO archivo que usan los flujos de reservas, sea cual sea su carpeta.
      expect(m.codigo['Preparar transcripción'], f).toEqual(a.codigo['Preparar transcripción']);
      expect(m.codigo['Preparar imagen'], f).toEqual(a.codigo['Preparar imagen']);
      // Las variantes de los nodos comunes viven en su carpeta transitoria, no en core/ (F3b las unifica).
      for (const nodo of ['Normalizar entrada', 'Procesar respuesta', 'Config del negocio', 'Comercio no operativo', 'Uso extendido']) {
        const v = m.codigo[nodo];
        expect(rutaDe(v), `${f} ${nodo}`).toMatch(/^core\/(venta|captacion)\//);
      }
      expect(m.prompts, f).toEqual({});
    }
  });

  it('cada manifiesto declara el flujo del que es y conserva `Config base` con sus REEMPLAZAR_*', () => {
    for (const f of CON_MANIFIESTO) {
      const m = leerManifiesto(f) as { flujo: string; conservanMarcadores: Record<string, string> };
      expect(m.flujo).toBe(f);
      // `Config base` siempre; además, solo los marcadores fuera de él que la
      // higiene de F3a declara (higiene-flujos.test.ts exige que no falte ninguno).
      expect(m.conservanMarcadores).toEqual({
        [nodoBase(f)]: 'REEMPLAZAR_',
        ...(MARCADORES_DECLARADOS_APARTE[f] ?? {}),
      });
      // `scripts/verificar-saneo.sh` exige que todo `Flujos/**.json` tenga un
      // REEMPLAZAR_ (su patrón `Flujos/*.json` alcanza también a los
      // manifiestos). El manifiesto lo cumple porque declara el prefijo que
      // `Config base` conserva; si alguien quita esa declaración, el saneo
      // tomaría el manifiesto por un export sin sanear.
      expect(readFileSync(rutaDeManifiesto(f), 'utf8')).toContain('REEMPLAZAR_');
    }
  });
});

describe('1. Ensamblar reproduce cada JSON byte a byte', () => {
  it.each(CON_MANIFIESTO)('%s', (archivo) => {
    const r = ensamblarEnMemoria(archivo);
    expect(r.conManifiesto).toBe(true);
    expect(Buffer.from(r.texto, 'utf8').equals(bytes(join(RAIZ_FLUJOS, archivo)))).toBe(true);
  });

  it('el vertical de reservas inyecta 23 puntos: 19 nodos Code (18 + el adaptador «Evento del receptor», 03/12/2026) y 2 campos en cada uno de los 2 agentes', () => {
    for (const f of [DEMO_A]) {
      const r = ensamblarEnMemoria(f);
      expect(r.inyectados, f).toHaveLength(23);
      expect(r.inyectados!.filter((c) => c.startsWith('codigo/'))).toHaveLength(19);
      expect(r.inyectados!.filter((c) => c.startsWith('prompts/'))).toHaveLength(4);
    }
  });
});

describe('2. `verificar` pasa para los 8 JSON', () => {
  it.each(FLUJOS)('%s', (archivo) => {
    const r = verificarFlujo(archivo);
    expect(r.estado, archivo).not.toBe('difiere');
    expect(r.estado).toBe(CON_MANIFIESTO.includes(archivo) ? 'identico' : 'sin-manifiesto');
    expect(r.diferencias).toEqual([]);
  });

  it('sin manifiesto, lo ensamblado es el archivo mismo (idéntico por definición)', () => {
    for (const f of SIN_MANIFIESTO) {
      const r = ensamblarEnMemoria(f);
      expect(r.conManifiesto).toBe(false);
      expect(r.texto).toBe(readFileSync(join(RAIZ_FLUJOS, f), 'utf8'));
    }
  });
});

describe('3. `extraer` seguido de `ensamblar` es la identidad', () => {
  it.each(CON_MANIFIESTO_PROPIO)('%s: desde una copia sin módulos, extraer y volver a ensamblar da el mismo archivo', (archivo) => {
    const dir = copiaDeFlujos();
    rmSync(carpetas(dir).src, { recursive: true, force: true });
    rmSync(carpetas(dir).prompts, { recursive: true, force: true });
    // Los helpers de un nodo armado con varios módulos (p. ej. `anuncio-por-titular.js`) son compartidos y `extraer`
    // los exige presentes: se devuelven; el módulo propio del nodo es el que `extraer` tiene que recrear.
    const m = leerManifiesto(archivo) as { codigo?: Record<string, string | string[] | { archivo: string }> };
    for (const v0 of Object.values(m.codigo ?? {})) {
      // (también el módulo con `{ archivo: [...] }`, como «Procesar respuesta» del Demo B: parrafos + negativa-sin-respaldo + el propio)
      const v = typeof v0 === 'object' && v0 !== null && !Array.isArray(v0) ? (v0 as { archivo: string | string[] }).archivo : v0;
      if (!Array.isArray(v)) continue;
      for (const h of v.slice(0, -1)) {
        mkdirSync(dirname(join(carpetas(dir).src, h)), { recursive: true });
        cpSync(join(carpetas(RAIZ_FLUJOS).src, h), join(carpetas(dir).src, h));
      }
    }
    const r = extraerFlujo(archivo, { raiz: dir });
    expect(r.avisos).toEqual([]);
    // Los módulos y el manifiesto: 22 + 1 en reservas, 2 + 1 en el Demo B y la captación.
    expect(r.escritos.length).toBe((ensamblarEnMemoria(archivo).inyectados ?? []).length + 1);
    const e = ensamblarEnMemoria(archivo, dir);
    expect(Buffer.from(e.texto, 'utf8').equals(bytes(join(RAIZ_FLUJOS, archivo)))).toBe(true);
    // Y cada módulo escrito es byte a byte el versionado: `extraer` no inventa.
    for (const ruta of r.escritos) {
      const rel = relative(dir, ruta);
      expect(bytes(ruta).equals(bytes(join(RAIZ_FLUJOS, rel))), rel).toBe(true);
    }
  });

  it('`extraer` sobre el repositorio deja el manifiesto exactamente como está versionado', () => {
    const dir = copiaDeFlujos();
    for (const f of CON_MANIFIESTO_PROPIO) {
      extraerFlujo(f, { raiz: dir });
      expect(readFileSync(rutaDeManifiesto(f, dir), 'utf8')).toBe(readFileSync(rutaDeManifiesto(f), 'utf8'));
    }
  });

  it('un contenido que termina en dos saltos de línea no se puede representar y `extraer` lo dice', () => {
    const dir = copiaDeFlujos();
    const ruta = join(dir, DEMO_A);
    const j = JSON.parse(readFileSync(ruta, 'utf8')) as { nodes: { name: string; parameters: { jsCode?: string } }[] };
    j.nodes.find((n) => n.name === 'QR no enviado')!.parameters.jsCode += '\n\n';
    writeFileSync(ruta, JSON.stringify(j, null, 2) + '\n');
    expect(() => extraerFlujo(DEMO_A, { raiz: dir })).toThrow(/dos saltos de línea/);
  });
});

describe('4. Un módulo modificado hace fallar `verificar`, y la falla nombra el punto', () => {
  it('un byte más en un nodo Code', () => {
    const dir = copiaDeFlujos();
    const ruta = join(carpetas(dir).src, moduloDe('Comprobar reserva'));
    writeFileSync(ruta, readFileSync(ruta, 'utf8').replace(/\n$/, ' \n'));
    for (const f of [DEMO_A]) {
      const r = verificarFlujo(f, dir);
      expect(r.estado, f).toBe('difiere');
      expect(r.diferencias).toEqual(['codigo/Comprobar reserva']);
    }
  });

  it('un prompt modificado, y solo cae el flujo que lo usa', () => {
    const dir = copiaDeFlujos();
    const ruta = join(carpetas(dir).prompts, 'reservas/demo-a.md');
    writeFileSync(ruta, readFileSync(ruta, 'utf8') + 'Y una línea más.\n');
    expect(verificarFlujo(DEMO_A, dir)).toMatchObject({
      estado: 'difiere', diferencias: ['prompts/AI Agent (Sofía).systemMessage'],
    });
    expect(verificarFlujo('clientes/demo-b/demo-b-venta-cobro.json', dir).estado).toBe('identico');
  });

  it('un módulo que falta es un error con la ruta, no un JSON vacío', () => {
    const dir = copiaDeFlujos();
    rmSync(join(carpetas(dir).src, moduloDe('Uso extendido')));
    expect(() => verificarFlujo(DEMO_A, dir)).toThrow(/falta el módulo .*uso-extendido\.js/);
  });

  it('un módulo sin salto de línea final se rechaza: es la convención que sostiene la identidad', () => {
    const dir = copiaDeFlujos();
    const ruta = join(carpetas(dir).src, moduloDe('QR no enviado'));
    writeFileSync(ruta, readFileSync(ruta, 'utf8').replace(/\n$/, ''));
    expect(() => verificarFlujo(DEMO_A, dir)).toThrow(/termina en un salto de línea/);
  });
});

describe('5. Un nodo renombrado hace fallar con un mensaje claro', () => {
  const conManifiestoCambiado = (cambio: (m: Record<string, any>) => void) => {
    const dir = copiaDeFlujos();
    const ruta = rutaDeManifiesto(DEMO_A, dir);
    const m = JSON.parse(readFileSync(ruta, 'utf8'));
    cambio(m);
    writeFileSync(ruta, JSON.stringify(m, null, 2) + '\n');
    return dir;
  };

  it('el manifiesto nombra un nodo que el JSON ya no tiene', () => {
    const dir = conManifiestoCambiado((m) => {
      m.codigo['Comprobar reservas'] = m.codigo['Comprobar reserva'];
      delete m.codigo['Comprobar reserva'];
    });
    expect(() => verificarFlujo(DEMO_A, dir))
      .toThrow(/«Comprobar reservas» y el JSON no lo tiene.*renómbrelo también en .*demo-a-agendamiento\.json/s);
  });

  it('el manifiesto apunta a un nodo que no es del tipo esperado', () => {
    const dir = conManifiestoCambiado((m) => { m.codigo['Config base'] = 'comun/config-base.js'; });
    expect(() => verificarFlujo(DEMO_A, dir)).toThrow(/«Config base» no es un nodo Code/);
    const dir2 = conManifiestoCambiado((m) => { m.prompts['Normalizar entrada'] = { text: 'x.md' }; });
    expect(() => verificarFlujo(DEMO_A, dir2)).toThrow(/«Normalizar entrada» no es un agente/);
  });

  it('el nodo que debía conservar los REEMPLAZAR_* ya no los tiene', () => {
    const dir = copiaDeFlujos();
    const ruta = join(dir, DEMO_A);
    writeFileSync(ruta, readFileSync(ruta, 'utf8').replaceAll('REEMPLAZAR_', 'VALOR_'));
    expect(() => verificarFlujo(DEMO_A, dir)).toThrow(/«Config base» tenía que conservar valores REEMPLAZAR_\*/);
  });

  it('un manifiesto que declara otro flujo se rechaza', () => {
    const dir = conManifiestoCambiado((m) => { m.flujo = 'clientes/demo-b/demo-b-venta-cobro.json'; });
    expect(() => verificarFlujo(DEMO_A, dir)).toThrow(/declara "flujo"/);
  });

  // Un manifiesto se edita a mano y se lee de disco: una ruta con `../` haría
  // que `extraer` escribiera fuera de `Flujos/` (CWE-22). Las tres operaciones
  // la rechazan y nombran la ruta, antes de leer o escribir nada.
  describe('una ruta del manifiesto que sale de su carpeta se rechaza y se nombra', () => {
    const FUERA = '../../FUERA/x.js';
    const casos: [string, (m: Record<string, any>) => void, RegExp][] = [
      ['código con ../', (m) => { m.codigo['QR no enviado'] = FUERA; }, /«\.\.\/\.\.\/FUERA\/x\.js» del manifiesto sale de .*src/],
      ['código absoluto', (m) => { m.codigo['QR no enviado'] = '/etc/x.js'; }, /«\/etc\/x\.js» del manifiesto sale de .*src/],
      ['prompt con ../', (m) => { m.prompts['Reintento tras cruce'].text = '../src/comun/uso-extendido.js'; }, /del manifiesto sale de .*prompts/],
      ['prompt en la raíz de Flujos', (m) => { m.prompts['Reintento tras cruce'].text = '../demo-a-agendamiento.json'; }, /del manifiesto sale de .*prompts/],
    ];
    it.each(casos)('%s: verificar, ensamblar y extraer', (_n, cambio, mensaje) => {
      const dir = conManifiestoCambiado(cambio);
      const fueraDeFlujos = join(dir, '..', 'FUERA');
      expect(() => verificarFlujo(DEMO_A, dir)).toThrow(mensaje);
      expect(() => ensamblarFlujo(DEMO_A, dir)).toThrow(mensaje);
      expect(() => extraerFlujo(DEMO_A, { raiz: dir })).toThrow(mensaje);
      expect(existsSync(fueraDeFlujos)).toBe(false);
      // Y el JSON de la copia sigue intacto: `ensamblar` no llegó a escribir.
      expect(bytes(join(dir, DEMO_A)).equals(bytes(join(RAIZ_FLUJOS, DEMO_A)))).toBe(true);
    });
  });

  it('la carpeta de `extraer --nuevo` solo admite un nombre simple', () => {
    const dir = copiaDeFlujos();
    // Desde el 28/09 el Demo B tiene manifiesto (sus dos nodos de medios), y
    // con manifiesto `extraer` no crea otro: en la copia se le quita, para
    // seguir probando la creación con un flujo real.
    rmSync(rutaDeManifiesto('clientes/demo-b/demo-b-venta-cobro.json', dir));
    for (const mala of ['../fuera', 'a/b', '/tmp', 'Reservas', 'con espacio', '']) {
      expect(() => manifiestoInicial('clientes/demo-b/demo-b-venta-cobro.json', mala, dir), mala).toThrow(/no es válida: solo minúsculas/);
      expect(() => extraerFlujo('clientes/demo-b/demo-b-venta-cobro.json', { raiz: dir, nuevo: mala }), mala).toThrow(/no es válida: solo minúsculas/);
    }
    // Una válida crea el manifiesto bajo esa carpeta, y todo queda dentro de la copia.
    const r = extraerFlujo('clientes/demo-b/demo-b-venta-cobro.json', { raiz: dir, nuevo: 'venta' });
    expect(r.escritos.every((e) => e.startsWith(dir + '/'))).toBe(true);
    expect(Object.values(r.manifiesto.codigo!).every((v) => (rutaDe(v)).startsWith('venta/'))).toBe(true);
  });
});

describe('6. Ningún módulo, prompt ni manifiesto contiene un valor real', () => {
  const archivos = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? archivos(p) : [p];
  }) : []);
  const TODOS = [carpetas().src, carpetas().prompts, carpetas().manifiestos].flatMap(archivos);

  // Los mismos ejemplos deliberadamente falsos que admite `verificar-saneo.sh`.
  const PERMITIDOS = /(00000000-0000-0000-0000-000000000000|1234567890123456|59170000000|59100000000|example\.(com|org)|ejemplo\.(tld|com)|@group\.calendar\.google\.com|noreply@anthropic\.com|[a-z0-9._-]+@novuchat\.site|REEMPLAZAR|[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com|[0-9]*0{6,}[0-9]*)/;
  const REGLAS: [string, RegExp][] = [
    ['UUID', /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/],
    ['secuencia de 10 o más dígitos sin seis ceros (la parte decimal de un número no cuenta)', /(^|[^0-9.]|(^|[^0-9])\.)[0-9]{10,}([^0-9]|$)/],
    ['correo electrónico', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/],
    ['ruta absoluta con usuario del sistema', /\/(home|Users)\/[a-z][a-z0-9._-]+\//],
    ['token de Meta', /EAA[A-Za-z0-9]{20,}/],
    ['clave de API de Google', /AIza[0-9A-Za-z_-]{30,}/],
    ['token de OpenAI / Anthropic', /sk-(ant-)?[A-Za-z0-9_-]{20,}/],
    ['token de GitHub', /(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
    ['clave de AWS', /AKIA[0-9A-Z]{16}/],
    ['llave privada', /-----BEGIN ([A-Z ]+ )?PRIVATE KEY-----/],
    ['dominio de DNS dinámico o túnel', /\.(duckdns\.org|ngrok(-free)?\.(io|app|dev)|no-ip\.(org|com)|dyndns\.org|serveo\.net|trycloudflare\.com|loca\.lt)/],
  ];
  const IPV4 = /(^|[^0-9.])([0-9]{1,3}\.){3}[0-9]{1,3}([^0-9.]|$)/;
  const IPV4_PRIVADA = /(^|[^0-9])(0|10|127|169\.254|192\.168|172\.(1[6-9]|2[0-9]|3[01])|22[4-9]|23[0-9]|24[0-9]|25[0-5])\./;

  it('hay módulos que revisar, y están donde el ensamblador los busca', () => {
    expect(TODOS.length).toBeGreaterThanOrEqual(18 + 5 + 2);
    // `core/indicador/` trae el módulo común del «escribiendo…» (`.mjs`, `.d.mts`): tampoco es un módulo inyectable y SÍ se revisa. Igual `core/receptor/` (la entrada del receptor: `.mjs`, `.d.mts`, la plantilla `.json`) e igual `core/rafaga/` (la ráfaga: `.mjs`, `.d.mts` y su nodo `.js`).
    // `modulos/catalogo-web/carrito-del-catalogo.mjs` es el ayudante del `construir.mjs` de cada flujo con catálogo web (nodo Webhook, inclusión de la validación y guardia): no es un módulo inyectable y SÍ se revisa.
    // `modulos/crm/construir-crm.mjs` es el armador del miniCRM que usan los `construir.mjs` de los flujos con CRM (mudado de `experimental/comun-sin-agente/` en la 1b): no es un módulo inyectable y SÍ se revisa.
    // `modulos/venta-digital/construir-venta.mjs` es el armador común de los flujos de venta digital (`crearArmadorDeVenta`, Etapa 1 de la migración de Walisuma): no es un módulo inyectable y SÍ se revisa.
    // `modulos/captacion/consulta/construir-consulta.mjs` es el armador común del catálogo consultable (`crearArmadorDeConsulta`): no es un módulo inyectable y SÍ se revisa.
    // `core/sin-agente/` trae también el armador de los flujos sin agente (`.mjs`, `.d.mts`): no son módulos inyectables, pero SÍ se revisan en busca de valores reales.
    // `core/datos/` trae el lector común de los datos del tenant (B0: `.mjs`, `.d.mts`): no es un módulo inyectable y SÍ se revisa.
    // `modulos/campanas/ficha-del-anuncio.mjs` (y su `.d.mts`) es el injerto de la ficha vigente del anuncio que usa el `construir.mjs` de cada flujo con campañas en línea: no es un módulo inyectable y SÍ se revisa.
    // `core/modelo/` trae el proveedor del modelo (Gemini o Claude: `.mjs`, `.d.mts` y el `.js` de sus nodos Code): el `.mjs` no es un módulo inyectable y SÍ se revisa.
    expect(TODOS.filter((p) => !p.includes('/core/modelo/') && !p.includes('/core/datos/') && !p.includes('/core/sin-agente/') && !p.includes('/core/indicador/') && !p.includes('/core/rafaga/') && !p.includes('/core/receptor/') && !p.includes('/modulos/catalogo-web/carrito-del-catalogo.mjs') && !p.includes('/modulos/crm/construir-crm.mjs') && !p.includes('/modulos/venta-digital/construir-venta.mjs') && !p.includes('/modulos/captacion/consulta/construir-consulta.mjs') && !p.includes('/modulos/campanas/ficha-del-anuncio.')).every((p) => /\.(js|md|json)$/.test(p))).toBe(true);
  });

  it.each(REGLAS)('%s', (_nombre, regla) => {
    const hallazgos: string[] = [];
    for (const ruta of TODOS) {
      for (const [i, linea] of readFileSync(ruta, 'utf8').split('\n').entries()) {
        if (regla.test(linea) && !PERMITIDOS.test(linea)) hallazgos.push(`${relative(RAIZ_FLUJOS, ruta)}:${i + 1}: ${linea.slice(0, 120)}`);
      }
    }
    expect(hallazgos).toEqual([]);
  });

  it('dirección IPv4 pública', () => {
    const hallazgos: string[] = [];
    for (const ruta of TODOS) {
      for (const [i, linea] of readFileSync(ruta, 'utf8').split('\n').entries()) {
        if (IPV4.test(linea) && !PERMITIDOS.test(linea) && !IPV4_PRIVADA.test(linea)) hallazgos.push(`${relative(RAIZ_FLUJOS, ruta)}:${i + 1}`);
      }
    }
    expect(hallazgos).toEqual([]);
  });

  it('los archivos de módulo y de prompt terminan en exactamente un salto de línea', () => {
    for (const ruta of TODOS) {
      const t = readFileSync(ruta, 'utf8');
      expect(t.endsWith('\n') && !t.endsWith('\n\n'), relative(RAIZ_FLUJOS, ruta)).toBe(true);
    }
  });
});

describe('7. Los módulos del Demo A', () => {
  it('el manifiesto del Demo A apunta a su prompt propio', () => {
    const a = leerManifiesto(DEMO_A) as Record<string, any>;
    expect(a.prompts['AI Agent (Sofía)'].systemMessage).toBe('reservas/demo-a.md');
  });

  // La carpeta común es `comun/` hasta FL1 y `core/` desde FL1 (sus archivos
  // de primer nivel; `core/medios/` son medios entrantes, Core por la regla del
  // 25/09 aunque todavía solo los use reservas). Lo del vertical es `reservas/`
  // hasta FL1 y `modulos/<m>/` o `core/medios/` desde FL1.
  const COMUN = /^(comun|core)\/[^/]+\.js$/;
  it('cinco módulos son comunes por nombre a los otros verticales, trece son del vertical de reservas y uno es el adaptador de core/receptor/', () => {
    const a = leerManifiesto(DEMO_A) as { codigo: Record<string, string | string[] | { archivo: string }> };
    const rutas = Object.values(a.codigo).map((v) => (rutaDe(v)));
    expect(rutas.filter((r) => COMUN.test(r))).toHaveLength(5);
    expect(rutas.filter((r) => /^(reservas|modulos\/[a-z-]+|core\/medios)\/[^/]+\.js$/.test(r))).toHaveLength(13);
    expect(rutas.filter((r) => /^core\/receptor\/[^/]+\.js$/.test(r))).toHaveLength(1);
    // Los comunes existen con el mismo nombre en el Demo B y en la captación,
    // aunque su código todavía diverja: es lo que el bloque B-2 tiene que mirar.
    const otros = ['clientes/demo-b/demo-b-venta-cobro.json', 'novuchat-onboarding.json']
      .map((f) => JSON.parse(readFileSync(join(RAIZ_FLUJOS, f), 'utf8')) as { nodes: { name: string }[] });
    // LOS DOS DE MEDIOS ENTRANTES son la excepción, y a propósito (28/09/2026):
    // son una capacidad GENERAL (Andres, 25/09) que todavía vive en la carpeta
    // de reservas hasta que F3a la mueva al core. Están en los otros dos flujos
    // por nombre Y por archivo: los inyecta el ensamblador desde el mismo módulo.
    const MEDIOS = ['Preparar transcripción', 'Preparar imagen'];
    for (const [nombre, v] of Object.entries(a.codigo)) {
      const ruta = rutaDe(v);
      const enOtros = otros.every((o) => o.nodes.some((n) => n.name === nombre));
      if (MEDIOS.includes(nombre)) {
        expect(enOtros, nombre).toBe(true);
        for (const f of ['clientes/demo-b/demo-b-venta-cobro.json', 'novuchat-onboarding.json']) {
          expect((leerManifiesto(f) as { codigo: Record<string, unknown> }).codigo[nombre], `${f}: ${nombre}`).toEqual(v);
        }
        continue;
      }
      expect(COMUN.test(ruta), `${nombre} → ${ruta}`).toBe(enOtros);
    }
  });

  it('el nombre de archivo de cada módulo es el nombre del nodo normalizado', () => {
    const a = leerManifiesto(DEMO_A) as { codigo: Record<string, string | string[] | { archivo: string }> };
    for (const [nombre, v] of Object.entries(a.codigo)) {
      const ruta = rutaDe(v);
      // El adaptador del receptor es una pieza común con nombre propio (`core/receptor/evento-como-trigger.js`), como los medios.
      if (nombre === 'Evento del receptor') { expect(ruta).toBe('core/receptor/evento-como-trigger.js'); continue; }
      expect(ruta.replace(/^.*\//, '')).toBe(`${slug(nombre)}.js`);
    }
    expect(slug('AI Agent (Sofía)')).toBe('ai-agent-sofia');
    expect(slug('¿Es un mensaje?')).toBe('es-un-mensaje');
  });
});

describe('8. La línea de comandos', () => {
  it('`verificar` sale con 0 sobre el repositorio y dice qué flujos no tienen manifiesto', () => {
    const salida = execFileSync(process.execPath, [SCRIPT, 'verificar'], { env: entornoDelEmulador(undefined), encoding: 'utf8' });
    expect(salida).toContain('Todos los flujos coinciden con sus módulos.');
    expect(salida.match(/sin manifiesto, idéntico por definición/g)).toHaveLength(SIN_MANIFIESTO.length);
    expect(salida.match(/✓ .*: idéntico \(\d+ puntos de inyección\)/g)).toHaveLength(CON_MANIFIESTO.length);
    // Y cada uno con SU cuenta: 22 en reservas, 2 en el Demo B y la captación.
    for (const f of CON_MANIFIESTO) {
      const n = (ensamblarEnMemoria(f).inyectados ?? []).length;
      expect(salida, f).toContain(`✓ ${f}: idéntico (${n} puntos de inyección)`);
    }
  });

  it('`verificar` sale con 1 y nombra el punto cuando un módulo difiere', () => {
    // El script resuelve `Flujos/` desde su propia ruta (`../../Flujos`), así
    // que se arma un repositorio falso en un temporal: una copia de `Flujos/`
    // y una copia del script en `admin/scripts/`, y se rompe un módulo ahí.
    const raizFalsa = carpetaTemporal('raiz-');
    copiarFlujosA(join(raizFalsa, 'Flujos'));
    mkdirSync(join(raizFalsa, 'admin/scripts'), { recursive: true });
    cpSync(SCRIPT, join(raizFalsa, 'admin/scripts/ensamblar-flujo.mjs'));
    // Los datos de los tenants (B0): CEAMI (B3a) los lee al generarse desde su lienzo.
    cpSync(join(RAIZ_FLUJOS, '../admin/scripts/datos'), join(raizFalsa, 'admin/scripts/datos'), { recursive: true });
    // La guardia de la ráfaga (si el flujo la lleva) analiza el normalizador con `acorn`, que vive en `admin/node_modules`: el repositorio falso lo enlaza.
    symlinkSync(join(RAIZ_FLUJOS, '../admin/node_modules'), join(raizFalsa, 'admin/node_modules'));
    // Un módulo que NO es el normalizador: la ráfaga (si el flujo la lleva) solo arma con la huella verificada del normalizador, y cambiarlo la hace negarse a armar.
    const ruta = join(raizFalsa, 'Flujos/src/core/comercio-no-operativo.js');
    writeFileSync(ruta, readFileSync(ruta, 'utf8') + '// cambio\n');
    let codigo = 0; let salida = '';
    try {
      salida = execFileSync(process.execPath, [join(raizFalsa, 'admin/scripts/ensamblar-flujo.mjs'), 'verificar'], { env: entornoDelEmulador(undefined), encoding: 'utf8' });
    } catch (e) {
      codigo = (e as { status: number }).status; salida = (e as { stdout: string }).stdout;
    }
    expect(codigo).toBe(1);
    expect(salida).toContain(`✗ ${DEMO_A}: difiere en codigo/Comercio no operativo`);
    expect(salida).toContain('1 flujo(s) no coinciden con sus módulos.');
  });
});

describe('9. Las carpetas transitorias de FL2 solo se achican', () => {
  // Decisión de la revisora (28/09): `core/venta/` y `core/captacion/` son las
  // variantes de los nodos comunes pendientes de unificar en `core/` (F3b), y
  // `modulos/cobros/venta/` las tres de cobro que comparten nombre con las de
  // reservas. No son zonas nuevas: después de FL2 no entra ningún archivo, y
  // F3b las vacía. Como la deuda de la frontera, la lista solo se achica.
  const PERMITIDOS: Record<string, string[]> = {
    'core/venta': ['comercio-no-operativo.js', 'config-del-negocio.js', 'normalizar-entrada.js', 'procesar-respuesta.js',
      'texto-enviado.js', 'uso-extendido.js'],
    'core/captacion': ['comercio-no-operativo.js', 'config-del-negocio.js', 'normalizar-entrada.js', 'procesar-respuesta.js',
      'salida.js', 'traspaso-a-un-asesor.js', 'uso-extendido.js'],
    'modulos/cobros/venta': ['interpretar-lectura.js', 'preparar-reenvio-del-qr.js', 'qr-no-enviado.js'],
  };
  for (const [carpeta, permitidos] of Object.entries(PERMITIDOS)) {
    it(`${carpeta}/ no tiene archivos fuera de la lista de FL2`, () => {
      const dir = join(RAIZ_FLUJOS, 'src', carpeta);
      const hay = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).map((e) => (e.isDirectory() ? `${e.name}/` : e.name)) : [];
      expect(hay.filter((a) => !permitidos.includes(a)), carpeta).toEqual([]);
    });
  }
});

describe('8. Una lista de módulos mal formada se rechaza con un error claro', () => {
  const conEntrada = (valor: unknown): string => {
    const dir = copiaDeFlujos();
    const ruta = rutaDeManifiesto(DEMO_A, dir);
    const m = JSON.parse(readFileSync(ruta, 'utf8'));
    m.codigo['Preparar imagen'] = valor;
    writeFileSync(ruta, JSON.stringify(m, null, 2) + '\n');
    return dir;
  };
  it.each([
    ['lista vacía', []],
    ['elemento que no es texto', ['core/medios/preparar-imagen.js', 7]],
    ['elemento vacío', ['']],
    ['null dentro de la lista', [null]],
    ['objeto con lista vacía', { archivo: [] }],
    ['sin ruta', {}],
    ['número', 5],
  ])('%s', (_n, valor) => {
    const dir = conEntrada(valor);
    expect(() => ensamblarEnMemoria(DEMO_A, dir)).toThrow(/manifiesto/);
    expect(() => extraerFlujo(DEMO_A, { raiz: dir })).toThrow(/manifiesto/);
  });
});

describe('10. Flujos en subcarpetas: el manifiesto lleva la ruta relativa a Flujos/', () => {
  /** Copia de Flujos/ con el Demo B movido a `clientes/zz-prueba/` y su manifiesto en `manifiestos/clientes/zz-prueba/`. */
  const conFlujoMudado = (): { dir: string; ruta: string } => {
    const dir = copiaDeFlujos();
    const ruta = 'clientes/zz-prueba/demo-b-venta-cobro.json';
    mkdirSync(join(dir, 'clientes/zz-prueba'), { recursive: true });
    writeFileSync(join(dir, ruta), readFileSync(join(dir, 'clientes/demo-b/demo-b-venta-cobro.json')));
    const m = JSON.parse(readFileSync(rutaDeManifiesto('clientes/demo-b/demo-b-venta-cobro.json', dir), 'utf8'));
    m.flujo = ruta;
    mkdirSync(dirname(rutaDeManifiesto(ruta, dir)), { recursive: true });
    writeFileSync(rutaDeManifiesto(ruta, dir), JSON.stringify(m, null, 2) + '\n');
    return { dir, ruta };
  };

  it('verifica idéntico un flujo de subcarpeta con su manifiesto, y lo lista sin tocar la raíz', () => {
    const { dir, ruta } = conFlujoMudado();
    expect(verificarFlujo(ruta, dir).estado).toBe('identico');
    expect(listarFlujosConManifiestoEnSubcarpetas(dir)).toEqual([...listarFlujosConManifiestoEnSubcarpetas(), ruta].sort());
    expect(listarFlujos(dir)).toEqual(listarFlujos());
  });

  it('negando: un módulo alterado hace fallar el flujo de la subcarpeta, nombrando el punto', () => {
    const { dir, ruta } = conFlujoMudado();
    const m = leerManifiesto(ruta, dir) as { codigo: Record<string, string> };
    // Cualquier módulo menos el normalizador: alterar ese deja de ARMAR la ráfaga (la guardia lo verifica por huella) y lanza en vez de «difiere».
    const modulo = join(dir, 'src', Object.entries(m.codigo).filter(([nombre]) => nombre !== 'Normalizar entrada').map(([, e]) => rutaDe(e as string | string[] | { archivo: string | string[] }))[0] as string);
    writeFileSync(modulo, readFileSync(modulo, 'utf8') + '\n// alterado\n');
    const r = verificarFlujo(ruta, dir);
    expect(r.estado).toBe('difiere');
    expect(r.diferencias.length).toBeGreaterThan(0);
  });

  it('negando: un manifiesto cuyo "flujo" no es la ruta del archivo se rechaza', () => {
    const { dir, ruta } = conFlujoMudado();
    const ruta2 = rutaDeManifiesto(ruta, dir);
    const m = JSON.parse(readFileSync(ruta2, 'utf8'));
    m.flujo = 'clientes/demo-b/demo-b-venta-cobro.json';
    writeFileSync(ruta2, JSON.stringify(m, null, 2) + '\n');
    expect(() => verificarFlujo(ruta, dir)).toThrow(/declara/);
  });

  it('la línea de comandos acepta la ruta (con o sin el prefijo Flujos/), y --exigir-manifiesto hace fallar «sin manifiesto»', () => {
    expect(rutaRelativaAFlujos('Flujos/clientes/x/y.json')).toBe('clientes/x/y.json');
    expect(rutaRelativaAFlujos('/a/b/Flujos/clientes/x/y.json')).toBe('clientes/x/y.json');
    expect(rutaRelativaAFlujos('clientes/demo-b/demo-b-venta-cobro.json')).toBe('clientes/demo-b/demo-b-venta-cobro.json');
    expect(rutaRelativaAFlujos('latido-n8n.json')).toBe('latido-n8n.json');
    // Negando (revisión de seguridad del #1103): ninguna ruta sale de Flujos/.
    for (const fuera of ['../admin/package.json', 'Flujos/../../x.json', 'clientes/../../x.json', '/etc/passwd', '.', '..x/../../y.json']) {
      expect(() => rutaRelativaAFlujos(fuera), fuera).toThrow(/fuera de Flujos/);
    }
    // Solo se recorta una carpeta llamada exactamente `Flujos/`: `MisFlujos/` es parte de la ruta, dentro de Flujos/.
    expect(rutaRelativaAFlujos('MisFlujos/x.json')).toBe('MisFlujos/x.json');
    expect(rutaRelativaAFlujos('/r/Flujos/MisFlujos/x.json')).toBe('MisFlujos/x.json');
    // Las funciones exportadas también se niegan a salir (no solo la CLI), y un enlace simbólico se juzga por su destino.
    const dir = copiaDeFlujos();
    expect(() => verificarFlujo('../fuera.json', dir)).toThrow(/fuera de/);
    expect(() => leerManifiesto('../../fuera.json', dir)).toThrow(/fuera de/);
    const afuera = carpetaTemporal('afuera-');
    writeFileSync(join(afuera, 'x.json'), '{"nodes":[],"connections":{}}');
    symlinkSync(afuera, join(dir, 'enlace'));
    expect(() => rutaDentroDe(dir, 'enlace/x.json')).toThrow(/enlace simbólico/);
    expect(() => verificarFlujo('enlace/x.json', dir)).toThrow(/fuera de/);
    expect(rutaDentroDe(dir, 'clientes/nuevo/no-existe.json')).toBe(join(dir, 'clientes/nuevo/no-existe.json'));
    // Un enlace ROTO que apunta afuera tampoco pasa (escribir por él crearía el archivo afuera).
    symlinkSync(join(afuera, 'no-existe.json'), join(dir, 'roto.json'));
    expect(() => rutaDentroDe(dir, 'roto.json')).toThrow();
    expect(() => execFileSync(process.execPath, [SCRIPT, 'verificar', '--exigir-manifiesto', 'Flujos/clientes/demo-b/demo-b-venta-cobro.json'], { env: entornoDelEmulador(undefined), encoding: 'utf8' })).not.toThrow();
    let codigo = 0;
    try { execFileSync(process.execPath, [SCRIPT, 'verificar', '--exigir-manifiesto', 'Flujos/latido-n8n.json'], { env: entornoDelEmulador(undefined), encoding: 'utf8', stdio: 'pipe' }); } catch (e) { codigo = (e as { status: number }).status; }
    expect(codigo, 'un flujo sin manifiesto no cumple si se exige uno (salida 3: la causa, distinta de «difiere»)').toBe(3);
    expect(() => execFileSync(process.execPath, [SCRIPT, 'verificar', 'Flujos/latido-n8n.json'], { env: entornoDelEmulador(undefined), encoding: 'utf8' })).not.toThrow();
  });
});

/** Lo que la guardia necesita saber de un flujo que adoptó la ráfaga con nombres no predeterminados: lo que su manifiesto declara. */
const opcionesDeAdopcion = (f: string) => {
  const r = (leerManifiesto(f) as { rafaga?: { fuente?: string; campos?: Record<string, string>; normalizador?: string; consumidor?: string | string[] | null } } | null)?.rafaga ?? {};
  return { fuente: r.fuente, campos: r.campos, normalizador: r.normalizador, consumidor: r.consumidor };
};

describe('9. La ráfaga: la clave `rafaga` del manifiesto (pieza común, como `indicador`)', () => {
  const URL_SERVIDOR = 'https://us-east1-novuchat-demo.cloudfunctions.net/configuracionFlujo';
  const nodoSet = (name: string, position: [number, number]) => ({ id: name, name, type: 'n8n-nodes-base.set', typeVersion: 3, position, parameters: {} });
  const enlaces = (...nombres: string[]) => ({ main: [nombres.map((node) => ({ node, type: 'main', index: 0 }))] });
  const sinTipos = () => ({
    name: 'sintetico-rafaga',
    nodes: [
      { ...nodoSet('Normalizar entrada', [240, 300]), type: 'n8n-nodes-base.code', typeVersion: 2, parameters: { jsCode: "return [{ json: { tipo: 'text', mensajeId: 'x', from: '1', phoneNumberId: '2', userInput: 't' } }];" } }, nodoSet('Config del negocio', [480, 300]), nodoSet('Config base', [480, 100]),
      { id: 'traer', name: 'Traer configuración', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: [240, 100], credentials: { httpHeaderAuth: { id: '', name: 'REEMPLAZAR_credencial_ingesta' } }, parameters: { method: 'POST', url: URL_SERVIDOR, authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: { parameters: [{ name: 'X-NovuChat-Numero', value: '={{ $json.phoneNumberId }}' }] } } },
      nodoSet('Reportar mensaje (entrante)', [960, 100]), nodoSet('¿Atención normal?', [960, 300]), { ...nodoSet('Agente', [1200, 400]), parameters: { texto: "={{ $('Agrupar ráfaga').first().json.textoDelTurno }}" } },
    ],
    connections: { 'Normalizar entrada': enlaces('Config base', 'Reportar mensaje (entrante)'), 'Config base': enlaces('Config del negocio'), 'Config del negocio': enlaces('¿Atención normal?'), '¿Atención normal?': enlaces('Agente') },
  });
  /** El item del ancla sale del normalizador por nodos que lo dejan pasar (NoOp / IF): sin esto, la ráfaga exige `fuente`. */
  const sintetico = () => {
    const f = sinTipos();
    for (const n of f.nodes) {
      if (n.name === 'Config del negocio' || n.name === 'Config base') n.type = 'n8n-nodes-base.noOp';
      if (n.name === '¿Atención normal?') n.type = 'n8n-nodes-base.if';
    }
    return f;
  };
  const MANIFIESTO = { flujo: 'sintetico-rafaga.json', rafaga: { ancla: { nodo: '¿Atención normal?', salida: 0, destino: 'Agente' }, campos: { texto: 'userInput' }, consumidor: 'Agente' } };
  /** Una raíz temporal con el flujo sintético SIN la pieza y su manifiesto que la pide. */
  function raizConRafaga(): string {
    const dir = copiaDeFlujos();
    writeFileSync(join(dir, 'sintetico-rafaga.json'), JSON.stringify(sintetico(), null, 2) + '\n');
    mkdirSync(join(dir, 'manifiestos'), { recursive: true });
    writeFileSync(join(dir, 'manifiestos', 'sintetico-rafaga.json'), JSON.stringify(MANIFIESTO, null, 2) + '\n');
    return dir;
  }

  it('los flujos reales PUEDEN declarar la ráfaga (cada PR de flujo la adopta): los que la declaran la reproducen byte a byte y pasan la guardia; los demás no la llevan', () => {
    for (const f of FLUJOS) {
      // Un flujo generado desde un lienzo (B3a) lleva la ráfaga que declara su lienzo.
      const efectivo = (leerManifiesto(f) as { lienzo?: string } | null)?.lienzo ?? f;
      const declara = !!(leerManifiesto(efectivo) as { rafaga?: unknown } | null)?.rafaga;
      if (CON_MANIFIESTO.includes(f)) expect(ensamblarEnMemoria(f).rafaga, f).toBe(declara);
      expect(['identico', 'sin-manifiesto'], f).toContain(verificarFlujo(f).estado);
      if (declara) expect(hallazgosDeLaRafaga(JSON.parse(readFileSync(join(RAIZ_FLUJOS, f), 'utf8')), { exigir: true, ...opcionesDeAdopcion(efectivo) }), f).toEqual([]);
    }
  });

  it('con el manifiesto que la pide, ensamblar agrega los cuatro nodos y verificar los exige canónicos', () => {
    const dir = raizConRafaga();
    expect(verificarFlujo('sintetico-rafaga.json', dir)).toMatchObject({ estado: 'difiere', diferencias: ['rafaga'] });
    expect(ensamblarFlujo('sintetico-rafaga.json', dir)).toBe(true);
    const armado = JSON.parse(readFileSync(join(dir, 'sintetico-rafaga.json'), 'utf8'));
    expect(armado.nodes.map((n: { name: string }) => n.name)).toEqual(expect.arrayContaining(['¿Esperar ráfaga?', 'Esperar ráfaga', 'Consultar ráfaga', 'Agrupar ráfaga']));
    expect(armado.nodes).toHaveLength(sintetico().nodes.length + 4);
    expect(verificarFlujo('sintetico-rafaga.json', dir).estado).toBe('identico');
    expect(ensamblarFlujo('sintetico-rafaga.json', dir)).toBe(false);
  });

  it('un nodo de la ráfaga retocado a mano en el JSON no pasa: verificar difiere y ensamblar lo deja canónico', () => {
    const dir = raizConRafaga();
    ensamblarFlujo('sintetico-rafaga.json', dir);
    const ruta = join(dir, 'sintetico-rafaga.json');
    const canonico = readFileSync(ruta, 'utf8');
    const alterado = JSON.parse(canonico);
    alterado.nodes.find((n: { name: string }) => n.name === 'Consultar ráfaga').parameters.options.timeout = 60000;
    alterado.nodes.find((n: { name: string }) => n.name === 'Agrupar ráfaga').parameters.jsCode = 'return [];';
    writeFileSync(ruta, JSON.stringify(alterado, null, 2) + '\n');
    expect(verificarFlujo('sintetico-rafaga.json', dir).estado).toBe('difiere');
    expect(ensamblarFlujo('sintetico-rafaga.json', dir)).toBe(true);
    expect(readFileSync(ruta, 'utf8')).toBe(canonico);
  });

  it('un manifiesto cuya ancla no existe falla ruidoso, nombrando el nodo', () => {
    const dir = raizConRafaga();
    writeFileSync(join(dir, 'manifiestos', 'sintetico-rafaga.json'), JSON.stringify({ ...MANIFIESTO, rafaga: { ancla: { nodo: 'No existe', salida: 0, destino: 'Agente' } } }));
    expect(() => verificarFlujo('sintetico-rafaga.json', dir)).toThrow(/no tiene «No existe»/);
  });

  it('I3 (NEGADA): un manifiesto con `consumidor: null` se rechaza al ensamblar y al verificar (esa excepción es solo de las pruebas que llaman a `injertarRafaga` directo); sin `consumidor` también', () => {
    const dir = raizConRafaga();
    for (const rafaga of [{ ...MANIFIESTO.rafaga, consumidor: null }, { ancla: MANIFIESTO.rafaga.ancla, campos: MANIFIESTO.rafaga.campos }]) {
      writeFileSync(join(dir, 'manifiestos', 'sintetico-rafaga.json'), JSON.stringify({ ...MANIFIESTO, rafaga }));
      expect(() => verificarFlujo('sintetico-rafaga.json', dir)).toThrow(/consumidor/);
      expect(() => ensamblarFlujo('sintetico-rafaga.json', dir)).toThrow(/consumidor/);
    }
    writeFileSync(join(dir, 'manifiestos', 'sintetico-rafaga.json'), JSON.stringify({ ...MANIFIESTO, rafaga: { ...MANIFIESTO.rafaga, consumidor: null } }));
    expect(() => ensamblarFlujo('sintetico-rafaga.json', dir)).toThrow(/rafaga\.consumidor: null.*no se admite/);
    // y el original sin consumidor null sigue ensamblando
    writeFileSync(join(dir, 'manifiestos', 'sintetico-rafaga.json'), JSON.stringify(MANIFIESTO));
    expect(ensamblarFlujo('sintetico-rafaga.json', dir)).toBe(true);
  });

  it('indicador + ráfaga en el MISMO manifiesto: ensamblar y verificar son idénticos, idempotentes, y el indicador queda donde queda sin ráfaga', () => {
    const conEnvio = () => {
      const f = sintetico();
      f.nodes.push({ id: 'envio', name: 'Enviar a WhatsApp', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: [1500, 400], credentials: { httpHeaderAuth: { id: '', name: 'REEMPLAZAR_credencial_envio' } }, parameters: { method: 'POST', url: 'https://graph.facebook.com/v26.0/123456789/messages' } } as never);
      return f;
    };
    const indicador = { ancla: { nodo: '¿Atención normal?', salida: 0 }, normalizador: 'Normalizar entrada' };
    const escribir = (dir: string, manifiesto: Record<string, unknown>) => {
      writeFileSync(join(dir, 'sintetico-rafaga.json'), JSON.stringify(conEnvio(), null, 2) + '\n');
      mkdirSync(join(dir, 'manifiestos'), { recursive: true });
      writeFileSync(join(dir, 'manifiestos', 'sintetico-rafaga.json'), JSON.stringify({ flujo: 'sintetico-rafaga.json', ...manifiesto }, null, 2) + '\n');
    };
    const posiciones = (dir: string, nombres: string[]) => {
      const j = JSON.parse(readFileSync(join(dir, 'sintetico-rafaga.json'), 'utf8')) as { nodes: { name: string; position: number[] }[] };
      return nombres.map((n) => j.nodes.find((x) => x.name === n)!.position);
    };
    const NOMBRES = ['¿Indicador de escritura activo?', 'Indicador de escritura'];
    const soloIndicador = copiaDeFlujos();
    escribir(soloIndicador, { indicador });
    ensamblarFlujo('sintetico-rafaga.json', soloIndicador);
    const esperadas = posiciones(soloIndicador, NOMBRES);

    const ambos = copiaDeFlujos();
    escribir(ambos, { indicador, rafaga: MANIFIESTO.rafaga });
    expect(ensamblarFlujo('sintetico-rafaga.json', ambos)).toBe(true);
    expect(verificarFlujo('sintetico-rafaga.json', ambos).estado).toBe('identico');
    expect(ensamblarFlujo('sintetico-rafaga.json', ambos)).toBe(false);
    expect(posiciones(ambos, NOMBRES)).toEqual(esperadas); // no se corrió por culpa de «¿Esperar ráfaga?»
    const armado = readFileSync(join(ambos, 'sintetico-rafaga.json'), 'utf8');
    const nombres = (JSON.parse(armado) as { nodes: { name: string }[] }).nodes.map((n) => n.name);
    expect(nombres).toEqual(expect.arrayContaining([...NOMBRES, '¿Esperar ráfaga?', 'Agrupar ráfaga']));
    // El orden del ancla: el indicador primero (rama lateral), luego la ráfaga en línea hacia el destino.
    const conexiones = (JSON.parse(armado) as { connections: Record<string, { main: { node: string }[][] }> }).connections['¿Atención normal?'].main[0].map((e) => e.node);
    expect(conexiones).toEqual(['¿Indicador de escritura activo?', '¿Esperar ráfaga?']);
    // Un retoque a mano en cualquiera de las dos piezas se detecta y se corrige.
    const alterado = JSON.parse(armado);
    alterado.nodes.find((n: { name: string }) => n.name === 'Indicador de escritura').parameters.options.timeout = 99999;
    alterado.nodes.find((n: { name: string }) => n.name === 'Esperar ráfaga').parameters.unit = 'minutes';
    writeFileSync(join(ambos, 'sintetico-rafaga.json'), JSON.stringify(alterado, null, 2) + '\n');
    expect(verificarFlujo('sintetico-rafaga.json', ambos).estado).toBe('difiere');
    ensamblarFlujo('sintetico-rafaga.json', ambos);
    expect(readFileSync(join(ambos, 'sintetico-rafaga.json'), 'utf8')).toBe(armado);
  });

  it('`core/rafaga/` trae el módulo común (`.mjs`, `.d.mts`) y el nodo Code (`.js`): se revisa en busca de valores reales', () => {
    expect(existsSync(join(carpetas().src, 'core', 'rafaga', 'agrupar-rafaga.js'))).toBe(true);
    expect(existsSync(join(carpetas().src, 'core', 'rafaga', 'rafaga.mjs'))).toBe(true);
  });
});

describe('11. La clave `lienzo` (B3a, 29/11/2026): CEAMI se GENERA desde el JSON armado del Demo B', () => {
  type JF = { name?: string; id?: string; versionId?: string; pinData?: unknown; nodes: { name: string; parameters: Record<string, any> }[] };
  const leerJ = (dir: string, f: string): JF => JSON.parse(readFileSync(join(dir, f), 'utf8')) as JF;
  const escribirManifiestoDe = (dir: string, f: string, cambiar: (m: Record<string, any>) => void) => {
    const ruta = rutaDeManifiesto(f, dir);
    const m = JSON.parse(readFileSync(ruta, 'utf8'));
    cambiar(m);
    writeFileSync(ruta, JSON.stringify(m, null, 2) + '\n');
  };

  it('a. lee el lienzo armado, fija `name`, quita `id`, `versionId` y `pinData`, conserva los REEMPLAZAR_ y pone los marcadores PROPIOS del receptor', () => {
    const dir = copiaDeFlujos();
    // El lienzo con los campos de un flujo VIVO: el generado no los hereda.
    const lienzo = leerJ(dir, DEMO_B_LIENZO) as JF & Record<string, unknown>;
    const conVivos = { name: lienzo.name, id: 'idDeUnFlujoVivo', versionId: 'v1', settings: lienzo['settings'], pinData: { x: [] }, nodes: lienzo.nodes, connections: lienzo['connections'] };
    writeFileSync(join(dir, DEMO_B_LIENZO), JSON.stringify(conVivos, null, 2) + '\n');
    const r = ensamblarEnMemoria(CEAMI, dir);
    const j = JSON.parse(r.texto) as JF;
    expect(j.name).toBe((leerManifiesto(CEAMI) as { nombre: string }).nombre);
    expect('id' in j || 'versionId' in j || 'pinData' in j).toBe(false);
    const t = r.texto;
    for (const m of ['REEMPLAZAR_RUTA_RECEPTOR_CEAMI_DEMO', 'REEMPLAZAR_WABA_ID_CEAMI_DEMO', 'REEMPLAZAR_PHONE_NUMBER_ID_B', 'REEMPLAZAR_URL_VERIFICADOR_RECEPTOR', 'REEMPLAZAR_RUTA_CARRITO_CEAMI_DEMO']) expect(t, m).toContain(m);
    // `marcadoresPropios`: la ruta del carrito del lienzo no queda (token completo).
    expect(t).not.toMatch(/REEMPLAZAR_RUTA_CARRITO(?![A-Z0-9_])/);
    expect(t).not.toContain('REEMPLAZAR_RUTA_RECEPTOR_DEMO_B');
    expect(t).not.toContain('REEMPLAZAR_WABA_ID_DEMO_B');
    // Sobre el repositorio: idéntico a lo versionado.
    expect(Buffer.from(ensamblarEnMemoria(CEAMI).texto, 'utf8').equals(bytes(join(RAIZ_FLUJOS, CEAMI)))).toBe(true);
  });

  it('b. `verificar` regenera y compara byte a byte; CONTRAPRUEBA: cambiar el Demo B sin regenerar CEAMI hace fallar a CEAMI', () => {
    expect(verificarFlujo(CEAMI).estado).toBe('identico');
    const dir = copiaDeFlujos();
    const j = leerJ(dir, DEMO_B_LIENZO);
    const agente = j.nodes.find((n) => n.name === 'AI Agent NovuChat')!;
    agente.parameters['options'].systemMessage += '\nUNA REGLA NUEVA DEL LIENZO.';
    writeFileSync(join(dir, DEMO_B_LIENZO), JSON.stringify(j, null, 2) + '\n');
    expect(verificarFlujo(DEMO_B_LIENZO, dir).estado).toBe('identico'); // el prompt vive en el JSON del lienzo
    const r = verificarFlujo(CEAMI, dir);
    expect(r.estado).toBe('difiere');
    expect(r.diferencias.join(' ')).toContain('lienzo');
    // Regenerar lo arregla, y el generado trae el cambio del lienzo.
    expect(ensamblarFlujo(CEAMI, dir)).toBe(true);
    expect(verificarFlujo(CEAMI, dir).estado).toBe('identico');
    expect(readFileSync(join(dir, CEAMI), 'utf8')).toContain('UNA REGLA NUEVA DEL LIENZO.');
    // Un módulo cambiado sin regenerar: fallan los dos.
    const dir2 = copiaDeFlujos();
    const mod = join(dir2, 'src', 'core', 'venta', 'texto-enviado.js');
    writeFileSync(mod, readFileSync(mod, 'utf8') + '// alterado\n');
    expect(verificarFlujo(DEMO_B_LIENZO, dir2).estado).toBe('difiere');
    expect(verificarFlujo(CEAMI, dir2).estado).toBe('difiere');
    // El JSON generado borrado: `verificar` lo dice, `ensamblar` lo crea.
    const dir3 = copiaDeFlujos();
    rmSync(join(dir3, 'clientes/ceami-demo'), { recursive: true, force: true });
    expect(verificarFlujo(CEAMI, dir3).diferencias[0]).toMatch(/falta el JSON generado/);
    expect(ensamblarFlujo(CEAMI, dir3)).toBe(true);
    expect(bytes(join(dir3, CEAMI)).equals(bytes(join(RAIZ_FLUJOS, CEAMI)))).toBe(true);
  });

  it('c. sin `lienzo`, todo queda como estaba: cada manifiesto propio verifica idéntico', () => {
    for (const f of CON_MANIFIESTO_PROPIO) expect(verificarFlujo(f).estado, f).toBe('identico');
    expect(CON_MANIFIESTO_PROPIO).not.toContain(CEAMI);
  });

  it('d. CEAMI no tiene `src/` ni entrada en `codigo-propio.json`', () => {
    expect(existsSync(join(RAIZ_FLUJOS, 'clientes/ceami-demo/src'))).toBe(false);
    // La misma ruta que lee `codigo-propio.test.ts` (relativa a Flujos/), para no abrir una lectura nueva fuera de admin/ (filtro de calidad del CI).
    expect(readFileSync(join(RAIZ_FLUJOS, '../docs/arquitectura/codigo-propio.json'), 'utf8')).not.toMatch(/ceami/i);
  });

  it('NIEGA: lienzo sin manifiesto, lienzo encadenado, una clave no admitida, sin `nombre`, sin receptor propio, el flujo como su propio lienzo, una ruta que sale, y `extraer`', () => {
    const casos: [string, (m: Record<string, any>) => void, RegExp][] = [
      ['lienzo sin manifiesto', (m) => { m.lienzo = 'latido-n8n.json'; }, /no tiene manifiesto/],
      ['clave no admitida', (m) => { m.prompts = {}; }, /no admite la clave «prompts»/],
      ['sin nombre', (m) => { delete m.nombre; }, /necesita `nombre`/],
      ['sin receptor propio', (m) => { delete m.receptor; delete m.codigo; }, /no declara su propio `receptor`/],
      ['su propio lienzo', (m) => { m.lienzo = CEAMI; }, /su propio lienzo/],
      ['ruta que sale', (m) => { m.lienzo = '../fuera.json'; }, /lienzo/],
      ['marcadoresPropios: el del lienzo no existe', (m) => { m.marcadoresPropios = { REEMPLAZAR_NO_EXISTE: 'REEMPLAZAR_OTRO' }; }, /no tiene el marcador REEMPLAZAR_NO_EXISTE/],
      ['marcadoresPropios: el propio no es un marcador', (m) => { m.marcadoresPropios = { REEMPLAZAR_RUTA_CARRITO: '/webhook/x' }; }, /renombra un REEMPLAZAR_/],
      ['marcadoresPropios: el propio ya está en el lienzo', (m) => { m.marcadoresPropios = { REEMPLAZAR_RUTA_CARRITO: 'REEMPLAZAR_PHONE_NUMBER_ID_B' }; }, /ya está en el lienzo/],
      ['la misma ruta del receptor del lienzo', (m) => { m.receptor.marcadorRuta = 'REEMPLAZAR_RUTA_RECEPTOR_CEAMI_DEMO'; m.receptor.wabaIdEsperado = 'REEMPLAZAR_WABA_ID_DEMO_B'; }, /conserva el marcador REEMPLAZAR_WABA_ID_DEMO_B/],
    ];
    for (const [nombre, cambiar, error] of casos) {
      const dir = copiaDeFlujos();
      escribirManifiestoDe(dir, CEAMI, cambiar);
      expect(() => ensamblarEnMemoria(CEAMI, dir), nombre).toThrow(error);
      borrarTemporales();
    }
    // Encadenado: el lienzo se arma a su vez desde otro lienzo.
    const dir = copiaDeFlujos();
    escribirManifiestoDe(dir, DEMO_B_LIENZO, (m) => { m.lienzo = 'clientes/demo-a/demo-a-agendamiento.json'; });
    expect(() => ensamblarEnMemoria(CEAMI, dir)).toThrow(/no se encadenan/);
    expect(() => extraerFlujo(CEAMI, { raiz: copiaDeFlujos() })).toThrow(/se genera desde el lienzo/);
  });
});

describe('12. La clave `credenciales` (30/11/2026): con `lienzo`, las credenciales con nombre son propias por manifiesto', () => {
  type Cred = { id?: string; name?: string };
  type JC = { nodes: { name: string; credentials?: Record<string, Cred> }[] };
  const escribirManifiestoDe = (dir: string, f: string, cambiar: (m: Record<string, any>) => void) => {
    const ruta = rutaDeManifiesto(f, dir);
    const m = JSON.parse(readFileSync(ruta, 'utf8'));
    cambiar(m);
    writeFileSync(ruta, JSON.stringify(m, null, 2) + '\n');
  };
  /** `tipo|nombre` → cantidad de nodos, de un JSON de flujo (las credenciales sin nombre aparecen como `tipo|`). */
  const credencialesDe = (texto: string): Record<string, number> => {
    const r: Record<string, number> = {};
    for (const n of (JSON.parse(texto) as JC).nodes) for (const [t, c] of Object.entries(n.credentials ?? {})) { const k = `${t}|${c.name ?? ''}`; r[k] = (r[k] ?? 0) + 1; }
    return r;
  };
  const INGESTA = 'httpHeaderAuth|Cierres NovuChat B (auto)';
  const WHATSAPP = 'whatsAppApi|WhatsApp account 2';

  it('CEAMI: ninguna «Cierres NovuChat B (auto)» ni «WhatsApp account 2»; las suyas en los mismos nodos; Gemini (sin nombre) heredada; ningún id escrito', () => {
    const ceami = readFileSync(join(RAIZ_FLUJOS, CEAMI), 'utf8');
    const lienzo = readFileSync(join(RAIZ_FLUJOS, DEMO_B_LIENZO), 'utf8');
    expect(ceami).not.toContain('Cierres NovuChat B (auto)');
    expect(ceami).not.toContain('WhatsApp account 2');
    const enLienzo = credencialesDe(lienzo);
    const enCeami = credencialesDe(ceami);
    expect(enLienzo[WHATSAPP]).toBe(15);
    expect(enCeami['httpHeaderAuth|NovuChat ingesta (ceami-demo)']).toBe(enLienzo[INGESTA]);
    expect(enCeami['whatsAppApi|WhatsApp CEAMI demo']).toBe(enLienzo[WHATSAPP]);
    // Con `modelo: claude-haiku-5-5` (15/12/2026) el sub-nodo Gemini del agente pasó a Anthropic; los `googleGemini` de audio e imagen siguen heredando la de Gemini.
    expect(enCeami['googlePalmApi|']).toBe(enLienzo['googlePalmApi|']! - 1);
    expect(enCeami['anthropicApi|Anthropic NovuChat']).toBe(1);
    // Toda credencial con nombre del generado está mapeada: no queda ninguna con un nombre del lienzo.
    const nombresLienzo = new Set(Object.keys(enLienzo).map((k) => k.split('|')[1]).filter((n) => n !== ''));
    for (const k of Object.keys(enCeami)) expect(nombresLienzo.has(k.split('|')[1]!), k).toBe(false);
    // Los mismos nodos con el mismo tipo, y el nombre es el del mapa; el id sigue vacío (nunca se escribe) y el objeto no gana claves.
    const mapa = (leerManifiesto(CEAMI) as { credenciales: Record<string, string> }).credenciales;
    const porNodo = new Map((JSON.parse(lienzo) as JC).nodes.map((n) => [n.name, n.credentials]));
    for (const n of (JSON.parse(ceami) as JC).nodes) {
      const delLienzo = porNodo.get(n.name);
      if (!n.credentials) { expect(delLienzo, n.name).toBeUndefined(); continue; }
      if (n.type === '@n8n/n8n-nodes-langchain.lmChatAnthropic') { expect(Object.keys(delLienzo ?? {}), n.name).toEqual(['googlePalmApi']); continue; }
      expect(Object.keys(n.credentials), n.name).toEqual(Object.keys(delLienzo ?? {}));
      for (const [t, c] of Object.entries(n.credentials)) {
        const l = delLienzo![t]!;
        expect(Object.keys(c)).toEqual(Object.keys(l));
        expect(c.id).toBe(l.id);
        expect(c.name, `${n.name} ${t}`).toBe(l.name ? mapa[`${t}|${l.name}`] : l.name);
      }
    }
    // CONTRAPRUEBA: el lienzo sí los tiene (sin el mapa, CEAMI los heredaría).
    expect(lienzo).toContain('Cierres NovuChat B (auto)');
    expect(lienzo).toContain('WhatsApp account 2');
  });

  it('cambia SOLO los nombres: con otro mapa, el generado difiere únicamente en esos nombres', () => {
    const dir = copiaDeFlujos();
    escribirManifiestoDe(dir, CEAMI, (m) => { m.credenciales = { [INGESTA]: 'Ingesta de otro nombre', [WHATSAPP]: 'WhatsApp de otro nombre' }; });
    const otro = ensamblarEnMemoria(CEAMI, dir).texto;
    const versionado = readFileSync(join(RAIZ_FLUJOS, CEAMI), 'utf8');
    expect(otro).not.toBe(versionado);
    expect(otro.replaceAll('"Ingesta de otro nombre"', '"NovuChat ingesta (ceami-demo)"').replaceAll('"WhatsApp de otro nombre"', '"WhatsApp CEAMI demo"')).toBe(versionado);
  });

  it('NIEGA, cada caso con su contraprueba: falta una entrada, un id en el lienzo, nombre propio igual al del lienzo, clave o tipo desconocidos, forma no válida', () => {
    const casos: [string, (m: Record<string, any>) => void, RegExp, ((dir: string) => void)?][] = [
      ['sin la entrada de WhatsApp', (m) => { delete m.credenciales[WHATSAPP]; }, /faltan: whatsAppApi\|WhatsApp account 2/],
      ['sin la entrada de la ingesta', (m) => { delete m.credenciales[INGESTA]; }, /faltan: httpHeaderAuth\|Cierres NovuChat B \(auto\)/],
      ['sin la clave `credenciales`', (m) => { delete m.credenciales; }, /toda credencial con nombre tiene que estar en `credenciales`/],
      ['nombre propio igual al del lienzo (el mismo)', (m) => { m.credenciales[WHATSAPP] = 'WhatsApp account 2'; }, /nombre de credencial del lienzo/],
      ['nombre propio igual a OTRO nombre del lienzo', (m) => { m.credenciales[WHATSAPP] = 'Cierres NovuChat B (auto)'; }, /nombre de credencial del lienzo/],
      ['clave que el lienzo no tiene', (m) => { m.credenciales['whatsAppApi|Otra cuenta'] = 'WhatsApp CEAMI otra'; }, /«whatsAppApi\|Otra cuenta», que el lienzo no tiene/],
      ['tipo inexistente en el lienzo', (m) => { m.credenciales['slackApi|WhatsApp account 2'] = 'Slack CEAMI'; }, /el tipo slackApi, que no existe en el lienzo/],
      ['clave sin forma tipo|nombre', (m) => { m.credenciales['WhatsApp account 2'] = 'WhatsApp CEAMI demo'; }, /no tiene la forma <tipo>\|<nombre en el lienzo>/],
      ['nombre propio con forma de token', (m) => { m.credenciales[WHATSAPP] = `EAA${'x'.repeat(20)}`; }, /no tiene la forma de un nombre de credencial/],
      ['nombre propio con comillas', (m) => { m.credenciales[WHATSAPP] = 'Whats"App'; }, /no tiene la forma de un nombre de credencial/],
      ['nombre propio demasiado corto', (m) => { m.credenciales[WHATSAPP] = 'WA'; }, /no tiene la forma de un nombre de credencial/],
      ['nombre propio que no es texto (un objeto con id)', (m) => { m.credenciales[WHATSAPP] = { id: 'x', name: 'WhatsApp CEAMI demo' }; }, /no tiene la forma de un nombre de credencial/],
      ['`credenciales` como lista', (m) => { m.credenciales = [WHATSAPP]; }, /`credenciales` es un objeto/],
      ['un id en una credencial del lienzo', () => {}, /trae un id en la credencial whatsAppApi/, (dir) => {
        const j = JSON.parse(readFileSync(join(dir, DEMO_B_LIENZO), 'utf8')) as JC;
        const n = j.nodes.find((x) => x.credentials?.['whatsAppApi'])!;
        n.credentials!['whatsAppApi']!.id = 'idDeUnaCredencial';
        writeFileSync(join(dir, DEMO_B_LIENZO), JSON.stringify(j, null, 2) + '\n');
      }],
    ];
    for (const [nombre, cambiar, error, romperLienzo] of casos) {
      const dir = copiaDeFlujos();
      escribirManifiestoDe(dir, CEAMI, cambiar);
      if (romperLienzo) romperLienzo(dir);
      expect(() => ensamblarEnMemoria(CEAMI, dir), nombre).toThrow(error);
      borrarTemporales();
    }
    // El mensaje nunca repite el valor propio rechazado (podría ser un secreto pegado por error).
    const dirT = copiaDeFlujos();
    escribirManifiestoDe(dirT, CEAMI, (m) => { m.credenciales[WHATSAPP] = `EAA${'z'.repeat(20)}`; });
    let msg = '';
    try { ensamblarEnMemoria(CEAMI, dirT); } catch (e) { msg = (e as Error).message; }
    expect(msg).toMatch(/no tiene la forma/);
    expect(msg).not.toContain('zzzz');
    // CONTRAPRUEBA general: el mapa versionado arma sin error (el id VACÍO del lienzo real no hace fallar) y cambia las 28 credenciales con nombre.
    expect(() => ensamblarEnMemoria(CEAMI, copiaDeFlujos())).not.toThrow();
    expect((ensamblarEnMemoria(CEAMI) as { credencialesCambiadas?: number }).credencialesCambiadas).toBe(28);
  });

  it('sin `lienzo` no se mira: el Demo B (credenciales con nombre, sin mapa) y los demás manifiestos verifican idénticos', () => {
    for (const f of CON_MANIFIESTO_PROPIO) expect(verificarFlujo(f).estado, f).toBe('identico');
    expect((leerManifiesto(DEMO_B_LIENZO) as { credenciales?: unknown }).credenciales).toBeUndefined();
    expect(Buffer.from(ensamblarEnMemoria(DEMO_B_LIENZO).texto, 'utf8').equals(bytes(join(RAIZ_FLUJOS, DEMO_B_LIENZO)))).toBe(true);
  });

  it('la forma del nombre propio es la de `construir.mjs` (`FORMA_NOMBRE_CREDENCIAL` y `PARECE_SECRETO`): las dos expresiones no divergen', () => {
    // Desde la E1 de Casa Bermejo (14/12/2026) las dos expresiones viven en el armador común de venta digital (opción `local`), no en el construir.mjs del cliente.
    const construir = readFileSync(join(RAIZ_FLUJOS, 'src/modulos/venta-digital/construir-venta.mjs'), 'utf8');
    const ensamblador = readFileSync(SCRIPT, 'utf8');
    for (const nombre of ['FORMA_NOMBRE_CREDENCIAL', 'PARECE_SECRETO']) {
      const de = (t: string) => new RegExp(`const ${nombre} = (/.+/u?);`).exec(t)?.[1];
      expect(de(construir), nombre).toBeTruthy();
      expect(de(ensamblador), nombre).toBe(de(construir));
    }
  });
});
