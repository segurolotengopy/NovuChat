/**
 * EL DEMO B CUMPLE EL ESTÁNDAR DE VENTA: EL CABLEADO DEL CÓDIGO ANTES DEL AGENTE, PROBADO CON EL n8n DE MENTIRA (28/11/2026).
 *
 * Corre el JSON VERSIONADO (106 nodos: 105 con la entrada del receptor + el «Menú por código», B2 29/11/2026) con el código y las condiciones reales; la red (panel, modelo, Meta, enlace del catálogo) son dobles. Se prueba el INJERTO:
 * dónde cuelgan «Catálogo por código» y «¿Responde el código?», que el agente NO corra cuando responde el código, el ORDEN de los dos mensajes (la lista y después el
 * botón «Ver catálogo», una sola vez por conversación), que un pedido o cobro en curso va al agente, que un toque viejo nunca llega al agente, y los límites declarados.
 * Se escribe NEGANDO: cada caso que NO debe responder el código tiene su prueba. Teléfonos ficticios.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { codigoDe, ejecutar, expresion, leerFlujo, nodo, type Flujo, type J } from './lib/flujo.ts';
import { crearDemoB, enlaceOk, panelSimulado, texto, toqueBoton, toqueFila, URL_CATALOGO } from './lib/demo-b-mundo.ts';
import { RAIZ_REPO } from './core/fuente-vm';
import { join } from 'node:path';

const f = leerFlujo('clientes/demo-b/demo-b-venta-cobro.json');
const ANTES_F = JSON.parse(readFileSync(new URL('./fixtures/demo-b-venta-cobro.main-congelado-2026-11-28.json', import.meta.url), 'utf8')) as Flujo; // el Demo B de main al 28/11/2026
const y = (n: string) => nodo(f, n).position?.[1] ?? Number.NaN;
const destinos = (n: string, salida = 0): string[] => (f.connections[n]?.['main']?.[salida] ?? []).map((e) => e.node);
const leido = (r: { llamadas: { ingesta: J[] } }): string[] => r.llamadas.ingesta.filter((x) => x['direccion'] === 'saliente').map((x) => String(x['texto']));
const tipos = (r: { mensajes: { payload: J }[] }): string[] => r.mensajes.map((m) => String(m.payload['interactive']?.['type'] ?? m.payload['type']));

describe('(1) El cableado: +2 nodos (97 → 99), entre «¿Trae un medio?» y el agente', () => {
  it('99 nodos y los dos nuevos con id corto (106 desde la entrada del receptor y el «Menú por código», 29/11/2026)', () => {
    expect(f.nodes.length).toBe(106); // 99 − 1 (el WhatsApp Trigger) + 6 (la entrada del receptor) + 1 (el adaptador «Evento del receptor») + 1 «Menú por código» (B2; 29/11/2026)
    for (const n of ['Catálogo por código', '¿Responde el código?']) expect(nodo(f, n).id, n).toMatch(/^[a-z][a-z0-9-]{2,30}$/);
    expect(nodo(f, 'Catálogo por código').type).toBe('n8n-nodes-base.code');
    expect(nodo(f, '¿Responde el código?').type).toBe('n8n-nodes-base.if');
  });

  it('«¿Trae un medio?» (sin medio) → «Catálogo por código» → «¿Responde el código?»; verdadero → enlace y memoria; falso → agente', () => {
    expect(destinos('¿Trae un medio?', 0)).toEqual(['Obtener URL del medio (general)']);
    expect(destinos('¿Trae un medio?', 1)).toEqual(['Catálogo por código']);
    expect(destinos('Catálogo por código')).toEqual(['¿Responde el código?']);
    // + «¿Transferir al dueño?» (B2, 29/11/2026): el aviso del «Menú por código». Sin menú nadie antes del agente marca `avisarDueno` y su salida falsa está vacía.
    expect(destinos('¿Responde el código?', 0)).toEqual(['Pedir enlace del catálogo', 'Recordar pedido', '¿Transferir al dueño?']);
    expect(destinos('¿Responde el código?', 1)).toEqual(['AI Agent NovuChat']);
  });

  it('el agente solo se alcanza desde la salida falsa de «¿Responde el código?» (y los medios ya convertidos en texto)', () => {
    const entradas = Object.entries(f.connections).filter(([, c]) => (c['main'] ?? []).some((s) => s.some((e) => e.node === 'AI Agent NovuChat'))).map(([n]) => n);
    expect(entradas.sort()).toEqual(['Medio no aceptado', 'Preparar imagen', 'Preparar transcripción', '¿Responde el código?'].sort());
  });

  it('el orden de las ramas es el del lienzo: el enlace (y el envío) antes que «Recordar pedido»', () => {
    expect(f.settings?.['executionOrder']).toBe('v1');
    expect(y('Pedir enlace del catálogo')).toBeLessThan(y('Recordar pedido'));
  });

  it('el manifiesto incluye `parrafos.js` ANTES de «Procesar respuesta» y de «Mensaje a enviar», y las piezas del catálogo en el orden pedido', () => {
    const m = JSON.parse(readFileSync(join(RAIZ_REPO, 'Flujos/manifiestos/clientes/demo-b/demo-b-venta-cobro.json'), 'utf8')) as { codigo: Record<string, string | string[] | { archivo: string[] }> };
    const lista = (n: string): string[] => { const v = m.codigo[n]; return Array.isArray(v) ? v : typeof v === 'object' && v ? v.archivo : [String(v)]; };
    expect(lista('Procesar respuesta')).toEqual(['core/texto/parrafos.js', 'core/texto/negativa-sin-respaldo.js', 'core/venta/procesar-respuesta.js']);
    expect(lista('Mensaje a enviar')).toEqual(['core/texto/parrafos.js', 'core/mensaje-a-enviar-venta.js']);
    expect(lista('Catálogo por código')).toEqual(['core/sin-agente/mensajes.js', 'modulos/productos/lista-de-catalogo.js', 'core/texto/parrafos.js',
      'modulos/productos/intencion-de-catalogo.js', 'modulos/productos/catalogo-antes-del-agente.js']);
    expect(lista('Enlace del catálogo')).toEqual(['core/sin-agente/mensajes.js', 'modulos/productos/lista-de-catalogo.js', 'core/texto/parrafos.js',
      'modulos/productos/intencion-de-catalogo.js', 'modulos/catalogo-web/boton-del-catalogo.js', 'modulos/catalogo-web/enlace-del-catalogo.js']);
  });

  it('«Responder con botón» manda de uno en uno (batching 1 de 1) para que la lista salga antes que el botón', () => {
    expect((nodo(f, 'Responder con botón').parameters['options'] as J)['batching']).toEqual({ batch: { batchSize: 1, batchInterval: 1500 } });
  });

  it('la clave de sesión de «Memoria del carrito» sirve en los DOS caminos (el carrito y el código) y es siempre el teléfono', () => {
    const clave = String(nodo(f, 'Memoria del carrito').parameters['sessionKey']);
    expect(expresion(clave, {}, { 'Mensaje del carrito': [{ from: '59100000011' }] })).toBe('59100000011');
    expect(expresion(clave, {}, { 'Catálogo por código': [{ from: '59100000012' }] })).toBe('59100000012');
  });

  it('«Mensaje a enviar» sin «Catálogo por código» (el carrito del catálogo) sale como siempre: un item, sin lista ni botón', () => {
    const s = ejecutar(codigoDe(f, 'Mensaje a enviar'), [{ from: '59100000011', respuesta: 'Tu pedido está listo. ¿Algo más?', phoneNumberId: '1', numeroDueno: '' }], {});
    expect(s).toHaveLength(1);
    expect(s[0]!['conBoton']).toBe(false);
    expect(s[0]!['textoParaTexto']).toBe('Tu pedido está listo.\n\n¿Algo más?');
  });
});

describe('(2) Responde el código: el agente NO corre, y se paga lo mismo (un mensaje)', () => {
  it('(a) el saludo: DOS mensajes, en este orden: el saludo con botón «Ver productos» y después el botón «Ver catálogo» (cta_url con la URL exacta); sin agente y con memoria', () => {
    const w = crearDemoB(f);
    const r = w.mundo.turno(texto('Hola'));
    expect(r.fallo).toBeNull();
    expect(w.agente).toHaveLength(0);
    expect(r.ejecutados.has('AI Agent NovuChat')).toBe(false);
    expect(r.mensajes).toHaveLength(2);
    expect(tipos(r)).toEqual(['button', 'cta_url']);
    expect(leido(r)[0]).toMatch(/asistente virtual con IA/);
    expect(leido(r)[0]).not.toContain('http'); // el enlace ya no va pegado en el texto del saludo
    expect((r.mensajes[1]!.payload['interactive'] as J)['action']['parameters']['url']).toBe(URL_CATALOGO);
    expect(w.memoria).toHaveLength(1);
    expect(w.memoria[0]!.cliente).toBe('Hola');
    expect(w.memoria[0]!.asistente).toMatch(/asistente virtual con IA/);
  });

  it('(b) después del saludo NINGÚN mensaje lleva el botón: ni la lista, ni «Ver más», ni el toque, ni un «no figura» posterior, ni otro «hola»', () => {
    const w = crearDemoB(f);
    expect(tipos(w.mundo.turno(texto('Hola')))).toEqual(['button', 'cta_url']);
    const sigue = [texto('qué tienen'), toqueBoton('ver:productos', 'Ver productos'), toqueFila('mas:cats:9', 'Ver más'), toqueFila('pro:h1', 'Hamburguesa doble'), texto('quiero ver si tienen pizzas'), texto('bebidas'), texto('Hola')];
    for (const m of sigue) {
      const r = w.mundo.turno(m);
      expect(r.mensajes, JSON.stringify(m['messages'])).toHaveLength(1);
      expect(JSON.stringify(r.mensajes.map((x) => x.payload))).not.toContain('cta_url');
      expect(JSON.stringify(r.mensajes.map((x) => x.payload))).not.toContain('http');
    }
    expect(w.agente).toHaveLength(0);
  });

  it('(e) con transferencia el saludo no cambia: sigue «Escribir a recepción» (ver más abajo), y el saludo sin enlace sale SOLO, sin botón ni http', () => {
    const w = crearDemoB(f, { enlace: () => ({ statusCode: 409, body: { error: 'catalogo web apagado' } }) });
    const r = w.mundo.turno(texto('Hola'));
    expect(tipos(r)).toEqual(['button']);
    expect(JSON.stringify(r.mensajes.map((m) => m.payload))).not.toContain('http');
  });

  it('el listado: lista tocable y, la primera vez, el botón «Ver catálogo» aparte, EN ESE ORDEN; la segunda lista sale sola', () => {
    const w = crearDemoB(f);
    const a = w.mundo.turno(texto('qué tienen'));
    expect(w.agente).toHaveLength(0);
    expect(tipos(a)).toEqual(['list', 'cta_url']);
    expect(a.mensajes.map((m) => m.nodo)).toEqual(['Responder con botón', 'Responder con botón']);
    expect(leido(a)[1]).toBe('Mira todo el catálogo con fotos y precios.');
    expect((a.mensajes[1]!.payload['interactive'] as J)['action']['parameters']['url']).toBe(URL_CATALOGO);
    // El reporte del saliente respeta el orden: lo que salió primero se reporta primero.
    expect(leido(a)[0]).toMatch(/categorías/);
    const b = w.mundo.turno(texto('qué tienen'));
    expect(tipos(b)).toEqual(['list']);
    expect(w.memoria).toHaveLength(2);
  });

  it('una categoría nombrada: lista de esa categoría; una que no figura: «no figura» con las categorías, sin llamar al modelo', () => {
    const w = crearDemoB(f);
    expect(leido(w.mundo.turno(texto('bebidas')))[0]).toMatch(/Bebidas/);
    const r = w.mundo.turno(texto('quiero ver si tienen pizzas'));
    expect(leido(r)[0]).toMatch(/Sobre "pizzas", esto es lo que ofrecemos/);
    expect(w.agente).toHaveLength(0);
  });

  it('el toque de una fila vigente responde el detalle SIN agente; un toque VIEJO recibe «Esa opción ya no está vigente» y tampoco llega al agente', () => {
    const w = crearDemoB(f);
    const ok = w.mundo.turno(toqueFila('pro:h1', 'Hamburguesa doble'));
    expect(leido(ok)[0]).toBe('Hamburguesa doble: Bs 35.\n\n¿Cuántas unidades quieres?');
    for (const viejo of ['pro:no-existe', 'mas:cats:9']) {
      const r = w.mundo.turno(toqueFila(viejo, 'Opción vieja'));
      expect(leido(r)[0], viejo).toMatch(/^Esa opción ya no está vigente\./);
    }
    expect(w.agente).toHaveLength(0);
    expect(w.memoria).toHaveLength(3);
  });

  it('el toque del botón del saludo abre el listado sin agente', () => {
    const w = crearDemoB(f);
    const r = w.mundo.turno(toqueBoton('ver:productos', 'Ver productos'));
    expect(w.agente).toHaveLength(0);
    expect(tipos(r)[0]).toBe('list');
  });
});

describe('(3) Va al agente: lo que NO es una consulta de catálogo, y todo lo que tiene un pedido o un cobro en curso', () => {
  const alAgente = (cuando: string, panel?: () => J): { agente: number; porCodigo: unknown } => {
    const w = crearDemoB(f, { modelo: () => 'Va al agente.', ...(panel ? { panel } : {}) });
    const r = w.mundo.turno(texto(cuando));
    return { agente: w.agente.length, porCodigo: r.salidas['Catálogo por código']?.[0]?.[0]?.['porCodigo'] };
  };

  it('CON PEDIDO EN CURSO (cobro pendiente en el panel: `cobroPendiente`) la consulta va al agente aunque pida el listado', () => {
    const w = crearDemoB(f, { panel: () => panelSimulado({}, { pendiente: true, monto: 35 }), modelo: () => 'Va al agente.' });
    const r = w.mundo.turno(texto('qué tienen'));
    // El dato llega al nodo con el nombre que lee el módulo: lo emite «Config del negocio» y viaja por el item.
    expect(r.salidas['Catálogo por código']?.[0]?.[0]?.['cobroPendiente']).toBe('si');
    expect(r.salidas['Catálogo por código']?.[0]?.[0]?.['porCodigo']).toBe(false);
    expect(w.agente).toHaveLength(1);
    // Y el mismo mensaje SIN cobro pendiente lo contesta el código.
    expect(alAgente('qué tienen')).toEqual({ agente: 0, porCodigo: true });
  });

  it('un pedido de una pieza, «pagar», «eso es todo», «no hay problema» y «quiero 2 billeteras» no van por código', () => {
    for (const t of ['quiero la hamburguesa doble', 'pagar', 'eso es todo', 'no hay problema', 'quiero 2 hamburguesas', 'gracias']) {
      expect(alAgente(t), t).toEqual({ agente: 1, porCodigo: false });
    }
  });

  it('con más de una moneda no hay lista (va al agente); con el catálogo vacío tampoco', () => {
    const dosMonedas = (): J => { const p = panelSimulado(); (p['body'] as J)['catalogo'][2]['moneda'] = 'USD'; return p; };
    expect(alAgente('qué tienen', dosMonedas)).toEqual({ agente: 1, porCodigo: false });
    expect(alAgente('qué tienen', () => panelSimulado({ catalogo: [] }))).toEqual({ agente: 1, porCodigo: false });
  });

  it('un agotado no sale en la lista', () => {
    const w = crearDemoB(f, { panel: () => { const p = panelSimulado(); (p['body'] as J)['catalogo'][2]['agotado'] = true; return p; } });
    const r = w.mundo.turno(texto('qué tienen'));
    expect(JSON.stringify(r.mensajes[0]!.payload)).not.toMatch(/Gaseosa|Bebidas/);
  });

  it('un audio no pasa por «Catálogo por código»: se transcribe y entra al agente como texto', () => {
    const w = crearDemoB(f, { modelo: () => 'Anotado.', dobles: {
      'Obtener URL del medio (general)': () => ({ id: 'm', url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/m1', mime_type: 'audio/ogg', file_size: 1000 }),
      'Descargar medio': () => ({ descargado: true }),
      'Transcribir audio': () => ({ content: { parts: [{ text: 'qué tienen' }] } }),
    } });
    const r = w.mundo.turno({ messaging_product: 'whatsapp', metadata: { display_phone_number: '59100000001', phone_number_id: '1000000001' }, contacts: [{ profile: { name: 'Ana' }, wa_id: '59100000011' }],
      messages: [{ from: '59100000011', id: 'wamid.AUD', timestamp: '1', type: 'audio', audio: { id: 'media-aud', mime_type: 'audio/ogg; codecs=opus', voice: true } }] });
    expect(r.ejecutados.has('Catálogo por código')).toBe(false);
    expect(w.agente).toHaveLength(1);
  });
});

describe('(4) El agente y el código CONVIVEN: [ENVIAR_CATALOGO], la red de «no tenemos», sin enlace y con transferencia', () => {
  it('[ENVIAR_CATALOGO] del agente: UN mensaje con el botón dentro y la URL FUERA del texto (0 mensajes más)', () => {
    const w = crearDemoB(f, { modelo: () => 'Mira nuestro catálogo. [ENVIAR_CATALOGO]' });
    const r = w.mundo.turno(texto('algo para regalar'));
    expect(r.mensajes).toHaveLength(1);
    expect(tipos(r)).toEqual(['cta_url']);
    expect(leido(r)[0]).not.toContain('http');
    expect((r.mensajes[0]!.payload['interactive'] as J)['action']['parameters']['url']).toBe(URL_CATALOGO);
  });

  /** El MISMO guion en el Demo B de ANTES (copia congelada de main) y en el de AHORA, con el mismo modelo simulado; devuelve lo que el cliente leyó en cada turno. */
  const guion = (flujo: Flujo, turnos: [string, string][], panel?: () => J) => {
    const w = crearDemoB(flujo, panel ? { panel } : {});
    return turnos.map(([cliente, agente]) => {
      w.cambiarModelo(() => agente);
      const r = w.mundo.turno(texto(cliente));
      return { leido: leido(r).map((s) => s.replace(/\s*\n\n\s*/g, ' ')), interactivos: r.mensajes.filter((m) => m.payload['interactive'] !== undefined).length, agenteCorrio: r.ejecutados.has('AI Agent NovuChat') };
    });
  };
  const PEDIDO: [string, string] = ['quiero la hamburguesa doble', 'Anotado: 1 Hamburguesa doble. ¿Delivery o recoger?'];
  const igualQueMain = (turnos: [string, string][], panel?: () => J) => {
    const antes = guion(ANTES_F, turnos, panel);
    const ahora = guion(f, turnos, panel);
    expect(ahora.map((x) => x.leido)).toEqual(antes.map((x) => x.leido));
    expect(ahora.every((x) => x.interactivos === 0 && x.agenteCorrio)).toBe(true); // el texto del agente solo: sin lista ni botón pegados
  };

  it('PARIDAD: un texto del agente con una negación sale IGUAL que en main (sin lista ni botón), también las frases de la compuerta (R1)', () => {
    igualQueMain([PEDIDO, ['cuánto es el envío', 'No hay costo de envío en la zona central. ¿Confirmas el pedido?'],
      ['y la gaseosa', 'La gaseosa no está incluida, va aparte. ¿Confirmas el pedido?'], ['y las papas', 'No hay recargo por las papas fritas. ¿Confirmas el pedido?'],
      ['quiero hablar con el dueño', 'El dueño no está disponible ahora.'], ['tienen sucursal en Cochabamba', 'No tenemos sucursal en Cochabamba.'],
      ['dame un minuto', 'No encuentro eso en nuestro catálogo.'], ['dame un minuto', 'No tenemos hamburguesas dobles hoy.']]);
  });
  it('(i) F1: «quiero la hamburguesa doble» → «cuánto es el envío» → «No hay costo de envío…»: igual que main', () => {
    igualQueMain([PEDIDO, ['cuánto es el envío', 'No hay costo de envío en la zona central. ¿Confirmas el pedido?']]);
  });
  it('(ii) F1: «No tenemos pago con tarjeta» igual que main, también con QR PENDIENTE', () => {
    igualQueMain([['aceptan tarjeta', 'No tenemos pago con tarjeta: el cobro es por QR. ¿Confirmas el pedido?']]);
    igualQueMain([['aceptan tarjeta', 'No tenemos pago con tarjeta: el cobro es por QR. ¿Confirmas el pedido?'], ['quiero gorras', 'No tenemos gorras.']], () => panelSimulado({}, { pendiente: true, monto: 35 }));
  });
  it('(iii) F1: «Hola» → envío → tarjeta → «no tenemos gorras» = 1 solo cta_url (el del saludo); lo demás sale con el texto del agente', () => {
    const w = crearDemoB(f);
    const todos = [w.mundo.turno(texto('Hola')).mensajes];
    for (const [c, a] of [['cuánto es el envío', 'No hay costo de envío. ¿Confirmas?'], ['aceptan tarjeta', 'No tenemos pago con tarjeta. ¿Confirmas?'], ['quiero gorras', 'No tenemos gorras por ahora.']] as const) {
      w.cambiarModelo(() => a);
      const r = w.mundo.turno(texto(c));
      expect(leido(r)[0]).toBe(a.replace(/\. ¿/, '.\n\n¿'));
      todos.push(r.mensajes);
    }
    expect(todos.flat().filter((m) => (m.payload['interactive'] as J | undefined)?.['type'] === 'cta_url')).toHaveLength(1);
  });
  it('[ENVIAR_CATALOGO] del agente sigue funcionando como en main: el agente lo marca y sale el enlace en un solo mensaje', () => {
    const w = crearDemoB(f, { modelo: () => 'Mira nuestro catálogo. [ENVIAR_CATALOGO]' });
    const r = w.mundo.turno(texto('algo para regalar'));
    expect(r.mensajes).toHaveLength(1);
    expect(r.salidas['Procesar respuesta']?.[0]?.[0]?.['pedirCatalogo']).toBe(true);
  });
  // R2 (29/11/2026): las preguntas por el negocio van al agente, como en main.
  for (const pregunta of ['hay descuento?', 'hay recargo?', 'tienen wifi?', 'hay estacionamiento?', 'tienen mesas?', 'hay mínimo de compra?']) {
    it(`R2: «${pregunta}» va al agente (porCodigo=false), a mitad de pedido y sin él`, () => {
      const w = crearDemoB(f, { modelo: () => 'Eso lo respondo yo.' });
      w.mundo.turno(texto('quiero la hamburguesa doble'));
      const r = w.mundo.turno(texto(pregunta));
      expect(r.salidas['Catálogo por código']?.[0]?.[0]?.['porCodigo']).toBe(false);
      expect(r.ejecutados.has('AI Agent NovuChat')).toBe(true);
      expect(JSON.stringify(r.mensajes.map((m) => m.payload))).not.toContain('lo que ofrecemos');
    });
  }

  it('sin enlace (el catálogo web apagado): la lista sale SIN botón y sin «http»; no se promete nada', () => {
    const w = crearDemoB(f, { enlace: () => ({ statusCode: 409, body: { error: 'catalogo web apagado' } }) });
    const r = w.mundo.turno(texto('qué tienen'));
    expect(tipos(r)).toEqual(['list']);
    expect(JSON.stringify(r.mensajes.map((m) => m.payload))).not.toContain('http');
    expect(leido(r).join('\n')).not.toMatch(/te aviso|te escribirán|te llamamos|lo consulto/i);
  });

  it('con transferencia sale «Escribir a recepción» (el botón del negocio), no el del catálogo', () => {
    const w = crearDemoB(f, { modelo: () => 'Te paso con una persona. [TRANSFERIR]' });
    const r = w.mundo.turno(texto('quiero hablar con alguien'));
    expect(r.mensajes).toHaveLength(1);
    expect((r.mensajes[0]!.payload['interactive'] as J)['action']['parameters']['display_text']).toBe('Escribir a recepción');
  });

  it('el botón «Ver catálogo» aparte sale UNA vez por conversación y por teléfono: otro teléfono lo recibe de nuevo', () => {
    const w = crearDemoB(f);
    expect(tipos(w.mundo.turno(texto('qué tienen')))).toEqual(['list', 'cta_url']);
    expect(tipos(w.mundo.turno(texto('catálogo')))).toEqual(['list']);
    const otro = w.mundo.turno({ ...texto('qué tienen'), messages: [{ ...(texto('qué tienen')['messages'] as J[])[0], from: '59100000012' }], contacts: [{ profile: { name: 'Beto' }, wa_id: '59100000012' }] });
    expect(tipos(otro)).toEqual(['list', 'cta_url']);
  });
});

