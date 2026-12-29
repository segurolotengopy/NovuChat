/**
 * EL PEDIDO TOMADO POR WHATSAPP LLEGA A «PEDIDOS» (PR-4, diseño del 28/10/2026).
 *
 * Cuando el flujo reporta que envió el QR (`qr_enviado`) con las líneas del
 * carrito, el servidor crea `tenants/{t}/pedidos/wa_<referencia saneada>`
 * RECALCULANDO los precios desde `tenants/{t}/catalogo`. Lo que el flujo diga de
 * precios o de total se ignora: del flujo salen solo identificadores,
 * cantidades y un detalle de texto. Es la misma garantía del checkout web.
 *
 * Dos piezas:
 *  - `armarPedidoWa`: PURA. Recibe los documentos del catálogo ya leídos.
 *  - `crearPedidoWa`: la escritura (`create()` con id determinista) y el cierre
 *    del pedido anterior (`reemplazado` / `cancelado`).
 *
 * LO QUE NO HACE, a propósito:
 *  - No suma el delivery: el total del flujo no lo incluye y el cotejo del pago
 *    sigue usando el monto del QR. El pedido guarda las dos cifras.
 *  - No frena el pago si los totales difieren: marca `totalDistinto`.
 *  - No descuenta stock (decisión del diseño).
 *  - No deja el NIT/CI en ningún otro lugar: `facturacion` vive solo dentro del
 *    pedido y nunca pasa por `registrar`, `logger` ni auditoría.
 *
 * El `tenantId` lo da quien llama (sale de la ruta autenticada de la ingesta),
 * jamás del cuerpo. Los ids de ítem son un solo segmento y se leen solo en
 * `tenants/${tenantId}/catalogo`.
 */
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { enmascarar, registrar } from '../../core/turno/bitacora.js';
import { tieneModulo, type FichaConCapacidades } from '../../registro.js';
import { idDeItemValido, lineaLimpia, notaLimpia, sePuedeComprar, ubicacionDeEntrega } from './comprable.js';

const db = () => getFirestore();

export const MAX_LINEAS_WA = 30;
export const MAX_UNIDADES_WA = 50;
export const MAX_DETALLE_WA = 120;
const MAX_NOMBRE = 80;
const MAX_DIRECCION = 200;
const MAX_NOMBRE_FACTURA = 80;
const MAX_DOCUMENTO = 20;
const MAX_ID_REFERENCIA = 60;
const TENANT_VALIDO = /^[a-z0-9][a-z0-9-]{2,59}$/;

export interface EntregaWa {
  tipo?: unknown; direccion?: unknown; ubicacion?: unknown; contacto?: unknown;
}

/**
 * Quién recibe o retira el pedido (nombre y celular que el cliente dio para la entrega). Dato no confiable:
 * el nombre pasa por `lineaLimpia`; el celular, tras quitar separadores (espacios, `+`, guion, paréntesis),
 * debe ser solo dígitos, entre 8 y 15. Sin nada válido devuelve null. Nunca pasa por `registrar` ni `logger`.
 */
export function contactoLimpio(v: unknown): { nombre?: string; celular?: string } | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const c = v as Record<string, unknown>;
  const nombre = lineaLimpia(c['nombre'], MAX_NOMBRE);
  const crudo = typeof c['celular'] === 'string' ? c['celular'].slice(0, 40).replace(/[\s+\-()]/g, '') : '';
  const celular = /^\d{8,15}$/.test(crudo) ? crudo : '';
  if (nombre === '' && celular === '') return null;
  return { ...(nombre ? { nombre } : {}), ...(celular ? { celular } : {}) };
}
export type DocsCatalogo = Record<string, Record<string, unknown> | undefined>;

export type MotivoSinPedido = 'sin_lineas' | 'monedas_mezcladas';

export interface PedidoWa {
  origen: 'whatsapp';
  conversacionId: string;
  telefonoEnmascarado: string;
  items: Array<Record<string, unknown>>;
  total: number;
  moneda: 'BOB' | 'USD' | 'ARS';
  costoEnvio: 0;
  entrega: 'envio' | 'retiro';
  direccion?: string;
  ubicacion?: { lat: number; lng: number };
  /** Nombre y celular de quien recibe o retira, saneados. Ausente si no llegó nada válido. */
  contacto?: { nombre?: string; celular?: string };
  referenciaQr: string;
  descartados?: string[];
  totalServidorCentavos: number;
  montoQrCentavos: number | null;
  totalDistinto: boolean;
  facturacion?: { nombre: string; documento: string };
  /** Solo en un pedido de catálogo externo (B5a): de dónde salieron las líneas. Ausente en el resto. */
  catalogo?: 'externo';
  /** La nota que escribió el cliente, a nivel de pedido (hasta 500 caracteres, texto plano). Ausente si no hubo; nunca vacía. */
  notaCliente?: string;
  estado: 'recibido';
}

