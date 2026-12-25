/**
 * EL ARNES DEL CHAT DE NOVUCHAT PARA LA RED DE PARIDAD (etapa E0 de su migracion a la nueva arquitectura; meta cerrada en `PARIDAD.md`). Modulo compartido (no es una suite).
 *
 * Es el mundo simulado de `../../chat-novuchat-flujo.test.ts` (`crear`, `jugar`, `rafaga`, `panel`, `respuestaDelModelo` y sus ayudantes), EXTRAIDO TAL CUAL: el cuerpo de cada funcion es el de esa
 * prueba, que NO se toca (sigue con su propia copia). Lo unico que cambia es el sitio de las constantes (aqui se exportan) y que `jugar` no evalua `propiedades()` (las expectativas de esa suite
 * no son de esta red: aqui solo se observa y se compara). Si el arnes de la suite original cambia, este se actualiza a la par.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Flujo, J } from '../../lib/flujo';
import { crearMundo, type Doble, type Enviado, type LlamadaDoble, type Mundo, type ResultadoTurno } from '../../lib/n8n-de-mentira';
import { doblesDelGuardado } from '../../lib/doble-guardado';
import { crearServidorDeSesion, type ServidorDeSesion } from '../../../../Flujos/src/core/sin-agente/herramientas/servidor-de-sesion.mjs';
import { URL_ANTHROPIC, VERSION_ANTHROPIC } from '../../../../Flujos/src/core/modelo/modelo.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
const CARPETA = join(AQUI, '../../../../Flujos/clientes/novuchat');
const DATOS = join(AQUI, '../../../scripts/datos/chat-novuchat');
const leerFlujo = (archivo: string): Flujo => JSON.parse(readFileSync(join(CARPETA, archivo), 'utf8')) as Flujo;
// Sin los dos JSON armados la suite FALLA (no se omite): `readFileSync` lanza al cargar el archivo.
export const PRODUCCION: Flujo = leerFlujo('chat-novuchat.novuchat.json');
export const PRUEBA: Flujo = leerFlujo('chat-novuchat.prueba.json');
export const NOVUCHAT: J = (JSON.parse(readFileSync(join(DATOS, 'novuchat.json'), 'utf8')) as J)['datos'] as J;
// El proveedor del flujo versionado sale del dato `datos.modelo` (el modelo es un parámetro: ningún id escrito a mano en las pruebas).
const MODELO_DEL_DATO = String(NOVUCHAT['modelo']);
export const PROVEEDOR_VERSIONADO: 'gemini' | 'claude' = MODELO_DEL_DATO.startsWith('claude-') ? 'claude' : 'gemini';
const MODELO_GEMINI = 'gemini-3.5-flash-lite'; // solo para armar en memoria la variante Gemini (no versionada)
// ------------------------------------------------------------------------------ datos de ejemplo
export const PID = '59100000003'; // phone_number_id del número de WhatsApp del negocio
export const MAMA = '59100000011';
export const OTRA = '59100000022';
export const TERCERA = '59100000033';
export const REC = '59100000001'; // recepción: el destino del botón y del aviso (en esta prueba es también quien escribe en el caso «recepción»)
export const ID_PLANILLA = 'PLANILLA_DE_PRUEBA_' + 'x'.repeat(26);
export const SUSPENDIDO = 'En este momento no podemos atenderte por este medio. Gracias por escribirnos.';
export const AHORA = Date.UTC(2026, 9, 5, 14, 0, 0);
export const MIN = 60_000;
export const HORA = 60 * MIN;
const CIERRE_RUBRO = '¿Te gustaría ver nuestros planes? 🤝';
const CIERRE_PRECIOS = '¿Te gustaría hablar con alguien de nuestro equipo para evaluar juntos qué plan es el ideal para empezar? 🤝';
export const digitos = (s: unknown): string => String(s ?? '').replace(/\D/g, '');
/** El cuerpo con los párrafos (Estándar 3.1) vuelto a una línea: compara el CONTENIDO de lo que sale sin depender de dónde se partió. */
export const plano = (s: string): string => s.replace(/\s+/g, ' ').trim();


