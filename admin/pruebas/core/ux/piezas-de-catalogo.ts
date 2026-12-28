/**
 * LAS PIEZAS COMUNES DEL CATÁLOGO Y SUS EXCEPCIONES CON VENCIMIENTO (Estándar v1.1, 27/11/2026; revisión del PR #1147: I2 e I3).
 *
 * Un flujo de venta con catálogo debe USAR las tres piezas comunes: la intención (`icIntencion` o `icPideListado`), la lista (`icMensajeLista`)
 * el botón del catálogo (`cwConBotonCatalogo`) y el botón aparte de la lista (`cwMensajeBotonCatalogo`, I-B). «Usar» es LLAMARLAS desde el código de un nodo (sin comentarios): una pieza solo incluida,
 * o una llamada anulada, no cuenta. Un flujo que no las usa figura en `SIN_PIEZAS_COMUNES` con su porqué y su vencimiento; sin eso, la prueba falla.
 *
 * Toda excepción de la invariante (esta lista, `SIN_ADAPTADOR`, `DADOS_DE_BAJA` y las de cada punto) lleva `vence` a más tardar el 31/01/2027 o, si es de la renovación
 * única, la fecha de su tanda (`core/migracion/renovacion.ts`). Vencida, la prueba falla: o se cierra, o se renueva con una decisión de Andres.
 *
 * LÍMITE (revisión r2, I-B): hoy ningún flujo de venta llama a las piezas (todos figuran en `SIN_PIEZAS_COMUNES`), así que los casos de conversación de
 * `ux-catalogo` NO miden las piezas: anularlas no los pone en rojo; lo que falla son las pruebas unitarias de cada pieza y la comprobación I2 de este archivo.
 * Cuando el PR #1151 (Casa Bermejo) conecte las piezas y retire su excepción, la invariante de conversación las medirá.
 *
 * Aquí NO hay datos ni nombres de comercios más que las claves de las excepciones (el nombre del JSON, como en las demás listas).
 */
import type { Flujo } from '../../lib/flujo';
import { sinComentarios } from '../migracion/comprobaciones';
import { limiteDe, renovarFlujo, type Tanda } from '../migracion/renovacion';
import { leerFuentes } from '../fuente-vm';

/** Una excepción declarada: su porqué y la fecha (AAAA-MM-DD) en que vence. */
export interface ExcepcionConVencimiento { motivo: string; vence: string; renovada?: Tanda }

/** El tope de vencimiento de toda excepción de esta invariante que no esté renovada. */
export const VENCE_MAXIMO = '2027-01-31';

const AAAA_MM_DD = /^\d{4}-\d{2}-\d{2}$/;
const instante = (f: string): number => (AAAA_MM_DD.test(f) ? new Date(`${f}T00:00:00Z`).getTime() : NaN);

/** La forma y la vigencia de un mapa de excepciones: motivo con sustancia, `vence` válido, no pasado de su límite (`VENCE_MAXIMO`, o el de la renovación) y no vencido a `hoy`. Vacío = en regla. */
export function problemasDeVencimiento(excepciones: Record<string, ExcepcionConVencimiento>, hoy: Date = new Date()): string[] {
  const p: string[] = [];
  for (const [k, e] of Object.entries(excepciones)) {
    if (e.motivo.trim().length <= 30) p.push(`${k}: la excepción necesita su porqué`);
    const t = instante(e.vence);
    if (Number.isNaN(t)) p.push(`${k}: «vence» no es una fecha AAAA-MM-DD`);
    else if (t > instante(limiteDe(e, VENCE_MAXIMO))) p.push(`${k}: vence ${e.vence}, después del tope ${limiteDe(e, VENCE_MAXIMO)}`);
    else if (hoy.getTime() > t + 86_400_000) p.push(`${k}: VENCIÓ el ${e.vence}: o se cierra, o se renueva con una decisión de Andres`);
  }
  return p;
}

