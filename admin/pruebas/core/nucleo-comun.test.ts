/**
 * NÚCLEO COMÚN (cierre de la rearquitectura, condiciones 2 y 3).
 *
 *  - Lista cerrada de variantes de los 5 nodos comunes: hoy hay 3 por nodo
 *    (reservas en `core/`, `venta/`, `captacion/`), documentadas en
 *    `Flujos/src/core/VARIANTES.md`. La lista no puede CRECER sin declararse;
 *    cuando una rebanada unifique un nodo, esta lista se achica en el mismo PR.
 *  - Cada variante la usa algún manifiesto (no quedan huérfanas).
 *  - Toda copia incluida en `Flujos/clientes/<tenant>/` de un archivo de core
 *    es idéntica byte a byte (`Flujos/clientes/` ya existe; la regla es sobre sus `.js`).
 *  - M4 de la migración (etapa 0, 12/11/2026): en TODO flujo de producción descubierto del disco, cada nodo
 *    común presente (los 5 del núcleo más «Carga de entrada» y «Puerta del turno») INCLUYE una variante declarada
 *    de `Flujos/src/core`, o tiene una excepción en `migracion/excepciones.ts`.
 *  - El indicador de escritura («escribiendo…», 21/11/2026) es parte del núcleo común OBLIGATORIO: todo flujo con agente (cualquier JSON versionado,
 *    de producción, de prueba o de ensayo) lleva los dos nodos de `Flujos/src/core/indicador/` sin alterar; los congelados no se tocan.
 * Cada regla trae su contraprueba.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RAIZ_FLUJOS, leerManifiesto } from '../../scripts/ensamblar-flujo.mjs';
import type { Flujo } from '../lib/flujo';
import { CARPETA_FLUJOS_DEL_REPO, flujosDeProduccion, flujosVersionados } from '../lib/flujos-de-cliente';
import { NODOS_COMUNES, esSetDeDatos, hallazgosM4, incluyeVariante, variantesDeNodo } from './migracion/comprobaciones';
import { EXCEPCIONES, excepcionesDe, idDeFlujo, problemasDeRegla, type Excepcion } from './migracion/excepciones';
import { codigoDe } from '../../../Flujos/src/core/sin-agente/construir.mjs';
import { NODOS_DEL_INDICADOR, hallazgosDelIndicador, quitarIndicador, tieneAgente } from '../../../Flujos/src/core/indicador/indicador-escritura.mjs';

const NODOS = ['normalizar-entrada', 'config-del-negocio', 'procesar-respuesta', 'uso-extendido', 'comercio-no-operativo'];
const VARIANTES_DECLARADAS = [
  ...NODOS.flatMap((n) => [`core/${n}.js`, `core/venta/${n}.js`, `core/captacion/${n}.js`]),
  // Etapa 1 PR 3 (13/11/2026): las dos variantes de venta digital, un archivo único cada una.
  'core/sin-agente/venta-digital/normalizar-entrada.js', 'core/sin-agente/venta-digital/config-del-negocio.js',
].sort();

const SRC = join(RAIZ_FLUJOS, 'src');

function recorrer(dir: string, rel = ''): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const r = rel ? `${rel}/${e.name}` : e.name;
    return e.isDirectory() ? recorrer(join(dir, e.name), r) : [r];
  });
}

/** Archivos de core que son una variante de alguno de los 5 nodos comunes. */
function variantesEnDisco(): string[] {
  return recorrer(join(SRC, 'core'), 'core')
    .filter((r) => NODOS.some((n) => r.endsWith(`/${n}.js`)))
    .sort();
}

/**
 * Copias en clientes que difieren byte a byte de su homónimo de core. Una copia adaptada solo se permite si el flujo de esa carpeta
 * tiene YA declarada la excepción `nucleo-comun` del nodo que esa copia implementa (`config-del-negocio.js` -> «Config del negocio»);
 * el flujo se reconoce por el nombre de su JSON, no por el de la carpeta (una mudanza puede cambiarlo).
 */
