/**
 * Etapa 2 de la migración de Walisuma (meta cerrada en `docs/arquitectura/modulos/venta-digital.md`, «2: datos del comercio»): los datos del comercio viven en
 * `admin/scripts/datos/walisuma/config-base.json`, los lee el lector común B0 y el código los toma de «Config base» al correr; ningún bloque de texto fijo queda como constante en `src/`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Flujo, J } from '../../lib/flujo';
import { leerDatosDelTenant } from '../../../../Flujos/src/core/datos/datos-del-tenant.mjs';
import vm from 'node:vm';
import { leerFuentes } from '../../core/fuente-vm';
import { configBaseDeLosDatos } from './datos-del-comercio';
import { CARPETA, PRODUCCION } from './mundo';

const RAIZ_DATOS = join(CARPETA, '../../../admin/scripts/datos');
const FUENTE_MANIFIESTO = readFileSync(join(CARPETA, 'construir.mjs'), 'utf8');
const CLAVES = (/datosDelTenant: \[([^\]]*)\]/.exec(FUENTE_MANIFIESTO)?.[1] ?? '').split(',').map((c) => c.trim().replace(/^'|'$/g, '')).filter(Boolean);
const DATOS = leerDatosDelTenant({ tenant: 'walisuma', claves: CLAVES, raizDatos: RAIZ_DATOS }) as Record<string, unknown>;

// Desde la Etapa 6 (02/12/2026) la ficha, los datos y el motor del turno viven en core y en el módulo `venta-digital`: se leen junto con `src/` (el código que lee un dato del comercio sigue siendo el mismo, solo cambió de casa).
const ARCHIVOS_DE_LA_ETAPA_6 = ['../../src/core/sin-agente/ficha-venta.js', '../../src/modulos/venta-digital/ficha.js', '../../src/modulos/venta-digital/motor.js', '../../src/modulos/venta-digital/texto-de-venta.js', '../../src/modulos/venta-digital/piezas-de-venta.js'].map((f) => join(CARPETA, f));
// Desde la Etapa 7b (05/12/2026) los tres nodos también son del módulo (`venta-digital/nodos/`) y `Flujos/clientes/walisuma/src` ya no existe.
const NODOS_DEL_MODULO = ['armar-avisos.js', 'armar-mensajes.js', 'decidir-turno.js'].map((f) => join(CARPETA, '../../src/modulos/venta-digital/nodos', f));
const SRC = [...NODOS_DEL_MODULO, ...ARCHIVOS_DE_LA_ETAPA_6].map((f) => readFileSync(f, 'utf8')).join('\n');
/** El código de `src/` sin los comentarios (de línea completa o al final de una línea): lo que se ejecuta. Un `//` dentro de una cadena (`https://`) no cuenta: va pegado a un `:`. */
const sinComentarios = (c: string): string => c.split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '$1')).join('\n');
/**
 * Etapa 5 (02/12/2026): las piezas del pedido y del cobro subieron a los módulos Pedidos y Cobros. Reciben las frases, los textos y las intros del comercio como funciones (`d.frase`, `o.frase`, `d.textoFijo`, `d.intro`):
 * su uso se cuenta igual que el de `src/` (se leen como si dijeran `vdFrase`, `vdTextoFijo` y `vdIntro`), para que ninguna clave de los datos quede sin uso y ninguna lectura sin su dato.
 */
