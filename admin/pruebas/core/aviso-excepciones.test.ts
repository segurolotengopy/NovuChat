/**
 * EL AVISO ANTICIPADO DE LAS EXCEPCIONES CON FECHA: `scripts/monitor/aviso-excepciones.mjs` y `.github/workflows/aviso-excepciones.yml` (28/12/2026).
 *
 * Lo que cierra: (1) los tramos de 30, 14, 7 y 3 días, con fechas inventadas; (2) que haya UNA sola Issue, que comente solo al entrar en un tramo
 * y que se cierre sola, con una API falsa; (3) que NINGUNA excepción con fecha quede fuera del inventario; (4) los permisos del workflow.
 * Documento: `docs/arquitectura/excepciones-con-fecha.md`. Sin emulador ni red.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { afterAll, describe, expect, it } from 'vitest';
// El script es JavaScript sin tipos propios: corre en el workflow sin instalar nada.
// @ts-expect-error
import { FUENTES, TITULO, armarInforme, diasEntre, excepcionesDelModulo, hoyLaPaz, sincronizarIssue, textoDelInforme, tramoDe } from '../../../scripts/monitor/aviso-excepciones.mjs';
import { entornoDelEmulador } from './entorno-del-hijo.ts';
import { EXCEPCIONES as DE_MIGRACION } from './migracion/excepciones';
import { EXCEPCIONES_DE_BAJA } from './ux/baja';

type Grupo = { vence: string; registro: string; dias: number; tramo: number; cuantas: number };
type Informe = { hoy: string; total: number; proxima: string | null; porVencer: Grupo[] };

const PRUEBAS = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAIZ = join(PRUEBAS, '..', '..');
const SCRIPT = join(RAIZ, 'scripts', 'monitor', 'aviso-excepciones.mjs');
const tmp = mkdtempSync(join(tmpdir(), 'aviso-exc-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

type Exc = { registro: string; clave: string; vence: string };
const exc = (vence: string, registro = 'core/x.ts · A', clave = 'k'): Exc => ({ registro, clave, vence });

describe('los tramos (fechas inventadas)', () => {
  it('30, 14, 7 y 3 días, con sus bordes; hoy o pasada es 0; más de 30, nada', () => {
    const esperado: Array<[number, number | null]> = [[31, null], [30, 30], [15, 30], [14, 14], [8, 14], [7, 7], [4, 7], [3, 3], [1, 3], [0, 0], [-5, 0]];
    for (const [dias, tramo] of esperado) expect(tramoDe(dias), String(dias)).toBe(tramo);
  });
  it('los días son de calendario y cruzan meses, años y bisiestos; NIEGA: una fecha que no existe lanza', () => {
    expect(diasEntre('2030-12-30', '2031-01-02')).toBe(3);
    expect(diasEntre('2032-02-28', '2032-03-01')).toBe(2);
    expect(diasEntre('2030-05-02', '2030-05-01')).toBe(-1);
    for (const mala of ['2030-02-30', 'pronto', '', '2030-5-1']) expect(() => diasEntre('2030-01-01', mala), mala).toThrow(/no es una fecha/);
  });
  it('hoy es el de La Paz: a las 02:00 UTC todavía es el día anterior', () => {
    expect(hoyLaPaz(Date.UTC(2030, 0, 2, 2))).toBe('2030-01-01');
    expect(hoyLaPaz(Date.UTC(2030, 0, 2, 4))).toBe('2030-01-02');
  });
  it('agrupa por fecha y registro, ordena por fecha y deja fuera lo lejano; NIEGA: una fecha rota nombra la excepción', () => {
    const i = armarInforme([exc('2030-01-15'), exc('2030-01-15', undefined, 'k2'), exc('2030-01-04', 'core/y.ts · B'), exc('2030-06-01')], '2030-01-01');
    expect(i.porVencer.map((g: Grupo) => [g.vence, g.tramo, g.cuantas])).toEqual([['2030-01-04', 3, 1], ['2030-01-15', 14, 2]]);
    expect(i).toMatchObject({ total: 4, proxima: '2030-01-04' });
    expect(() => armarInforme([exc('nunca', 'core/z.ts · C', 'mi-clave')], '2030-01-01')).toThrow(/core\/z\.ts · C · mi-clave/);
  });
  it('solo cuenta lo que tiene `vence`: las permanentes, los textos y las funciones no; una lista se recorre igual que un mapa', () => {
    expect(excepcionesDelModulo('f.ts', { M: { a: { vence: '2030-01-01' }, b: { permanente: true } }, L: ['x'], N: 3, f: () => 1, V: {} }))
      .toEqual([{ registro: 'f.ts · M', clave: 'a', vence: '2030-01-01' }]);
    expect(excepcionesDelModulo('f.ts', { L: [{ motivo: 'm' }, { motivo: 'm', vence: '2030-01-02' }] })).toEqual([{ registro: 'f.ts · L', clave: '1', vence: '2030-01-02' }]);
  });
});

type Issue = { number: number; title: string; state: string; body: string; user: { login: string }; pull_request?: object };
/** Una API de Issues en memoria, que anota las escrituras. */
function falsa(issues: Issue[] = []) {
  const escrituras: string[] = [];
  const comentarios: string[] = [];
  const api = async (metodo: string, ruta: string, cuerpo?: Record<string, string>): Promise<unknown> => {
    if (metodo === 'GET') {
      const q = new URLSearchParams(ruta.split('?')[1]);
      const ini = (Number(q.get('page')) - 1) * 100;
      return issues.filter((i) => i.state === 'open').slice(ini, ini + 100);
    }
    escrituras.push(`${metodo} ${ruta}`);
    if (ruta.endsWith('/comments')) { comentarios.push(cuerpo!['body']!); return {}; }
    if (metodo === 'POST') {
      const nueva = { number: issues.length + 1, state: 'open', user: { login: 'github-actions[bot]' }, ...cuerpo } as unknown as Issue;
      issues.push(nueva);
      return nueva;
    }
    Object.assign(issues.find((i) => ruta === `/issues/${i.number}`)!, cuerpo);
    return {};
  };
  return { api, issues, escrituras, comentarios };
}
const informe = (hoy: string, ...e: Exc[]) => armarInforme(e, hoy);

