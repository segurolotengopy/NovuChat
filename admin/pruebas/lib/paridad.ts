/**
 * RED DE PARIDAD COMÚN (etapa E0a de la migración de Casa Bermejo). Parte GENÉRICA de la red de paridad: los tipos de guion y de huella, la normalización canónica y el comparador
 * ANTES/AHORA con su tabla de diferencias declaradas. No lleva nombres, textos, planillas ni teléfonos de ningún cliente: cada tenant arma su propio motor (el mundo, la planilla, los guiones)
 * sobre estas piezas y NUNCA importa de la carpeta de otro tenant.
 *
 * `compararConDetalle` y `comparar` exigen la lista de diferencias declaradas: no hay valor por omisión, para que ningún cliente descuente por descuido la tabla de otro.
 */
import type { J } from './flujo';

// ------------------------------------------------------------------------------------------------ tipos
/** Un paso de un guion; `O` son las opciones del mundo de cada cliente (por omisión, un registro libre). */
export interface PasoBase<O = Record<string, unknown>> {
  /** Opciones que cambian DESDE este paso y siguen vigentes. `ahoraMs` mueve el reloj a ese instante antes del turno. */
  opciones?: Partial<O>;
  /** Qué ejercita el paso (solo para leer una diferencia). */
  nota?: string;
}
/** Un mensaje de WhatsApp que entra por el receptor. */
export interface PasoMensaje<O = Record<string, unknown>> extends PasoBase<O> { tel: string; msg: J; wamid?: string; entrega?: string; phoneId?: string; contacto?: string }
/** Un pedido del catálogo web que entra por el webhook «Carrito del catálogo». */
export interface PasoCarrito<O = Record<string, unknown>> extends PasoBase<O> { carrito: J; cabeceras?: J }
export type Paso<O = Record<string, unknown>> = PasoMensaje<O> | PasoCarrito<O>;

export interface Guion<O = Record<string, unknown>> {
  nombre: string;
  descripcion: string;
  opciones?: O;
  /** Monta los dobles de Google Sheets del miniCRM y captura sus escrituras. */
  planilla?: boolean;
  pasos: Paso<O>[];
}

/** Lo que se compara de un turno. Todo JSON plano, con las claves ordenadas. */
export interface Huella {
  mensajes: J[];
  avisos: J[];
  ingesta: J[];
  modelo: unknown[];
  cotejo: unknown[];
  guardarComprobante: unknown[];
  crm: J[];
  esperas: J[];
  fallo: J | null;
  /** TODAS las llamadas a dobles del turno, en orden: nodo, método, URL, parámetros (sin credenciales) y cuerpo. */
  llamadas: J[];
  /** Las respuestas del webhook (`Aceptar (200)`, `Rechazar (401)`). */
  webhook: J[];
}
export interface ResultadoGuion {
  guion: string;
  turnos: Huella[];
  /** Los datos estáticos del flujo al final del guion y lo que recuerda «Descartar repetidos». */
  estado: unknown;
  /** El `plan` con que `Armar mensajes` cerró cada turno (solo para medir la cobertura del ANTES; NO se compara). */
  planes: (string | null)[];
}

export interface Diferencia { guion: string; turno: number | 'final'; campo: string; antes: unknown; ahora: unknown }
export interface DiferenciaDeclarada { guion: string; turno: number | 'final' | '*'; campo: string; porque: string; autorizadoPor: string }