describe('(5) Ráfagas: el código lee el texto agrupado y la ráfaga no se pierde', () => {
  /** El servidor de ráfagas de mentira: devuelve lo que el hilo trae visible a 2 s del mensaje consultado. */
  const servidor = (hilo: { idMeta: string; texto: string; ms: number }[]) => (l: { cuerpo?: J }): J => {
    const id = String((l.cuerpo?.['rafaga'] as J).idMeta);
    const yo = hilo.find((e) => e.idMeta === id);
    const visibles = hilo.filter((e) => yo && e.ms <= yo.ms + 2000);
    return { rafaga: { v: 1, fragmentos: yo ? visibles.map((e) => ({ idMeta: e.idMeta, tipo: 'text', texto: e.texto, ms: e.ms })) : [] } };
  };
  const conRafaga = (hilo: { idMeta: string; texto: string; ms: number }[]) =>
    crearDemoB(f, { panel: () => panelSimulado({ rafagaApagada: undefined }), dobles: { 'Consultar ráfaga': servidor(hilo) } });
  const mensaje = (idMeta: string, body: string): J => ({ ...texto(body), messages: [{ from: '59100000011', id: idMeta, timestamp: '1', type: 'text', text: { body } }] });

  it('un mensaje aislado con la ráfaga encendida se contesta por código, un mensaje', () => {
    const w = conRafaga([{ idMeta: 'wamid.A', texto: 'qué tienen', ms: 1000 }]);
    const r = w.mundo.turno(mensaje('wamid.A', 'qué tienen'));
    expect(r.fallo).toBeNull();
    expect(r.ejecutados.has('Agrupar ráfaga')).toBe(true);
    expect(w.agente).toHaveLength(0);
    expect(r.mensajes.length).toBeGreaterThanOrEqual(1);
  });

  it('dos textos seguidos: la primera calla y la segunda contesta UNA vez, leyendo el texto agrupado («textoDelTurno»)', () => {
    const w = conRafaga([{ idMeta: 'wamid.A', texto: 'quiero ver', ms: 1000 }, { idMeta: 'wamid.B', texto: 'el catálogo', ms: 1500 }]);
    const a = w.mundo.turno(mensaje('wamid.A', 'quiero ver'));
    const b = w.mundo.turno(mensaje('wamid.B', 'el catálogo'));
    expect(a.mensajes).toHaveLength(0);
    expect(b.salidas['Agrupar ráfaga']?.[0]?.[0]?.['textoDelTurno']).toContain('quiero ver');
    expect(w.agente).toHaveLength(0);
    expect(b.mensajes.length).toBeGreaterThanOrEqual(1);
    expect(tipos(b)[0]).toBe('list');
  });
});

