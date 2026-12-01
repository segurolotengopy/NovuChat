/**
 * =============================================================================
 * ENCOLAR UN MENSAJE DEL SISTEMA EN LA SALIDA (CORE, B1 del plan «agotado y anular», 30/11/2026)
 * =============================================================================
 *
 * Un módulo (p. ej. Pedidos) a veces debe escribirle al cliente por su cuenta, no por una persona: «tu pedido tiene un
 * producto agotado». Esta función es el ÚNICO camino: crea un mensaje saliente con `autor: 'sistema'` en la misma cola de
 * «Salida de persona» (pendiente -> reclamar -> enviar -> confirmar), de modo que el flujo n8n existente lo envía sin
 * cambios (solo lee `to`, `texto`, `tipo`, `canal`; nunca el autor) y que el conteo es el de persona
 * (`sumarMensajePersona`, sin contador nuevo, al confirmarse `aceptado` o `incierto`).
 *
 * CONTRATO (lo que el llamador puede esperar)
 *   encolarMensajeDelSistema(db, { tenantId, conversacionId, texto, clave }, opciones?) -> ResultadoDeEncolado
 *   - NUNCA lanza por una condición de negocio: devuelve `{ ok:false, motivo }` para que el llamador lo muestre al operador.
 *     `fuera_de_ventana` es el caso que importa: «fuera de la ventana de 24 h, no se puede avisar» (`TEXTO_FUERA_DE_VENTANA`).
 *     No se encola nada. La plantilla de Meta para ese caso (D3) NO existe todavía: queda PENDIENTE (esta función no la usa).
 *   - Idempotente por `clave` (16 a 128 caracteres `[A-Za-z0-9_.:-]`, la fija el llamador, p. ej. `aviso-agotado-{pedido}-{ms}`):
 *     el documento se crea con `tx.create`; si ya existe y es el mismo texto, devuelve `{ ok:true, repetido:true }` sin duplicar
 *     ni volver a tocar el timbre; con otro texto, `{ ok:false, motivo:'clave_usada' }`.
 *   - Valida: texto de 1 a `TEXTO_MAXIMO` caracteres, sin controles; ventana de 24 h abierta (con el margen de 60 s del envío);
 *     conversación existente y contacto no bloqueado; una ruta activa con alias. Sin esa ruta no se escribe nada.
 *   - Escribe el mensaje `pendiente` y actualiza `ultimoMensaje`/`ultimoEn` de la conversación. NO toma el turno ni toca
 *     `ultimoSalientePersonaEn`, `envioPersona` ni los topes de la persona: el aviso del sistema no es un mensaje de persona.
 *   - Después de la transacción toca el timbre (un fallo no falla: el mensaje queda `pendiente` y el siguiente timbre lo reclama;
 *     si pasan 2 minutos caduca sin contar, igual que cualquier pendiente).
 *   - El llamador audita (sin texto ni teléfono) y guarda `mensajeId` en su documento. El +1 mensaje por conversación lo declara
 *     el módulo que lo usa; este cambio en sí agrega 0.
 *
 * SEGURIDAD: `autor` lo escribe solo el SDK Admin; `admin/firestore.rules` prohíbe `autor` a todo cliente (la ingesta incluida),
 * y `mensajes` es inmutable para ellos. El reclamo y la confirmación solo aceptan `sistema` con `tipo: 'text'`.
 */
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { canalDe } from './enviarComoPersona.js';
import { camposDeMensajeIndexado } from './derivados.js';
import { estaBloqueada } from './pausa.js';
import { CLAVE_DE_ENVIO, TEXTO_MAXIMO, tocarTimbre as tocarTimbreReal, type TocarTimbre } from './salidaPersona.js';
import { ID_CONVERSACION, MARGEN_ENVIO_MS, ventanaDeMetaAbierta } from './turno.js';
import { createHash } from 'node:crypto';

/** El texto que el llamador puede mostrar al operador cuando el motivo es `fuera_de_ventana`. */
export const TEXTO_FUERA_DE_VENTANA = 'Fuera de la ventana de 24 h: no se puede avisar al cliente.';

export const ID_COMERCIO_DE_COLA = /^[a-z0-9][a-z0-9-]{1,62}$/;
// Controles de texto salvo el salto de línea y la tabulación (los mismos que rechaza `enviarComoPersona`).
const CONTROLES = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export interface DatosDelMensajeDelSistema {
  tenantId: string;
  /** El id de la conversación: `wa_` + el número (8 a 15 dígitos). */
  conversacionId: string;
  texto: string;
  /** La clave de idempotencia (la fija el llamador). */
  clave: string;
}

export interface OpcionesDeEncolado {
  ahoraMs?: number;
  tocarTimbre?: TocarTimbre;
}

export type MotivoDeNoEncolado =
  | 'datos_invalidos' | 'texto_invalido' | 'clave_invalida' | 'sin_conversacion' | 'bloqueada'
  | 'fuera_de_ventana' | 'sin_canal' | 'clave_usada';

