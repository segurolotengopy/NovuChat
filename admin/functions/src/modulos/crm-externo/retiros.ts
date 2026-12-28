/**
 * CRM EXTERNO: retirar contactos del CRM (`contact.withdrawn`). Lo usa la pasada horaria (`replicar.ts`).
 *
 * `tenants/{t}/retirosCrm/{huella del teléfono}` es el pedido y, para siempre, la constancia: mientras exista, ese contacto
 * no vuelve a salir (ni filas ni eventos). El teléfono está solo hasta que el CRM confirma. Lo crea la protección de la
 * conversación, solo si el contacto PUDO haberse copiado, o `scripts/modulos/crm-externo/retirar-contacto.mjs`.
 *
 * `crmExterno/copiados` guarda qué contactos pudieron llegar al CRM: `{ datos: huellas cortas, hasta }`. Se junta de la
 * bandeja (que vence a los 7 días) y de las filas enviadas.
 *
 * INTERRUPTOR: `plataforma/crmExterno.retiroActivo`. Apagado no se envía, no se anota y no se junta nada; lo ya retirado se
 * sigue respetando. Registro: solo conteos y códigos.
 */
import type { Firestore, Timestamp } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import {
  MOTIVO_SUPRIMIDO, RE_TELEFONO_RETIRO, TIEMPO_MAXIMO_MS, cuerpoDeRetiro, formasDelTelefono, huellaDeTelefono, leerRetiro, nuevoRetiro,
} from './contrato.js';
import { ESPERA_ENTRE_ENVIOS_MS, destinoDelComercio, enviarFirmado, type DepsDestino } from './envio.js';

export const TOPE_DE_RETIROS = 40;
export const FALLOS_SEGUIDOS_DE_RETIRO = 5;
const TOPE_DE_COSECHA = 1000;
/** 17 bytes cada una: por debajo del MiB de un documento. */
export const TOPE_DE_COPIADOS = 50_000;
const LARGO_CORTO = 16;

export interface DepsRetiros extends DepsDestino {
  db: Firestore;
  ahora: () => number;
  esperar: (ms: number) => Promise<void>;
  fetch: typeof fetch;
}

export interface ResumenDeRetiros {
  atascadas: number;
  retirosEnviados?: number;
  retirosPendientes?: number;
  retirosSinBorrar?: number;
  retirosPorCodigo?: Record<string, number>;
}

export interface Retiros {
  activo: boolean;
  /** Teléfonos con `riesgoEn`, ya leídos; sin leer con el interruptor apagado. */
  enRiesgo?: Set<string>;
  protegidos: Set<string>;
  retirado: (telefono: string) => boolean;
  /** Anota que ese contacto (su huella) pudo llegar al CRM. */
  copiado: (huella: string) => void;
  /** Anota los retiros que falten y envía los pendientes. Cada uno se intenta una vez por pasada. */
  enviar: () => Promise<void>;
  cerrar: () => Promise<void>;
}

interface Pendiente { eventId: string; pedidoEnMs: number; telefono: string; intentos: number }

