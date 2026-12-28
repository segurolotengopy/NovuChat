/**
 * NOMBRES ÚNICOS EN EL CÓDIGO COMÚN (dueña del core, 29/11/2026).
 *
 * Los archivos `.js` de `Flujos/src/` se PEGAN uno detrás del
 * otro dentro de un nodo Code de n8n. Si dos archivos declaran una función con el mismo nombre y un flujo los incluye en el
 * mismo nodo, la segunda declaración PISA a la primera sin error. Es un defecto silencioso, como el de `apPlantillaAviso`
 * (`core/conversacion/aviso-recepcion.js` con cuatro parámetros y `modulos/pedidos/aviso-plantilla.js` con uno).
 *
 * Esta barrera es PURA (lee el disco; sin emulador ni red). Falla si:
 *  (a) dos archivos `.js` declaran en su nivel superior una función con el mismo nombre y la pareja no está en EXCEPCIONES;
 *  (b) una excepción ya no hace falta (el nombre dejó de repetirse): SOBRA y hay que borrarla (la lista solo baja);
 *  (c) una excepción no tiene motivo, o su vencimiento pasa del 31/01/2027 (o de la fecha de su tanda, si es de la renovación única: `migracion/renovacion.ts`).
 * Los `.mjs` no cuentan: son módulos del armado (tienen su propio ámbito) y no se pegan en un nodo.
 *
 * Sirvió de red para la mudanza de `experimental/venta-digital/src` a `modulos/venta-digital/` (Etapa 1a): las copias de nodos
 * que ya vivían en core se borraron, y las dos excepciones que las nombraban (`cnPrueba`, `cnValorDeMeta`) salieron de la lista.
 * Cada regla trae su contraprueba, sobre directorios temporales.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { CARPETA_FLUJOS_DEL_REPO } from '../lib/flujos-de-cliente';
import { LIMITE_DE_RENOVACION, TOPE_DE_RENOVADAS, limiteDe, problemasDeRenovacion, renovar, tandaDeNombre, type Tanda } from './migracion/renovacion';

/** Las raíces donde vive código común que se pega en nodos (desde la Etapa 1a, la venta digital está dentro de `src/modulos/`). */
const RAICES = ['src'];
const VENCE_MAXIMO = '2027-01-31';
/** Cuántos nombres repetidos hay declarados, medido el 28/12/2026. SOLO BAJA (hasta ese día esta lista no tenía tope). */
const TOPE = 42;

type Excepcion = { archivos: readonly string[]; motivo: string; vence: string; renovada?: Tanda };

/**
 * DOS BIBLIOTECAS DISTINTAS CON EL MISMO PREFIJO `av`: los avisos de la venta digital (`src/modulos/venta-digital/avisos.js`,
 * los incluyen Casa Bermejo y Walisuma) y los avisos al restaurante (`core/sin-agente/avisos.js`, los incluye
 * venta-minima de Q'Taco). Ningún flujo incluye las dos, así que hoy no se pisan; pero cuando la de venta
 * digital suba a `modulos/venta-digital/` el choque de nombres sigue. Se renombra la de venta digital en la Etapa 5 de la migración
 * (la que mueve los avisos), cuando sus JSON ya se regeneran.
 */
const AV_DOS_BIBLIOTECAS = ['avAjustarFinal', 'avCanon', 'avCoincide', 'avCortar', 'avCuerpoBase', 'avDestinatarios', 'avDigitos', 'avLimpio',
  'avNorm', 'avPalabrasProhibidas', 'avParametro', 'avPlantilla', 'avPrefijos', 'avPrimerNombre', 'avProhibidas', 'avSinBordes', 'avSinProhibidas',
  'avTexto', 'avUnificar'];
const MOTIVO_AV = 'Dos bibliotecas distintas con el mismo prefijo (avisos de la venta digital y avisos al restaurante): ningún flujo incluye las dos. '
  + 'La de venta digital se renombra en la Etapa 5 de la migración de Walisuma y Bermejo, cuando mueve los avisos.';

