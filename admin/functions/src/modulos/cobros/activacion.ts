/**
 * =============================================================================
 * ¿PUEDE UN QR EMPEZAR A COBRAR AL GUARDARSE? — las comprobaciones, en una función pura
 * =============================================================================
 *
 * Decisión de Andres (22/12/2026, opción A): el QR que el comercio guarda en su consola
 * empieza a cobrar si pasa estas comprobaciones; si no, queda guardado EN PAUSA y se le dice
 * por qué. Son las mismas cuatro que aplica `scripts/plataforma/activar-cobro-real.mjs` al
 * encender a mano, con los mismos CÓDIGOS y las mismas condiciones
 * (`pruebas/modulos/cobros/activacion.test.ts` los compara contra el script): una sola regla,
 * dos puertas. Los textos son de cada puerta: el script habla con un operador; el mapa de
 * abajo (`TEXTO_DE_MOTIVO`) le habla al comercio, sin nombres internos.
 *
 * Es una función pura: no lee ni escribe nada. Ningún texto afirma un pago: el QR solo decide
 * a qué cuenta paga el cliente; que el dinero entró lo confirma el banco, y el negocio.
 */

/** Los motivos son CÓDIGOS estables; el texto para el comercio sale de `TEXTO_DE_MOTIVO`. */
export type MotivoPausa =
  | 'vencido' | 'senaSinImporte' | 'montoFijoDistinto' | 'montoFijoVenta'
  | 'pausadoPorNovuChat' | 'cambioDeCuenta';

/**
 * POLÍTICA (decisión final de Andres, pendiente): si el comercio guarda un QR de OTRA cuenta
 * sobre un cobro que ya cobraba, el cobro queda en pausa hasta que NovuChat lo confirme. Un
 * solo punto: cambiar a `false` deja que el QR de la otra cuenta siga cobrando.
 */
export const CAMBIO_DE_CUENTA_PAUSA = true;

/** Lo que se le dice al comercio. De usted, sin nombres internos, con el paso a seguir. */
export const TEXTO_DE_MOTIVO: Record<MotivoPausa, string> = {
  vencido: 'El QR que guardó ya venció. Genere uno nuevo en su banco, con la fecha más lejana '
    + 'que le permita, y guárdelo en esta pantalla.',
  senaSinImporte: 'Falta el importe de la seña. Cargue el importe de la seña en esta pantalla '
    + 'y vuelva a guardar el QR.',
  montoFijoDistinto: 'El QR que guardó tiene un importe fijo grabado y no es el mismo que el de '
    + 'la seña. Iguale el importe de la seña al del QR en esta pantalla, o genere en su banco un '
    + 'QR de monto abierto y guárdelo de nuevo.',
  montoFijoVenta: 'El QR que guardó tiene un importe fijo grabado, y en una venta el total cambia '
    + 'con cada pedido. Genere en su banco un QR de monto abierto y guárdelo de nuevo en esta pantalla.',
  pausadoPorNovuChat: 'NovuChat pausó el cobro de su negocio y es NovuChat quien lo reanuda. '
    + 'Si necesita ayuda, escríbanos desde «Reclamos».',
  cambioDeCuenta: 'Cambió la cuenta que recibe los pagos. Por seguridad, NovuChat lo confirma '
    + 'antes de volver a cobrar.',
};

const TEXTO_DESCONOCIDO = 'El cobro está en pausa. Escriba a NovuChat desde «Reclamos» para revisarlo.';

/** Los textos para el comercio de una lista de códigos; un código desconocido no rompe la pantalla. */
export function textosDeMotivos(codigos: readonly unknown[]): string[] {
  return codigos.map((c) =>
    (typeof c === 'string' && Object.prototype.hasOwnProperty.call(TEXTO_DE_MOTIVO, c))
      ? TEXTO_DE_MOTIVO[c as MotivoPausa] : TEXTO_DESCONOCIDO);
}

/** Fecha de hoy `aaaa-mm-dd` en La Paz (UTC-4 fijo, sin horario de verano). */
export function hoyEnLaPaz(ahoraMs: number = Date.now()): string {
  return new Date(ahoraMs - 4 * 3_600_000).toISOString().slice(0, 10);
}

export interface EntradaActivacion {
  /** Documento donde vive el QR: el flujo que cobra. */
  documento: 'venta' | 'agendamiento';
  /** El `cobroReal` que se va a guardar (se usan `venceEl` y `montoFijo`). */
  cobroReal: { venceEl?: unknown; montoFijo?: unknown; cuentas?: unknown };
  /** `senaImporte` del documento de agendamiento (sin importe, `null` o `undefined`). */
  senaImporte: unknown;
  /** Fecha de hoy en La Paz, `aaaa-mm-dd` (`hoyEnLaPaz`). */
  hoy: string;
}