export async function abrirRetiros(
  d: DepsRetiros, tenantId: string, activo: boolean, plazo: number, r: ResumenDeRetiros,
): Promise<Retiros> {
  const coleccion = d.db.collection(`tenants/${tenantId}/retirosCrm`);
  const retirados = new Set<string>();
  const pendientes = new Map<string, Pendiente>();
  for (const x of (await coleccion.get()).docs) {
    retirados.add(x.id);
    if (x.get('estado') !== 'pendiente') continue;
    pendientes.set(x.id, {
      eventId: String(x.get('eventId')), pedidoEnMs: (x.get('pedidoEn') as Timestamp).toMillis(), telefono: String(x.get('telefono')),
      intentos: Number(x.get('intentos')) || 0,
    });
  }
  const retirado = (t: string): boolean => formasDelTelefono(t).some((x) => retirados.has(huellaDeTelefono(tenantId, x)));
  const nada = async (): Promise<void> => {};
  if (!activo) return { activo, protegidos: new Set(), retirado, copiado: () => {}, enviar: nada, cerrar: nada };

  const enRiesgo = new Set<string>();
  const protegidos = new Set<string>();
  for (const x of (await d.db.collection(`tenants/${tenantId}/conversaciones`).orderBy('riesgoEn').select('riesgoEn').get()).docs) {
    for (const t of formasDelTelefono(x.id.replace(/\D/g, ''))) {
      enRiesgo.add(t);
      if (x.get('riesgoEn') && RE_TELEFONO_RETIRO.test(t)) protegidos.add(t);
    }
  }

  const refCopiados = d.db.doc(`tenants/${tenantId}/crmExterno/copiados`);
  const guardado = (await refCopiados.get()).data();
  const copiados = new Set(typeof guardado?.['datos'] === 'string' ? guardado['datos'].split(',').filter((x) => x !== '') : []);
  let hasta = guardado?.['hasta'] as Timestamp | undefined;
  let cambio = false;
  const copiado = (huella: string): void => {
    const h = huella.slice(0, LARGO_CORTO);
    if (copiados.has(h)) return;
    if (copiados.size >= TOPE_DE_COPIADOS) {
      logger.error('crm-externo: no cabe la constancia de más contactos copiados', { tenantId, codigo: 'copiados_al_tope' });
      return;
    }
    copiados.add(h);
    cambio = true;
  };
  // Lo que la bandeja entregó (o pudo entregar) desde la pasada anterior. Lo recién tocado se vuelve a leer: no se pierde un empate.
  let consulta = d.db.collection(`tenants/${tenantId}/salidaCrm`).orderBy('actualizadoEn');
  if (hasta) consulta = consulta.startAt(hasta);
  for (const x of (await consulta.limit(TOPE_DE_COSECHA).select('telefono', 'estado', 'motivo', 'pudoLlegar', 'actualizadoEn').get()).docs) {
    const entregado = ['enviado', 'duplicado'].includes(String(x.get('estado'))) && x.get('motivo') !== MOTIVO_SUPRIMIDO;
    if (entregado || x.get('pudoLlegar') === true) copiado(huellaDeTelefono(tenantId, String(x.get('telefono'))));
    const visto = x.get('actualizadoEn') as Timestamp;
    if (!hasta || !visto.isEqual(hasta)) { hasta = visto; cambio = true; }
  }

  const intentados = new Set<string>();
  const porCodigo: Record<string, number> = {};
  const fallo = (codigo: string): void => {
    porCodigo[codigo] = (porCodigo[codigo] ?? 0) + 1;
    r.atascadas++;
  };
  let detenido = false;
  let seguidos = 0;

  const anotar = async (): Promise<void> => {
    for (const t of protegidos) {
      const h = huellaDeTelefono(tenantId, t);
      if (retirados.has(h) || !copiados.has(h.slice(0, LARGO_CORTO))) continue;
      const nuevo = nuevoRetiro(tenantId, t, d.ahora());
      try {
        await coleccion.doc(h).create(nuevo);
      } catch (e) {
        if ((e as { code?: unknown }).code === 6) retirados.add(h); // lo acaba de pedir el script: sale en la próxima pasada
        else fallo('sin_anotar');
        continue;
      }
      retirados.add(h);
      pendientes.set(h, { eventId: nuevo.eventId, pedidoEnMs: nuevo.pedidoEn.getTime(), telefono: t, intentos: 0 });
    }
  };

  const enviar = async (): Promise<void> => {
    await anotar();
    // Primero los que menos fallaron: uno que siempre falla no deja sin salir a los demás.
    const enOrden = [...pendientes].filter(([h]) => !intentados.has(h)).sort(([, a], [, b]) => a.intentos - b.intentos);
    if (enOrden.length === 0 || detenido) return;
    const destino = await destinoDelComercio(d, tenantId);
    if (!destino.ok) { fallo(destino.motivo ?? destino.estado); detenido = true; return; }
    for (const [h, p] of enOrden) {
      if (detenido || intentados.size >= TOPE_DE_RETIROS || d.ahora() + ESPERA_ENTRE_ENVIOS_MS + TIEMPO_MAXIMO_MS > plazo) break;
      await d.esperar(ESPERA_ENTRE_ENVIOS_MS);
      intentados.add(h);
      const envio = await enviarFirmado(d.fetch, destino, cuerpoDeRetiro(p.eventId, p.pedidoEnMs, p.telefono), d.ahora());
      const { confirmado: hecho, sinBorrar } = 'status' in envio ? leerRetiro(envio.status, envio.texto) : { confirmado: false, sinBorrar: false };
      const codigo = 'codigo' in envio ? envio.codigo : `http_${envio.status}`;
      if (!hecho) {
        fallo(codigo);
        // La clave, la dirección o el ritmo no sirven para ninguno: los demás quedan para la próxima pasada.
        if (/^http_(3\d\d|401|403|429)$/.test(codigo) || ++seguidos >= FALLOS_SEGUIDOS_DE_RETIRO) detenido = true;
      } else {
        seguidos = 0;
        r.retirosEnviados = (r.retirosEnviados ?? 0) + 1;
        if (sinBorrar) r.retirosSinBorrar = (r.retirosSinBorrar ?? 0) + 1;
        pendientes.delete(h);
      }
      try {
        await coleccion.doc(h).update(hecho
          ? { estado: 'hecho', telefono: FieldValue.delete(), ultimoCodigo: FieldValue.delete() }
          : { intentos: FieldValue.increment(1), ultimoCodigo: codigo });
      } catch {
        fallo('sin_guardar'); // se repite con el mismo id, y el CRM lo descarta por repetido
      }
    }
  };

  const cerrar = async (): Promise<void> => {
    if (pendientes.size > 0) r.retirosPendientes = pendientes.size;
    if (cambio) await refCopiados.set({ datos: [...copiados].join(','), ...(hasta ? { hasta } : {}) });
    const conFallos = Object.keys(porCodigo).length > 0;
    if (conFallos) r.retirosPorCodigo = porCodigo;
    if (!conFallos && !r.retirosSinBorrar) return;
    await d.db.doc(`tenants/${tenantId}/crmExterno/replica`).set({
      ...(conFallos ? { retirosPorCodigo: Object.fromEntries(Object.entries(porCodigo).map(([k, n]) => [k, FieldValue.increment(n)])) } : {}),
      ...(r.retirosSinBorrar ? { retirosSinBorrar: FieldValue.increment(r.retirosSinBorrar) } : {}),
    }, { merge: true });
  };

  return { activo, enRiesgo, protegidos, retirado, copiado, enviar, cerrar };
}