describe('UNA sola Issue: se abre, se actualiza y se cierra', () => {
  it('sin nada por vencer y sin Issue, no escribe nada', async () => {
    const g = falsa();
    expect(await sincronizarIssue(informe('2030-01-01', exc('2030-06-01')), g.api)).toEqual(['nada que avisar']);
    expect(g.escrituras).toEqual([]);
  });
  it('recorre los tramos con la misma Issue: comenta solo al entrar en uno nuevo, y al resolverse la cierra', async () => {
    const g = falsa();
    const dia = (hoy: string) => sincronizarIssue(informe(hoy, exc('2030-02-01')), g.api);
    expect(await dia('2030-01-05')).toEqual(['abierta #1']);
    expect(await dia('2030-01-06')).toEqual(['actualizada #1']);
    expect(await dia('2030-01-18')).toEqual(['actualizada #1 con comentario']);
    expect(await dia('2030-01-19')).toEqual(['actualizada #1']);
    expect(await dia('2030-01-25')).toEqual(['actualizada #1 con comentario']);
    expect(await dia('2030-01-29')).toEqual(['actualizada #1 con comentario']);
    expect(g.comentarios).toHaveLength(3);
    expect(g.issues).toHaveLength(1);
    expect(await sincronizarIssue(informe('2030-01-30', exc('2030-06-01')), g.api)).toEqual(['cerrada #1']);
    expect(g.issues[0]!.state).toBe('closed');
  });
  it('NIEGA: una Issue ajena con el mismo título, o un PR, no se toca', async () => {
    const ajena: Issue = { number: 1, title: TITULO, state: 'open', body: '', user: { login: 'otra-persona' } };
    const pr: Issue = { number: 2, title: TITULO, state: 'open', body: '', user: { login: 'github-actions[bot]' }, pull_request: {} };
    const g = falsa([ajena, pr]);
    expect(await sincronizarIssue(informe('2030-01-01', exc('2030-01-05')), g.api)).toEqual(['abierta #3']);
    expect(g.escrituras).toEqual(['POST /issues']);
  });
  it('NIEGA: con dos repetidas queda la más antigua, aunque esté en la segunda página', async () => {
    const otras = Array.from({ length: 100 }, (_, i): Issue => ({ number: 1000 - i, title: 'otra', state: 'open', body: '', user: { login: 'github-actions[bot]' } }));
    const mia = (number: number): Issue => ({ number, title: TITULO, state: 'open', body: '', user: { login: 'github-actions[bot]' } });
    const g = falsa([mia(9), ...otras, mia(4)]);
    expect(await sincronizarIssue(informe('2030-01-01', exc('2030-01-05')), g.api)).toEqual(['cerrada #9', 'actualizada #4 con comentario']);
  });
  it('si el comentario falla, el cuerpo no se actualiza: al día siguiente se vuelve a avisar', async () => {
    const g = falsa();
    await sincronizarIssue(informe('2030-01-05', exc('2030-02-01')), g.api);
    const rota = (m: string, r: string, c?: Record<string, string>) => (r.endsWith('/comments') ? Promise.reject(new Error('500')) : g.api(m, r, c));
    await expect(sincronizarIssue(informe('2030-01-18', exc('2030-02-01')), rota)).rejects.toThrow('500');
    expect(await sincronizarIssue(informe('2030-01-19', exc('2030-02-01')), g.api)).toEqual(['actualizada #1 con comentario']);
  });
  it('el texto público no lleva la clave ni el motivo, y dice lo vencido', () => {
    const t = textoDelInforme(informe('2030-01-10', exc('2030-01-08', 'core/x.ts · A', 'CLAVE-INTERNA'), exc('2030-01-10')));
    expect(t).toContain('VENCIÓ hace 2 d');
    expect(t).toContain('VENCE HOY');
    expect(t).not.toContain('CLAVE-INTERNA');
  });
});