/** Vacío = el QR puede cobrar. Si no, cada código es un motivo para dejarlo en pausa. */
export function motivosParaNoActivar(e: EntradaActivacion): MotivoPausa[] {
  const { documento, cobroReal: qr, senaImporte: importe, hoy } = e;
  const motivos: MotivoPausa[] = [];
  if (typeof qr.venceEl === 'string' && qr.venceEl !== '' && qr.venceEl < hoy) motivos.push('vencido');
  if (documento === 'agendamiento' && !(Number.isInteger(importe) && (importe as number) > 0)) {
    motivos.push('senaSinImporte');
  }
  // QR de monto cerrado que no coincide con la seña: el banco cobraría otro monto.
  if (documento === 'agendamiento' && typeof qr.montoFijo === 'number' && qr.montoFijo !== importe) {
    motivos.push('montoFijoDistinto');
  }
  // En una venta el total cambia con cada pedido: un QR de monto cerrado no puede cuadrar nunca.
  if (documento === 'venta' && typeof qr.montoFijo === 'number') motivos.push('montoFijoVenta');
  return motivos;
}

/** Instante en milisegundos de un `Timestamp` de Firestore (o de una fecha), o `null`. */
function milis(v: unknown): number | null {
  if (v && typeof (v as { toMillis?: unknown }).toMillis === 'function') {
    const m = (v as { toMillis: () => number }).toMillis();
    return Number.isFinite(m) ? m : null;
  }
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.getTime() : null;
  return null;
}

/**
 * NovuChat pausó este cobro a propósito (`activar-cobro-real.mjs --apagar`). ANTE LA DUDA,
 * PAUSA: guardar un QR nuevo no reenciende lo que NovuChat apagó; solo NovuChat lo reanuda.
 * Es pausa si: la marca `pausadoPorNovuChat` es `true`; hay `apagadoEn` de un tipo inesperado;
 * `apagadoEn` es mayor O IGUAL que `activadoEn`; o hay `apagadoEn` y no `activadoEn`.
 */
export function apagadoPorNovuChat(
  previo: { pausadoPorNovuChat?: unknown; apagadoEn?: unknown; activadoEn?: unknown } | undefined | null,
): boolean {
  if (previo?.pausadoPorNovuChat === true) return true;
  const crudo = previo?.apagadoEn;
  if (crudo === undefined || crudo === null) return false;
  const apagado = milis(crudo);
  if (apagado === null) return true;
  const activado = milis(previo?.activadoEn);
  return activado === null || apagado >= activado;
}

/** Cuentas destino comparables: solo dígitos, sin vacías ni repetidas, en orden. */
function cuentasNormalizadas(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map((c) => String(c ?? '').replace(/\D/g, '')).filter((c) => c !== ''))].sort();
}

/**
 * ¿El QR nuevo cobra en OTRA cuenta que el que había? Sin cobro previo, `false`: no hay nada
 * que cambiar. Con cobro previo, cualquier diferencia entre los conjuntos de cuentas cuenta
 * (también si el previo no traía cuentas legibles: ante la duda, cambió).
 */
export function cambiaLaCuenta(
  previo: { cuentas?: unknown } | undefined | null, nuevo: { cuentas?: unknown } | undefined | null,
): boolean {
  if (!previo) return false;
  const a = cuentasNormalizadas(previo.cuentas);
  const b = cuentasNormalizadas(nuevo?.cuentas);
  return a.length !== b.length || a.some((c, i) => c !== b[i]);
}

export interface EntradaPausa extends EntradaActivacion {
  /** El `cobroReal` que había antes, si había. */
  previo: {
    activo?: unknown; cuentas?: unknown; pausadoPorNovuChat?: unknown; apagadoEn?: unknown;
    activadoEn?: unknown; motivosPausa?: unknown;
  } | undefined | null;
  /** Política de cambio de cuenta; por defecto la constante. Las pruebas ejercen los dos valores. */
  pausaPorCambioDeCuenta?: boolean;
}

/** Todos los motivos para dejar el QR en pausa; vacío = cobra. `cambiaCuenta` va aparte, para la auditoría. */
export function motivosDePausa(e: EntradaPausa): { motivos: MotivoPausa[]; cambiaCuenta: boolean } {
  const motivos = motivosParaNoActivar(e);
  if (apagadoPorNovuChat(e.previo)) motivos.push('pausadoPorNovuChat');
  const cambiaCuenta = cambiaLaCuenta(e.previo, e.cobroReal);
  if ((e.pausaPorCambioDeCuenta ?? CAMBIO_DE_CUENTA_PAUSA)) {
    // La pausa por cambio de cuenta NO se levanta guardando otra vez el mismo QR: si el cobro
    // ya quedó en pausa por eso, sigue hasta que NovuChat lo confirme (el script lo reanuda).
    const yaPausadoPorCuenta = Array.isArray(e.previo?.motivosPausa)
      && (e.previo?.motivosPausa as unknown[]).includes('cambioDeCuenta');
    // «Alguna vez cobró», no «cobra ahora»: si bastara con que hoy esté en pausa, se podría
    // provocar una pausa cualquiera (seña en 0, un QR de monto fijo) y después guardar el QR de
    // otra cuenta sin que salte esta (revisión de seguridad, segunda ronda, 22/12/2026). El
    // primer QR de un comercio, que nunca cobró, no tiene `activadoEn` y sigue cobrando al guardar.
    const algunaVezCobro = e.previo?.activo === true
      || (e.previo?.activadoEn !== undefined && e.previo?.activadoEn !== null);
    if (yaPausadoPorCuenta || (cambiaCuenta && algunaVezCobro)) motivos.push('cambioDeCuenta');
  }
  return { motivos, cambiaCuenta };
}
