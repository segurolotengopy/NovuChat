/**
 * ADAPTADOR DEL CHAT DE NOVUCHAT PARA LA PRUEBA COMÚN DEL ESTÁNDAR DEL ASISTENTE DE VENTA (28/11/2026).
 *
 * El chat de NovuChat (`Flujos/clientes/novuchat/chat-novuchat.novuchat.json`) es un asistente de CAPTACIÓN: atiende prospectos y vende NovuChat. NO es un comercio con catálogo
 * de productos ni cobra pedidos (no tiene «Cotejar en el servidor»), así que no entra en `flujosDeVenta()` y los puntos de catálogo (1.x), listados (2.2, 2.4, 2.5) y pedido y cobro (5.1 a 5.5,
 * 5.7 y 5.8) no le aplican. Este adaptador deja medir los que SÍ le aplican con el JSON de PRODUCCIÓN armado, sus nodos Code reales corriendo en el n8n de mentira y un MODELO SIMULADO
 * (el nodo `Llamar al modelo` es un doble que dice lo que la prueba le manda decir). Lo que se mide es lo que el cliente RECIBE (`Enviado`).
 *
 * Compatible con la interfaz `Adaptador` de `core/ux/estandar-venta.ts` (`abrir`, `mTexto`, `mLista`, `catalogoVigente`, `piezaEnPedido`): como el chat no tiene catálogo, `catalogoVigente()` es `[]`
 * y `piezaEnPedido()` es `''`; `abrir` ignora `enlace`, `qrEnCurso` y `conPedido`. Los doblés de red son una copia recortada de los de `chat-novuchat-flujo.test.ts` (que no los exporta).
 * Teléfonos sintéticos con ceros; el panel es de ejemplo; ningún dato real.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Flujo, J } from '../../lib/flujo';
import { crearMundo, type Doble, type Enviado, type LlamadaDoble, type Mundo, type ResultadoTurno } from '../../lib/n8n-de-mentira';
import { doblesDelGuardado } from '../../lib/doble-guardado';
import { crearServidorDeSesion, type ServidorDeSesion } from '../../../../Flujos/src/core/sin-agente/herramientas/servidor-de-sesion.mjs';
import type { Adaptador, ProductoVigente } from '../../core/ux/estandar-venta';

const AQUI = dirname(fileURLToPath(import.meta.url));
const CARPETA = join(AQUI, '../../../../Flujos/clientes/novuchat');
/** El JSON de PRODUCCIÓN armado y versionado (con el «WhatsApp Trigger»). Sin él la suite falla al cargar: no se omite. */
export const PRODUCCION: Flujo = JSON.parse(readFileSync(join(CARPETA, 'chat-novuchat.novuchat.json'), 'utf8')) as Flujo;

const PREFIJO = '591' + '000000';
export const PID = PREFIJO + '03';
export const CLIENTE = PREFIJO + '11';
export const OTRO_CLIENTE = PREFIJO + '22';
export const RECEPCION = PREFIJO + '01';
const AHORA = Date.UTC(2026, 9, 5, 14, 0, 0); // lunes 05/10/2026, 10:00 en La Paz
const ESPACIO = 'chat-novuchat';

const PLANES: J[] = [
  { nombre: 'Impulso', precioUsd: 25, periodo: 'mes', incluye: '100 conversaciones al mes; hasta 20 productos' },
  { nombre: 'Crecimiento', precioUsd: 50, periodo: 'mes', incluye: '220 conversaciones al mes; hasta 100 productos' },
  { nombre: 'Pro', precioUsd: 90, periodo: 'mes', incluye: '500 conversaciones al mes; hasta 500 productos' },
];
const CARGOS: J[] = [
  { nombre: 'Instalación estándar', precioUsd: 65, desde: false, detalle: 'Pago único, llave en mano.' },
  { nombre: 'Instalación a medida', precioUsd: 125, desde: true, detalle: 'Integración con tu sistema; se cotiza.' },
];
const ARCHIVO = { url: 'https://firebasestorage.googleapis.com/v0/b/ejemplo-novuchat/o/planes.png', tipo: 'imagen', nombreArchivo: 'Planes.png' };
const RUBROS_VIEJOS: J[] = [
  { id: 'salud-y-belleza', nombre: 'Salud y Belleza', solucion: 'Agenda sola.', flujoSugerido: 'agendamiento' },
  { id: 'leads-de-ventas', nombre: 'Leads de Ventas', solucion: 'miniCRM y Kanban.', flujoSugerido: 'a_medida' },
];
const panel = (): J => ({
  tenantId: 'novuchat', flujo: 'onboarding', estadoComercio: 'activo', phoneNumberId: PID,
  operacion: { numeroRecepcion: RECEPCION, horarioAtencion: '' },
  datosDelNegocio: { nombreNegocio: 'NovuChat' },
  voz: { nivelEmojis: 'muchos', nombreAsistente: 'Kenji' },
  onboarding: { plantillaAviso: 'solicitud_contacto', rubros: RUBROS_VIEJOS, planes: PLANES, cargosUnicos: CARGOS, aclaraciones: [], archivoPlanes: ARCHIVO },
  campanas: [],
  atencion: { estado: 'normal' },
});

