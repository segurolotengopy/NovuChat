/**
 * =============================================================================
 * CONTROL DE VENCIMIENTOS (Plataforma): lo que se apaga en silencio si nadie lo renueva
 * =============================================================================
 *
 * POR QUÉ EXISTE. El identificador de la imagen del QR en Meta (`config/venta.mediaIdQr`) vence a los 30 días y el
 * QR bancario (`cobroReal.venceEl`) tiene fecha propia. Un día entero de cobros se perdió sin que nada avisara.
 * Este barrido recorre los tenants una vez al día, dentro del resumen diario ya existente (ningún trabajo nuevo), y
 * avisa por correo cuando algo vence en 7 días o menos, ya venció, o no se sabe cuándo vence.
 *
 * QUÉ REVISA (tenants con `estado === 'dado_de_baja'` se saltan):
 *   1. QR de WhatsApp: si `config/venta.mediaIdQr` no está vacío, su fecha es `mediaIdQrEscritoEn`; si falta, la
 *      última entrada de `auditoria` de `escribir_qr_comercio` o `renovar_qr_demo`. Vence a los 30 días.
 *   2. QR bancario: `cobroReal.venceEl` de `config/venta` y de `config/agendamiento`, válido hasta las 23:59:59 de
 *      La Paz (UTC-4). Reimplementado aquí: Plataforma no importa de un módulo (`fronteras.test.ts`).
 *
 *   3. Recordatorios con fecha: el documento `plataforma/recordatoriosConFecha` (llaves, claves, excepciones,
 *      promociones) se evalúa con `recordatoriosConFecha.ts`: vence en 7 días o menos, ya venció, falta la fecha o está
 *      mal escrito. Va en el mismo correo y en el mismo ping. Si no se puede leer, el control de QR no se pierde: el
 *      correo sale con una línea que lo dice y después se manda `/fail`.
 *
 * PRIVACIDAD. El correo lleva el id del tenant y los días que faltan: nunca el media ID, la carga del QR ni nombres.
 * El ping de Healthchecks lleva solo cantidades.
 *
 * COSTO. Cero mensajes de WhatsApp. Un correo por día como máximo (idempotencia `vencimientos:<día>`). Los recordatorios
 * con fecha suman 1 lectura de Firestore por día.
 */
import { getFirestore } from 'firebase-admin/firestore';
import type { Enviar } from './alertaOperativa.js';
import { NOMBRE_VISIBLE, detectar } from './alertaContenido.js';
import { DOC_RECORDATORIOS, evaluarRecordatorios, lineaDeRecordatorio, type AlertaRecordatorio } from './recordatoriosConFecha.js';

export const DIA_MS = 86_400_000;
export const VIGENCIA_MEDIA_ID_DIAS = 30;
export const AVISO_DIAS = 7;
const LA_PAZ_MS = 4 * 3_600_000;

export type TipoVencimiento = 'qr_whatsapp' | 'qr_bancario';
export type EstadoVencimiento = 'por_vencer' | 'vencido' | 'fecha_desconocida' | 'fecha_invalida';

export interface Vencimiento {
  tenantId: string;
  tipo: TipoVencimiento;
  /** Documento de configuración donde vive (`venta` o `agendamiento`). */
  documento: 'venta' | 'agendamiento';
  estado: EstadoVencimiento;
  /** Días que faltan (negativo si ya venció); `null` si no se sabe. */
  dias: number | null;
}

/** Lo que el barrido necesita de cada tenant. El cargador de Firestore lo arma; las pruebas lo escriben a mano. */
export interface DatosDeTenant {
  id: string;
  estado?: unknown;
  venta?: {
    mediaIdQr?: unknown;
    /** `mediaIdQrEscritoEn` en milisegundos. */
    escritoEnMs?: number | null;
    /** Respaldo: la última entrada de auditoría de escritura del QR, en milisegundos. */
    auditoriaMs?: number | null;
    cobroReal?: unknown;
  };
  agendamiento?: { cobroReal?: unknown };
}

