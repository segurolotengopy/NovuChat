/**
 * =============================================================================
 * ¿PUEDE UN QR EMPEZAR A COBRAR AL GUARDARSE? — las comprobaciones, en una función pura
 * =============================================================================
 *
 * Decisión de Andres (22/12/2026, opción A): el QR que el comercio guarda en su consola
 * empieza a cobrar si pasa estas comprobaciones; si no, queda guardado EN PAUSA y se le dice
 * por qué. Son las mismas cuatro que aplica `scripts/plataforma/activar-cobro-real.mjs` al
 * encender a mano, con los mismos textos (`pruebas/modulos/cobros/activacion.test.ts` los
 * compara contra el script): una sola regla, dos puertas.
 *
 * Es una función pura: no lee ni escribe nada. Ningún texto afirma un pago: el QR solo decide
 * a qué cuenta paga el cliente; que el dinero entró lo confirma el banco, y el negocio.
 */

export interface EntradaActivacion {
  /** Documento donde vive el QR: el flujo que cobra. */
  documento: 'venta' | 'agendamiento';
  /** El `cobroReal` que se va a guardar (se usan `venceEl` y `montoFijo`). */
  cobroReal: { venceEl?: unknown; montoFijo?: unknown };
  /** `senaImporte` del documento de agendamiento (sin importe, `null` o `undefined`). */
  senaImporte: unknown;
  /** Fecha de hoy, `aaaa-mm-dd`. */
  hoy: string;
}

/** Vacío = el QR puede cobrar. Si no, cada texto es un motivo para dejarlo en pausa. */
export function motivosParaNoActivar(e: EntradaActivacion): string[] {
  const { documento, cobroReal: qr, senaImporte: importe, hoy } = e;
  const problemas: string[] = [];
  if (typeof qr.venceEl === 'string' && qr.venceEl !== '' && qr.venceEl < hoy) {
    problemas.push(`El QR venció el ${qr.venceEl}. Que el comercio cargue uno nuevo antes de encender el cobro.`);
  }
  if (documento === 'agendamiento' && !(Number.isInteger(importe) && (importe as number) > 0)) {
    problemas.push('La seña no tiene importe (`senaImporte`), así que el asistente no pediría nada. '
      + 'Cárguelo con `cargar-negocio.mjs` antes de encender.');
  }
  // QR de monto cerrado que no coincide con la seña: el banco cobraría otro monto.
  if (documento === 'agendamiento' && typeof qr.montoFijo === 'number' && qr.montoFijo !== importe) {
    problemas.push(`El QR cobra siempre ${qr.montoFijo} y la seña es de ${importe}. `
      + 'El banco le cobraría al cliente el monto del QR, el cotejo nunca cuadraría y cada reserva '
      + 'terminaría en una persona. Iguale la seña al QR, o que el comercio genere uno de monto abierto.');
  }
  // En una venta el total cambia con cada pedido: un QR de monto cerrado no puede cuadrar nunca.
  if (documento === 'venta' && typeof qr.montoFijo === 'number') {
    problemas.push(`Ese QR cobra siempre ${qr.montoFijo}, y en una venta el total cambia con cada `
      + 'pedido: el banco le cobraría al cliente ese monto y no el del pedido, el cotejo no cuadraría '
      + 'nunca y todas las ventas terminarían en una persona. Que el comercio genere uno de MONTO '
      + 'ABIERTO en su banco y lo vuelva a cargar en la consola.');
  }
  return problemas;
}

/** Instante en milisegundos de un `Timestamp` de Firestore (o de una fecha), o `null`. */
function milis(v: unknown): number | null {
  if (v && typeof (v as { toMillis?: unknown }).toMillis === 'function') {
    return (v as { toMillis: () => number }).toMillis();
  }
  if (v instanceof Date) return v.getTime();
  return null;
}

/**
 * NovuChat apagó este cobro a propósito (`activar-cobro-real.mjs --apagar`): hay `apagadoEn` y
 * es posterior a `activadoEn` (o no hay `activadoEn`). Guardar un QR nuevo NO lo vuelve a
 * encender: solo NovuChat lo reanuda.
 */
export function apagadoPorNovuChat(previo: { apagadoEn?: unknown; activadoEn?: unknown } | undefined | null): boolean {
  const apagado = milis(previo?.apagadoEn);
  if (apagado === null) return false;
  const activado = milis(previo?.activadoEn);
  return activado === null || apagado > activado;
}
