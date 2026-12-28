/**
 * INVARIANTE (botón de Andres, 24/12/2026, «Preguntar con botones»): un texto del cliente anula por código SOLO si `origin/main` (10c06345, fijado en `fixtures/pedido-con-qr-abierto.main-2026-12-24.js`) también lo anulaba.
 * Toda forma nueva pregunta con dos botones y no toca pedido, QR ni recepción; con dinero sin negar junto a la intención de anular, recepción. Cada frase, en tres estados. Teléfonos ficticios.
 */
import { tabla } from './anular-invariante-comun';

tabla(0, 3);