describe('(6) «Enlace del catálogo» y «Mensaje a enviar»: la cadena de envío de los dos mensajes', () => {
  const previo = (extra: J = {}): J => ({ from: '59100000011', phoneNumberId: '1000000001', numeroDueno: '59100000099', nombreNegocio: 'Un Negocio', avisos: [], respuesta: '', ...extra });

  it('«Mensaje a enviar» saca UN ITEM POR MENSAJE: la lista primero y el botón después, cada uno con su cuerpo y su respaldo', () => {
    const lista = { payload: { type: 'interactive', interactive: { type: 'list' } }, texto: 'Elige una categoría.', respaldo: 'Elige una categoría.\n\n• Comidas' };
    const boton = { payload: { type: 'interactive', interactive: { type: 'cta_url', action: { parameters: { url: URL_CATALOGO } } } }, texto: 'Mira todo el catálogo con fotos y precios.', respaldo: 'Mira todo el catálogo con fotos y precios.\n\n' + URL_CATALOGO };
    const s = ejecutar(codigoDe(f, 'Mensaje a enviar'), [previo({ mensajeCodigo: lista, mensajeBotonAparte: boton, mensajesCodigo: [lista, boton] })], {});
    expect(s).toHaveLength(2);
    expect(s.map((x) => x['respuesta'])).toEqual([lista.texto, boton.texto]);
    expect(s.map((x) => x['textoParaTexto'])).toEqual([lista.respaldo, boton.respaldo]);
    expect(s.map((x) => (x['cuerpoBoton'] as J)['to'])).toEqual(['59100000011', '59100000011']);
    expect(s.every((x) => x['conBoton'] === true)).toBe(true);
  });

  it('con un solo mensaje (o sin `mensajesCodigo`) sale un item por entrada, como siempre', () => {
    const uno = { payload: { type: 'text', text: { body: 'Hola' } }, texto: 'Hola', respaldo: 'Hola' };
    expect(ejecutar(codigoDe(f, 'Mensaje a enviar'), [previo({ mensajeCodigo: uno, mensajesCodigo: [uno] })], {})).toHaveLength(1);
    expect(ejecutar(codigoDe(f, 'Mensaje a enviar'), [previo({ respuesta: 'Listo.' })], {})).toHaveLength(1);
  });

  it('«Enlace del catálogo» con el código: `mensajeCodigo` es la lista y `mensajeBotonAparte` el botón (la primera vez); sin memoria de «ya ofrecido» en esa corrida', () => {
    const w = crearDemoB(f);
    const r = w.mundo.turno(texto('qué tienen'));
    const e = r.salidas['Enlace del catálogo']?.[0]?.[0] ?? {};
    expect((e['mensajesCodigo'] as J[]).length).toBe(2);
    expect((e['mensajeCodigo'] as J)['payload']['interactive']['type']).toBe('list');
    expect((e['mensajeBotonAparte'] as J)['payload']['interactive']['type']).toBe('cta_url');
    expect(Object.keys(w.mundo.sd)).toContain('catalogoBotonOfrecido');
  });
});

