/**
 * EL MUNDO DEL DEMO B PARA LAS PRUEBAS DEL ESTÁNDAR DE VENTA (28/11/2026).
 *
 * Arma el n8n de mentira sobre el JSON del Demo B —el de AHORA o el congelado de ANTES— con dobles de red comunes: el panel (`Traer configuración`), el modelo
 * (`AI Agent NovuChat`, por texto del cliente: el MISMO modelo simulado para los dos flujos), Meta, el QR y la memoria del agente (`Recordar pedido`). Nada
 * de esto vive en el flujo: son las respuestas que la red daría. Teléfonos y números ficticios.
 */
import { crearMundo, type Doble, type LlamadaDoble, type Mundo } from './n8n-de-mentira.ts';
import type { Flujo, J } from './flujo.ts';

export const AHORA = Date.UTC(2026, 10, 28, 15, 0, 0);
export const PID = '1000000001';
export const TEL = '59100000011';
export const URL_CATALOGO = 'https://novuchat-demo.web.app/c/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

/** El panel de un negocio SIMULADO con tres productos en dos categorías (cobro de demostración, nunca real). */
export const panelSimulado = (extra: J = {}, cobro: J = {}): J => ({
  statusCode: 200,
  body: {
    tenantId: 'un-negocio', estadoComercio: 'activo', phoneNumberId: PID,
    operacion: { moneda: 'BOB', horarioAtencion: 'lunes a sábado' }, datosDelNegocio: { nombreNegocio: 'Un Negocio' },
    catalogo: [
      { id: 'h1', nombre: 'Hamburguesa doble', precio: 35, moneda: 'BOB', area: 'Comidas' },
      { id: 'h2', nombre: 'Papas fritas', precio: 12, moneda: 'BOB', area: 'Comidas' },
      { id: 'g1', nombre: 'Gaseosa', precio: 8, moneda: 'BOB', area: 'Bebidas' },
    ],
    funcionarios: [], voz: {}, atencion: { estado: 'normal', respuestasEnVentana: 3 },
    rafagaApagada: true,
    cobroSimulado: {
      rotuloSuperior: 'DEMOSTRACION · ESTE QR NO COBRA', rotuloInferior: 'SIMULACRO DE PAGO', epigrafe: 'Cobro SIMULADO: no cobra ni mueve dinero.',
      confirmacion: 'Pago verificado (SIMULADO - demostracion, sin cobro real).', mediaIdQr: '1000000000000001',
    },
    cobro: { activo: false, moneda: 'BOB', montoFijo: null, qr: null, pendiente: false, monto: null, pedido: null, qrEnviadoEn: null, vencidoHaceMin: null, ...cobro },
    ...extra,
  },
});

export interface OpcionesDemoB {
  panel?: () => J;
  /** El modelo simulado: recibe el texto del turno que ve el agente y devuelve su salida cruda. */
  modelo?: (textoDelTurno: string, ll: LlamadaDoble) => string;
  /** Lo que contesta `enlaceCatalogo`. */
  enlace?: () => J;
  base?: J;
  /** Dobles propios (pisan a los comunes). */
  dobles?: Record<string, Doble>;
}

export const enlaceOk = (): J => ({ statusCode: 200, body: { url: URL_CATALOGO, caducaEn: '2026-12-01T12:00:00.000Z', items: 3, catalogoGrande: false } });

/**
 * LA ENTRADA POR EL RECEPTOR (29/11/2026). Un flujo con «Entrega del receptor» recibe el evento en `body.value` y lo hace pasar por el verificador (doble: firma válida),
 * «Descartar repetidos» y el adaptador «Evento del receptor». El flujo de ANTES (con el WhatsApp Trigger) sigue entrando por su disparador, con el evento tal cual.
 * `doblesDelReceptor` da el doble del verificador y `conEntradaDelReceptor` envuelve `turno` para que la prueba siga pasando el evento de Meta como siempre.
 */
const entraPorElReceptor = (flujo: Flujo): boolean => flujo.nodes.some((n) => n.name === 'Entrega del receptor');
export const doblesDelReceptor = (flujo: Flujo): Record<string, Doble> => (entraPorElReceptor(flujo)
  ? { 'Verificar firma con el receptor': (l) => ({ valido: true, deliveryId: l.cuerpo?.['deliveryId'] }) }
  : {});
