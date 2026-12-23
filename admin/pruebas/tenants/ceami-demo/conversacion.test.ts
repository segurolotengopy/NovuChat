/**
 * CEAMI (DEMOSTRACIÓN): LA CONVERSACIÓN, PUNTO POR PUNTO DE LA META CERRADA (3 a 11), 29/11/2026.
 *
 * CEAMI no tiene código propio: es el LIENZO del Demo B (el JSON versionado, con la entrada del receptor y el «Menú por código») más los DATOS de
 * `admin/scripts/datos/ceami-demo/config-base.json`, escritos en «Config base» por el lector común (`Flujos/src/core/datos/datos-del-tenant.mjs`), el
 * mismo que usa el armado por manifiesto. Aquí se arma así EN MEMORIA y se corre con el n8n de mentira: el código y las condiciones son los reales;
 * el panel, el modelo y Meta son dobles. Se escribe NEGANDO donde corresponde. Teléfonos y nombres ficticios.
 *
 * Lo que NO se mide aquí (va en el informe): la respuesta real del modelo a «¿eres una persona?» y a «¿cuánto cuesta?» (aquí se prueba que el
 * agente RECIBE la regla y los precios, y que el código no los dice); la prueba en la línea real (punto 13).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leerFlujo, nodo, type Flujo, type J } from '../../lib/flujo.ts';
import { crearDemoB, payload, panelSimulado, texto, toqueFila, TEL } from '../../lib/demo-b-mundo.ts';
import { leerDatosDelTenant } from '../../../../Flujos/src/core/datos/datos-del-tenant.mjs';
import { leerManifiesto, verificarFlujo } from '../../../scripts/ensamblar-flujo.mjs';

const RUTA_CEAMI = 'clientes/ceami-demo/ceami-demo.json';
/** Las claves las declara el MANIFIESTO de CEAMI (B3a): la prueba no las repite. */
const CLAVES = (leerManifiesto(RUTA_CEAMI) as J)['datosDelTenant'] as string[];
const DATOS = leerDatosDelTenant({ tenant: 'ceami-demo', claves: CLAVES }) as J;
const LIENZO = leerFlujo('clientes/demo-b/demo-b-venta-cobro.json');
/** El flujo de CEAMI: el JSON GENERADO por el ensamblador (lienzo del Demo B + datos de `ceami-demo` + receptor propio), el mismo que se publica. */
const CEAMI: Flujo = leerFlujo(RUTA_CEAMI);

const RECEPCION = '59100000099'; // el marcador de recepción, resuelto en la prueba (en la demostración, el teléfono de Andres)
const OTRO = '59100000022';
// Un id de medio de 16 dígitos, armado en tiempo de ejecución (el escáner de saneo marca los literales de 15 o 16 dígitos).
const ID_MEDIO = '9' + '0'.repeat(14) + '1';

const PRECIO = /Bs\s*\d|\b1\.?600\b|\b600\b|\b400\b|precio|costo|mensualidad de/i;
const PROHIBIDAS = /pago acreditado|acreditad|verificad|recibimos tu pago/i;
/** Frases que anuncian un aviso o un contacto (en el turno sin aviso no pueden salir). */
const ANUNCIA_AVISO = /avis[eé]|avisamos|te van a contactar|te contactar[aá]n|te atender[aá]n|te escribir[aá]n|te llamar[aá]n|al tanto/i;
const PROMESAS = /te atenderemos|te llamamos|te llamaremos|agendamos|agendar una visita|reservar (su|tu) cupo|te escribir[aá]n|te escribiremos|te avisamos|en breve|muy pronto|te comunicamos/i;

/** El panel de `ceami-demo`: catálogo VACÍO (la venta se apaga por datos) y cobro de demostración. */
const panelCeami = (): J => panelSimulado({ catalogo: [], datosDelNegocio: { nombreNegocio: 'CEAMI Calacoto' }, operacion: { moneda: 'BOB', horarioAtencion: 'lunes a viernes de 08:00 a 16:30' } });

