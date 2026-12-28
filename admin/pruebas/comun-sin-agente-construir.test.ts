/**
 * EL ARMADOR GENÉRICO (`Flujos/src/core/sin-agente/construir.mjs`).
 *
 * Tres cosas se prueban, cada regla con su caso negativo:
 *  1. EQUIVALENCIA: con el config que describe a «Agenda mínima», el armador genérico produce, byte por byte,
 *     los dos JSON que `agenda-minima/construir.mjs` versionó. Es lo que permite que el piloto de Q'Taco (y,
 *     más adelante, Agenda mínima) use este armador sin que cambie ni un nodo. Agenda mínima solo se LEE.
 *  2. LAS MARCAS: `@@todo`, `@@comun`, `@@solo` y los paquetes `+nombre`, en el orden en que se piden.
 *  3. LO QUE NUNCA HACE: leer fuera de la raíz, aceptar una ruta con `..`, dejar una marca sin reemplazar,
 *     repetir ids o nombres de nodo, quitar un nodo que no existe, o escribir en el modo `--verificar`.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from './core/entorno-del-hijo.ts';
import {
  armarVariante, codigoDe, construir, leerProyecto, type ConfigDeConstruccion,
} from '../../Flujos/src/core/sin-agente/construir.mjs';
import { injertarGuardado } from '../../Flujos/src/core/sin-agente/guardado.mjs';
import { injertarCrm, ramaCrm, rutasPaqueteCrmSenales } from '../../Flujos/src/modulos/crm/construir-crm.mjs';

// @ts-expect-error módulo .mjs sin tipos
import { reglaDeIdentidadDelCore } from '../../Flujos/clientes/agenda-minima/regla-identidad.mjs';
import { injertarIndicador } from '../../Flujos/src/core/indicador/indicador-escritura.mjs';
import { injertarRafaga } from '../../Flujos/src/core/rafaga/rafaga.mjs';
const aqui = dirname(fileURLToPath(import.meta.url));
// Los proyectos de juguete viven en una carpeta temporal: el tope de lectura de las pruebas es esa carpeta.
const TOPE = tmpdir();
const COMUN = join(aqui, '../../Flujos/src/core/sin-agente');
const AGENDA = join(aqui, '../../Flujos/clientes/agenda-minima');

// --- EL CONFIG DE «AGENDA MÍNIMA», escrito aquí: su carpeta no se toca -------------------------------
const CONFIG_AGENDA: ConfigDeConstruccion = {
  plantilla: 'flujo.plantilla.json',
  // Los tres módulos comunes de medios (`Flujos/src/core/medios/`): el flujo los INCLUYE con `@@medio:<paquete>`.
  raiz: '../..',
  librerias: ['src/lib/agenda.js'],
  comun: ['src/nodos/_comun.js', '../../src/core/sin-agente/agenda/utilidades-de-nodo.js', 'src/nodos/_estado.js', '../../src/core/sin-agente/agenda/atencion-del-telefono.js'],
  paquetes: {
    'm-transcripcion': ['../../src/core/medios/preparar-transcripcion.js'],
    'm-imagen': ['../../src/core/medios/anuncio-por-titular.js', '../../src/core/medios/preparar-imagen.js'],
    'm-no-aceptado': ['../../src/core/medios/medio-no-aceptado.js'],
  },
  variantes: [
    { archivo: 'agenda-minima.v0.json', quitar: 'Entrada de prueba', nombre: 'NovuChat Bellido — Agendamiento (Pediatría)' },
    { archivo: 'agenda-minima.prueba.json', quitar: 'WhatsApp Trigger', nombre: 'NovuChat — Agenda mínima (v0, prueba)' },
  ],
};

describe('el armador genérico produce los JSON de Agenda mínima, byte por byte', () => {
  const p = leerProyecto(AGENDA, CONFIG_AGENDA);
  // B4 (08/12/2026): cinco nodos de Agenda mínima viven en core como variantes declaradas (`sin-agente/agenda/`); la plantilla sigue diciendo `nodos/<archivo>.js`.
  const EN_CORE = new Set(['normalizar-entrada', 'config-del-negocio', 'uso-extendido', 'comercio-no-operativo', 'carga-de-entrada']);
  const deCore = (archivo: string): string => join(COMUN, 'agenda', archivo);
  const leerNodoDeLaCarpeta = p.leerNodo;
  p.leerNodo = (ruta, nodo) => {
    const m = /^nodos\/([a-z-]+)\.js$/.exec(ruta);
    return m && EN_CORE.has(m[1]!) ? readFileSync(deCore(`${m[1]}.js`), 'utf8').trimEnd() : leerNodoDeLaCarpeta(ruta, nodo);
  };
  // `agenda-minima/construir.mjs` injerta DESPUÉS la rama común del guardado de medios (`src/core/sin-agente/guardado.mjs`): se injerta igual aquí.
  // Y la rama del miniCRM (módulo `crm`, 04/11/2026), que `construir.mjs` de Agenda mínima genera ANTES del guardado: se arma aquí por su cuenta.
  const mapaCrm = (JSON.parse(readFileSync(join(aqui, '../scripts/datos/bellido/crm.json'), 'utf8')) as { crm: unknown }).crm;
  const paquetesCrm = rutasPaqueteCrmSenales() as Record<string, string[]>;
  const conGuardado = (texto: string): string => {
    const flujo = JSON.parse(texto);
    // `agenda-minima/construir.mjs` pone `NIEGA_IA_CORE` (la regla de identidad del core, derivada) justo DELANTE del código propio de «Armar mensajes»: se hace igual aquí.
    // La BAJA común (`core/conversacion/baja.js`, 17/11/2026) va incluida byte a byte DELANTE del código propio de «Decidir turno» y de «Armar mensajes» (antes de la regla de identidad), y la expresión de «Reportar mensaje (entrante)» es la literal de la pieza.
    const baja = readFileSync(join(aqui, '../../Flujos/src/core/conversacion/baja.js'), 'utf8').trimEnd();
    const conBaja = (nombre: string, archivo: string, regla = ''): void => {
      const nodo = flujo.nodes.find((n: { name: string }) => n.name === nombre) as { parameters: { jsCode: string } };
      const propio = readFileSync(join(AGENDA, archivo), 'utf8').trimEnd();
      nodo.parameters.jsCode = `${nodo.parameters.jsCode.slice(0, nodo.parameters.jsCode.length - propio.length - 1)}${baja}\n\n${regla}${propio}\n`;
    };
    // El TRATO de los textos fijos (04/12/2026): `core/texto/utilidades-de-texto.js` va incluido byte a byte DELANTE del código propio de «Config del negocio», «Comercio no operativo» y «Armar mensajes» (antes de la baja).
    const utilidades = readFileSync(join(aqui, '../../Flujos/src/core/texto/utilidades-de-texto.js'), 'utf8').trimEnd();
    for (const [nombre, archivo] of [['Config del negocio', 'config-del-negocio.js'], ['Comercio no operativo', 'comercio-no-operativo.js'], ['Armar mensajes', 'armar-mensajes.js']] as const) {
      const nodo = flujo.nodes.find((n: { name: string }) => n.name === nombre) as { parameters: { jsCode: string } };
      const propio = readFileSync(EN_CORE.has(archivo.replace(/\.js$/, '')) ? deCore(archivo) : join(AGENDA, 'src/nodos', archivo), 'utf8').trimEnd();
      nodo.parameters.jsCode = `${nodo.parameters.jsCode.slice(0, nodo.parameters.jsCode.length - propio.length - 1)}${utilidades}\n\n${propio}\n`;
    }
    conBaja('Decidir turno', 'src/nodos/decidir-turno.js');
    // El aviso a recepción con el cliente (`core/conversacion/aviso-recepcion.js`, 22/11/2026) va incluido byte a byte DELANTE de la regla de identidad y del código propio de «Armar mensajes».
    const avisoRecepcion = readFileSync(join(aqui, '../../Flujos/src/core/conversacion/aviso-recepcion.js'), 'utf8').trimEnd();
    // La negativa sin respaldo (`core/texto/negativa-sin-respaldo.js`, 10/12/2026) va incluida byte a byte DESPUÉS del aviso a recepción y DELANTE de la regla de identidad.
    const negativa = readFileSync(join(aqui, '../../Flujos/src/core/texto/negativa-sin-respaldo.js'), 'utf8').trimEnd();
    // «Sin aviso afirmado» (`core/texto/sin-aviso-afirmado.js`, 28/12/2026) va DESPUÉS de la negativa y DELANTE de la regla de identidad; la exigencia de entrega, delante del código de «Resumen del turno».
    const sinAviso = readFileSync(join(aqui, '../../Flujos/src/core/texto/sin-aviso-afirmado.js'), 'utf8').trimEnd();
    conBaja('Armar mensajes', 'src/nodos/armar-mensajes.js', `${avisoRecepcion}\n\n${negativa}\n\n${sinAviso}\n\n${reglaDeIdentidadDelCore() as string}\n\n`);
    const entrega = readFileSync(join(COMUN, 'agenda/exigir-entrega.js'), 'utf8').trimEnd();
    const resumen = flujo.nodes.find((n: { name: string }) => n.name === 'Resumen del turno') as { parameters: { jsCode: string } };
    const propioDelResumen = readFileSync(join(AGENDA, 'src/nodos/resumen-del-turno.js'), 'utf8').trimEnd();
    resumen.parameters.jsCode = `${resumen.parameters.jsCode.slice(0, resumen.parameters.jsCode.length - propioDelResumen.length - 1)}${entrega}\n\n${propioDelResumen}\n`;
    const expresion = /^const BJ_BAJA = (\/.+\/i);$/m.exec(baja)![1]!;
    const plegado = /^function bjPlegar\(texto\) \{\n {2}return String\(texto === undefined \|\| texto === null \? '' : texto\)(\..+);\n\}$/m.exec(baja)![1]!;
    const reporte = flujo.nodes.find((n: { name: string }) => n.name === 'Reportar mensaje (entrante)') as { parameters: { jsonBody: string } };
    reporte.parameters.jsonBody = reporte.parameters.jsonBody.replace(/evento: \/.+\/i\.test\(String\(t\.texto \|\| ''\)\) \? 'no_contactar' : undefined/, () => `evento: ${expresion}.test(String(t.texto || '')${plegado}) ? 'no_contactar' : undefined`);
    const rama = ramaCrm({ credencial: '@@cred:crm', desde: 'Armar mensajes', paquete: 'crm-decidir-senales', x: 9080, y: 640 });
    for (const n of rama.nodes as Array<{ parameters: { jsCode?: string }; credentials?: Record<string, { name: string }> }>) {
      const m = /^@@medio:(.+)$/.exec(String(n.parameters.jsCode ?? ''));
      if (m) n.parameters.jsCode = `${paquetesCrm[m[1]!]!.map((r) => readFileSync(r, 'utf8').trimEnd()).join('\n')}\n`;
      for (const c of Object.values(n.credentials ?? {})) c.name = 'Google Sheets miniCRM (crm-bellido)';
    }
    flujo.nodes.push(...rama.nodes);
    Object.assign(flujo.connections, rama.connections);
    flujo.connections['Armar mensajes'] = { main: [[...flujo.connections['Armar mensajes'].main[0], { node: rama.entrada, type: 'main', index: 0 }]] };
    if (!flujo.nodes.some((n: { name: string }) => n.name === 'WhatsApp Trigger')) { // la variante de prueba: el id de planilla va vacío
      for (const a of flujo.nodes.find((n: { name: string }) => n.name === 'Config base').parameters.assignments.assignments) if (a.name === 'planillaProspectosId') a.value = '';
    }
    if (flujo.nodes.some((n: { name: string }) => n.name === 'WhatsApp Trigger')) flujo.settings = { ...flujo.settings, errorWorkflow: 'REEMPLAZAR_ID_ERROR_WORKFLOW' }; // M6 (07/12/2026): solo la salida de producción lleva la alerta de envío incierto
    injertarGuardado(flujo, { guardarUrl: 'https://us-east1-novuchat-demo.cloudfunctions.net/guardarMedio' });
    injertarIndicador(flujo, { ancla: { nodo: '¿Extraer?' } }); // el indicador de escritura (21/11/2026), como lo arma el constructor
    injertarRafaga(flujo, { ancla: { nodo: '¿Atención normal?', salida: 0, destino: '¿Bajar medio?' }, fuente: 'Interpretar entrada', consumidor: 'Decidir turno', campos: { texto: 'texto' }, posicion: [2360, 380] }); // la ráfaga (25/11/2026), como la arma el constructor
    injertarCrm(flujo, mapaCrm);
    return `${JSON.stringify(flujo, null, 2)}\n`;
  };
  for (const v of CONFIG_AGENDA.variantes) {
    it(`${v.archivo}`, () => {
      expect(conGuardado(armarVariante(p, v))).toBe(readFileSync(join(AGENDA, v.archivo), 'utf8'));
    });
  }
  it('NIEGA: con otro nombre de flujo ya no es el mismo archivo (la prueba compara de verdad)', () => {
    const otro = armarVariante(p, { ...CONFIG_AGENDA.variantes[0]!, nombre: 'Otro nombre' });
    expect(otro).not.toBe(readFileSync(join(AGENDA, 'agenda-minima.v0.json'), 'utf8'));
  });
  it('construir(…, {verificar:true}) sobre Agenda mínima no escribe nada (y, sin la rama del guardado que injerta su constructor, no está al día)', () => {
    // B4: los cinco nodos de core se ponen en `src/nodos/` de una COPIA en un temporal (la carpeta real ya no los tiene); el repositorio no se toca.
    const raiz = mkdtempSync(join(tmpdir(), 'comun-sin-agente-agenda-'));
    temporales.push(raiz);
    const copia = join(raiz, 'Flujos/clientes/agenda-minima');
    mkdirSync(copia, { recursive: true });
    cpSync(AGENDA, copia, { recursive: true, filter: (src) => !src.endsWith('.local.json') });
    for (const n of EN_CORE) cpSync(deCore(`${n}.js`), join(copia, 'src/nodos', `${n}.js`));
    for (const m of ['preparar-transcripcion.js', 'anuncio-por-titular.js', 'preparar-imagen.js', 'medio-no-aceptado.js']) {
      mkdirSync(join(raiz, 'Flujos/src/core/medios'), { recursive: true });
      cpSync(join(COMUN, '../medios', m), join(raiz, 'Flujos/src/core/medios', m));
    }
    mkdirSync(join(raiz, 'Flujos/src/core/sin-agente/agenda'), { recursive: true });
    for (const m of ['utilidades-de-nodo.js', 'atencion-del-telefono.js']) cpSync(deCore(m), join(raiz, 'Flujos/src/core/sin-agente/agenda', m));
    const antes = CONFIG_AGENDA.variantes.map((v) => readFileSync(join(copia, v.archivo), 'utf8'));
    const r = construir(copia, { verificar: true, config: CONFIG_AGENDA, tope: raiz });
    expect(r.every((x) => x.existia && !x.alDia)).toBe(true);
    expect(CONFIG_AGENDA.variantes.map((v) => readFileSync(join(copia, v.archivo), 'utf8'))).toEqual(antes);
  });
});

// --- TANDA 1 (23/12/2026): `COMUN` de Agenda mínima son cuatro partes, dos propias y dos de core -------
describe('las cuatro partes de `COMUN` de Agenda mínima (dos propias y dos de core)', () => {
  const PARTES = (CONFIG_AGENDA.comun as string[]).map((r) => readFileSync(join(AGENDA, r), 'utf8').trimEnd());
  const UNION = PARTES.join('\n\n');
  const veces = (texto: string, parte: string): number => texto.split(parte).length - 1;
  const nodosConComun = (archivo: string): string[] => (JSON.parse(readFileSync(join(AGENDA, archivo), 'utf8')) as { nodes: { parameters: { jsCode?: string } }[] })
    .nodes.map((n) => n.parameters.jsCode ?? '').filter((js) => js.includes(PARTES[0]!));
  const ARCHIVOS = CONFIG_AGENDA.variantes.map((v) => v.archivo);

  it.each(ARCHIVOS)('%s: 12 nodos llevan las cuatro partes, en orden y una sola vez', (archivo) => {
    const nodos = nodosConComun(archivo);
    expect(nodos).toHaveLength(12);
    for (const js of nodos) {
      expect(veces(js, UNION)).toBe(1);
      for (const parte of PARTES) expect(veces(js, parte)).toBe(1);
    }
  });
  it.each(ARCHIVOS)('NIEGA: %s no contiene la unión con un byte alterado en una pieza', (archivo) => {
    PARTES.forEach((parte, i) => {
      const alterada = PARTES.map((p, j) => (j === i ? `${parte.slice(0, -1)}~` : p)).join('\n\n');
      expect(alterada).not.toBe(UNION);
      for (const js of nodosConComun(archivo)) expect(js).not.toContain(alterada);
    });
  });
  it.each(ARCHIVOS)('NIEGA: %s no contiene las cuatro partes en otro orden', (archivo) => {
    const [a, b, c, d] = PARTES as [string, string, string, string];
    for (const otro of [[b, a, c, d], [a, c, b, d], [a, b, d, c], [d, c, b, a]]) {
      for (const js of nodosConComun(archivo)) expect(js).not.toContain(otro.join('\n\n'));
    }
  });
  it('NIEGA: ningún `.js` de `clientes/agenda-minima/src/` vuelve a declarar una función movida a core', () => {
    const movidas = ['cnNodo', 'cnPrimero', 'cnTodos', 'cnCfg', 'agmT', 'cnNorm', 'cnDigitos', 'cnRecorte', 'cnRegexDeLista', 'cnTextoDeGemini', 'cnJsonDeGemini', 'cnAtencion'];
    const declaradas = (codigo: string): string[] => movidas.filter((n) => new RegExp(`(^|[^\\w$.])(function\\s+${n}\\s*\\(|(const|let|var)\\s+${n}\\b)`).test(codigo));
    // Las dos piezas de core sí las declaran (la búsqueda ve lo que busca).
    expect(declaradas(`${PARTES[1]}\n${PARTES[3]}`)).toEqual(movidas);
    const propios = readdirSync(join(AGENDA, 'src'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.js'));
    expect(propios.length).toBeGreaterThan(3);
    for (const f of propios) expect(declaradas(readFileSync(join(AGENDA, 'src', f), 'utf8')), f).toEqual([]);
  });
});

// --- UN PROYECTO DE JUGUETE, en una carpeta temporal ---------------------------------------------------
const temporales: string[] = [];
afterEach(() => { while (temporales.length) rmSync(temporales.pop()!, { recursive: true, force: true }); });

function proyecto(extra: Partial<ConfigDeConstruccion> = {}, plantilla?: object): string {
  const dir = mkdtempSync(join(tmpdir(), 'comun-sin-agente-'));
  temporales.push(dir);
  mkdirSync(join(dir, 'src/nodos'), { recursive: true });
  mkdirSync(join(dir, 'src/lib'), { recursive: true });
  mkdirSync(join(dir, 'paquetes'), { recursive: true });
  writeFileSync(join(dir, 'src/lib/lib.js'), '// LIB\nconst LIB = 1;\n');
  writeFileSync(join(dir, 'src/nodos/_comun.js'), '// COMUN\nconst COMUN = 2;\n');
  writeFileSync(join(dir, 'paquetes/a.js'), '// PAQUETE A\n');
  writeFileSync(join(dir, 'paquetes/b.js'), '// PAQUETE B1\n');
  writeFileSync(join(dir, 'paquetes/b2.js'), '// PAQUETE B2\n');
  writeFileSync(join(dir, 'src/nodos/nodo-uno.js'), '// NODO UNO\nreturn [];\n');
  writeFileSync(join(dir, 'flujo.plantilla.json'), JSON.stringify(plantilla ?? {
    name: 'x',
    nodes: [
      { id: 'a', name: 'Disparador', type: 'n8n-nodes-base.whatsAppTrigger', parameters: {} },
      { id: 'b', name: 'Entrada de prueba', type: 'n8n-nodes-base.webhook', parameters: {} },
      { id: 'c', name: 'Uno', type: 'n8n-nodes-base.code', parameters: { jsCode: '@@nodos/nodo-uno.js' } },
      { id: 'd', name: 'Dos', type: 'n8n-nodes-base.code', parameters: { jsCode: '@@comun:nodos/nodo-uno.js' } },
      { id: 'e', name: 'Tres', type: 'n8n-nodes-base.code', parameters: { jsCode: '@@solo+a+b:nodos/nodo-uno.js' } },
    ],
    connections: {
      Disparador: { main: [[{ node: 'Uno', type: 'main', index: 0 }]] },
      'Entrada de prueba': { main: [[{ node: 'Uno', type: 'main', index: 0 }]] },
      Uno: { main: [[{ node: 'Dos', type: 'main', index: 0 }]] },
      Dos: { main: [[{ node: 'Tres', type: 'main', index: 0 }]] },
    },
  }));
  const config: ConfigDeConstruccion = {
    librerias: ['src/lib/lib.js'], comun: ['src/nodos/_comun.js'],
    paquetes: { a: 'paquetes/a.js', b: ['paquetes/b.js', 'paquetes/b2.js'] },
    variantes: [
      { archivo: 'prod.json', quitar: 'Entrada de prueba', nombre: 'Prod' },
      { archivo: 'prueba.json', quitar: 'Disparador', nombre: 'Prueba' },
    ],
    ...extra,
  };
  writeFileSync(join(dir, 'construir.config.json'), JSON.stringify(config));
  return dir;
}
const codigo = (dir: string, nombre: string, variante = 'prod.json'): string =>
  (JSON.parse(readFileSync(join(dir, variante), 'utf8')) as { nodes: { name: string; parameters: { jsCode?: string } }[] })
    .nodes.find((n) => n.name === nombre)!.parameters.jsCode!;

describe('las marcas y los paquetes', () => {
  it('@@nodos/x.js (todo) = librería + común + nodo; @@comun: = común + nodo; @@solo+paquetes: = paquetes + nodo, EN ESE ORDEN', () => {
    const dir = proyecto();
    construir(dir, { tope: TOPE });
    expect(codigo(dir, 'Uno')).toBe('// LIB\nconst LIB = 1;\n\n// COMUN\nconst COMUN = 2;\n\n// NODO UNO\nreturn [];\n');
    expect(codigo(dir, 'Dos')).toBe('// COMUN\nconst COMUN = 2;\n\n// NODO UNO\nreturn [];\n');
    expect(codigo(dir, 'Tres')).toBe('// PAQUETE A\n\n// PAQUETE B1\n\n// PAQUETE B2\n\n// NODO UNO\nreturn [];\n');
  });
  it('el orden de los paquetes es el que pide la marca (+b+a ≠ +a+b)', () => {
    const dir = proyecto();
    const p = leerProyecto(dir, null, { tope: TOPE });
    const ab = codigoDe(p, '@@solo+a+b:nodos/nodo-uno.js', 'N');
    const ba = codigoDe(p, '@@solo+b+a:nodos/nodo-uno.js', 'N');
    expect(ab).not.toBe(ba);
    expect(ba.indexOf('PAQUETE B1')).toBeLessThan(ba.indexOf('PAQUETE A'));
  });
  it('cada variante quita su nodo Y sus conexiones', () => {
    const dir = proyecto();
    construir(dir, { tope: TOPE });
    const prod = JSON.parse(readFileSync(join(dir, 'prod.json'), 'utf8')) as { nodes: { name: string }[]; connections: Record<string, unknown>; name: string };
    const prueba = JSON.parse(readFileSync(join(dir, 'prueba.json'), 'utf8')) as typeof prod;
    expect(prod.name).toBe('Prod');
    expect(prod.nodes.map((n) => n.name)).not.toContain('Entrada de prueba');
    expect(prod.connections).not.toHaveProperty('Entrada de prueba');
    expect(prueba.nodes.map((n) => n.name)).not.toContain('Disparador');
    expect(prueba.connections).not.toHaveProperty('Disparador');
    expect(prueba.nodes.map((n) => n.name)).toContain('Entrada de prueba');
  });
  it('`quitar` acepta una lista', () => {
    const dir = proyecto({ variantes: [{ archivo: 'sin-los-dos.json', quitar: ['Disparador', 'Entrada de prueba'], nombre: 'X' }] });
    construir(dir, { tope: TOPE });
    const f = JSON.parse(readFileSync(join(dir, 'sin-los-dos.json'), 'utf8')) as { nodes: unknown[]; connections: Record<string, unknown> };
    expect(f.nodes).toHaveLength(3);
    expect(Object.keys(f.connections).sort()).toEqual(['Dos', 'Uno']);
  });
});

describe('lo que el armador NUNCA hace', () => {
  it('NIEGA: un paquete que el config no declara', () => {
    const dir = proyecto();
    expect(() => codigoDe(leerProyecto(dir, null, { tope: TOPE }), '@@solo+inexistente:nodos/nodo-uno.js', 'N')).toThrow(/no declara el paquete/);
  });
  it('NIEGA: un nombre heredado de Object («constructor») no cuenta como paquete declarado', () => {
    const p = leerProyecto(proyecto(), null, { tope: TOPE });
    for (const marca of ['@@todo+constructor:nodos/nodo-uno.js', '@@medio:constructor', '@@comun>constructor']) {
      expect(() => codigoDe(p, marca, 'N'), marca).toThrow(/no declara el paquete «constructor»/);
    }
  });
  it('NIEGA: un paquete (o librería, o común) fuera de la raíz permitida', () => {
    for (const extra of [
      { paquetes: { fuera: '../fuera.js' } },
      { librerias: ['../fuera.js'] },
      { comun: ['../../etc/passwd'] },
      { paquetes: { abs: '/etc/hostname' } },
    ] as Partial<ConfigDeConstruccion>[]) {
      expect(() => leerProyecto(proyecto(extra), null, { tope: TOPE }), JSON.stringify(extra)).toThrow(/fuera de la raíz/);
    }
  });
  it('con `raiz` más amplia, un paquete hermano SÍ se lee (el caso de comun-sin-agente)', () => {
    const dir = proyecto({ raiz: '..', paquetes: { hermano: '../hermano-' + 'x.js' } });
    writeFileSync(join(dir, '..', 'hermano-x.js'), '// HERMANO\n');
    try { expect(() => leerProyecto(dir, null, { tope: TOPE })).not.toThrow(); } finally { rmSync(join(dir, '..', 'hermano-x.js'), { force: true }); }
  });
  it('NIEGA: una ruta de nodo con `..`, absoluta o con barra invertida', () => {
    const p = leerProyecto(proyecto(), null, { tope: TOPE });
    for (const marca of ['@@solo:nodos/../../x.js', '@@solo:/etc/passwd', '@@solo:nodos\\x.js', '@@solo:..', '@@algo:nodos/x.js']) {
      expect(() => codigoDe(p, marca, 'N'), marca).toThrow();
    }
  });
  it('NIEGA: un archivo de código que no existe', () => {
    expect(() => codigoDe(leerProyecto(proyecto(), null, { tope: TOPE }), '@@solo:nodos/no-existe.js', 'N')).toThrow(/no existe/);
  });
  it('NIEGA: quitar un nodo que no está (un typo no puede dejar el disparador puesto)', () => {
    const dir = proyecto({ variantes: [{ archivo: 'x.json', quitar: 'Dsparador', nombre: 'X' }] });
    expect(() => construir(dir, { tope: TOPE })).toThrow(/no hay un nodo «Dsparador»/);
  });
  it('NIEGA: ids o nombres de nodo repetidos', () => {
    const base = (id: string, nombre: string) => ({ name: 'x', connections: {}, nodes: [
      { id: 'a', name: 'A', type: 't', parameters: {} }, { id, name: nombre, type: 't', parameters: {} }] });
    const una = { variantes: [{ archivo: 'x.json', nombre: 'X' }] };
    expect(() => construir(proyecto(una, base('a', 'B')), { tope: TOPE })).toThrow(/ids de nodo repetidos/);
    expect(() => construir(proyecto(una, base('b', 'A')), { tope: TOPE })).toThrow(/nombres de nodo repetidos/);
  });
  it('NIEGA: una marca @@ que no es de jsCode no se reemplaza, y queda como error', () => {
    const plantilla = { name: 'x', connections: {}, nodes: [{ id: 'a', name: 'A', type: 't', parameters: { otro: '@@nodos/nodo-uno.js' } }] };
    expect(() => construir(proyecto({ variantes: [{ archivo: 'x.json', nombre: 'X' }] }, plantilla), { tope: TOPE })).toThrow(/marca @@ sin reemplazar/);
  });
  it('NIEGA: dos variantes que escriben el mismo archivo, o un archivo con ruta', () => {
    expect(() => leerProyecto(proyecto({ variantes: [
      { archivo: 'a.json', nombre: 'A' }, { archivo: 'a.json', nombre: 'B' }] }), null, { tope: TOPE })).toThrow(/mismo archivo/);
    expect(() => leerProyecto(proyecto({ variantes: [{ archivo: '../a.json', nombre: 'A' }] }), null, { tope: TOPE })).toThrow(/no válido/);
  });
  it('NIEGA: un config sin variantes, o sin archivo de configuración', () => {
    expect(() => leerProyecto(proyecto({ variantes: [] }), null, { tope: TOPE })).toThrow(/variantes/);
    const vacio = mkdtempSync(join(tmpdir(), 'comun-sin-agente-vacio-'));
    temporales.push(vacio);
    expect(() => leerProyecto(vacio, null, { tope: TOPE })).toThrow(/no existe/);
  });
  it('--verificar NO escribe: dice qué falta y qué difiere, y construir() lo repara', () => {
    const dir = proyecto();
    const antes = construir(dir, { verificar: true, tope: TOPE });
    expect(antes.every((r) => !r.existia && !r.alDia)).toBe(true);
    expect(existsSync(join(dir, 'prod.json'))).toBe(false);
    construir(dir, { tope: TOPE });
    expect(construir(dir, { verificar: true, tope: TOPE }).every((r) => r.alDia)).toBe(true);
    writeFileSync(join(dir, 'prod.json'), '{}\n');
    const r = construir(dir, { verificar: true, tope: TOPE });
    expect(r.find((x) => x.archivo === 'prod.json')!.alDia).toBe(false);
    expect(readFileSync(join(dir, 'prod.json'), 'utf8')).toBe('{}\n');
  });
});

describe('lo que la revisión de seguridad encontró (01/10): enlaces simbólicos, raíz sin tope y archivos reservados', () => {
  it('NIEGA: un enlace simbólico DENTRO de la raíz que apunta afuera no se sigue (nodo, paquete, librería)', () => {
    const dir = proyecto();
    const fuera = join(dir, '..', 'fuera-' + String(Date.now()) + '.js');
    writeFileSync(fuera, '// SECRETO\n');
    try {
      symlinkSync(fuera, join(dir, 'src/nodos/enlazado.js'));
      symlinkSync(fuera, join(dir, 'paquetes/enlazado.js'));
      const p = leerProyecto(dir, null, { tope: TOPE });
      expect(() => codigoDe(p, '@@solo:nodos/enlazado.js', 'N')).toThrow(/fuera de la raíz/);
      writeFileSync(join(dir, 'construir.config.json'), JSON.stringify({ paquetes: { e: 'paquetes/enlazado.js' }, variantes: [{ archivo: 'x.json', nombre: 'X' }] }));
      expect(() => leerProyecto(dir, null, { tope: TOPE })).toThrow(/fuera de la raíz/);
    } finally { rmSync(fuera, { force: true }); }
  });
  it('NIEGA: `raiz` absoluta o que se sale del tope (con `/`, cualquier archivo del equipo se podía leer)', () => {
    expect(() => leerProyecto(proyecto({ raiz: '/' }), null, { tope: TOPE })).toThrow(/ruta relativa/);
    expect(() => leerProyecto(proyecto({ raiz: '../../../../..' }), null, { tope: TOPE })).toThrow(/dentro de/);
  });
  it('NIEGA: con el tope por defecto (`Flujos/`), un proyecto fuera de Flujos/ no se arma', () => {
    expect(() => leerProyecto(proyecto())).toThrow(/dentro de/);
  });
  it('NIEGA: una variante no puede pisar el config ni la plantilla', () => {
    for (const archivo of ['construir.config.json', 'flujo.plantilla.json']) {
      expect(() => leerProyecto(proyecto({ variantes: [{ archivo, nombre: 'X' }] }), null, { tope: TOPE }), archivo).toThrow(/no se puede escribir/);
    }
  });
});

describe('segunda revisión de seguridad (02/10): escritura por enlace, plantilla con ./ y mensajes de error', () => {
  it('NIEGA: la variante versionada como enlace simbólico no se escribe (pisaría un archivo de afuera)', () => {
    const dir = proyecto();
    const victima = join(dir, '..', 'victima-' + String(Date.now()) + '.json');
    writeFileSync(victima, 'ORIGINAL');
    try {
      symlinkSync(victima, join(dir, 'prod.json'));
      expect(() => construir(dir, { tope: TOPE })).toThrow(/enlace simbólico/);
      expect(readFileSync(victima, 'utf8')).toBe('ORIGINAL');
    } finally { rmSync(victima, { force: true }); }
  });
  it('NIEGA: la plantilla escrita como «./flujo.plantilla.json» tampoco se puede pisar', () => {
    expect(() => leerProyecto(proyecto({ plantilla: './flujo.plantilla.json', variantes: [{ archivo: 'flujo.plantilla.json', nombre: 'X' }] }), null, { tope: TOPE })).toThrow(/no se puede escribir/);
    expect(() => leerProyecto(proyecto({ variantes: [{ archivo: './construir.config.json', nombre: 'X' }] }), null, { tope: TOPE })).toThrow();
  });
  it('NIEGA: un config que es enlace simbólico no se lee, y uno que no es JSON no muestra sus bytes', () => {
    const dir = proyecto();
    const fuera = join(dir, '..', 'config-' + String(Date.now()) + '.json');
    writeFileSync(fuera, 'SECRETO=abc');
    try {
      rmSync(join(dir, 'construir.config.json'));
      symlinkSync(fuera, join(dir, 'construir.config.json'));
      expect(() => leerProyecto(dir, null, { tope: TOPE })).toThrow(/enlace simbólico/);
      rmSync(join(dir, 'construir.config.json'));
      writeFileSync(join(dir, 'construir.config.json'), 'SECRETO=abc');
      let mensaje = '';
      try { leerProyecto(dir, null, { tope: TOPE }); } catch (e) { mensaje = String(e); }
      expect(mensaje).toMatch(/no es un JSON válido/);
      expect(mensaje).not.toContain('SECRETO');
    } finally { rmSync(fuera, { force: true }); }
  });
});

describe('la escritura graba TODO (revisión de seguridad del #357, LOW)', () => {
  it('un JSON de varios megabytes se escribe entero y `--verificar` lo da por al día', () => {
    // Una escritura parcial dejaría un JSON cortado: `writeSync` puede grabar solo una parte; `writeFileSync` repite.
    const grande = 'x'.repeat(6 * 1024 * 1024);
    const dir = proyecto({ variantes: [{ archivo: 'grande.json', nombre: 'Grande' }] }, {
      name: 'x', connections: {}, nodes: [{ id: 'a', name: 'A', type: 'n8n-nodes-base.code', parameters: { jsCode: grande } }],
    });
    construir(dir, { tope: TOPE });
    const escrito = readFileSync(join(dir, 'grande.json'), 'utf8');
    expect(JSON.parse(escrito).nodes[0].parameters.jsCode).toHaveLength(grande.length);
    expect(construir(dir, { verificar: true, tope: TOPE })[0]!.alDia).toBe(true);
  });
  it('NIEGA: un config ilegible por otro motivo no se disfraza de «enlace simbólico»', () => {
    const dir = proyecto();
    rmSync(join(dir, 'construir.config.json'));
    mkdirSync(join(dir, 'construir.config.json'));
    let mensaje = '';
    try { leerProyecto(dir, null, { tope: TOPE }); } catch (e) { mensaje = String(e); }
    expect(mensaje).not.toMatch(/enlace simbólico/);
    expect(mensaje).toMatch(/EISDIR|illegal operation|directory/i);
  });
  it('el mensaje de un enlace al LEER no dice que no se escribe', () => {
    const dir = proyecto();
    const fuera = join(dir, '..', 'lectura-' + String(Date.now()) + '.json');
    writeFileSync(fuera, '{}');
    try {
      symlinkSync(fuera, join(dir, 'prod.json'));
      expect(() => construir(dir, { verificar: true, tope: TOPE })).toThrow(/enlace simbólico y no se lee/);
    } finally { rmSync(fuera, { force: true }); }
  });
});

describe('la línea de comandos', () => {
  const correr = (...args: string[]): { codigo: number; salida: string } => {
    try {
      const salida = execFileSync(process.execPath, [join(COMUN, 'construir.mjs'), ...args, ...(args.includes('--proyecto') ? ['--tope', TOPE] : [])], { encoding: 'utf8', stdio: 'pipe', env: entornoDelEmulador(undefined) });
      return { codigo: 0, salida };
    } catch (e) {
      const x = e as { status: number; stdout: string; stderr: string };
      return { codigo: x.status, salida: x.stdout + x.stderr };
    }
  };
  it('arma y verifica con códigos de salida (0, 1 y 2)', () => {
    const dir = proyecto();
    expect(correr('--proyecto', dir, '--verificar').codigo).toBe(1);
    expect(correr('--proyecto', dir).codigo).toBe(0);
    expect(correr('--proyecto', dir, '--verificar').codigo).toBe(0);
    expect(correr().codigo).toBe(2);
    expect(correr('--proyecto', join(dir, 'no-existe')).codigo).toBe(1);
  });
});
