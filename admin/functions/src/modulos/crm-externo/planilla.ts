/**
 * CRM EXTERNO: de la planilla del miniCRM a eventos `lead.synced`. PURO Y SIN IMPORTS RELATIVOS (como `contrato.ts`):
 * el script de alta lo carga quitando los tipos. Sin red, sin Firestore y sin registros.
 *
 * LO QUE NUNCA SALE: la columna `equipo.diagnostico` (no se guarda en la configuración, así que ni se pide a Sheets),
 * las filas con marca de riesgo, los teléfonos excluidos y un permiso de marketing (`opt_in_marketing`).
 */
import { createHash } from 'node:crypto';

export const TIPO_SINCRONIZADO = 'lead.synced';
export const MAX_FILAS_DE_LA_HOJA = 5_000;
export const COMERCIO_EXCLUIDO = /^ceami(-|$)/;

export interface Columna { letra: string; titulo: string }
export interface ConfigPlanilla {
  version: 1;
  hoja: string;
  filaEncabezados: number;
  columnas: Record<string, Columna>;
  marcasDeRiesgo: string[];
  /** Columna de la que sale `row.stage` cuando la etapa vigente no es `etapaInicial` (declarada en `crmExterno` del mapa). */
  campoDeEtapa?: string;
}

const RE_LETRA = /^[A-Z]$/;
const RE_CAMPO = /^[A-Za-z][A-Za-z0-9_]{0,59}$/;
const RE_HOJA = /^[A-Za-z0-9 _.-]{1,50}$/;
const esObjeto = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const sha256 = (t: string): string => createHash('sha256').update(t).digest('hex');
const tiene = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const sinAcentos = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// ---------------------------------------------------------------------------
// El contrato del receptor (claves, origen y moneda). La configuración guardada conserva sus nombres internos.
// ---------------------------------------------------------------------------
/** Columnas que no viajan como `fields.<nombre>` sino en `contact`, en `row` o en `summary`: no pueden ser la etapa. */
const FUERA_DE_FIELDS = ['id', 'telefono', 'nombre', 'empresa', 'valor', 'fecha', 'ultimaInteraccion', 'resumen'];
/** Nombre interno (`quePidio`, `campana_fechaEnvio`) a `field_key` del CRM (`que_pidio`, `campana_fecha_envio`). */
const claveDelCrm = (campo: string): string => campo.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

/** El CRM solo admite un origen cerrado: lo que no se reconoce no se envía (el texto va siempre en `fields.origen`). */
function fuenteDelCrm(texto: string): 'meta_ad' | 'whatsapp' | undefined {
  const t = sinAcentos(texto).toLowerCase();
  if (/\bmeta ads?\b|\banuncio (de |en )?meta\b/.test(t)) return 'meta_ad';
  return /\b(whatsapp|chatbot)\b/.test(t) ? 'whatsapp' : undefined;
}

/** Las monedas de `config/crm.moneda` que el CRM admite como monto; las demás viajan como texto. */
const MONEDAS_DEL_CRM: Record<string, 'BOB' | 'USD'> = {
  BOB: 'BOB', BS: 'BOB', 'BS.': 'BOB', USD: 'USD', '$US': 'USD', 'US$': 'USD',
};

/** La configuración que se guarda en `crmExterno/planilla`, o `null` si no sirve. Falla cerrada. */
export function validarPlanilla(doc: unknown): ConfigPlanilla | null {
  if (!esObjeto(doc) || doc['version'] !== 1) return null;
  const { hoja, filaEncabezados, columnas, marcasDeRiesgo } = doc;
  if (typeof hoja !== 'string' || !RE_HOJA.test(hoja)) return null;
  if (typeof filaEncabezados !== 'number' || !Number.isInteger(filaEncabezados) || filaEncabezados < 1 || filaEncabezados > 20) return null;
  if (!esObjeto(columnas)) return null;
  const letras = new Set<string>();
  const salida: Record<string, Columna> = {};
  for (const [campo, c] of Object.entries(columnas)) {
    if (!RE_CAMPO.test(campo) || /diagn/i.test(campo) || !esObjeto(c)) return null;
    const { letra, titulo } = c;
    if (typeof letra !== 'string' || !RE_LETRA.test(letra) || letras.has(letra)) return null;
    if (typeof titulo !== 'string' || titulo === '' || titulo.length > 60) return null;
    letras.add(letra);
    salida[campo] = { letra, titulo };
  }
  if (!salida['id'] || !salida['telefono']) return null;
  // Dos columnas con la misma clave en el CRM se pisarían.
  const claves = Object.keys(salida).map(claveDelCrm);
  if (new Set(claves).size !== claves.length) return null;
  const campoDeEtapa = doc['campoDeEtapa'];
  if (campoDeEtapa !== undefined && (typeof campoDeEtapa !== 'string' || !tiene(salida, campoDeEtapa)
    || FUERA_DE_FIELDS.includes(campoDeEtapa))) return null;
  const marcas = Array.isArray(marcasDeRiesgo) ? marcasDeRiesgo.filter((m): m is string => typeof m === 'string' && m !== '') : [];
  return {
    version: 1, hoja, filaEncabezados, columnas: salida, marcasDeRiesgo: marcas,
    ...(typeof campoDeEtapa === 'string' ? { campoDeEtapa } : {}),
  };
}