/** El bloque de accesores de «Config base» (`ficha.js`, copiado byte a byte en `datos-del-comercio.js`). */
const DATOS_DEL_COMERCIO_DOS_COPIAS = ['vdCampo', 'vdDato', 'vdFrase', 'vdIntro', 'vdOpciones', 'vdPlantilla', 'vdPrefijoDeFrase', 'vdTextoFijo'];
const MOTIVO_DATOS = 'Dos copias idénticas (byte a byte, lo vigila `datos-del-comercio.test.ts`) del bloque de accesores de «Config base»: `ficha.js` lo trae con la ficha de la venta común y `datos-del-comercio.js` lo trae solo, para Casa Bermejo, '
  + 'cuya ficha es propia. Ningún flujo incluye los dos archivos. Se retira `datos-del-comercio.js` cuando Casa Bermejo use `ficha.js` (etapa de la ficha común de su migración).';

/** Utilidades de nodo de los esqueletos de agenda (core) y de venta digital. Dueño: Sesión Principal. */
const MOTIVO_DOS_ESQUELETOS = 'Utilidades de nodo de dos esqueletos; ningún flujo incluye los dos archivos. `cnJsonDeGemini` y `cnAtencion` difieren en conducta. '
  + 'Se unifican al regenerar los flujos de venta digital. Dueño: Sesión Principal.';

/**
 * Nombres repetidos DECLARADOS: nombre → los archivos (relativos a `Flujos/`) que lo declaran, el porqué y hasta cuándo.
 * SOLO BAJA. Medido el 29/11/2026 sobre main (menos las dos copias de nodos que se borraron en la Etapa 1a): 21 nombres en 3 parejas de archivos (`ascendientes` está en dos `.mjs` y no cuenta).
 */
export const EXCEPCIONES: Record<string, Excepcion> = {
  ...Object.fromEntries(AV_DOS_BIBLIOTECAS.map((n) => [n, {
    archivos: ['src/modulos/venta-digital/avisos.js', 'src/core/sin-agente/avisos.js'], motivo: MOTIVO_AV, ...renovar('venta-digital-avisos'),
  }])),
  apPlantillaAviso: {
    archivos: ['src/core/conversacion/aviso-recepcion.js', 'src/modulos/pedidos/aviso-plantilla.js'],
    motivo: 'Defecto preexistente: firmas distintas. La canónica es la de core; la del módulo se renombra en la Etapa 5 de la migración de Walisuma (mueve los avisos), para no regenerar dos veces los JSON de Walisuma y Bermejo.',
    ...renovar('venta-digital-avisos'),
  },
  // E2 de Casa Bermejo (15/12/2026): los accesores de «Config base» de `ficha.js` también viven solos en `datos-del-comercio.js`, para el flujo cuyo código propio no usa `ficha.js` entero. Ningún flujo incluye los dos archivos
  // (declararían lo mismo dos veces); `datos-del-comercio.test.ts` compara el bloque byte a byte con el de `ficha.js`. Se retira la copia cuando todo flujo use `ficha.js`.
  ...Object.fromEntries(DATOS_DEL_COMERCIO_DOS_COPIAS.map((n) => [n, {
    archivos: ['src/modulos/venta-digital/datos-del-comercio.js', 'src/modulos/venta-digital/ficha.js'],
    motivo: MOTIVO_DATOS, ...renovar('venta-digital-datos'),
  }])),
  limpiarRubro: {
    archivos: ['src/core/captacion/procesar-respuesta.js', 'src/modulos/captacion/estado-de-la-conversacion.js'],
    motivo: 'Van en nodos distintos del chat de NovuChat («Procesar respuesta» y «Estado de la conversación»), así que hoy no se pisan. Unificar en la pieza común de captación.',
    ...renovar('chat-novuchat'),
  },
  // B4 (08/12/2026): las variantes de esqueleto de «Carga de entrada» y «Config del negocio» se repiten con otra variante de la misma pieza común. Cada flujo incluye UNA sola por nodo (las marcas `@@<modo><+paquetes>><paquete>` y su equivalente en agenda y venta mínima).
  ...Object.fromEntries(['cnPrueba', 'cnValorDeMeta'].map((n) => [n, {
    archivos: ['src/core/sin-agente/agenda/carga-de-entrada.js', 'src/core/sin-agente/turno/carga-de-entrada.js'],
    motivo: 'Dos variantes de «Carga de entrada»: la de agenda mínima (corre antes de «Config base» y no filtra eventos) y la común de turno. Un flujo incluye UNA por nodo; unificarlas cambiaría la conducta (B4 no la cambia).',
    ...renovar('utilidades-de-nodo'),
  }])),
  limpiarOferta: {
    archivos: ['src/core/captacion/config-del-negocio.js', 'src/core/sin-agente/chat/config-del-negocio.js'],
    motivo: 'Dos variantes de «Config del negocio»: la de captación mínima (congelada) y la del chat; un flujo incluye UNA por nodo. Se unifican cuando se retire captación mínima.',
    ...renovar('captacion-minima'),
  },
  // 25/12/2026: el PR 1456 creó la pieza de core y el 1453/1457 la copia de venta digital; cada uno pasaba solo y juntos se repiten.
  cbQrVencido: {
    archivos: ['src/core/qr-vencido.js', 'src/modulos/venta-digital/cobro.js'],
    motivo: 'Misma conducta en las dos; ningún nodo incluye ambas (Demo B y CEAMI llevan la de core; Casa Bermejo y Walisuma, la del módulo). La copia del módulo se borra al regenerar los flujos de venta digital. Dueño: Sesión Principal.',
    ...renovar('utilidades-de-nodo'),
  },
  // Tanda 1 (23/12/2026): las utilidades de nodo y la atención del teléfono del esqueleto de agenda pasan a core. Dueño: Sesión Principal.
  ...Object.fromEntries(['cnNodo', 'cnPrimero', 'cnTodos', 'cnCfg', 'cnDigitos', 'cnRecorte', 'cnTextoDeGemini', 'cnJsonDeGemini'].map((n) => [n, {
    archivos: ['src/core/sin-agente/agenda/utilidades-de-nodo.js', 'src/modulos/venta-digital/nodos/_comun.js'], motivo: MOTIVO_DOS_ESQUELETOS, ...renovar('utilidades-de-nodo'),
  }])),
  cnAtencion: {
    archivos: ['src/core/sin-agente/agenda/atencion-del-telefono.js', 'src/modulos/venta-digital/nodos/_comun.js'], motivo: MOTIVO_DOS_ESQUELETOS, ...renovar('utilidades-de-nodo'),
  },
};