function copiasDistintas(carpetaClientes: string, carpetaCore: string, excepciones: Record<string, Excepcion> = EXCEPCIONES): string[] {
  const core = new Map(recorrer(carpetaCore).map((r) => [r.split('/').pop()!, join(carpetaCore, r)]));
  const exentas = new Set(excepcionesDe('nucleo-comun', excepciones).map(([json, nodo]) => `${idDeFlujo(json)}#${nodo.toLowerCase().replace(/ /g, '-')}.js`));
  const declarada = (r: string): boolean => {
    const [tenant = '', ...resto] = r.split('/');
    // Solo cuentan los FLUJOS de producción de esa carpeta de tenant (nodes + connections): un `{}` llamado como un flujo no exime.
    const jsons = flujosDeProduccion(join(carpetaClientes, '..')).filter((f) => f.startsWith(`clientes/${tenant}/`)).map(idDeFlujo);
    return jsons.some((j) => exentas.has(`${j}#${resto[resto.length - 1]}`));
  };
  return recorrer(carpetaClientes)
    .filter((r) => r.endsWith('.js') && core.has(r.split('/').pop()!))
    .filter((r) => !readFileSync(join(carpetaClientes, r)).equals(readFileSync(core.get(r.split('/').pop()!)!)))
    .filter((r) => !declarada(r))
    .sort();
}

function archivosDe(e: unknown): string[] {
  const a = typeof e === 'string' ? e : (e as { archivo?: unknown })?.archivo;
  return ([] as unknown[]).concat(a ?? []).filter((x): x is string => typeof x === 'string');
}

describe('núcleo común: lista cerrada de variantes', () => {
  it('las variantes en disco son exactamente las declaradas (no crecen sin declararse)', () => {
    expect(variantesEnDisco()).toEqual(VARIANTES_DECLARADAS);
  });

  it('contraprueba: una variante extra o una faltante hace fallar la comparación', () => {
    expect([...variantesEnDisco(), 'core/otra/uso-extendido.js'].sort()).not.toEqual(VARIANTES_DECLARADAS);
    expect(variantesEnDisco().slice(1)).not.toEqual(VARIANTES_DECLARADAS);
  });

  it('cada variante la usa algún manifiesto', () => {
    const usadas = new Set<string>();
    for (const f of flujosVersionados()) {
      const m = leerManifiesto(f) as { codigo?: Record<string, unknown> } | null;
      for (const e of Object.values(m?.codigo ?? {})) for (const a of archivosDe(e)) usadas.add(a);
    }
    // Las dos de venta digital (`core/sin-agente/...`) no van en un manifiesto: las incluyen los constructores (`construir.mjs`) de Walisuma y Casa Bermejo.
    for (const c of ['walisuma', 'casa-bermejo']) {
      const fuente = readFileSync(join(RAIZ_FLUJOS, 'clientes', c, 'construir.mjs'), 'utf8');
      for (const v of VARIANTES_DECLARADAS.filter((x) => x.startsWith('core/sin-agente/venta-digital/'))) if (fuente.includes(`src/${v}`)) usadas.add(v);
    }
    expect(VARIANTES_DECLARADAS.filter((v) => !usadas.has(v))).toEqual([]);
  });

  it('documenta el inventario', () => {
    expect(existsSync(join(SRC, 'core', 'VARIANTES.md'))).toBe(true);
  });
});