const comoNombre = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

/**
 * Del mapa de columnas VERSIONADO del comercio (el archivo de datos del flujo, o su bloque `crm`) a la configuración del
 * lector. `equipo.diagnostico` se descarta aquí: el lector ni siquiera sabe qué letra es.
 */
export function configDePlanilla(datos: unknown, hojaPedida?: string): { ok: true; config: ConfigPlanilla } | { ok: false; motivo: string } {
  const raiz = esObjeto(datos) ? datos : {};
  const mapa = esObjeto(raiz['crm']) ? raiz['crm'] : raiz;
  if (!esObjeto(mapa['columnas'])) return { ok: false, motivo: 'el archivo no trae un mapa de columnas' };
  const columnas: Record<string, unknown> = { ...mapa['columnas'] };
  const equipo = esObjeto(mapa['equipo']) ? mapa['equipo'] : {};
  for (const [campo, c] of Object.entries(equipo)) if (campo !== 'diagnostico' && c !== null) columnas[campo] = c;
  const extras = esObjeto(mapa['extrasDelEquipo']) ? mapa['extrasDelEquipo'] : {};
  for (const [letra, titulo] of Object.entries(extras)) {
    if (typeof titulo === 'string') columnas[`extra_${comoNombre(titulo) || letra}`] = { letra, titulo };
  }
  const campana = esObjeto(mapa['campanaSaliente']) ? mapa['campanaSaliente'] : {};
  if (esObjeto(campana['columnas'])) for (const [k, c] of Object.entries(campana['columnas'])) columnas[`campana_${k}`] = c;
  const resultados = esObjeto(campana['resultados']) ? campana['resultados'] : {};
  const noEnviado = esObjeto(resultados['noEnviado']) ? resultados['noEnviado'] : {};
  const base = esObjeto(raiz['configBase']) ? raiz['configBase'] : {};
  const declarada = base['planillaProspectosHoja'];
  const hoja = hojaPedida ?? (typeof declarada === 'string' && !declarada.startsWith('REEMPLAZAR') ? declarada : undefined);
  if (hoja === undefined) return { ok: false, motivo: 'el archivo no declara el nombre de la hoja (o trae un marcador): falta --hoja' };
  // Lo propio de la réplica va fuera del bloque `crm`: ese bloque se inyecta tal cual en el flujo de n8n.
  const externo = raiz['crmExterno'] === undefined ? {} : raiz['crmExterno'];
  if (!esObjeto(externo) || Object.keys(externo).some((k) => k !== 'campoDeEtapa' && k !== '_nota')) {
    return { ok: false, motivo: 'el bloque `crmExterno` del archivo no es válido' };
  }
  const config = validarPlanilla({
    version: 1, hoja, filaEncabezados: mapa['filaEncabezados'], columnas,
    ...(externo['campoDeEtapa'] !== undefined ? { campoDeEtapa: externo['campoDeEtapa'] } : {}),
    marcasDeRiesgo: typeof noEnviado['riesgo'] === 'string' ? [noEnviado['riesgo']] : [],
  });
  return config ? { ok: true, config } : { ok: false, motivo: 'el mapa de columnas no es válido' };
}

/** Las columnas declaradas, en tramos CONTIGUOS: entre dos tramos queda lo que no se pide. */
export function tramosDe(config: ConfigPlanilla): string[][] {
  const letras = Object.values(config.columnas).map((c) => c.letra).sort();
  const tramos: string[][] = [];
  for (const l of letras) {
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && ultimo[ultimo.length - 1]!.charCodeAt(0) + 1 === l.charCodeAt(0)) ultimo.push(l);
    else tramos.push([l]);
  }
  return tramos;
}

export function rangosDe(config: ConfigPlanilla, desde: number, hasta: number): string[] {
  return tramosDe(config).map((t) => `'${config.hoja}'!${t[0]}${desde}:${t[t.length - 1]}${hasta}`);
}

