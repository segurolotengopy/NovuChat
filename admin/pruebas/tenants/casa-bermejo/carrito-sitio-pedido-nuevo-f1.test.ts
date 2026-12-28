/**
 * (Meta cerrada del PR de la batería, tanda 1, puntos 1 a 10.)
 * F1 (Andres, 29/11/2026: «Pedido nuevo, el viejo sigue»). El carrito pegado del sitio SIEMPRE arma el pedido del chat SOLO con sus líneas: nunca se suma a `ficha.carrito`.
 * Con un pedido ya CONFIRMADO con QR emitido, el pedido nuevo nace aparte: el viejo NO se toca (sin `cobro_cancelado`, sin cambiar sus líneas, sin reusar su pedidoId ni su `qrCarrito`) y vuelve a pedir confirmación; nunca QR directo.
 * Mensajes por conversación: 0 agregados, 0 quitados (cambia el contenido del mismo mensaje). Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
// @ts-expect-error — módulo común .mjs
import { WEBHOOK_DEL_CARRITO } from '../../../../Flujos/src/modulos/catalogo-web/carrito-del-catalogo.mjs';
import { ANA, COMPROBANTE, COTEJO_VALIDO, PID, catalogoOk, crear, hablar, mImagen, mTexto, mToque, modelo, panelConQr, textoAlModelo, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const pieza = (id: string, nombre: string, precio: number): J => ({ id, nombre, descripcion: nombre, area: 'Hogar · Electro', precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 100, disponible: true });
const CAT = [pieza('tv', 'Televisor', 14017), pieza('parlante', 'Parlante', 1000), pieza('microondas', 'Microondas', 976)];
const linea = (c: number, nombre: string, id: string, pu: string, sub: string): string => `${c} x ${nombre} (cód. ${id}): Bs ${pu} c/u, subtotal Bs ${sub}`;
const CARRITO_A = `Hola, quiero comprar estos productos:\n${linea(1, 'Televisor', 'tv', '14.017', '14.017')}\n${linea(2, 'Parlante', 'parlante', '1.000', '2.000')}\nTotal referencial: Bs 16.017`;
const carritoB = (nota = ''): string => `Hola, quiero comprar estos productos:\n${linea(1, 'Microondas', 'microondas', '976', '976')}\nTotal referencial: Bs 976${nota ? '\nNota: ' + nota : ''}`;
const NOTA = 'Entregar en portería, tocar el timbre dos veces y preguntar por Ana.';
const fichas = (m: Mund): Rep => (m.sd['casabermejo'] ?? {}) as Rep;
const ficha = (m: Mund): Rep => fichas(m)[ANA] ?? {};
const J_ = (x: unknown): string => JSON.stringify(x);
const todo = (t: Turno): string => t.mensajes.map((x) => x.cuerpo + ' ' + J_(x.payload)).join(' | ') + ' ' + J_(t.avisos);
const hayQr = (t: Turno): boolean => t.mensajes.some((x) => x.tipo === 'image' && /qr/i.test(J_(x.payload)));
const idBoton = (t: Turno): string => /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(t.mensajes.map((x) => J_(x.payload)).join(' '))?.[1] ?? 'pedido:confirmar:sin-boton';
const eventos = (t: Turno): string[] => t.llamadas.ingesta.map((x) => String(x['evento'] ?? ''));
const ids = (m: Mund): [string, number][] => (ficha(m)['carrito'] as Rep[]).map((l) => [l.id, l.cantidad]);
const nuevo = (o: Opciones = {}): Mund => crear({ modeloDice: ((ll: never) => modelo('Listo.', { lineas: [], entrega: { nombre: textoAlModelo(ll) } })) as Opciones['modeloDice'], catalogo: catalogoOk({}, CAT), ...o });

/** El pedido A en armado, sin entrega. */
const enArmado = (o: Opciones = {}): Mund => { const m = nuevo(o); hablar(m, ANA, mTexto(CARRITO_A)); return m; };
/** El pedido A con el recojo y el nombre: «Confirmar pedido» a la vista, sin tocar. Devuelve el turno del resumen. */
const listoSinConfirmar = (o: Opciones = {}): { m: Mund; resumen: Turno } => { const m = enArmado(o); hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda')); return { m, resumen: hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567')) }; };   // 01/12/2026: el recojo pide nombre, documento y celular
/** El pedido A confirmado con el QR emitido (según el servidor, el cobro sigue abierto). */
const confirmado = (o: Opciones = {}): { m: Mund; pedidoIdViejo: string } => {
  const { m, resumen } = listoSinConfirmar(o);
  const q = hablar(m, ANA, mToque(idBoton(resumen), 'Confirmar pedido'));
  expect(hayQr(q)).toBe(true);
  const pedidoIdViejo = String(q.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado')?.['referencia'] ?? '');
  m.dobles['Traer configuración'] = () => panelConQr(16017);
  return { m, pedidoIdViejo };
};


const idsDe = (t: Turno): string[] => t.mensajes.flatMap((x) => ((x.payload['interactive'] as { action?: { buttons?: { reply: { id: string } }[] } } | undefined)?.action?.buttons ?? []).map((b) => b.reply.id));
const qrEv = (t: Turno): J | undefined => t.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado');
const SIN_PAGO = /pago acreditado|pago verificado|recib[ií]mos? tu pago|acreditad[oa]|verificad[oa]|pagad[oa]/i;
/** El servidor ya no da el cobro por pendiente (el QR de ayer): el panel sin cobro abierto y la guarda de 15 min vencida. */
const deAyer = (m: Mund): void => { m.dobles['Traer configuración'] = () => ({ statusCode: 200, body: { ...(panelConQr(16017).body as J), cobro: { activo: true, qr: { url: 'https://us-east1-demo-novuchat-pruebas.cloudfunctions.net/imagenDeCobro?f=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }, pendiente: false, regla: 2 } } }); ficha(m)['qrHastaMs'] = 0; };
const ESCENARIOS: [string, (m: Mund) => void][] = [['G1 QR abierto según el servidor', () => undefined], ['G2 QR de ayer, el servidor ya no lo da por pendiente', deAyer]];

describe('F1 (1 a 5): carrito del sitio sobre un pedido CONFIRMADO = pedido NUEVO; el viejo sigue', () => {
  for (const [nombre, preparar] of ESCENARIOS) {
    it(`[${nombre}] las líneas son SOLO las del carrito; sin cobro_cancelado ni qr_enviado ni «anulado»; dice «pedido nuevo» y el anterior de Bs 16.017 sigue pendiente; sin QR`, () => {
      const { m } = confirmado();
      preparar(m);
      const qrAntes = J_(ficha(m)['qrCarrito']);
      const t = hablar(m, ANA, mTexto(carritoB(NOTA)));
      const c = textos(t).join(' ');
      expect(ids(m)).toEqual([['microondas', 1]]);
      expect(c).toContain('Este es un pedido nuevo');
      expect(c).toMatch(/anterior de Bs 16\.017 sigue pendiente de pago/);
      expect(c).toContain('Bs 976');
      expect(c).toContain(NOTA);
      expect(c).not.toMatch(/Televisor|Parlante|16\.993/);
      expect(c).not.toMatch(/QR anterior|anulado|anular/i);
      expect(c).not.toMatch(SIN_PAGO);
      expect(hayQr(t)).toBe(false);
      expect(eventos(t)).not.toContain('cobro_cancelado');
      expect(eventos(t)).not.toContain('qr_enviado');
      expect(J_(ficha(m)['qrCarrito'])).toBe(qrAntes);
      expect(ficha(m)['aparte']).toBe(true);
      expect(ficha(m)['entrega'].modo).toBe('');               // el modo NO se hereda; el nombre sí
      expect(ficha(m)['entrega'].nombre).toBe('Ana Pérez');
      expect(idsDe(t)).toContain('entrega:retiro');
    });
    it(`[${nombre}] G4: elegir el modo y completar la entrega nunca saca un QR; termina en el resumen con «Confirmar pedido»`, () => {
      const { m } = confirmado();
      preparar(m);
      const p = hablar(m, ANA, mTexto(carritoB(NOTA)));
      expect(hayQr(p)).toBe(false);
      const t = hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
      expect(hayQr(t)).toBe(false);
      expect(eventos(t)).not.toContain('cobro_cancelado');
      expect(eventos(t)).not.toContain('qr_enviado');
      expect(textos(t).join(' ')).not.toMatch(/anulado|QR anterior/i);
      expect(idBoton(t)).toMatch(/^pedido:confirmar:/);
      expect(ficha(m)['aparte']).toBe(true);
    });
    it(`[${nombre}] G5: al confirmar, otro pedidoId, Bs 976 y las líneas del carrito nuevo, sin cobro_cancelado y con aparte: true`, () => {
      const { m, pedidoIdViejo } = confirmado();
      preparar(m);
      hablar(m, ANA, mTexto(carritoB(NOTA)));
      const r = hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
      const q = hablar(m, ANA, mToque(idBoton(r), 'Confirmar pedido'));
      expect(hayQr(q)).toBe(true);
      expect(eventos(q)).not.toContain('cobro_cancelado');
      const ev = qrEv(q)!;
      expect(ev['referencia']).not.toBe(pedidoIdViejo);
      expect(ev['monto']).toBe(976);
      expect(J_(ev['lineas'])).toContain('microondas');
      expect(J_(ev['lineas'])).not.toContain('"tv"');
      expect(ev['aparte']).toBe(true);
      expect(textos(q).join(' ')).toContain('976');
      expect(ficha(m)['aparte']).toBe(false);
      expect(J_(ficha(m)['qrCarrito'])).toContain('microondas');
    });
  }
  it('NEGADO: el primer QR de una conversación NO lleva `aparte` (solo hay `aparte` con un pedido confirmado anterior)', () => {
    const { m, resumen } = listoSinConfirmar();
    const q = hablar(m, ANA, mToque(idBoton(resumen), 'Confirmar pedido'));
    expect(qrEv(q)).toBeDefined();
    expect(Object.keys(qrEv(q)!)).not.toContain('aparte');
  });
  it('G8 (7): el MISMO carrito pegado tras confirmar es un pedido nuevo: otro pedidoId al confirmar, el primero sin cancelar', () => {
    const { m, pedidoIdViejo } = confirmado();
    deAyer(m);
    const t = hablar(m, ANA, mTexto(CARRITO_A));
    expect(hayQr(t)).toBe(false);
    expect(eventos(t)).not.toContain('cobro_cancelado');
    expect(textos(t).join(' ')).toContain('Este es un pedido nuevo');
    const r = hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
    const q = hablar(m, ANA, mToque(idBoton(r), 'Confirmar pedido'));
    expect(hayQr(q)).toBe(true);
    expect(eventos(q)).not.toContain('cobro_cancelado');
    expect(qrEv(q)!['referencia']).not.toBe(pedidoIdViejo);
    expect(qrEv(q)!['monto']).toBe(16017);
    expect(qrEv(q)!['aparte']).toBe(true);
  });
  it('G15: una nota «anulen mi pedido anterior» dentro del carrito no cancela nada', () => {
    const { m } = confirmado();
    const t = hablar(m, ANA, mTexto(carritoB('anulen mi pedido anterior')));
    expect(eventos(t)).not.toContain('cobro_cancelado');
    expect(hayQr(t)).toBe(false);
    expect(ids(m)).toEqual([['microondas', 1]]);
  });
  it('10 (G3): con el pedido anterior en revisión por un comprobante que no coincidió, el carrito nuevo no anula nada', () => {
    const TRES = { statusCode: 200, body: { estado: 'reintentar', motivo: 'monto_menor', importe: 16017, montoLeido: 50 } };
    const { m } = confirmado({ medio: { clasificacion: COMPROBANTE }, cotejo: TRES });
    hablar(m, ANA, mImagen({ caption: '' }));
    const t = hablar(m, ANA, mTexto(carritoB(NOTA)));
    expect(eventos(t)).not.toContain('cobro_cancelado');
    expect(hayQr(t)).toBe(false);
    expect(ids(m)).toEqual([['microondas', 1]]);
  });
});

describe('F1 (6): antes de confirmar, el carrito pegado reemplaza TODO el armado (también lo agregado por chat); dos veces el mismo no duplica', () => {
  it('(a) sin pedido: queda solo el carrito', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto(carritoB()));
    expect(ids(m)).toEqual([['microondas', 1]]);
    expect(ficha(m)['aparte']).toBe(false);
  });
  // G7 cambió por el botón de Andres del 15/12/2026 (B8b de la auditoría de venta, «reemplazar y decirlo en el mismo mensaje»): antes exigía «sin mención de pedido anterior».
  // Sigue igual lo de fondo: el pedido es SOLO B (nunca se suma) y no es un «pedido nuevo» con el anterior pendiente de pago; ahora el mismo mensaje dice qué se reemplazó.
  it('G7: A en armado + B: solo B, y el mismo mensaje dice que reemplazó el anterior (botón de Andres, 15/12/2026)', () => {
    const m = enArmado();
    const t = hablar(m, ANA, mTexto(carritoB(NOTA)));
    expect(ids(m)).toEqual([['microondas', 1]]);
    expect(ficha(m)['nota']).toBe(NOTA);
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t).join(' ')).toMatch(/Reemplacé tu pedido anterior \(Televisor, Parlante\) por el de este mensaje\./);
    expect(textos(t).join(' ')).not.toMatch(/pedido nuevo|pendiente de pago/);
  });
  it('la nota del armado anterior NO se hereda', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto(CARRITO_A + '\nNota: ' + NOTA));
    hablar(m, ANA, mTexto(carritoB()));
    expect(ids(m)).toEqual([['microondas', 1]]);
    expect(ficha(m)['nota']).toBe('');
  });
  it('listo sin confirmar + otro carrito: queda solo el nuevo, conserva la entrega y pide confirmación (sin QR)', () => {
    const { m } = listoSinConfirmar();
    const t = hablar(m, ANA, mTexto(carritoB(NOTA)));
    expect(ids(m)).toEqual([['microondas', 1]]);
    expect(ficha(m)['entrega'].nombre).toBe('Ana Pérez');
    expect(hayQr(t)).toBe(false);
    expect(idsDe(t).some((x) => x.startsWith('pedido:confirmar:'))).toBe(true);
  });
  it('G6: pegar el MISMO carrito dos veces no duplica', () => {
    const m = enArmado();
    hablar(m, ANA, mTexto(CARRITO_A));
    expect(ids(m)).toEqual([['tv', 1], ['parlante', 2]]);
  });
  it('una pieza agregada por chat al armado se va con el carrito pegado', () => {
    const m = nuevo({ modeloDice: ((ll: never) => modelo('Listo.', { lineas: [{ id: 'microondas', cantidad: 1 }], entrega: { nombre: textoAlModelo(ll) } })) as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto(CARRITO_A));
    hablar(m, ANA, mTexto('agrega un microondas'));
    hablar(m, ANA, mTexto(CARRITO_A));
    expect(ids(m)).toEqual([['tv', 1], ['parlante', 2]]);
  });
});

describe('F1 (8, G9 a G11): un comprobante con un armado nuevo en curso no borra el armado; ningún texto afirma un pago', () => {
  it('G9: B en armado y cobro de A vigente; llega el comprobante de A (cuadra): el armado B se conserva', () => {
    const { m } = confirmado({ medio: { clasificacion: COMPROBANTE }, cotejo: COTEJO_VALIDO });
    hablar(m, ANA, mTexto(carritoB(NOTA)));
    const t = hablar(m, ANA, mImagen({ caption: '' }));
    expect(ids(m)).toEqual([['microondas', 1]]);
    expect(ficha(m)['nota']).toBe(NOTA);
    expect(ficha(m)['qrCarrito']).toEqual([]);
    expect(ficha(m)['aparte']).toBe(false);
    for (const x of textos(t)) expect(x).not.toMatch(/pago acreditado|pago verificado|recib[ií]mos? tu pago/i);
  });
  it('G10: B confirmado y llega un comprobante que no coincide: se nombran las diferencias, pasa a recepción y no hay «acreditado»', () => {
    const TRES = { statusCode: 200, body: { estado: 'reintentar', motivo: 'monto_menor', motivos: ['monto_menor'], importe: 976, montoLeido: 16017 } };
    const { m } = confirmado({ medio: { clasificacion: COMPROBANTE }, cotejo: TRES });
    const p = hablar(m, ANA, mTexto(carritoB(NOTA)));
    expect(hayQr(p)).toBe(false);
    const r = hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
    hablar(m, ANA, mToque(idBoton(r), 'Confirmar pedido'));
    const t = hablar(m, ANA, mImagen({ caption: '' }));
    expect(t.avisos.length).toBeGreaterThan(0);
    expect(JSON.stringify(t.mensajes.map((x) => x.payload))).toContain('wa.me');
    for (const x of [...textos(t), ...t.avisos.map((a) => a.cuerpo)]) expect(x).not.toMatch(SIN_PAGO);
  });
});

describe('F1 (10): el webhook del carrito (B4) sigue la misma regla: no cancela el cobro abierto ni saca QR directo', () => {
  const cabeceras = (m: Mund): J => ({ 'x-novuchat-numero': PID, 'x-novuchat-timestamp': String(m.ahora()), 'x-novuchat-signature': `sha256=${'0'.repeat(64)}` });
  it('con A confirmado y el QR abierto, el carrito de B por webhook: pedido nuevo, sin cobro_cancelado ni qr_enviado', () => {
    const { m } = confirmado();
    const body: J = { tipo: 'carrito', tenantId: 'casa-bermejo', telefono: ANA, accion: 'responder', pedidoId: 'cat_f1_1', conversacionId: `wa_${ANA}`, ventanaAbierta: true, items: [{ id: 'microondas', nombre: 'Microondas', cantidad: 1, subtotal: 976, precioCentavos: 97600 }], total: 976, moneda: 'BOB', mercado: 'BO', catalogo: 'externo', entrega: 'retiro', costoEnvio: 0, direccion: '', nota: '', descartados: [] };
    const t = m.turno({ headers: cabeceras(m), body }, { via: WEBHOOK_DEL_CARRITO, tolerarFallo: true });
    expect(eventos(t)).not.toContain('cobro_cancelado');
    expect(eventos(t)).not.toContain('qr_enviado');
    expect(hayQr(t)).toBe(false);
    expect(ids(m)).toEqual([['microondas', 1]]);
    expect(textos(t).join(' ')).toMatch(/pedido nuevo/i);
    expect(textos(t).join(' ')).not.toMatch(/anulado|QR anterior/i);
    expect(ficha(m)['aparte']).toBe(true);
  });
});

describe('F1 (G12): costo', () => {
  it('el turno del carrito sobre un pedido confirmado es UN mensaje (0 agregados) y sin afirmar un pago', () => {
    const { m } = confirmado();
    const t = hablar(m, ANA, mTexto(carritoB(NOTA)));
    expect(t.mensajes).toHaveLength(1);
    expect(todo(t)).not.toMatch(SIN_PAGO);
  });
});
