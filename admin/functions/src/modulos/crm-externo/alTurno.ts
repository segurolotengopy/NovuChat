/**
 * CRM EXTERNO, gancho `despuesDelTurno`: qué eventos anota la ingesta para el CRM propio (21/12/2026).
 *
 * PURO: recibe lo que la ingesta ya sabe del turno y devuelve la lista de eventos; no lee ni escribe. Con el
 * módulo apagado, o con un teléfono que no es E.164, devuelve `[]`. El tipo de entrada NO tiene `riesgo` ni
 * `texto`: la protección de la conversación y el texto del cliente nunca llegan hasta aquí.
 */
import { tieneModulo, type FichaConCapacidades } from '../../registro.js';
import { idDeEvento, nombreSaneado, VIGENCIA_SALIDA_MS, type DocumentoDeSalida } from './contrato.js';

export type RamaDelTurno = 'contado' | 'cortado' | 'bloqueado';

export interface EntradaCrmDelTurno {
  tenantId: string;
  ficha: FichaConCapacidades | null | undefined;
  rama: RamaDelTurno;
  telefono: string;
  direccion: 'entrante' | 'saliente';
  ahoraMs: number;
  idMeta?: string;
  nombreContacto?: string;
  origenVentana: 'anuncio' | 'directo';
  adId?: string;
  conversacionNueva: boolean;
  conversacionDesdeMs: number | null;
  evento?: string;
  /** Con `no_contactar`: el cliente lo pidió, o no se puede saber (`pedidoDeBaja.ts`). Con `false` no sale nada. */
  pidioNoContactar: boolean;
  aviso: 'operador' | 'bloqueado' | null;
  respuestaCampana?: 'si' | 'no';
  campanaEnvioId?: string;
  resultadoDeCampana: string | null;
}

export interface EventoCrmEnCola extends DocumentoDeSalida {
  eventId: string;
  venceMs: number;
}

export function eventosCrmDelTurno(e: EntradaCrmDelTurno): EventoCrmEnCola[] {
  if (!tieneModulo(e.ficha, 'crm-externo')) return [];
  if (typeof e.telefono !== 'string' || !/^[1-9][0-9]{7,14}$/.test(e.telefono)) return [];

  if (!Number.isFinite(e.ahoraMs)) return [];
  const nombre = nombreSaneado(e.nombreContacto);
  const venceMs = e.ahoraMs + VIGENCIA_SALIDA_MS;
  if (!Number.isFinite(venceMs)) return [];
  // Sin idMeta ni campaña no se ancla a la hora del turno (cada reintento daría otro id): se ancla al inicio de la conversación o no se emite.
  const desdeFinito = typeof e.conversacionDesdeMs === 'number' && Number.isFinite(e.conversacionDesdeMs) ? e.conversacionDesdeMs : null;
  const anclaCampana = e.campanaEnvioId ?? e.idMeta ?? (desdeFinito !== null ? `c${desdeFinito}` : null);
  const anclaNoContactar = e.idMeta ?? (desdeFinito !== null ? `c${desdeFinito}` : null);
  const salida: EventoCrmEnCola[] = [];
  const agregar = (d: DocumentoDeSalida, ancla: string): void => {
    salida.push({
      ...d,
      ...(nombre !== undefined ? { nombre } : {}),
      eventId: idDeEvento(e.tenantId, d.tipo, e.telefono, ancla),
      venceMs,
    });
  };
  const contado = e.rama === 'contado';
  const entrante = e.direccion === 'entrante';

  // 1. Contacto visto: abre una conversación nueva.
  if (contado && entrante && e.conversacionNueva === true && desdeFinito !== null) {
    const anuncio = e.origenVentana === 'anuncio';
    agregar({
      tipo: 'contact.seen',
      ocurridoEnMs: desdeFinito,
      telefono: e.telefono,
      fuente: anuncio ? 'meta_ad' : 'whatsapp',
      ...(anuncio && e.adId ? { adId: e.adId } : {}),
    }, String(desdeFinito));
  }
  // 2. No contactar: solo si lo pidió el cliente. Una derivación a una persona no se avisa.
  if (contado && e.evento === 'no_contactar' && e.pidioNoContactar && anclaNoContactar !== null) {
    agregar({ tipo: 'consent.updated', ocurridoEnMs: e.ahoraMs, telefono: e.telefono, noContactar: true },
      'nc:' + anclaNoContactar);
  }
  // 3. Baja de una campaña: en toda rama, porque protege a la persona.
  if (e.evento === 'campana_respuesta' && entrante && e.respuestaCampana === 'no' && e.resultadoDeCampana === 'baja' && anclaCampana !== null) {
    agregar({ tipo: 'consent.updated', ocurridoEnMs: e.ahoraMs, telefono: e.telefono, optInMarketing: false },
      'no:' + anclaCampana);
  }
  // 4. Permiso de campaña (decisión de Andres, 27/12/2026): solo en un turno contado. El emisor relee las bajas antes de enviarlo.
  if (contado && e.evento === 'campana_respuesta' && entrante && e.respuestaCampana === 'si' && e.resultadoDeCampana === 'respuesta' && anclaCampana !== null) {
    agregar({ tipo: 'consent.updated', ocurridoEnMs: e.ahoraMs, telefono: e.telefono, optInMarketing: true },
      'si:' + anclaCampana);
  }
  // 5. Uso extendido: pasar con recepción.
  if (contado && e.aviso === 'operador' && desdeFinito !== null) {
    agregar({ tipo: 'handoff.requested', ocurridoEnMs: e.ahoraMs, telefono: e.telefono, motivo: 'uso_extendido' },
      `op:${desdeFinito}`);
  }
  return salida;
}
