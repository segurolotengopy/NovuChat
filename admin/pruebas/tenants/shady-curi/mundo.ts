/**
 * EL MUNDO DE PRUEBA de `shady-curi` («Centurion»). Módulo compartido por las suites de esta carpeta (no es una suite: vitest solo corre `*.test.ts`).
 * Corre el JSON VERSIONADO con el n8n de mentira: la red (verificador, consola, modelo, Graph, Google Sheets) son dobles; el código de los nodos es el real, incluido el del miniCRM.
 * Reloj: lunes 05/10/2026, 10:00 en La Paz. Teléfonos ficticios con seis ceros. El catálogo y los textos son los del dato del tenant.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { doblesDelGuardado } from '../../lib/doble-guardado';
import type { Flujo, J } from '../../lib/flujo';
import { crearMundo, type Doble, type LlamadaDoble, type Mundo, type ResultadoTurno } from '../../lib/n8n-de-mentira';

const AQUI = dirname(fileURLToPath(import.meta.url));
export const RAIZ = join(AQUI, '../../../..');
export const CARPETA = join(RAIZ, 'Flujos/clientes/shady-curi');
export const leerJson = (ruta: string): J => JSON.parse(readFileSync(join(RAIZ, ruta), 'utf8')) as J;
export const leerFlujo = (a: string): Flujo => JSON.parse(readFileSync(join(CARPETA, a), 'utf8')) as Flujo;
export const PRODUCCION = leerFlujo('shady-curi.json');
export const PRUEBA = leerFlujo('shady-curi.prueba.json');
export const CONFIG = leerJson('admin/scripts/datos/shady-curi/config-base.json');
export const DATOS = leerJson('admin/scripts/datos/shady-curi/shady-curi.json');
export const CATALOGO = CONFIG['catalogo'] as J[];
export const TEXTOS = CONFIG['textos'] as Record<string, string>;
export const ficha = (id: string): J => CATALOGO.find((p) => p['id'] === id) as J;

export const PID = '59100000042';
export const ANA = '59100000011';
export const BETO = '59100000022';
export const SHADY = '59100000031'; // quien recibe los avisos
export const AHORA = Date.UTC(2026, 9, 5, 14, 0, 0);
export const SUSPENDIDO = 'En este momento no podemos atenderle por este medio. Gracias por escribirnos.';
// El flujo envía por el relé: la ficha sale por id de medio de Meta (un enlace no sale).
export const FICHAS_DE_PRUEBA = Object.fromEntries(CATALOGO.map((p) => [String(p['id']), `900000${String(p['id'])}`]));

/** Lo que escribe el modelo: el JSON de salida completo, con todo apagado salvo lo que la prueba diga. */
export const salida = (texto: string, extra: J = {}): J => ({
  texto, propiedades: [], fichaPedida: false, pregunta: false, quiereVisita: false, dia: '', horario: '', nombre: '', observaciones: '', datosBusqueda: '',
  otraBusqueda: false, negociacion: false, pideAsesor: false, aceptaPrecioPersonal: false, datoNoFigura: false, ...extra,
});

export interface Opciones {
  flujo?: Flujo;
  /** El JSON del modelo, un texto crudo (JSON roto) o 'cae' (el servicio responde error). */
  modelo?: J | string | 'cae';
  /** `error`: el relé devuelve el rechazo de Meta a «Enviar a WhatsApp» (el respaldo sí sale). */
  envio?: 'error';
  aviso?: 'error';
  /** El estado de la consola: 409 = comercio suspendido. */
  panel?: { statusCode: number; body: J };
  firmaValida?: boolean;
  ingesta?: J | (() => J);
  base?: Record<string, unknown>;
  dobles?: Record<string, Doble>;
  /** Devuelve la respuesta CRUDA de Anthropic: la procesa el Code real «Conversar con el modelo» del flujo (sin doble encima). */
  anthropic?: (ll: LlamadaDoble) => J;
}
export interface Banco {
  m: Mundo;
  /** Cambiable entre turnos. */
  o: Opciones;
  /** El último cuerpo mandado al modelo (formato Anthropic). */
  pedidos: J[];
  hablar: (texto: string, from?: string, op?: { nombre?: string }) => ResultadoTurno;
  mensaje: (msg: J, from?: string, op?: { nombre?: string }) => ResultadoTurno;
}
let seq = 0;
export function entrega(valor: J): J {
  return { headers: { 'x-aab1-signature': 'v1=abc', 'x-aab1-timestamp': '1', 'x-aab1-delivery-id': `entrega-${++seq}`, 'x-aab1-attempt': '1' }, body: { field: 'messages', value: valor } };
}
export function valorMeta(msg: J, from: string, nombre = 'Cliente de Prueba'): J {
  return {
    messaging_product: 'whatsapp', metadata: { display_phone_number: '59100000001', phone_number_id: PID },
    contacts: [{ profile: { name: nombre }, wa_id: from }], messages: [{ from, id: `wamid.IN${++seq}`, timestamp: '1', ...msg }],
  };
}

