import { deleteField, serverTimestamp } from 'firebase/firestore';
import { PALETA_POR_DEFECTO } from './paletas';
import { IDS_CAMPOS, IDS_RESPUESTAS } from '../../../../functions/src/central/campos-del-asistente';
import type { IdCampo } from '../../../../functions/src/central/campos-del-asistente';

/**
 * EL DOCUMENTO QUE LA PANTALLA «CONFIGURACIÓN» MANDA A `tenants/{t}/config/negocio`.
 *
 * Vive acá, y no dentro del manejador de `Configuracion.tsx`, para que la prueba
 * del guardado completo (`pruebas/plataforma/guardado-configuracion.test.ts`)
 * arme EXACTAMENTE los campos que manda la pantalla y no una copia escrita a
 * mano que un día se desvíe. Es la misma construcción de siempre, movida sin
 * cambiarla: el orden de los campos, qué se escribe solo si tiene valor o si el
 * documento ya lo tenía, y el sello.
 *
 * Lo que NO entra, a propósito: `instruccionesVigentes` e `instruccionesRevision`
 * (los escribe solo el servidor; si el navegador los mandara, la regla
 * rechazaría el formulario entero) — `comportamiento-pantalla.test.ts` lo vigila
 * sobre esta fuente.
 */
export type EntradaPayloadNegocio = {
  /** Los campos de texto del formulario (`datos` de la pantalla). */
  datos: Record<string, string>;
  /** El enlace del mapa ya recortado (`trim`). */
  direccionMaps: string;
  /** El pin como números, o `null` si no hay. */
  ubicacion: { lat: number; lng: number } | null;
  /** Si el documento ya traía esos campos (para poder vaciarlos). */
  teniaUbicacion: { direccionMaps: boolean; ubicacion: boolean };
  /** El nombre del asistente ya aplanado y recortado. */
  nombre: string;
  teniaNombreAsistente: boolean;
  /** «Nombre de quien atiende» ya aplanado y recortado; opcional (sin él, ni se envía). */
  quienAtiende?: string;
  teniaQuienAtiende?: boolean;
  /** El horario ya escrito: `{ lun: '09:00-18:00', dom: 'cerrado' }`; un día sin datos no está. */
  horarios?: Record<string, string>;
  catalogoWeb: boolean;
  /**
   * Las claves de Firestore que NO se mandan (los campos que el asistente de este
   * comercio no usa y la pantalla no pinta). `updateDoc` fusiona: lo que ya estaba
   * guardado queda intacto, y no se escribe ni un valor por defecto (p. ej.
   * `tratamiento: 'usted'`) que el comercio nunca eligió. Sin ella, la salida es la de siempre.
   * Nunca puede quitar el sello (`actualizadoPor`/`actualizadoEn`): lo exige la regla.
   */
  omitir?: ReadonlySet<string>;
  /** `auth.currentUser?.uid ?? ''`. */
  uid: string;
};

/** El trato que el servidor aplica si el comercio nunca eligió uno. Lo ata `configuracion-campos.test.ts`. */
export const TRATAMIENTO_SIN_ELEGIR = 'tu';

/**
 * POR QUÉ el servidor rechazaría los dos datos que exige, dicho con su nombre (en vez de «Revise los datos»).
 * El número vacío se acepta SOLO si el documento no lo tenía: entonces ni se manda (la regla no admite la cadena
 * vacía, y un comercio sin número no podía guardar NADA: CEAMI, 15/12/2026). Si lo tenía, vaciarlo se avisa.
 */