const ENC = ['ID Lead', 'Fecha Registro', 'Nombre y Apellido', 'Empresa / Cliente', 'Teléfono WhatsApp', 'Rubro', 'Etapa Funnel', 'Origen / Canal', 'Calificación IA', 'Resumen Chatbot IA',
  'Próxima acción', 'Notas del equipo', 'Estado Comercial', 'Responsable'];

// ------------------------------------------------------------------------------ el modelo simulado
const MODELO_BASE: J = { mensaje: '', accion: 'ninguna', rubro: 'ninguno', necesidad: '', nombre: '', empresa: '', descarte: 'ninguno' };
const respuestaDeGemini = (texto: string): J => ({ candidates: [{ content: { parts: [{ text: texto }] } }] });
/** Lo que dice el modelo: 'ERROR' (HTTP caído), un texto crudo, un objeto (se completa con lo mínimo) o una función de la petición. */
export type Modelo = 'ERROR' | string | J | ((cuerpo: J, n: number) => 'ERROR' | string | J);
function respuestaDelModelo(c: 'ERROR' | string | J): J {
  if (c === 'ERROR') return { error: { message: 'The service is currently unavailable.', httpCode: '503' } };
  if (typeof c === 'string') return respuestaDeGemini(c);
  return respuestaDeGemini(JSON.stringify(Object.assign({}, MODELO_BASE, c)));
}
/** Un modelo que responde SIEMPRE lo mismo (el campo `mensaje`), con los campos que se pidan. */
export const dice = (mensaje: string, extra: J = {}): J => Object.assign({ mensaje }, extra);

// ------------------------------------------------------------------------------ el mundo
export interface MundoChat {
  mundo: Mundo;
  modelo: { con: Modelo; llamadas: J[] };
  servidor: ServidorDeSesion;
  /** Las plantillas de aviso a recepción que salieron (todas las corridas). */
  turnos: ResultadoTurno[];
}

