/**
 * EL CARRITO EN EL FLUJO DE CASA BERMEJO, con el n8n de mentira: el modelo propone, el CÓDIGO valida contra el catálogo y calcula. Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import { ANA, BETO, CATALOGO, ENTREGA, catalogoOk, MEDIA_QR, crear, hablar, mTexto, modelo, panelConQr, panelOk, textos } from './mundo';

const BIL = 'billetera-cuero'; // Bs 450
const BUF = 'bufanda-vicuna'; // Bs 7.795
const fichas = (m: ReturnType<typeof crear>): Record<string, any> => (m.sd['casabermejo'] ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
/** Lo último que escribió el cliente (la última entrada de `contents` de la llamada al modelo). */
const ultimo = (ll: { cuerpo?: Record<string, any> }): string => { const c = (ll.cuerpo?.['contents'] ?? []) as { parts: { text: string }[] }[]; return c[c.length - 1]?.parts[0]?.text ?? ''; }; // eslint-disable-line @typescript-eslint/no-explicit-any
const pide = (lineas: unknown[], extra: Record<string, unknown> = {}) => modelo('Con gusto, lo anoto.', { lineas, ...extra });

describe('lo que propone el modelo se valida contra el catálogo', () => {
  it('un id que no existe no genera línea ni resumen', () => {
    const m = crear({ modeloDice: pide([{ id: 'pieza-inventada', cantidad: 3 }]) });
    const t = hablar(m, ANA, mTexto('quiero una pieza'));
    expect(fichas(m)[ANA].carrito).toEqual([]);
    expect(textos(t).join(' ')).not.toMatch(/Total:/);
  });
  it('NEGADO: precio, total, subtotal y descuento del modelo se ignoran; el resumen sale con el precio del catálogo', () => {
    const m = crear({ modeloDice: pide([{ id: BIL, cantidad: 2, precio: 1, total: 1, subtotal: 1, descuento: 99, precioCentavos: 1 }], { total: 1, descuento: 50 }) });
    const t = hablar(m, ANA, mTexto('dos billeteras'));
    const cuerpo = textos(t).join('\n');
    expect(cuerpo).toMatch(/2 × Billetera de cuero — Bs 900/);
    expect(cuerpo).toMatch(/Total: Bs 900/);
    expect(cuerpo).not.toMatch(/Bs 1\b|descuento/i);
  });
  it('NEGADO: un ítem apagado o sin precio es invendible aunque el modelo lo pida', () => {
    const m = crear({ modeloDice: pide([{ id: 'licor-de-coca', cantidad: 1 }, { id: 'tapiz-mujer-rio', cantidad: 1 }]) });
    hablar(m, ANA, mTexto('quiero algo de la tienda'));
    expect(fichas(m)[ANA].carrito).toEqual([]);
  });
  it('más de 30 líneas distintas y más de 50 unidades por producto se recortan', () => {
    const muchas = Array.from({ length: 40 }, (_, i) => ({ id: `pieza-${i + 1}`, nombre: `Pieza ${i + 1}`, area: 'Prueba', precio: 10 + i, precioCentavos: (10 + i) * 100, moneda: 'BOB', activo: true, stock: null, disponible: true }));
    // Con el pedido vacío solo entra la pieza que el cliente nombró (undécima ronda): primero «pieza 1», y con el pedido en curso el modelo propone las 40 y 999 unidades.
    let turnos = 0;
    const m = crear({ catalogo: catalogoOk({}, muchas), modeloDice: () => { turnos++; return modelo('Con gusto.', { lineas: turnos === 1 ? [{ id: 'pieza-1', cantidad: 1 }] : [...muchas.map((x) => ({ id: x.id, cantidad: 1 })), { id: 'pieza-1', cantidad: 999 }] }); } });
    hablar(m, ANA, mTexto('quiero pieza 1'));
    hablar(m, ANA, mTexto('agrega todas, pieza 1 son 999'));
    const car = fichas(m)[ANA].carrito as { id: string; cantidad: number }[];
    expect(car.length).toBeLessThanOrEqual(30);
    expect(car.find((l) => l.id === 'pieza-1')?.cantidad).toBe(50);
    const m2 = crear({ catalogo: catalogoOk({}, muchas.slice(0, 1).map((x) => ({ ...x, id: BIL, nombre: 'Billetera', precio: 450, precioCentavos: 45000 }))), modeloDice: pide([{ id: BIL, cantidad: 500 }]) });
    hablar(m2, ANA, mTexto('quiero billetera'));
    expect(fichas(m2)[ANA].carrito[0].cantidad).toBe(50);   // «Confiar en el modelo, como main»: la cantidad del modelo con el tope de 50
  });
  it('NEGADO: el modelo no puede decir un total ni un importe inventado: el texto cae al fijo', () => {
    const m = crear({ modeloDice: modelo('Son Bs 1 en total, un precio especial.', { lineas: [{ id: BIL, cantidad: 1 }] }) });
    const t = hablar(m, ANA, mTexto('una billetera'));
    expect(textos(t).join(' ')).not.toMatch(/Bs 1 en total|precio especial/);
    expect(textos(t)[0]).toMatch(/Cuéntame un poco más|¿Cómo prefieres? recibir (?:su|tu) pedido/);   // con una pieza en el pedido, el reemplazo sigue el estado del pedido
  });
  it('el modelo puede citar el precio de una pieza tal como figura en el catálogo', () => {
    const m = crear({ modeloDice: modelo('La billetera de cuero cuesta Bs 450.') });
    expect(textos(hablar(m, ANA, mTexto('¿cuánto cuesta la billetera?'))).join(' ')).toMatch(/Billetera de cuero a Bs 450/);   // R1: con el pedido vacío el precio lo dice el código del catálogo vivo
  });
});