export type ResultadoDeEncolado =
  | { ok: true; mensajeId: string; repetido: boolean; timbre: 'ok' | 'fallo' | 'no_aplica' }
  | { ok: false; motivo: MotivoDeNoEncolado; mensaje: string };

const MENSAJES: Record<MotivoDeNoEncolado, string> = {
  datos_invalidos: 'Datos del aviso inválidos.',
  texto_invalido: `El texto del aviso debe tener de 1 a ${TEXTO_MAXIMO} caracteres.`,
  clave_invalida: 'La clave del aviso no es válida.',
  sin_conversacion: 'La conversación del cliente no existe.',
  bloqueada: 'El contacto está bloqueado: no se le puede escribir.',
  fuera_de_ventana: TEXTO_FUERA_DE_VENTANA,
  sin_canal: 'El comercio no tiene un número de WhatsApp activo para enviar.',
  clave_usada: 'Esa clave ya se usó con otro texto.',
};
const no = (motivo: MotivoDeNoEncolado): ResultadoDeEncolado => ({ ok: false, motivo, mensaje: MENSAJES[motivo] });

const huellaDelSistema = (conversacionId: string, texto: string): string =>
  createHash('sha256').update(`huella-sistema\n${conversacionId}\n${texto}`).digest('hex');

/**
 * Encola un aviso de texto del sistema. Ver el contrato arriba. Va por `db` (Admin SDK) y el timbre es inyectable para las pruebas.
 */
export async function encolarMensajeDelSistema(
  db: Firestore, datos: DatosDelMensajeDelSistema, opciones: OpcionesDeEncolado = {},
): Promise<ResultadoDeEncolado> {
  const { tenantId, conversacionId, texto, clave } = datos ?? ({} as DatosDelMensajeDelSistema);
  if (typeof tenantId !== 'string' || !ID_COMERCIO_DE_COLA.test(tenantId)
      || typeof conversacionId !== 'string' || !ID_CONVERSACION.test(conversacionId)) return no('datos_invalidos');
  if (typeof clave !== 'string' || !CLAVE_DE_ENVIO.test(clave)) return no('clave_invalida');
  if (typeof texto !== 'string' || texto.trim().length === 0 || Array.from(texto).length > TEXTO_MAXIMO || CONTROLES.test(texto)) {
    return no('texto_invalido');
  }
  const ahoraMs = opciones.ahoraMs ?? Date.now();
  const tocar = opciones.tocarTimbre ?? tocarTimbreReal;

  const refConv = db.doc(`tenants/${tenantId}/conversaciones/${conversacionId}`);
  const refMensaje = refConv.collection('mensajes').doc(clave);

  // La línea: la de la conversación (la que escribió la ingesta), nunca otra. Se resuelve antes de la transacción.
  const previa = await refConv.get();
  if (!previa.exists) return no('sin_conversacion');
  const linea: unknown = previa.get('phoneNumberId');
  const encontrado = await canalDe(db, tenantId, typeof linea === 'string' ? linea : undefined);
  const huella = huellaDelSistema(conversacionId, texto);

  const r = await db.runTransaction(async (tx): Promise<ResultadoDeEncolado> => {
    const [conv, existente] = await tx.getAll(refConv, refMensaje);
    if (!conv || !conv.exists) return no('sin_conversacion');
    // La clave ya usada: el mismo aviso es un reintento (sin tocar nada); otro texto, nunca.
    if (existente && existente.exists) {
      if (existente.get('autor') !== 'sistema' || existente.get('huellaEnvio') !== huella) return no('clave_usada');
      return { ok: true, mensajeId: clave, repetido: true, timbre: 'no_aplica' };
    }
    if (estaBloqueada(conv.get('bloqueada'))) return no('bloqueada');
    // La ventana de 24 h de Meta, contada desde el último ENTRANTE, con el mismo margen que el envío de persona.
    if (!ventanaDeMetaAbierta(conv.get('ultimoEntranteEn'), ahoraMs, MARGEN_ENVIO_MS)) return no('fuera_de_ventana');
    if (!encontrado) return no('sin_canal');
    const ts = Timestamp.fromMillis(ahoraMs);
    tx.create(refMensaje, {
      direccion: 'saliente', tipo: 'text', texto, ts,
      autor: 'sistema', estadoEnvio: 'pendiente',
      to: conversacionId.slice(3),
      phoneNumberId: encontrado.canal.phoneNumberId,
      huellaEnvio: huella,
      ...camposDeMensajeIndexado(texto, tenantId),
    });
    tx.update(refConv, { ultimoMensaje: texto.slice(0, 300), ultimoEn: ts });
    return { ok: true, mensajeId: clave, repetido: false, timbre: 'no_aplica' };
  });

  if (!r.ok || r.repetido || !encontrado) return r;
  // El timbre, solo si el mensaje es nuevo. Su fallo no falla el aviso: queda `pendiente`.
  const sono = await tocar(encontrado.canal.alias, encontrado.canal.phoneNumberId, ahoraMs);
  return { ...r, timbre: sono ? 'ok' : 'fallo' };
}