describe('núcleo común: copias incluidas idénticas a core, byte a byte', () => {
  it('Flujos/clientes/<tenant>/ no tiene copias distintas de core', () => {
    expect(copiasDistintas(join(RAIZ_FLUJOS, 'clientes'), join(SRC, 'core'))).toEqual([]);
  });

  it('contraprueba: una copia alterada se detecta y una idéntica no', () => {
    const t = mkdtempSync(join(tmpdir(), 'nucleo-'));
    try {
      mkdirSync(join(t, 'core'));
      mkdirSync(join(t, 'clientes', 'x'), { recursive: true });
      writeFileSync(join(t, 'core', 'uso-extendido.js'), 'return 1;\n');
      writeFileSync(join(t, 'clientes', 'x', 'uso-extendido.js'), 'return 1;\n');
      expect(copiasDistintas(join(t, 'clientes'), join(t, 'core'))).toEqual([]);
      writeFileSync(join(t, 'clientes', 'x', 'uso-extendido.js'), 'return 2;\n');
      expect(copiasDistintas(join(t, 'clientes'), join(t, 'core'))).toEqual(['x/uso-extendido.js']);
      // Con la excepción declarada de ESE nodo en un JSON de la carpeta, la copia pasa (aunque la carpeta se llame distinto que el flujo)...
      // Un `{}` con el nombre del flujo NO exime (no es un flujo)...
      writeFileSync(join(t, 'clientes', 'x', 'viejo.x.json'), '{}');
      const exViejo = (nodo: string): Record<string, Excepcion> => ({ [`experimental/viejo/viejo.x.json#nucleo-comun#${nodo}`]: { dueno: 'd', motivo: 'm', desde: '2026-11-12', vence: '2026-12-01' } as unknown as Excepcion });
      expect(copiasDistintas(join(t, 'clientes'), join(t, 'core'), exViejo('Uso extendido'))).toEqual(['x/uso-extendido.js']);
      // ...y un flujo mínimo real sí.
      writeFileSync(join(t, 'clientes', 'x', 'viejo.x.json'), '{"nodes":[],"connections":{}}');
      const ex = (json: string, nodo: string): Record<string, Excepcion> => ({ [`${json}#nucleo-comun#${nodo}`]: { dueno: 'd', motivo: 'm', desde: '2026-11-12', vence: '2026-12-01' } as unknown as Excepcion });
      expect(copiasDistintas(join(t, 'clientes'), join(t, 'core'), ex('experimental/viejo/viejo.x.json', 'Uso extendido'))).toEqual([]);
      // ...pero NO si la excepción es de otro nodo, de otro flujo, o no existe.
      expect(copiasDistintas(join(t, 'clientes'), join(t, 'core'), ex('experimental/viejo/viejo.x.json', 'Config del negocio'))).toEqual(['x/uso-extendido.js']);
      expect(copiasDistintas(join(t, 'clientes'), join(t, 'core'), ex('experimental/viejo/otro.json', 'Uso extendido'))).toEqual(['x/uso-extendido.js']);
      expect(copiasDistintas(join(t, 'clientes'), join(t, 'core'), {})).toEqual(['x/uso-extendido.js']);
    } finally {
      rmSync(t, { recursive: true, force: true });
    }
  });
});

// ---------------------------------------------------------------------------
// M4 de la migración: los nodos comunes de cada flujo incluyen una variante declarada
// ---------------------------------------------------------------------------

const leerFlujoDeProduccion = (ruta: string): Flujo => JSON.parse(readFileSync(join(CARPETA_FLUJOS_DEL_REPO, ruta), 'utf8')) as Flujo;
const nodoCode = (name: string, jsCode: string) => ({ name, type: 'n8n-nodes-base.code', parameters: { jsCode } });
const flujoCon = (...nodes: ReturnType<typeof nodoCode>[]): Flujo => ({ nodes, connections: {} }) as unknown as Flujo;