/** Los archivos `.js` bajo `dir`, a cualquier profundidad. */
function archivosJs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const salida: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const ruta = join(dir, e.name);
    if (e.isDirectory()) salida.push(...archivosJs(ruta));
    else if (e.isFile() && e.name.endsWith('.js')) salida.push(ruta);
  }
  return salida;
}

/**
 * Los nombres que, repetidos en el mismo nodo, se PISAN EN SILENCIO: las funciones declaradas en el nivel superior (línea que empieza
 * con `function` o `async function`) y las variables `var` del nivel superior (`var X` también puede redeclararse sin error).
 * `const` y `let` NO cuentan a propósito: repetidos en el mismo nodo dan un SyntaxError visible al ejecutar, no un pisado silencioso,
 * y hay variantes de un mismo nodo (`core/`, `core/venta/`, `core/captacion/`) que repiten esos nombres sin ir nunca juntas.
 */
export function funcionesDeNivelSuperior(codigo: string): string[] {
  const nombres: string[] = [];
  for (const m of codigo.matchAll(/^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/gm)) nombres.push(m[1]!);
  for (const m of codigo.matchAll(/^var\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm)) nombres.push(m[1]!);
  return nombres;
}

/** Nombre → archivos (relativos a `base`) que lo declaran, solo los que se repiten en más de un archivo. */
export function repetidos(base: string, raices: readonly string[]): Map<string, string[]> {
  const donde = new Map<string, Set<string>>();
  for (const r of raices) {
    for (const ruta of archivosJs(join(base, r))) {
      const rel = relative(base, ruta).split('\\').join('/');
      for (const n of funcionesDeNivelSuperior(readFileSync(ruta, 'utf8'))) {
        if (!donde.has(n)) donde.set(n, new Set());
        donde.get(n)!.add(rel);
      }
    }
  }
  const salida = new Map<string, string[]>();
  for (const [n, s] of donde) if (s.size > 1) salida.set(n, [...s].sort());
  return salida;
}

