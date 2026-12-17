/**
 * REINICIAR UN TELÉFONO DESDE LA CONSOLA — lógica pura (Plataforma, 10/12/2026).
 *
 * La pantalla acompaña, el servidor manda: `reiniciarTelefono` (`functions/src/plataforma/reinicioTelefono/`) hace la verificación, exige
 * los últimos 4 dígitos y el id del comercio, consume el token de 5 minutos y decide el veredicto. Acá solo se arman los pedidos y se
 * escriben los textos. NUNCA se muestra el teléfono completo ni ids: solo conteos y banderas, como los devuelve el servidor.
 * La consola no ofrece «revertir»: el respaldo se restaura con el script, a mano.
 */
export const CALLABLE_REINICIO = 'reiniciarTelefono';
/** La Function tiene 540 s (la espera de n8n es larga); el cliente espera un poco más. */
export const TIEMPO_DE_ESPERA_REINICIO_MS = 550_000;

/** Lo mismo que acepta el servidor: solo dígitos, con código de país, sin cero inicial. */
const TEL = /^[1-9]\d{7,14}$/;

export interface ResumenReinicio {
  sesiones: number; cupos: number; cobroPendiente: boolean; atencion: { estado: string; respuestas: number };
  pausaTomar: boolean; n8n: number | 'omitido'; bloqueada: boolean; otros: number; posiblesRestos: number;
}
export interface Verificacion { resumen: ResumenReinicio; token: string; expira: string }
export type Veredicto = 'limpio' | 'aviso' | 'sucio' | 'bloqueada' | 'cambio' | 'ambiguo';
export interface ResultadoReinicio { veredicto: Veredicto; antes: ResumenReinicio; despues: ResumenReinicio; avisos: string[] }

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Quita espacios, guiones, paréntesis y el «+» que se pegan al copiar un número. Lo demás se deja para que el servidor lo rechace. */
export function limpiarTelefono(crudo: string): string {
  return crudo.replace(/[\s\-().+]/g, '');
}
export const telefonoValido = (tel: string): boolean => TEL.test(tel);

/** Los últimos 4 dígitos que la persona debe escribir para confirmar. */
export const ultimos4 = (tel: string): string => tel.slice(-4);

/** Lee un resumen del servidor con forma garantizada; sin forma devuelve null. */
export function leerResumen(v: unknown): ResumenReinicio | null {
  if (!esObjeto(v)) return null;
  const a = v['atencion'];
  if (!esObjeto(a)) return null;
  return {
    sesiones: num(v['sesiones']), cupos: num(v['cupos']), cobroPendiente: v['cobroPendiente'] === true,
    atencion: { estado: typeof a['estado'] === 'string' ? a['estado'] : 'normal', respuestas: num(a['respuestas']) },
    pausaTomar: v['pausaTomar'] === true, n8n: v['n8n'] === 'omitido' ? 'omitido' : num(v['n8n']),
    bloqueada: v['bloqueada'] === true, otros: num(v['otros']), posiblesRestos: num(v['posiblesRestos']),
  };
}

/** La respuesta de `modo: 'verificar'`: el resumen está al nivel de la respuesta, junto con `token` y `expira`. */
export function leerVerificacion(v: unknown): Verificacion | null {
  const resumen = leerResumen(v);
  if (!resumen || !esObjeto(v) || typeof v['token'] !== 'string' || v['token'] === '' || typeof v['expira'] !== 'string') return null;
  return { resumen, token: v['token'], expira: v['expira'] };
}

const VEREDICTOS: readonly string[] = ['limpio', 'aviso', 'sucio', 'bloqueada', 'cambio', 'ambiguo'];
export function leerResultado(v: unknown): ResultadoReinicio | null {
  if (!esObjeto(v) || typeof v['veredicto'] !== 'string' || !VEREDICTOS.includes(v['veredicto'])) return null;
  const antes = leerResumen(v['antes']);
  const despues = leerResumen(v['despues']);
  if (!antes || !despues) return null;
  return {
    veredicto: v['veredicto'] as Veredicto, antes, despues,
    avisos: Array.isArray(v['avisos']) ? v['avisos'].filter((x): x is string => typeof x === 'string') : [],
  };
}