/**
 * CATÁLOGO EXTERNO (NovuTienda, B5a, 09/11/2026).
 *
 * Lo decide el DATO `tenants/{t}/config/pedidos.catalogoExterno = { activo: true, monedas: ['BOB'|'ARS', …] }`
 * (solo lo escribe el servidor: las reglas no abren `config/pedidos` al cliente). Sin ese dato, `armarPedidoWa`
 * se comporta byte a byte como antes. Con él, una línea con la forma cerrada `LineaExterna` congela id, nombre,
 * precio y moneda tal como el flujo los declaró (vienen de la respuesta de NovuTienda, que no está en Firestore);
 * el servidor NO puede recalcularlos, pero sí acota, valida y recalcula subtotales y total.
 */
export interface ConfigCatalogoExterno { monedas: ReadonlyArray<'BOB' | 'ARS'> }
export const MAX_PRECIO_CENTAVOS_EXTERNO = 100_000_000; // 1.000.000 en unidades mayores
export const MAX_CANTIDAD_EXTERNA_CONTRATO = 1_000_000; // el contrato; MAX_UNIDADES_WA manda en el servidor
const ID_EXTERNO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const CLAVES_EXTERNAS = new Set(['externa', 'id', 'nombre', 'cantidad', 'precioCentavos', 'moneda', 'subtotalCentavos', 'detalle']);
export const idExternoValido = (id: unknown): id is string =>
  typeof id === 'string' && ID_EXTERNO.test(id) && !id.includes('__');
/** ¿Alguna línea declara la forma externa? Solo entonces vale la pena leer `config/pedidos`. */
export const hayLineasExternas = (lineas: unknown): boolean =>
  Array.isArray(lineas) && lineas.slice(0, MAX_LINEAS_WA).some((l) => typeof l === 'object' && l !== null && (l as Record<string, unknown>)['externa'] === true);
/** Lee el dato del tenant y lo valida; cualquier otra forma = no hay catálogo externo. */
export function configExternaDe(doc: unknown): ConfigCatalogoExterno | null {
  const ce = (typeof doc === 'object' && doc !== null ? (doc as Record<string, unknown>)['catalogoExterno'] : undefined) as Record<string, unknown> | undefined;
  if (typeof ce !== 'object' || ce === null || ce['activo'] !== true || !Array.isArray(ce['monedas'])) return null;
  const monedas = ce['monedas'].filter((m): m is 'BOB' | 'ARS' => m === 'BOB' || m === 'ARS');
  return monedas.length > 0 ? { monedas } : null;
}

export interface ResultadoArmado {
  pedido: PedidoWa | null;
  descartados: string[];
  motivo?: MotivoSinPedido;
}

/** La nota que el cliente escribió, a nivel de pedido (27/11/2026): texto plano, hasta este tope en caracteres. */
export const MAX_NOTA_WA = 500;

const centavos = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null;

/** NIT/CI: solo letras, dígitos y guion, hasta 20. Vacío = no hay facturación. */
function facturacionLimpia(v: unknown): { nombre: string; documento: string } | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const f = v as Record<string, unknown>;
  const documento = typeof f['documento'] === 'string'
    ? f['documento'].replace(/[^A-Za-z0-9-]/g, '').slice(0, MAX_DOCUMENTO) : '';
  if (documento === '') return null;
  return { nombre: lineaLimpia(f['nombre'], MAX_NOMBRE_FACTURA), documento };
}

/** El id del pedido: `wa_` + la referencia saneada a [A-Za-z0-9_-]{1,60}. null si no queda nada. */
export function idDePedidoWa(referencia: unknown): string | null {
  if (typeof referencia !== 'string') return null;
  const t = referencia.trim();
  // Si al sanear cambia algo, dos referencias distintas podrían chocar en un mismo id: se rechaza.
  if (t === '' || t.length > MAX_ID_REFERENCIA || !/^[A-Za-z0-9_-]+$/.test(t) || /^_+$/.test(t)) return null;
  return `wa_${t}`;
}