// La consola de NovuChat de ejemplo. Trae rubros VIEJOS a propósito (los de la consola NO se usan: este chat tiene los suyos) y topes de conversaciones en `incluye` (nunca deben salir).
export const PLANES: J[] = [
  { nombre: 'Impulso', precioUsd: 25, periodo: 'mes', incluye: '100 conversaciones al mes; hasta 20 productos' },
  { nombre: 'Crecimiento', precioUsd: 50, periodo: 'mes', incluye: '220 conversaciones al mes; hasta 100 productos' },
  { nombre: 'Pro', precioUsd: 90, periodo: 'mes', incluye: '500 conversaciones al mes; hasta 500 productos' },
];
export const CARGOS: J[] = [
  { nombre: 'Instalación estándar', precioUsd: 65, desde: false, detalle: 'Pago único, llave en mano.' },
  { nombre: 'Instalación a medida', precioUsd: 125, desde: true, detalle: 'Integración con tu sistema; se cotiza.' },
];
// (17/12/2026) la imagen de la promo navideña de Silvana: el nombre del archivo lleva la marca `datos.promo.imagenPlanes`; con la promo vigente es la ÚNICA imagen que sale
export const ARCHIVO_PROMO = { url: 'https://firebasestorage.googleapis.com/v0/b/ejemplo-novuchat/o/planes-promo-navidad.jpg', tipo: 'imagen', nombreArchivo: 'planes-promo-navidad.jpg' };
export const ARCHIVO = { url: 'https://firebasestorage.googleapis.com/v0/b/ejemplo-novuchat/o/planes.png', tipo: 'imagen', nombreArchivo: 'Planes.png' };
export const RUBROS_VIEJOS: J[] = [
  { id: 'salud-y-belleza', nombre: 'Salud y Belleza', solucion: 'Agenda sola.', flujoSugerido: 'agendamiento' },
  { id: 'leads-de-ventas', nombre: 'Leads de Ventas', solucion: 'miniCRM y Kanban.', flujoSugerido: 'a_medida' },
];
export function panel(extra: J = {}, oferta: J = {}): J {
  return {
    tenantId: 'novuchat', flujo: 'onboarding', estadoComercio: 'activo', phoneNumberId: PID,
    operacion: { numeroRecepcion: REC, horarioAtencion: '' },
    datosDelNegocio: { nombreNegocio: 'NovuChat' },
    voz: { nivelEmojis: 'muchos', nombreAsistente: 'Kenji' },
    onboarding: { plantillaAviso: 'solicitud_contacto', rubros: RUBROS_VIEJOS, planes: PLANES, cargosUnicos: CARGOS, aclaraciones: [], archivoPlanes: ARCHIVO, ...oferta },
    campanas: [],
    atencion: { estado: 'normal' },
    ...extra,
  };
}

// La hoja «Leads_CRM»: encabezados en la fila 3 (A3:N3). Es el esquema de `decidir-fila-de-la-planilla.js` (módulo crm, mapa de NovuChat).
export const ENC = ['ID Lead', 'Fecha Registro', 'Nombre y Apellido', 'Empresa / Cliente', 'Teléfono WhatsApp', 'Rubro', 'Etapa Funnel', 'Origen / Canal', 'Calificación IA', 'Resumen Chatbot IA',
  'Próxima acción', 'Notas del equipo', 'Estado Comercial', 'Responsable'];
export const COL = { empresa: 'Empresa / Cliente', nombre: 'Nombre y Apellido', rubro: 'Rubro', origen: 'Origen / Canal', calificacion: 'Calificación IA', resumen: 'Resumen Chatbot IA', id: 'ID Lead' };

// ------------------------------------------------------------------------------ mensajes entrantes
let seqMsg = 0;
export const valorMeta = (msg: J, from: string, op: { wamid?: string; perfil?: string; phoneId?: string; referral?: J } = {}): J => ({
  messaging_product: 'whatsapp',
  metadata: { display_phone_number: PID, phone_number_id: op.phoneId ?? PID },
  contacts: [{ profile: { name: op.perfil ?? 'Ana Pérez' }, wa_id: from }],
  messages: [Object.assign({ from, id: op.wamid ?? `wamid.IN${++seqMsg}`, timestamp: '1' }, msg, op.referral ? { referral: op.referral } : {})],
});
export const mTexto = (body: string): J => ({ type: 'text', text: { body } });
export const mLista = (id: string, title = 'x'): J => ({ type: 'interactive', interactive: { type: 'list_reply', list_reply: { id, title } } });
export const mBoton = (id: string, title = 'x'): J => ({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title } } });
export const mImagen = (pie?: string): J => ({ type: 'image', image: { id: 'media-img', mime_type: 'image/jpeg', ...(pie ? { caption: pie } : {}) } });
export const mAudio = (): J => ({ type: 'audio', audio: { id: 'media-aud', mime_type: 'audio/ogg; codecs=opus', voice: true } });
export const mDocumento = (): J => ({ type: 'document', document: { id: 'media-doc', mime_type: 'application/pdf', filename: 'menu.pdf' } });
export const mUbicacion = (): J => ({ type: 'location', location: { latitude: -16.5, longitude: -68.1, name: 'Mi casa' } });
export const mSticker = (): J => ({ type: 'sticker', sticker: { id: 'media-stk', mime_type: 'image/webp' } });
export const mReaccion = (): J => ({ type: 'reaction', reaction: { message_id: 'wamid.X', emoji: '👍' } });