/** Corre el script de verdad, como en el workflow, en un proceso aparte. */
const correr = (...args: string[]) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: entornoDelEmulador(undefined, { GH_TOKEN: '', GITHUB_REPOSITORY: '' }) });

describe('el script sobre los registros de verdad', () => {
  it('reúne TODAS sin copiar fechas: con un «hoy» lejano aparecen todas, con las cuentas y fechas de sus registros', () => {
    const salida = join(tmp, 'informe.json');
    const r = correr('informe', '--hoy=2099-01-01', `--salida=${salida}`);
    expect(r.status, r.stderr).toBe(0);
    const i = JSON.parse(readFileSync(salida, 'utf8')) as Informe;
    const de = (registro: string) => i.porVencer.filter((g) => g.registro === registro);
    const fechas = (mapa: Record<string, { vence: string }>) => [...new Set(Object.values(mapa).map((e) => e.vence))].sort();
    const suma = (g: { cuantas: number }[]) => g.reduce((n, x) => n + x.cuantas, 0);
    expect(suma(i.porVencer)).toBe(i.total);
    for (const [registro, mapa] of [['core/migracion/excepciones.ts · EXCEPCIONES', DE_MIGRACION], ['core/ux/baja.ts · EXCEPCIONES_DE_BAJA', EXCEPCIONES_DE_BAJA]] as const) {
      expect(suma(de(registro)), registro).toBe(Object.keys(mapa).length);
      expect(de(registro).map((g) => g.vence), registro).toEqual(fechas(mapa));
    }
    expect(new Set(i.porVencer.map((g) => g.registro.split(' · ')[0]))).toEqual(new Set(FUENTES));
  }, 60_000);
  it('NIEGA: fecha inventada que no existe, opción desconocida o Issue sin token salen 2, sin callar', () => {
    for (const args of [['informe', '--hoy=2030-02-30'], ['informe', '--otra=1'], ['issue'], []]) expect(correr(...args).status, args.join(' ')).toBe(2);
    const vacio = join(tmp, 'vacio.json');
    writeFileSync(vacio, JSON.stringify(informe('2030-01-01', exc('2030-06-01'))));
    const r = correr('issue', `--informe=${vacio}`);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('faltan GH_TOKEN');
  }, 60_000);
  it('NIEGA: llamado por un enlace simbólico también corre (y aquí falla por falta de argumentos), no sale 0 sin hacer nada', () => {
    const enlace = join(tmp, 'enlace.mjs');
    symlinkSync(SCRIPT, enlace);
    const r = spawnSync(process.execPath, [enlace], { encoding: 'utf8', env: entornoDelEmulador(undefined) });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('uso:');
  }, 60_000);
});