/** Los ids de ítem que vale la pena leer del catálogo (válidos, sin repetir, hasta el tope). */
export function idsDeLineas(lineas: unknown): string[] {
  const vistos = new Set<string>();
  if (!Array.isArray(lineas)) return [];
  for (const l of lineas.slice(0, MAX_LINEAS_WA)) {
    const id = (l as Record<string, unknown> | null)?.['id'];
    if (typeof id === 'string' && idDeItemValido(id)) vistos.add(id);
  }
  return [...vistos];
}

/**
 * Arma el pedido, PURA. `docsCatalogo` es lo leído de `tenants/{t}/catalogo`
 * por id: ausente o `undefined` = no existe; `activo` debe ser `true`.
 */
export function armarPedidoWa(
  lineas: unknown,
  entrega: unknown,
  facturacion: unknown,
  docsCatalogo: DocsCatalogo,
  referencia: unknown,
  telefono: unknown,
  montoQr: unknown,
  externo?: ConfigCatalogoExterno | null,
  sinCobro = false,
  nota?: unknown,
): ResultadoArmado {
  const crudas = Array.isArray(lineas) ? lineas.slice(0, MAX_LINEAS_WA) : [];
  const items: Array<Record<string, unknown>> = [];
  const descartados: string[] = [];
  const vistas = new Set<string>();
  let moneda: 'BOB' | 'USD' | 'ARS' | '' = '';
  let totalCent = 0;
  const esExterno = externo != null && crudas.some((x) => typeof x === 'object' && x !== null && (x as Record<string, unknown>)['externa'] === true);

  for (const cruda of esExterno ? [] : crudas) {
    if (typeof cruda !== 'object' || cruda === null) continue;
    const c = cruda as Record<string, unknown>;
    const id = c['id'];
    if (typeof id !== 'string' || !idDeItemValido(id)) continue;
    if (vistas.has(id)) continue;
    vistas.add(id);
    const crudo = c['cantidad'];
    const cantidad = typeof crudo === 'number' ? Math.trunc(crudo)
      : typeof crudo === 'string' && /^\d{1,3}$/.test(crudo.trim()) ? Number(crudo.trim()) : NaN;
    if (!Number.isFinite(cantidad) || cantidad < 1 || cantidad > MAX_UNIDADES_WA) {
      descartados.push(id); continue;
    }
    const d = Object.prototype.hasOwnProperty.call(docsCatalogo, id) ? docsCatalogo[id] : undefined;
    if (!d || d['activo'] !== true || !sePuedeComprar(d)) { descartados.push(id); continue; }
    const precio = d['precio'] as number;
    const m: 'BOB' | 'USD' = d['moneda'] === 'USD' ? 'USD' : 'BOB';
    if (moneda === '') moneda = m;
    else if (moneda !== m) return { pedido: null, descartados, motivo: 'monedas_mezcladas' };
    const subtotalCent = Math.round(precio * 100) * cantidad;
    totalCent += subtotalCent;
    const detalle = lineaLimpia(c['detalle'], MAX_DETALLE_WA);
    items.push({
      id,
      nombre: lineaLimpia(d['nombre'], MAX_NOMBRE),
      cantidad,
      precio,
      moneda: m,
      subtotal: subtotalCent / 100,
      ...(detalle ? { detalle } : {}),
    });
  }

  if (esExterno) {
    for (const cruda of crudas) {
      const c = cruda as Record<string, unknown>;
      const idCrudo = typeof c?.['id'] === 'string' ? (c['id'] as string).slice(0, 100) : '';
      const etiqueta = idCrudo === '' ? '(sin id)' : idCrudo;
      if (typeof cruda !== 'object' || cruda === null || Array.isArray(cruda) || c['externa'] !== true) { descartados.push(etiqueta); continue; }
      if (Object.keys(c).some((k) => !CLAVES_EXTERNAS.has(k))) { descartados.push(etiqueta); continue; }
      const id = c['id'];
      if (!idExternoValido(id)) { descartados.push(etiqueta); continue; }
      if (vistas.has(id)) { descartados.push(id); continue; }
      vistas.add(id);
      const cant = c['cantidad'];
      if (typeof cant !== 'number' || !Number.isInteger(cant) || cant < 1 || cant > MAX_CANTIDAD_EXTERNA_CONTRATO || cant > MAX_UNIDADES_WA) { descartados.push(id); continue; }
      const pc = c['precioCentavos'];
      if (typeof pc !== 'number' || !Number.isSafeInteger(pc) || pc <= 0 || pc > MAX_PRECIO_CENTAVOS_EXTERNO) { descartados.push(id); continue; }
      const m = c['moneda'];
      if ((m !== 'BOB' && m !== 'ARS') || !externo.monedas.includes(m)) { descartados.push(id); continue; }
      // Sin cobro (pedido_sin_cobro) solo existe la Argentina: otra moneda no es de este camino.
      if (sinCobro && m !== 'ARS') { descartados.push(id); continue; }
      if (m === 'ARS' && pc % 100 !== 0) { descartados.push(id); continue; }
      const nombre = lineaLimpia(c['nombre'], MAX_NOMBRE);
      if (nombre === '') { descartados.push(id); continue; }
      const sub = pc * cant;
      // Un subtotal declarado que no coincide con el cálculo del servidor: la línea no entra.
      if ('subtotalCentavos' in c && c['subtotalCentavos'] !== sub) { descartados.push(id); continue; }
      if (moneda === '') moneda = m;
      else if (moneda !== m) return { pedido: null, descartados, motivo: 'monedas_mezcladas' };
      totalCent += sub;
      const detalle = lineaLimpia(c['detalle'], MAX_DETALLE_WA);
      items.push({ id, nombre, cantidad: cant, precio: pc / 100, precioCentavos: pc, moneda: m, subtotal: sub / 100, externa: true, ...(detalle ? { detalle } : {}) });
    }
  }

  if (items.length === 0) return { pedido: null, descartados, motivo: 'sin_lineas' };

  const e = (typeof entrega === 'object' && entrega !== null ? entrega : { tipo: entrega }) as EntregaWa;
  const tipo: 'envio' | 'retiro' = e.tipo === 'envio' ? 'envio' : 'retiro';
  const direccion = tipo === 'envio' ? lineaLimpia(e.direccion, MAX_DIRECCION) : '';
  const ubicacion = ubicacionDeEntrega(e.ubicacion, tipo);
  const contacto = contactoLimpio(e.contacto);
  const factura = facturacionLimpia(facturacion);
  const montoQrCent = centavos(montoQr);
  const digitos = typeof telefono === 'string' ? telefono.replace(/[^0-9]/g, '') : '';
  const notaCliente = notaLimpia(nota, MAX_NOTA_WA);

  return {
    pedido: {
      origen: 'whatsapp',
      conversacionId: `wa_${digitos}`,
      telefonoEnmascarado: enmascarar(telefono),
      items,
      total: totalCent / 100,
      moneda: moneda as 'BOB' | 'USD' | 'ARS',
      costoEnvio: 0,
      entrega: tipo,
      ...(direccion ? { direccion } : {}),
      ...(ubicacion ? { ubicacion } : {}),
      ...(contacto ? { contacto } : {}),
      referenciaQr: typeof referencia === 'string' ? lineaLimpia(referencia, 150) : '',
      ...(descartados.length ? { descartados } : {}),
      totalServidorCentavos: totalCent,
      montoQrCentavos: montoQrCent,
      // Sin monto del QR no hay con qué comparar: queda marcado para revisar.
      // Solo en `pedido_sin_cobro` (Argentina) no hay monto con qué comparar y no es una diferencia.
      totalDistinto: esExterno && sinCobro ? montoQrCent !== null && montoQrCent !== totalCent : montoQrCent === null || montoQrCent !== totalCent,
      ...(esExterno ? { catalogo: 'externo' as const } : {}),
      ...(notaCliente ? { notaCliente } : {}),
      ...(factura ? { facturacion: factura } : {}),
      estado: 'recibido',
    },
    descartados,
  };
}