describe('(8) Un «hola» o «todo» a mitad de un pedido (antes del QR): el código responde y el pedido NO se pierde', () => {
  it('«Recordar pedido» AGREGA el par del turno a la memoria (modo insert, nunca la reemplaza ni la vacía) y el agente conserva el pedido anterior', () => {
    expect(nodo(f, 'Recordar pedido').parameters['mode']).toBe('insert');
    expect(nodo(f, 'Recordar pedido').parameters['insertMode']).toBe('insert');
    // Misma clave de sesión (el teléfono) que la memoria del agente: lo que se escribe queda en SU historial, junto a lo que ya había.
    expect(JSON.stringify(nodo(f, 'Memoria por teléfono').parameters)).toContain("$('Normalizar entrada').item.json.from");
    const w = crearDemoB(f, { modelo: () => 'Anotado: 1 Hamburguesa doble. ¿Delivery o recoger?' });
    w.mundo.turno(texto('quiero la hamburguesa doble'));
    expect(w.agente).toHaveLength(1);
    expect(w.memoria).toHaveLength(0); // el turno del agente lo guarda la memoria del propio agente
    for (const m of ['Hola', 'todo']) {
      const r = w.mundo.turno(texto(m));
      expect(r.ejecutados.has('AI Agent NovuChat'), m).toBe(false);
      expect(r.salidas['Catálogo por código']?.[0]?.[0]?.['cobroPendiente'], m).toBe(''); // no hay ficha de cobro que tocar: antes del QR el pedido vive en la memoria
    }
    // Cada turno del código AGREGA su par (cliente, asistente); ninguno borra: 2 pares escritos, 0 reemplazos.
    expect(w.memoria.map((x) => x.cliente)).toEqual(['Hola', 'todo']);
    expect(w.memoria.every((x) => x.asistente.length > 0)).toBe(true);
  });
});

