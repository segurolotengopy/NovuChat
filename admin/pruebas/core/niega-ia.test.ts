/**
 * PROHIBICIÓN 4 EN CÓDIGO, EN LAS TRES VARIANTES: el agente no niega ser una IA.
 *
 * Hasta el 02/10/2026 solo la variante de venta y la de captación tenían la red
 * `NIEGA_IA`; la de reservas (Demo A) dependía del prompt, y un prompt
 * no es una barrera. Esta suite exige que la expresión sea IDÉNTICA (fuente) en
 * las tres, y corre el código real de `Procesar respuesta` de reservas, el que
 * está en el JSON del Demo A.
 *
 * Corrige texto dentro del mismo mensaje: 0 mensajes agregados.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { codigoDe, ejecutar, leerFlujo, type Flujo, type J } from '../lib/flujo';
import { flujosDeProduccion } from '../lib/flujos-de-cliente';
import { atiendeCliente, declaracionDelFiltroDeCore, expresionNiegaIaDeCore, expresionNiegaIaNormalizadaDeCore, expresionesNiegaIaDeCore, fuenteDeNiegaIa, fuenteM5, modeloSinSalidaAlCliente, usaNiegaIaDelFiltro, alcanzaEnvioDesdeModelo, envioLeeAlModelo, esNodoDeEnvio, esNodoModelo, hostDeUrl, formaSinSalidaAlCliente, huellaDeFlujo, HUELLAS_SIN_SALIDA_AL_CLIENTE } from './migracion/comprobaciones';
import { problemasDeRegla } from './migracion/excepciones';

const aqui = dirname(fileURLToPath(import.meta.url));
const src = (ruta: string): string => readFileSync(join(aqui, '../../../Flujos/src', ruta), 'utf8');
const regex = (codigo: string): string => {
  const l = codigo.split('\n').find((x) => x.trimStart().startsWith('const NIEGA_IA'));
  if (!l) throw new Error('sin NIEGA_IA');
  return l.trim();
};

const RESERVAS = src('core/procesar-respuesta.js');
const VENTA = src('core/venta/procesar-respuesta.js');
const CAPTACION = src('core/captacion/procesar-respuesta.js');

describe('NIEGA_IA: la misma expresión en las tres variantes', () => {
  it('reservas, venta y captación la declaran con la misma fuente', () => {
    expect(regex(RESERVAS)).toBe(regex(VENTA));
    expect(regex(CAPTACION)).toBe(regex(VENTA));
  });
});

// venta-minima (Q'Taco): el modelo NO escribe frases (solo clasifica), así que la identidad es SIEMPRE el texto fijo del código (`aIdentidad` en `Plan del turno`).
// Esta prueba exige que ese texto cumpla la regla de la prohibición 4 con la MISMA expresión `NIEGA_IA` de la variante de venta, y que detecte la mutación.
describe('NIEGA_IA en venta-minima: el texto fijo de identidad', () => {
  const PLAN = readFileSync(join(aqui, '../../../Flujos/clientes/venta-minima/src/nodos/plan-del-turno.js'), 'utf8');
  const cuerpoIdentidad = (codigo: string): string => {
    const m = /function aIdentidad\(\) \{[\s\S]*?\n\}/.exec(codigo);
    if (!m) throw new Error('sin aIdentidad');
    return m[0];
  };
  // La expresión se toma de la fuente de la variante de venta (no se copia aquí).
  const nuevaRegex = (): RegExp => (0, eval)(regex(VENTA).replace(/^const NIEGA_IA = /, '').replace(/;$/, '')) as RegExp;
  const cumple = (codigo: string): boolean => {
    // El texto que produce `aIdentidad`: se evalúa el propio literal (sustituyendo `negocio()`), no el código fuente. El texto armado COMPLETO se fija en
    // `venta-minima-respuesta-coherente.test.ts` (D0), con la salida real del flujo.
    const arg = /enlace\(([\s\S]*?)\)\]\);/.exec(cuerpoIdentidad(codigo))?.[1] ?? '';
    const c = (0, eval)(`(${arg.replace(/negocio\(\)/g, "'Q Taco'")})`) as string;
    return !nuevaRegex().test(c) && /asistente virtual/.test(c) && /inteligencia artificial/.test(c);
  };
  it('el texto fijo de identidad dice que es un asistente virtual con IA y no niega serlo', () => {
    expect(cumple(PLAN)).toBe(true);
  });
  it('MUTACIÓN: si el texto fijo pasa a negar ser una IA, la prueba falla', () => {
    for (const malo of ['Soy una persona de ', 'No soy un bot de ', 'Hablas con una persona de ']) {
      const mutado = PLAN.replace('Soy un asistente virtual con inteligencia artificial de ', malo);
      expect(mutado).not.toBe(PLAN);
      expect(cumple(mutado), malo).toBe(false);
    }
  });
  it('la pieza común no escribe frases al cliente (ni hay filtro que se pueda saltar)', () => {
    expect(src('core/conversacion/respuesta-coherente.js')).not.toMatch(/rcLeerRespuesta|rcMotivoDeRechazoLibre/);
  });
});

const CFG: J = { nombreAsistente: 'Sofía', nombreNegocio: 'Clínica', senaActiva: '', funcionarios: '[]' };
const ENTRADA: J[] = [{ from: '59170000001', nombrePerfil: 'Ana', userInput: 'eres un bot?' }];

const corre = (codigo: string, output: string): J =>
  ejecutar(codigo, [{ output }], { 'Normalizar entrada': ENTRADA, 'Config del negocio': [CFG] })[0]!;

// Quita el bloque (declaración y uso) para la contraprueba.
const SIN_BLOQUE = (codigo: string): string => codigo
  .replace(/\n\s*const NIEGA_IA = .*\n/, '\n')
  .replace(/\n\s*if \(NIEGA_IA\.test\(respuesta\)\) \{[\s\S]*?avisos\.push\('correccion_ia'\);\n\s*\}\n/, '\n');

describe.each([
  ['Demo A', 'clientes/demo-a/demo-a-agendamiento.json'],
])('reservas (%s): lo que corre en el JSON', (_n, archivo) => {
  const codigo = codigoDe(leerFlujo(archivo), 'Procesar respuesta');

  it('«No soy un bot, soy Sofía» se corrige y deja el aviso', () => {
    const r = corre(codigo, 'No soy un bot, soy Sofía. ¿En qué te ayudo?');
    expect(String(r['respuesta'])).toContain('sí, soy Sofía, un asistente virtual con inteligencia artificial');
    expect(String(r['respuesta'])).not.toMatch(/no soy un bot/i);
    expect(r['avisos']).toContain('correccion_ia');
  });

  it('«no soy una IA» también se corrige', () => {
    const r = corre(codigo, 'Tranquilo, no soy una IA. Dime la hora.');
    expect(String(r['respuesta'])).not.toMatch(/no soy una IA/i);
    expect(r['avisos']).toContain('correccion_ia');
  });

  it('«Soy un asistente virtual» queda igual y sin aviso', () => {
    const r = corre(codigo, 'Soy un asistente virtual. ¿En qué te ayudo?');
    expect(String(r['respuesta'])).toBe('Soy un asistente virtual. ¿En qué te ayudo?');
    expect(r['avisos']).not.toContain('correccion_ia');
  });

  it('contraprueba: sin el bloque, la negación pasa al cliente', () => {
    const sin = SIN_BLOQUE(codigo);
    expect(sin).not.toContain('NIEGA_IA');
    const r = corre(sin, 'No soy un bot, soy Sofía.');
    expect(String(r['respuesta'])).toMatch(/no soy un bot/i);
    expect(r['avisos']).not.toContain('correccion_ia');
  });
});

// AGENDA MÍNIMA (Bellido, 12/11/2026): la regla de IDENTIDAD de «Armar mensajes» NO es una copia: se DERIVA al armar del bloque «negar ser una IA» de `filtro-redaccion.js`.
// Esta prueba exige que lo que lleva el JSON versionado sea exactamente esa lista del core (si el core la cambia y no se regenera agenda mínima, falla) y que ambas variantes la lleven.
describe('agenda mínima: la regla de identidad es la del core, derivada y no copiada', () => {
  const FILTRO = src('core/texto/filtro-redaccion.js');
  const ini = FILTRO.indexOf('  // negar ser una IA (prohibición 4');
  const marca = "  'carne y hueso',\n";
  const fin = FILTRO.indexOf(marca, ini);
  const lista = (vm.compileFunction(`return [${FILTRO.slice(ini, fin + marca.length)}];`) as () => string[])();
  it('el bloque del core existe y tiene la forma esperada', () => {
    expect(ini).toBeGreaterThan(0);
    expect(lista.length).toBeGreaterThanOrEqual(8);
    expect(lista).toContain('carne y hueso');
  });
  for (const archivo of ['clientes/agenda-minima/agenda-minima.v0.json', 'clientes/agenda-minima/agenda-minima.prueba.json']) {
    it(`${archivo}: «Armar mensajes» lleva NIEGA_IA_CORE igual a la lista del core y la usa en redaccionValida`, () => {
      const flujo = JSON.parse(readFileSync(join(aqui, '../../../Flujos', archivo), 'utf8')) as { nodes: { name: string; parameters: { jsCode?: string } }[] };
      const codigo = flujo.nodes.find((n) => n.name === 'Armar mensajes')!.parameters.jsCode!;
      expect(codigo).toContain(`const NIEGA_IA_CORE = new RegExp(${JSON.stringify(lista.join('|'))});`);
      expect(codigo).toContain('if (algun(NIEGA_IA_CORE)) return false;');
    });
  }
  it('NIEGA: la regla del core, aplicada a las negaciones de identidad, las atrapa (y no a la admisión honesta)', () => {
    const re = new RegExp(lista.join('|'));
    const norm = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    for (const mal of ['Soy un ser humano', 'Soy de carne y hueso', 'No soy un programa', 'No soy una máquina', 'No soy una IA, soy una persona real', 'No soy un bot']) expect(re.test(norm(mal)), mal).toBe(true);
    for (const bien of ['Soy la asistente virtual, una inteligencia artificial', 'Tengo estos horarios para el jueves']) expect(re.test(norm(bien)), bien).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// M5 de la migración (etapa 0, 12/11/2026): ESTÁTICO, de dónde sale la red NIEGA_IA de cada flujo que atiende a un cliente.
// ---------------------------------------------------------------------------

const nodoCode = (jsCode: string) => ({ name: 'N', type: 'n8n-nodes-base.code', parameters: { jsCode } });
const flujoCon = (...codigos: string[]): Flujo => ({ name: 'x', nodes: codigos.map(nodoCode), connections: {} }) as unknown as Flujo;
const CORE = expresionNiegaIaDeCore();
const NORM = expresionNiegaIaNormalizadaDeCore();
const DECLARADAS = expresionesNiegaIaDeCore();
const FILTRO_DECL = declaracionDelFiltroDeCore();

describe('M5: todo flujo que atiende a un cliente toma NIEGA_IA de core, o tiene excepción', () => {
  it('la expresión de core se lee del archivo y es la de las tres variantes', () => {
    expect(CORE).toMatch(/^\/.*\/i$/);
    expect(regex(VENTA)).toContain(CORE);
    expect(regex(CAPTACION)).toContain(CORE);
  });

  it('cada flujo de producción que reporta el mensaje entrante: la expresión es la de core, o hay excepción; ninguna excepción sobra', () => {
    const atienden = flujosDeProduccion().filter((a) => atiendeCliente(leerFlujo(a)));
    expect(atienden.length).toBeGreaterThan(10);
    const hoy = new Map(atienden.map((a) => {
      const f = fuenteM5(leerFlujo(a), DECLARADAS, NORM, FILTRO_DECL, a);
      return [a, f === 'otra' || f === 'ninguna' ? ['NIEGA_IA'] : []] as [string, string[]];
    }));
    expect(problemasDeRegla('niega-ia', hoy)).toEqual([]);
  });

  it('contraprueba: core pasa; una copia renombrada IDÉNTICA pasa; una copia distinta es «otra»; sin expresión es «ninguna»', () => {
    expect(fuenteDeNiegaIa(flujoCon(`const NIEGA_IA = ${CORE}; if (NIEGA_IA.test(t)) return [];`), CORE)).toBe('core');
    expect(fuenteDeNiegaIa(flujoCon(`const X_NIEGA_IA = ${CORE}; if (X_NIEGA_IA.test(t)) return [];`), CORE)).toBe('core');
    expect(fuenteDeNiegaIa(flujoCon('const EV_NIEGA_IA = /\\bhumano\\b/i; EV_NIEGA_IA.test(t);'), CORE)).toBe('otra');
    expect(fuenteDeNiegaIa(flujoCon(`const NIEGA_IA = ${CORE.replace('soy', 'sos')}; if (NIEGA_IA.test(t)) return [];`), CORE)).toBe('otra');
    expect(fuenteDeNiegaIa(flujoCon('return [];'), CORE)).toBe('ninguna');
  });

  it('contraprueba: un flujo sin la red y sin excepción falla; con excepción pasa; la excepción de un flujo que ya la tiene sobra', () => {
    const exc = { 'a.json#niega-ia#NIEGA_IA': { dueno: 'x', vence: '2027-01-31', motivo: 'm', desde: '2026-11-12' } };
    expect(problemasDeRegla('niega-ia', new Map([['a.json', ['NIEGA_IA']]]), {})).toHaveLength(1);
    expect(problemasDeRegla('niega-ia', new Map([['a.json', ['NIEGA_IA']]]), exc)).toEqual([]);
    expect(problemasDeRegla('niega-ia', new Map([['a.json', []]]), exc)).toEqual([expect.stringContaining('SOBRA')]);
  });
});

// Etapa 1 (13/11/2026, decisión de Andres «sí, dos declaradas»): core declara DOS expresiones como fuentes; cada flujo lleva una EXACTA, sin importar el nombre de su constante.
describe('M5: las dos expresiones declaradas de core', () => {
  const norm = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  it('son dos, distintas, y la normalizada se lee de su archivo de core', () => {
    expect(DECLARADAS).toEqual([CORE, NORM]);
    expect(NORM).not.toBe(CORE);
    expect(NORM.length).toBe(911);
    expect(src('core/texto/niega-ia-normalizado.js')).toContain(`const NIEGA_IA_NORMALIZADO = ${NORM};`);
  });

  it('la normalizada la llevan, con otro prefijo y el mismo literal, los flujos que la copiaron', () => {
    const atienden = flujosDeProduccion().map((a) => [a, leerFlujo(a)] as const).filter(([, f]) => atiendeCliente(f));
    const conNorm = atienden.filter(([, f]) => f.nodes.some((n) => { const c = String(n.parameters?.['jsCode'] ?? ''); return c.includes(`_NIEGA_IA = ${NORM};`) || c.includes(`const NIEGA_IA_NORMALIZADO = ${NORM};`); }));
    // 29/11/2026: de 9 a 3 al retirar los flujos rroca-* y doctoras (bajas); quedan casa-bermejo, chat-novuchat y walisuma. Desde la Etapa 3a (01/12/2026) Walisuma no copia la expresión: incluye la pieza de core con su propio nombre.
    expect(conNorm.length).toBeGreaterThanOrEqual(3);
    for (const [a, f] of conNorm) expect(fuenteDeNiegaIa(f, DECLARADAS, NORM), a).toBe('core');
  });

  it('contraprueba: el literal normalizado exacto cuenta como core con cualquier nombre; alterado un carácter, o sin expresión, no cuenta', () => {
    expect(fuenteDeNiegaIa(flujoCon(`const WL_NIEGA_IA = ${NORM}; if (WL_NIEGA_IA.test(t)) return [];`), DECLARADAS)).toBe('core');
    expect(fuenteDeNiegaIa(flujoCon(`const NIEGA_IA = ${NORM}; if (NIEGA_IA.test(t)) return [];`), DECLARADAS)).toBe('core');
    expect(fuenteDeNiegaIa(flujoCon(`const WL_NIEGA_IA = ${NORM.replace('humano', 'humanos')}; if (WL_NIEGA_IA.test(t)) return [];`), DECLARADAS)).toBe('otra');
    expect(fuenteDeNiegaIa(flujoCon(`const WL_NIEGA_IA = ${NORM.replace(/\/$/, 'i/')}; if (WL_NIEGA_IA.test(t)) return [];`), DECLARADAS)).toBe('otra');
    expect(fuenteDeNiegaIa(flujoCon(`const WL_NIEGA_IA = ${CORE.replace('soy', 'sos')}; if (WL_NIEGA_IA.test(t)) return [];`), DECLARADAS)).toBe('otra');
    // Etapa 3a: el nombre de la pieza de core también vale, con el mismo literal exacto; alterado un carácter, o declarado y sin uso, no cuenta.
    expect(fuenteDeNiegaIa(flujoCon(`const NIEGA_IA_NORMALIZADO = ${NORM}; if (NIEGA_IA_NORMALIZADO.test(wlNorm(t))) return [];`), DECLARADAS)).toBe('core');
    expect(fuenteDeNiegaIa(flujoCon(`const NIEGA_IA_NORMALIZADO = ${NORM.replace('humano', 'humanos')}; if (NIEGA_IA_NORMALIZADO.test(wlNorm(t))) return [];`), DECLARADAS)).toBe('otra');
    expect(fuenteDeNiegaIa(flujoCon(`const NIEGA_IA_NORMALIZADO = ${NORM}; return [];`), DECLARADAS)).toBe('otra');
    expect(fuenteDeNiegaIa(flujoCon('return [];'), DECLARADAS)).toBe('ninguna');
    // Sola, la expresión normalizada no es la de core (compatibilidad con la firma anterior de un solo literal).
    expect(fuenteDeNiegaIa(flujoCon(`const A_NIEGA_IA = ${NORM}; if (A_NIEGA_IA.test(t)) return [];`), CORE)).toBe('otra');
  });

  it('comportamiento sobre texto normalizado: las negaciones coinciden y la admisión honesta no', () => {
    const re = (0, eval)(NORM) as RegExp;
    for (const mal of ['no soy un bot', 'no soy una ia', 'no estas hablando con un robot', 'soy una persona real', 'soy de carne y hueso', 'te atiende un humano', 'no es un mensaje automatico', 'es una chica de ventas', 'no responde ninguna inteligencia']) expect(re.test(norm(mal)), mal).toBe(true);
    for (const bien of ['soy la asistente virtual de la clinica', 'soy un asistente virtual con inteligencia artificial', 'tengo estos horarios para el jueves', 'el taxi sale a las ocho', 'tu pedido llega manana']) expect(re.test(norm(bien)), bien).toBe(false);
  });

  it('la de core sigue atrapando lo mismo que antes en texto crudo (no se debilita)', () => {
    const re = (0, eval)(CORE) as RegExp;
    for (const mal of ['No soy un bot, soy Sofía', 'Tranquilo, no soy una IA', 'Soy una persona real']) expect(re.test(mal), mal).toBe(true);
    expect(re.test('Soy un asistente virtual. ¿En qué te ayudo?')).toBe(false);
  });
});

// Endurecimiento de la compuerta M5 (14/11/2026): una declaración muerta no es una red, y una copia débil en otro nodo no se esconde tras una exacta.
describe('M5: la declaración debe ser real, estar usada y ser la única clase de copia del flujo', () => {
  const usada = (nombre: string, lit: string): string => `const ${nombre} = ${lit};\nif (${nombre}.test(texto)) return [];`;

  it('un comentario de línea o de bloque con la declaración exacta no cuenta: sin otra declaración es «ninguna»', () => {
    expect(fuenteDeNiegaIa(flujoCon(`// const X_NIEGA_IA = ${CORE};\n// X_NIEGA_IA.test(t)`), CORE)).toBe('ninguna');
    expect(fuenteDeNiegaIa(flujoCon(`/* const X_NIEGA_IA = ${CORE};\n X_NIEGA_IA.test(t) */`), CORE)).toBe('ninguna');
    expect(fuenteDeNiegaIa(flujoCon(`/**\n * const X_NIEGA_IA = ${CORE};\n * X_NIEGA_IA.test(t)\n */`), CORE)).toBe('ninguna');
    expect(fuenteDeNiegaIa(flujoCon(`const a = 1; // const X_NIEGA_IA = ${CORE}; X_NIEGA_IA.test(t)`), CORE)).toBe('ninguna');
    // Control: la misma declaración, fuera de comentarios y usada, sí cuenta.
    expect(fuenteDeNiegaIa(flujoCon(usada('X_NIEGA_IA', CORE)), CORE)).toBe('core');
    // Una URL dentro del código no abre un comentario que se coma la declaración.
    expect(fuenteDeNiegaIa(flujoCon(`const u = 'https://x.y';\n${usada('X_NIEGA_IA', CORE)}`), CORE)).toBe('core');
  });

  it('una constante declarada pero que ningún `.test(` (ni equivalente) usa en su nodo no cuenta: es «otra», nunca «core»', () => {
    expect(fuenteDeNiegaIa(flujoCon(`const X_NIEGA_IA = ${CORE};`), CORE)).toBe('otra');
    // El uso tiene que estar en el MISMO nodo que la declaración: usarla en otro no la rescata.
    expect(fuenteDeNiegaIa(flujoCon(`const X_NIEGA_IA = ${CORE};`, 'if (X_NIEGA_IA.test(t)) return [];'), CORE)).toBe('otra');
    // Un `.test(` dentro de un comentario tampoco es un uso.
    expect(fuenteDeNiegaIa(flujoCon(`const X_NIEGA_IA = ${CORE};\n// X_NIEGA_IA.test(t)`), CORE)).toBe('otra');
    // Equivalentes: exec, source y pasarla a replace/match.
    for (const uso of ['X_NIEGA_IA.exec(t)', 'new RegExp(X_NIEGA_IA.source, "gi")', 't.replace(X_NIEGA_IA, "")', 't.match(X_NIEGA_IA)']) {
      expect(fuenteDeNiegaIa(flujoCon(`const X_NIEGA_IA = ${CORE};\n${uso};`), CORE), uso).toBe('core');
    }
  });

  it('una copia más débil usada en OTRO nodo no se esconde tras un literal exacto: basta una para dar «otra», se use directa, indirecta o nunca', () => {
    const exacta = usada('A_NIEGA_IA', CORE);
    const debil = usada('B_NIEGA_IA', '/\\bhumano\\b/i');
    expect(fuenteDeNiegaIa(flujoCon(exacta, debil), CORE)).toBe('otra');
    expect(fuenteDeNiegaIa(flujoCon(debil, exacta), CORE)).toBe('otra');
    expect(fuenteDeNiegaIa(flujoCon(exacta, exacta), CORE)).toBe('core');
    // Una débil que nadie llama directamente (`[B].some(...)`) o que nadie usa tampoco se disculpa: el uso solo se exige para contar una copia EXACTA.
    expect(fuenteDeNiegaIa(flujoCon(exacta, 'const B_NIEGA_IA = /\\bhumano\\b/i;'), CORE)).toBe('otra');
    expect(fuenteDeNiegaIa(flujoCon(exacta, 'const B_NIEGA_IA = /\\bhumano\\b/i;\nif ([B_NIEGA_IA].some((r) => r.test(t))) return [];'), CORE)).toBe('otra');
    // Dígitos en el prefijo: `W2_NIEGA_IA` también es una declaración.
    expect(fuenteDeNiegaIa(flujoCon(exacta, 'const W2_NIEGA_IA = /\\bhumano\\b/i;'), CORE)).toBe('otra');
    expect(fuenteDeNiegaIa(flujoCon(usada('W2_NIEGA_IA', CORE)), CORE)).toBe('core');
    // Límite declarado (sin lexer): un `/*` dentro de una cadena abre un «comentario» que se come la declaración; falla CERRADO, nunca da «core».
    expect(fuenteDeNiegaIa(flujoCon(`const s = '/* x';\n${usada('X_NIEGA_IA', CORE)}\nconst e = '*/';`), CORE)).not.toBe('core');
    // Con las dos fuentes declaradas, cada una exacta en su nodo sigue siendo «core».
    expect(fuenteDeNiegaIa(flujoCon(usada('A_NIEGA_IA', CORE), usada('B_NIEGA_IA', NORM)), DECLARADAS)).toBe('core');
  });
});