describe('lo que dice el cliente y lo que se guarda', () => {
  it('NEGADO: «confirmo que es para La Paz» NO es una orden de pagar (no emite el QR); «confirmo el pedido» sí', () => {
    const m = crear({ entregaPrevia: ENTREGA, modeloDice: pide([{ id: BIL, cantidad: 1 }], {}) });
    hablar(m, ANA, mTexto('una billetera'));
    const t1 = hablar(m, ANA, mTexto('confirmo que es para La Paz'));
    expect(t1.mensajes.every((x) => x.tipo !== 'image')).toBe(true);
    const t2 = hablar(m, ANA, mTexto('confirmo el pedido'));
    expect(t2.mensajes.some((x) => x.tipo === 'image')).toBe(true);
  });
  it('NEGADO: un NIT o CI en el nombre o la dirección de entrega no entra a la ficha', () => {
    // Rediseño del 25/11/2026: el nombre y la dirección que devuelve el modelo los valida el CÓDIGO (sin cifras, y solo si el asistente pidió el nombre): un CI o NIT ni siquiera entra a la entrega.
    const m = crear({ sinSembrar: true, modeloDice: pide([{ id: BIL, cantidad: 1 }], { entrega: { modo: '', nombre: 'Ana Pérez CI 4455667', direccion: 'Calle 5 NIT 987654321' } }) });
    hablar(m, ANA, mTexto('una billetera'));
    hablar(m, ANA, mTexto('recojo en tienda'));
    hablar(m, ANA, mTexto('Ana Pérez CI 4455667, Calle 5 NIT 987654321'));
    expect(JSON.stringify(fichas(m)[ANA])).not.toMatch(/4455667|987654321/);
    expect(fichas(m)[ANA].entrega.nombre).toBe('');
    expect(fichas(m)[ANA].entrega.ciudad).toBe('');   // ya no hay «dirección»: la ciudad tampoco se pide en el retiro
  });
  it('NEGADO: el modelo no dice totales ni descuentos aunque no escriba la moneda', () => {
    for (const falso of ['El total sería 900 con tu pedido.', 'Con descuento queda en 400, ¿te animas?', 'En total son 1200.']) {
      const t = hablar(crear({ modeloDice: modelo(falso) }), ANA, mTexto('hola'));
      expect(textos(t).join(' ')).not.toMatch(/900|400|1200/);
    }
  });
});