/** Hoy en La Paz (UTC-4 fijo), `aaaa-mm-dd`. */
const hoyLaPaz = (): string => new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 10);

/**
 * Los incumplimientos de la barrera: lista vacía = en regla. Una excepción VENCIDA (su `vence` ya pasó) también falla: el vencimiento
 * obliga a resolverla o a pedir una prórroga con su porqué, no es un adorno. `hoy` entra por parámetro para las contrapruebas.
 */
export function problemas(rep: Map<string, string[]>, excepciones: Record<string, Excepcion>, hoy: string = hoyLaPaz()): string[] {
  const salida: string[] = [];
  for (const [n, archivos] of [...rep].sort(([a], [b]) => a.localeCompare(b))) {
    const e = excepciones[n];
    if (!e) { salida.push(`${n}: declarado en ${archivos.join(' y ')}. Si un flujo incluye los dos en el mismo nodo, uno pisa al otro. Renombre uno (prefijo de su pieza) o declárelo en EXCEPCIONES con su porqué.`); continue; }
    const declarados = [...e.archivos].sort();
    if (declarados.join('|') !== archivos.join('|')) salida.push(`${n}: la excepción declara ${declarados.join(' y ')}, pero hoy lo declaran ${archivos.join(' y ')}.`);
  }
  for (const [n, e] of Object.entries(excepciones)) {
    if (!rep.has(n)) salida.push(`${n}: SOBRA en EXCEPCIONES (ya no se repite); bórrela, la lista solo baja.`);
    if (typeof e.motivo !== 'string' || e.motivo.trim() === '') salida.push(`${n}: la excepción no tiene motivo.`);
    const limite = limiteDe(e, VENCE_MAXIMO);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.vence) || e.vence > limite) salida.push(`${n}: el vencimiento ${e.vence} pasa del ${limite} o no es una fecha.`);
    else if (e.vence < hoy) salida.push(`${n}: la excepción VENCIÓ el ${e.vence}; resuélvala (renombre o borre la copia) o prorróguela con su porqué.`);
  }
  return salida;
}

describe('nombres únicos en el código común (lo que se pega en un nodo Code)', () => {
  it('el repositorio está en regla: todo nombre repetido está declarado, y ninguna excepción sobra', () => {
    expect(problemas(repetidos(CARPETA_FLUJOS_DEL_REPO, RAICES), EXCEPCIONES)).toEqual([]);
  });
  it('la lista está exactamente en su tope (solo baja) y toda renovación es de la renovación única', () => {
    expect(Object.keys(EXCEPCIONES)).toHaveLength(TOPE);
    expect(problemasDeRenovacion(EXCEPCIONES, TOPE_DE_RENOVADAS.nombres, tandaDeNombre)).toEqual([]);
  });
});