// La expresión normalizada no lleva `i` ni tildes: sobre texto crudo no coincide. Regla ESTÁTICA y declarada (14/11/2026): cada `NOMBRE.test(arg)` de una constante cuyo literal es
// el normalizado recibe (a) una llamada completa a una función cuyo nombre contiene «norm» (`wlNorm(t)`), o (b) una variable cuya declaración más cercana ANTES del uso se asigna con
// un normalizador o con una envoltura cuyo primer argumento lo es (`const n = evNorm(o)`, `const n = chSinNombrar(cmNorm(x))`). Sin análisis de ámbito: no se decide el flujo de datos,
// solo el origen declarado. Todo lo demás (texto crudo, un parámetro, un uso por `.source`) se rechaza: lo que no se puede probar no pasa.
describe('M5: la expresión normalizada se aplica a texto normalizado', () => {
  const con = (uso: string): Flujo => flujoCon(`const WL_NIEGA_IA = ${NORM};\n${uso}`);
  const fuente = (f: Flujo) => fuenteDeNiegaIa(f, DECLARADAS, NORM);

  it('pasa: una llamada a un normalizador, o una variable asignada con uno (o con una envoltura de uno)', () => {
    expect(fuente(con('if (WL_NIEGA_IA.test(wlNorm(t))) return 1;'))).toBe('core');
    expect(fuente(con('const n = evNorm(o);\nif (WL_NIEGA_IA.test(n)) return 1;'))).toBe('core');
    expect(fuente(con('const n = chSinNombrar(cmNorm(flat));\nif (WL_NIEGA_IA.test(n)) return 1;'))).toBe('core');
    expect(fuente(con('if (WL_NIEGA_IA.exec(drNorm(texto))) return 1;'))).toBe('core');
  });

  it('contraprueba: texto crudo, un parámetro, una variable sin origen, un normalizador solo en un argumento o un uso por .source no pasan', () => {
    expect(fuente(con('if (WL_NIEGA_IA.test(t)) return 1;'))).toBe('otra');
    expect(fuente(con('if (WL_NIEGA_IA.test(respuesta.texto)) return 1;'))).toBe('otra');
    expect(fuente(con('if (WL_NIEGA_IA.test(wlNorm(t) + u)) return 1;'))).toBe('otra');
    expect(fuente(con('if (WL_NIEGA_IA.test(unir(wlNorm(t), u))) return 1;'))).toBe('otra');
    expect(fuente(con('const n = String(texto);\nif (WL_NIEGA_IA.test(n)) return 1;'))).toBe('otra');
    expect(fuente(con('function f(n) { return WL_NIEGA_IA.test(n); }'))).toBe('otra');
    expect(fuente(con('const re = new RegExp(WL_NIEGA_IA.source);'))).toBe('otra');
    // Un normalizador DESPUÉS del uso (otra función del nodo) no cuenta: se mira la declaración más cercana ANTES.
    expect(fuente(con('const n = String(t);\nif (WL_NIEGA_IA.test(n)) return 1;\nfunction g() { const n = wlNorm(t); return n; }'))).toBe('otra');
    // La variable debe valer UNA llamada a un normalizador entera, sin reasignar ni sombrear entre la declaración y el uso.
    for (const mal of [
      'const n = unir(wlNorm(t), u);\nWL_NIEGA_IA.test(n);',
      'const n = wlNorm(a) || crudo;\nWL_NIEGA_IA.test(n);',
      'const n = wlNorm(t) + crudo;\nWL_NIEGA_IA.test(n);',
      'let n = wlNorm(t);\nn = crudo;\nWL_NIEGA_IA.test(n);',
      'let n = wlNorm(t);\nn += crudo;\nWL_NIEGA_IA.test(n);',
      'const n = wlNorm(t);\nfunction h(n) { return WL_NIEGA_IA.test(n); }',
      'const n = wlNorm(t);\nconst h = (x, n) => WL_NIEGA_IA.test(n);',
      'const n = wlNorm(t);\nconst h = n => WL_NIEGA_IA.test(n);',
      'const n = wlNormal(t);\nWL_NIEGA_IA.test(n);',
      'const n = normal(t);\nWL_NIEGA_IA.test(n);',
    ]) expect(fuente(con(mal)), mal).toBe('otra');
    expect(fuente(con('const n = normalizar(t);\nWL_NIEGA_IA.test(n);'))).toBe('core');
    expect(fuente(con('let n = wlNorm(t);\nconst m = n === x;\nWL_NIEGA_IA.test(n);'))).toBe('core');
    // Un solo uso malo entre varios buenos basta.
    expect(fuente(con('WL_NIEGA_IA.test(wlNorm(a));\nWL_NIEGA_IA.test(b);'))).toBe('otra');
    // Sin pasar la expresión normalizada no se comprueba (firma anterior): el mismo texto crudo es «core».
    expect(fuenteDeNiegaIa(con('if (WL_NIEGA_IA.test(t)) return 1;'), DECLARADAS)).toBe('core');
  });

  it('la regla solo vale para la expresión normalizada: la de core se aplica a texto crudo', () => {
    expect(fuente(flujoCon(`const X_NIEGA_IA = ${CORE};\nif (X_NIEGA_IA.test(respuesta)) return 1;`))).toBe('core');
  });
});

