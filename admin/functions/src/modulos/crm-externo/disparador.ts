/**
 * CRM EXTERNO: el disparador de la bandeja (PR 1b). `onDocumentCreated`, nunca `onDocumentWritten`: el emisor
 * actualiza el mismo documento y se reentraría. Sin `retry: true` (ver `emisor.ts`): lo que falla queda marcado
 * `porReintentar` y lo toma la pasada horaria.
 */
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { REGION } from '../../core/region.js';
import { CLAVES_CRM, claveDeSecreto } from './claves.js';
import { procesarEventoCrm } from './emisor.js';
import { crearFetchFijado, resolverDnsReal } from './envio.js';

export const emitirEventoCrm = onDocumentCreated(
  { document: 'tenants/{tenantId}/salidaCrm/{eventId}', region: REGION, secrets: [CLAVES_CRM], timeoutSeconds: 30, maxInstances: 5 },
  async (evento) => {
    const { tenantId, eventId } = evento.params;
    try {
      await procesarEventoCrm({
        db: getFirestore(), tenantId, eventId, ahoraMs: Date.now(),
        fetch: crearFetchFijado(), resolverDns: resolverDnsReal, secretoDe: claveDeSecreto,
      });
    } catch {
      // Nunca el error crudo. El evento ya quedó `porReintentar` (o con la reserva, que vence).
      logger.warn('crm-externo: el envío quedó para la pasada horaria', { tenantId });
    }
  },
);