/** Fecha `aaaa-mm-dd` al final de ese día en Bolivia. `null` si no existe (mes 13, 30 de febrero, formato). */
export function finDelDiaLaPaz(fecha: unknown): number | null {
  if (typeof fecha !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha.trim());
  if (!m) return null;
  const [a, me, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const base = new Date(Date.UTC(a, me - 1, d));
  if (base.getUTCFullYear() !== a || base.getUTCMonth() !== me - 1 || base.getUTCDate() !== d) return null;
  return Date.UTC(a, me - 1, d, 23, 59, 59) + LA_PAZ_MS;
}

function clasificar(venceMs: number, ahoraMs: number): { estado: EstadoVencimiento; dias: number } | null {
  const resta = venceMs - ahoraMs;
  const dias = Math.ceil(resta / DIA_MS);
  if (resta <= 0) return { estado: 'vencido', dias };
  if (resta <= AVISO_DIAS * DIA_MS) return { estado: 'por_vencer', dias };
  return null;
}

const vacio = (v: unknown): boolean => typeof v !== 'string' || v.trim() === '';

/** Función pura: devuelve solo lo que hay que avisar. */
export function evaluarVencimientos(datos: readonly DatosDeTenant[], ahoraMs: number): Vencimiento[] {
  const salida: Vencimiento[] = [];
  for (const t of datos) {
    if (t.estado === 'dado_de_baja') continue;

    if (!vacio(t.venta?.mediaIdQr)) {
      const escrito = t.venta?.escritoEnMs ?? t.venta?.auditoriaMs ?? null;
      if (typeof escrito !== 'number' || !Number.isFinite(escrito)) {
        salida.push({ tenantId: t.id, tipo: 'qr_whatsapp', documento: 'venta', estado: 'fecha_desconocida', dias: null });
      } else {
        const c = clasificar(escrito + VIGENCIA_MEDIA_ID_DIAS * DIA_MS, ahoraMs);
        if (c) salida.push({ tenantId: t.id, tipo: 'qr_whatsapp', documento: 'venta', ...c });
      }
    }

    for (const documento of ['venta', 'agendamiento'] as const) {
      const cobro = documento === 'venta' ? t.venta?.cobroReal : t.agendamiento?.cobroReal;
      // Un cobro real apagado no se sirve: su QR no es de ningún cliente, no hay nada que perder.
      if (typeof cobro !== 'object' || cobro === null || (cobro as Record<string, unknown>)['activo'] === false) continue;
      const vence = finDelDiaLaPaz((cobro as Record<string, unknown>)['venceEl']);
      if (vence === null) {
        salida.push({ tenantId: t.id, tipo: 'qr_bancario', documento, estado: 'fecha_invalida', dias: null });
        continue;
      }
      // En días de calendario de La Paz: el último día vale hasta el final de ese día, y «7 días» es la fecha de
      // dentro de una semana, a cualquier hora de hoy.
      const dias = Math.round((Date.parse(`${String((cobro as Record<string, unknown>)['venceEl']).trim()}T00:00:00Z`) - Date.parse(`${diaLaPaz(ahoraMs)}T00:00:00Z`)) / DIA_MS);
      if (vence <= ahoraMs) salida.push({ tenantId: t.id, tipo: 'qr_bancario', documento, estado: 'vencido', dias });
      else if (dias <= AVISO_DIAS) salida.push({ tenantId: t.id, tipo: 'qr_bancario', documento, estado: 'por_vencer', dias });
    }
  }
  return salida;
}

// ---------------------------------------------------------------------------
// CORREO
// ---------------------------------------------------------------------------
/** Día calendario de La Paz (`aaaa-mm-dd`). */
export const diaLaPaz = (ms: number): string => new Date(ms - LA_PAZ_MS).toISOString().slice(0, 10);
export const esLunesLaPaz = (ms: number): boolean => new Date(ms - LA_PAZ_MS).getUTCDay() === 1;

const QUE: Record<TipoVencimiento, string> = { qr_whatsapp: 'imagen del QR en WhatsApp', qr_bancario: 'QR del banco' };

function lineaDe(v: Vencimiento): string {
  const que = `${QUE[v.tipo]} (${v.documento})`;
  if (v.estado === 'fecha_desconocida') return `- ${v.tenantId}: ${que}: no se sabe cuándo se subió; renovar y registrar la fecha.`;
  if (v.estado === 'fecha_invalida') return `- ${v.tenantId}: ${que}: la fecha de vencimiento falta o está mal escrita.`;
  const d = v.dias ?? 0;
  if (v.estado === 'vencido') return `- ${v.tenantId}: ${que}: VENCIDO hace ${Math.abs(d)} día(s).`;
  return `- ${v.tenantId}: ${que}: vence en ${d} día(s).`;
}

const escaparHtml = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Resultado de los recordatorios con fecha, ya con los textos filtrados. */
export interface ResultadoRecordatorios { alertas: readonly AlertaRecordatorio[]; revisados: number; fallo: boolean }

/** Segunda barrera de privacidad: un texto con forma de dato personal o secreto, o vetado por el proyecto, no sale. */
export function filtrarTexto(t: string | null, denegar: readonly string[], perfil: 'texto' | 'id' = 'texto'): string | null {
  if (t === null) return null;
  return detectar(t, denegar, perfil).length > 0 ? '(texto retenido)' : t;
}

export function armarCorreoVencimientos(
  alertas: readonly Vencimiento[], revisados: number, ahoraMs: number, rec?: ResultadoRecordatorios,
): Envio_ {
  const dia = diaLaPaz(ahoraMs);
  const total = alertas.length + (rec ? rec.alertas.length + (rec.fallo ? 1 : 0) : 0);
  const asunto = total > 0
    ? `Vencimientos: ${total} por atender`
    : 'Vencimientos: todo en orden';
  let cuerpo: string[];
  if (!rec) {
    cuerpo = alertas.length > 0
      ? ['Hay QR que vencen en 7 días o menos, ya vencieron o no tienen fecha conocida:', '', ...alertas.map(lineaDe),
        '', 'Renovar: ver «Vencimientos» en docs/arquitectura/limites.md.']
      : [`Ningún QR vence en los próximos ${AVISO_DIAS} días (${revisados} comercios revisados).`];
  } else if (total > 0) {
    const bloques: string[][] = [];
    if (alertas.length > 0) bloques.push(['QR de los comercios:', ...alertas.map(lineaDe)]);
    if (rec.alertas.length > 0) bloques.push(['Recordatorios con fecha:', ...rec.alertas.map(lineaDeRecordatorio)]);
    if (rec.fallo) bloques.push(['No se pudieron leer los recordatorios con fecha hoy.']);
    bloques.push(['Renovar: ver «Vencimientos» en docs/arquitectura/limites.md.']);
    cuerpo = bloques.flatMap((b, i) => (i === 0 ? b : ['', ...b]));
  } else {
    cuerpo = [`Nada vence en los próximos ${AVISO_DIAS} días (${revisados} comercios y ${rec.revisados} recordatorios revisados).`];
  }
  const texto = [`Control de vencimientos · ${dia}`, '', ...cuerpo].join('\n');
  const html = `<pre style="font-family:inherit;white-space:pre-wrap">${escaparHtml(texto)}</pre>`;
  return { asunto, texto, html, idempotencia: `vencimientos:${dia}`, nombreVisible: NOMBRE_VISIBLE };
}
type Envio_ = Parameters<Enviar>[0];

// ---------------------------------------------------------------------------
// PING DE HEALTHCHECKS
// ---------------------------------------------------------------------------
export type Ping = (ruta: '' | '/fail', cuerpo: string) => Promise<void>;

/** `null` si el valor del secreto no es una URL de Healthchecks (p. ej. el marcador de carga pendiente). */
export function crearPing(valor: string, enviar: typeof fetch = fetch): Ping | null {
  const base = valor.trim().replace(/\/+$/, '');
  if (!base.startsWith('https://hc-ping.com/') || base.length <= 'https://hc-ping.com/'.length) return null;
  return async (ruta, cuerpo) => {
    try { await enviar(`${base}${ruta}`, { method: 'POST', body: cuerpo, signal: AbortSignal.timeout(10_000) }); } catch { /* el ping no tumba nada */ }
  };
}

// ---------------------------------------------------------------------------
// ORQUESTACIÓN
// ---------------------------------------------------------------------------
export interface DepsControl {
  cargar: () => Promise<DatosDeTenant[]>;
  /** Opcional: sin él, el control es el de siempre (solo QR). */
  cargarRecordatorios?: () => Promise<unknown>;
  /** Cadenas vetadas por el proyecto (`plataforma/alertas.avisosDenegar`) para filtrar los textos de los recordatorios. */
  denegar?: readonly string[];
  enviar: Enviar | null;
  ping: Ping | null;
  ahoraMs: number;
}

async function leerRecordatorios(deps: DepsControl & { cargarRecordatorios: () => Promise<unknown> }): Promise<ResultadoRecordatorios> {
  try {
    const { alertas, revisados } = evaluarRecordatorios(await deps.cargarRecordatorios(), deps.ahoraMs);
    const denegar = deps.denegar ?? [];
    return {
      revisados, fallo: false,
      alertas: alertas.map((a) => (a.id === '(documento)' ? a : {
        ...a, id: filtrarTexto(a.id, denegar, 'id') ?? a.id, que: filtrarTexto(a.que, denegar), renovar: filtrarTexto(a.renovar, denegar),
      })),
    };
  } catch {
    return { alertas: [], revisados: 0, fallo: true };
  }
}

/** Sale un correo si hay algo que atender, y los lunes el reporte «todo en orden». Lanza si el barrido falla (tras `/fail`). */
export async function controlarVencimientos(
  deps: DepsControl,
): Promise<{ revisados: number; alertas: number; enviado: boolean; recordatorios?: number }> {
  try {
    const datos = await deps.cargar();
    const alertas = evaluarVencimientos(datos, deps.ahoraMs);
    const rec = deps.cargarRecordatorios
      ? await leerRecordatorios({ ...deps, cargarRecordatorios: deps.cargarRecordatorios })
      : undefined;
    const total = alertas.length + (rec ? rec.alertas.length + (rec.fallo ? 1 : 0) : 0);
    let enviado = false;
    if (total > 0 && !deps.enviar) throw new Error('sin_enviador');   // un control en verde que nadie lee no sirve
    if (deps.enviar && (total > 0 || esLunesLaPaz(deps.ahoraMs))) {
      await deps.enviar(armarCorreoVencimientos(alertas, datos.length, deps.ahoraMs, rec));
      enviado = true;
    }
    if (rec?.fallo) {
      await deps.ping?.('/fail', 'recordatorios_fallo');
      throw new Error('recordatorios_fallo');
    }
    if (!rec) {
      await deps.ping?.('', `revisados=${datos.length} alertas=${alertas.length}`);
      return { revisados: datos.length, alertas: alertas.length, enviado };
    }
    await deps.ping?.('', `revisados=${datos.length} recordatorios=${rec.revisados} alertas=${total}`);
    return { revisados: datos.length, alertas: total, enviado, recordatorios: rec.revisados };
  } catch (error) {
    if ((error as Error)?.message !== 'recordatorios_fallo') await deps.ping?.('/fail', 'barrido_fallo');
    throw error;
  }
}

// ---------------------------------------------------------------------------
// FIRESTORE REAL
// ---------------------------------------------------------------------------
const ID_TENANT = /^[a-z0-9][a-z0-9-]{2,59}$/;
const ms = (v: unknown): number | null => {
  const t = v as { toMillis?: () => number } | null | undefined;
  return typeof t?.toMillis === 'function' ? t.toMillis() : null;
};

/** Una igualdad por consulta y el máximo en código: no hace falta índice compuesto. */
async function ultimaEscrituraDeQr(tenantId: string): Promise<number | null> {
  const db = getFirestore();
  let max: number | null = null;
  for (const accion of ['escribir_qr_comercio', 'renovar_qr_demo']) {
    const s = await db.collection(`tenants/${tenantId}/auditoria`).where('accion', '==', accion).select('en').get();
    for (const d of s.docs) { const t = ms(d.get('en')); if (t !== null && (max === null || t > max)) max = t; }
  }
  return max;
}

export async function cargarDatosDeVencimientos(): Promise<DatosDeTenant[]> {
  const db = getFirestore();
  const fichas = await db.collection('tenants').select('estado').get();
  const salida: DatosDeTenant[] = [];
  for (const f of fichas.docs) {
    if (!ID_TENANT.test(f.id)) continue;
    const estado = f.get('estado');
    if (estado === 'dado_de_baja') { salida.push({ id: f.id, estado }); continue; }
    const [venta, agenda] = await db.getAll(
      db.doc(`tenants/${f.id}/config/venta`), db.doc(`tenants/${f.id}/config/agendamiento`),
    );
    const mediaIdQr = venta?.get('mediaIdQr');
    const escritoEnMs = ms(venta?.get('mediaIdQrEscritoEn'));
    const auditoriaMs = !vacio(mediaIdQr) && escritoEnMs === null ? await ultimaEscrituraDeQr(f.id) : null;
    salida.push({
      id: f.id, estado,
      venta: { mediaIdQr, escritoEnMs, auditoriaMs, cobroReal: venta?.get('cobroReal') },
      agendamiento: { cobroReal: agenda?.get('cobroReal') },
    });
  }
  return salida;
}

/** 1 lectura. `undefined` si el documento no existe. */
export async function cargarRecordatorios(): Promise<unknown> {
  const d = await getFirestore().doc(DOC_RECORDATORIOS).get();
  return d.exists ? d.get('items') : undefined;
}
