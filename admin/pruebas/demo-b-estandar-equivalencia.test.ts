/**
 * EL DEMO B DE AHORA CONTRA EL DE ANTES: LO QUE EL CLIENTE RECIBE EN EL CAMINO DEL COBRO SIMULADO NO CAMBIA (28/11/2026).
 *
 * CONDICIÓN DE LA PRINCIPAL para fusionar «Demo B cumple el Estándar de venta»: correr el MISMO recorrido —ver los productos, saludar, pedir un producto, la
 * entrega, confirmar, el QR de cobro SIMULADO, el reenvío del QR y la confirmación— con el flujo de ANTES (copia congelada de origin/main al 28/11/2026,
 * `fixtures/demo-b-venta-cobro.main-congelado-2026-11-28.json`, 97 nodos) y con el de AHORA (99 nodos), con el MISMO modelo simulado (una función del texto
 * del cliente, no de cuántas veces se lo llamó), y demostrar:
 *   1. los rótulos del cobro simulado (`rotuloDemo`, `captionQr`, `textoPagoSimulado`) son IGUALES byte a byte, y el QR que sale (los cuerpos enviados a Meta) también;
 *   2. el MISMO número de mensajes al cliente turno a turno, salvo el +1 del botón «Ver catálogo» aparte junto al saludo (decisión de Andres, una vez por conversación);
 *   3. ningún texto nuevo afirma un pago, y todo el que lo menciona dice «simulado».
 * Lo único que cambia en los textos del modelo son los PÁRRAFOS (Estándar 3.1): se normalizan los saltos antes de comparar.
 *
 * Es el flujo de antes CONGELADO a propósito: comparar contra `origin/main` dejaría de decir algo el día que este PR se fusione.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leerFlujo, type Flujo, type J } from './lib/flujo.ts';
import { crearDemoB, panelSimulado, texto, toqueBoton } from './lib/demo-b-mundo.ts';

const AHORA_F = leerFlujo('clientes/demo-b/demo-b-venta-cobro.json');
const ANTES_F = JSON.parse(readFileSync(new URL('./fixtures/demo-b-venta-cobro.main-congelado-2026-11-28.json', import.meta.url), 'utf8')) as Flujo;

/** El MISMO modelo simulado para los dos flujos: depende de lo que escribe el cliente, nunca del número de llamada. */
const modelo = (t: string): string => {
  if (/Ver productos/.test(t)) return 'Tenemos Comidas y Bebidas. [ENVIAR_CATALOGO]';
  if (/^Hola/i.test(t)) return '¡Hola! Soy el asistente virtual con IA de Un Negocio. ¿Qué te sirvo?';
  if (/hamburguesa doble/.test(t)) return 'Anotado: 1 Hamburguesa doble, 35 Bs. ¿Delivery o pasas a recoger?';
  if (/recoger/.test(t)) return 'Perfecto, para recoger. Total: 35 Bs. ¿Confirmas el pedido?';
  if (/confirmo/.test(t)) return 'Listo, aquí está tu QR de pago. Total: 35 Bs. [ENVIAR_QR]';
  if (/no me llegó/.test(t)) return 'Te lo reenvío. [REENVIAR_QR]';
  if (/ya pagué/.test(t)) return 'Gracias, ya queda confirmado tu pedido. [PEDIDO_CONFIRMADO]';
  return 'No entendí.';
};

/** Lo que se le dice al cliente y lo que se le manda, turno a turno. */
interface Turno { mensajes: number; qr: number; textos: string[]; cuerposDelQr: J[]; rotulos: J }

function recorrido(flujo: Flujo): Turno[] {
  const w = crearDemoB(flujo, { modelo });
  const salida: Turno[] = [];
  const turnos: (J | 'QR_PENDIENTE')[] = [
    texto('Hola'), toqueBoton('ver:productos', 'Ver productos'), texto('quiero la hamburguesa doble'), texto('recoger'),
    texto('sí confirmo'), 'QR_PENDIENTE', texto('no me llegó el QR'), texto('ya pagué'),
  ];
  for (const t of turnos) {
    // Después del QR, el panel dice que hay un cobro pendiente (lo que `configuracionFlujo` manda de verdad).
    if (t === 'QR_PENDIENTE') { w.cambiarPanel(() => panelSimulado({}, { pendiente: true, monto: 35 })); continue; }
    const r = w.mundo.turno(t);
    expect(r.fallo, 'el turno no puede fallar').toBeNull();
    const cfg = r.salidas['Config del negocio']?.[0]?.[0] ?? {};
    salida.push({
      mensajes: r.mensajes.length,
      qr: (r.porNodo['Enviar QR de cobro'] ?? []).length,
      textos: r.llamadas.ingesta.filter((x) => x['direccion'] === 'saliente').map((x) => String(x['texto'])),
      cuerposDelQr: r.registro.filter((x) => x.nodo === 'Enviar QR de cobro').map((x) => x.cuerpo ?? {}),
      rotulos: { rotuloDemo: cfg['rotuloDemo'], captionQr: cfg['captionQr'], textoPagoSimulado: cfg['textoPagoSimulado'] },
    });
  }
  return salida;
}

const ANTES = recorrido(ANTES_F);
const AHORA = recorrido(AHORA_F);
const alCliente = (t: Turno): number => t.mensajes + t.qr;
const sinParrafos = (s: string): string => s.replace(/\s*\n\n\s*/g, ' ');

/** Nada de lo que sale al cliente puede afirmar un pago (la misma red que usa `demo-b-cobro.test.ts`). */
const AFIRMA_PAGO = /(pago|cobro|transferencia|dep[oó]sito)\s+(\S+\s+){0,3}(acreditad|verificad|recibid|confirmad)|ya\s+(recibimos|se\s+acredit)/i;
const DICE_SIMULADO = /(simulad|simulacr|demostraci[oó]n|\bdemo\b|no\s+cobra)/i;