describe('del pedido al QR', () => {
  const confirmar = (m: ReturnType<typeof crear>, tel = ANA, pedidoTexto = 'quiero una billetera') => {
    hablar(m, tel, mTexto(pedidoTexto));
    return hablar(m, tel, mTexto('quiero pagar'));
  };
  it('con el pedido y los datos de entrega, la confirmación emite el resumen y el QR del comercio por id de medio, con el monto del carrito', () => {
    const m = crear({ entregaPrevia: ENTREGA, modeloDice: pide([{ id: BIL, cantidad: 2 }], {}) });
    const t = confirmar(m, ANA, 'quiero dos billeteras');
    expect(t.mensajes).toHaveLength(2);
    expect(t.mensajes[0]?.cuerpo).toMatch(/2 × Billetera de cuero — Bs 900/);
    expect(t.mensajes[0]?.cuerpo).toMatch(/Total: Bs 900/);
    expect(t.mensajes[0]?.cuerpo).toMatch(/no incluye el costo de entrega/);
    expect(t.mensajes[1]?.tipo).toBe('image');
    // El QR sale por ENLACE (la imagen que sirve la consola), nunca por el id de medio `venta.mediaIdQr` (22/12/2026).
    expect((t.mensajes[1]?.payload['image'] as any).link).toBe('https://us-east1-demo-novuchat-pruebas.cloudfunctions.net/imagenDeCobro?f=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect((t.mensajes[1]?.payload['image'] as any).id).toBeUndefined(); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(JSON.stringify(t.mensajes[1]?.payload)).not.toContain(MEDIA_QR);
    const rep = t.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado');
    expect(rep).toMatchObject({ evento: 'qr_enviado', reglaCobro: 2, monto: 900 });
    expect(fichas(m)[ANA].qrHastaMs).toBeGreaterThan(m.ahora());
    expect(fichas(m)[ANA].pedidos).toBe(1);
  });
  it('el reporte del QR lleva las líneas con la forma cerrada del catálogo externo, con el precio y el nombre del CATÁLOGO; lo del modelo no entra (detalle en pedido-lineas.test.ts)', () => {
    const m = crear({ entregaPrevia: ENTREGA, modeloDice: pide([{ id: BIL, cantidad: 2, precio: 1, precioCentavos: 1, nombre: 'Gratis' }], { total: 1 }) });
    const rep = confirmar(m, ANA, 'quiero dos billeteras').llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado') as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(rep['lineas']).toEqual([{ externa: true, id: BIL, nombre: 'Billetera de cuero', cantidad: 2, precioCentavos: 45000, moneda: 'BOB', subtotalCentavos: 90000 }]);
    expect(rep['entrega']).toBeTruthy();
    expect(JSON.stringify(rep['lineas'])).not.toMatch(/Gratis/);
    expect(JSON.stringify(rep)).not.toMatch(/factur/i);
  });
  it('sin la confirmación o sin la entrega completa NO hay QR', () => {
    const sinEntrega = crear({ modeloDice: pide([{ id: BIL, cantidad: 1 }]) });
    const t1 = confirmar(sinEntrega);
    expect(t1.mensajes.every((x) => x.tipo !== 'image')).toBe(true);
    const sinConfirmar = crear({ entregaPrevia: ENTREGA, modeloDice: pide([{ id: BIL, cantidad: 1 }], {}) });
    const t2 = hablar(sinConfirmar, ANA, mTexto('quiero una billetera'));
    expect(t2.mensajes.every((x) => x.tipo !== 'image')).toBe(true);
  });
  it('NEGADO: el monto del QR sale del carrito, jamás del modelo ni del cliente', () => {
    const m = crear({ entregaPrevia: ENTREGA, modeloDice: pide([{ id: BIL, cantidad: 1, precio: 1 }], { monto: 1, total: 1 }) });
    const t = confirmar(m);
    expect(t.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado')).toMatchObject({ monto: 450 });
    const m2 = crear({ entregaPrevia: ENTREGA, modeloDice: pide([{ id: BIL, cantidad: 1 }], {}) });
    hablar(m2, ANA, mTexto('quiero una billetera'));
    const t2 = hablar(m2, ANA, mTexto('quiero pagar solo Bs 5'));
    expect(t2.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado')).toMatchObject({ monto: 450 });
  });
  it('carrito cambiado con un QR abierto: se avisa al servidor (`cobro_cancelado`) y se emite OTRO QR', () => {
    const m = crear({ entregaPrevia: ENTREGA, modeloDice: (ll) => pide([{ id: BIL, cantidad: /mejor dos/.test(ultimo(ll)) ? 2 : 1 }], {}) });
    hablar(m, ANA, mTexto('una billetera'));
    const primero = hablar(m, ANA, mTexto('quiero pagar'));
    expect(primero.mensajes.some((x) => x.tipo === 'image')).toBe(true);
    // El servidor dice que hay un QR abierto de 450; el cliente cambia a dos y vuelve a confirmar.
    m.dobles['Traer configuración'] = () => panelConQr(450);
    const t = hablar(m, ANA, mTexto('mejor dos, quiero pagar'));
    const cancel = t.llamadas.ingesta.find((x) => x['evento'] === 'cobro_cancelado');
    expect(cancel).toBeTruthy();
    expect(t.mensajes.filter((x) => x.tipo === 'image')).toHaveLength(1);
    expect(t.mensajes[0]?.cuerpo).toMatch(/Actualicé tu pedido/);
    expect(t.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado')).toMatchObject({ monto: 900 });
    expect(fichas(m)[ANA].pedidos).toBe(2);
  });
  it('NEGADO: el cambio SIN decir «pagar» con un QR abierto también cierra el cobro y emite el QR nuevo con el carrito nuevo (nadie paga un carrito viejo)', () => {
    const m = crear({ entregaPrevia: ENTREGA, modeloDice: (ll) => pide([{ id: BIL, cantidad: /mejor dos/.test(ultimo(ll)) ? 2 : 1 }], {}) });
    hablar(m, ANA, mTexto('una billetera'));
    hablar(m, ANA, mTexto('quiero pagar'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
    const t = hablar(m, ANA, mTexto('mejor dos'));
    expect(t.llamadas.ingesta.find((x) => x['evento'] === 'cobro_cancelado')).toBeTruthy();
    expect(t.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado')).toMatchObject({ monto: 900 });
    expect(t.mensajes.filter((x) => x.tipo === 'image')).toHaveLength(1);
    expect(fichas(m)[ANA].carrito).toEqual([{ id: BIL, cantidad: 2, detalle: '' }]);
    expect(fichas(m)[ANA].qrCarrito[0].cantidad).toBe(2);
  });
  // Cambió por el segundo botón de Andres del 15/12/2026 («Usar reglas simples»): con el QR abierto, anular el pedido entero lo ve SIEMPRE una persona; antes el código cerraba el cobro solo.
  // Botón de Andres del 18/12/2026, «Anula el asistente» (reemplaza B3a del 15/12): sin pago de por medio, «Decidir turno» emite `qr_anular` y ya no pasa con una persona.
  // La RESOLUCIÓN de `qr_anular` (cerrar el cobro, vaciar, avisar) la conecta el integrador de E5/E6 en externo-modelo; mientras tanto, aquí se fija la decisión y que no sale otro QR.
  it('con el QR abierto, «quita todo, mejor no» (sin pago de por medio) emite el plan `qr_anular`, sin pasar con una persona y sin otro QR', () => {
    const m = crear({ entregaPrevia: ENTREGA, modeloDice: (ll) => pide(/vacío|quita todo/.test(ultimo(ll)) ? [] : [{ id: BIL, cantidad: 1 }], {}) });
    hablar(m, ANA, mTexto('una billetera'));
    hablar(m, ANA, mTexto('quiero pagar'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
    const t = hablar(m, ANA, mTexto('quita todo, mejor no'));
    expect(((t.porNodo['Decidir turno'] ?? [])[0] as Record<string, Record<string, unknown>> | undefined)?.['plan']?.['tipo']).toBe('qr_anular');
    expect(t.mensajes.every((x) => x.tipo !== 'image')).toBe(true);
    expect(t.avisos).toHaveLength(0);
  });
  it('NEGADO: con el QR abierto y un pago de por medio («ya pagué, quita todo»), pasa con una persona: el cobro NO se cierra, el pedido y el QR quedan intactos y no sale otro QR', () => {
    const m = crear({ entregaPrevia: ENTREGA, modeloDice: (ll) => pide(/vacío|quita todo/.test(ultimo(ll)) ? [] : [{ id: BIL, cantidad: 1 }], {}) });
    hablar(m, ANA, mTexto('una billetera'));
    hablar(m, ANA, mTexto('quiero pagar'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
    const t = hablar(m, ANA, mTexto('ya pagué, quita todo'));
    expect(t.llamadas.ingesta.find((x) => x['evento'] === 'cobro_cancelado')).toBeUndefined();
    expect(t.mensajes.every((x) => x.tipo !== 'image')).toBe(true);
    expect(t.avisos).toHaveLength(1);
    expect(textos(t).join(' ')).not.toMatch(/anulado/);
    expect(fichas(m)[ANA].qrHastaMs).toBeGreaterThan(0);
    expect(fichas(m)[ANA].carrito).toHaveLength(1);
  });
  it('NEGADO: si el servidor no pudo cerrar el cobro, NO se emite otro QR: se pasa con recepción con el botón y sin decir que se avisó', () => {
    const m = crear({ entregaPrevia: ENTREGA, cancelar: 'cae', modeloDice: (ll) => pide([{ id: BIL, cantidad: /mejor dos/.test(ultimo(ll)) ? 2 : 1 }], {}) });
    hablar(m, ANA, mTexto('una billetera'));
    hablar(m, ANA, mTexto('quiero pagar'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
    const t = hablar(m, ANA, mTexto('mejor dos, quiero pagar'));
    expect(t.mensajes.every((x) => x.tipo !== 'image')).toBe(true);
    expect(t.mensajes).toHaveLength(1);
    expect(t.mensajes[0]?.payload['interactive']).toBeTruthy();
    expect(t.mensajes[0]?.cuerpo).toMatch(/no pagues con ese QR/i);
    expect(t.mensajes[0]?.cuerpo).not.toMatch(/ya avis/i);
    // El pedido nuevo se conserva en la ficha (no se pierde por la falla del cierre).
    expect(fichas(m)[ANA].carrito[0].cantidad).toBe(2);
  });
  it('con el mismo carrito y un QR abierto, un recordatorio sin otro QR', () => {
    const m = crear({ entregaPrevia: ENTREGA, modeloDice: pide([{ id: BIL, cantidad: 1 }], {}) });
    hablar(m, ANA, mTexto('una billetera'));
    hablar(m, ANA, mTexto('quiero pagar'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
    const t = hablar(m, ANA, mTexto('quiero pagar ya'));
    expect(t.mensajes.every((x) => x.tipo !== 'image')).toBe(true);
    expect(t.mensajes[0]?.cuerpo).toMatch(/Ya tienes un QR abierto por Bs 450/);
  });
  it('dos teléfonos intercalados no comparten carrito', () => {
    const m = crear({ modeloDice: (ll) => (/bufanda/.test(ultimo(ll)) ? pide([{ id: BUF, cantidad: 1 }]) : pide([{ id: BIL, cantidad: 3 }])) });
    hablar(m, ANA, mTexto('tres billeteras'));
    hablar(m, BETO, mTexto('una bufanda'));
    hablar(m, ANA, mTexto('gracias'));
    expect(fichas(m)[ANA].carrito).toEqual([{ id: BIL, cantidad: 3, detalle: '' }]);
    expect(fichas(m)[BETO].carrito).toEqual([{ id: BUF, cantidad: 1, detalle: '' }]);
  });
  it('el catálogo del test es el de prueba (sin precios reales)', () => {
    expect(CATALOGO.some((c) => c.id === BIL)).toBe(true);
  });
});