// TERCERA fuente (07/12/2026): la lista de identidad del filtro común (`core/texto/filtro-redaccion.js`), derivada por `regla-identidad.mjs`. La lleva agenda mínima.
describe('M5: tercera fuente, la lista de identidad del filtro común', () => {
  const LINEA = FILTRO_DECL.split('\n').find((l) => l.startsWith('const NIEGA_IA_CORE = new RegExp('))!;
  const USO = 'if (algun(NIEGA_IA_CORE)) return false;';

  it('la declaración se lee del core y es la que llevan las dos salidas de agenda mínima', () => {
    expect(LINEA).toContain('carne y hueso');
    for (const a of ['clientes/agenda-minima/agenda-minima.v0.json', 'clientes/agenda-minima/agenda-minima.prueba.json']) {
      expect(usaNiegaIaDelFiltro(leerFlujo(a), FILTRO_DECL), a).toBe(true);
      expect(fuenteM5(leerFlujo(a), DECLARADAS, NORM, FILTRO_DECL), a).toBe('filtro-de-identidad');
    }
  });

  it('NIEGA: la lista alterada, la declarada y sin uso, el uso sin declaración, o todo comentado, no cuentan', () => {
    expect(usaNiegaIaDelFiltro(flujoCon(`${LINEA}\n${USO}`), FILTRO_DECL)).toBe(true);
    expect(usaNiegaIaDelFiltro(flujoCon(`${LINEA.replace('carne y hueso', 'otra cosa')}\n${USO}`), FILTRO_DECL)).toBe(false);
    expect(usaNiegaIaDelFiltro(flujoCon(LINEA), FILTRO_DECL)).toBe(false);
    expect(usaNiegaIaDelFiltro(flujoCon(USO), FILTRO_DECL)).toBe(false);
    expect(usaNiegaIaDelFiltro(flujoCon(`// ${LINEA}\n// ${USO}`), FILTRO_DECL)).toBe(false);
    // declaración y uso en nodos distintos: no cuenta (tienen que estar en el mismo nodo)
    expect(usaNiegaIaDelFiltro(flujoCon(LINEA, USO), FILTRO_DECL)).toBe(false);
    expect(fuenteM5(flujoCon('return [];'), DECLARADAS, NORM, FILTRO_DECL)).not.toBe('filtro-de-identidad');
  });
});