describe('(7) El prompt del agente: ya no arma las áreas ni niega el catálogo (no es una barrera: lo garantiza el código)', () => {
  const sistema = (n = 'AI Agent NovuChat'): string => String((nodo(f, n).parameters['options'] as J)['systemMessage']);
  it('quita el armado de áreas con la marca y «No existe ninguna lista tocable ni botón»', () => {
    const p = sistema();
    expect(p).not.toContain('No existe ninguna lista tocable ni botón');
    expect(p).not.toContain('NOMBRES DE LAS ÁREAS del catálogo, solos, sin productos ni precios');
    expect(p).toContain('NO VUELQUES LA LISTA DE PRODUCTOS NI ARMES LAS ÁREAS');
  });
  it('nunca digas «no tenemos» ni «no encuentro»: el sistema muestra las categorías (también sin catálogo web)', () => {
    const p = sistema();
    expect(p).toContain('nunca digas «no tenemos» ni «no encuentro»: el sistema le muestra las categorías del catálogo');
    expect(p).toContain('no existe ninguna página ni botón de catálogo');
    expect(p).toMatch(/Cuando el cliente pide ver el catálogo, el sistema le muestra las categorías en una lista tocable: tú no la armes ni la prometas/);
  });
  it('el prefijo sigue sin datos del cliente: nada de ids, teléfonos ni la hora dentro del prompt', () => {
    expect(sistema()).not.toMatch(/\$now|\$json\.from|\$json\.nombrePerfil/);
  });
});

void enlaceOk;