export function errorDatosObligatorios(
  datos: Record<string, string>, guardados: { numeroRecepcion: string }, ve: (id: IdCampo) => boolean,
): string | null {
  if (ve('nombreNegocio') && (datos['nombreNegocio'] ?? '').trim() === '') {
    return 'Falta el nombre del negocio. Escríbalo para poder guardar.';
  }
  if (!ve('numeroRecepcion')) return null;
  const numero = (datos['numeroRecepcion'] ?? '').trim();
  if (numero === '') {
    return guardados.numeroRecepcion === '' ? null
      : 'El número de recepción no puede quedar vacío: ahí llegan los avisos de su asistente. Escriba el número nuevo o deje el anterior.';
  }
  return /^[0-9]{8,15}$/.test(numero) ? null
    : 'El número de recepción lleva solo dígitos (de 8 a 15), con el código del país y sin el signo +. Por ejemplo: 59170000000.';
}

/** La clave de una respuesta fija en el formulario y en `updateDoc`. */
export function claveDeRespuesta(id: string): string { return `mensajes.${id}`; }

/** Las claves del documento que el sello exige y que `omitir` no puede quitar. */
const CLAVES_DEL_SELLO: ReadonlySet<string> = new Set(['actualizadoPor', 'actualizadoEn']);

/**
 * Las claves de `config/negocio` que escribe cada campo de Configuración. Los
 * demás ids del manifiesto (`sena`, `catalogo`…) no viven en este documento.
 */
const CLAVES_POR_CAMPO: Record<IdCampo, readonly string[]> = {
  nombreNegocio: ['nombreNegocio'], descripcion: ['descripcion'], direccion: ['direccion'],
  direccionMaps: ['direccionMaps', 'ubicacion'], numeroRecepcion: ['numeroRecepcion'],
  calendarioId: ['calendarioId'], politicaCancelacion: ['politicaCancelacion'],
  horario: ['horarios'], nombreAsistente: ['nombreAsistente'], nombreQuienAtiende: ['nombreQuienAtiende'],
  tratamiento: ['tratamiento'], estiloEmojis: ['estiloEmojis'], instruccionesExtra: ['instruccionesExtra'],
  mensajeSaludo: ['mensajeSaludo'], mensajeCierre: ['mensajeCierre'], mensajeErrorTemporal: ['mensajeErrorTemporal'],
  // Con ruta: `updateDoc` cambia solo ese texto del mapa `mensajes` y conserva los demás.
  mensajes: IDS_RESPUESTAS.map(claveDeRespuesta),
  mensajeReservaNoConfirmada: ['mensajeReservaNoConfirmada'],
  mensajeComercioSuspendido: ['mensajeComercioSuspendido'],
  catalogoWeb: ['catalogoWebActivo', 'paleta'],
  sena: [], costoDelivery: [], recargoFlota: [], catalogo: [], campanaRespuestaDirecta: [], duracionServicio: [],
};

/** De los campos visibles a las claves que NO se mandan. Es lo que la pantalla pasa como `omitir`. */
export function clavesAOmitir(visibles: ReadonlySet<IdCampo>): Set<string> {
  const fuera = new Set<string>();
  for (const id of IDS_CAMPOS) {
    if (!visibles.has(id)) for (const k of CLAVES_POR_CAMPO[id]) fuera.add(k);
  }
  return fuera;
}