// ---------------------------------------------------------------------------------------------------------------------------------
// NINGUNA EXCEPCIÓN CON FECHA FUERA DEL INVENTARIO
// ---------------------------------------------------------------------------------------------------------------------------------
const ES_FECHA = /^(vence\w*|caduca\w*|expira\w*|hasta|limite|plazo|vigencia)$/i;
const ES_PORQUE = /^(motivo|porque|porqué|razon|justificacion)$/i;
const CONSTANTE_DE_VENCIMIENTO = /VENC|CADUC|EXPIR/i;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Las líneas donde un archivo DECLARA excepciones con fecha: un objeto (o la interfaz que lo describe) con un porqué y un vencimiento a la vez, o una
 * constante «VENCE…» con una fecha escrita, o un objeto que trae su fecha de `...renovar(…)`/`...renovarFlujo(…)`. `enPruebas` dice si está dentro de un `describe`/`it` (una contraprueba) o en el nivel del módulo.
 */
function declaraciones(texto: string): { linea: number; enPruebas: boolean }[] {
  const f = ts.createSourceFile('x.ts', texto, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const salida: { linea: number; enPruebas: boolean }[] = [];
  const visitar = (n: ts.Node, enPruebas: boolean): void => {
    const miembros = ts.isObjectLiteralExpression(n) ? n.properties : ts.isInterfaceDeclaration(n) || ts.isTypeLiteralNode(n) ? n.members : [];
    const nombres = [...miembros].map((m) => (m.name && (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name)) ? m.name.text : ''));
    const constante = ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && CONSTANTE_DE_VENCIMIENTO.test(n.name.text)
      && !!n.initializer && ts.isStringLiteral(n.initializer) && ISO.test(n.initializer.text);
    const renovada = ts.isObjectLiteralExpression(n) && n.properties.some((m) => ts.isSpreadAssignment(m) && ts.isCallExpression(m.expression)
      && /(^|\.)renovar(Flujo)?$/.test(m.expression.expression.getText(f)));
    if (constante || renovada || (nombres.some((x) => ES_FECHA.test(x)) && nombres.some((x) => ES_PORQUE.test(x)))) {
      salida.push({ linea: f.getLineAndCharacterOfPosition(n.getStart(f)).line + 1, enPruebas });
    }
    const dePrueba = ts.isCallExpression(n) && /^(describe|it|test)\b/.test(n.expression.getText(f));
    n.forEachChild((h) => visitar(h, enPruebas || dePrueba));
  };
  visitar(f, false);
  return salida;
}