// ------------------------------------------------------------------------------ lo que sale por Graph
export const inter = (e: Enviado): J => (e.payload['interactive'] ?? {}) as J;
export const tipoInter = (e: Enviado): string => String(inter(e)['type'] ?? '');
export const botonesDe = (e: Enviado): { id: string; title: string }[] => (((inter(e)['action'] ?? {})['buttons'] ?? []) as J[]).map((b) => b['reply'] as { id: string; title: string });
export const filasDe = (e: Enviado): J[] => ((((inter(e)['action'] ?? {})['sections'] ?? []) as J[]).flatMap((s) => (s['rows'] ?? []) as J[]));
export const urlDe = (e: Enviado): string => String((((inter(e)['action'] ?? {})['parameters']) ?? {})['url'] ?? '');
// (los planes SIN botones —el botón del equipo sale solo al derivar, 23/10— salen como mensaje `image` con `caption`; el «encabezado» es entonces la propia imagen)
export const encabezadoDe = (e: Enviado): J | undefined => (e.tipo === 'image' ? { type: 'image', image: e.payload['image'] } : (inter(e)['header'] as J | undefined));
export const idsBotones = (e: Enviado): string[] => botonesDe(e).map((b) => b.id);
export const titulosBotones = (e: Enviado): string[] => botonesDe(e).map((b) => b.title);
export const idsFilas = (e: Enviado): string[] => filasDe(e).map((f) => String(f['id']));
export const idDe = (e: Enviado): string => String(((e.respuesta['messages'] ?? []) as J[])[0]?.['id'] ?? '');
export const todoElTexto = (t: { mensajes: Enviado[] }): string => t.mensajes.map((e) => e.cuerpo).join('\n');

// ------------------------------------------------------------------------------ el mundo
export interface Llamada { cuerpo: J; url: string }
/** Lo que dice el modelo: 'ERROR' (HTTP caído), un texto crudo, un objeto (se completa con lo mínimo) o una función de la petición. */
export type Modelo = 'ERROR' | string | J | ((cuerpo: J, n: number) => 'ERROR' | string | J);
export interface W {
  mundo: Mundo;
  panel: J | false;
  respuestaPanel: J | null;
  ingesta: J | undefined;
  modelo: { con: Modelo; llamadas: Llamada[]; reintentos: Llamada[] };
  medio: { transcripcion: string | null; categoria: string | null; texto: string; bytes: number };
  graph: { falla: (payload: J, nodo: string) => boolean };
  hoja: { filas: string[][]; formulas: string[]; llamadas: { nodo: string; rango: string; formato: string }[]; falla: boolean; antesDeReleer?: () => void };
  config: J[];
  malFormado: string[];
  turnos: T[];
  seqSalida: number;
  alEsperar: (() => void) | null;
  esperas: number[];
  compromisos: { nodo: string; cuerpo: J }[];
  /** El estado de la conversación en el servidor (la rama `sesion` de `configuracionFlujo`, de mentira): el MISMO para todos los mundos de una ráfaga. */
  servidor: ServidorDeSesion;
  /**
   * La campaña saliente, de mentira. `srv`: lo que `configuracionFlujo` contesta en `campanaSaliente` cuando el cuerpo trae `campana` (por defecto, `citada` solo si el `context.id` es el de la plantilla de ejemplo; `primeraEnVentana` falso).
   * `resultado`: lo que la ingesta contesta en `campanaSaliente.resultado` al reporte `campana_respuesta` (por defecto `baja` para «no» y `respuesta` para «sí»). `ingestaCaida`: la ingesta no responde (error HTTP).
   */
  campana: { srv: J | ((cuerpo: J) => J) | null; resultado: ((cuerpo: J) => string | null) | null; ingestaCaida: boolean };
}
export type T =ResultadoTurno & { aMi: Enviado[]; aRecepcion: Enviado[]; plantillas: Enviado[]; modeloLlamadas: Llamada[] };

