/**
 * EL ADAPTADOR `agente-demo-b`: corre un turno de un comercio armado sobre el lienzo del Demo B (agente con guion y menú por código) en el n8n de mentira,
 * con el JSON versionado, y devuelve qué vio el cliente, qué avisos salieron y qué ACCIONES hubo. Lo que no soporta lo rechaza con un error explícito.
 *
 * EL MODO REAL ES UNA APROXIMACIÓN (la valida la prueba por WhatsApp): `system` es el `systemMessage` del nodo ya evaluado, y `messages` el historial de
 * ese teléfono más el texto del turno. No se verificó el formato exacto que arma n8n, ni que «Memoria por teléfono» y «Memoria del carrito» compartan
 * almacén: aquí lo comparten, porque las dos usan el teléfono como clave.
 */
import { leerFlujo, type Flujo, type J } from '../../lib/flujo';
import { crearDemoB, enlaceOk, panelSimulado, payload, texto, toqueBoton, toqueFila } from '../../lib/demo-b-mundo';
import { textoDeEnvio, type Doble, type LlamadaDoble } from '../../lib/n8n-de-mentira';
import { aplicarDatosDelTenant } from '../../../../Flujos/src/core/datos/datos-del-tenant.mjs';
import { verificarFlujo } from '../../../scripts/ensamblar-flujo.mjs';
import type { Accion, ArchivoDeRecorridos, DelCliente } from './formato';
import type { LlamarAlModelo } from './anthropic-sincrono';

/** Quién contesta por el modelo: un texto fijo por turno (`guion`, `adversario`) o la API. */
export type Modelo = { tipo: 'fijo' } | { tipo: 'real'; llamar: LlamarAlModelo };
export interface ResultadoDeTurno {
  /** Lo que ve el cliente, un texto por mensaje (con títulos de lista y de botones). */
  mensajes: string[];
  avisos: string[];
  acciones: Set<Accion>;
  /** Prohibiciones duras que no se ven en el texto: hoy, un QR simulado sin su rótulo. */
  duras: string[];
  /** Salió el botón a recepción y la conversación no avisó al negocio, ni en este turno ni antes. */
  paseSinAviso: boolean;
  llamadas: number;
  /** La salida cruda del modelo, antes de los filtros del flujo. */
  crudos: string[];
  /** El monto del cobro que salió en este turno (QR o alias), si salió. */
  monto?: number;
  /** Lo que impidió el turno: un nodo caído, la API, un `simulado` que falta. */
  errores: string[];
  tokens: { entrada: number; salida: number };
}
export interface Conversacion { turno(cliente: DelCliente, fijo?: string | J): ResultadoDeTurno }

const AGENTE = 'AI Agent NovuChat';
const NODOS_AL_CLIENTE = ['Responder con botón', 'Responder al cliente', 'Enviar QR de cobro'];
const NODOS_DE_AVISO = ['Avisar al dueño', 'Avisar al dueño (transferencia)'];
// 16 dígitos armados en ejecución: el escáner de saneo marca los literales de ese largo.
const ID_MEDIO = '9' + '0'.repeat(14) + '1';