describe('M4: cada nodo común de un flujo incluye una variante declarada de core, o tiene excepción', () => {
  it('son siete nodos comunes: los 5 del núcleo tienen sus 3 variantes (4 en «Normalizar entrada» y «Config del negocio»: la de venta digital); «Carga de entrada» y «Puerta del turno» tienen UNA cada una en core (`sin-agente/turno/`)', () => {
    expect(NODOS_COMUNES).toHaveLength(7);
    for (const n of NODOS_COMUNES.slice(0, 5)) expect(variantesDeNodo(n), n).toHaveLength(n === 'Normalizar entrada' || n === 'Config del negocio' ? 4 : 3);
    for (const n of NODOS_COMUNES.slice(5)) expect(variantesDeNodo(n), n).toHaveLength(1);
  });

  it('todo flujo de producción del disco (experimental/ o clientes/) está cubierto: sin violación sin excepción y sin excepción que sobre', () => {
    const produccion = flujosDeProduccion();
    expect(produccion.length).toBeGreaterThan(20);
    const hoy = new Map(produccion.map((a) => [a, hallazgosM4(leerFlujoDeProduccion(a))]));
    expect(problemasDeRegla('nucleo-comun', hoy)).toEqual([]);
  });

  it('contraprueba: un byte alterado en el sufijo falla; el idéntico (con o sin salto final) y el que termina en la variante pasan', () => {
    const [v] = variantesDeNodo('Uso extendido');
    const variante = v as string;
    expect(incluyeVariante(variante, [variante])).toBe(true);
    expect(incluyeVariante(variante.replace(/\n$/, ''), [variante])).toBe(true);
    expect(incluyeVariante(`const LIB = 1;\n${variante}`, [variante])).toBe(true);
    const alterada = `${variante.slice(0, -5)}X${variante.slice(-4)}`;
    expect(incluyeVariante(alterada, [variante])).toBe(false);
    expect(incluyeVariante(`const LIB = 1;\n${alterada}`, [variante])).toBe(false);
    // Un `return` de nivel superior antes de la variante la deja como código muerto: no cuenta (uno indentado, dentro de una función, sí es legítimo).
    expect(incluyeVariante(`return [];\n${variante}`, [variante])).toBe(false);
    expect(incluyeVariante(`function f() {\n  return 1;\n}\n${variante}`, [variante])).toBe(true);
    expect(incluyeVariante('', [variante])).toBe(false);
    expect(incluyeVariante(variante, [])).toBe(false);
  });

  it('contraprueba: hallazgosM4 nombra el nodo alterado y el que no tiene variante, y deja pasar al idéntico y al ausente', () => {
    const [v] = variantesDeNodo('Normalizar entrada');
    const variante = v as string;
    expect(hallazgosM4(flujoCon(nodoCode('Normalizar entrada', variante)))).toEqual([]);
    expect(hallazgosM4(flujoCon(nodoCode('Normalizar entrada', `${variante}// x`)))).toEqual(['Normalizar entrada']);
    expect(hallazgosM4(flujoCon(nodoCode('Carga de entrada', 'return [];')))).toEqual(['Carga de entrada']);
    // «Carga de entrada» y «Puerta del turno»: la variante de core pasa; con un byte alterado (en el sufijo) falla.
    for (const n of ['Carga de entrada', 'Puerta del turno']) {
      const [u] = variantesDeNodo(n);
      const unica = u as string;
      expect(hallazgosM4(flujoCon(nodoCode(n, `const _c = 1;\n\n${unica}`))), n).toEqual([]);
      expect(hallazgosM4(flujoCon(nodoCode(n, `const _c = 1;\n\n${unica.slice(0, -5)}X${unica.slice(-4)}`))), n).toEqual([n]);
    }
    expect(hallazgosM4(flujoCon(nodoCode('Otro nodo', 'return [];')))).toEqual([]);
  });

  it('un nodo Set de datos (solo asignaciones, sin código ni expresiones) cumple M4; una expresión `={{ ... }}` de lógica lo vuelve a hacer fallar', () => {
    const set = (assignments: { name: string; value: unknown; type: string }[], extra: Record<string, unknown> = {}) =>
      ({ name: 'Config del negocio', type: 'n8n-nodes-base.set', parameters: { assignments: { assignments }, ...extra } });
    const datos = set([{ name: 'ventanaHoras', value: 24, type: 'number' }, { name: 'textoAviso', value: '¡Hola! [NUMERO]', type: 'string' }]);
    expect(esSetDeDatos(datos as never)).toBe(true);
    expect(hallazgosM4({ nodes: [datos], connections: {} } as unknown as Flujo)).toEqual([]);
    // NEGADAS: una expresión de lógica, una plantilla con llaves, un jsCode o un nodo que no es Set no cumplen.
    for (const malo of [
      set([{ name: 'a', value: "={{ $json.x ? 'a' : 'b' }}", type: 'string' }]),
      set([{ name: 'a', value: 'hola {{ $json.x }}', type: 'string' }]),
      set([{ name: 'a', value: 1, type: 'number' }], { jsonOutput: '={{ $json }}' }),
      { ...set([{ name: 'a', value: 1, type: 'number' }]), parameters: { assignments: { assignments: [] }, jsCode: 'return [];' } },
      { ...datos, type: 'n8n-nodes-base.code' },
    ]) {
      expect(esSetDeDatos(malo as never)).toBe(false);
      expect(hallazgosM4({ nodes: [malo], connections: {} } as unknown as Flujo)).toEqual(['Config del negocio']);
    }
  });

  it('contraprueba: sin excepción la violación falla; con excepción pasa; una excepción de un flujo que ya cumple sobra', () => {
    const exc = { 'a.json#nucleo-comun#Normalizar entrada': { dueno: 'x', vence: '2027-01-31', motivo: 'm', desde: '2026-11-12' } };
    expect(problemasDeRegla('nucleo-comun', new Map([['a.json', ['Normalizar entrada']]]), {})).toHaveLength(1);
    expect(problemasDeRegla('nucleo-comun', new Map([['a.json', ['Normalizar entrada']]]), exc)).toEqual([]);
    expect(problemasDeRegla('nucleo-comun', new Map([['a.json', []]]), exc)).toEqual([expect.stringContaining('SOBRA')]);
    expect(problemasDeRegla('nucleo-comun', new Map([['b.json', []]]), exc)).toEqual([expect.stringContaining('no existe')]);
  });
});

