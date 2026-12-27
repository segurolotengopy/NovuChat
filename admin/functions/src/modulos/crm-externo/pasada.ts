/**
 * CRM EXTERNO: el armado real de la pasada horaria. Lo que es de otro módulo (la cuenta `crm-<tenant>` del miniCRM y
 * su enlace) llega inyectado desde `ganchos.ts`: este módulo no importa de `modulos/crm/`.
 */
import { getFirestore } from 'firebase-admin/firestore';
import { claveDeSecreto } from './claves.js';
import { crearFetchFijado, resolverDnsReal } from './envio.js';
import { crearLectorDeHoja } from './hoja.js';
import { replicarTodos } from './replicar.js';

export { CLAVES_CRM } from './claves.js';

export interface PiezasDelMiniCrm {
  correoCuentaCrm: (tenantId: string, proyecto: string) => string | null;
  tokenDeLaFunction: () => Promise<string>;
  archivoDeEnlace: (enlace: unknown) => string | null;
}

export const crearPasadaDeReplica = (p: PiezasDelMiniCrm) => async (inicioMs: number): Promise<void> => {
  await replicarTodos({
    db: getFirestore(),
    ahora: () => Date.now(),
    esperar: (ms) => new Promise((listo) => setTimeout(listo, ms)),
    fetch: crearFetchFijado(),
    resolverDns: resolverDnsReal,
    secretoDe: claveDeSecreto,
    archivoDeEnlace: p.archivoDeEnlace,
    lectorDe: (tenantId) => {
      const proyecto = process.env['CRM_PROYECTO_GCP'] || process.env['GCLOUD_PROJECT'] || '';
      const cuenta = p.correoCuentaCrm(tenantId, proyecto);
      return cuenta ? crearLectorDeHoja({ cuentaServicio: cuenta, tokenDeLaFunction: p.tokenDeLaFunction }) : null;
    },
  }, inicioMs);
};