export function payloadNegocio(e: EntradaPayloadNegocio): Record<string, unknown> {
  const { omitir, datos, direccionMaps, ubicacion, teniaUbicacion, nombre, teniaNombreAsistente, horarios, catalogoWeb, uid, quienAtiende = '', teniaQuienAtiende = false } = e;
  const documento: Record<string, unknown> = {
    ...datos,
    ...(direccionMaps !== '' || teniaUbicacion.direccionMaps ? { direccionMaps } : {}),
    // NÚMEROS en un mapa, o el campo se quita: nunca la cadena vacía, que
    // la regla rechaza, ni un par a medias.
    ...(ubicacion ? { ubicacion } : teniaUbicacion.ubicacion ? { ubicacion: deleteField() } : {}),
    ...(nombre !== '' || teniaNombreAsistente ? { nombreAsistente: nombre } : {}),
    // Solo si tiene texto o el documento ya lo traía (para poder vaciarlo): un
    // comercio que no lo usa guarda igual aunque la consola llegue antes que la regla.
    ...(quienAtiende !== '' || teniaQuienAtiende ? { nombreQuienAtiende: quienAtiende } : {}),
    // El mapa se reemplaza entero: un día que se vació desaparece del
    // documento, en vez de quedar con el horario viejo.
    ...(horarios ? { horarios } : {}),
    catalogoWebActivo: catalogoWeb,
    zonaHoraria: 'America/La_Paz',
    moneda: 'BOB',
    // El sello lo verifica la regla: `actualizadoPor == request.auth.uid` y
    // `actualizadoEn == request.time`. No se puede falsear desde el cliente.
    actualizadoPor: uid,
    actualizadoEn: serverTimestamp(),
  };
  // Sin número no se manda la clave: la regla rechaza la cadena vacía y con ella el formulario entero.
  const numero = (datos['numeroRecepcion'] ?? '').trim();
  if (numero === '') delete documento['numeroRecepcion']; else documento['numeroRecepcion'] = numero;
  if (omitir) for (const k of omitir) if (!CLAVES_DEL_SELLO.has(k)) delete documento[k];
  return documento;
}

/** Solo las que el documento trae: una respuesta que nadie escribió no se manda. */
function respuestasGuardadas(mensajes: unknown): Record<string, string> {
  if (typeof mensajes !== 'object' || mensajes === null) return {};
  const m = mensajes as Record<string, unknown>;
  return Object.fromEntries(IDS_RESPUESTAS.filter((id) => typeof m[id] === 'string').map((id) => [claveDeRespuesta(id), String(m[id])]));
}

/**
 * LOS CAMPOS DE TEXTO DEL FORMULARIO (`datos` de la pantalla) tal como se arman
 * al LEER `config/negocio`: todo a cadena, con el valor por defecto de cada
 * enumerado. Es lo que, sin tocar nada, la pantalla vuelve a mandar con
 * «Guardar» (junto con lo que arma `payloadNegocio`).
 */
export function datosDeNegocio(v: Record<string, unknown>): Record<string, string> {
  return {
    nombreNegocio: String(v['nombreNegocio'] ?? ''),
    descripcion: String(v['descripcion'] ?? ''),
    direccion: String(v['direccion'] ?? ''),
    direccionMaps: String(v['direccionMaps'] ?? ''),
    numeroRecepcion: String(v['numeroRecepcion'] ?? ''),
    calendarioId: String(v['calendarioId'] ?? ''),
    politicaCancelacion: String(v['politicaCancelacion'] ?? ''),
    // El MISMO valor que aplica el servidor cuando el comercio no eligió (`tratamientoEfectivo`, prompt.ts).
    // Con otro, la pantalla muestra un trato que el asistente no usa y «Guardar» lo cambia sin que nadie lo pida.
    tratamiento: String(v['tratamiento'] ?? TRATAMIENTO_SIN_ELEGIR),
    estiloEmojis: String(v['estiloEmojis'] ?? 'pocos'),
    // Solo si el documento lo trae: quien no lo usa guarda igual, llegue antes la consola o la regla.
    ...(v['mensajeSaludo'] === undefined ? {} : { mensajeSaludo: String(v['mensajeSaludo']) }),
    ...respuestasGuardadas(v['mensajes']),
    mensajeCierre: String(v['mensajeCierre'] ?? ''),
    mensajeErrorTemporal: String(v['mensajeErrorTemporal'] ?? ''),
    mensajeReservaNoConfirmada: String(v['mensajeReservaNoConfirmada'] ?? ''),
    mensajeComercioSuspendido: String(v['mensajeComercioSuspendido'] ?? ''),
    instruccionesExtra: String(v['instruccionesExtra'] ?? ''),
    paleta: String(v['paleta'] ?? PALETA_POR_DEFECTO),
  };
}

