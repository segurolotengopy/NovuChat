/**
 * COPIA MÍNIMA del esquema `WebhookEventSchema` / `LeadSyncedRowSchema` del receptor del CRM (proyecto aparte,
 * `api/src/routes/webhooks.ts`), tomada el 27/12/2026 (`contact.withdrawn`, el 28/12) y escrita a mano porque aquí no está `zod`. Solo sirve para
 * validar lo que NovuChat arma: si el receptor cambia su esquema, esta copia se actualiza.
 * Como `z.object`, ignora las claves desconocidas; ningún opcional admite `null`; `max` cuenta `length` (UTF-16).
 */
const TIPOS = [
  'contact.seen', 'contact.withdrawn', 'conversation.summary', 'lead.captured', 'lead.synced', 'appointment.scheduled',
  'request.pending', 'order.created', 'payment.receipt_received', 'handoff.requested', 'consent.updated',
];
const FECHA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/; // z.string().datetime()

type Regla = (v: unknown) => boolean;
const texto = (max: number, min = 0): Regla => (v) => typeof v === 'string' && v.length >= min && v.length <= max;
const monto: Regla = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const fecha: Regla = (v) => typeof v === 'string' && FECHA.test(v);
const uno = (valores: string[]): Regla => (v) => typeof v === 'string' && valores.includes(v);
const booleano: Regla = (v) => typeof v === 'boolean';
const mapa: Regla = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const campos: Regla = (v) => mapa(v) && Object.values(v as object).every(texto(1000));

const FILA: Record<string, Regla> = {
  external_ref: texto(200, 1), stage: texto(160, 1), amount: monto, currency: uno(['BOB', 'USD']),
  created_at: fecha, last_interaction_at: fecha, fields: campos,
};
const CONTACTO: Record<string, Regla> = {
  phone_e164: (v) => typeof v === 'string' && /^\+[1-9]\d{6,14}$/.test(v),
  full_name: texto(160), company: texto(160), source: uno(['whatsapp', 'meta_ad', 'referral', 'manual', 'import']),
  referral_data: mapa, opt_in_marketing: booleano, no_contactar: booleano,
};
const EVENTO: Record<string, Regla> = {
  event_id: texto(128, 1), event_type: uno(TIPOS), occurred_at: fecha, contact: mapa, summary: texto(2000),
  deal_title: texto(200), amount: monto, row: mapa, metadata: mapa,
};

function revisar(valor: Record<string, unknown>, reglas: Record<string, Regla>, obligatorias: string[], ruta: string): string[] {
  const errores = obligatorias.filter((k) => valor[k] === undefined).map((k) => `${ruta}${k}: falta`);
  for (const [k, regla] of Object.entries(reglas)) {
    if (valor[k] !== undefined && !regla(valor[k])) errores.push(`${ruta}${k}: no válido`);
  }
  return errores;
}

/** Errores del cuerpo tal como viaja (texto JSON); vacío = el receptor lo acepta. */
export function erroresDelReceptor(cuerpo: string): string[] {
  const e = JSON.parse(cuerpo) as Record<string, any>;
  const errores = revisar(e, EVENTO, ['event_id', 'event_type', 'contact'], '');
  if (mapa(e['contact'])) errores.push(...revisar(e['contact'], CONTACTO, ['phone_e164'], 'contact.'));
  if (mapa(e['row'])) {
    errores.push(...revisar(e['row'], FILA, ['external_ref'], 'row.'));
    if ((e['row'].amount === undefined) !== (e['row'].currency === undefined)) errores.push('row: amount y currency van juntos');
  }
  if (e['event_type'] === 'lead.synced') {
    if (!e['row']) errores.push('row: lead.synced lo exige');
    if (e['contact']?.opt_in_marketing === true) errores.push('contact.opt_in_marketing: no admite true en lead.synced');
  }
  return errores;
}