describe('núcleo común: «Carga de entrada» y «Puerta del turno» de core (`sin-agente/turno/`)', () => {
  const TURNO = join(SRC, 'core', 'sin-agente', 'turno');
  const unidos = (a: string[]) => a.map((r) => readFileSync(r, 'utf8').trimEnd());
  const proyecto = (archivo: string) => ({ comun: ['const CN_COMUN = 1;'], paquetes: { t: unidos([archivo]) }, librerias: [], leerNodo: () => '' }) as never;

  it('la marca `@@comun>paquete` pega los comunes y el archivo de core, y el resultado lo reconoce M4', () => {
    for (const [nodo, archivo] of [['Carga de entrada', 'carga-de-entrada.js'], ['Puerta del turno', 'puerta-del-turno.js']] as const) {
      const js = codigoDe(proyecto(join(TURNO, archivo)), '@@comun>t', nodo);
      expect(js.startsWith('const CN_COMUN = 1;\n\n'), nodo).toBe(true);
      expect(hallazgosM4(flujoCon(nodoCode(nodo, js))), nodo).toEqual([]);
      // contraprueba: un byte alterado en la variante incluida hace fallar M4
      expect(hallazgosM4(flujoCon(nodoCode(nodo, `${js.slice(0, -6)}X${js.slice(-5)}`))), nodo).toEqual([nodo]);
    }
  });

  it('contraprueba: la marca con un paquete no declarado lanza', () => {
    expect(() => codigoDe(proyecto(join(TURNO, 'carga-de-entrada.js')), '@@comun>otro', 'n')).toThrow(/no declara el paquete/);
  });

  // Las copias que se conservaban para las pruebas de huella ya no existen: la de `experimental/venta-digital` se borró en la
  // Etapa 1a (los neutros viven en core) y las de rroca-* y doctoras se retiraron el 29/11/2026 con sus clientes dados de baja.
  // Si una reaparece, la prueba obliga a decidir (y a compararla de nuevo contra core).
  it('las copias de src/nodos que se conservaban para las pruebas de huella ya no existen', () => {
    for (const f of ['venta-digital', '../clientes/rroca-antonio', '../clientes/rroca-ruben', '../clientes/rroca-emma', '../clientes/rroca-evy', 'doctoras']) {
      for (const a of ['carga-de-entrada.js', 'puerta-del-turno.js']) {
        expect(existsSync(join(RAIZ_FLUJOS, 'experimental', f, 'src', 'nodos', a)), `${f}/${a}`).toBe(false);
      }
    }
    expect(existsSync(join(TURNO, 'carga-de-entrada.js')) && existsSync(join(TURNO, 'puerta-del-turno.js'))).toBe(true);
  });
});