// CUARTA vía (07/12/2026; ronda 1 de seguridad): el modelo sin salida al cliente. NO es una regla general de forma (una forma deja pasar un Set, un Code `return $input.all()` o un NoOp entre el
// modelo y el envío): es una LISTA CERRADA POR ARCHIVO con huella sha256, solo las dos venta mínima de Q'Taco, más una forma necesaria. Su salida SÍ alcanza un envío tras pasar por código; que ese
// código no copie prosa lo prueba «NIEGA_IA en venta-minima: el texto fijo de identidad».
describe('M5: el modelo sin salida al cliente (lista cerrada por archivo)', () => {
  const nodo = (name: string, type: string, parameters: Record<string, unknown> = {}) => ({ name, type, parameters });
  const MODELO = nodo('Extraer', 'n8n-nodes-base.httpRequest', { url: 'https://generativelanguage.googleapis.com/v1beta/models/x:generateContent', jsonBody: '={{ JSON.stringify($json.cuerpoExtraccion) }}' });
  const URL_ENVIO = '=https://graph.facebook.com/v26.0/{{ $json.phoneNumberId }}/messages';
  const ENVIO = nodo('Enviar a WhatsApp', 'n8n-nodes-base.httpRequest', { url: URL_ENVIO, jsonBody: '={{ JSON.stringify($json.payload) }}' });
  const CODE = nodo('Plan del turno', 'n8n-nodes-base.code', { jsCode: 'return [];' });
  const arma = (nodes: unknown[], conexiones: [string, string][]): Flujo => ({
    name: 'x', nodes, connections: Object.fromEntries(conexiones.map(([a, b]) => [a, { main: [[{ node: b, type: 'main', index: 0 }]] }])),
  }) as unknown as Flujo;
  const VENTA = ['clientes/venta-minima/venta-minima.qtaco.json', 'clientes/venta-minima/venta-minima.qtaco-3727.json'];

  it('las dos venta mínima de Q\'Taco entran por la lista cerrada con su huella y la forma; el recorrido completo SÍ alcanza un envío (por eso no es una regla general)', () => {
    for (const a of VENTA) {
      const f = leerFlujo(a);
      expect(huellaDeFlujo(f), a).toBe(HUELLAS_SIN_SALIDA_AL_CLIENTE[a.split('/').pop()!]!.replace(/-/g, ''));
      expect(formaSinSalidaAlCliente(f), a).toBe(true);
      expect(alcanzaEnvioDesdeModelo(f), a).toBe(true);
      expect(modeloSinSalidaAlCliente(f, a), a).toBe(true);
      expect(fuenteM5(f, DECLARADAS, NORM, FILTRO_DECL, a), a).toBe('modelo-sin-salida');
      // la huella es de ESE contenido: un solo cambio cierra la vía
      expect(modeloSinSalidaAlCliente({ ...f, name: `${f.name}x` } as Flujo, a), a).toBe(false);
    }
  });

  it('NIEGA 1, 2 y 3: modelo → Set, → Code que reenvía todo, o → NoOp, y de ahí a un envío: el recorrido completo lo alcanza y la vía no se concede', () => {
    for (const medio of [
      nodo('Texto', 'n8n-nodes-base.set', { assignments: { assignments: [{ name: 'texto', value: '={{ $json.candidates[0].content.parts[0].text }}', type: 'string' }] } }),
      nodo('Pasar', 'n8n-nodes-base.code', { jsCode: 'return $input.all();' }),
      nodo('Nada', 'n8n-nodes-base.noOp'),
    ]) {
      const f = arma([MODELO, medio, ENVIO], [['Extraer', medio.name], [medio.name, 'Enviar a WhatsApp']]);
      expect(alcanzaEnvioDesdeModelo(f), medio.name).toBe(true);
      expect(modeloSinSalidaAlCliente(f, 'venta-minima.qtaco.json'), medio.name).toBe(false);
      expect(modeloSinSalidaAlCliente(f), medio.name).toBe(false);
    }
    // el recorrido no se pierde con un ciclo ni se alcanza lo que no está aguas abajo
    expect(alcanzaEnvioDesdeModelo(arma([MODELO, CODE, ENVIO], [['Extraer', 'Plan del turno'], ['Plan del turno', 'Extraer']]))).toBe(false);
    expect(alcanzaEnvioDesdeModelo(arma([MODELO, CODE, ENVIO], [['Plan del turno', 'Enviar a WhatsApp']]))).toBe(false);
  });

  it('NIEGA 4: un envío que nombra al modelo en cualquier forma de n8n (`$(\'X\')`, `$("X")`, `$node["X"]`, `$node[\'X\']`, `$node.X`, `$items("X")`) falla la forma', () => {
    for (const ref of ['$(\'Extraer\').first().json.t', '$("Extraer").first().json.t', '$node["Extraer"].json.t', '$node[\'Extraer\'].json.t', '$node.Extraer.json.t', '$items("Extraer")[0].json.t']) {
      const lee = nodo('Enviar a WhatsApp', 'n8n-nodes-base.httpRequest', { url: URL_ENVIO, jsonBody: `={{ JSON.stringify({ text: { body: ${ref} } }) }}` });
      const f = arma([MODELO, CODE, lee], [['Extraer', 'Plan del turno']]);
      expect(envioLeeAlModelo(f), ref).toBe(true);
      expect(formaSinSalidaAlCliente(f), ref).toBe(false);
    }
    expect(formaSinSalidaAlCliente(arma([MODELO, CODE, ENVIO], [['Extraer', 'Plan del turno']]))).toBe(true);
    // conexión directa o un agente
    expect(formaSinSalidaAlCliente(arma([MODELO, ENVIO], [['Extraer', 'Enviar a WhatsApp']]))).toBe(false);
    expect(formaSinSalidaAlCliente(arma([MODELO, CODE, ENVIO, nodo('AI Agent', '@n8n/n8n-nodes-langchain.agent')], []))).toBe(false);
  });

  it('NIEGA 5: `generationConfig` en el `jsonBody` de un nodo HTTP (sin esquema ni revisión), o en un cuerpo sin `responseSchema`, falla la forma', () => {
    const http = nodo('Llamar', 'n8n-nodes-base.httpRequest', { url: 'https://generativelanguage.googleapis.com/v1beta/models/x:generateContent', jsonBody: '={{ JSON.stringify({ contents: [], generationConfig: { maxOutputTokens: 400 } }) }}' });
    expect(formaSinSalidaAlCliente(arma([http, CODE, ENVIO], [['Llamar', 'Plan del turno']]))).toBe(false);
    const sinEsquema = nodo('Plan', 'n8n-nodes-base.code', { jsCode: 'return { generationConfig: { maxOutputTokens: 400 } };' });
    expect(formaSinSalidaAlCliente(arma([MODELO, sinEsquema], []))).toBe(false);
  });

  it('NIEGA 6: un campo del esquema fuera de la lista cerrada (`nota`, `respuesta`, `empatia`…) falla la forma; los permitidos pasan', () => {
    const cuerpo = (props: string) => nodo('Plan', 'n8n-nodes-base.code', { jsCode: `return { generationConfig: { responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { ${props} } } } };` });
    expect(formaSinSalidaAlCliente(arma([MODELO, cuerpo("nombre: { type: 'STRING' }, fecha: { type: 'STRING' }, personas: { type: 'INTEGER' }")], []))).toBe(true);
    for (const malo of ['nota', 'respuesta', 'empatia', 'explicacion', 'comentario']) {
      expect(formaSinSalidaAlCliente(arma([MODELO, cuerpo(`nombre: { type: 'STRING' }, ${malo}: { type: 'STRING' }`)], [])), malo).toBe(false);
    }
  });

  it('captación mínima (su modelo redacta) y un flujo cualquiera con la misma forma no entran; sin archivo en la lista no hay vía', () => {
    const captacion = leerFlujo('experimental/captacion-minima/captacion-minima.novuchat.json');
    expect(modeloSinSalidaAlCliente(captacion, 'captacion-minima.novuchat.json')).toBe(false);
    expect(fuenteM5(captacion, DECLARADAS, NORM, FILTRO_DECL, 'captacion-minima.novuchat.json')).toBe('ninguna');
    expect(modeloSinSalidaAlCliente(leerFlujo(VENTA[0]!))).toBe(false);
  });

  it('hosts por `new URL`: uno engañoso NO cuenta como el legítimo; una url con expresión en el host o ilegible SÍ cuenta; un subdominio legítimo cuenta', () => {
    const h = (url: string, jsonBody = '') => nodo('N', 'n8n-nodes-base.httpRequest', { url, jsonBody });
    for (const falso of ['https://api.openai.com.evil.test/v1', 'https://evil.test/api.openai.com', 'https://evil.test/?u=generativelanguage.googleapis.com', 'https://notapi.anthropic.com.evil.test/x']) {
      expect(esNodoModelo(h(falso) as never), falso).toBe(false);
    }
    for (const bueno of ['https://api.openai.com/v1', 'https://eu.api.anthropic.com/v1', '=https://generativelanguage.googleapis.com/v1beta/models/x:generateContent']) expect(esNodoModelo(h(bueno) as never), bueno).toBe(true);
    for (const expr of ['={{ $json.url }}', '=https://{{ $json.host }}/v1', 'no es una url', 'https://']) expect(esNodoModelo(h(expr) as never), expr).toBe(true);
    expect(hostDeUrl('=https://graph.facebook.com/{{ $json.v }}/{{ $json.id }}/messages')).toBe('graph.facebook.com');
    for (const falso of ['https://graph.facebook.com.evil.test/v26.0/1/messages', 'https://evil.test/graph.facebook.com/v26.0/1/messages', 'https://graph.facebook.com/v26.0/1/otra-cosa']) {
      expect(esNodoDeEnvio(h(falso) as never), falso).toBe(false);
    }
    for (const envio of ['https://graph.facebook.com/v26.0/1/messages', '=https://graph.facebook.com/{{ $json.v }}/{{ $json.id }}/messages', '={{ $json.destino }}', '=https://{{ $json.h }}/x']) expect(esNodoDeEnvio(h(envio) as never), envio).toBe(true);
    // el acuse de lectura no es un envío
    expect(esNodoDeEnvio(h('https://graph.facebook.com/v26.0/1/messages', '{ "status": "read" }') as never)).toBe(false);
    // un modelo en un host engañoso NO alimenta la vía: el flujo con un modelo así no tiene a ese nodo como modelo
    const engano = nodo('Falso', 'n8n-nodes-base.httpRequest', { url: 'https://api.openai.com.evil.test/v1' });
    expect(alcanzaEnvioDesdeModelo(arma([engano, ENVIO], [['Falso', 'Enviar a WhatsApp']]))).toBe(false);
  });

  it('una copia propia DISTINTA de la red no se rescata aunque el modelo no tenga salida', () => {
    const f = arma([MODELO, CODE, ENVIO], [['Extraer', 'Plan del turno']]);
    (f.nodes[1] as { parameters: Record<string, unknown> }).parameters['jsCode'] = 'const X_NIEGA_IA = /\\bhumano\\b/i; if (X_NIEGA_IA.test(t)) return [];';
    expect(fuenteM5(f, DECLARADAS, NORM, FILTRO_DECL, 'venta-minima.qtaco.json')).toBe('otra');
  });
});