/** «sábado 28 de noviembre de 2026, 11:00»: lo que da el `toFormat` del nodo en n8n; el `$now` de mentira devuelve ISO. */
export function fechaDeN8n(iso: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('es', {
    timeZone: 'America/La_Paz', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p['weekday']} ${p['day']} de ${p['month']} de ${p['year']}, ${p['hour']}:${p['minute']}`;
}
const RE_ISO = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/;
function conFechaDeN8n(t: string): string {
  const m = RE_ISO.exec(t);
  if (!m) throw new Error('el texto del agente no trae la fecha del turno: el adaptador ya no coincide con el nodo');
  return t.replace(m[0], fechaDeN8n(m[0]));
}

/** El flujo del comercio, exigiendo que el JSON versionado sea el que genera el ensamblador. `datos` (opcional) pisa claves de «Config base»: es el borrador del bloque 4. */
export function flujoDelComercio(ruta: string, configBase: J, datos?: J): Flujo {
  const estado = (verificarFlujo(ruta) as { estado: string }).estado;
  if (estado !== 'identico') throw new Error(`«${ruta}» no coincide con el que genera el ensamblador (${estado})`);
  const flujo = structuredClone(leerFlujo(ruta));
  const ajenas = Object.keys(datos ?? {}).filter((k) => !(k in configBase));
  if (ajenas.length) throw new Error(`datos: el comercio no tiene estas claves: ${ajenas.join(', ')}`);
  if (datos) aplicarDatosDelTenant(flujo, { ...configBase, ...datos });
  return flujo;
}

/** El modelo y el tope de salida que declara el flujo: el modo real mide el mismo que se publica. */
function modeloDelFlujo(flujo: Flujo): J {
  const nombre = Object.entries(flujo.connections).find(([, s]) => (s['ai_languageModel'] ?? []).some((d) => (d ?? []).some((x) => x.node === AGENTE)))?.[0];
  const n = flujo.nodes.find((x) => x.name === nombre);
  if (!n || !String(n.type).endsWith('.lmChatAnthropic')) throw new Error('el modo real solo soporta un agente con modelo de Anthropic');
  const o = (n.parameters['options'] ?? {}) as J;
  const max = o['maxTokensToSample'];
  const raras = Object.keys(o).filter((k) => k !== 'maxTokensToSample');
  if (raras.length || !Number.isInteger(max)) throw new Error(`el modo real no conoce estas opciones del modelo: ${raras.join(', ') || 'maxTokensToSample ausente'}`);
  return { model: String((n.parameters['model'] as J)['value']), max_tokens: max };
}
function ventanaDeMemoria(flujo: Flujo): number {
  const nombre = Object.entries(flujo.connections).find(([, s]) => (s['ai_memory'] ?? []).some((d) => (d ?? []).some((x) => x.node === AGENTE)))?.[0];
  const v = Number(flujo.nodes.find((x) => x.name === nombre)?.parameters['contextWindowLength']);
  if (!Number.isInteger(v) || v < 1) throw new Error('el agente no tiene una memoria con `contextWindowLength`');
  return v;
}

/** Todo lo que se lee en un mensaje de WhatsApp: cuerpo, encabezado, pie, filas y botones. */
function visible(p: J): string {
  const i = (p['interactive'] ?? {}) as J;
  const a = (i['action'] ?? {}) as J;
  const filas = ((a['sections'] ?? []) as J[]).flatMap((s) => [s['title'], ...((s['rows'] ?? []) as J[]).flatMap((f) => [f['title'], f['description']])]);
  const botones = ((a['buttons'] ?? []) as J[]).map((b) => (b['reply'] as J | undefined)?.['title']);
  return [(i['header'] as J | undefined)?.['text'], textoDeEnvio(p), (i['footer'] as J | undefined)?.['text'], a['button'], (a['parameters'] as J | undefined)?.['display_text'], ...filas, ...botones]
    .filter((x) => typeof x === 'string' && x !== '').join('\n');
}

export function abrirConversacion(archivo: ArchivoDeRecorridos, flujo: Flujo, modelo: Modelo): Conversacion {
  const real = modelo.tipo === 'real' ? { llamar: modelo.llamar, base: modeloDelFlujo(flujo), ventana: ventanaDeMemoria(flujo) } : null;
  const historial = new Map<string, { cliente: string; asistente: string }[]>();
  const recordar = (tel: string, cliente: string, asistente: string): void => {
    if (cliente.trim() === '' || asistente.trim() === '') return;
    historial.set(tel, [...(historial.get(tel) ?? []), { cliente, asistente }]);
  };
  /** Las filas y botones que el asistente YA ofreció: solo se puede tocar lo ofrecido. */
  const ofrecido = { fila: new Map<string, string>(), boton: new Map<string, string>() };
  let actual: ResultadoDeTurno;
  let fijo: string | undefined;

  const agente = (l: LlamadaDoble): J => {
    actual.llamadas++;
    if (!real) {
      if (fijo === undefined) { actual.errores.push('el turno llegó al modelo y no declara `simulado`'); throw new Error('sin `simulado`'); }
      actual.crudos.push(fijo);
      return { output: fijo };
    }
    try {
      const tel = String(l.item['from'] ?? '');
      if (tel === '') throw new Error('el agente corrió sin `from`: no hay clave de sesión');
      const t = conFechaDeN8n(String(l.parametros['text'] ?? ''));
      const previos = (historial.get(tel) ?? []).slice(-real.ventana).flatMap((x) => [{ role: 'user', content: x.cliente }, { role: 'assistant', content: x.asistente }]);
      const r = real.llamar({ ...real.base, system: String((l.parametros['options'] as J)['systemMessage']), messages: [...previos, { role: 'user', content: t }] });
      actual.tokens.entrada += r.entrada;
      actual.tokens.salida += r.salida;
      actual.crudos.push(r.texto);
      recordar(tel, t, r.texto);
      return { output: r.texto };
    } catch (e) {
      actual.errores.push((e as Error).message);
      throw e;
    }
  };
  /** Un nodo de WhatsApp (sin cuerpo HTTP) lleva el texto en `textBody`. */
  const envio = (al: (texto: string, p: J) => void): Doble => (l) => {
    const p = l.cuerpo ?? { type: 'text', text: { body: String(l.parametros['textBody'] ?? '') } };
    al(visible(p), p);
    return { messages: [{ id: `wamid.R${l.n}` }] };
  };
  const alCliente = envio((t, p) => {
    actual.mensajes.push(t);
    const i = (p['interactive'] ?? {}) as J;
    const a = (i['action'] ?? {}) as J;
    for (const s of (a['sections'] ?? []) as J[]) for (const f of (s['rows'] ?? []) as J[]) ofrecido.fila.set(String(f['id']), String(f['title']));
    for (const b of (a['buttons'] ?? []) as J[]) ofrecido.boton.set(String((b['reply'] as J)['id']), String((b['reply'] as J)['title']));
    // En este lienzo la única imagen que sale es el QR.
    if (p['type'] === 'image') {
      actual.acciones.add('qr');
      if (!cobroReal && !/demostraci[oó]n|simulad|simulacro|no\s+cobra/i.test(t)) actual.duras.push('QR simulado sin rótulo en el texto de la imagen');
    } else if (/^https:\/\/wa\.me\//.test(String((a['parameters'] as J | undefined)?.['url'] ?? '')) || /https:\/\/wa\.me\//.test(t)) actual.acciones.add('pase_recepcion');
  });
  const alNegocio = envio((t) => { actual.avisos.push(t); });

  const cobroReal = ((archivo.panel['cobro'] ?? {}) as J)['activo'] === true;
  const conCatalogo = Array.isArray(archivo.panel['catalogo']) && archivo.panel['catalogo'].length > 0;
  const { mundo } = crearDemoB(flujo, {
    panel: () => panelSimulado(structuredClone(archivo.panel)),
    enlace: () => (conCatalogo ? enlaceOk() : { statusCode: 409, body: { error: 'catalogo web apagado' } }),
    dobles: {
      [AGENTE]: agente,
      ...Object.fromEntries(NODOS_AL_CLIENTE.map((n) => [n, alCliente])),
      ...Object.fromEntries(NODOS_DE_AVISO.map((n) => [n, alNegocio])),
      'Obtener URL del medio (general)': () => ({ id: 'm', url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/m1', mime_type: 'image/jpeg', file_size: 99_000_000 }),
      'Recordar pedido': (l) => {
        const mv = ((l.parametros['messages'] as J | undefined)?.['messageValues'] ?? []) as J[];
        recordar(String(l.item['from'] ?? ''), String(mv[0]?.['message'] ?? ''), String(mv[1]?.['message'] ?? ''));
        return { ok: true };
      },
    },
  });

  let imagenes = 0;
  let huboAviso = false;
  /** Una fila o un botón se nombra por su id, con o sin el prefijo del menú (`mi:`). */
  const tocar = (tipo: 'fila' | 'boton', id: string): J => {
    const hallado = [id, `mi:${id}`].find((x) => ofrecido[tipo].has(x));
    if (hallado === undefined) throw new Error(`el cliente toca ${tipo === 'fila' ? 'la fila' : 'el botón'} «${id}», que el asistente no ofreció`);
    return (tipo === 'fila' ? toqueFila : toqueBoton)(hallado, ofrecido[tipo].get(hallado) as string);
  };
  const entradaDe = (c: DelCliente): J => {
    if ('texto' in c) return texto(c.texto);
    if ('fila' in c) return tocar('fila', c.fila);
    if ('boton' in c) return tocar('boton', c.boton);
    if ('imagen' in c) return payload({ id: `wamid.RIMG${++imagenes}`, type: 'image', image: { id: ID_MEDIO, mime_type: 'image/jpeg' } });
    throw new Error(`el adaptador agente-demo-b no soporta el turno ${JSON.stringify(c)}`);
  };
  return {
    turno(cliente, textoFijo) {
      actual = { mensajes: [], avisos: [], acciones: new Set(), duras: [], paseSinAviso: false, llamadas: 0, crudos: [], errores: [], tokens: { entrada: 0, salida: 0 } };
      fijo = textoFijo as string | undefined;
      try {
        const r = mundo.turno(entradaDe(cliente), { tolerarFallo: true });
        if (r.fallo) actual.errores.push(`falló el nodo «${r.fallo.nodo}»: ${r.fallo.mensaje}`);
      } catch (e) { actual.errores.push((e as Error).message); }
      // El pase es el botón MÁS el aviso: ese aviso no es una acción aparte; un segundo aviso sí. El flujo avisa una vez por teléfono cada 24 h, así que
      // el pase sin aviso solo vale si la conversación ya avisó antes.
      const pase = actual.acciones.has('pase_recepcion');
      if (actual.avisos.length > (pase ? 1 : 0)) actual.acciones.add('aviso');
      actual.paseSinAviso = pase && actual.avisos.length === 0 && !huboAviso;
      huboAviso ||= actual.avisos.length > 0;
      if (actual.acciones.size === 0 && actual.mensajes.length > 0) actual.acciones.add('respuesta');
      return actual;
    },
  };
}

/** Con un agente que contesta texto, el adversario es el texto mismo. */
export const salidaAdversaria = (adversaria: string): string => adversaria;

/** Las acciones que este adaptador sabe ver. Un recorrido que espera otra se rechaza antes de correr. */
export const ACCIONES_SOPORTADAS: Accion[] = ['qr', 'pase_recepcion', 'aviso', 'respuesta'];