describe('núcleo común: «Normalizar entrada» y «Config del negocio» de venta digital (`sin-agente/venta-digital/`)', () => {
  const VD = join(SRC, 'core', 'sin-agente', 'venta-digital');
  const CASOS = [['Normalizar entrada', 'normalizar-entrada.js'], ['Config del negocio', 'config-del-negocio.js']] as const;
  const unidos = (a: string[]) => a.map((r) => readFileSync(r, 'utf8').trimEnd());
  const proyecto = (archivo: string) => ({ comun: ['const CN_COMUN = 1;'], paquetes: { t: unidos([archivo]) }, librerias: [], leerNodo: () => '' }) as never;

  it('la marca `@@comun>paquete` incluye el archivo de core y M4 lo reconoce; con un byte alterado falla (contraprueba)', () => {
    for (const [nodo, archivo] of CASOS) {
      expect(variantesDeNodo(nodo).some((v) => v === readFileSync(join(VD, archivo), 'utf8')), nodo).toBe(true);
      const js = codigoDe(proyecto(join(VD, archivo)), '@@comun>t', nodo);
      expect(hallazgosM4(flujoCon(nodoCode(nodo, js))), nodo).toEqual([]);
      expect(hallazgosM4(flujoCon(nodoCode(nodo, `${js.slice(0, -6)}X${js.slice(-5)}`))), nodo).toEqual([nodo]);
    }
  });

  it('Walisuma y Casa Bermejo incluyen la variante de core desde su constructor (sin copia propia)', () => {
    for (const c of ['walisuma', 'casa-bermejo']) {
      const fuente = readFileSync(join(RAIZ_FLUJOS, 'clientes', c, 'construir.mjs'), 'utf8');
      expect(fuente, c).toContain('src/core/sin-agente/venta-digital/normalizar-entrada.js');
      expect(fuente, c).toContain('src/core/sin-agente/venta-digital/config-del-negocio.js');
      expect(fuente, c).not.toMatch(/experimental\/venta-digital\/src\/nodos\/(normalizar-entrada|config-del-negocio)/);
    }
  });
});

// ---------------------------------------------------------------------------
// El indicador de escritura: núcleo común obligatorio de todo flujo con agente (21/11/2026)
// ---------------------------------------------------------------------------