export const MODELO_BASE: J = { mensaje: '', accion: 'ninguna', rubro: 'ninguno', necesidad: '', nombre: '', empresa: '', descarte: 'ninguno' };
export const respuestaDeGemini = (texto: string): J => ({ candidates: [{ content: { parts: [{ text: texto }] } }] });
export function respuestaDelModelo(c: 'ERROR' | string | J): J {
  if (c === 'ERROR') return { error: { message: 'The service is currently unavailable.', httpCode: '503' } };
  if (typeof c === 'object' && c['error']) return c; // un error ya armado (el ítem de error del nodo HTTP: `{ error: { message, httpCode } }`)
  if (typeof c === 'string') return respuestaDeGemini(c);
  return respuestaDeGemini(JSON.stringify(Object.assign({}, MODELO_BASE, c)));
}
/** Los turnos que llegaron al modelo, con una forma única para los dos proveedores: Gemini manda `contents` ({role: user|model, parts}); Anthropic, `messages` ({role: user|assistant, content}). */
function turnosDelPedido(cuerpo: J): J[] {
  if (Array.isArray(cuerpo['contents'])) return cuerpo['contents'] as J[];
  return ((cuerpo['messages'] ?? []) as J[]).map((m) => ({
    role: m['role'] === 'assistant' ? 'model' : 'user',
    parts: (typeof m['content'] === 'string' ? [{ text: m['content'] }] : (m['content'] as J[]).map((c) => ({ text: String(c['text'] ?? '') }))) as J[],
  }));
}
export const clonar = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function efectoEnLaCelda(w: W, valor: unknown, formato: string): string {
  const v = String(valor ?? '');
  if (formato === 'USER_ENTERED') {
    if (v.startsWith("'")) return v.slice(1);
    if (/^[=+\-@]/.test(v)) w.hoja.formulas.push(v);
  }
  return v;
}

export interface OpcionesDelMundo { servidor?: ServidorDeSesion; flujo?: Flujo; proveedor?: 'gemini' | 'claude'; panel?: J | false; config?: Record<string, unknown>; ingesta?: J; ahoraMs?: number; sinEsperaDeRafaga?: boolean }

