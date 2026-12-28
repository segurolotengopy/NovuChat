/**
 * EL TECHO DE LAS EXCEPCIONES DE LA MIGRACIÓN, fijado aparte para que un tope no suba en silencio: subir `TOPE` en `excepciones.ts` obliga
 * a tocar TAMBIÉN este archivo (la prueba exige `TOPE <= TOPE_MAXIMO` y `ALTA === ALTA_FIJADA`). Constantes LITERALES, a propósito.
 *
 * ATENCIÓN: cambiar cualquiera de estas constantes exige pasar por el agente `seguridad` y una decisión escrita de Andres.
 * Bajar `TOPE_MAXIMO` cuando baje el tope real es lo esperado.
 */
export const ALTA_FIJADA = '2026-11-12';
export const TOPE_MAXIMO = 21; // 28/12/2026: 42 → 21, la cuenta real
/** La fecha de la renovación única (`renovacion.ts`): moverla obliga a tocar también este archivo. */
export const RENOVACION_FIJADA = '2026-12-28';
/** La fecha de cada tanda de la renovación única (`TANDAS`) y cuántas renovadas admite cada registro (`TOPE_DE_RENOVADAS`): iguales a las de `renovacion.ts`. */
export const TANDAS_FIJADAS = {
  'bellido-a-y-onboarding': '2027-02-16',
  'captacion-minima': '2027-02-23',
  'demo-a': '2027-03-02',
  'demo-b-y-ceami': '2027-03-05',
  'qtaco': '2027-03-09',
  'chat-novuchat': '2027-03-11',
  'bellido-b': '2027-03-12',
  'venta-digital-flujos': '2027-03-16',
  'venta-digital-avisos': '2027-03-18',
  'venta-digital-datos': '2027-03-23',
  'utilidades-de-nodo': '2027-03-24',
} as const;
export const TOPE_DE_RENOVADAS_FIJADO = { migracion: 21, baja: 6, identidad: 7, catalogo: 8, nombres: 42 } as const;
