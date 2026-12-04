/**
 * EL DEMO A ENTRA POR EL RECEPTOR (03/12/2026; versionado, sin publicar), con el n8n de mentira.
 * Mismo patrón que el Demo B y que `tenants/walisuma/receptor.test.ts`: se prueba NEGANDO. Una firma inválida, un repetido o un `field`
 * que no es `messages` no llegan a nada; un texto válido recibe UNA sola respuesta; y los nodos que envían son los mismos que los de la
 * copia congelada de `main` previa (cero mensajes por conversación agregados o quitados).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { crearMundo, type Doble } from './lib/n8n-de-mentira';
import { type Flujo, type J } from './lib/flujo';

const aqui = dirname(fileURLToPath(import.meta.url));
const leer = (r: string): Flujo => JSON.parse(readFileSync(join(aqui, r), 'utf8')) as Flujo;
const FLUJO = leer('../../Flujos/clientes/demo-a/demo-a-agendamiento.json');
const CONGELADO = leer('fixtures/demo-a-agendamiento.main-congelado-2026-12-03.json');

const TEL = '59170000001';
const PHONE_ID = '100000000000042';
const T0 = Date.UTC(2026, 10, 25, 15, 0, 0);

const sinNow = (v: unknown): unknown => {
  if (typeof v === 'string') return v.replace(/\$now\.setZone\([^)]*\)\.setLocale\([^)]*\)\.toFormat\((?:[^()]|\([^)]*\))*\)/g, "'FECHA'");
  if (Array.isArray(v)) return v.map(sinNow);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v as J).map(([k, x]) => [k, sinNow(x)]));
  return v;
};
const flujoDePrueba = (): Flujo => ({ ...FLUJO, nodes: FLUJO.nodes.map((n) => ({ ...n, parameters: sinNow(n.parameters) as J })) });

function crear(verificador: Doble = (l) => ({ valido: true, deliveryId: l.cuerpo?.['deliveryId'] })) {
  const agente: string[] = [];
  const dobles: Record<string, Doble> = {
    'Verificar firma con el receptor': verificador,
    'Traer configuración': () => ({ statusCode: 200, body: { tenantId: 'demo-a', estadoComercio: 'activo', atencion: { estado: 'normal' } } }),
    'Reportar mensaje (entrante)': () => ({ ok: true }),
    'Reportar mensaje (saliente)': () => ({ ok: true }),
    'Indicador de escritura': () => ({ ok: true }),
    'Consultar ráfaga': () => ({ rafaga: { v: 1, fragmentos: [] } }),
    'AI Agent (Sofía)': (ll) => { agente.push(String(ll.parametros['text'] ?? '')); return { output: 'Claro, ¿para qué día y servicio?' }; },
    'Responder al cliente': () => ({ messaging_product: 'whatsapp', messages: [{ id: 'wamid.SAL' }] }),
    'Avisar a recepción': () => ({ messages: [{ id: 'wamid.AVISO' }] }),
    'Verificar en el calendario': () => [{ json: {} }].map((x) => x.json),
  };
  const mundo = crearMundo({
    flujo: flujoDePrueba(), dobles, ahoraMs: T0,
    roles: { ingesta: ['Reportar mensaje (entrante)', 'Reportar mensaje (saliente)'], mensajes: ['Responder al cliente'], avisos: ['Avisar a recepción'] },
    configBase: { phoneNumberIdEsperado: PHONE_ID, phoneNumberId: PHONE_ID, numeroRecepcion: '59170000009', calendarioId: 'calendario-demo-a-prueba' },
  });
  return { mundo, agente };
}
type Mundo = ReturnType<typeof crear>;

let secuencia = 0;
const valor = (msg: J): J => ({
  messaging_product: 'whatsapp',
  metadata: { display_phone_number: '59170000002', phone_number_id: PHONE_ID },
  contacts: [{ profile: { name: 'Cliente de prueba' }, wa_id: TEL }],
  messages: [{ from: TEL, timestamp: '0', ...msg }],
});
const texto = (cuerpo: string, id = `wamid.T${++secuencia}`): J => valor({ id, type: 'text', text: { body: cuerpo } });
const entrega = (v: J, deliveryId: string, field = 'messages'): J => ({
  headers: { 'x-aab1-signature': 'firma-sintetica', 'x-aab1-timestamp': '1', 'x-aab1-delivery-id': deliveryId },
  body: { field, value: v },
});
const turno = (m: Mundo, e: J) => m.mundo.turno(e, { via: 'Entrega del receptor', avanzarMin: 0 });
const sinRastro = (t: ReturnType<typeof turno>): void => {
  expect(t.mensajes).toHaveLength(0);
  expect(t.avisos).toHaveLength(0);
  expect(t.llamadas.ingesta).toHaveLength(0);
  expect(t.registro.map((r) => r.nodo).filter((n) => n !== 'Verificar firma con el receptor')).toEqual([]);
};

describe('Demo A por el receptor: firma inválida', () => {
  it('responde 401, sin agente, sin envíos, sin avisos y sin reportes', () => {
    const m = crear(() => ({ valido: false }));
    const t = turno(m, entrega(texto('hola'), 'e-1'));
    expect(t.respuestasWebhook.map((r) => r.codigo)).toEqual([401]);
    sinRastro(t);
    expect(m.agente).toEqual([]);
  });
});

describe('Demo A por el receptor: repetidos entre ejecuciones', () => {
  it('la misma entrega dos veces: la segunda no envía nada ni llama al agente', () => {
    const m = crear();
    const e = entrega(texto('hola, quiero una cita'), 'entrega-fija-1');
    expect(turno(m, e).mensajes).toHaveLength(1);
    const agenteAntes = m.agente.length;
    const segunda = turno(m, e);
    expect(segunda.mensajes).toHaveLength(0);
    expect(segunda.llamadas.ingesta).toHaveLength(0);
    expect(m.agente.length).toBe(agenteAntes);
  });
});

describe('Demo A por el receptor: solo `messages`', () => {
  it('un `field` distinto: cero envíos, cero agente, sin traer la configuración', () => {
    const m = crear();
    const t = turno(m, entrega(texto('hola'), 'e-2', 'message_template_status_update'));
    expect(t.mensajes).toHaveLength(0);
    expect(m.agente).toEqual([]);
    expect(t.registro.map((r) => r.nodo)).not.toContain('Traer configuración');
  });
  it('un acuse de estado (`statuses`) se descarta antes de traer la configuración', () => {
    const m = crear();
    const acuse = { messaging_product: 'whatsapp', metadata: { phone_number_id: PHONE_ID }, statuses: [{ id: 'wamid.X', status: 'delivered', recipient_id: TEL }] };
    const t = turno(m, entrega(acuse, 'e-3'));
    expect(t.mensajes).toHaveLength(0);
    expect(m.agente).toEqual([]);
    expect(t.registro.map((r) => r.nodo)).not.toContain('Traer configuración');
  });
});

describe('Demo A por el receptor: camino feliz y cero mensajes agregados', () => {
  it('un texto válido recibe UNA sola respuesta', () => {
    const m = crear();
    const t = turno(m, entrega(texto('hola, quiero una cita'), 'e-4'));
    expect(t.mensajes).toHaveLength(1);
    expect(t.respuestasWebhook.map((r) => r.codigo)).toEqual([200]);
  });
  it('los nodos que envían (WhatsApp y Graph) son los mismos nombres que en la copia congelada de main', () => {
    const emisores = (f: Flujo): string[] => f.nodes
      .filter((n) => n.type === 'n8n-nodes-base.whatsApp' || (n.type === 'n8n-nodes-base.httpRequest' && String((n.parameters as { url?: unknown })?.url ?? '').replace(/^=/, '').startsWith('https://graph.facebook.com/')))
      .map((n) => n.name).sort();
    expect(emisores(CONGELADO).length).toBeGreaterThan(0);
    expect(emisores(FLUJO)).toEqual(emisores(CONGELADO));
  });
});