describe('El Demo B de ahora contra el de antes (copia congelada de origin/main): el cobro simulado no cambia', () => {
  it('los dos flujos son los que se dice: 97 nodos antes, 100 ahora (+2 autorizados por Andres el 28/11/2026; +1 «Menú por código», B2 29/11/2026, que sin el dato `menu` no actúa)', () => {
    expect(ANTES_F.nodes.length).toBe(97);
    // 99 + la entrada por el receptor (29/11/2026): −1 el WhatsApp Trigger, +6 la entrada verificada, +1 el adaptador «Evento del receptor» = 105; +1 «Menú por código» (B2, 29/11/2026) = 106. El recorrido de abajo entra por ella.
    expect(AHORA_F.nodes.length).toBe(106);
    expect(AHORA_F.nodes.some((n) => n.name === 'Menú por código')).toBe(true);
    expect(AHORA_F.nodes.some((n) => /whatsAppTrigger/i.test(String(n.type)))).toBe(false);
    expect(ANTES_F.nodes.some((n) => /whatsAppTrigger/i.test(String(n.type)))).toBe(true);
    expect(ANTES_F.nodes.some((n) => n.name === 'Catálogo por código')).toBe(false);
    expect(AHORA_F.nodes.some((n) => n.name === 'Catálogo por código')).toBe(true);
  });

  it('el recorrido corre completo en los dos: 7 turnos con un QR de cobro y su reenvío', () => {
    expect(ANTES).toHaveLength(7);
    expect(AHORA).toHaveLength(7);
    expect(ANTES.reduce((n, t) => n + t.qr, 0)).toBe(2);
    expect(AHORA.reduce((n, t) => n + t.qr, 0)).toBe(2);
  });

  it('1. los rótulos del cobro simulado son IGUALES byte a byte (`rotuloDemo`, `captionQr`, `textoPagoSimulado`) en todos los turnos', () => {
    for (let i = 0; i < ANTES.length; i++) {
      expect(JSON.stringify(AHORA[i]!.rotulos), `turno ${i + 1}`).toBe(JSON.stringify(ANTES[i]!.rotulos));
    }
    const r = AHORA[0]!.rotulos;
    expect(String(r['rotuloDemo']).length).toBeGreaterThan(0);
    expect(String(r['captionQr']).length).toBeGreaterThan(0);
    expect(String(r['textoPagoSimulado'])).toMatch(/SIMULADO/);
  });

  it('1. el QR que sale (cada cuerpo enviado a Meta, con su pie) es IGUAL byte a byte, y la confirmación dice lo mismo de «simulado»', () => {
    for (let i = 0; i < ANTES.length; i++) {
      expect(JSON.stringify(AHORA[i]!.cuerposDelQr), `QR del turno ${i + 1}`).toBe(JSON.stringify(ANTES[i]!.cuerposDelQr));
    }
    expect(AHORA[4]!.cuerposDelQr).toHaveLength(1); // el QR del pedido y el del reenvío de verdad se compararon
    expect(AHORA[5]!.cuerposDelQr).toHaveLength(1);
    const confirmacion = (ts: Turno[]): string => ts[ts.length - 1]!.textos.join('\n');
    expect(confirmacion(AHORA)).toContain(String(AHORA[0]!.rotulos['textoPagoSimulado']));
    expect(confirmacion(AHORA)).toBe(confirmacion(ANTES));
  });

  it('2. el MISMO número de mensajes al cliente turno a turno, salvo el +1 del botón «Ver catálogo» aparte en el turno del SALUDO', () => {
    const diferencia = AHORA.map((t, i) => alCliente(t) - alCliente(ANTES[i]!));
    expect(diferencia).toEqual([1, 0, 0, 0, 0, 0, 0]);
    // El +1 es justamente el botón «Ver catálogo» que va DESPUÉS del saludo, una sola vez: la lista que sigue ya no lo lleva (turno 2: 0 de diferencia).
    expect(AHORA[0]!.textos).toHaveLength(2);
    expect(AHORA[0]!.textos[0]).toMatch(/asistente virtual con IA/);
    expect(AHORA[0]!.textos[1]).toBe('Mira todo el catálogo con fotos y precios.');
    expect(AHORA[1]!.textos).toHaveLength(1);
    expect(AHORA.reduce((n, t) => n + alCliente(t), 0)).toBe(ANTES.reduce((n, t) => n + alCliente(t), 0) + 1);
  });

  it('2. del pedido al QR y a la confirmación los textos son los mismos (solo cambian los párrafos, Estándar 3.1)', () => {
    for (let i = 2; i < ANTES.length; i++) { // los dos primeros turnos (saludo y listado) los responde el código: su texto es otro por diseño
      expect(AHORA[i]!.textos.map(sinParrafos), `turno ${i + 1}`).toEqual(ANTES[i]!.textos.map(sinParrafos));
    }
  });

  it('3. ningún texto nuevo afirma un pago, y todo el que lo menciona dice «simulado» (como el de antes)', () => {
    const todos = (ts: Turno[]) => ts.flatMap((t) => t.textos);
    for (const t of todos(AHORA)) {
      if (AFIRMA_PAGO.test(t)) expect(t, 'un texto que menciona el pago tiene que decir que es simulado').toMatch(DICE_SIMULADO);
    }
    expect(todos(AHORA).filter((t) => AFIRMA_PAGO.test(t))).toHaveLength(todos(ANTES).filter((t) => AFIRMA_PAGO.test(t)).length);
    expect(todos(AHORA).join('\n')).not.toMatch(/acreditad|recibimos tu pago/i);
  });
});
