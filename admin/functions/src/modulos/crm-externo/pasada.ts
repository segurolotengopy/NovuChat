/**
 * CRM EXTERNO: el armado real de la pasada horaria. Lo que es de otro módulo (la cuenta `crm-<tenant>` del miniCRM y
 * su enlace) llega inyectado desde `ganchos.ts`: este módulo no importa de `modulos/crm/`.
 */
import { getFirestore } from 'firebase-admin/firestore';
import { claveDeSecreto } from './claves.js';
import { crearFetchFijado, resolverDnsReal } from './envio.js';
import { crearLectorDeHoja } from './hoja.js';
import { replicarTodos } from './replicar.js';
import { CONTRATO, PROYECTO } from '../../plataforma/alertaContenido.js';
import { almacenFirestore, procesarEvento } from '../../plataforma/alertaOperativa.js';

export { CLAVES_CRM } from './claves.js';

export interface PiezasDelMiniCrm {
  correoCuentaCrm: (tenantId: string, proyecto: string) => string | null;
  tokenDeLaFunction: () => Promise<string>;
  archivoDeEnlace: (enlace: unknown) => string | null;
}

/** Un aviso por día, que entra al resumen diario por correo. Solo un número: ni comercio ni contacto. */
export async function avisarRetirosViejos(cuantos: number, ahoraMs: number): Promise<void> {
  const ocurrido = `${new Date(ahoraMs).toISOString().slice(0, 19)}Z`;
  await procesarEvento({
    aviso: {
      contrato: CONTRATO, proyecto: PROYECTO, nivel: 'aviso', enlace: null, ocurrido_en: ocurrido,
      asunto: 'Retiros del CRM pendientes hace más de 10 días',
      que_paso: `Hay ${cuantos} retiros de contactos que el CRM no confirmó en más de 10 días.`,
      que_se_espera_de_andres: 'Pedir que se revise la conexión con el CRM y se completen los retiros pendientes.',
      id_unico: `crm-retiros-viejos-${ocurrido.slice(0, 10)}`,
    },
    tipo_error: 'crm_retiros_viejos', flujo: '', nodo: '', saneado: false,
  }, { almacen: almacenFirestore(), enviar: null, ahoraMs });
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
    avisarViejos: (n) => avisarRetirosViejos(n, Date.now()),
    lectorDe: (tenantId) => {
      const proyecto = process.env['CRM_PROYECTO_GCP'] || process.env['GCLOUD_PROJECT'] || '';
      const cuenta = p.correoCuentaCrm(tenantId, proyecto);
      return cuenta ? crearLectorDeHoja({ cuentaServicio: cuenta, tokenDeLaFunction: p.tokenDeLaFunction }) : null;
    },
  }, inicioMs);
};