let contadorDeEjecuciones = 0;
/** Pone a cero el contador de ejecuciones (el id de compromiso lo lleva): cada guion de la red de paridad arranca de cero para que dos corridas den los mismos ids. */
export const reiniciarEjecuciones = (): void => { contadorDeEjecuciones = 0; seqMsg = 0; };
export function crear(op0: OpcionesDelMundo = {}): W {
  const op: OpcionesDelMundo = { ...op0, proveedor: op0.proveedor ?? PROVEEDOR_VERSIONADO };
  // El n8n de mentira da SIEMPRE el mismo `$execution.id`; en n8n real cada ejecución tiene el suyo. Cada «Traer configuración» (el inicio de una ejecución) estrena un número que se suma al idCompromiso.
  let ejecucion = 0;
  const w: W = {
    mundo: undefined as unknown as Mundo, panel: op.panel === undefined ? panel() : op.panel, respuestaPanel: null, ingesta: op.ingesta,
    modelo: { con: 'ERROR', llamadas: [], reintentos: [] },
    medio: { transcripcion: 'quiero información de planes', categoria: 'otro', texto: '', bytes: 5000 },
    graph: { falla: () => false },
    hoja: { filas: [], formulas: [], llamadas: [], falla: false },
    config: [], malFormado: [], turnos: [], seqSalida: 0, alEsperar: null, esperas: [], compromisos: [],
    servidor: op.servidor ?? crearServidorDeSesion({ ahoraMs: () => w.mundo.ahora() }),
    campana: { srv: null, resultado: null, ingestaCaida: false },
  };
  const reporte = (ll: LlamadaDoble): J => {
    if (ll.encabezados['X-NovuChat-Numero'] !== PID) w.malFormado.push(`${ll.nodo}: falta X-NovuChat-Numero (${String(ll.encabezados['X-NovuChat-Numero'])})`);
    if (!/cloudfunctions\.net\/ingesta$/.test(ll.url)) w.malFormado.push(`${ll.nodo}: URL inesperada ${ll.url}`);
    const cuerpo = (ll.cuerpo ?? {}) as J;
    if (w.campana.ingestaCaida && cuerpo['evento'] === 'campana_respuesta') return { error: { message: 'The service is currently unavailable.', httpCode: '503' } };
    const resultado = cuerpo['evento'] === 'campana_respuesta' ? (w.campana.resultado ? w.campana.resultado(cuerpo) : (cuerpo['respuestaCampana'] === 'no' ? 'baja' : 'respuesta')) : null;
    return Object.assign({ atencion: { estado: 'normal' }, servicio: { estado: 'activo' } }, w.ingesta ?? {}, resultado === null ? {} : { campanaSaliente: { resultado } });
  };
  // Lo que `configuracionFlujo` agrega cuando el cuerpo trae `campana` (E1, híbrido): nunca el idMeta.
  const campanaDe = (cuerpo: J | undefined): J | null => {
    const c = cuerpo?.['campana'] as J | undefined;
    if (!c) return null;
    const s = w.campana.srv;
    if (typeof s === 'function') return s(cuerpo as J);
    return s ?? { citada: c['contextoId'] === 'wamid.PLANTILLA1', primeraEnVentana: false, campanaId: 'retomar-1' };
  };
  const envio = (nodo: string): Doble => (ll) => {
    const payload = (ll.cuerpo ?? {}) as J;
    if (!new RegExp(`^https://graph\\.facebook\\.com/v\\d+\\.\\d+/${PID}/messages$`).test(ll.url)) w.malFormado.push(`${nodo}: URL de Graph inesperada ${ll.url}`);
    // Como el envío común de n8n (sin `neverError`): un rechazo de Meta es un ítem con `error`; un envío aceptado trae `messages[0].id`.
    if (w.graph.falla(payload, nodo)) return { error: { message: '(#132000) Meta rechazó el mensaje', httpCode: '400' } };
    return { messaging_product: 'whatsapp', contacts: [], messages: [{ id: `wamid.OUT${++w.seqSalida}` }] };
  };
  const registrarHoja = (ll: LlamadaDoble): void => {
    const p = ll.parametros;
    w.hoja.llamadas.push({ nodo: ll.nodo, rango: String(p['options']?.['dataLocationOnSheet']?.['values']?.['range'] ?? ''), formato: String(p['options']?.['cellFormat'] ?? '') });
  };
  const errorDeGoogle = (): J => ({ error: { name: 'NodeApiError', message: 'PERMISSION_DENIED', httpCode: '403' } });
  const celdas = (f: string[]): J => Object.fromEntries(ENC.map((h, c) => [h, f[c] ?? '']));
  const llamarModelo = (cual: 'llamadas' | 'reintentos'): Doble => (ll) => {
    w.modelo[cual].push({ cuerpo: (ll.cuerpo ?? {}) as J, url: ll.url });
    if (!/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-[a-z0-9.-]+:generateContent$/.test(ll.url)) w.malFormado.push(`${ll.nodo}: URL del modelo inesperada ${ll.url}`);
    const n = w.modelo.llamadas.length + w.modelo.reintentos.length;
    const c = typeof w.modelo.con === 'function' ? w.modelo.con((ll.cuerpo ?? {}) as J, n) : w.modelo.con;
    return respuestaDelModelo(c);
  };
  // El proveedor Claude (PR-1 del adaptador): el doble de las dos llamadas a Anthropic. Contesta lo MISMO que diría Gemini (`w.modelo.con`), con la forma de Anthropic: una herramienta usada, un texto, o el error de la llamada.
  const llamarAnthropic = (cual: 'llamadas' | 'reintentos'): Doble => (ll) => {
    w.modelo[cual].push({ cuerpo: (ll.cuerpo ?? {}) as J, url: ll.url });
    if (ll.url !== URL_ANTHROPIC) w.malFormado.push(`${ll.nodo}: URL del modelo inesperada ${ll.url}`);
    if (ll.encabezados['anthropic-version'] !== VERSION_ANTHROPIC) w.malFormado.push(`${ll.nodo}: falta la cabecera anthropic-version`);
    const n = w.modelo.llamadas.length + w.modelo.reintentos.length;
    const c = typeof w.modelo.con === 'function' ? w.modelo.con((ll.cuerpo ?? {}) as J, n) : w.modelo.con;
    const g = respuestaDelModelo(c);
    if (g['error']) return g;
    const texto = String((((g['candidates'] as J[])[0]!['content'] as J)['parts'] as J[])[0]!['text']);
    let objeto: J | null = null;
    try { const o = JSON.parse(texto) as unknown; objeto = o && typeof o === 'object' && !Array.isArray(o) ? (o as J) : null; } catch { objeto = null; }
    const parada = (w as unknown as { parada?: string }).parada;
    return { id: 'msg_x', type: 'message', role: 'assistant', stop_reason: parada ?? (objeto ? 'tool_use' : 'end_turn'), content: objeto ? [{ type: 'tool_use', id: 'tu_x', name: 'responder', input: objeto }] : [{ type: 'text', text: texto }] };
  };
  const descripcion = (): J => (w.medio.categoria === null ? { error: { message: 'no se pudo describir' } } : { content: { parts: [{ text: JSON.stringify({ categoria: w.medio.categoria, texto: w.medio.texto }) }] } });
  const dobles: Record<string, Doble> = {
    // La rama común del GUARDADO de medios: el doble del servidor responde «guardado_apagado» (la bandera por defecto), sin mensajes de más.
    ...doblesDelGuardado().dobles,
    'Traer configuración': (ll) => {
      w.config.push({ numero: ll.encabezados['X-NovuChat-Numero'], cuerpo: ll.cuerpo });
      ejecucion = ++contadorDeEjecuciones;
      // La rama `sesion` (leer): el estado de la conversación viaja en la misma respuesta de configuración; un fallo del servidor se devuelve tal cual.
      const sesion = ll.cuerpo && ll.cuerpo['sesion'] ? w.servidor.atender(PID, ll.cuerpo) : null;
      if (sesion && sesion.statusCode !== 200) return { statusCode: sesion.statusCode, body: sesion.body };
      const camp = campanaDe(ll.cuerpo as J | undefined);
      const conEstado = (r: J): J => {
        const con = sesion && r['statusCode'] === 200 && r['body'] && typeof r['body'] === 'object' ? { ...r, body: { ...(r['body'] as J), conversacion: sesion.body['conversacion'], visto: sesion.body['visto'] } } : r;
        return camp && con['statusCode'] === 200 && con['body'] && typeof con['body'] === 'object' ? { ...con, body: { ...(con['body'] as J), campanaSaliente: camp } } : con;
      };
      if (w.respuestaPanel) return conEstado(w.respuestaPanel);
      return w.panel === false ? { statusCode: 500, body: { error: 'sin panel' } } : conEstado({ statusCode: 200, body: w.panel });
    },
    // El compromiso de la ficha (acción comprometer): mismo anfitrión y misma cabecera que «Traer configuración»; el servidor de mentira decide como el núcleo.
    ...Object.fromEntries(['Comprometer evento', 'Comprometer evento (2.º intento)', 'Comprometer evento (3.º intento)', 'Comprometer turno', 'Comprometer turno (2.º intento)', 'Comprometer compensación'].map((nodo): [string, Doble] => [nodo, (ll) => {
      if (ll.encabezados['X-NovuChat-Numero'] !== PID) w.malFormado.push(`${nodo}: falta X-NovuChat-Numero (${String(ll.encabezados['X-NovuChat-Numero'])})`);
      if (!/cloudfunctions\.net\/configuracionFlujo$/.test(ll.url)) w.malFormado.push(`${nodo}: URL inesperada ${ll.url}`);
      const cuerpo = (ll.cuerpo ?? {}) as J;
      if (Object.keys(cuerpo).sort().join() !== 'sesion,telefono') w.malFormado.push(`${nodo}: el cuerpo trae más que telefono y sesion`);
      w.compromisos.push({ nodo, cuerpo: clonar(cuerpo) });
            const q = cuerpo['sesion'] as J;
      return w.servidor.atender(PID, { ...cuerpo, sesion: { ...q, idCompromiso: `${String(q['idCompromiso'])}-x${ejecucion}` } });
    }])),
    'Reportar mensaje (entrante)': reporte,
    'Reportar mensaje (saliente)': reporte,
    'Obtener URL del medio (general)': () => ({ id: 'm', url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/medio-1', mime_type: 'image/jpeg', file_size: w.medio.bytes }),
    'Descargar medio': () => ({ descargado: true }),
    'Transcribir audio': () => (w.medio.transcripcion === null ? { error: { message: 'sin transcripción' } } : { content: { parts: [{ text: w.medio.transcripcion }] } }),
    'Describir imagen': descripcion,
    'Describir documento': descripcion,
    'Esperar ráfaga': (ll) => { w.esperas.push(Number(ll.parametros['amount'])); if (w.alEsperar) w.alEsperar(); return ll.item; },
    // Con Claude, «Llamar al modelo» y «Reintentar el modelo» son nodos Code (la respuesta con la forma de Gemini) y corren de verdad; el doble va en la llamada a Anthropic.
    ...(op.proveedor === 'claude'
      ? { 'Llamar al modelo (Anthropic)': llamarAnthropic('llamadas'), 'Reintentar el modelo (Anthropic)': llamarAnthropic('reintentos') }
      : { 'Llamar al modelo': llamarModelo('llamadas'), 'Reintentar el modelo': llamarModelo('reintentos') }),
    'Enviar a WhatsApp': envio('Enviar a WhatsApp'),
    'Enviar respaldo': envio('Enviar respaldo'),
    'Buscar teléfono en planilla': (ll) => {
      registrarHoja(ll);
      if (w.hoja.falla) return errorDeGoogle();
      const valores = (((ll.parametros['filtersUI'] ?? {})['values'] ?? []) as J[]).map((v) => String(v['lookupValue'] ?? ''));
      // (como Google: TODAS las filas con ese teléfono, no solo la primera)
      const hallazgos = w.hoja.filas.map((f, k) => ({ f, k })).filter(({ f }) => valores.includes(String(f[4] ?? '')));
      return hallazgos.length === 0 ? {} : hallazgos.map(({ f, k }) => Object.assign({ row_number: k + 2 }, Object.fromEntries(ENC.slice(0, 10).map((h, c) => [h, f[c] ?? ''])))) as unknown as J;
    },
    // La relectura justo antes de agregar (reclamo 62): igual que «Buscar teléfono», y con un gancho para simular que OTRA ejecución agregó su fila entre la primera lectura y esta.
    'Releer teléfono antes de agregar': (ll) => {
      registrarHoja(ll);
      if (w.hoja.antesDeReleer) { const otra = w.hoja.antesDeReleer; w.hoja.antesDeReleer = undefined; otra(); }
      if (w.hoja.falla) return errorDeGoogle();
      const valores = (((ll.parametros['filtersUI'] ?? {})['values'] ?? []) as J[]).map((v) => String(v['lookupValue'] ?? ''));
      const hallazgos = w.hoja.filas.map((f, k) => ({ f, k })).filter(({ f }) => valores.includes(String(f[4] ?? '')));
      return hallazgos.length === 0 ? {} : hallazgos.map(({ f, k }) => Object.assign({ row_number: k + 2 }, Object.fromEntries(ENC.slice(0, 10).map((h, c) => [h, f[c] ?? ''])))) as unknown as J;
    },
    'Leer IDs de la planilla': (ll) => {
      registrarHoja(ll);
      if (w.hoja.falla) return errorDeGoogle();
      return w.hoja.filas.length ? w.hoja.filas.map((f, j) => ({ row_number: j + 2, 'ID Lead': f[0] ?? '' })) : [{}];
    },
    'Agregar fila': (ll) => {
      registrarHoja(ll);
      const formato = String(ll.parametros['options']?.['cellFormat'] ?? '');
      const fila = ENC.map((h) => (h in ll.item ? efectoEnLaCelda(w, ll.item[h], formato) : ''));
      w.hoja.filas.push(fila);
      return Object.assign(celdas(fila), { row_number: w.hoja.filas.length + 3 });
    },
    'Actualizar fila': (ll) => {
      registrarHoja(ll);
      const formato = String(ll.parametros['options']?.['cellFormat'] ?? '');
      const fila = w.hoja.filas[Number(ll.item['row_number']) - 4];
      if (!fila) return { error: { name: 'NodeApiError', message: 'la fila no existe' } };
      ENC.forEach((h, c) => { if (h in ll.item) fila[c] = efectoEnLaCelda(w, ll.item[h], formato); });
      return Object.assign(celdas(fila), { row_number: ll.item['row_number'] });
    },
  };
  w.mundo = crearMundo({
    flujo: op.flujo ?? PRODUCCION, dobles, ahoraMs: op.ahoraMs ?? AHORA,
    configBase: { phoneNumberIdEsperado: PID, numeroRecepcion: REC, planillaProspectosId: ID_PLANILLA, planillaProspectosHoja: 'Leads_CRM', mensajeComercioSuspendido: SUSPENDIDO, ...(op.config ?? {}) },
    roles: { mensajes: ['Enviar a WhatsApp', 'Enviar respaldo'], extraer: [op.proveedor === 'claude' ? 'Llamar al modelo (Anthropic)' : 'Llamar al modelo'] },
  });
  return w;
}

// ------------------------------------------------------------------------------ lo que se lee del mundo
export type Ficha = J & { rubro: string; hechos: J; historial: { r: string; t: string }[]; cola: J[] };
export const ESPACIO = 'chat-novuchat';
/** La ficha tal como la guardó el servidor (el estado de la conversación), o undefined si no hay. */
export const fichaDe = (w: W, tel: string): Ficha | undefined => (w.servidor.conversacion(PID, ESPACIO, tel).estado ?? undefined) as Ficha | undefined;
/** Siembra una ficha en el servidor sin pasar por el flujo (como el estado que dejó una conversación anterior). `null` la borra (reseteo). */
export const sembrar = (w: W, tel: string, ficha: J | null): void => w.servidor.sembrar(PID, ESPACIO, tel, ficha);
export const filaDe = (w: W, tel: string): Record<string, string> | undefined => {
  const f = w.hoja.filas.find((r) => digitos(r[4]) === tel);
  return f ? (Object.fromEntries(ENC.map((h, c) => [h, f[c] ?? ''])) as Record<string, string>) : undefined;
};
export const califDe = (w: W, tel: string): string | undefined => filaDe(w, tel)?.[COL.calificacion];
export const mensajesTotales = (w: W): number => w.turnos.reduce((n, t) => n + t.aMi.length, 0);
export const plantillasTotales = (w: W): number => w.turnos.reduce((n, t) => n + t.plantillas.length, 0);

export const dice = (mensaje: string, extra: J = {}): J => Object.assign({ mensaje }, extra);

// ------------------------------------------------------------------------------ jugar y rafaga
/** Juega una conversación de UN teléfono contra un mundo (como la de la suite, sin `propiedades()`: aquí solo se observa). */
export function jugar(w: W, from: string, opc: { perfil?: string; referral?: J; sinPropiedades?: boolean; via?: string; prueba?: J; wamid?: () => string } = {}) {
  const turno = (msg: J, entrada: string, avanzarMin?: number): T => {
    const valor = valorMeta(msg, from, { perfil: opc.perfil, referral: opc.referral });
    const cuerpoEntrada: J = opc.prueba ? { body: { ...valor, ...opc.prueba } } : valor;
    const r = w.mundo.turno(cuerpoEntrada, avanzarMin === undefined ? { via: opc.via } : { avanzarMin, via: opc.via });
    const t: T = Object.assign(r, {
      aMi: r.mensajes.filter((e) => e.a === from && e.tipo !== 'template' && !e.respuesta['error'] && idDe(e) !== ''),
      aRecepcion: r.mensajes.filter((e) => e.a === REC),
      plantillas: r.mensajes.filter((e) => e.tipo === 'template'),
      modeloLlamadas: [] as Llamada[],
    });
    w.turnos.push(t);
    return t;
  };
  return {
    texto: (s: string, min?: number) => turno(mTexto(s), s, min),
    lista: (id: string, min?: number) => turno(mLista(id, id), `[lista ${id}]`, min),
    boton: (id: string, min?: number) => turno(mBoton(id, id), `[botón ${id}]`, min),
    imagen: (pie?: string) => turno(mImagen(pie), `[imagen ${pie ?? ''}]`),
    audio: () => turno(mAudio(), '[audio]'),
    documento: () => turno(mDocumento(), '[documento]'),
    crudo: (msg: J, nombre: string, min?: number) => turno(msg, nombre, min),
  };
}

// ------------------------------------------------------------------------------ la ráfaga: tres ejecuciones que comparten los datos estáticos y se despiertan en cadena
/**
 * Cada evento arranca su PROPIA ejecución (su mundo). Todas registran su evento, esperan y, al «despertar», miran si el suyo sigue siendo el último: la cadena
 * es anidada (la 1.ª espera → corre la 2.ª → espera → corre la 3.ª) y, al volver, cada mundo recibe los datos estáticos que dejó el siguiente. Así la 3.ª (la última)
 * responde por todas, y la 2.ª y la 1.ª «despiertan» ya con el estado final y terminan sin enviar nada: es lo que n8n haría con tres ejecuciones de 2,5 s.
 */
export function rafaga(entradas: J[], from: string, preparar?: (w: W) => void, avanceMs = 1000, opMundo: OpcionesDelMundo = {}, alCrear?: (w: W) => void): { ws: W[]; resultados: ResultadoTurno[]; aMi: Enviado[]; plantillas: Enviado[] } {
  const ws = entradas.map((_, i) => crear({ ...opMundo, ahoraMs: (opMundo.ahoraMs ?? AHORA) + i * avanceMs }));
  if (alCrear) ws.forEach((w) => alCrear(w));
  // El estado de la conversación vive en el servidor: es UNO para todas las ejecuciones (lo que antes hacía `sincronizar` con los datos estáticos).
  for (const w of ws.slice(1)) { w.servidor = ws[0]!.servidor; w.compromisos = ws[0]!.compromisos; }
  for (const w of ws.slice(1)) { w.hoja = ws[0]!.hoja; w.modelo = ws[0]!.modelo; w.malFormado = ws[0]!.malFormado; w.config = ws[0]!.config; w.medio = ws[0]!.medio; }
  if (preparar) preparar(ws[0]!);
  const resultados: ResultadoTurno[] = [];
  const sincronizar = (de: W, a: W): void => {
    for (const k of Object.keys(a.mundo.sd)) delete a.mundo.sd[k];
    Object.assign(a.mundo.sd, clonar(de.mundo.sd));
  };
  const correr = (i: number): void => {
    const w = ws[i]!;
    if (i + 1 < ws.length) {
      w.alEsperar = () => { sincronizar(w, ws[i + 1]!); correr(i + 1); sincronizar(ws[i + 1]!, w); };
    }
    resultados.push(w.mundo.turno(entradas[i]!, { avanzarMin: 0 }));
  };
  correr(0);
  const todos = resultados.flatMap((r) => r.mensajes);
  return { ws, resultados, aMi: todos.filter((e) => e.a === from && e.tipo !== 'template'), plantillas: todos.filter((e) => e.tipo === 'template') };
}