export type ResultadoEscritura =
  | { resultado: 'creado'; id: string }
  | { resultado: 'repetido'; id: string }
  | { resultado: 'sin_pedido'; motivo: MotivoSinPedido | 'modulo_apagado' | 'referencia_del_checkout' | 'referencia_invalida' | 'tenant_invalido' }
  | { resultado: 'error' };

export interface EntradaPedidoWa {
  tenantId: string;
  /** La ficha del tenant, que la ingesta ya tiene leída: sin lecturas extra. */
  ficha: FichaConCapacidades | null | undefined;
  referencia: unknown;
  telefono: unknown;
  montoQr: unknown;
  /** `pedido_sin_cobro`: pedido sin QR; exige catálogo externo habilitado. */
  sinCobro?: boolean;
  lineas: unknown;
  entrega: unknown;
  facturacion?: unknown;
  /** La referencia del QR abierto antes de este, si cambió el carrito. */
  referenciaAnterior?: unknown;
  /** El pedido `cat_…` del checkout web que este pedido de WhatsApp reemplaza (el cliente lo modificó en el chat). */
  reemplaza?: unknown;
  /** La nota del cliente a nivel de pedido: dato no confiable, `armarPedidoWa` la sanea y la recorta. */
  nota?: unknown;
}

const CAT_VALIDO = /^cat_[A-Za-z0-9_-]{1,56}$/;