/** El día de las contrapruebas: fijo. Con el reloj real, el 01/02/2027 fallarían ellas mismas (hallado al simular esa fecha, 28/12/2026). */
const EN_VIGOR = '2026-12-28';
describe('contrapruebas (directorios temporales)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'nombres-unicos-'));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const escribir = (rel: string, codigo: string): void => {
    const ruta = join(tmp, rel);
    mkdirSync(join(ruta, '..'), { recursive: true });
    writeFileSync(ruta, codigo);
  };

  it('NIEGA: dos archivos con la misma función y sin excepción fallan', () => {
    escribir('src/a.js', 'function zzDoble(x) {\n  return x;\n}\n');
    escribir('src/b/c.js', 'const y = 1;\nasync function zzDoble(a, b) {\n  return a + b;\n}\n');
    const rep = repetidos(tmp, ['src']);
    expect([...rep.keys()]).toEqual(['zzDoble']);
    expect(problemas(rep, {})).toHaveLength(1);
  });
  it('la misma pareja declarada en EXCEPCIONES pasa; con otros archivos, falla', () => {
    // Datos propios (no depende de lo que escribió la prueba anterior): una pareja fija en memoria.
    const rep = new Map([['zzDoble', ['src/a.js', 'src/b/c.js']]]);
    const ok = { zzDoble: { archivos: ['src/a.js', 'src/b/c.js'], motivo: 'prueba', vence: VENCE_MAXIMO } };
    expect(problemas(rep, ok, EN_VIGOR)).toEqual([]);
    expect(problemas(rep, { zzDoble: { ...ok.zzDoble, archivos: ['src/a.js', 'src/otro.js'] } }, EN_VIGOR)).toHaveLength(1);
  });
  it('NIEGA: una excepción que ya no se repite SOBRA', () => {
    expect(problemas(new Map(), { zzNada: { archivos: ['src/a.js', 'src/b.js'], motivo: 'x', vence: VENCE_MAXIMO } }, EN_VIGOR)[0]).toMatch(/SOBRA/);
  });
  it('NIEGA: sin motivo o con vencimiento más allá del máximo falla', () => {
    const rep = new Map([['zzDoble', ['src/a.js', 'src/b/c.js']]]);
    expect(problemas(rep, { zzDoble: { archivos: ['src/a.js', 'src/b/c.js'], motivo: ' ', vence: VENCE_MAXIMO } }, EN_VIGOR)).toHaveLength(1);
    expect(problemas(rep, { zzDoble: { archivos: ['src/a.js', 'src/b/c.js'], motivo: 'x', vence: '2027-06-30' } }, EN_VIGOR)).toHaveLength(1);
  });
  it('NIEGA: una renovada llega hasta el límite de la renovación y ni un día más; sin renovar, el tope sigue siendo el 31/01/2027; y también vence', () => {
    const rep = new Map([['zzDoble', ['src/a.js', 'src/b/c.js']]]);
    const con = (vence: string, renovada?: Tanda) => ({ zzDoble: { archivos: ['src/a.js', 'src/b/c.js'], motivo: 'x', vence, ...(renovada ? { renovada } : {}) } });
    expect(problemas(rep, con(LIMITE_DE_RENOVACION, 'demo-a'), '2026-12-28')).toEqual([]);
    expect(problemas(rep, con('2027-03-29', 'demo-a'), '2026-12-28')).toEqual([expect.stringContaining('pasa del 2027-03-28')]);
    expect(problemas(rep, con('2027-02-01'), '2026-12-28')).toEqual([expect.stringContaining('pasa del 2027-01-31')]);
    expect(problemas(rep, con(LIMITE_DE_RENOVACION, 'demo-a'), '2027-03-29')).toEqual([expect.stringContaining('VENCIÓ')]);
  });
  it('NIEGA: una excepción vencida falla; vigente, pasa', () => {
    const rep = new Map([['zzDoble', ['src/a.js', 'src/b/c.js']]]);
    const ex = { zzDoble: { archivos: ['src/a.js', 'src/b/c.js'], motivo: 'x', vence: '2026-12-31' } };
    expect(problemas(rep, ex, '2026-12-31')).toEqual([]);
    expect(problemas(rep, ex, '2027-01-01')[0]).toMatch(/VENCIÓ/);
  });
  it('NIEGA: un `var` del nivel superior repetido también se pisa en silencio; `const` y `let` no cuentan', () => {
    escribir('v/a.js', 'var ZZ_TOPE = 3;\nconst ZZ_FIJO = 1;\n');
    escribir('v/b.js', 'var ZZ_TOPE = 4;\nconst ZZ_FIJO = 2;\nlet ZZ_LET = 0;\n');
    escribir('v/c.js', 'let ZZ_LET = 1;\n');
    const rep = repetidos(tmp, ['v']);
    expect([...rep.keys()]).toEqual(['ZZ_TOPE']);
    expect(problemas(rep, {})).toHaveLength(1);
  });
  it('los .mjs no cuentan, ni una función anidada o dentro de un comentario sangrado', () => {
    escribir('src/m.mjs', 'function zzSolo() {}\n');
    escribir('src/n.js', 'const f = () => {\n  function zzSolo() {}\n};\n  // function zzSolo() {}\n');
    escribir('src/o.js', 'function zzSolo() {}\n');
    expect(repetidos(tmp, ['src']).has('zzSolo')).toBe(false);
  });
  it('una raíz que no existe no rompe nada (una raíz ausente se ignora)', () => {
    expect(repetidos(tmp, ['no-existe']).size).toBe(0);
  });
});
