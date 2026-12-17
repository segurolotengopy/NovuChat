import type { IdCampo } from '../../../../functions/src/central/campos-del-asistente';

/**
 * Qué campo de Configuración (`campos-del-asistente.ts`) gobierna a cada clave de los
 * bloques de `ConfiguracionModulo.tsx`. Es PRESENTACIÓN: ocultar un campo no lo borra.
 * La seña (importe y retención) es un solo campo del asistente: `sena`.
 */
export const CAMPO_DEL_ASISTENTE_DE_CLAVE: Readonly<Record<string, Readonly<Record<string, IdCampo>>>> = {
  agendamiento: { senaImporte: 'sena', senaMinutosRetencion: 'sena' },
  venta: { costoDelivery: 'costoDelivery', recargoFlota: 'recargoFlota' },
};

/**
 * Las claves del bloque `vertical` que se pintan (y se guardan) con estos campos visibles.
 * `visibles === null` (todavía carga) o un bloque desconocido: ninguna. Un bloque sin
 * claves visibles no se pinta.
 */
export function bloquesVisibles(vertical: string, visibles: ReadonlySet<IdCampo> | null): string[] {
  const mapa = CAMPO_DEL_ASISTENTE_DE_CLAVE[vertical];
  if (!mapa || visibles === null) return [];
  return Object.keys(mapa).filter((clave) => visibles.has(mapa[clave]!));
}