// ------------------------------------------------------------------------------------------------ canónico y diferencias
/** Copia JSON con las claves de cada objeto en orden (el orden de claves no cambia lo que Meta recibe) y sin `undefined`. El orden de las LISTAS se respeta. */
export function canonico(v: unknown): unknown {
  if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : canonico(x)));
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => [k, canonico(o[k])]));
  }
  return v === undefined ? null : v;
}
const AUSENTE = '(ausente)';
function hojas(a: unknown, b: unknown, ruta: string, salida: { campo: string; antes: unknown; ahora: unknown }[]): void {
  if (a === AUSENTE || b === AUSENTE) { salida.push({ campo: ruta, antes: a, ahora: b }); return; }
  const objA = a !== null && typeof a === 'object'; const objB = b !== null && typeof b === 'object';
  if (objA && objB && Array.isArray(a) === Array.isArray(b)) {
    if (Array.isArray(a)) {
      const largo = Math.max(a.length, (b as unknown[]).length);
      for (let i = 0; i < largo; i++) hojas(i < a.length ? a[i] : AUSENTE, i < (b as unknown[]).length ? (b as unknown[])[i] : AUSENTE, `${ruta}[${i}]`, salida);
    } else {
      const ra = a as Record<string, unknown>; const rb = b as Record<string, unknown>;
      for (const k of [...new Set([...Object.keys(ra), ...Object.keys(rb)])].sort()) hojas(k in ra ? ra[k] : AUSENTE, k in rb ? rb[k] : AUSENTE, ruta === '' ? k : `${ruta}.${k}`, salida);
    }
    return;
  }
  if (JSON.stringify(a) !== JSON.stringify(b)) salida.push({ campo: ruta, antes: a, ahora: b });
}
const cubre = (d: DiferenciaDeclarada, x: Diferencia): boolean =>
  d.guion === x.guion && (d.turno === '*' || d.turno === x.turno) && (x.campo === d.campo || x.campo.startsWith(`${d.campo}.`) || x.campo.startsWith(`${d.campo}[`));

export interface Cotejo { nuevas: Diferencia[]; descontadas: Diferencia[]; sinUso: DiferenciaDeclarada[] }
/** Todas las diferencias entre dos corridas, separando las declaradas de las nuevas y diciendo qué declaradas ya no ocurren. `declaradas` es obligatorio. */
export function compararConDetalle(antes: ResultadoGuion[], ahora: ResultadoGuion[], declaradas: DiferenciaDeclarada[]): Cotejo {
  const todas: Diferencia[] = [];
  const nombres = [...new Set([...antes.map((g) => g.guion), ...ahora.map((g) => g.guion)])];
  for (const nombre of nombres) {
    const a = antes.find((g) => g.guion === nombre); const b = ahora.find((g) => g.guion === nombre);
    if (!a || !b) { todas.push({ guion: nombre, turno: 'final', campo: '(guion)', antes: a ? 'corrió' : AUSENTE, ahora: b ? 'corrió' : AUSENTE }); continue; }
    const aislar = (turno: number | 'final', x: unknown, y: unknown): void => {
      const sal: { campo: string; antes: unknown; ahora: unknown }[] = [];
      hojas(x, y, '', sal);
      for (const s of sal) todas.push({ guion: nombre, turno, ...s });
    };
    const largo = Math.max(a.turnos.length, b.turnos.length);
    for (let i = 0; i < largo; i++) aislar(i + 1, a.turnos[i] ?? AUSENTE, b.turnos[i] ?? AUSENTE);
    aislar('final', { estado: a.estado }, { estado: b.estado });
  }
  const descontadas = todas.filter((x) => declaradas.some((d) => cubre(d, x)));
  return { nuevas: todas.filter((x) => !declaradas.some((d) => cubre(d, x))), descontadas, sinUso: declaradas.filter((d) => !todas.some((x) => cubre(d, x))) };
}
/** La lista de diferencias NUEVAS (las no declaradas), legible: guion, turno, campo, antes, ahora. */
export const comparar = (antes: ResultadoGuion[], ahora: ResultadoGuion[], declaradas: DiferenciaDeclarada[]): Diferencia[] => compararConDetalle(antes, ahora, declaradas).nuevas;
const corto = (v: unknown): string => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > 160 ? `${s.slice(0, 160)}…` : s; };
export const describirDiferencia = (d: Diferencia): string => `[${d.guion}] turno ${d.turno} · ${d.campo}\n    antes: ${corto(d.antes)}\n    ahora: ${corto(d.ahora)}`;