/** Lo que se borraría, en líneas legibles. Solo conteos y banderas. */
export function lineasDeResumen(r: ResumenReinicio): string[] {
  const l = [
    `Sesiones de turno: ${r.sesiones}`,
    `Cupos de turno: ${r.cupos}`,
    `Solicitud de cobro pendiente: ${r.cobroPendiente ? 'sí' : 'no'}`,
    `Atención: ${r.atencion.estado} (${r.atencion.respuestas} respuestas en la ventana)`,
    `Pausa por persona (Tomar): ${r.pausaTomar ? 'sí' : 'no'}`,
    `Memoria del teléfono en el flujo: ${r.n8n === 'omitido' ? 'no se pudo revisar (se omitiría)' : `${r.n8n} entrada(s)`}`,
  ];
  if (r.otros > 0) l.push(`De otros espacios del mismo teléfono (no se tocan): ${r.otros}`);
  if (r.posiblesRestos > 0) l.push(`Posibles restos con otra forma de clave (no se tocan): ${r.posiblesRestos}`);
  if (r.bloqueada) l.push('El contacto está bloqueado en la Consola: esa marca no se toca.');
  return l;
}

/** ¿Hay algo que limpiar? Sin contar las marcas que no se tocan. */
export function hayAlgoParaBorrar(r: ResumenReinicio): boolean {
  return r.sesiones + r.cupos > 0 || r.cobroPendiente || r.pausaTomar || r.atencion.respuestas > 0 || r.atencion.estado !== 'normal'
    || (typeof r.n8n === 'number' && r.n8n > 0);
}

export interface PedidoConfirmar {
  modo: 'confirmar'; tenantId: string; tel: string; token: string; confirmacionUltimos4: string; confirmacionTenant: string;
}
export function pedidoVerificar(tenantId: string, tel: string): { modo: 'verificar'; tenantId: string; tel: string } {
  return { modo: 'verificar', tenantId, tel };
}

/**
 * La confirmación escrita coincide con lo que el servidor exige: los últimos 4 dígitos del teléfono y el id del comercio, TAL CUAL
 * (sin recortar ni cambiar mayúsculas: el servidor compara exacto). Devuelve el pedido, o null si algo no coincide.
 */
export function armarConfirmacion(
  v: { tenantId: string; tel: string; token: string }, escritoUltimos4: string, escritoTenant: string,
): PedidoConfirmar | null {
  if (!telefonoValido(v.tel) || v.token === '' || v.tenantId === '') return null;
  if (escritoUltimos4 !== ultimos4(v.tel) || escritoTenant !== v.tenantId) return null;
  return { modo: 'confirmar', tenantId: v.tenantId, tel: v.tel, token: v.token, confirmacionUltimos4: escritoUltimos4, confirmacionTenant: escritoTenant };
}

/** Qué falta escribir, para el texto de ayuda junto al botón. Vacío si está todo. */
export function faltaConfirmar(v: { tenantId: string; tel: string }, escritoUltimos4: string, escritoTenant: string): string[] {
  const f: string[] = [];
  if (escritoUltimos4 !== ultimos4(v.tel)) f.push('los últimos 4 dígitos del teléfono');
  if (escritoTenant !== v.tenantId) f.push('el identificador del comercio');
  return f;
}

/** ¿La verificación sigue vigente? `expira` viene en ISO; sin fecha legible se considera vencida. */
export function verificacionVigente(expira: string, ahoraMs: number): boolean {
  const t = Date.parse(expira);
  return Number.isFinite(t) && t > ahoraMs;
}

export interface TextoDeVeredicto { titulo: string; detalle: string; tono: 'ok' | 'alerta'; volverAVerificar: boolean }