export function conEntradaDelReceptor(flujo: Flujo, mundo: Mundo): Mundo {
  if (!entraPorElReceptor(flujo)) return mundo;
  let entregas = 0;
  return {
    ...mundo,
    turno: (entrada, opciones) => mundo.turno({
      headers: { 'x-aab1-signature': 'firma-sintetica', 'x-aab1-timestamp': '1', 'x-aab1-delivery-id': `entrega-${++entregas}` },
      body: { field: 'messages', value: entrada },
    }, { via: 'Entrega del receptor', ...opciones }),
  };
}

export function crearDemoB(flujo: Flujo, o: OpcionesDemoB = {}) {
  const agente: LlamadaDoble[] = [];
  let modeloActual = o.modelo;
  const memoria: { cliente: string; asistente: string }[] = [];
  const enlaces: LlamadaDoble[] = [];
  let panel = o.panel ?? (() => panelSimulado());
  const dobles: Record<string, Doble> = {
    'Traer configuración': () => panel(),
    'Reportar mensaje (entrante)': () => ({ ok: true }),
    'Reportar mensaje (saliente)': () => ({ ok: true }),
    'Indicador de escritura': () => ({ ok: true }),
    'AI Agent NovuChat': (l) => {
      agente.push(l);
      const t = String(l.parametros['text'] ?? '');
      const visto = t.split('[MENSAJE DEL CLIENTE]\n')[1] ?? t;
      return { output: (modeloActual ?? (() => 'Claro, ¿qué te sirvo?'))(visto.trim(), l) };
    },
    'Responder al cliente': () => ({ messages: [{ id: 'wamid.OUT1' }] }),
    'Responder con botón': () => ({ messages: [{ id: 'wamid.OUT2' }] }),
    'Enviar QR de cobro': () => ({ messages: [{ id: 'wamid.QR1' }] }),
    'Reportar QR (saliente)': () => ({ ok: true }),
    'Avisar al dueño': () => ({ messages: [{ id: 'wamid.AV1' }] }),
    'Avisar al dueño (transferencia)': () => ({ messages: [{ id: 'wamid.AV2' }] }),
    'Pedir enlace del catálogo': (l) => { enlaces.push(l); return (o.enlace ?? enlaceOk)(); },
    'Registrar cierre (venta)': () => ({ ok: true }),
    // El guardado de la imagen del QR que sale (rama del 21/11/2026): no cambia lo que el cliente recibe.
    'Descargar enlace (guardado saliente)': () => ({ ok: true }),
    'Pedir imagen a Meta (guardado saliente)': () => ({ url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/qr1', mime_type: 'image/png' }),
    'Descargar imagen de Meta (guardado saliente)': () => ({ ok: true }),
    'Guardar imagen enviada': () => ({ ok: true }),
    // La memoria del agente: lo que el flujo le «recuerda» cuando responde el código.
    'Recordar pedido': (l) => {
      const mv = ((l.parametros['messages'] as J | undefined)?.['messageValues'] ?? []) as J[];
      memoria.push({ cliente: String(mv[0]?.['message'] ?? ''), asistente: String(mv[1]?.['message'] ?? '') });
      return { ok: true };
    },
  };
  Object.assign(dobles, doblesDelReceptor(flujo));
  Object.assign(dobles, o.dobles ?? {});
  const mundoBase: Mundo = crearMundo({
    flujo, dobles, ahoraMs: AHORA,
    roles: {
      ingesta: ['Reportar mensaje (entrante)', 'Reportar mensaje (saliente)'], mensajes: ['Responder al cliente', 'Responder con botón'],
      avisos: ['Avisar al dueño', 'Avisar al dueño (transferencia)'],
    },
    configBase: { phoneNumberId: PID, numeroDueno: '59100000099', ...(o.base ?? {}) },
  });
  const mundo = conEntradaDelReceptor(flujo, mundoBase);
  return { mundo, agente, memoria, enlaces, cambiarModelo: (m: NonNullable<OpcionesDemoB['modelo']>) => { modeloActual = m; }, cambiarPanel: (p: () => J) => { panel = p; } };
}

export const payload = (msg: J, from = TEL): J => ({
  messaging_product: 'whatsapp', metadata: { display_phone_number: '59100000001', phone_number_id: PID },
  contacts: [{ profile: { name: 'Ana' }, wa_id: from }],
  messages: [{ from, timestamp: '1', ...msg }],
});
let secuencia = 0;
const idNuevo = (): string => `wamid.T${++secuencia}`;
export const texto = (body: string): J => payload({ id: idNuevo(), type: 'text', text: { body } });
export const toqueBoton = (id: string, title: string): J => payload({ id: idNuevo(), type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title } } });
export const toqueFila = (id: string, title: string): J => payload({ id: idNuevo(), type: 'interactive', interactive: { type: 'list_reply', list_reply: { id, title } } });