let contadorDeEjecuciones = 0;
export function crearMundoChat(): MundoChat {
  let ejecucion = 0;
  const hoja: string[][] = [];
  let seqSalida = 0;
  const w: MundoChat = {
    mundo: undefined as unknown as Mundo,
    modelo: { con: 'ERROR', llamadas: [] },
    servidor: undefined as unknown as ServidorDeSesion,
    turnos: [],
  };
  w.servidor = crearServidorDeSesion({ ahoraMs: () => w.mundo.ahora() });
  const reporte = (_ll: LlamadaDoble): J => ({ atencion: { estado: 'normal' }, servicio: { estado: 'activo' } });
  const envio: Doble = () => ({ messaging_product: 'whatsapp', contacts: [], messages: [{ id: `wamid.OUT${++seqSalida}` }] });
  const llamarModelo: Doble = (ll) => {
    w.modelo.llamadas.push((ll.cuerpo ?? {}) as J);
    const n = w.modelo.llamadas.length;
    const c = typeof w.modelo.con === 'function' ? w.modelo.con((ll.cuerpo ?? {}) as J, n) : w.modelo.con;
    return respuestaDelModelo(c);
  };
  const celdas = (f: string[]): J => Object.fromEntries(ENC.map((h, c) => [h, f[c] ?? '']));
  const buscar: Doble = (ll) => {
    const valores = (((ll.parametros['filtersUI'] ?? {})['values'] ?? []) as J[]).map((v) => String(v['lookupValue'] ?? ''));
    const hallazgos = hoja.map((f, k) => ({ f, k })).filter(({ f }) => valores.includes(String(f[4] ?? '')));
    return hallazgos.length === 0 ? {} : hallazgos.map(({ f, k }) => Object.assign({ row_number: k + 2 }, Object.fromEntries(ENC.slice(0, 10).map((h, c) => [h, f[c] ?? ''])))) as unknown as J;
  };
  const dobles: Record<string, Doble> = {
    ...doblesDelGuardado().dobles,
    'Traer configuración': (ll) => {
      ejecucion = ++contadorDeEjecuciones;
      const sesion = ll.cuerpo && ll.cuerpo['sesion'] ? w.servidor.atender(PID, ll.cuerpo) : null;
      if (sesion && sesion.statusCode !== 200) return { statusCode: sesion.statusCode, body: sesion.body };
      const r: J = { statusCode: 200, body: panel() };
      return sesion ? { ...r, body: { ...(r['body'] as J), conversacion: sesion.body['conversacion'], visto: sesion.body['visto'] } } : r;
    },
    ...Object.fromEntries(['Comprometer evento', 'Comprometer evento (2.º intento)', 'Comprometer evento (3.º intento)', 'Comprometer turno', 'Comprometer turno (2.º intento)', 'Comprometer compensación'].map((nodo): [string, Doble] => [nodo, (ll) => {
      const cuerpo = (ll.cuerpo ?? {}) as J;
      const q = cuerpo['sesion'] as J;
      return w.servidor.atender(PID, { ...cuerpo, sesion: { ...q, idCompromiso: `${String(q['idCompromiso'])}-x${ejecucion}` } });
    }])),
    'Reportar mensaje (entrante)': reporte,
    'Reportar mensaje (saliente)': reporte,
    'Obtener URL del medio (general)': () => ({ id: 'm', url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/medio-1', mime_type: 'image/jpeg', file_size: 5000 }),
    'Descargar medio': () => ({ descargado: true }),
    'Transcribir audio': () => ({ content: { parts: [{ text: 'quiero información de planes' }] } }),
    'Describir imagen': () => ({ content: { parts: [{ text: JSON.stringify({ categoria: 'otro', texto: '' }) }] } }),
    'Describir documento': () => ({ content: { parts: [{ text: JSON.stringify({ categoria: 'otro', texto: '' }) }] } }),
    'Esperar ráfaga': (ll) => ll.item,
    'Llamar al modelo': llamarModelo,
    'Reintentar el modelo': llamarModelo,
    'Enviar a WhatsApp': envio,
    'Enviar respaldo': envio,
    'Buscar teléfono en planilla': buscar,
    'Releer teléfono antes de agregar': buscar,
    'Leer IDs de la planilla': () => (hoja.length ? hoja.map((f, j) => ({ row_number: j + 2, 'ID Lead': f[0] ?? '' })) : [{}]),
    'Agregar fila': (ll) => {
      const fila = ENC.map((h) => (h in ll.item ? String(ll.item[h] ?? '') : ''));
      hoja.push(fila);
      return Object.assign(celdas(fila), { row_number: hoja.length + 3 });
    },
    'Actualizar fila': (ll) => {
      const fila = hoja[Number(ll.item['row_number']) - 4];
      if (!fila) return { error: { name: 'NodeApiError', message: 'la fila no existe' } };
      ENC.forEach((h, c) => { if (h in ll.item) fila[c] = String(ll.item[h] ?? ''); });
      return Object.assign(celdas(fila), { row_number: ll.item['row_number'] });
    },
  };
  w.mundo = crearMundo({
    flujo: PRODUCCION, dobles, ahoraMs: AHORA,
    configBase: { phoneNumberIdEsperado: PID, numeroRecepcion: RECEPCION, planillaProspectosId: 'PLANILLA_DE_PRUEBA_' + 'x'.repeat(26), planillaProspectosHoja: 'Leads_CRM', mensajeComercioSuspendido: 'En este momento no podemos atenderte por este medio. Gracias por escribirnos.' },
    roles: { mensajes: ['Enviar a WhatsApp', 'Enviar respaldo'], extraer: ['Llamar al modelo'] },
  });
  return w;
}

// ------------------------------------------------------------------------------ mensajes entrantes y turnos
let seqMsg = 0;
const valorMeta = (msg: J, from: string): J => ({
  messaging_product: 'whatsapp',
  metadata: { display_phone_number: PID, phone_number_id: PID },
  contacts: [{ profile: { name: 'Ana Pérez' }, wa_id: from }],
  messages: [Object.assign({ from, id: `wamid.IN${++seqMsg}`, timestamp: '1' }, msg)],
});
export const mTexto = (body: string): J => ({ type: 'text', text: { body } });
export const mLista = (id: string, title = 'x'): J => ({ type: 'interactive', interactive: { type: 'list_reply', list_reply: { id, title, description: '' } } });
export const mBoton = (id: string, title = 'x'): J => ({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title } } });
export const mImagen = (): J => ({ type: 'image', image: { id: 'media-img', mime_type: 'image/jpeg' } });
export const mAudio = (): J => ({ type: 'audio', audio: { id: 'media-aud', mime_type: 'audio/ogg; codecs=opus', voice: true } });

