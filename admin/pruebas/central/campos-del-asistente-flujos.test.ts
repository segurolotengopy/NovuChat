/**
 * CAMPOS DEL ASISTENTE × FLUJOS — la prueba de huellas. El manifiesto
 * `CAMPOS_POR_VARIANTE` (functions/src/central/campos-del-asistente.ts) dice qué campo de
 * Configuración usa cada variante del asistente; AQUÍ se ata al código de `Flujos/`, que es la verdad:
 *
 *   (a) campo declarado «usa»  =>  alguna fuente de la variante tiene su huella;
 *   (b) huella presente y campo NO declarado  =>  falla, salvo `EXCEPCIONES` (lista cerrada, con motivo);
 *   (c) cada `config-del-negocio.js` bajo `Flujos/src` está en una variante o en `NO_CUBIERTOS`;
 *   (d) toda lectura propia de un cliente («Traer configuraci…») que no está en las fuentes figura en
 *       `docs/arquitectura/campos-del-asistente-propios.json`.
 *
 * Las rutas de `Flujos/clientes/...` viven SOLO aquí y en ese JSON (nunca un nombre de cliente en el
 * código común). Solo lee archivos: sin emulador ni red. `fronteras.test.ts` mira los `import`, no esto.
 * `campanaRespuestaDirecta` y `duracionServicio` son conducta, no una lectura: no tienen huella y los
 * vigila la revisión (ver el .md).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CAMPOS_CON_INTERRUPTOR, CAMPOS_DEL_GUION, CAMPOS_POR_VARIANTE, IDS_CAMPOS, IDS_VARIANTES,
} from '../../functions/src/central/campos-del-asistente';
import type { IdCampo, IdVariante } from '../../functions/src/central/campos-del-asistente';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const FLUJOS = join(RAIZ, 'Flujos');

/** Las fuentes de cada variante: archivos o carpetas (`/**` al final = todos los .js debajo), desde `Flujos/`. */
export const FUENTES_POR_VARIANTE: Record<IdVariante, readonly string[]> = {
  'reservas-con-agente': ['src/core/config-del-negocio.js'],
  'venta-con-agente': ['src/core/venta/config-del-negocio.js'],
  'venta-con-agente-guion-propio': ['src/core/venta/config-del-negocio.js'],
  'agenda-minima': ['src/core/sin-agente/agenda/config-del-negocio.js', 'clientes/agenda-minima/src/**'],
  'venta-minima': ['src/core/sin-agente/venta-minima/config-del-negocio.js', 'clientes/venta-minima/src/**'],
  'venta-digital': ['src/core/sin-agente/venta-digital/config-del-negocio.js', 'src/modulos/venta-digital/**'],
  'chat-captacion': ['src/core/sin-agente/chat/config-del-negocio.js', 'clientes/novuchat/src/**'],
  'solo-redireccion': ['clientes/qtaco-redireccion/src/**'],
};

/**
 * El flujo ARMADO representativo de cada variante (JSON versionado): su código final por nodo Code incluye
 * lo que el armador trae de `src/core` y `src/modulos` (pedidos, catalogo-web, cobros, crm…), que las
 * fuentes de arriba no alcanzan. Se lee el `jsCode` de cada nodo. Rutas desde `Flujos/`; solo aquí.
 */
export const FLUJO_ARMADO_POR_VARIANTE: Record<IdVariante, string> = {
  'reservas-con-agente': 'clientes/demo-a/demo-a-agendamiento.json',
  'venta-con-agente': 'clientes/demo-b/demo-b-venta-cobro.json',
  'venta-con-agente-guion-propio': 'clientes/ceami-demo/ceami-demo.json',
  'agenda-minima': 'clientes/agenda-minima/agenda-minima.v0.json',
  'venta-minima': 'clientes/venta-minima/venta-minima.qtaco-3727.json',
  'venta-digital': 'clientes/walisuma/walisuma.json',
  'chat-captacion': 'clientes/novuchat/chat-novuchat.novuchat.json',
  'solo-redireccion': 'clientes/qtaco-redireccion/qtaco-redireccion.qtaco.json',
};

/** `config-del-negocio.js` que ninguna variante cubre, congelados. Uno nuevo y sin declarar falla. */
export const NO_CUBIERTOS: readonly string[] = ['src/core/captacion/config-del-negocio.js'];