/** Si un archivo (ruta relativa a `admin/pruebas/`) toma algo de `core/migracion/renovacion`, con cualquier nombre: `import`, `export … from` o `import()`. */
function importaLaRenovacion(archivo: string, texto: string): boolean {
  const f = ts.createSourceFile('x.ts', texto, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const esElla = (n: ts.Node): boolean => (ts.isStringLiteralLike(n) && n.text.startsWith('.')
    && join(dirname(archivo), n.text).replace(/\.(ts|js)$/, '') === join('core', 'migracion', 'renovacion')) || !!n.forEachChild((h) => esElla(h) || undefined);
  return esElla(f);
}
/** Los que la importan y no son registros: las suites de los registros de al lado, que ponen a prueba su renovación. Lista CERRADA. */
const PRUEBAN_LA_RENOVACION = ['core/migracion/excepciones.test.ts', 'core/ux-baja.test.ts', 'core/ux-identidad.test.ts'];

/**
 * Los registros de una fuente que el aviso NO vería: una constante del módulo sin `export` cuyo objeto lleva `vence`, escrito ahí o traído de
 * `renovar(…)`/`renovarFlujo(…)` (el aviso lee lo que cada fuente EXPORTA). Las funciones que ayudan a armar un registro no cuentan.
 */
function registrosSinExportar(texto: string): string[] {
  const f = ts.createSourceFile('x.ts', texto, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const conFecha = (n: ts.Node): boolean => (ts.isPropertyAssignment(n) && n.name.getText(f) === 'vence')
    || (ts.isCallExpression(n) && /^renovar(Flujo)?$/.test(n.expression.getText(f))) || !!n.forEachChild((h) => conFecha(h) || undefined);
  return f.statements.filter(ts.isVariableStatement)
    .filter((s) => !s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword))
    .flatMap((s) => [...s.declarationList.declarations])
    .filter((d) => d.initializer && !ts.isArrowFunction(d.initializer) && !ts.isFunctionExpression(d.initializer) && conFecha(d.initializer))
    .map((d) => d.name.getText(f));
}

/**
 * Archivos que nombran un porqué y un vencimiento juntos y NO son registros: lista CERRADA, cada uno con su razón. En los `.test.ts` solo se admite
 * lo que está dentro de un `describe`/`it`, salvo los de `FUERA_DE_LAS_PRUEBAS`.
 */
const CONTRAPRUEBA = 'contrapruebas con fechas de ejemplo; el registro de verdad está en FUENTES';
const DATO_DEL_PRODUCTO = 'el motivo y el vencimiento son campos del producto (un turno, un comprobante), no una excepción';
const NO_SON_REGISTROS: Record<string, string> = {
  'core/migracion/renovacion.ts': 'las tandas de la renovación única: sus fechas llegan al aviso por las excepciones que las usan',
  'core/aviso-excepciones.test.ts': CONTRAPRUEBA,
  'core/excepciones-emparejadas.test.ts': 'compara registros que ya están en FUENTES',
  'core/migracion/excepciones.test.ts': CONTRAPRUEBA,
  'core/error-workflow-por-nombre.test.ts': CONTRAPRUEBA,
  'core/expresiones-n8n.test.ts': CONTRAPRUEBA,
  'core/niega-ia.test.ts': CONTRAPRUEBA,
  'core/nucleo-comun.test.ts': CONTRAPRUEBA,
  'core/ux-baja.test.ts': CONTRAPRUEBA,
  'core/ux-derivacion.test.ts': CONTRAPRUEBA,
  'core/ux-identidad.test.ts': CONTRAPRUEBA,
  'capacidades-comunes.test.ts': CONTRAPRUEBA,
  'flujos-origen.test.ts': CONTRAPRUEBA,
  'core/apps-ajenas-escrituras.test.ts': 'registro VACÍO dentro de un `describe`: la prueba de abajo exige que siga vacío',
  'core/turno.test.ts': DATO_DEL_PRODUCTO,
  'modulos/cobros/comprobantes-recibidos-fase2.test.ts': DATO_DEL_PRODUCTO,
  'modulos/cobros/recibidos-reglas.test.ts': DATO_DEL_PRODUCTO,
  'modulos/cobros/ver-comprobante-sin-cierre.test.ts': DATO_DEL_PRODUCTO,
};
/** De los anteriores, los que lo nombran también en el nivel del módulo (un ayudante de contrapruebas, un tipo). */
const FUERA_DE_LAS_PRUEBAS: readonly string[] = [
  'core/migracion/renovacion.ts', 'core/excepciones-emparejadas.test.ts', 'core/migracion/excepciones.test.ts', 'modulos/cobros/recibidos-reglas.test.ts',
  'modulos/cobros/ver-comprobante-sin-cierre.test.ts',
];

const archivosTs = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  (e.isDirectory() ? (e.name === 'node_modules' ? [] : archivosTs(join(dir, e.name))) : /\.(ts|mts|mjs)$/.test(e.name) ? [join(dir, e.name)] : []));