/** El veredicto en lenguaje claro. `limpio` es el único que se presenta como terminado sin reservas. */
export function textoDeVeredicto(v: Veredicto): TextoDeVeredicto {
  switch (v) {
    case 'limpio':
      return { titulo: 'Teléfono reiniciado', detalle: 'Quedó como cliente nuevo: se limpió todo lo de ese teléfono, incluida la memoria del flujo.', tono: 'ok', volverAVerificar: false };
    case 'aviso':
      return { titulo: 'Reiniciado en parte', detalle: 'Se limpió lo de la consola, pero la memoria del teléfono en el flujo de n8n no se pudo revisar y se omitió. Pida al equipo técnico que revise ese paso antes de probar.', tono: 'alerta', volverAVerificar: false };
    case 'ambiguo':
      return { titulo: 'Revise a mano', detalle: 'No se pudo confirmar el resultado. Verifique el teléfono de nuevo para ver qué quedó y revise el flujo de n8n a mano.', tono: 'alerta', volverAVerificar: true };
    case 'cambio':
      return { titulo: 'Vuelva a verificar', detalle: 'Ese teléfono tuvo actividad desde la verificación, por eso no se escribió nada. Verifique de nuevo para ver el estado actual.', tono: 'alerta', volverAVerificar: true };
    case 'bloqueada':
      return { titulo: 'Contacto bloqueado', detalle: 'El contacto está bloqueado en la Consola y esa marca no se toca. Desbloquéelo desde la conversación y verifique de nuevo.', tono: 'alerta', volverAVerificar: true };
    case 'sucio':
      return { titulo: 'Quedaron restos', detalle: 'Algo de ese teléfono sigue en pie. Verifique de nuevo para ver qué quedó.', tono: 'alerta', volverAVerificar: true };
  }
}

/** El código de detalle que el servidor pone en `HttpsError.details.codigo`. */
export function codigoDeError(e: unknown): string {
  const d = (e as { details?: unknown } | null | undefined)?.details;
  return esObjeto(d) && typeof d['codigo'] === 'string' ? d['codigo'] : '';
}

const POR_CODIGO: Readonly<Record<string, string>> = {
  'sesion-vieja': 'Por seguridad, vuelva a iniciar sesión con Google y repita la operación.',
  'telefono-invalido': 'Revise el teléfono: solo dígitos, con el código de país (por ejemplo 591…).',
  'comercio-invalido': 'El identificador del comercio no es válido.',
  'comercio-no-reiniciable': 'Ese comercio no admite reinicio de teléfonos.',
  'comercio-inexistente': 'No existe ese comercio.',
  'comercio-sin-flujo': 'El comercio está dado de baja o no tiene un asistente.',
  'reinicio-sin-configurar': 'El reinicio de teléfonos todavía no está configurado en el servidor.',
  'confirmacion-no-coincide': 'La confirmación no coincide: escriba los últimos 4 dígitos del teléfono y el identificador del comercio.',
  'verificacion-invalida': 'Falta la verificación: verifique el teléfono primero.',
  'verificacion-usada': 'Esa verificación ya se usó: verifique el teléfono de nuevo.',
  'verificacion-vencida': 'La verificación venció (vale 5 minutos): verifique el teléfono de nuevo.',
  'verificacion-ajena': 'Esa verificación no corresponde a este teléfono o a este usuario: verifique de nuevo.',
  'reinicio-sin-auditoria': 'No se pudo registrar el reinicio, por eso no se tocó nada. Vuelva a intentarlo en un momento.',
  'reinicio-fallo': 'El reinicio pudo quedar a medias. Verifique el teléfono de nuevo para ver qué quedó.',
};

/** El error del servidor en lenguaje claro: por código si se conoce; si no, el mensaje del servidor; si no, el respaldo. */
export function textoDeError(e: unknown, respaldo = 'No se pudo completar la operación. Vuelva a intentarlo.'): string {
  const porCodigo = POR_CODIGO[codigoDeError(e)];
  if (porCodigo) return porCodigo;
  const m = (e as { message?: unknown } | null | undefined)?.message;
  return typeof m === 'string' && m.trim() !== '' && !/^internal$/i.test(m) ? m : respaldo;
}

/** ¿Hay que volver a entrar con Google? Lo dice el código de detalle del servidor, no cualquier `unauthenticated`. */
export const pideVolverAEntrar = (e: unknown): boolean => codigoDeError(e) === 'sesion-vieja';