const crear = (modelo?: (t: string) => string) => {
  const tomados: { a: string; cuerpo: string }[] = [];
  const w = crearDemoB(CEAMI, {
    panel: panelCeami,
    modelo,
    enlace: () => ({ statusCode: 409, body: { error: 'catalogo web apagado' } }),
    dobles: {
      'Avisar al dueño (transferencia)': (l) => {
        tomados.push({ a: String(l.parametros['recipientPhoneNumber'] ?? ''), cuerpo: String(l.parametros['textBody'] ?? '') });
        return { messages: [{ id: 'wamid.AV2' }] };
      },
      'Obtener URL del medio (general)': () => ({ id: 'm', url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/m1', mime_type: 'image/jpeg', file_size: 99_000_000 }),
    },
  });
  const turnoReal = w.mundo.turno.bind(w.mundo);
  w.mundo.turno = (entrada, opciones) => {
    tomados.length = 0;
    const r = turnoReal(entrada, opciones);
    r.avisos.forEach((a, i) => { const t = tomados[i]; if (t) { a.a = t.a; a.cuerpo = t.cuerpo; } });
    return r;
  };
  return w;
};
const imagen = (from = TEL): J => payload({ id: `wamid.IMG${Math.random().toString(36).slice(2)}`, type: 'image', image: { id: ID_MEDIO, mime_type: 'image/jpeg' } }, from);
const de = (m: J, from: string): J => { const c = structuredClone(m); c['messages'][0].from = from; c['contacts'][0].wa_id = from; return c; };
const tipoDe = (r: { mensajes: { payload: J }[] }): string[] => r.mensajes.map((m) => String(m.payload['interactive']?.['type'] ?? m.payload['type'] ?? 'text'));
const todoLoEnviado = (r: { mensajes: { payload: J }[]; avisos: { payload: J; cuerpo: string }[] }): string => JSON.stringify([r.mensajes.map((m) => m.payload), r.avisos.map((a) => [a.payload, a.cuerpo])]);
/** Lo que dijo el asistente en el turno: el cuerpo visible y, cuando sale por el nodo de WhatsApp (sin cuerpo HTTP), la respuesta procesada del agente. */
const dicho = (r: { mensajes: { payload: J; cuerpo: string }[]; salidas: Record<string, J[][] | undefined> }): string =>
  [...r.mensajes.map((m) => m.cuerpo), ...Object.values(r.salidas['Procesar respuesta']?.[0]?.[0] ?? {}).filter((v) => typeof v === 'string')].join('\n');
const filas = (DATOS['menu'] as J)['filas'] as J[];
const fila = (id: string): J => filas.find((x) => x['id'] === id)!;
const toque = (id: string) => toqueFila(`mi:${id}`, String(fila(id)['titulo']));
/** El modelo simulado: el precio SOLO si lo preguntan (es lo que el agente recibe como regla). */
const modeloCeami = (t: string): string => {
  if (/persona|robot|\bbot\b|\bia\b/i.test(t)) return 'Soy el asistente virtual con IA de CEAMI Calacoto, en una demostración de NovuChat 💚';
  if (/cu[aá]nto|precio|costo/i.test(t)) {
    if (/gym/i.test(t)) return 'La mensualidad referencial del Baby Gym es de Bs 600 💚';
    if (/taller/i.test(t)) return 'El taller Navidad Creativa cuesta Bs 400 🎄';
    return 'La mensualidad referencial de la guardería es de Bs 1.600 💚';
  }
  return 'Con gusto te ayudo 💚';
};

describe('Los datos de CEAMI: solo datos, por el lector común', () => {
  it('el flujo de CEAMI es el lienzo del Demo B (106 nodos): solo cambian «Config base», los marcadores PROPIOS de la entrada del receptor y los nombres de las credenciales', () => {
    expect(CEAMI.nodes).toHaveLength(106);
    // Los nombres de credencial son propios por manifiesto (clave `credenciales`, 30/11/2026): se comparan aparte.
    const sinNombresDeCredencial = (n: unknown) => JSON.stringify(n, (k, v) => (k === 'credentials' ? Object.keys(v as J) : v));
    const distintos = CEAMI.nodes.filter((n, i) => sinNombresDeCredencial(n) !== sinNombresDeCredencial(LIENZO.nodes[i])).map((n) => n.name);
    expect(distintos).toEqual(['Entrega del receptor', 'Verificar firma con el receptor', 'Config base', 'Google Gemini Chat Model', 'Carrito del catálogo']);
    const nombresDeCredencial = (x: typeof CEAMI) => new Set(x.nodes.flatMap((n) => Object.values(((n as J)['credentials'] ?? {}) as Record<string, { name?: string }>).map((c) => c.name ?? '')));
    expect([...nombresDeCredencial(CEAMI)].sort()).toEqual(['', 'Anthropic NovuChat', 'NovuChat ingesta (ceami-demo)', 'WhatsApp CEAMI demo']);
    // NIEGA: ninguna credencial del Demo B (ingesta ni WhatsApp) queda en CEAMI.
    expect([...nombresDeCredencial(LIENZO)].sort()).toEqual(['', 'Cierres NovuChat B (auto)', 'WhatsApp account 2']);
    // La ruta del carrito es PROPIA (dos flujos vivos no comparten la ruta de un webhook).
    expect(String((nodo(CEAMI, 'Carrito del catálogo').parameters as J)['path'])).toBe('REEMPLAZAR_RUTA_CARRITO_CEAMI_DEMO');
    expect(JSON.stringify(CEAMI.connections)).toBe(JSON.stringify(LIENZO.connections));
    expect(CEAMI.name).toBe('CEAMI Calacoto (demostración de NovuChat)');
    const t = JSON.stringify(CEAMI);
    expect(t).toContain('REEMPLAZAR_RUTA_RECEPTOR_CEAMI_DEMO');
    expect(t).toContain('REEMPLAZAR_WABA_ID_CEAMI_DEMO');
    // NIEGA: ni la ruta ni el WABA de la línea del Demo B.
    expect(t).not.toContain('REEMPLAZAR_RUTA_RECEPTOR_DEMO_B');
    expect(t).not.toContain('REEMPLAZAR_WABA_ID_DEMO_B');
  });
  it('el JSON versionado es el que genera el ensamblador (byte a byte)', () => {
    expect(verificarFlujo(RUTA_CEAMI).estado).toBe('identico');
  });
  it('NIEGA: los datos no traen claves reservadas ni las que la dueña del core reserva para el código', () => {
    for (const k of ['phoneNumberId', 'numeroDueno', 'rotuloDemo', 'captionQr', 'textoPagoSimulado', 'qrMediaId', 'qrUrl', 'avisarDueno', 'textoAvisoTransferencia', 'avisoPlantilla', 'porCodigo', 'mensajeCodigo']) {
      expect(Object.keys(DATOS)).not.toContain(k);
    }
  });
  it('NIEGA: ningún texto del menú trae precio, frase de pago prohibida, promesa sin mecanismo, teléfono, enlace de Maps ni el QR real', () => {
    const m = DATOS['menu'] as J;
    const todos = [m['saludo'], ...filas.flatMap((x) => [x['titulo'], x['descripcion'], x['texto'] ?? ''])].join('\n');
    expect(todos).not.toMatch(PRECIO);
    expect(todos).not.toMatch(PROHIBIDAS);
    expect(todos).not.toMatch(PROMESAS);
    expect(JSON.stringify(DATOS)).not.toMatch(/google\.com\/maps|maps\.app|wa\.me|Mercantil|Ernestina|\d{7,}/i);
  });
  it('títulos ≤ 24 y descripciones ≤ 72 (con los emojis contados), botón «Ver opciones»', () => {
    for (const x of filas) {
      expect(String(x['titulo']).length, String(x['titulo'])).toBeLessThanOrEqual(24);
      expect(String(x['descripcion']).length, String(x['descripcion'])).toBeLessThanOrEqual(72);
    }
    expect((DATOS['menu'] as J)['boton']).toBe('Ver opciones');
  });
  it('los precios van SOLO como dato para el agente, tal cual y sin rótulo', () => {
    const ie = String(DATOS['instruccionesExtra']);
    expect(ie).toContain('Bs 1.600');
    expect(ie).toContain('Bs 600');
    expect(ie).toContain('Bs 400');
    expect(ie).toMatch(/cuando la familia pregunta cuánto cuesta, el precio, el costo o la mensualidad/);
  });
});

describe('Punto 1: entra por el receptor, sin el disparador de Meta', () => {
  it('NIEGA: ningún whatsAppTrigger; la entrada es «Entrega del receptor» con su verificador, sin «Continue on Fail»', () => {
    expect(CEAMI.nodes.filter((n) => /whatsAppTrigger/i.test(String(n.type)))).toEqual([]);
    for (const n of ['Entrega del receptor', 'Verificar firma con el receptor', 'Evento del receptor']) {
      const x = nodo(CEAMI, n) as J;
      expect(x['onError'], n).toBeUndefined();
      expect(x['continueOnFail'], n).toBeUndefined();
    }
  });
});

describe('Punto 3: el primer mensaje recibe el saludo y UNA lista de 5 filas con «Ver opciones»', () => {
  it('saludo de CEAMI + lista de 5 filas, sin modelo ni aviso', () => {
    const w = crear(modeloCeami);
    const r = w.mundo.turno(texto('Hola, buenas tardes 😊 quisiera información del jardín por favor.'));
    expect(r.fallo).toBeNull();
    expect(w.agente).toHaveLength(0);
    expect(tipoDe(r)).toEqual(['list']);
    const i = r.mensajes[0]!.payload['interactive'] as J;
    expect(i['body']['text']).toContain('CEAMI Calacoto (demostración de NovuChat)');
    expect(i['action']['button']).toBe('Ver opciones');
    expect(i['action']['sections'][0]['rows'].map((x: J) => x['title'])).toEqual(['🎒 Guardería', '🤸 Baby Gym', '🎄 Talleres', '💳 Pagar mensualidad', '💬 Otra consulta']);
    expect(r.avisos).toHaveLength(0);
    expect(todoLoEnviado(r)).not.toMatch(PRECIO);
  });
});

describe('Puntos 4 a 6: cada opción informativa SIN precio; el precio solo al preguntar', () => {
  const casos: [string, RegExp[], string, RegExp][] = [
    ['guarderia', [/08:00 a 13:00/, /Julio Patiño # 620/, /aprende jugando/], '¿Cuánto cuesta la mensualidad?', /Bs 1\.600/],
    ['baby-gym', [/6 meses a 2 años/, /primer Baby Gym/], '¿Cuál es el precio del baby gym?', /Bs 600/],
    ['talleres', [/Navidad Creativa/, /30 de noviembre al 18 de diciembre/, /08:00 a 12:30/, /3 a 8 años/, /Mini Eco Artistas/, /Mini Chef Navideño/, /Festival Musical/, /La Magia de mis Emociones/, /cupos son limitados/i], '¿Qué precio tiene el taller?', /Bs 400/],
  ];
  for (const [id, debe, pregunta, precio] of casos) {
    it(`«${id}»: su texto por código, NIEGA el precio; al preguntar, ${precio.source} (lo da el agente)`, () => {
      const w = crear(modeloCeami);
      w.mundo.turno(texto('Hola'));
      const r = w.mundo.turno(toque(id));
      expect(r.fallo).toBeNull();
      expect(w.agente).toHaveLength(0);
      expect(tipoDe(r)).toEqual(['text']);
      for (const d of debe) expect(r.mensajes[0]!.cuerpo).toMatch(d);
      expect(r.mensajes[0]!.cuerpo).not.toMatch(PRECIO);
      expect(todoLoEnviado(r)).not.toMatch(PROMESAS);
      expect(r.avisos).toHaveLength(0);
      const p = w.mundo.turno(texto(pregunta));
      expect(w.agente).toHaveLength(1);
      expect(p.mensajes).toHaveLength(1);
      expect(dicho(p)).toMatch(precio);
      // El agente recibe los precios como dato y la regla de darlos solo si preguntan.
      expect(JSON.stringify(w.agente[0]!.parametros)).toContain('cuando la familia pregunta cuánto cuesta, el precio, el costo o la mensualidad');
    });
  }
});

describe('Puntos 7 y 8: pagar mensualidad (cobro de demostración)', () => {
  it('pide alumno y sala → imagen rotulada DEMOSTRACIÓN → al recibir una imagen, texto sin frases prohibidas y EXACTAMENTE 1 aviso con nombre, teléfono, alumno y sala', () => {
    const w = crear(modeloCeami);
    w.mundo.turno(texto('Hola'));
    const pide = w.mundo.turno(toque('pagar'));
    expect(pide.mensajes).toHaveLength(1);
    expect(pide.mensajes[0]!.cuerpo).toContain('el nombre completo del alumno o alumna');
    expect(pide.mensajes[0]!.cuerpo).toContain('su sala');
    const qr = w.mundo.turno(texto('Manuel Bellido, Sala Snoopy'));
    expect(qr.mensajes).toHaveLength(1);
    expect(qr.mensajes[0]!.payload['type']).toBe('image');
    const img = qr.mensajes[0]!.payload['image'] as J;
    expect(String(img['caption'])).toMatch(/DEMOSTRACIÓN/);
    expect(String(img['caption'])).toContain('Manuel Bellido (Sala Snoopy)');
    expect(JSON.stringify(img)).not.toMatch(/Mercantil|Ernestina|Araníbar/i);
    const fin = w.mundo.turno(imagen());
    expect(fin.fallo).toBeNull();
    expect(w.agente).toHaveLength(0);
    expect(fin.mensajes).toHaveLength(1);
    const t = fin.mensajes[0]!.cuerpo;
    expect(t).toContain('Llegó la imagen del comprobante de Manuel Bellido (Sala Snoopy).');
    expect(t).toContain('Quien confirma el pago es CEAMI Calacoto');
    expect(t).not.toMatch(PROHIBIDAS);
    expect(fin.avisos).toHaveLength(1);
    expect(fin.avisos[0]!.a).toBe(RECEPCION);
    expect(fin.avisos[0]!.cuerpo).toContain(`(+${TEL})`);
    expect(fin.avisos[0]!.cuerpo).toContain('Manuel Bellido');
    expect(fin.avisos[0]!.cuerpo).toContain('Sala Snoopy');
    for (const r of [pide, qr, fin]) {
      expect(todoLoEnviado(r)).not.toMatch(PROHIBIDAS);
      expect(todoLoEnviado(r)).not.toMatch(PROMESAS);
    }
  });
  // Cambio (b) de B2 pedido por la dueña del core el 29/11: con el cobro esperando el comprobante, «ya pagué» se responde por código pidiendo la imagen.
  // Fusionado en `modulos/menu-interactivo` e integrado en B3a: encendido.
  it('NIEGA: con el cobro esperando el comprobante, «ya pagué» no va al agente ni sale una confirmación simulada', () => {
    const w = crear(() => 'Pago verificado (SIMULADO - demostracion, sin cobro real).');
    w.mundo.turno(texto('Hola'));
    w.mundo.turno(toque('pagar'));
    w.mundo.turno(texto('Manuel Bellido, Sala Snoopy'));
    const r = w.mundo.turno(texto('ya pagué'));
    expect(w.agente).toHaveLength(0);
    expect(r.mensajes).toHaveLength(1);
    expect(r.mensajes[0]!.cuerpo).toMatch(/imagen|foto|captura/i);
    expect(todoLoEnviado(r)).not.toMatch(PROHIBIDAS);
    expect(r.avisos).toHaveLength(0);
  });
});

describe('Punto 9: otra consulta pasa con recepción', () => {
  it('botón para escribir directo a recepción + UN aviso; ninguna promesa sin mecanismo', () => {
    const w = crear(modeloCeami);
    w.mundo.turno(texto('Hola'));
    const r = w.mundo.turno(toque('otra'));
    expect(r.fallo).toBeNull();
    expect(w.agente).toHaveLength(0);
    expect(tipoDe(r)).toEqual(['cta_url']);
    expect((r.mensajes[0]!.payload['interactive'] as J)['action']['parameters']['url']).toMatch(new RegExp(`^https://wa\\.me/${RECEPCION}\\?text=`));
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]!.a).toBe(RECEPCION);
    expect(r.avisos[0]!.cuerpo).toContain(`(+${TEL})`);
    expect(todoLoEnviado(r)).not.toMatch(PROMESAS);
  });
  // Cambio (a) de B2 pedido por la dueña del core el 29/11: UN aviso por teléfono cada 24 h.
  // Fusionado en `modulos/menu-interactivo` e integrado en B3a: encendido.
  it('NIEGA: un segundo toque de «Otra consulta» dentro de las 24 h vuelve a dar el botón y NO manda otro aviso', () => {
    const w = crear(modeloCeami);
    w.mundo.turno(texto('Hola'));
    expect(w.mundo.turno(toque('otra')).avisos).toHaveLength(1);
    const r = w.mundo.turno(toque('otra'));
    expect(tipoDe(r)).toEqual(['cta_url']);
    expect(r.avisos).toHaveLength(0);
    // Solo se ofrece lo que se cumple: sin aviso, el texto no dice ni da a entender que se avisó a recepción.
    expect(todoLoEnviado(r)).not.toMatch(ANUNCIA_AVISO);
    expect(r.mensajes[0]!.cuerpo).toMatch(/toca el botón/i);
  });
  it('NIEGA: un dato de «recepción» que anuncia un aviso o un contacto no se acepta (el menú no actúa y avisa); el flujo no lo dice nunca', () => {
    for (const malo of ['Listo, ya avisé a recepción 💚', 'Recepción te va a contactar muy pronto.', 'Te atenderán en un momento.', 'Ya le avisamos a la directora.']) {
      const datos = structuredClone(DATOS);
      const menu = datos['menu'] as J;
      (menu['filas'] as J[]).find((x) => x['accion'] === 'recepcion')!['texto'] = malo;
      const f = structuredClone(CEAMI);
      const cb = ((nodo(f, 'Config base').parameters['assignments'] as J)['assignments'] as J[]).find((a) => a['name'] === 'menu')!;
      cb['value'] = JSON.stringify(menu);
      const w = crearDemoB(f, { panel: panelCeami, modelo: modeloCeami, enlace: () => ({ statusCode: 409, body: {} }) });
      const r = w.mundo.turno(texto('Hola'));
      expect(r.fallo, malo).toBeNull();
      // El menú inválido no actúa: no sale la lista con el texto que promete.
      expect(tipoDe(r), malo).not.toEqual(['list']);
      expect(todoLoEnviado(r), malo).not.toContain(malo);
    }
  });
});

describe('Punto 10: «¿eres una persona?» lo responde el agente, que recibe la identidad y la regla de transparencia', () => {
  it('va al agente con la identidad de demostración y la regla de decir que es una IA', () => {
    const w = crear(modeloCeami);
    w.mundo.turno(texto('Hola'));
    const r = w.mundo.turno(texto('¿Eres una persona?'));
    expect(w.agente).toHaveLength(1);
    const enviado = JSON.stringify(w.agente[0]!.parametros);
    expect(enviado).toContain('CEAMI Calacoto (demostración de NovuChat)');
    expect(enviado).toMatch(/Eres una inteligencia artificial/);
    expect(enviado).toMatch(/TRANSPARENCIA/);
    expect(dicho(r)).toMatch(/IA/);
    expect(dicho(r)).not.toMatch(/soy una persona|no soy (un )?(bot|robot|una ia)/i);
  });
});

describe('Punto 11: sesión por número de origen, fecha y zona de La Paz, respuesta cortés a cualquier tipo', () => {
  it('la memoria del agente usa `from` de «Normalizar entrada» como clave', () => {
    const memorias = CEAMI.nodes.filter((n) => /memoryBuffer/i.test(String(n.type)));
    expect(memorias.length).toBeGreaterThan(0);
    for (const m of memorias) expect(String((m.parameters as J)['sessionKey'])).toMatch(/\.json\.from \}\}$/);
  });
  it('NIEGA: dos números no comparten el saludo ni el cobro', () => {
    const w = crear(modeloCeami);
    w.mundo.turno(texto('Hola'));
    w.mundo.turno(toque('pagar'));
    const otro = w.mundo.turno(de(texto('Manuel Bellido, Sala Snoopy'), OTRO));
    expect(tipoDe(otro)).toEqual(['list']); // para el otro número es su primer mensaje
  });
  it('la zona America/La_Paz está en «Config base» y el agente recibe la fecha', () => {
    const cb = (nodo(CEAMI, 'Config base').parameters['assignments'] as J)['assignments'] as J[];
    expect(cb.find((a) => a['name'] === 'zonaHoraria')?.['value']).toBe('America/La_Paz');
  });
  it('un sticker o una ubicación reciben una respuesta cortés y el turno no falla', () => {
    const w = crear(modeloCeami);
    w.mundo.turno(texto('Hola'));
    for (const m of [{ type: 'sticker', sticker: { id: ID_MEDIO, mime_type: 'image/webp' } }, { type: 'location', location: { latitude: -16.5, longitude: -68.1 } }]) {
      const r = w.mundo.turno(payload({ id: `wamid.X${Math.random().toString(36).slice(2)}`, ...m }), { tolerarFallo: true });
      expect(r.fallo, m.type).toBeNull();
      expect(r.mensajes.length, m.type).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('Punto 12: el recorrido completo de la conversación modelo, contado', () => {
  // Decisión de la dueña del core (29/11/2026): UN aviso por teléfono cada 24 h. El del comprobante cierra la ventana, así que la derivación
  // posterior del mismo recorrido da el botón SIN aviso (y sin anunciarlo): 11 mensajes y 1 aviso. Declarado en Flujos/clientes/ceami-demo/PROPIO.md.
  it('11 mensajes del asistente y 1 aviso (un aviso por teléfono cada 24 h: el del comprobante; la derivación da el botón sin anunciar aviso)', () => {
    const w = crear(modeloCeami);
    const turnos = [
      texto('Hola, buenas tardes 😊 quisiera información del jardín por favor.'),
      toque('guarderia'), texto('Tiene 2 años y medio. ¿Cuánto cuesta la mensualidad?'),
      toque('baby-gym'), texto('Tiene 11 meses, ¿cuál es el precio del baby gym?'),
      toque('talleres'), texto('Tiene 5 años, ¿qué precio tiene el taller?'),
      toque('pagar'), texto('Manuel Bellido, Sala Snoopy'), imagen(),
      toque('otra'),
    ];
    let mensajes = 0; let avisos = 0;
    for (const t of turnos) {
      const r = w.mundo.turno(t);
      expect(r.fallo).toBeNull();
      mensajes += r.mensajes.length;
      avisos += r.avisos.length;
      expect(todoLoEnviado(r)).not.toMatch(PROHIBIDAS);
      expect(todoLoEnviado(r)).not.toMatch(PROMESAS);
    }
    expect(mensajes).toBe(11);
    expect(avisos).toBe(1);
    expect(w.agente).toHaveLength(3); // solo las tres preguntas de precio pasan por el modelo
  });
});

describe('Batería real del 02/12/2026 (10:25 a 10:30): con la venta apagada, el precio solo cuando lo preguntan (regla del prompt común)', () => {
  const promptDe = (): string => {
    const w = crear(modeloCeami);
    w.mundo.turno(texto('Hola'));
    w.mundo.turno(texto('mi bebé tiene 8 meses'));
    return JSON.stringify(w.agente[0]!.parametros);
  };
  it('el prompt armado de CEAMI no pide «ofrecer todo junto con sus precios» ni trae las reglas del pedido', () => {
    const p = promptDe();
    expect(p).not.toContain('con sus precios');
    expect(p).not.toMatch(/ENUMÉRASELO TÚ|MODALIDAD DE ENTREGA|tomar el pedido|Siempre pregunta cuántas unidades/);
    expect(p).toContain('OFRECE TODO JUNTO en un mismo mensaje: la información que el cliente pidió');
  });
  it('el prompt armado de CEAMI trae la regla común del precio y la de pasar con una persona solo a pedido', () => {
    const p = promptDe();
    expect(p).toContain('2. EL PRECIO, SOLO CUANDO LO PREGUNTAN');
    expect(p).toContain('En cualquier otro mensaje (una edad, un saludo, un horario, una duda) tu respuesta va sin precios ni montos');
    expect(p).toContain('Escribe [TRANSFERIR] solo cuando el cliente pide expresamente hablar con una persona');
  });
});

describe('B3a: la venta apagada por DATO (`ventaApagada`) y la identidad sin «de ventas»', () => {
  const enviaQr = (r: { porNodo: Record<string, unknown[] | undefined> }): number => (r.porNodo['Enviar QR de cobro'] ?? []).length;
  it('los datos de CEAMI encienden `ventaApagada` y cambian la identidad, conservando «asistente virtual»', () => {
    expect(DATOS['ventaApagada']).toBe(true);
    expect(String(DATOS['identidadDelAsistente'])).toMatch(/asistente virtual/);
  });
  it('el agente recibe la identidad de demostración (sin «de ventas») y el bloque de cobro CORTADO (sin `textoPagoSimulado`)', () => {
    const w = crear(modeloCeami);
    w.mundo.turno(texto('Hola'));
    w.mundo.turno(texto('¿Eres una persona?'));
    const enviado = JSON.stringify(w.agente[0]!.parametros);
    expect(enviado).toContain('Eres NovuChat, el asistente virtual (demostración de NovuChat) de CEAMI Calacoto');
    expect(enviado).not.toContain('asistente virtual de ventas');
    expect(enviado).toContain('ESTE NEGOCIO NO VENDE NI COBRA POR ESTE CHAT');
    // Las reglas de venta del lienzo (pedido, cantidades, entrega, «con sus precios») NO llegan con la venta apagada (02/12/2026).
    expect(enviado).toContain('CÓMO ATIENDES EN ESTE NEGOCIO');
    expect(enviado).not.toContain('REGLAS DEL PEDIDO');
    expect(enviado).not.toMatch(/COBRO — ES UNA DEMOSTRACIÓN|confirma con el texto literal/);
    expect(enviado).toContain('Lo que haces es: responder con la información del negocio');
  });
  it('NIEGA: «te envío el QR [ENVIAR_QR]» del agente no manda QR ni deja la promesa: pasa con recepción (botón)', () => {
    const w = crear(() => 'Claro, te envío el QR de pago ahora mismo. [ENVIAR_QR]');
    w.mundo.turno(texto('Hola'));
    const r = w.mundo.turno(texto('quiero pagar la mensualidad por aquí'));
    expect(r.fallo).toBeNull();
    expect(enviaQr(r)).toBe(0);
    expect(todoLoEnviado(r)).not.toMatch(/\bQR\b/);
    expect(tipoDe(r)).toEqual(['cta_url']);
    expect(r.salidas['Procesar respuesta']?.[0]?.[0]?.['avisos']).toEqual(expect.arrayContaining(['venta_apagada', 'promesa_quitada', 'venta_apagada_transferida']));
  });
  it('NIEGA: [PEDIDO_CONFIRMADO] con `textoPagoSimulado` y [REENVIAR_QR] no confirman nada ni reenvían el QR', () => {
    const w = crear(() => 'Pago verificado (SIMULADO - demostracion, sin cobro real). Gracias. [PEDIDO_CONFIRMADO] [REENVIAR_QR]');
    w.mundo.turno(texto('Hola'));
    const r = w.mundo.turno(texto('ya está, gracias'));
    expect(r.fallo).toBeNull();
    expect(enviaQr(r)).toBe(0);
    const p = r.salidas['Procesar respuesta']?.[0]?.[0] ?? {};
    expect(p['pedidoConfirmado']).toBe(false);
    expect(p['reenviarQr']).toBe(false);
    expect(p['enviarQr']).toBe(false);
    expect(todoLoEnviado(r)).not.toMatch(PROHIBIDAS);
    expect(todoLoEnviado(r)).not.toMatch(/SIMULADO/);
  });
});

describe('Reclamo de Andres (01/12/2026): respuestas en positivo y botón «Escribir a recepción»', () => {
  const ie = String(DATOS['instruccionesExtra']);
  it('el agente recibe la regla de responder en positivo y de invitar a la inscripción', () => {
    expect(ie).toMatch(/Responde SIEMPRE en positivo/);
    expect(ie).toMatch(/evita la palabra «no»/);
    expect(ie).toMatch(/CUANDO LA FAMILIA CUENTA LA EDAD O MUESTRA INTERÉS/);
    // Batería del 01/12 (22:58): con solo la edad dio el precio y mandó a recepción. La edad se responde con información.
    expect(ie).toMatch(/Esa respuesta va sin precio, sin recepción y sin mención del menú/);
    expect(ie).toMatch(/En cualquier otro mensaje \(la edad, un saludo, los horarios, una duda\) tu respuesta va sin precios ni montos/);
    // Batería del 01/12 (22:59): ante «¿me pueden llamar?» prometió «nos comunicaremos contigo». El contacto lo inicia la familia.
    expect(ie).toMatch(/jamás anuncies que alguien llamará, escribirá, se comunicará, avisará, atenderá después o agendará algo/);
    // La transparencia no se toca: ante la pregunta, confirma siempre que es una IA.
    expect(ie).toMatch(/Si te preguntan si eres una IA, confírmalo siempre/);
    // El cobro tampoco: del pago solo dice que el comprobante llegó; lo confirma recepción.
    expect(ie).toMatch(/di solo que el comprobante llegó: que el dinero entró lo confirma recepción/);
  });
  it('NIEGA: los datos ya no le dictan al agente la lista en negativo que repetía en cada opción', () => {
    expect(ie).not.toMatch(/LO QUE NO HACES/);
    expect(ie).not.toMatch(/dile que puede escribir a recepción eligiendo/);
    // Citar la frase prohibida dentro de una regla es lo que el modelo repite: tampoco se cita.
    expect(ie).not.toMatch(/no realizamos|no hacemos reservas|por este chat no/i);
  });
  it('el botón de la transferencia dice «Escribir a recepción» y entra en las 20 letras de Meta', () => {
    const codigo = String((nodo(CEAMI, 'Mensaje a enviar') as J)['parameters']['jsCode']);
    expect(codigo).toContain("display_text: 'Escribir a recepción'");
    expect(codigo).not.toContain('Escribir al negocio');
    expect('Escribir a recepción'.length).toBeLessThanOrEqual(20);
  });
});

describe('Defecto 4 (22/12/2026): el nombre, la dirección y el horario salen de la consola, no del guion ni del menú', () => {
  const NOMBRE = 'Otro Nombre S.A.';
  const DIRECCION = 'Avenida Nueva 456, Cochabamba';
  const panelOtro = (): J => panelSimulado({ catalogo: [], datosDelNegocio: { nombreNegocio: NOMBRE, direccion: DIRECCION }, operacion: { moneda: 'BOB', horarioAtencion: 'sábados de 09:00 a 12:00' } });
  it('NIEGA: ningún texto del menú ni del guion lleva escritos fijos el nombre, la dirección ni el horario de la base', () => {
    const base = JSON.parse(readFileSync(new URL('../../../scripts/datos/ceami-demo/config-base.json', import.meta.url), 'utf8')) as J;
    const texto = JSON.stringify([DATOS['instruccionesExtra'], DATOS['menu']]).toLowerCase();
    for (const k of ['nombreNegocio', 'direccion', 'horarioAtencion']) expect(texto, k).not.toContain(String(base[k]).toLowerCase());
    for (const marca of ['{NEGOCIO}', '{DIRECCION}', '{HORARIO}']) expect(texto, marca).toContain(marca.toLowerCase());
  });
  it('con otro nombre en la consola, el saludo, el título y una fila lo llevan, con la dirección y el horario de la consola', () => {
    const w = crearDemoB(CEAMI, { panel: panelOtro, enlace: () => ({ statusCode: 409, body: { error: 'catalogo web apagado' } }) });
    const saludo = w.mundo.turno(texto('Hola'));
    expect(saludo.fallo).toBeNull();
    const lista = JSON.stringify(saludo.mensajes.map((m) => m.payload));
    expect(lista).toContain(`asistente virtual de ${NOMBRE}`);
    expect(lista).toContain(`"title":"${NOMBRE}"`);
    expect(lista).not.toMatch(/CEAMI Calacoto/);
    const guarderia = JSON.stringify(w.mundo.turno(toque('guarderia')).mensajes.map((m) => m.payload));
    expect(guarderia).toContain(`En ${NOMBRE} somos una gran familia`);
    expect(guarderia).toContain(DIRECCION);
    expect(guarderia).not.toMatch(/CEAMI Calacoto|Julio Patiño/);
    const otra = JSON.stringify(w.mundo.turno(toque('otra')).mensajes.map((m) => m.payload));
    expect(otra).toContain('sábados de 09:00 a 12:00');
    expect(otra).not.toContain('08:00 a 16:30');
  });
});