describe('ninguna excepción con fecha queda fuera del inventario', () => {
  const hallados = new Map(archivosTs(PRUEBAS).map((r) => [relative(PRUEBAS, r).split('\\').join('/'), declaraciones(readFileSync(r, 'utf8'))] as const).filter(([, d]) => d.length));

  it('todo archivo que declara excepciones con fecha está en FUENTES, o en la lista cerrada de los que no son registros', () => {
    const fuera = [...hallados].filter(([a]) => !FUENTES.includes(a)).flatMap(([a, d]) => d
      .filter((x) => !(a in NO_SON_REGISTROS) || (!x.enPruebas && !FUERA_DE_LAS_PRUEBAS.includes(a))).map((x) => `${a}:${x.linea}`));
    expect(fuera, 'agregue el archivo a CARGADORES de scripts/monitor/aviso-excepciones.mjs para que se avise antes de su vencimiento').toEqual([]);
  });
  it('solo las FUENTES, y las suites que la ponen a prueba, importan la renovación: nadie más puede renovar una excepción', () => {
    const importan = archivosTs(PRUEBAS).map((r) => [relative(PRUEBAS, r).split('\\').join('/'), readFileSync(r, 'utf8')] as const).filter(([a, t]) => importaLaRenovacion(a, t)).map(([a]) => a);
    expect(importan.filter((a) => !FUENTES.includes(a)).sort()).toEqual(PRUEBAN_LA_RENOVACION);
  });
  it('la lista cerrada no tiene de más: cada archivo sigue existiendo y nombrándolas, y ninguno es una fuente', () => {
    for (const a of Object.keys(NO_SON_REGISTROS)) { expect(hallados.has(a), a).toBe(true); expect(FUENTES, a).not.toContain(a); }
    for (const a of FUERA_DE_LAS_PRUEBAS) expect(a in NO_SON_REGISTROS, a).toBe(true);
  });
  it('el registro de `apps-ajenas-escrituras` sigue vacío: el día que tenga una, se exporta desde un módulo y entra a FUENTES', () => {
    expect(readFileSync(join(PRUEBAS, 'core/apps-ajenas-escrituras.test.ts'), 'utf8')).toMatch(/const EXCEPCIONES: Record<string, \{[^}]*vence: string \}> = \{\};/);
  });
  it('toda fuente exporta sus registros: una constante sin `export` no la vería el aviso', () => {
    for (const a of FUENTES) expect(registrosSinExportar(readFileSync(join(PRUEBAS, a), 'utf8')), a).toEqual([]);
  });
  it('CONTRAPRUEBA: un registro nuevo se detecta por su objeto, por su interfaz y por su constante; en una prueba se marca como tal', () => {
    expect(declaraciones("export const MIAS = { 'a.json': { motivo: 'm', vence: '2030-01-01' } };")).toEqual([{ linea: 1, enPruebas: false }]);
    expect(declaraciones("export const MIAS = { a: { porque: 'm', hasta: FECHA } };")).toHaveLength(1);
    expect(declaraciones('interface Exc { porque: string; caduca: string }')).toHaveLength(1);
    expect(declaraciones("const VENCE_TODO = '2030-01-01';")).toHaveLength(1);
    expect(declaraciones("describe('x', () => { it('y', () => { f({ motivo: 'm', vence: '2030-01-01' }); }); });")).toEqual([{ linea: 1, enPruebas: true }]);
    expect(declaraciones("const qr = { banco: 'b', venceEl: '2030-01-01' }; const promo = { texto: 't', hasta: '2030-01-01' };")).toEqual([]);
  });
  it('CONTRAPRUEBA: un objeto con `...renovar(…)` o `...renovarFlujo(…)` se detecta aunque no nombre su fecha ni su porqué; otro spread, no', () => {
    expect(declaraciones("export const MIAS = { a: { motivo: 'm', ...renovar('demo-a') } };")).toEqual([{ linea: 1, enPruebas: false }]);
    expect(declaraciones("export const MIAS = { a: { ...renovarFlujo('a.json') }, b: { ...r.renovar('demo-a') } };")).toHaveLength(2);
    expect(declaraciones("const x = { motivo: 'm', ...otra('a') };")).toEqual([]);
  });
  it('CONTRAPRUEBA: importar la renovación se detecta con alias, re-exportada, dinámica o con extensión; otro módulo del mismo nombre, no', () => {
    for (const t of ["import { renovar as r } from '../../core/migracion/renovacion';", "export * from '../../core/migracion/renovacion.ts';", "const m = await import('../../core/migracion/renovacion');"]) {
      expect(importaLaRenovacion('tenants/x/nuevo.ts', t), t).toBe(true);
    }
    expect(importaLaRenovacion('core/migracion/otro.ts', "import { renovar } from './renovacion';")).toBe(true);
    expect(importaLaRenovacion('tenants/x/nuevo.ts', "import { renovar } from './renovacion';")).toBe(false);
  });
  it('CONTRAPRUEBA: un registro sin exportar se nombra; exportado, o una función de ayuda, no', () => {
    expect(registrosSinExportar("const OCULTAS = { a: { motivo: 'm', vence: '2030-01-01' } };")).toEqual(['OCULTAS']);
    expect(registrosSinExportar("const OCULTAS = { a: { motivo: 'm', ...renovarFlujo('a.json') } };")).toEqual(['OCULTAS']);
    expect(registrosSinExportar("export const A = { a: { vence: '2030-01-01' } }; const ex = (m: string) => ({ m, vence: V });")).toEqual([]);
  });
});