const alreadyExists = (e: unknown): boolean => {
  const c = (e as { code?: unknown } | null)?.code;
  return c === 6 || c === 'already-exists' || c === 'ALREADY_EXISTS';
};

/**
 * Pasa un pedido `wa_` de `recibido` a `reemplazado` o `cancelado`. Solo si sigue en `recibido` y NovuTienda no puede
 * haberlo registrado ya (`confirmacionIncierta`, la escribe `confirmarPedidoExterno`).
 */
export async function cerrarPedidoWa(
  tenantId: string, referencia: unknown, nuevo: 'reemplazado' | 'cancelado', telefono?: unknown,
): Promise<boolean> {
  if (!TENANT_VALIDO.test(tenantId)) return false;
  const id = idDePedidoWa(referencia);
  if (!id) return false;
  const ref = db().doc(`tenants/${tenantId}/pedidos/${id}`);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.get('origen') !== 'whatsapp' || s.get('estado') !== 'recibido') return false;
    if (s.get('confirmacionIncierta') === true) return false;
    // Con teléfono, solo cierra el pedido de ESA conversación (una referencia repetida en otra no lo toca).
    if (telefono !== undefined) {
      const digitos = typeof telefono === 'string' ? telefono.replace(/[^0-9]/g, '') : '';
      if (s.get('conversacionId') !== `wa_${digitos}`) return false;
    }
    tx.update(ref, { estado: nuevo, [`${nuevo}En`]: Timestamp.now() });
    return true;
  });
}

/**
 * Pasa un pedido del checkout web (`cat_…`) de `recibido` a `reemplazado` porque el cliente lo modificó en el chat y
 * el QR salió con una referencia propia (`ped-…`). Solo si es del mismo tenant (la ruta lo fija), de la MISMA
 * conversación y sigue en `recibido`: uno en preparación o entregado no se toca, ni uno que NovuTienda pueda haber
 * registrado ya (`confirmacionIncierta`). Devuelve si lo cerró.
 */
export async function reemplazarPedidoCatalogo(
  tenantId: string, catId: unknown, telefono: unknown, porId: string,
): Promise<boolean> {
  if (!TENANT_VALIDO.test(tenantId)) return false;
  if (typeof catId !== 'string' || !CAT_VALIDO.test(catId)) return false;
  const digitos = typeof telefono === 'string' ? telefono.replace(/[^0-9]/g, '') : '';
  if (digitos === '') return false;
  const ref = db().doc(`tenants/${tenantId}/pedidos/${catId}`);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.get('origen') !== 'catalogo-web' || s.get('estado') !== 'recibido') return false;
    if (s.get('confirmacionIncierta') === true) return false;
    if (s.get('conversacionId') !== `wa_${digitos}`) return false;
    tx.update(ref, { estado: 'reemplazado', reemplazadoEn: Timestamp.now(), reemplazadoPor: porId });
    return true;
  });
}

/**
 * Aplica `reemplaza` si viene. Nunca lanza. Si el servidor lo niega (otro tenant o teléfono, ya en preparación, forma inválida)
 * deja un rastro `rechazado` y si falla deja `error_flujo`, ambos SIN id del pedido ni teléfono.
 */