/** Lo que el CLIENTE recibe en un turno (los mensajes a su número; las plantillas a recepción van aparte). */
export interface TurnoChat {
  dijo: string;
  entrada: J;
  aMi: Enviado[];
  plantillas: Enviado[];
  aRecepcion: Enviado[];
  modeloLlamado: boolean;
  /** Las causas con que el flujo rechazó lo que dijo el modelo en este turno (de la corrección que viaja en el reintento), o `[]`. */
  rechazos: string[];
  fallo: string | null;
}

export interface Conversacion {
  mundo: MundoChat;
  texto(s: string): TurnoChat;
  lista(id: string): TurnoChat;
  boton(id: string): TurnoChat;
  imagen(): TurnoChat;
  audio(): TurnoChat;
  /** Todos los turnos jugados, en orden. */
  turnos: TurnoChat[];
}

export function conversacion(op: { modelo?: Modelo; telefono?: string } = {}): Conversacion {
  const mundo = crearMundoChat();
  const tel = op.telefono ?? CLIENTE;
  mundo.modelo.con = op.modelo ?? 'ERROR';
  const turnos: TurnoChat[] = [];
  const turno = (msg: J, dijo: string): TurnoChat => {
    const entrada = valorMeta(msg, tel);
    const antes = mundo.modelo.llamadas.length;
    const r = mundo.mundo.turno(entrada);
    const rechazos = mundo.modelo.llamadas.slice(antes).flatMap((l) => [...JSON.stringify(l).matchAll(/se rechaz[oó] porque ([^"\\]*?)\. Escribe/g)].map((x) => x[1]!));
    mundo.turnos.push(r);
    const t: TurnoChat = {
      dijo, entrada,
      aMi: r.mensajes.filter((e) => e.a === tel && e.tipo !== 'template' && !e.respuesta['error']),
      plantillas: r.mensajes.filter((e) => e.tipo === 'template'),
      aRecepcion: r.mensajes.filter((e) => e.a === RECEPCION),
      modeloLlamado: r.ejecutados.has('Llamar al modelo'),
      rechazos,
      fallo: r.fallo ? r.fallo.mensaje : null,
    };
    turnos.push(t);
    return t;
  };
  return {
    mundo, turnos,
    texto: (s) => turno(mTexto(s), s),
    lista: (id) => turno(mLista(id, id), `[lista ${id}]`),
    boton: (id) => turno(mBoton(id, id), `[botón ${id}]`),
    imagen: () => turno(mImagen(), '[imagen]'),
    audio: () => turno(mAudio(), '[audio]'),
  };
}

export { ESPACIO, ENC };

// ------------------------------------------------------------------------------ el adaptador común
/** Un `Adaptador` de la prueba común (para `medir()`): sin catálogo (`[]`), con el modelo simulado diciendo `texto` en cada turno. */
export const adaptadorChatNovuchat: Adaptador = {
  abrir: (op) => {
    const c = conversacion({ modelo: op.texto === undefined ? 'ERROR' : dice(op.texto) });
    return {
      decir: (msg) => {
        const r = c.mundo.mundo.turno(valorMeta(msg, CLIENTE));
        return r;
      },
    };
  },
  mTexto,
  mLista: (id, titulo) => mLista(id, titulo),
  catalogoVigente: (): ProductoVigente[] => [],
  piezaEnPedido: () => '',
};
