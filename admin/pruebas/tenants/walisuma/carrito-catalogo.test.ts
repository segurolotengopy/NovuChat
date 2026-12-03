/**
 * EL PEDIDO QUE EL CLIENTE CONFIRMA EN EL CATÁLOGO WEB (módulo catalogo-web), en el flujo de Walisuma, con el n8n de mentira. Se prueba NEGANDO.
 * El caso real: «Pedido desde el catálogo web (recojo en tienda): 1× Billetera clásica, 1× Bufanda Dennis — total 1330 BOB, nota «Bufanda roja»» (Silvana).
 * Costo: UN mensaje por pedido del catálogo (el resumen con lo que falta). Con la entrega completa el paso final es `wlCarritoListoParaConfirmar` (sin QR: el QR espera el botón común «Confirmar pedido»).
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import * as C from '../../../../Flujos/clientes/walisuma/construir.mjs';
import { ANA, ENTREGA, PID, PRODUCCION, PRUEBA, crear, hablar, mTexto, modelo, panelOk, textos } from './mundo';

const fichas = (m: ReturnType<typeof crear>): Record<string, any> => (m.sd['walisuma'] ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const CATALOGO_W = [
  { id: 'billetera-clasica', nombre: 'Billetera clásica', area: 'Accesorios · Billeteras', precio: 450, moneda: 'BOB', activo: true },
  { id: 'bufanda-dennis', nombre: 'Bufanda Dennis', area: 'Accesorios · Bufandas y chales', precio: 880, moneda: 'BOB', activo: true },
];
const PANEL = (): ReturnType<typeof panelOk> => panelOk({ catalogo: CATALOGO_W.map((c) => ({ ...c })) });
const cabeceras = (m: ReturnType<typeof crear>, numero = PID): J => ({ 'x-novuchat-numero': numero, 'x-novuchat-timestamp': String(m.ahora()), 'x-novuchat-signature': `sha256=${'0'.repeat(64)}` });
const cuerpo = (op: J = {}): J => ({
  tipo: 'carrito', tenantId: 'walisuma', telefono: ANA, accion: 'responder', pedidoId: 'cat_a1', conversacionId: `wa_${ANA}`, ventanaAbierta: true,
  items: [{ id: 'billetera-clasica', nombre: 'Billetera clásica', cantidad: 1, subtotal: 450 }, { id: 'bufanda-dennis', nombre: 'Bufanda Dennis', cantidad: 1, subtotal: 880 }],
  total: 1330, moneda: 'Bs', entrega: 'retiro', costoEnvio: 0, direccion: '', nota: 'Bufanda roja', descartados: [], ...op,
});
const enviar = (m: ReturnType<typeof crear>, body: J, hdr?: J) => m.turno({ headers: hdr ?? cabeceras(m), body }, { via: 'Carrito del catálogo', tolerarFallo: true });
const LINEAS = [{ id: 'billetera-clasica', cantidad: 1 }, { id: 'bufanda-dennis', cantidad: 1 }];
const sinAcreditado = (t: { mensajes: { cuerpo: string }[] }): void => { for (const x of t.mensajes) expect(x.cuerpo).not.toMatch(/acreditad|verificad|recibimos tu pago/i); };

describe('el pedido real de Silvana: retiro con dos piezas', () => {
  it('UN mensaje con las dos piezas, el total y lo que falta; luego el cliente da sus datos y el QR sale en ese mismo turno (QR directo)', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS, entrega: { modo: 'Recojo en tienda', ciudad: 'La Paz', nombre: 'Silvana Pérez', telefono: '70661250' } }) });
    const t = enviar(m, cuerpo());
    expect(t.fallo).toBeNull();
    expect(t.mensajes).toHaveLength(1);
    const x = textos(t)[0] as string;
    expect(x).toMatch(/1 × Billetera clásica — Bs 450/);
    expect(x).toMatch(/1 × Bufanda Dennis — Bs 880/);
    expect(x).toMatch(/Total: Bs 1\.330/);
    expect(x).toMatch(/Bufanda roja/);
    expect(x).toMatch(/tienda \(La Paz o Santa Cruz\)/);
    expect(x).toMatch(/nombre completo/);
    expect(x).not.toMatch(/teléfono de contacto/); // el del carrito ya está
    sinAcreditado(t);
    expect(t.mensajes.some((e) => e.tipo === 'image')).toBe(false);
    const f = fichas(m)[ANA];
    expect(f.carrito).toEqual([{ id: 'billetera-clasica', cantidad: 1, detalle: '' }, { id: 'bufanda-dennis', cantidad: 1, detalle: '' }]);
    expect(f.entrega.modo).toBe('Recojo en tienda');
    expect(f.entrega.telefono).toBe(ANA);
    expect(f.cierre).toBe(false);
    expect(f.desdeCatalogo).toBe(true);
    // El cliente contesta lo que faltaba: el pedido queda completo y el QR sale en ESE turno (enviar el carrito ya es confirmar; Andres, 23/11/2026).
    const t2 = hablar(m, ANA, mTexto('Silvana Pérez, La Paz, 70661250'));
    expect(t2.mensajes.some((e) => e.tipo === 'image')).toBe(true);
    expect(textos(t2).join(' ')).toMatch(/Total: Bs 1\.330/);
    expect(textos(t2).join(' ')).not.toMatch(/confirmo mi pedido/);
    sinAcreditado(t2);
    expect(fichas(m)[ANA].entrega).toMatchObject({ modo: 'Recojo en tienda', ciudad: 'La Paz', nombre: 'Silvana Pérez' });
  });
  it('el QR sale UNA vez: la orden explícita de pagar después no manda otro QR con el cobro abierto', () => {
    const dice = modelo('Listo.', { lineas: LINEAS, entrega: { modo: 'Recojo en tienda', ciudad: 'La Paz', nombre: 'Silvana Pérez', telefono: '70661250' } });
    const m = crear({ panel: PANEL(), modeloDice: dice });
    enviar(m, cuerpo());
    const t2 = hablar(m, ANA, mTexto('Silvana Pérez, La Paz, 70661250'));
    expect(t2.mensajes.filter((e) => e.tipo === 'image')).toHaveLength(1);
    m.dobles['Traer configuración'] = () => panelConQr(1330);
    const t3 = hablar(m, ANA, mTexto('quiero pagar'));
    expect(t3.mensajes.filter((e) => e.tipo === 'image')).toHaveLength(0);
  });
});

describe('con la entrega ya completa en la ficha', () => {
  it('el carrito con la entrega ya completa manda el QR en el MISMO turno, con las piezas y el total, sin «pago acreditado» ni «escriba confirmo»', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Anotado.', { lineas: [], entrega: ENTREGA }) });
    hablar(m, ANA, mTexto('quiero recoger en La Paz'));
    const t = enviar(m, cuerpo({ pedidoId: 'cat_b2' }));
    expect(t.mensajes.some((e) => e.tipo === 'image')).toBe(true);
    expect(textos(t).join(' ')).toMatch(/Total: Bs 1\.330/);
    expect(textos(t).join(' ')).toMatch(/1 × Billetera clásica/);
    expect(textos(t).join(' ')).toMatch(/1 × Bufanda Dennis/);
    expect(textos(t).join(' ')).not.toMatch(/confirmo mi pedido/);
    sinAcreditado(t);
  });
  it('una pregunta distinta DESPUÉS del QR recibe la respuesta del modelo, no otro QR ni otro resumen', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Atendemos de lunes a viernes.', { lineas: [], entrega: ENTREGA }) });
    hablar(m, ANA, mTexto('quiero recoger en La Paz'));
    enviar(m, cuerpo({ pedidoId: 'cat_b3' }));
    const t2 = hablar(m, ANA, mTexto('¿hasta qué hora atienden?'));
    expect(textos(t2).join(' ')).toMatch(/Atendemos de lunes a viernes/);
    expect(textos(t2).join(' ')).not.toMatch(/Total: Bs/);
    expect(t2.mensajes.some((e) => e.tipo === 'image')).toBe(false);
  });
});

describe('lo que NO se contesta', () => {
  it('ventana cerrada (plantilla_carrito_espera): ningún texto libre', () => {
    const m = crear({ panel: PANEL() });
    const t = enviar(m, cuerpo({ ventanaAbierta: false, accion: 'plantilla_carrito_espera' }));
    expect(t.fallo).toBeNull();
    expect(t.ejecutados.has('Traer configuración')).toBe(true);
    expect(t.mensajes).toHaveLength(0);
    expect(t.avisos).toHaveLength(0);
    // Negando: la misma entrada con la ventana abierta sí responde.
    expect(enviar(crear({ panel: PANEL() }), cuerpo()).mensajes).toHaveLength(1);
  });
  it('un carrito de otro comercio no se contesta', () => {
    const m = crear({ panel: PANEL() });
    const t = enviar(m, cuerpo({ tenantId: 'otro-comercio' }));
    expect(t.ejecutados.has('Traer configuración')).toBe(true);
    expect(t.mensajes).toHaveLength(0);
    expect(fichas(m)[ANA]?.carrito ?? []).toEqual([]);
  });
  it('un carrito inválido (sin ítems, firma mal formada, teléfono que no es número, otro número de WhatsApp) no se contesta', () => {
    const m = crear({ panel: PANEL() });
    expect(enviar(m, cuerpo({ items: [] })).mensajes).toHaveLength(0);
    expect(enviar(m, cuerpo({ pedidoId: 'cat_c3' }), { ...cabeceras(m), 'x-novuchat-signature': 'basura' }).mensajes).toHaveLength(0);
    expect(enviar(m, cuerpo({ pedidoId: 'cat_c4', telefono: 'no-es-un-numero' })).mensajes).toHaveLength(0);
    expect(enviar(m, cuerpo({ pedidoId: 'cat_c5' }), cabeceras(m, '59100000099')).mensajes).toHaveLength(0);
    expect(enviar(m, cuerpo({ pedidoId: 'cat_c6', moneda: 'USD' })).mensajes).toHaveLength(0);
  });
  it('el reintento del mismo pedidoId no se procesa dos veces', () => {
    const m = crear({ panel: PANEL() });
    expect(enviar(m, cuerpo()).mensajes).toHaveLength(1);
    expect(enviar(m, cuerpo()).mensajes).toHaveLength(0);
    expect(enviar(m, cuerpo({ pedidoId: 'cat_otro' })).mensajes).toHaveLength(1);
  });
});

describe('piezas que no se venden', () => {
  it('un item con un id que el catálogo no vende se informa y se descarta: nunca se inventa', () => {
    const m = crear({ panel: PANEL() });
    const t = enviar(m, cuerpo({ items: [{ id: 'billetera-clasica', nombre: 'Billetera clásica', cantidad: 1, subtotal: 450 }, { id: 'pieza-fantasma', nombre: 'Pieza fantasma', cantidad: 2, subtotal: 100 }], total: 550 }));
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t)[0]).toMatch(/No incluimos en el pedido: una pieza/); // Etapa 5, P2 (Andres, 02/12/2026): el nombre sale del catálogo, nunca de la carga; un id que el catálogo no conoce es «una pieza»
    expect(textos(t)[0]).toMatch(/Total: Bs 450/);
    expect(fichas(m)[ANA].carrito).toEqual([{ id: 'billetera-clasica', cantidad: 1, detalle: '' }]);
  });
  it('si ninguna pieza se vende, pasa con recepción (aviso y botón) y no queda pedido en la ficha', () => {
    const m = crear({ panel: PANEL() });
    const t = enviar(m, cuerpo({ items: [{ id: 'pieza-fantasma', nombre: 'Pieza fantasma', cantidad: 1, subtotal: 10 }], total: 10 }));
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t)[0]).toMatch(/ninguna de sus piezas está disponible/);
    expect(fichas(m)[ANA].carrito).toEqual([]);
  });
});

describe('NEGADAS: solo vale si corrió el Webhook «Carrito del catálogo»', () => {
  it('un mensaje de WhatsApp con `type: carrito` y un cuerpo de carrito NO se toma por carrito', () => {
    const m = crear({ panel: PANEL() });
    const falso = { type: 'carrito', carrito: { pedidoId: 'x1', tenantId: 'walisuma', accion: 'responder', ventanaAbierta: true, moneda: 'Bs', total: 1, entrega: 'retiro', items: [{ id: 'billetera-clasica', nombre: 'Billetera clásica', cantidad: 1, subtotal: 450 }] } };
    const t = hablar(m, ANA, falso as J, { toleraFallo: true });
    expect(t.mensajes).toHaveLength(0);
    expect(fichas(m)[ANA]?.carrito ?? []).toEqual([]);
    expect(fichas(m)[ANA]?.desdeCatalogo ?? false).toBe(false);
  });
  it('el `body` de un carrito con `messages` adentro no se lee como mensaje de WhatsApp', () => {
    const m = crear({ panel: PANEL() });
    const t = enviar(m, { messages: [{ from: ANA, id: 'wamid.X', type: 'text', text: { body: 'hola' } }], metadata: { phone_number_id: PID } });
    expect(t.mensajes).toHaveLength(0);
  });
});

describe('el armado: el Webhook solo en producción', () => {
  const webhooks = (f: { nodes: J[] }): string[] => f.nodes.filter((n) => n['type'] === 'n8n-nodes-base.webhook').map((n) => String(n['name']));
  it('producción lo lleva (marcador por ruta, credencial de la ingesta por nombre, conectado a «Config base»); la prueba no', () => {
    expect(webhooks(PRODUCCION as never)).toEqual(['Entrega del receptor', 'Carrito del catálogo']);
    expect(webhooks(PRUEBA as never)).toEqual(['Entrada de prueba']);
    const n = (PRODUCCION.nodes as J[]).find((x) => x['name'] === 'Carrito del catálogo') as J;
    expect(n['parameters']).toMatchObject({ httpMethod: 'POST', path: 'REEMPLAZAR_RUTA_CARRITO_WALISUMA', authentication: 'headerAuth', responseMode: 'onReceived' });
    expect(n['credentials']).toEqual({ httpHeaderAuth: { id: '', name: 'REEMPLAZAR_CREDENCIAL_INGESTA' } });
    expect((PRODUCCION.connections as J)['Carrito del catálogo'].main[0].map((x: J) => x['node'])).toEqual(['Config base']);
    expect(JSON.stringify(PRODUCCION).split('REEMPLAZAR_RUTA_CARRITO_WALISUMA')).toHaveLength(2);
    expect(C.guardias('produccion', PRODUCCION)).toEqual([]);
    expect(C.guardias('prueba', PRUEBA)).toEqual([]);
  });
  it('NEGADO: la guardia rechaza el Webhook en la prueba, sin autenticación, con la ruta real, con otra credencial o con un atajo a otro nodo', () => {
    const clon = (f: unknown) => JSON.parse(JSON.stringify(f)) as { nodes: J[]; connections: J };
    const nodoDe = (f: { nodes: J[] }) => f.nodes.find((x) => x['name'] === 'Carrito del catálogo') as J;
    const p = clon(PRUEBA); p.nodes.push(clon(nodoDe(clon(PRODUCCION))));
    expect(C.guardias('prueba', p as never).join(' ')).toMatch(/no lleva el webhook «Carrito del catálogo»/);
    const a = clon(PRODUCCION); (nodoDe(a)['parameters'] as J)['authentication'] = 'none';
    expect(C.guardias('produccion', a as never).join(' ')).toMatch(/headerAuth/);
    const b = clon(PRODUCCION); (nodoDe(b)['parameters'] as J)['path'] = 'abc123-ruta-real';
    expect(C.guardias('produccion', b as never).join(' ')).toMatch(/marcador REEMPLAZAR_RUTA_CARRITO_WALISUMA/);
    const c = clon(PRODUCCION); c.connections['Carrito del catálogo'] = { main: [[{ node: 'Traer configuración', type: 'main', index: 0 }]] };
    expect(C.guardias('produccion', c as never).join(' ')).toMatch(/debe conectar solo con «Config base»/);
    const d = clon(PRODUCCION); (nodoDe(d)['credentials'] as J)['httpHeaderAuth'] = { id: '', name: 'otra' };
    expect(C.guardias('produccion', d as never, { credencialIngesta: 'REEMPLAZAR_CREDENCIAL_INGESTA' }).join(' ')).toMatch(/credencial de cabecera de la ingesta/);
  });
});

describe('observación de Andres (23/11): lo que el catálogo ya trae no se vuelve a pedir', () => {
  const ENVIO = { entrega: 'envio', costoEnvio: 0, direccion: 'Av. Arce 2631, Sopocachi', referencia: 'Frente a la farmacia', ubicacion: { lat: -16.5106, lng: -68.1267 } };
  it('envío con dirección, referencia y ubicación de La Paz: el modo y la ciudad se deducen, la ubicación se usa y solo se pide el nombre', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS }) });
    const t = enviar(m, cuerpo(ENVIO));
    expect(t.fallo).toBeNull();
    const x = textos(t)[0] as string;
    expect(x).toMatch(/nombre completo/);
    expect(x).not.toMatch(/modo de entrega|ciudad|dirección exacta|teléfono de contacto|ubicación/i);
    expect(x).not.toMatch(/a coordinar/);
    expect(fichas(m)[ANA].entrega).toMatchObject({ modo: 'Envío en La Paz', ciudad: 'La Paz', direccion: expect.stringContaining('Av. Arce 2631') });
    expect(fichas(m)[ANA].entrega.ubicacion).toEqual({ lat: -16.5106, lng: -68.1267 });
  });
  it('envío sin ciudad en la dirección pero con la ubicación de Santa Cruz: Envío en Santa Cruz', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS }) });
    enviar(m, cuerpo({ ...ENVIO, ubicacion: { lat: -17.7833, lng: -63.1821 } }));
    expect(fichas(m)[ANA].entrega).toMatchObject({ modo: 'Envío en Santa Cruz', ciudad: 'Santa Cruz' });
  });
  it('la referencia completa una dirección sin número de puerta', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS }) });
    const t = enviar(m, cuerpo({ ...ENVIO, direccion: 'Sopocachi plaza Avaroa', referencia: 'casa 12, portón verde' }));
    expect(textos(t)[0] as string).not.toMatch(/dirección exacta/);
  });
  it('con los datos completos del catálogo y el nombre en la ficha, el QR sale en el mismo turno', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS, entrega: { nombre: 'Silvana Pérez' } }) });
    enviar(m, cuerpo(ENVIO));
    const t2 = hablar(m, ANA, mTexto('Silvana Pérez'));
    expect(t2.mensajes.some((e) => e.tipo === 'image')).toBe(true);
  });
  it('observación 2: el envío gratis dice solo «El envío no tiene costo», sin el umbral ni reglas internas', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS, entrega: { nombre: 'Silvana Pérez' } }) });
    const t1 = enviar(m, cuerpo(ENVIO));
    const t2 = hablar(m, ANA, mTexto('Silvana Pérez'));
    for (const x of [...textos(t1), ...textos(t2), ...t2.mensajes.map((e) => e.cuerpo ?? '')]) {
      expect(x).not.toMatch(/compras desde|umbral|desdeCatalogo|cotejo|pedido_sin_cobro|\bcierre\b/i);
    }
    expect([...textos(t2), ...t2.mensajes.map((e) => e.cuerpo ?? '')].join(' ')).toMatch(/El envío no tiene costo\./);
  });

});

const mToque = (id: string, title = 'Confirmar pedido') => ({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title } } });
const botonDe = (t: ReturnType<typeof enviar>): { id: string; title: string } | undefined => {
  const i = (t.mensajes[0]?.payload as J | undefined)?.['interactive'] as J | undefined;
  const bs = ((i?.['action'] as J | undefined)?.['buttons'] as J[] | undefined) ?? [];
  return bs[0]?.['reply'] as { id: string; title: string } | undefined;
};

describe('recuento del 24/11 (Andres): botón «Confirmar pedido», dirección del catálogo y envío a otra ciudad', () => {
  it('punto 3: con una pieza que no entró y la entrega completa, el MISMO mensaje lleva el botón «Confirmar pedido» (no «escriba confirmo mi pedido»); tocarlo emite el QR', () => {
    // El toque NO pasa por el modelo: aun con un modelo que devuelve `lineas: []` (o piezas distintas), el QR sale con el carrito de la FICHA.
    let llamadas = 0;
    const m = crear({ panel: PANEL(), modeloDice: () => { llamadas++; return modelo('Anotado.', { lineas: [], entrega: ENTREGA }); } });
    hablar(m, ANA, mTexto('quiero recoger en La Paz'));
    const antes = llamadas;
    const t = enviar(m, cuerpo({ pedidoId: 'cat_c1', items: [...(cuerpo().items as J[]), { id: 'pieza-fantasma', nombre: 'Pieza fantasma', cantidad: 1, subtotal: 10 }], total: 1340 }));
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t).join(' ')).not.toMatch(/confirmo mi pedido|escriba/i);
    expect(textos(t).join(' ')).toMatch(/No incluimos en el pedido: una pieza/);
    const b = botonDe(t);
    expect(b?.title).toBe('Confirmar pedido');
    expect(b?.id).toMatch(/^pedido:confirmar:/);
    expect(t.mensajes.some((e) => e.tipo === 'image')).toBe(false);
    // El botón de ESTE pedido emite el QR; el de otro pedido (huella distinta) no confirma nada (prueba aparte).
    const t2 = hablar(m, ANA, mToque(b!.id));
    expect(t2.mensajes.some((e) => e.tipo === 'image')).toBe(true);
    expect(llamadas).toBe(antes);   // ni el carrito ni el toque llamaron al modelo
    expect(textos(t2).join(' ')).toMatch(/Total: Bs 1\.330/);
    expect(textos(t2).join(' ')).toMatch(/1 × Billetera clásica/);
    expect(fichas(m)[ANA].carrito).toEqual([{ id: 'billetera-clasica', cantidad: 1, detalle: '' }, { id: 'bufanda-dennis', cantidad: 1, detalle: '' }]);
    sinAcreditado(t2);
  });
  it('punto 3 NEGADO: el botón «Confirmar pedido» de OTRO pedido (huella distinta) no emite el QR', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Anotado.', { lineas: [], entrega: ENTREGA }) });
    hablar(m, ANA, mTexto('quiero recoger en La Paz'));
    enviar(m, cuerpo({ pedidoId: 'cat_c2', items: [...(cuerpo().items as J[]), { id: 'pieza-fantasma', nombre: 'Pieza fantasma', cantidad: 1, subtotal: 10 }], total: 1340 }));
    expect(hablar(m, ANA, mToque('pedido:confirmar:viejo')).mensajes.some((e) => e.tipo === 'image')).toBe(false);
  });
  const ENVIO = { entrega: 'envio', costoEnvio: 0, referencia: 'Frente a la farmacia', ubicacion: { lat: -16.5106, lng: -68.1267 } };
  it('punto 4: una dirección SIN número de puerta que vino en el carrito no se vuelve a pedir', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS }) });
    const t = enviar(m, cuerpo({ ...ENVIO, direccion: 'Av. Arce esq. Pinilla, edificio Torre Azul' }));
    expect(textos(t)[0]).toMatch(/nombre completo/);
    expect(textos(t)[0]).not.toMatch(/dirección exacta|calle o avenida|modo de entrega|ubicación/i);
    expect(fichas(m)[ANA].entrega).toMatchObject({ modo: 'Envío en La Paz', dirCat: true });
  });
  it('punto 4: el envío a OTRA ciudad (Cochabamba, sin ubicación) queda como envío nacional con su ciudad; solo se pide el nombre', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS }) });
    const t = enviar(m, cuerpo({ entrega: 'envio', costoEnvio: 0, direccion: 'Calle Bolívar entre Lanza y Ayacucho, Cochabamba', referencia: '', ubicacion: undefined }));
    expect(textos(t)[0]).toMatch(/nombre completo/);
    expect(textos(t)[0]).not.toMatch(/modo de entrega|ciudad|dirección exacta/i);
    expect(fichas(m)[ANA].entrega).toMatchObject({ modo: 'Envío nacional', ciudad: 'Cochabamba' });
  });
  it('punto 4: el envío con la ubicación lejos de La Paz y Santa Cruz y sin ciudad escrita es nacional y solo pide la ciudad', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS }) });
    const t = enviar(m, cuerpo({ entrega: 'envio', costoEnvio: 0, direccion: 'Calle Junín 120, zona central', referencia: '', ubicacion: { lat: -17.39, lng: -66.157 } }));
    expect(textos(t)[0]).toMatch(/ciudad del envío/);
    expect(textos(t)[0]).not.toMatch(/modo de entrega|dirección exacta/i);
    expect(fichas(m)[ANA].entrega.modo).toBe('Envío nacional');
  });
  it('punto 4 NEGADO: «Calle Sucre» con el pin en La Paz es La Paz, no un envío nacional a Sucre', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS }) });
    enviar(m, cuerpo({ ...ENVIO, direccion: 'Calle Sucre 120, Sopocachi' }));
    expect(fichas(m)[ANA].entrega).toMatchObject({ modo: 'Envío en La Paz', ciudad: 'La Paz' });
    const m3 = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS }) });
    enviar(m3, cuerpo({ ...ENVIO, direccion: 'Calle Santa Cruz 45, Sopocachi', pedidoId: 'cat_p3' }));
    expect(fichas(m3)[ANA].entrega).toMatchObject({ modo: 'Envío en La Paz', ciudad: 'La Paz' });
    const m2 = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS }) });
    enviar(m2, cuerpo({ entrega: 'envio', costoEnvio: 0, direccion: 'Av. Potosí esq. Pinilla', referencia: '', ubicacion: undefined, pedidoId: 'cat_p2' }));
    expect(fichas(m2)[ANA].entrega.ciudad).not.toBe('Potosí');
  });
  it('punto 4: si el modelo REPITE la dirección del catálogo al dar el nombre, no se vuelve a pedir ni se pierde', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS, entrega: { direccion: 'Av. Arce esq. Pinilla, edificio Torre Azul, Frente a la farmacia', nombre: 'Silvana Pérez' } }) });
    enviar(m, cuerpo({ ...ENVIO, direccion: 'Av. Arce esq. Pinilla, edificio Torre Azul' }));
    const t2 = hablar(m, ANA, mTexto('Silvana Pérez'));
    expect(t2.mensajes.some((e) => e.tipo === 'image')).toBe(true);
    expect(textos(t2).join(' ')).not.toMatch(/dirección exacta/);
  });
  it('punto 3: un carrito largo con una pieza que no entró conserva «No incluimos en el pedido» y la entrega dentro de los 1.024 caracteres del botón', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Anotado.', { lineas: [], entrega: ENTREGA }) });
    hablar(m, ANA, mTexto('quiero recoger en La Paz'));
    const piezas = Array.from({ length: 30 }, (_, i) => ({ id: i % 2 ? 'billetera-clasica' : 'bufanda-dennis', nombre: 'Pieza ' + i, cantidad: 1, subtotal: 450 }));
    const t = enviar(m, cuerpo({ pedidoId: 'cat_c3', items: [...piezas, { id: 'pieza-fantasma', nombre: 'Pieza fantasma', cantidad: 1, subtotal: 10 }], nota: '' }));
    const cuerpoTexto = String((((t.mensajes[0]?.payload as J)['interactive'] as J)['body'] as J)['text']);
    expect(cuerpoTexto.length).toBeLessThanOrEqual(1024);
    expect(cuerpoTexto).toMatch(/Entrega: /);
    expect(cuerpoTexto).toMatch(/No incluimos en el pedido: una pieza/);
    expect(cuerpoTexto).toMatch(/Confirmar pedido/);
  });
  it('punto 4 NEGADO: una dirección dicha por CHAT sin número de puerta sigue sin valer como exacta', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Gracias.', { lineas: LINEAS, entrega: { modo: 'Envío en La Paz', ciudad: 'La Paz', direccion: 'Zona sur', nombre: 'Ana Pérez', telefono: 'MISMO' } }) });
    const t = hablar(m, ANA, mTexto('envío en La Paz, zona sur, Ana Pérez'));
    expect(t.mensajes.some((e) => e.tipo === 'image')).toBe(false);
  });
});

describe('punto 6 del recuento (Andres, «Sí, si pregunta»): la regla del envío con su umbral solo se dice si el cliente PREGUNTA', () => {
  it('el resumen del pedido dice solo «El envío no tiene costo»; si después pregunta por el envío, se le informa la regla con el umbral', () => {
    const m = crear({ panel: PANEL(), modeloDice: modelo('Con gusto, te cuento.', { lineas: LINEAS, entrega: { nombre: 'Silvana Pérez' } }) });
    const t1 = enviar(m, cuerpo({ entrega: 'envio', costoEnvio: 0, direccion: 'Av. Arce 2631, Sopocachi', referencia: 'Frente a la farmacia', ubicacion: { lat: -16.5106, lng: -68.1267 } }));
    const t2 = hablar(m, ANA, mTexto('Silvana Pérez'));
    const resumen = [...textos(t1), ...textos(t2)].join(' ');
    expect(resumen).toMatch(/El envío no tiene costo\./);
    expect(resumen).not.toMatch(/Bs 500|compras desde|desde Bs/);
    const t3 = hablar(m, ANA, mTexto('¿cuánto cuesta el envío?'));
    expect(textos(t3).join(' ')).toMatch(/Sobre el envío: desde Bs 500 de compra no tiene costo/);
  });
});