/**
 * Validación en el navegador de «Nombre de quien atiende». Es ayuda para decir
 * POR QUÉ; la autoridad es la regla de Firestore (y `quienAtiende` en el
 * servidor). Las cadenas son las MISMAS de `firestore.rules` y de prompt.ts
 * (`voz-quien-atiende.test.ts` las compara). Lista de permitidos + vocabulario.
 */
export const TOPE_QUIEN_ATIENDE = 60;
export const QUIEN_RE_CARACTERES = '^[A-Za-zÀ-ÖØ-öø-ÿ0-9 .,&()-]{0,60}$';
export const QUIEN_RE_VOCABULARIO =
  'banc|pag[oóu]|dep[oó]sit|transferenc|tesorer|acreditad|verificad|comprobante|recibimos'
  + '|\\bbots?\\b|robot|human[oa]s?|persona real|persona de verdad|soy una persona|\\breal\\b|carne y hueso'
  + '|inteligencia artificial|\\bi[. ]?a\\b|\\ba[.]?i\\b'
  + '|no soy (un|una)\\b|www[.]|[.](com|net|org|bo|me|app|io|gl|ly)\\b|([0-9][^0-9]{0,3}){6,}'
  + '|\\b(bnb|bcp|fie|asfi|sin|jefe|bcb|bisa|bmsc|qr|meta)\\b|uni[oó]n|mercantil|ganadero|econ[oó]mico|fassil|tigo ?money'
  + '|prodem|ecofuturo|cobranzas?|\\byape\\b|\\byap[eé](a|o|ame)|whatsapp|soporte'
  + '|impuestos nacionales|polic[ií]a|sistema|tu jefe|ya pag';
const RE_CARACTERES = new RegExp(QUIEN_RE_CARACTERES);
const RE_VOCABULARIO = new RegExp(QUIEN_RE_VOCABULARIO, 'i');
export const COMPACTO_PROHIBIDO = [
  'banc', 'pago', 'pagu', 'deposit', 'transferenc', 'tesorer', 'acreditad', 'verificad',
  'comprobante', 'recibimos', 'robot', 'chatbot', 'humano', 'humana', 'personareal', 'personadeverdad',
  'unapersona', 'asesorareal', 'carneyhueso', 'inteligenciaartificial', 'prodem', 'ecofuturo', 'cobranza',
  'whatsapp', 'yapea', 'yapeo', 'mercantil', 'ganadero', 'economico', 'fassil', 'tigomoney',
  'impuestosnacionales', 'policia', 'sistema', 'tujefe', 'yapag',
];
export function compactarQuien(texto: string): string {
  return texto.normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[4]/g, 'a').replace(/3/g, 'e').replace(/1/g, 'i').replace(/0/g, 'o')
    .replace(/5/g, 's').replace(/7/g, 't').replace(/@/g, 'a').replace(/\$/g, 's')
    .replace(/[^a-z]/g, '');
}


export function errorQuienAtiende(valor: string): string | null {
  if (valor === '') return null;
  if (Array.from(valor).length > TOPE_QUIEN_ATIENDE) {
    return `El nombre de quien atiende puede tener hasta ${TOPE_QUIEN_ATIENDE} caracteres.`;
  }
  if (!RE_CARACTERES.test(valor)) {
    return 'El nombre de quien atiende solo admite letras, números, espacios y . , & ( ) -';
  }
  if (RE_VOCABULARIO.test(valor)) {
    return 'El nombre de quien atiende no puede llevar enlaces ni números largos, ni hablar de bancos, pagos o de ser o no una inteligencia artificial.';
  }
  if (valor.replace(/[^0-9]/g, '').length >= 6) {
    return 'El nombre de quien atiende no puede llevar números largos.';
  }
  const compacto = compactarQuien(valor);
  if (COMPACTO_PROHIBIDO.some((t) => compacto.includes(t))) {
    return 'El nombre de quien atiende no puede hablar de bancos, pagos o instituciones.';
  }
  return null;
}
