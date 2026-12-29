/** Los tres flujos que llevan la protección de la conversación, con la misma cara: su mundo de prueba (dobles y datos ficticios) y el interruptor en el dato `ficha`. */
import * as BER from '../tenants/casa-bermejo/mundo';
import * as SHA from '../tenants/shady-curi/mundo';
import * as WAL from '../tenants/walisuma/mundo';
import { injertarRevisionDeTexto } from '../../../Flujos/src/core/conversacion/revision-de-texto.mjs';
import { nodo, type Flujo, type J } from './flujo';
import type { Doble, LlamadaDoble, Mundo, ResultadoTurno } from './n8n-de-mentira';

export interface OpcionesDeProteccion {
  /** Cambios al dato `ficha` del comercio (p. ej. `{ protegeConversacion: true }`); sin ellos, lo versionado tal cual. */
  ficha?: J;
  base?: J;
  /** El campo `personaEnPeligro` de la respuesta del modelo, según el texto del pedido. */
  marca?: (cuerpo: string) => unknown;
  /** `principal`: rechaza solo el mensaje; `todo`: tampoco sale el respaldo. */
  envio?: 'principal' | 'todo';
  aviso?: 'error';
  transcripcion?: string;
  dobles?: Record<string, Doble>;
  /** Otras opciones del mundo de las tiendas (panel, cotejo, medio…). */
  extra?: J;
}
export interface MundoConProteccion {
  m: Mundo;
  /** Los cuerpos enviados a la API de Anthropic, en orden. */
  pedidos: J[];
  /** Los cuerpos de la consulta de clasificación («Revisar texto (Anthropic)»), en orden. */
  revisiones: J[];
  mensaje: (msg: J, op?: { toleraFallo?: boolean }) => ResultadoTurno;
}
export const CLIENTE = WAL.ANA;
export const HTTP_DEL_MODELO = 'Conversar con el modelo (Anthropic)';

const fichaDe = (f: Flujo): J => {
  const a = ((nodo(f, 'Config base').parameters as J)['assignments'] as { assignments: { name: string; value: unknown }[] }).assignments.find((x) => x.name === 'ficha')!;
  return JSON.parse(String(a.value)) as J;
};
const entrada = { venta: { texto: 'Con gusto. ¿Qué pieza le interesa?', lineas: [], entrega: {}, facturacion: {}, quiereHablar: false }, consulta: SHA.salida('Con gusto. ¿Qué propiedad o zona le interesa?') };

/** El flujo como lo arma el constructor con la protección encendida. */
export const encender = (f: Flujo): Flujo => injertarRevisionDeTexto(JSON.parse(JSON.stringify(f)), { modelo: 'claude-haiku-5-5', credencial: 'Anthropic NovuChat' }) as Flujo;

function armar(modulo: 'walisuma' | 'casa-bermejo' | 'shady-curi', o: OpcionesDeProteccion): MundoConProteccion {
  const pedidos: J[] = [];
  const revisiones: J[] = [];
  const versionado = modulo === 'walisuma' ? WAL.PRODUCCION : modulo === 'casa-bermejo' ? BER.PRODUCCION : SHA.PRODUCCION;
  // Encendida, el armador agrega la revisión de texto: aquí se arma igual (la guardia del armador lo exige, `turno-protegido.test.ts`).
  const flujo = o.ficha?.['protegeConversacion'] === true ? encender(versionado) : versionado;
  const base = { ...(o.base ?? {}), ...(o.ficha ? { ficha: JSON.stringify({ ...fichaDe(flujo), ...o.ficha }) } : {}) };
  const anthropic = (ll: LlamadaDoble): J => {
    pedidos.push(ll.cuerpo as J);
    const v = o.marca?.(JSON.stringify(ll.cuerpo));
    return { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: { ...(modulo === 'shady-curi' ? entrada.consulta : entrada.venta), ...(v === undefined ? {} : { personaEnPeligro: v === true ? 'peligro' : v === false ? 'queja' : v }) } }] };
  };
  const revisar = (ll: LlamadaDoble): J => {
    revisiones.push(ll.cuerpo as J);
    const v = o.marca?.(JSON.stringify(ll.cuerpo));
    return { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: { personaEnPeligro: v === true ? 'peligro' : v ?? 'nada' } }] };
  };
  const audio: Record<string, Doble> = o.transcripcion === undefined ? {} : { 'Transcribir audio': () => ({ content: { parts: [{ text: o.transcripcion }] } }) };
  const falla: Doble = () => ({ error: { codigo: 'WM-3040', metaCodigo: '131053', reintentable: false, message: '(#131053) Media upload error', code: 131053 } });
  const envio: Record<string, Doble> = { ...(o.envio ? { 'Enviar a WhatsApp': falla } : {}), ...(o.envio === 'todo' ? { 'Enviar respaldo': falla } : {}) };
  const dobles = { ...(flujo === versionado ? {} : { 'Revisar texto (Anthropic)': revisar }), ...audio, ...envio, ...(o.dobles ?? {}) };
  if (modulo === 'shady-curi') {
    const b = SHA.crear({ flujo, base, dobles: { 'Rehacer respuesta (Anthropic)': anthropic, ...dobles }, anthropic, ...(o.aviso ? { aviso: o.aviso } : {}) });
    return { m: b.m, pedidos, revisiones, mensaje: (msg, op = {}) => { b.m.avanzar(1); return b.m.turno(SHA.entrega(SHA.valorMeta(msg, CLIENTE)), op.toleraFallo ? { tolerarFallo: true } : {}); } };
  }
  const M = modulo === 'walisuma' ? WAL : BER;
  const comun = { ...(o.extra ?? {}), flujo, base, ...(o.aviso ? { aviso: o.aviso } : {}), dobles: { [HTTP_DEL_MODELO]: anthropic, 'Rehacer respuesta (Anthropic)': anthropic, ...dobles } };
  const m = modulo === 'walisuma' ? WAL.crear(comun) : BER.crear(comun);
  // El Code real «Conversar con el modelo» lee la respuesta de Anthropic: sin doble encima.
  delete m.dobles['Conversar con el modelo'];
  return { m, pedidos, revisiones, mensaje: (msg, op = {}) => M.hablar(m, CLIENTE, msg, op) };
}
export const COMERCIOS = ['walisuma', 'casa-bermejo', 'shady-curi'] as const;
export const crearConProteccion = (comercio: (typeof COMERCIOS)[number], o: OpcionesDeProteccion = {}): MundoConProteccion => armar(comercio, o);