/** Las filas como `letra -> valor`, a partir de un bloque (filas × celdas) por tramo. */
export function filasPorLetra(config: ConfigPlanilla, bloques: readonly (readonly (readonly unknown[])[])[]): Array<Record<string, unknown>> {
  const tramos = tramosDe(config);
  const total = Math.max(0, ...tramos.map((_, i) => bloques[i]?.length ?? 0));
  const filas: Array<Record<string, unknown>> = [];
  for (let n = 0; n < total; n++) {
    const fila: Record<string, unknown> = {};
    tramos.forEach((t, i) => t.forEach((letra, j) => { fila[letra] = bloques[i]?.[n]?.[j] ?? ''; }));
    filas.push(fila);
  }
  return filas;
}

/** Todos los títulos declarados están, letra por letra, en la fila de encabezados. */
export function encabezadosCorrectos(config: ConfigPlanilla, fila: Record<string, unknown> | undefined): boolean {
  return fila !== undefined && Object.values(config.columnas).every((c) => String(fila[c.letra] ?? '').trim() === c.titulo);
}

// ---------------------------------------------------------------------------
// La fila como evento
// ---------------------------------------------------------------------------
/** El texto entero de una celda, saneado. Con él se decide; el recorte (`acotar`) es solo para lo que viaja. */
const limpiar = (v: unknown): string => {
  if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') return '';
  return String(v).replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, '').trim();
};

/** Los primeros `n` caracteres (puntos de código). */
const comienzo = (t: string, n: number): string => Array.from(t).slice(0, n).join('');
const digitos = (t: string): string => t.replace(/\D/g, '');

/** Hasta `max` unidades UTF-16 (así mide el receptor), sin partir un par sustituto. */
function acotar(t: string, max: number): string {
  if (t.length <= max) return t;
  let corto = '';
  for (const c of t) {
    if (corto.length + c.length > max) break;
    corto += c;
  }
  return corto;
}

/** «AAAA-MM-DD[ HH:MM]» o «DD/MM/AAAA[ HH:MM]» en hora de La Paz (UTC-4) a ISO; lo ilegible es `null`. */
export function fechaDeCelda(texto: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::\d{2})?)?$/.exec(texto);
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{1,2}):(\d{2})(?::\d{2})?)?$/.exec(texto);
  const p = iso ? [iso[1], iso[2], iso[3], iso[4], iso[5]] : local ? [local[3], local[2], local[1], local[4], local[5]] : null;
  if (!p) return null;
  const [a, m, d, h, min] = p.map((x) => Number(x ?? 0)) as [number, number, number, number, number];
  if (a < 2020 || a > 2099 || m < 1 || m > 12 || d < 1 || d > 31 || h > 23 || min > 59) return null;
  const ms = Date.UTC(a, m - 1, d, h + 4, min);
  return new Date(ms - 4 * 3_600_000).getUTCDate() === d ? new Date(ms).toISOString() : null;
}

const CAMPOS_DE_MARCA = /^(etapaInicial|etapaSugerida|estado|proximaAccion|clasificacion|calificacion|derivacion|campana_resultado|extra_.*)$/;

export interface OpcionesDeFila {
  moneda: string;
  excluidos: ReadonlySet<string>;
  enRiesgo: ReadonlySet<string>;
  /** Bajas y «no contactar» que constan en el servidor, aunque la hoja no lo diga. */
  noContactar: ReadonlySet<string>;
}

export interface FilaLista {
  ref: string;
  huella: string;
  contact: Record<string, unknown>;
  row: Record<string, unknown>;
  summary: string;
}

export type ResultadoDeFila = FilaLista
  | { omitida: 'vacia' | 'sin_id' | 'sin_telefono' }
  | { omitida: 'excluida'; ref: string }
  | { omitida: 'riesgo'; ref: string; telefono: string; noContactar: boolean };