/** Las piezas que un flujo con catálogo debe llamar. Cada una se cumple con CUALQUIERA de sus funciones. */
export const PIEZAS_COMUNES: ReadonlyArray<{ pieza: string; funciones: readonly string[] }> = [
  { pieza: 'intención de catálogo', funciones: ['icIntencion', 'icPideListado'] },
  { pieza: 'lista de catálogo', funciones: ['icMensajeLista'] },
  { pieza: 'botón del catálogo', funciones: ['cwConBotonCatalogo', 'cwMensajesConCatalogo'] },
  { pieza: 'botón aparte de la lista', funciones: ['cwMensajeBotonCatalogo'] },   // I-B (revisión del PR #1151): WhatsApp no junta lista y botón; el botón va en un segundo mensaje
];

/** ¿`codigo` (ya sin comentarios) LLAMA a `nombre`? Las declaraciones `function nombre(` no son llamadas. */
const llama = (codigo: string, nombre: string): boolean => new RegExp(`(?<!function\\s)\\b${nombre}\\s*\\(`).test(codigo);

/** Los archivos de las piezas comunes: su propio código ya contiene las llamadas entre sí, así que NO cuenta como uso del flujo. */
export const ARCHIVOS_DE_PIEZAS = [
  'Flujos/src/modulos/productos/lista-de-catalogo.js',
  'Flujos/src/modulos/productos/intencion-de-catalogo.js',
  'Flujos/src/modulos/catalogo-web/boton-del-catalogo.js',
  // Los complementos con opciones por dato (Etapa 3a de Walisuma, 01/12/2026): llaman a la pieza base, que también está incluida; su texto no cuenta como uso del flujo.
  'Flujos/src/modulos/catalogo-web/boton-del-catalogo-opciones.js',
  'Flujos/src/modulos/productos/intencion-de-catalogo-opciones.js',
];

/** Quita de `codigo` (ya sin comentarios) el texto de cada pieza, para que solo queden las llamadas del propio flujo (I-A). */
function sinTextoDePiezas(codigo: string): string {
  let c = codigo;
  for (const ruta of ARCHIVOS_DE_PIEZAS) {
    const pieza = sinComentarios(leerFuentes([ruta])).trim();
    if (pieza) c = c.split(pieza).join(' ');
  }
  return c;
}

/** Las piezas comunes que el flujo NO llama desde ningún nodo de código (el texto de las piezas incluidas no cuenta). Vacío = las usa todas. */
export function piezasFaltantes(f: Flujo): string[] {
  const codigo = sinTextoDePiezas(sinComentarios(f.nodes.map((n) => String((n.parameters as { jsCode?: unknown } | undefined)?.jsCode ?? '')).join('\n')));
  return PIEZAS_COMUNES.filter((p) => !p.funciones.some((fn) => llama(codigo, fn))).map((p) => p.pieza);
}

/** Flujos de producción con cobro dados de baja: el estándar de venta no los mide mientras sigan en el repositorio. Vacío desde el 29/11/2026 (los de Rubén y Antonio se retiraron del repositorio). */
export const DADOS_DE_BAJA: Record<string, ExcepcionConVencimiento> = {};

/**
 * Flujos de venta que todavía NO usan las piezas comunes del catálogo. SOLO BAJA, con vencimiento. Cada uno nombra qué PR lo conecta o por qué no se migra aquí.
 * Este PR (B1) crea las piezas; ningún flujo las usa todavía: la migración es por comercio, un PR cada uno.
 */
export const SIN_PIEZAS_COMUNES: Record<string, ExcepcionConVencimiento> = {
  'walisuma.json': { ...renovarFlujo('walisuma.json'), motivo: 'Desde la Etapa 3a (01/12/2026) INCLUYE las piezas base del botón y de la intención y llama a sus complementos con opciones por dato (`cwConBotonCatalogoConOpciones`, `icPideCatalogoConOpciones`), pero todavía no la lista (`icMensajeLista`) ni el botón aparte de la lista: su catálogo por categorías sigue siendo el propio (`wl-venta.js`). Se cierra cuando el complemento se fusione con la pieza base y Walisuma adopte la lista, con su revisión y su publicación.' },
};
