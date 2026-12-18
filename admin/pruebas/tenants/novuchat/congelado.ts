/**
 * LA COPIA CONGELADA DE LA RED DE PARIDAD DEL CHAT DE NOVUCHAT: el unico lugar donde viven su nombre y su sha256.
 * NO se edita a mano: `node admin/pruebas/tenants/novuchat/recongelar.mjs` copia el JSON versionado a `admin/pruebas/fixtures/`, calcula el sha256 y reescribe este archivo (ver `PARIDAD.md`, «Como se recongela»).
 *
 * ESTADO: PROVISIONAL. Es el `chat-novuchat.novuchat.json` de origin/main 2ba1f76a (18/12/2026), tomado antes de que se fusionen el arreglo de QA del chat (rama `chat/arreglo-qa-silvana-18-12`) y el PR 1358 del miniCRM.
 * Hay que recongelar cuando ambos esten fusionados y publicados; mientras tanto la red solo sirve para desarrollar y probar sus dientes.
 */
export const CONGELADO = {
  /** Nombre del archivo bajo `admin/pruebas/fixtures/`. */
  archivo: 'chat-novuchat.vivo-congelado-2026-12-18.json',
  /** sha256 de sus bytes. */
  sha256: 'd25d727feacf87a5fc64618c67296c75f679bc8163b03898f1cf80d39da2e195',
  /** De donde salio (para leerlo en una diferencia). */
  origen: 'origin/main 2ba1f76a (18/12/2026)',
  /** Cuantos nodos tiene. */
  nodos: 82,
  /** `true` mientras no sea la copia definitiva (ver arriba). */
  provisional: true,
} as const;