/** Conducta, no lectura: sin huella, declarados a mano. */
const SIN_HUELLA: ReadonlySet<IdCampo> = new Set<IdCampo>(['campanaRespuestaDirecta', 'duracionServicio']);

const DN = String.raw`(?:\bdn|datosDelNegocio)`;
const OP = String.raw`(?:\bop|operacion)`;
const dn = (k: string) => new RegExp(`${DN}\\.${k}\\b`);
const op = (k: string) => new RegExp(`${OP}\\.${k}\\b`);
const voz = (k: string) => new RegExp(String.raw`(?:\bvoz|\{\}\))\.${k}\b`);

export const HUELLAS: Partial<Record<IdCampo, RegExp>> = {
  nombreNegocio: dn('nombreNegocio'), descripcion: dn('descripcion'), direccion: dn('direccion'),
  direccionMaps: dn('direccionMaps'), politicaCancelacion: dn('politicaCancelacion'),
  instruccionesExtra: dn('instruccionesExtra'), mensajeCierre: dn('mensajeCierre'),
  mensajeErrorTemporal: dn('mensajeErrorTemporal'), mensajeReservaNoConfirmada: dn('mensajeReservaNoConfirmada'),
  mensajeComercioSuspendido: dn('mensajeComercioSuspendido'),
  numeroRecepcion: op('numeroRecepcion'), calendarioId: op('calendarioId'), horario: op('horarioAtencion'),
  nombreAsistente: voz('nombreAsistente'), tratamiento: new RegExp(String.raw`(?:\bvoz|\{\}\))\.(?:tratamiento|tratamientoClave)\b`),
  estiloEmojis: new RegExp(String.raw`(?:\bvoz|\{\}\))\.(?:emojis|nivelEmojis)\b`),
  catalogoWeb: /(?:\br|\bcuerpo)\.catalogoWeb\b|\(r\.catalogoWeb/,
  costoDelivery: /\bventa\.costoDelivery\b/, recargoFlota: /\bventa\.recargoFlota\b/,
  sena: /\b(?:r|cuerpo)\.sena\b/, catalogo: /\b(?:r|cuerpo)\.catalogo\b/,
  nombreQuienAtiende: /\bvoz\)?\.quienAtiende\b/,
};

/** Huella presente y campo no declarado, aceptado a propósito. Lista cerrada, con motivo. */
export const EXCEPCIONES: readonly { variante: IdVariante; campo: IdCampo; motivo: string }[] = [
  ...CAMPOS_DEL_GUION.map((campo) => ({
    variante: 'venta-con-agente-guion-propio' as IdVariante, campo,
    motivo: 'el código lo lee, pero el guion de «Config base» le gana (trato, emojis) o se pierde entero si se escribe (Indicaciones)',
  })),
  ...(['reservas-con-agente', 'agenda-minima', 'venta-minima', 'venta-digital'] as IdVariante[]).map((variante) => ({
    variante, campo: 'mensajeComercioSuspendido' as IdCampo,
    motivo: 'solo viaja en la respuesta 200; con el comercio suspendido el servidor responde 409 con su propio texto (ingesta.ts:1911-1917)',
  })),
];

export interface EntradaComprobador {
  readonly campos: Record<IdVariante, readonly IdCampo[]>;
  /** El texto de cada fuente, por variante. */
  readonly fuentes: Record<IdVariante, readonly string[]>;
  readonly huellas: Partial<Record<IdCampo, RegExp>>;
  readonly excepciones: readonly { variante: IdVariante; campo: IdCampo }[];
}

/** El comprobador, puro: devuelve los problemas (vacío = en orden). */
export function comprobarHuellas(e: EntradaComprobador): string[] {
  const problemas: string[] = [];
  for (const v of IDS_VARIANTES) {
    const textos = e.fuentes[v] ?? [];
    for (const c of IDS_CAMPOS) {
      const h = e.huellas[c];
      if (!h || SIN_HUELLA.has(c)) continue;
      const lee = textos.some((t) => h.test(t));
      const declara = e.campos[v].includes(c);
      if (declara && !lee) problemas.push(`${v}: declara «${c}» pero ninguna fuente lo lee`);
      if (!declara && lee && !e.excepciones.some((x) => x.variante === v && x.campo === c)) {
        problemas.push(`${v}: el código lee «${c}» y el manifiesto no lo declara`);
      }
    }
  }
  return problemas;
}