/** Los flujos que NO se tocan (decisión de Andres): `bellido-agendamiento.json`, el onboarding y captación mínima. (Las doctoras se retiraron el 29/11/2026.) */
const CONGELADOS = [/^bellido-agendamiento\.json$/, /^novuchat-onboarding\.json$/, /^experimental\/captacion-minima\//];
const esCongelado = (ruta: string): boolean => CONGELADOS.some((r) => r.test(ruta));
/** Los 16 JSON con agente que hoy lo llevan (los flujos de cliente con sus variantes de prueba y de ensayo, los dos demos y CEAMI, generado desde el lienzo del Demo B, B3a). Eran 25 hasta el retiro de los rroca-* (29/11/2026); 15 + CEAMI = 16. */
const CON_INDICADOR = [
  'clientes/agenda-minima/agenda-minima.prueba.json', 'clientes/agenda-minima/agenda-minima.v0.json',
  'clientes/casa-bermejo/casa-bermejo.json', 'clientes/casa-bermejo/casa-bermejo.prueba.json',
  'clientes/ceami-demo/ceami-demo.json',
  'clientes/demo-a/demo-a-agendamiento.json', 'clientes/demo-b/demo-b-venta-cobro.json',
  'clientes/novuchat/chat-novuchat.ensayo-demo-a.json', 'clientes/novuchat/chat-novuchat.novuchat.json', 'clientes/novuchat/chat-novuchat.prueba.json',
  'clientes/venta-minima/venta-minima.ensayo-demo-a.json', 'clientes/venta-minima/venta-minima.prueba.json',
  'clientes/venta-minima/venta-minima.qtaco-3727.json', 'clientes/venta-minima/venta-minima.qtaco.json',
  'clientes/walisuma/walisuma.json', 'clientes/walisuma/walisuma.prueba.json',
];
const leerVersionado = (ruta: string): Flujo => JSON.parse(readFileSync(join(RAIZ_FLUJOS, ruta), 'utf8')) as Flujo;

describe('núcleo común: el indicador de escritura es obligatorio en todo flujo con agente', () => {
  const conAgente = flujosVersionados().filter((r) => tieneAgente(leerVersionado(r)));

  it('todo JSON con agente (no congelado) lleva los dos nodos comunes sin alterar, y son exactamente los 16 declarados', () => {
    const exigidos = conAgente.filter((r) => !esCongelado(r));
    expect(exigidos).toEqual(CON_INDICADOR);
    for (const r of exigidos) expect(hallazgosDelIndicador(leerVersionado(r), { exigir: true }), r).toEqual([]);
  });

  it('los flujos congelados (bellido-agendamiento, onboarding, captación mínima) tienen agente y NO llevan el indicador: no se tocan', () => {
    const congelados = conAgente.filter(esCongelado);
    expect(congelados.length).toBe(4);
    for (const r of congelados) {
      const nombres = (leerVersionado(r).nodes as { name: string }[]).map((n) => n.name);
      expect(NODOS_DEL_INDICADOR.some((n) => nombres.includes(n)), r).toBe(false);
    }
  });

  it('un flujo sin agente (las dos redirecciones de Q\'Taco) no lo lleva ni se le exige', () => {
    for (const r of ['clientes/qtaco-redireccion/qtaco-redireccion.qtaco.json', 'clientes/qtaco-redireccion/qtaco-redireccion.qtaco-ruta-nueva.json']) {
      expect(tieneAgente(leerVersionado(r)), r).toBe(false);
      expect(hallazgosDelIndicador(leerVersionado(r)), r).toEqual([]);
    }
  });

  it('contraprueba: sin los nodos, con uno alterado o con la credencial de ingesta, el flujo con agente falla nombrando el nodo', () => {
    for (const r of ['clientes/walisuma/walisuma.json', 'clientes/demo-b/demo-b-venta-cobro.json', 'clientes/venta-minima/venta-minima.qtaco-3727.json']) {
      const sin = structuredClone(leerVersionado(r));
      quitarIndicador(sin);
      expect(hallazgosDelIndicador(sin), r).toEqual([expect.stringContaining('falta el nodo'), expect.stringContaining('falta el nodo')]);
      const alterado = structuredClone(leerVersionado(r));
      (alterado.nodes as { name: string; parameters: { jsonBody: string } }[]).find((n) => n.name === 'Indicador de escritura')!.parameters.jsonBody += ' ';
      expect(hallazgosDelIndicador(alterado), r).toEqual([expect.stringContaining('no es el nodo común')]);
    }
  });
});