const MODULOS_DE_LA_ETAPA_5 = ['../../src/modulos/pedidos/tiendas.js', '../../src/modulos/pedidos/entrega.js', '../../src/modulos/pedidos/envio.js', '../../src/modulos/pedidos/factura.js', '../../src/modulos/pedidos/pedido-de-venta.js', '../../src/modulos/pedidos/aviso-del-pedido.js', '../../src/modulos/cobros/panel-de-cobro-y-comprobante.js'];
const CODIGO_DE_MODULOS = MODULOS_DE_LA_ETAPA_5.map((r) => sinComentarios(readFileSync(join(CARPETA, r), 'utf8'))).join('\n').replace(/\b[do]\.frase\(/g, 'vdFrase(').replace(/\bd\.textoFijo\(/g, 'vdTextoFijo(').replace(/\bd\.intro\(/g, 'vdIntro(');
const CONGELADO = JSON.parse(readFileSync(new URL('../../fixtures/walisuma.main-congelado-2026-11-29.json', import.meta.url), 'utf8')) as Flujo;
const CODIGO_CONGELADO = CONGELADO.nodes.map((n) => String((n.parameters as J)['jsCode'] ?? '')).join('\n');

/** Todos los textos del dato, de al menos 25 caracteres, en la forma en que se escribirían en el código (el salto de línea, como `\n`). */
function textosDe(v: unknown): string[] {
  if (typeof v === 'string') return v.length >= 25 ? [v.slice(0, 40).split('\n')[0] as string] : [];
  if (Array.isArray(v)) return v.flatMap(textosDe);
  if (v !== null && typeof v === 'object') return Object.values(v as J).flatMap(textosDe);
  return [];
}
// Las plantillas con marcadores (`frases`, Etapa 3b) se prueban aparte, por trozos literales: sus huecos no existen como texto en el código.
// Lo que se agregó DESPUÉS de mover los textos del código (fotos de campaña, 03/12/2026) no existe en el código de ANTES: la tabla `escenasDeCampana` y los tres textos nuevos (`pieza_unica` en intros y avisos, `empaqueRegalo`); y, de la foto exacta (07/12/2026), el texto `imagenAlCatalogo`. Su prueba es `fotos-de-campana.test.ts` y `foto-exacta.test.ts`.
const NUEVOS_DE_CAMPANA = new Set<string>([(DATOS['derivacionIntros'] as J)['pieza_unica'], (DATOS['motivosAviso'] as J)['pieza_unica'], (DATOS['textos'] as J)['empaqueRegalo'], (DATOS['textos'] as J)['imagenAlCatalogo']].map((t) => textosDe(t)[0] ?? ''));
// Walisuma tanda 2 (19/12/2026): textos NUEVOS que nunca estuvieron en el código congelado (`textos.piezasDestacadas`, P1; `derivacionIntros.envio_exterior` y `motivosAviso.envio_exterior`, P7) y los datos `piezasDestacadas` y `envioExterior`; sus pruebas son `tanda2-p1-destacadas.test.ts` y `tanda2-p7-eeuu.test.ts`.
const NUEVOS_DE_TANDA2 = new Set<string>([(DATOS['textos'] as J)['piezasDestacadas'], (DATOS['derivacionIntros'] as J)['envio_exterior'], (DATOS['motivosAviso'] as J)['envio_exterior']].map((t) => textosDe(t)[0] ?? ''));
// Walisuma, bloque de voz de Silvana (20/12/2026, commit 42cf4bcd): el bloque «CONSULTAS FUERA DEL CATÁLOGO Y PRECISIÓN» (su título y sus 4 reglas) y la regla «Solo vendes lo que figura en el CATÁLOGO…», reescrita para remitir a ese bloque, son
// texto NUEVO de `promptVoz`: nunca estuvieron en el código congelado. Su prueba de conducta es `voz.test.ts` y la batería de Haiku (`haiku-*`).
// Walisuma, PR #1395 ronda 2 (21/12/2026): `redaccion.existencias` (la respuesta en positivo a «¿cuántas quedan?» y sus expresiones) es un dato NUEVO que nunca estuvo en el código congelado; su prueba es `r2-stock-y-rescate.test.ts`.
// Walisuma tanda 5 (21/12/2026): `textos.pidaComprobante` (D10, texto de «Ya pagué», autorizado por Andres) es NUEVO: nunca estuvo en el código congelado; su prueba es `tanda5-pase-real.test.ts` (P6).
const NUEVOS_DE_TANDA5 = new Set<string>(textosDe((DATOS['textos'] as J)['pidaComprobante']));
// 30/12/2026: `motivosAviso.cantidad` (la cantidad recortada) es NUEVO; su prueba es `cantidad-recortada.test.ts`.
const NUEVOS_DE_CANTIDAD = new Set<string>(textosDe((DATOS['motivosAviso'] as J)['cantidad']));
const NUEVOS_DE_R2 = new Set<string>(textosDe((DATOS['redaccion'] as J)['existencias']));
const LINEAS_DE_VOZ = DATOS['promptVoz'] as string[];
const iBloque = LINEAS_DE_VOZ.findIndex((l) => l.startsWith('CONSULTAS FUERA DEL CATÁLOGO Y PRECISIÓN'));
const NUEVOS_DE_LA_VOZ = new Set<string>((iBloque >= 0 ? LINEAS_DE_VOZ.slice(iBloque, iBloque + 5) : []).map((l) => textosDe(l)[0] ?? ''));
// `vozDeConsola` (26/12/2026): las frases de voz por valor de Configuración; datos NUEVOS que nunca estuvieron en el código congelado; su prueba es `datos-de-consola-flujo.test.ts`.
const TEXTOS = textosDe(Object.fromEntries(Object.entries(DATOS).filter(([k]) => k !== 'vozDeConsola' && k !== 'frases' && k !== 'escenasDeCampana' && k !== 'piezasDestacadas' && k !== 'envioExterior'))).filter((t) => !NUEVOS_DE_CAMPANA.has(t) && !NUEVOS_DE_TANDA2.has(t) && !NUEVOS_DE_LA_VOZ.has(t) && !NUEVOS_DE_R2.has(t) && !NUEVOS_DE_TANDA5.has(t) && !NUEVOS_DE_CANTIDAD.has(t));
/** Cómo se ve un texto dentro de un literal de comillas simples del código: barra invertida y comilla simple, escapadas. Solo se usa para BUSCAR. */
const comoLiteralSimple = (t: string): string => t.replace(/[\\']/g, (m) => `\\${m}`);

describe('Etapa 2 · los datos del comercio de Walisuma', () => {
  it('el manifiesto declara las claves y el archivo trae exactamente esas (el lector común las valida: sin teléfonos, sin marcadores, sin claves reservadas)', () => {
    expect(CLAVES).toHaveLength(25);
    expect(Object.keys(DATOS)).toEqual(CLAVES);
  });
  it('«Config base» de los dos flujos lleva cada clave, como texto JSON del dato', () => {
    for (const c of CLAVES) {
      const a = (((PRODUCCION.nodes.find((n) => n.name === 'Config base')!.parameters as J)['assignments'] as J)['assignments'] as { id: string; name: string; value: string }[]).find((x) => x.name === c);
      // Un booleano (el interruptor `fichaDelAnuncio`) viaja como booleano; el resto, como texto JSON del dato.
      expect(a?.value, c).toBe(typeof DATOS[c] === 'boolean' ? DATOS[c] : JSON.stringify(DATOS[c]));
      expect(a?.id, c).toBe(`dt-${c}`);
    }
  });
  it('control: el bloque nuevo de la voz está en los datos (si no, la exclusión de arriba no excluiría nada)', () => {
    expect(iBloque).toBeGreaterThanOrEqual(0);
    expect(LINEAS_DE_VOZ.slice(iBloque, iBloque + 5)).toHaveLength(5);
    expect(NUEVOS_DE_LA_VOZ.size).toBe(5);
  });
  it('control: el método de búsqueda encuentra esos textos en el código de ANTES (si no los hallara, la prueba de abajo pasaría en vacío)', () => {
    expect(TEXTOS.length).toBeGreaterThan(60);
    // `textos.cortes` cambió a propósito el 10/12/2026 (texto de rechazo en positivo, `paridad.ts`): se busca su redacción de ANTES, que sí está en el código congelado.
    const NUEVO_CORTES = textosDe((DATOS['textos'] as J)['cortes'])[0];
    // `derivacionIntros.imagen_sin_coincidencia` cambió a propósito el 19/12/2026 (en positivo, sin «no la encontramos»): se busca su redacción de ANTES, que sí está en el código congelado.
    const NUEVA_INTRO = textosDe((DATOS['derivacionIntros'] as J)['imagen_sin_coincidencia'])[0];
    // `textos.piezaNegadaIntro` es un texto NUEVO (Walisuma tanda 2, P2, 19/12/2026): nunca estuvo en el código congelado, así que no cuenta contra la búsqueda.
    const NUEVO_PIEZA_NEGADA = textosDe((DATOS['textos'] as J)['piezaNegadaIntro'])[0];
    const hallados = TEXTOS.filter((t) => CODIGO_CONGELADO.includes(comoLiteralSimple(t)) || CODIGO_CONGELADO.includes(t)
      || t === NUEVO_PIEZA_NEGADA
      || (t === NUEVO_CORTES && CODIGO_CONGELADO.includes('Recibimos su mensaje, pero por este chat solo podemos leer'))
      || (t === NUEVA_INTRO && CODIGO_CONGELADO.includes('Recibimos su imagen, pero no la encontramos entre las piezas que tenemos disponibles.')));
    expect(hallados.length / TEXTOS.length).toBeGreaterThan(0.95);
  });
  it('NEGADO: ningún texto movido queda en el código de los nodos', () => {
    const quedan = TEXTOS.filter((t) => SRC.includes(t) || SRC.includes(comoLiteralSimple(t)));
    expect(quedan).toEqual([]);
  });
  it('NEGADO: `src` no define más los bloques de datos como constantes (queda solo el literal de comparación con la puerta común)', () => {
    expect(SRC).not.toMatch(/\bconst (?:WL|VD)_(?:TEXTO_(?!USO_EXTENDIDO_COMUN\b)\w+|SALUDO_MINIMO|INTROS|MOTIVOS_AVISO|PROMPT_VOZ|PALABRAS|NO_SON_NOMBRES|PROHIBIDOS_VOZ|TEXTOS_FIJOS)\b/);
    expect(SRC).toMatch(/\bconst VD_TEXTO_USO_EXTENDIDO_COMUN\b/);
  });
  it('el código falla en voz alta sin el dato (nunca un texto vacío al cliente)', () => {
    expect(SRC).toMatch(/Falta el dato «/);
  });
});

// ------------------------------------------------------------------------------------------------ un dato que falta nunca llega al cliente como «undefined»
/** Cada lectura de un dato del comercio que hace `src/`: `vdTextoFijo('x')`, `vdIntro('x')`, `vdCampo('clave', 'sub')` y `vdDato('clave').x`. */
function lecturasDe(codigo: string): { tipo: string; clave: string; sub?: string }[] {
  const salida: { tipo: string; clave: string; sub?: string }[] = [];
  for (const m of codigo.matchAll(/\b(?:wl|vd)TextoFijo\('(\w+)'\)/g)) salida.push({ tipo: 'texto', clave: m[1] as string });
  for (const m of codigo.matchAll(/\b(?:wl|vd)Intro\('(\w+)'\)/g)) salida.push({ tipo: 'intro', clave: m[1] as string });
  for (const m of codigo.matchAll(/\b(?:wl|vd)Campo\('(\w+)', '(\w+)'\)/g)) salida.push({ tipo: 'campo', clave: m[1] as string, sub: m[2] as string });
  for (const m of codigo.matchAll(/\b(?:wl|vd)Dato\('(\w+)'\)\.(\w+)/g)) if (!Array.isArray(DATOS[m[1] as string])) salida.push({ tipo: 'campo', clave: m[1] as string, sub: m[2] as string });
  return salida;
}
/** Las lecturas que NO tienen su dato (o lo tienen vacío) en `datos`. */
function lecturasSinDato(lecturas: ReturnType<typeof lecturasDe>, datos: Record<string, unknown>): string[] {
  const lleno = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';
  return lecturas.filter((l) => {
    if (l.tipo === 'texto') return !lleno(((datos['textos'] ?? {}) as J)[l.clave]);
    if (l.tipo === 'intro') return !lleno(((datos['derivacionIntros'] ?? {}) as J)[l.clave]);
    return !lleno(((datos[l.clave] ?? {}) as J)[l.sub as string]);
  }).map((l) => `${l.tipo}:${l.clave}${l.sub ? '.' + l.sub : ''}`);
}
describe('Etapa 2 · un dato que falte no produce «undefined» hacia el cliente (punto 7b)', () => {
  const LECTURAS = lecturasDe(`${SRC}\n${CODIGO_DE_MODULOS}`);
  it('cada lectura de `src/` tiene su dato en config-base.json y no está vacío', () => {
    expect(LECTURAS.length).toBeGreaterThan(40);
    expect(new Set(LECTURAS.map((l) => l.tipo))).toEqual(new Set(['texto', 'intro', 'campo']));
    expect(lecturasSinDato(LECTURAS, DATOS)).toEqual([]);
  });
  it('NEGADO: quitar un dato, vaciarlo o dejarlo en espacios lo delata', () => {
    const copia = (): Record<string, any> => JSON.parse(JSON.stringify(DATOS)) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const a = copia(); delete a['textos'].saludo;
    expect(lecturasSinDato(LECTURAS, a)).toContain('texto:saludo');
    const b = copia(); b['derivacionIntros'].quiere_hablar = '';
    expect(lecturasSinDato(LECTURAS, b)).toContain('intro:quiere_hablar');
    const c = copia(); c['botonDerivacion'].texto = '   ';
    expect(lecturasSinDato(LECTURAS, c)).toContain('campo:botonDerivacion.texto');
    const d = copia(); delete d['palabraSinPrecio'];
    expect(lecturasSinDato(LECTURAS, d)).toContain('campo:palabraSinPrecio.singular');
  });
  /** `wl.js` en un contexto vacío, con `cnPrimero('Config base')` que devuelve lo dado. */
  // Los datos entran por el contexto (`__CONFIG_BASE__`), nunca pegados como texto dentro del código que se evalúa.
  const cargar = (base: Record<string, string> | null): Record<string, (...a: unknown[]) => unknown> =>
    vm.runInNewContext(`function cnPrimero(n) { return n === 'Config base' ? __CONFIG_BASE__ : null; }\n${leerFuentes([join(CARPETA, '../../src/core/sin-agente/ficha-venta.js'), join(CARPETA, '../../src/modulos/venta-digital/ficha.js'), join(CARPETA, '../../src/modulos/venta-digital/motor.js'), join(CARPETA, '../../src/modulos/venta-digital/voz-del-guion.js'), join(CARPETA, '../../src/modulos/venta-digital/texto-de-venta.js')])}\n({ vdDato, vdTextoFijo, vdIntro, vdCampo });`,
      Object.assign(Object.create(null) as Record<string, unknown>, { __CONFIG_BASE__: base })) as Record<string, (...a: unknown[]) => unknown>;
  it('en ejecución: con los datos, las lecturas devuelven el texto; sin «Config base» o con una clave vacía, lanzan error', () => {
    const ok = cargar(configBaseDeLosDatos());
    expect(ok['vdTextoFijo']!('saludo')).toBe((DATOS['textos'] as J)['saludo']);
    expect(ok['vdIntro']!('quiere_hablar')).toBe((DATOS['derivacionIntros'] as J)['quiere_hablar']);
    expect(ok['vdCampo']!('botonDerivacion', 'texto')).toBe((DATOS['botonDerivacion'] as J)['texto']);
    const sin = cargar(null);
    expect(() => sin['vdTextoFijo']!('saludo')).toThrow(/Falta el dato «textos»/);
    expect(() => sin['vdIntro']!('quiere_hablar')).toThrow(/Falta el dato/);
    expect(() => sin['vdCampo']!('botonDerivacion', 'texto')).toThrow(/Falta el dato/);
    const vacia = cargar({ ...configBaseDeLosDatos(), textos: '' });
    expect(() => vacia['vdTextoFijo']!('saludo')).toThrow(/Falta el dato «textos»/);
    const textos = { ...(DATOS['textos'] as J), saludo: '   ', baja: '' };
    const enBlanco = cargar({ ...configBaseDeLosDatos(), textos: JSON.stringify(textos) });
    expect(() => enBlanco['vdTextoFijo']!('saludo')).toThrow(/vacío/);
    expect(() => enBlanco['vdTextoFijo']!('baja')).toThrow(/vacío/);
    expect(() => enBlanco['vdTextoFijo']!('noExiste')).toThrow(/Falta el texto/);
    const sinIntro = cargar({ ...configBaseDeLosDatos(), derivacionIntros: JSON.stringify({ ...(DATOS['derivacionIntros'] as J), quiere_hablar: '' }) });
    expect(() => sinIntro['vdIntro']!('quiere_hablar')).toThrow(/Falta la intro/);
    const sinCampo = cargar({ ...configBaseDeLosDatos(), botonDerivacion: JSON.stringify({ texto: '' }) });
    expect(() => sinCampo['vdCampo']!('botonDerivacion', 'texto')).toThrow(/Falta «botonDerivacion\.texto»/);
    expect(() => sinCampo['vdCampo']!('botonDerivacion', 'sinNumero')).toThrow(/Falta/);
  });
});

// ------------------------------------------------------------------------------------------------ Etapa 3b: las frases con marcadores (meta cerrada, punto 3)
const SRC_CODIGO = sinComentarios(SRC);
/** Lo que se ejecuta en `src/` más lo que ejecutan los módulos de la Etapa 5: el uso de frases, textos e intros se cuenta sobre los dos. */
const SRC_USO = `${SRC_CODIGO}\n${CODIGO_DE_MODULOS}`;
const FRASES = DATOS['frases'] as Record<string, string>;
// `fueraDeCatalogo` (reclamo de Silvana, 04/12/2026) es una frase NUEVA: no estaba en el código congelado; su prueba es `reclamo-silvana.test.ts`. Las demás vienen del código de ANTES.
// `consultaSinDato` (negativa sin respaldo, 08/12/2026) también es NUEVA: su prueba es `reclamo-envio-exterior.test.ts`.
// `fotoExactaUnaPieza`, `fotoExactaVarias` y `fotoExactaSugerencia` (foto exacta, 07/12/2026) también son NUEVAS: su prueba es `foto-exacta.test.ts`.
// `imagenSinCoincidencia` cambió a propósito el 19/12/2026 (en positivo, sin «no la encontramos»): su texto de ANTES sí está en el código congelado (el `trozosFueraDeLugar` de abajo lo comprueba con ese texto, `FRASES_DE_ANTES`); su prueba de hoy es `leer-imagen.test.ts`.
// `preciosAntesDelCatalogo` (31/12/2026) es NUEVA: su prueba es `precio-y-catalogo.test.ts`.
const FRASES_NUEVAS = ['preciosAntesDelCatalogo', 'fueraDeCatalogo', 'fotoExactaUnaPieza', 'fotoExactaVarias', 'fotoExactaSugerencia', 'consultaSinDato',
  // 30/12/2026 (Andres, «Decirlo y pasar»): la cantidad recortada se dice; su prueba es `cantidad-recortada.test.ts`.
  'cantidadAnotada', 'cantidadMas', 'cantidadPorConfirmar', 'cantidadEnAviso', 'cantidadTopeEnAviso', 'cantidadMasEnAviso',
  // 01/01/2027 (Andres, «Confirmarlo»): el nombre del pedido anterior se confirma; su prueba es `nombre-sin-repetir.test.ts`.
  'faltaConfirmarNombre', 'confirmaNombre'];
const IMAGEN_SIN_COINCIDENCIA_DE_ANTES = 'Recibimos su imagen (parece ser: {DESCRIPCION}), pero no la encontramos entre las piezas que tenemos disponibles.';
// `qrSoloPiezas` cambió a propósito el 22/12/2026 (orden de Andres del 22/12/2026 de terminar Walisuma (frase del costo de envío repetida); diferencias a confirmar con el botón de fusión del PR): en el resumen con envío a cotizar la frase del costo del envío salía dos veces seguidas (la de `qrSoloPiezas` y la intro de derivación `envio_a_cotizar`); queda «El QR es solo por las piezas.». Su texto de ANTES sí está en el código congelado; su prueba de hoy es `entrega.test.ts`.
const QR_SOLO_PIEZAS_DE_ANTES = 'El QR es solo por las piezas; el costo del envío se lo indicará y cobrará nuestra encargada.';
const FRASES_DE_ANTES = { ...Object.fromEntries(Object.entries(FRASES).filter(([k]) => !FRASES_NUEVAS.includes(k))), imagenSinCoincidencia: IMAGEN_SIN_COINCIDENCIA_DE_ANTES, qrSoloPiezas: QR_SOLO_PIEZAS_DE_ANTES };
const MARCADOR = /\{[A-Z][A-Z0-9_]*\}/g;
/** Cómo se ve un trozo de plantilla dentro de una cadena de comillas simples del código: barra, comilla y salto de línea, escapados. */
const comoCadena = (t: string): string => t.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n');
/**
 * Cuatro plantillas se armaban en el código CORTADAS en otro punto que el de sus marcadores (el punto final, o un « de » / «: » que se agregaba según el caso): su trozo estaba en el código congelado como la parte de antes del corte.
 * Es lo que el código de ANTES escribía literalmente; la plantilla suma el resto.
 */
const CORTADAS_EN_EL_CODIGO: Record<string, string[]> = {
  comprobanteCoincide: ['Su comprobante llegó y los datos coinciden con su pedido'],
  comprobanteCoincideConTotal: ['Su comprobante llegó y los datos coinciden con su pedido'],
  unaDiferenciaCon: ['una diferencia'],
  montoNoCoincideCon: ['el monto del comprobante no coincide con su pedido'],
};
/**
 * Lo que SIGUE en `src/` y es de otra etapa (meta cerrada, punto 8): un trozo de una plantilla que el código repite en un texto que no se migra en esta etapa. Cada excepción debe seguir ocurriendo (si no, sobra).
 */
const QUEDA_EN_SRC_DE_OTRA_ETAPA: { clave: string; trozo: string; porque: string }[] = [
  { clave: 'faltaTelefono', trozo: 'teléfono de contacto', porque: 'el marco del prompt dice «teléfono de contacto anotado» al modelo: Etapa 6' },
];
/** Los trozos literales de cada plantilla (lo que queda al quitar los marcadores) de al menos 10 caracteres: los de menos (un punto, una coma, « de ») no distinguen nada. */
const trozosDe = (frases: Record<string, string>): { clave: string; trozo: string }[] =>
  Object.entries(frases).flatMap(([clave, p]) => (CORTADAS_EN_EL_CODIGO[clave] ?? p.split(MARCADOR).filter((t) => t.trim().length >= 10)).map((trozo) => ({ clave, trozo })));
/** Los trozos que NO estaban en el código congelado, y los que SIGUEN en `src/` (código, sin comentarios). */
function trozosFueraDeLugar(frases: Record<string, string>, congelado: string, src: string): { noEstabaEnElCongelado: string[]; siguenEnSrc: string[] } {
  const t = trozosDe(frases);
  return {
    noEstabaEnElCongelado: t.filter((x) => !congelado.includes(comoCadena(x.trozo))).map((x) => `${x.clave}: ${x.trozo.slice(0, 50)}`),
    siguenEnSrc: t.filter((x) => src.includes(comoCadena(x.trozo)) && !QUEDA_EN_SRC_DE_OTRA_ETAPA.some((e) => e.clave === x.clave && e.trozo === x.trozo)).map((x) => `${x.clave}: ${x.trozo.slice(0, 50)}`),
  };
}

/** Un objeto literal `{ A: …, B: … }` que empieza en `desde`: sus claves de primer nivel (se saltan las cadenas y lo anidado). */
function clavesDelObjeto(src: string, desde: number): string[] {
  const claves: string[] = [];
  let hondo = 0; let esperaClave = false;
  for (let i = desde; i < src.length; i++) {
    const c = src[i] as string;
    if (c === "'" || c === '"' || c === '`') { i++; while (i < src.length && src[i] !== c) { if (src[i] === '\\') i++; i++; } continue; }
    if (c === '(' || c === '{' || c === '[') { hondo++; if (hondo === 1) esperaClave = true; continue; }
    if (c === ')' || c === '}' || c === ']') { hondo--; if (hondo === 0) break; continue; }
    if (hondo !== 1) continue;
    if (c === ',') { esperaClave = true; continue; }
    if (!esperaClave || /\s/.test(c)) continue;
    const m = /^([A-Z][A-Z0-9_]*)\s*:/.exec(src.slice(i));
    if (m) { claves.push(m[1] as string); i += m[0].length - 1; }
    esperaClave = false;
  }
  return claves;
}
/** Cada `vdFrase('clave'` del código con las claves de sus valores (`null` si la llamada no pasa valores). */
function llamadasDeFrase(src: string): { clave: string; valores: string[] | null }[] {
  const salida: { clave: string; valores: string[] | null }[] = [];
  for (const m of src.matchAll(/\bvdFrase\('(\w+)'/g)) {
    const i = (m.index as number) + m[0].length;
    const resto = src.slice(i);
    if (/^\s*\)/.test(resto)) { salida.push({ clave: m[1] as string, valores: null }); continue; }
    const coma = /^\s*,\s*/.exec(resto);
    salida.push({ clave: m[1] as string, valores: coma && resto[coma[0].length] === '{' ? clavesDelObjeto(src, i + coma[0].length) : [] });
  }
  return salida;
}
const marcadoresDe = (p: string): string[] => [...new Set((p.match(MARCADOR) ?? []).map((x) => x.slice(1, -1)))].sort();
/** Lo que está mal entre las llamadas del código y las plantillas: una clave que no existe, un valor de más o de menos. */
function llamadasMalas(frases: Record<string, string>, src: string): string[] {
  const malas: string[] = [];
  for (const l of llamadasDeFrase(src)) {
    const p = frases[l.clave];
    if (typeof p !== 'string' || p.trim() === '') { malas.push(`${l.clave}: no existe en las frases`); continue; }
    const esperados = marcadoresDe(p);
    const dados = [...new Set(l.valores ?? [])].sort();
    if (esperados.join() !== dados.join()) malas.push(`${l.clave}: la plantilla pide {${esperados.join(', ')}} y el código pasa {${dados.join(', ')}}`);
  }
  return malas;
}
/** Las frases que ningún `vdFrase('x'`, `vdPlantilla('x'` ni `vdPrefijoDeFrase('x'` usa. */
const frasesSinUso = (frases: Record<string, string>, src: string): string[] => {
  const usadas = new Set([...src.matchAll(/\b(?:vdFrase|vdPlantilla|vdPrefijoDeFrase)\('(\w+)'/g)].map((m) => m[1] as string));
  return Object.keys(frases).filter((k) => !usadas.has(k));
};

describe('Etapa 3b · las frases con marcadores (`frases`) y `vdFrase`', () => {
  it('el dato `frases` existe, son 60 o más plantillas de texto, y «Config base» lleva su `dt-frases`', () => {
    expect(Object.keys(FRASES).length).toBeGreaterThanOrEqual(60);
    for (const [k, v] of Object.entries(FRASES)) expect(typeof v === 'string' && v.trim() !== '', k).toBe(true);
    const a = (((PRODUCCION.nodes.find((n) => n.name === 'Config base')!.parameters as J)['assignments'] as J)['assignments'] as { id: string; name: string; value: string }[]).find((x) => x.name === 'frases');
    expect(a?.id).toBe('dt-frases');
    expect(a?.value).toBe(JSON.stringify(FRASES));
  });
  it('cada trozo literal de cada plantilla estaba en el código congelado y ya no está en `src/` (sin comentarios)', () => {
    expect(trozosDe(FRASES).length).toBeGreaterThan(50);
    expect(trozosFueraDeLugar(FRASES_DE_ANTES, CODIGO_CONGELADO, SRC_CODIGO)).toEqual({ noEstabaEnElCongelado: [], siguenEnSrc: [] });
  });
  it('lo que sigue en `src/` por ser de otra etapa se declara, y cada excepción sigue ocurriendo (si dejara de ocurrir, sobra)', () => {
    for (const e of QUEDA_EN_SRC_DE_OTRA_ETAPA) {
      expect(FRASES[e.clave], e.clave).toContain(e.trozo);
      expect(SRC_CODIGO, `${e.clave}: ${e.porque}`).toContain(comoCadena(e.trozo));
    }
    // sin la declaración, el mismo trozo se delata
    const sinDeclarar = trozosDe(FRASES).filter((x) => SRC_CODIGO.includes(comoCadena(x.trozo)));
    expect(sinDeclarar.map((x) => x.clave).sort()).toEqual(QUEDA_EN_SRC_DE_OTRA_ETAPA.map((e) => e.clave).sort());
  });
  it('NEGADO (trozos): un texto inventado se delata como «no estaba», y un texto que sigue en el código, como «sigue»', () => {
    const inventada = trozosFueraDeLugar({ ...FRASES_DE_ANTES, inventada: 'Un texto que nunca existió en el flujo de antes.' }, CODIGO_CONGELADO, SRC_CODIGO);
    expect(inventada.noEstabaEnElCongelado).toEqual([expect.stringMatching(/^inventada:/)]);
    const linea = "const x = 'Hola, sigo aquí en el código fuente';";
    const queda = trozosFueraDeLugar({ quedaAhi: 'Hola, sigo aquí en el código fuente' }, linea, `${SRC_CODIGO}\n${linea}`);
    expect(queda).toEqual({ noEstabaEnElCongelado: [], siguenEnSrc: [expect.stringMatching(/^quedaAhi:/)] });
    // y sin comentarios: el texto de una plantilla escrito en un comentario no cuenta como «sigue en el código»
    expect(sinComentarios('// Pedido confirmado y más texto largo\nconst x = 1; // Pedido confirmado y más texto largo')).not.toMatch(/Pedido confirmado/);
    expect(sinComentarios("const u = 'https://x.test/a';")).toContain('https://x.test/a');
  });
  it('cada `vdFrase(\'x\'` del código existe en `frases`, y cada frase se usa (toda llamada trae su clave como texto, sin claves dinámicas)', () => {
    expect(SRC_USO.match(/\bvdFrase\(/g)?.length).toBe((SRC_USO.match(/\bvdFrase\('\w+'/g)?.length ?? 0) + (SRC_USO.match(/\bfunction vdFrase\(/g)?.length ?? 0));
    expect(llamadasDeFrase(SRC_USO).length).toBeGreaterThan(60);
    expect(llamadasMalas(FRASES, SRC_USO)).toEqual([]);
    expect(frasesSinUso(FRASES, SRC_USO)).toEqual([]);
  });
  it('NEGADO (uso): una llamada a una frase que no existe, una frase que nadie usa y un código sin la llamada se delatan', () => {
    expect(llamadasMalas(FRASES, `${SRC_USO}\nvdFrase('noExiste');`)).toEqual(['noExiste: no existe en las frases']);
    const sinUna = { ...FRASES }; delete sinUna['envioSinCosto'];
    expect(llamadasMalas(sinUna, SRC_USO)).toEqual([expect.stringMatching(/^envioSinCosto: no existe/)]);
    expect(frasesSinUso({ ...FRASES, sobra: 'Una frase que ningún código usa' }, SRC_USO)).toEqual(['sobra']);
    expect(frasesSinUso(FRASES, SRC_USO.split("vdFrase('envioSinCosto')").join("''"))).toEqual(['envioSinCosto']);
  });
  it('cada plantilla lleva exactamente los marcadores que el código le pasa (ni uno de menos ni uno de más)', () => {
    expect(llamadasMalas(FRASES, SRC_USO)).toEqual([]);
    expect(llamadasDeFrase("vdFrase('a', { A: f(1, { B: 2 }), C: 'x, D: 3' })")).toEqual([{ clave: 'a', valores: ['A', 'C'] }]); // el lector de llamadas no se confunde con lo anidado ni con las cadenas
  });
  it('NEGADO (marcadores): a una plantilla le sobra un marcador, le falta uno o el código pasa un valor de más', () => {
    expect(llamadasMalas({ ...FRASES, tiendaConMapa: 'Tienda de {CIUDAD}: {ENLACE} {EXTRA}' }, SRC_USO)).toEqual([expect.stringMatching(/^tiendaConMapa: la plantilla pide \{CIUDAD, ENLACE, EXTRA\}/)]);
    expect(llamadasMalas({ ...FRASES, tiendaConMapa: 'Tienda de {CIUDAD}: ' }, SRC_USO)).toEqual([expect.stringMatching(/^tiendaConMapa: la plantilla pide \{CIUDAD\} y el código pasa \{CIUDAD, ENLACE\}/)]);
    expect(llamadasMalas({ ...FRASES, envioSinCosto: 'El envío no tiene costo {ALGO}.' }, SRC_USO)).toEqual([expect.stringMatching(/^envioSinCosto:/)]);
  });
  it('en ejecución: `vdFrase` completa la plantilla con el valor LITERAL; sin el dato, con la plantilla vacía o con un valor que falta o sobra, lanza', () => {
    const cargarFrase = (base: Record<string, string> | null): Record<string, (...a: unknown[]) => unknown> =>
      vm.runInNewContext(`function cnPrimero(n) { return n === 'Config base' ? __CONFIG_BASE__ : null; }\n${leerFuentes([join(CARPETA, '../../src/core/texto/frase.js'), join(CARPETA, '../../src/core/sin-agente/ficha-venta.js'), join(CARPETA, '../../src/modulos/venta-digital/ficha.js'), join(CARPETA, '../../src/modulos/venta-digital/motor.js'), join(CARPETA, '../../src/modulos/venta-digital/voz-del-guion.js'), join(CARPETA, '../../src/modulos/venta-digital/texto-de-venta.js')])}\n({ vdFrase, vdPrefijoDeFrase });`,
        Object.assign(Object.create(null) as Record<string, unknown>, { __CONFIG_BASE__: base })) as Record<string, (...a: unknown[]) => unknown>;
    const ok = cargarFrase(configBaseDeLosDatos());
    expect(ok['vdFrase']!('tiendaConMapa', { CIUDAD: 'La Paz', ENLACE: 'https://x.test/m?a=1&b=$&' })).toBe('Tienda de La Paz: https://x.test/m?a=1&b=$&');
    expect(ok['vdFrase']!('envioSinCosto')).toBe('El envío no tiene costo.');
    expect(ok['vdFrase']!('yMas', { N: 14 })).toBe('… y 14 más');
    expect(ok['vdPrefijoDeFrase']!('entregaDelPedido')).toBe('Entrega: ');
    expect(() => ok['vdFrase']!('tiendaConMapa', { CIUDAD: 'La Paz' })).toThrow(/falta el valor de \{ENLACE\}/);
    expect(() => ok['vdFrase']!('envioSinCosto', { X: 'y' })).toThrow(/sobra el valor «X»/);
    expect(() => ok['vdFrase']!('claveInventada')).toThrow(/Falta la frase «claveInventada»/);
    expect(() => cargarFrase(null)['vdFrase']!('envioSinCosto')).toThrow(/Falta el dato «frases»/);
    const frases = JSON.stringify({ ...FRASES, envioSinCosto: '   ', empiezaPorMarcador: '{A} y más' });
    const roto = cargarFrase({ ...configBaseDeLosDatos(), frases });
    expect(() => roto['vdFrase']!('envioSinCosto')).toThrow(/Falta la frase «envioSinCosto» \(o está vacía\)/);
    expect(() => roto['vdPrefijoDeFrase']!('empiezaPorMarcador')).toThrow(/no tiene texto antes de su primer marcador/);
  });
});