export function crear(o: Opciones = {}): Banco {
  const pedidos: J[] = [];
  const enviar = (ll: LlamadaDoble): J => (o.envio === 'error' && ll.nodo === 'Enviar a WhatsApp' ? { error: { codigo: 'WM-3040', metaCodigo: '131053', reintentable: false } } : { messaging_product: 'whatsapp', messages: [{ id: `wamid.OUT${++seq}` }] });
  // Como el relé: un GET de medios sin `?telefono=<phone_number_id>` responde 400. La URL vacía la resuelve cada doble (no sale ninguna llamada).
  const conTelefono = (d: Doble): Doble => (ll) => {
    if (ll.url !== '' && !ll.url.endsWith(`?telefono=${PID}`)) throw new Error('400 WM-3032: falta o no es válido «telefono»');
    return typeof d === 'function' ? d(ll) : d;
  };
  const guardado = doblesDelGuardado().dobles;
  const dobles: Record<string, Doble> = {
    ...guardado,
    'Pedir el medio a Meta (guardado)': conTelefono(guardado['Pedir el medio a Meta (guardado)']!),
    'Descargar medio (guardado)': conTelefono(guardado['Descargar medio (guardado)']!),
    'Obtener URL del medio (general)': conTelefono(() => ({ id: 'M1', mime_type: 'image/jpeg', file_size: 2048 })),
    'Descargar medio': conTelefono(() => ({ descargado: true })),
    'Describir imagen': () => ({ content: { parts: [{ text: '{"categoria":"foto","descripcion":"una casa"}' }] } }),
    'Verificar firma con el receptor': (ll) => ({ valido: o.firmaValida !== false, deliveryId: ll.cuerpo?.['deliveryId'] }),
    'Traer configuración': () => o.panel ?? { statusCode: 200, body: { tenantId: 'shady-curi', estadoComercio: 'activo', datosDelNegocio: { nombreNegocio: 'Shady Curi - Century 21 Grand Infinity' }, operacion: { numeroRecepcion: SHADY, prefijosPermitidos: ['591'] }, atencion: { estado: 'normal' } } },
    'Reportar mensaje (entrante)': () => (typeof o.ingesta === 'function' ? o.ingesta() : (o.ingesta ?? { ok: true })),
    'Reportar mensaje (saliente)': () => ({ ok: true }),
    'Consultar ráfaga': () => ({ rafaga: { v: 1, fragmentos: [] } }),
    'Conversar con el modelo (Anthropic)': (ll) => { pedidos.push(ll.cuerpo as J); return {}; },
    'Conversar con el modelo': () => {
      const d = o.modelo ?? salida('Con gusto. ¿Qué propiedad o zona le interesa?');
      if (d === 'cae') return { error: { message: 'servicio no disponible', code: 529 } };
      return { content: { parts: [{ text: typeof d === 'string' ? d : JSON.stringify(d) }] } };
    },
    'Enviar a WhatsApp': enviar,
    'Enviar respaldo': enviar,
    'Enviar aviso': () => (o.aviso === 'error' ? { error: { message: '(#131047) fuera de la ventana' } } : { messaging_product: 'whatsapp', messages: [{ id: `wamid.AV${++seq}` }] }),
    ...(o.dobles ?? {}),
  };
  if (o.anthropic) {
    delete dobles['Conversar con el modelo'];
    dobles['Conversar con el modelo (Anthropic)'] = o.anthropic;
  }
  const m = crearMundo({
    flujo: o.flujo ?? PRODUCCION, ahoraMs: AHORA, dobles,
    configBase: { phoneNumberIdEsperado: PID, numeroRecepcion: SHADY, telefonosDePrueba: ANA, planillaProspectosId: '', fichasPdf: JSON.stringify(FICHAS_DE_PRUEBA), ...(o.base ?? {}) },
  });
  const mensaje = (msg: J, from = ANA, op: { nombre?: string } = {}): ResultadoTurno => { m.avanzar(1); return m.turno(entrega(valorMeta(msg, from, op.nombre))); };
  return { m, o, pedidos, mensaje, hablar: (texto, from = ANA, op = {}) => mensaje({ type: 'text', text: { body: texto } }, from, op) };
}

/** Todo lo que un mensaje muestra al cliente: cuerpo, pie del documento y botones. */
export const visible = (t: ResultadoTurno): string => t.mensajes.map((e) => `${e.cuerpo} ${JSON.stringify(e.payload)}`).join('\n');
/** El texto que lee el cliente, sin enlaces (el enlace del botón lleva el número de quien atiende). */
export const leido = (t: ResultadoTurno): string => t.mensajes.map((e) => e.cuerpo).join('\n');