export function filaParaElCrm(tenantId: string, config: ConfigPlanilla, fila: Record<string, unknown>, o: OpcionesDeFila): ResultadoDeFila {
  const crudo = (campo: string): unknown => {
    const c = config.columnas[campo];
    return c ? fila[c.letra] : undefined;
  };
  const entera = (campo: string): string => limpiar(crudo(campo));
  const de = (campo: string, max = 500): string => acotar(entera(campo), max);
  if (Object.values(config.columnas).every((c) => limpiar(fila[c.letra]) === '')) return { omitida: 'vacia' };
  const id = entera('id');
  if (id === '') return { omitida: 'sin_id' };
  const telefono = digitos(comienzo(entera('telefono'), 40));
  if (!/^[1-9][0-9]{9,14}$/.test(telefono)) return { omitida: 'sin_telefono' };
  const ref = sha256(`${tenantId}|${id}|${telefono}`);
  if (o.excluidos.has(telefono)) return { omitida: 'excluida', ref };
  const noContactar = o.noContactar.has(telefono) || !/^(|no|false|0)$/i.test(entera('noContactar'));
  const enRiesgo = { omitida: 'riesgo' as const, ref, telefono, noContactar };
  if (o.enRiesgo.has(telefono)) return enRiesgo;
  for (const campo of Object.keys(config.columnas)) {
    if (!CAMPOS_DE_MARCA.test(campo) && campo !== config.campoDeEtapa) continue;
    const t = entera(campo);
    if (/\briesgo\b/i.test(t) || /\briesgo\b/i.test(comienzo(t, 500)) || config.marcasDeRiesgo.includes(t)) return enRiesgo;
  }
  // Un número nunca sale recortado: la celda entera tiene que dar el mismo.
  if (telefono !== digitos(entera('telefono'))) return { omitida: 'sin_telefono' };

  const contact: Record<string, unknown> = { phone_e164: `+${telefono}` };
  const nombre = de('nombre', 160);
  const empresa = de('empresa', 160);
  const origen = entera('origen');
  if (nombre !== '') contact['full_name'] = nombre;
  if (empresa !== '') contact['company'] = empresa;
  const fuente = fuenteDelCrm(origen);
  if (fuente !== undefined) contact['source'] = fuente;
  // Va dentro de la huella: una baja posterior reenvía la fila.
  if (noContactar) contact['no_contactar'] = true;

  const row: Record<string, unknown> = { external_ref: ref };
  const fields: Record<string, string> = {};
  const campoDeEtapa = config.campoDeEtapa ?? 'etapaInicial';
  const etapa = de(campoDeEtapa, 80);
  if (etapa !== '') row['stage'] = etapa;

  const valor = crudo('valor');
  const textoValor = limpiar(valor);
  const numero = typeof valor === 'number' ? valor : /^\d{1,12}(\.\d{1,2})?$/.test(textoValor) ? Number(textoValor) : NaN;
  const moneda = o.moneda.toUpperCase();
  const admitida = tiene(MONEDAS_DEL_CRM, moneda) ? MONEDAS_DEL_CRM[moneda] : undefined;
  const esMonto = Number.isFinite(numero) && numero >= 0;
  if (esMonto && admitida !== undefined) { row['amount'] = numero; row['currency'] = admitida; }
  else if (textoValor !== '') fields['valor'] = acotar(esMonto && o.moneda !== '' ? `${textoValor} ${o.moneda}` : textoValor, 80);

  for (const [campo, destino] of [['fecha', 'created_at'], ['ultimaInteraccion', 'last_interaction_at']] as const) {
    const t = entera(campo);
    if (t === '') continue;
    const iso = fechaDeCelda(t);
    if (iso) row[destino] = iso;
    else fields[campo] = acotar(t, 40);
  }

  const APARTE = new Set([...FUERA_DE_FIELDS, campoDeEtapa]);
  for (const campo of Object.keys(config.columnas).sort()) {
    if (APARTE.has(campo)) continue;
    const t = de(campo, campo === 'origen' ? 80 : 500);
    if (t !== '') fields[campo] = t;
  }
  fields['id'] = acotar(id, 80);
  row['fields'] = Object.fromEntries(Object.entries(fields).map(([k, v]) => [claveDelCrm(k), v] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1)));
  const summary = de('resumen', 2000);
  return { ref, contact, row, summary, huella: sha256(JSON.stringify([contact, row, summary])) };
}

/** La misma fila con otra marca de «no contactar» (última clave de `contact`): la huella, y con ella el `event_id`, la incluye. */
export function conNoContactar(f: FilaLista, valor: boolean): FilaLista {
  const contact = { ...f.contact, no_contactar: valor };
  return { ...f, contact, huella: sha256(JSON.stringify([contact, f.row, f.summary])) };
}

export function idSincronizado(tenantId: string, ref: string, rev: number, huella: string): string {
  return sha256(`${tenantId}|${TIPO_SINCRONIZADO}|${ref}|${rev}|${huella}`);
}

export function cuerpoSincronizado(tenantId: string, f: FilaLista, rev: number, ahoraMs: number): string {
  return JSON.stringify({
    event_id: idSincronizado(tenantId, f.ref, rev, f.huella),
    event_type: TIPO_SINCRONIZADO,
    occurred_at: new Date(ahoraMs).toISOString(),
    contact: f.contact,
    row: f.row,
    summary: f.summary,
  });
}