describe('el workflow: programado, con permisos mínimos y sin secretos', () => {
  const yml = readFileSync(join(RAIZ, '.github', 'workflows', 'aviso-excepciones.yml'), 'utf8');
  const sinComentarios = yml.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  it('corre una vez al día, solo sobre main', () => {
    expect(sinComentarios).toMatch(/schedule:\n\s+- cron: '\d+ \d+ \* \* \*'/);
    expect(sinComentarios).toContain("if: ${{ github.ref == 'refs/heads/main' }}");
  });
  it('permisos: ninguno por omisión; el job, contents: read e issues: write y nada más; sin secretos', () => {
    expect(sinComentarios).toMatch(/^permissions: \{\}$/m);
    expect([...sinComentarios.matchAll(/^\s+([a-z-]+): (read|write)$/gm)].map((m) => `${m[1]}: ${m[2]}`)).toEqual(['contents: read', 'issues: write']);
    expect(sinComentarios).not.toMatch(/secrets\./);
  });
  it('toda acción va fijada por SHA y el checkout no deja credenciales', () => {
    const usos = [...sinComentarios.matchAll(/uses: (\S+)/g)].map((m) => m[1]!);
    expect(usos).toHaveLength(2);
    for (const u of usos) expect(u).toMatch(/^actions\/[a-z-]+@[0-9a-f]{40}$/);
    expect(sinComentarios).toContain('persist-credentials: false');
  });
  it('el token llega solo al paso que escribe la Issue, nunca al que carga código de las pruebas', () => {
    const pasos = sinComentarios.split(/\n\s+- name: /).slice(1);
    const conToken = pasos.filter((p) => p.includes('github.token'));
    expect(conToken).toHaveLength(1);
    expect(conToken[0]).toContain('aviso-excepciones.mjs issue');
    expect(conToken[0]).not.toContain('aviso-excepciones.mjs informe');
  });
});