async function aplicarReemplazo(e: EntradaPedidoWa, id: string): Promise<void> {
  if (typeof e.reemplaza !== 'string' || e.reemplaza === '') return;
  try {
    if (!(await reemplazarPedidoCatalogo(e.tenantId, e.reemplaza, e.telefono, id))) {
      await registrar(e.tenantId, { tipo: 'error_flujo', resultado: 'rechazado', codigo: 'pedido_cat_reemplazo_negado', detalle: 'no se marco como reemplazado el pedido del checkout web' });
    }
  } catch {
    try { await registrar(e.tenantId, { tipo: 'error_flujo', resultado: 'fallo', codigo: 'pedido_cat_reemplazo', detalle: 'no se pudo marcar como reemplazado el pedido del checkout web' }); } catch { /* nunca lanza */ }
  }
}

/**
 * Crea el pedido. Nunca lanza: si falla, deja un `error_flujo` SIN datos del
 * pedido (ni documento de facturación) y devuelve `error`; el cobro sigue.
 */
export async function crearPedidoWa(e: EntradaPedidoWa): Promise<ResultadoEscritura> {
  if (!TENANT_VALIDO.test(e.tenantId)) return { resultado: 'sin_pedido', motivo: 'tenant_invalido' };
  if (!tieneModulo(e.ficha, 'pedidos')) return { resultado: 'sin_pedido', motivo: 'modulo_apagado' };
  const ref = typeof e.referencia === 'string' ? e.referencia.trim() : '';
  if (ref.startsWith('cat_')) return { resultado: 'sin_pedido', motivo: 'referencia_del_checkout' };
  const id = idDePedidoWa(ref);
  if (!id) return { resultado: 'sin_pedido', motivo: 'referencia_invalida' };
  try {
    // Catálogo externo: solo si hay líneas con la forma externa Y el dato del tenant lo habilita. Sin lo uno o lo otro, el camino de siempre.
    const externo = hayLineasExternas(e.lineas)
      ? configExternaDe((await db().doc(`tenants/${e.tenantId}/config/pedidos`).get()).data())
      : null;
    // Sin QR no hay cobro que respalde el pedido: sin catálogo externo habilitado no se crea nada.
    if (e.sinCobro === true && !externo) return { resultado: 'sin_pedido', motivo: 'sin_lineas' };
    const ids = externo ? [] : idsDeLineas(e.lineas);
    const docs: DocsCatalogo = {};
    if (ids.length > 0) {
      const leidos = await db().getAll(...ids.map((i) => db().doc(`tenants/${e.tenantId}/catalogo/${i}`)));
      leidos.forEach((d, i) => { docs[ids[i] as string] = d.exists ? (d.data() as Record<string, unknown>) : undefined; });
    }
    const { pedido, motivo } = armarPedidoWa(
      e.lineas, e.entrega, e.facturacion, docs, ref, e.telefono, e.montoQr, externo, e.sinCobro === true, e.nota,
    );
    if (!pedido) return { resultado: 'sin_pedido', motivo: motivo as MotivoSinPedido };
    try {
      await db().doc(`tenants/${e.tenantId}/pedidos/${id}`).create({ ...pedido, creadoEn: Timestamp.now() });
    } catch (err) {
      if (alreadyExists(err)) {
        // Un reenvío del mismo QR: el reemplazo es idempotente (solo actúa sobre un `cat_` en `recibido`), así que un primer intento
        // que falló a medias se completa sin duplicar nada.
        await aplicarReemplazo(e, id);
        return { resultado: 'repetido', id };
      }
      throw err;
    }
    const anterior = typeof e.referenciaAnterior === 'string' ? e.referenciaAnterior.trim() : '';
    if (anterior !== '' && anterior !== ref) {
      // El pedido nuevo ya existe: un fallo al cerrar el anterior no lo deshace.
      try { await cerrarPedidoWa(e.tenantId, anterior, 'reemplazado', e.telefono); } catch {
        try { await registrar(e.tenantId, { tipo: 'error_flujo', resultado: 'fallo', codigo: 'pedido_wa_cierre', detalle: 'no se pudo cerrar el pedido anterior de WhatsApp' }); } catch { /* nunca lanza */ }
      }
    }
    await aplicarReemplazo(e, id);
    return { resultado: 'creado', id };
  } catch {
    try {
      await registrar(e.tenantId, { tipo: 'error_flujo', resultado: 'fallo', codigo: 'pedido_wa', detalle: 'no se pudo crear el pedido de WhatsApp' });
    } catch { /* nunca lanza */ }
    return { resultado: 'error' };
  }
}