// --- Lectura del disco ---------------------------------------------------------------------------
function js(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? js(p) : /\.(?:js|mjs)$/.test(n) ? [p] : [];
  });
}
function archivos(fuente: string): string[] {
  return fuente.endsWith('/**') ? js(join(FLUJOS, fuente.slice(0, -3))) : [join(FLUJOS, fuente)];
}
const texto = (p: string) => readFileSync(p, 'utf8');
/** El código de todos los nodos Code de un flujo armado. */
export function codigoDeFlujo(json: string): string[] {
  const nodos = (JSON.parse(json) as { nodes?: { parameters?: { jsCode?: unknown } }[] }).nodes ?? [];
  return nodos.map((n) => n.parameters?.jsCode).filter((c): c is string => typeof c === 'string');
}
/** Un guion que decide cómo se habla: el trato («trata de tú/usted/vos», «tutea») o los emojis. */
const FIJA_LA_VOZ = /\btrat[ae] (?:siempre )?de [«"]?(?:tú|usted|vos)|\btute[ae]|\bemojis?\b/i;
/** El guion escrito en el armado: `instruccionesExtra` de «Config base» (cadena vacía si no hay). */
export function guionDeFlujo(json: string): string {
  type Nodo = { name?: string; parameters?: { assignments?: { assignments?: { name?: string; value?: unknown }[] } } };
  const base = ((JSON.parse(json) as { nodes?: Nodo[] }).nodes ?? []).find((n) => n.name === 'Config base');
  const v = base?.parameters?.assignments?.assignments?.find((a) => a.name === 'instruccionesExtra')?.value;
  return typeof v === 'string' ? v.trim() : '';
}
/** Los datos de la consola que el guion y el menú no pueden traer escritos: campo del manifiesto → clave de «Config base». */
const DATO_DE_LA_CONSOLA: readonly (readonly [IdCampo, string])[] = [['nombreNegocio', 'nombreNegocio'], ['direccion', 'direccion'], ['horario', 'horarioAtencion']];
/** Hallazgos de un flujo armado: cada dato de la consola (declarado por la variante y de 6 o más caracteres) que aparece literal en `instruccionesExtra` o en `menu`. */
export function datosFijosEnElGuion(json: string, declarados: readonly IdCampo[]): string[] {
  type Nodo = { name?: string; parameters?: { assignments?: { assignments?: { name?: string; value?: unknown }[] } } };
  const base = ((JSON.parse(json) as { nodes?: Nodo[] }).nodes ?? []).find((n) => n.name === 'Config base');
  const lista = base?.parameters?.assignments?.assignments ?? [];
  const valor = (k: string): string => { const v = lista.find((a) => a.name === k)?.value; return typeof v === 'string' ? v : v === undefined || v === null ? '' : JSON.stringify(v); };
  const hallazgos: string[] = [];
  for (const [campo, clave] of DATO_DE_LA_CONSOLA) {
    const dato = valor(clave).trim().toLowerCase();
    if (!declarados.includes(campo) || dato.length < 6) continue;
    for (const donde of ['instruccionesExtra', 'menu']) if (valor(donde).toLowerCase().includes(dato)) hallazgos.push(`${clave} escrito fijo en ${donde}`);
  }
  return hallazgos;
}
const textosDe = (v: IdVariante) => [
  ...FUENTES_POR_VARIANTE[v].flatMap(archivos).map(texto),
  ...codigoDeFlujo(texto(join(FLUJOS, FLUJO_ARMADO_POR_VARIANTE[v]))),
];

describe('campos del asistente × código de Flujos (huellas)', () => {
  it('el manifiesto coincide con el código de cada variante', () => {
    const fuentes = Object.fromEntries(IDS_VARIANTES.map((v) => [v, textosDe(v)])) as Record<IdVariante, string[]>;
    expect(comprobarHuellas({ campos: CAMPOS_POR_VARIANTE, fuentes, huellas: HUELLAS, excepciones: EXCEPCIONES })).toEqual([]);
  });

  it('un guion de «Config base» que fija trato o emojis obliga a no ofrecer los campos del guion', () => {
    for (const v of IDS_VARIANTES) {
      const fija = FIJA_LA_VOZ.test(guionDeFlujo(texto(join(FLUJOS, FLUJO_ARMADO_POR_VARIANTE[v]))));
      const ofrecidos = CAMPOS_DEL_GUION.filter((c) => CAMPOS_POR_VARIANTE[v].includes(c));
      if (fija) expect(ofrecidos, `${v}: su guion fija la voz`).toEqual([]);
      if (v === 'venta-con-agente-guion-propio') expect(fija, 'el flujo de referencia ya no fija la voz').toBe(true);
    }
  });
  it('el detector del guion: reconoce una voz fija y deja pasar indicaciones sin voz', () => {
    for (const g of ['trata de «tú» a la familia', 'Trata siempre de usted', 'tutea al cliente', 'emojis con moderación']) expect(FIJA_LA_VOZ.test(g), g).toBe(true);
    for (const g of ['', 'PAGOS: en el local, con QR.', 'Se trata de una consulta corta']) expect(FIJA_LA_VOZ.test(g), g).toBe(false);
  });

  it('toda variante tiene fuentes y flujo armado que existen y traen código', () => {
    for (const v of IDS_VARIANTES) {
      expect(codigoDeFlujo(texto(join(FLUJOS, FLUJO_ARMADO_POR_VARIANTE[v]))).length, v).toBeGreaterThan(0);
      const ar = FUENTES_POR_VARIANTE[v].flatMap(archivos);
      expect(ar.length, v).toBeGreaterThan(0);
      for (const a of ar) expect(existsSync(a), a).toBe(true);
    }
  });

  it('lista cerrada: todo config-del-negocio.js está en una variante o en NO_CUBIERTOS', () => {
    const conocidos = new Set([
      ...Object.values(FUENTES_POR_VARIANTE).flat().filter((f) => !f.endsWith('/**')), ...NO_CUBIERTOS,
    ]);
    const hallados = js(join(FLUJOS, 'src')).filter((p) => p.endsWith('/config-del-negocio.js')).map((p) => relative(FLUJOS, p));
    expect(hallados.filter((h) => !conocidos.has(h))).toEqual([]);
    for (const n of NO_CUBIERTOS) expect(existsSync(join(FLUJOS, n)), n).toBe(true);
  });

  it('lecturas propias: todo cliente que lee «Traer configuraci…» fuera de las fuentes está declarado', () => {
    const propios = JSON.parse(texto(join(RAIZ, 'docs', 'arquitectura', 'campos-del-asistente-propios.json'))) as Record<string, string>;
    const enFuentes = new Set(Object.values(FUENTES_POR_VARIANTE).flatMap((fs) => fs.flatMap(archivos)));
    const clientes = join(FLUJOS, 'clientes');
    const lecturas = readdirSync(clientes)
      .flatMap((c) => js(join(clientes, c, 'src')))
      .filter((p) => !enFuentes.has(p) && texto(p).includes('Traer configuraci'))
      .map((p) => relative(clientes, p).replace(/\/src\//, '/'));
    expect(lecturas.filter((l) => !(l in propios))).toEqual([]);
    for (const k of Object.keys(propios)) {
      expect(lecturas, `declarada sin leer: ${k}`).toContain(k);
      expect(propios[k].length, k).toBeGreaterThan(10);
    }
  });

  // Un dato de la consola no se escribe fijo en el guion ni en el menú (22/12/2026): CEAMI tenía el nombre, la dirección y el horario escritos
  // en `instruccionesExtra` y en el menú, así que cambiarlos en la consola no cambiaba lo que decía el asistente. El guion usa las marcas
  // {NEGOCIO}, {DIRECCION} y {HORARIO}. La prueba lee de «Config base» del flujo armado el valor de cada dato y falla si aparece literal
  // (sin distinguir mayúsculas) en `instruccionesExtra` o en `menu`. Solo cuenta si la variante declara el campo y el valor tiene 6 o más caracteres.
  // EXCEPCIÓN DECLARADA, lista cerrada de una sola entrada: la dirección de Bellido en su guion (`agenda-minima`) está escrita fija desde antes de este cambio (defecto anterior, no de esta rama).
  // No es un permiso: vence cuando se corrige (si la entrada ya no falla, la prueba obliga a quitarla).
  const EXCEPCIONES_DATO_FIJO: readonly { variante: IdVariante; campo: string; porque: string; dueno: string; fecha: string }[] = [
    { variante: 'agenda-minima', campo: 'direccion escrito fijo en instruccionesExtra', porque: 'La dirección de Bellido está escrita fija en su guion (instruccionesExtra), defecto anterior a este cambio: se corrige en la tanda de Bellido, pasándola a la marca {DIRECCION}', dueno: 'Sesión Principal', fecha: '2026-12-22' },
  ];
  /** Problemas de la comparación: hallazgos sin excepción, y excepciones que ya no fallan (la lista solo puede achicarse). */
  const problemasDeDatoFijo = (hallazgosPorVariante: Partial<Record<IdVariante, string[]>>, excepciones: typeof EXCEPCIONES_DATO_FIJO): string[] => {
    const problemas: string[] = [];
    for (const [v, lista] of Object.entries(hallazgosPorVariante) as [IdVariante, string[]][]) {
      for (const h of lista) if (!excepciones.some((e) => e.variante === v && e.campo === h)) problemas.push(`${v}: ${h}`);
    }
    for (const e of excepciones) if (!(hallazgosPorVariante[e.variante] ?? []).includes(e.campo)) problemas.push(`excepción de adorno (ya no falla, quítela): ${e.variante}: ${e.campo}`);
    return problemas;
  };
  it('un dato de la consola no está escrito fijo en el guion ni en el menú (salvo la excepción declarada de Bellido)', () => {
    const hallazgos: Partial<Record<IdVariante, string[]>> = {};
    for (const v of IDS_VARIANTES) hallazgos[v] = datosFijosEnElGuion(texto(join(FLUJOS, FLUJO_ARMADO_POR_VARIANTE[v])), CAMPOS_POR_VARIANTE[v]);
    expect(problemasDeDatoFijo(hallazgos, EXCEPCIONES_DATO_FIJO)).toEqual([]);
  });
  it('la lista de excepciones es cerrada: exactamente una entrada, con dueño y fecha', () => {
    expect(EXCEPCIONES_DATO_FIJO).toHaveLength(1);
    const [e] = EXCEPCIONES_DATO_FIJO;
    expect(e).toMatchObject({ variante: 'agenda-minima', campo: 'direccion escrito fijo en instruccionesExtra', dueno: 'Sesión Principal', fecha: '2026-12-22' });
    expect(e!.porque).toMatch(/tanda de Bellido/);
  });
  it('NEGATIVA: una excepción que ya no falla hace fallar la prueba (no puede quedar de adorno)', () => {
    expect(problemasDeDatoFijo({ 'agenda-minima': [] }, EXCEPCIONES_DATO_FIJO)).toEqual(['excepción de adorno (ya no falla, quítela): agenda-minima: direccion escrito fijo en instruccionesExtra']);
    expect(problemasDeDatoFijo({ 'agenda-minima': ['direccion escrito fijo en instruccionesExtra'] }, EXCEPCIONES_DATO_FIJO)).toEqual([]);
  });
  it('NEGATIVA: cualquier otra variante o campo con un literal fijo falla, aunque la excepción de Bellido exista', () => {
    const e = 'direccion escrito fijo en instruccionesExtra';
    const otra = IDS_VARIANTES.find((v) => v !== 'agenda-minima')!;
    expect(problemasDeDatoFijo({ 'agenda-minima': [e], [otra]: [e] }, EXCEPCIONES_DATO_FIJO)).toEqual([`${otra}: ${e}`]);
    expect(problemasDeDatoFijo({ 'agenda-minima': [e, 'nombreNegocio escrito fijo en instruccionesExtra'] }, EXCEPCIONES_DATO_FIJO)).toEqual(['agenda-minima: nombreNegocio escrito fijo en instruccionesExtra']);
    expect(problemasDeDatoFijo({ 'agenda-minima': [e, 'direccion escrito fijo en menu'] }, EXCEPCIONES_DATO_FIJO)).toEqual(['agenda-minima: direccion escrito fijo en menu']);
  });
  it('NEGATIVA: el comprobador del dato fijo detecta el nombre, la dirección y el horario escritos en el guion o en el menú', () => {
    const asignar = (o: Record<string, unknown>) => JSON.stringify({ nodes: [{ name: 'Config base', parameters: { assignments: { assignments: Object.entries(o).map(([name, value]) => ({ name, value })) } } }] });
    const datos = { nombreNegocio: 'Jardín Ejemplo', direccion: 'Calle Falsa 123, La Paz', horarioAtencion: 'lunes a viernes de 09:00 a 17:00' };
    const todos: IdCampo[] = ['nombreNegocio', 'direccion', 'horario'];
    // Con marcas: sin hallazgos.
    expect(datosFijosEnElGuion(asignar({ ...datos, instruccionesExtra: 'Somos {NEGOCIO} en {DIRECCION}, {HORARIO}.', menu: JSON.stringify({ saludo: 'Hola, {NEGOCIO}' }) }), todos)).toEqual([]);
    // Escritos fijos (el nombre en otra capitalización, y el menú como texto JSON): fallan.
    const mal = datosFijosEnElGuion(asignar({ ...datos, instruccionesExtra: 'Eres el asistente de JARDÍN EJEMPLO.', menu: JSON.stringify({ saludo: 'Estamos en Calle Falsa 123, La Paz', filas: [{ texto: 'Atención: lunes a viernes de 09:00 a 17:00' }] }) }), todos);
    expect(mal).toEqual([
      'nombreNegocio escrito fijo en instruccionesExtra',
      'direccion escrito fijo en menu',
      'horarioAtencion escrito fijo en menu',
    ]);
    // Si la variante no declara el campo, no cuenta; un valor de menos de 6 caracteres tampoco.
    expect(datosFijosEnElGuion(asignar({ ...datos, instruccionesExtra: 'Eres el asistente de JARDÍN EJEMPLO.' }), ['direccion'])).toEqual([]);
    expect(datosFijosEnElGuion(asignar({ nombreNegocio: 'Casa', instruccionesExtra: 'Casa Casa' }), todos)).toEqual([]);
  });

  // --- Negativas del comprobador: lo que debe fallar, falla. ---------------------------------------
  const base: EntradaComprobador = {
    campos: { ...CAMPOS_POR_VARIANTE, 'solo-redireccion': [] },
    fuentes: Object.fromEntries(IDS_VARIANTES.map((v) => [v, ['']])) as Record<IdVariante, string[]>,
    huellas: HUELLAS, excepciones: [],
  };
  it('NEGATIVA: un manifiesto falso (declara «usa» sin huella) falla', () => {
    const campos = { ...base.campos, 'solo-redireccion': ['direccion'] as IdCampo[] };
    const p = comprobarHuellas({ ...base, campos, fuentes: { ...base.fuentes, 'solo-redireccion': ['const x = 1;'] } });
    expect(p).toContain('solo-redireccion: declara «direccion» pero ninguna fuente lo lee');
  });
  it('NEGATIVA: una fuente falsa (huella sin declarar) falla; con excepción, pasa', () => {
    const fuentes = { ...base.fuentes, 'solo-redireccion': ['const a = dn.direccion;'] };
    const campos = { ...base.campos, 'solo-redireccion': [] as IdCampo[] };
    const entrada = { ...base, campos: Object.fromEntries(IDS_VARIANTES.map((v) => [v, v === 'solo-redireccion' ? [] : base.campos[v]])) as Record<IdVariante, IdCampo[]>, fuentes };
    expect(comprobarHuellas({ ...entrada, campos: { ...entrada.campos, ...campos } }))
      .toContain('solo-redireccion: el código lee «direccion» y el manifiesto no lo declara');
    expect(comprobarHuellas({ ...entrada, excepciones: [{ variante: 'solo-redireccion', campo: 'direccion' }] })
      .filter((x) => x.startsWith('solo-redireccion'))).toEqual([]);
  });
});

describe('campos con interruptor: la huella está en la pieza que lee `datosDeConsola`', () => {
  /** La clave del bloque del servidor para cada campo. */
  const EN_EL_BLOQUE: Partial<Record<IdCampo, string>> = { estiloEmojis: 'emojis' };
  const pieza = readFileSync(join(FLUJOS, 'src/core/datos/datos-de-consola.js'), 'utf8');

  it('cada campo declarado se lee, y la variante llama a la pieza', () => {
    for (const [variante, campos] of Object.entries(CAMPOS_CON_INTERRUPTOR)) {
      for (const c of campos) expect(pieza, c).toMatch(new RegExp(`consola\\.${EN_EL_BLOQUE[c] ?? c}\\b`));
      const fuentes = FUENTES_POR_VARIANTE[variante as IdVariante].flatMap(archivos).map(texto);
      expect(fuentes.some((t) => /datosDeConsola\(base, cuerpo\.datosDeConsola\)/.test(t)), variante).toBe(true);
    }
  });

  it('NEGADO: ningún campo con interruptor está ya declarado sin él', () => {
    for (const [variante, campos] of Object.entries(CAMPOS_CON_INTERRUPTOR)) {
      for (const c of campos) expect(CAMPOS_POR_VARIANTE[variante as IdVariante]).not.toContain(c);
    }
  });
});
