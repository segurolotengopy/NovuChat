/**
 * LA BATERÍA DE 14 CASOS DE SILVANA (17/12/2026; ajustes de Casa Bermejo con el botón de Andres del 17/12/2026), como prueba LOCAL con el modelo simulado.
 * Corre el JSON versionado (`casa-bermejo.json`) con el n8n de mentira de `mundo.ts`: el «modelo» devuelve lo que un modelo bien portado diría; lo que se prueba es lo que el CÓDIGO deja salir.
 * Datos FICTICIOS: teléfonos de prueba de `mundo.ts`, nombres inventados, un enlace de grupo inventado y un catálogo de prueba (nombres genéricos, precios redondos).
 *
 * Cada caso lleva lo que AFIRMA y lo que NIEGA. Los que no se cumplen aún porque dependen del trabajo de otros agentes de la migración E5/E6 van con `it.fails` (la prueba corre y hoy falla:
 * cuando el ajuste entre, `it.fails` empieza a fallar y el integrador la pasa a `it`) o con `it.todo` (no se puede expresar con el n8n de mentira). Cada uno nombra el ajuste y su dueño.
 * La aceptación final es la misma batería por WhatsApp, con un número +591 y uno +54 (solo la prueba real mínima).
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, ARGENTINO, COMPROBANTE, catalogoOk, conPedidoListo, crear, hablar, mImagen, mToque, mTexto, modelo, modeloSano, panelConQr, textoAlModelo, textos, type Opciones } from './mundo';

// ------------------------------------------------------------------------------------------------ el catálogo y los dobles (ficticios)
const pieza = (id: string, nombre: string, area: string, precio: number, moneda = 'BOB'): J => ({ id, nombre, descripcion: area === 'Aires acondicionados' ? nombre + '. Frío/calor.' : nombre, area, precio, moneda, activo: true, precioCentavos: precio * 100, stock: 5, disponible: true });
const AIRES = 'Aires acondicionados';
const ITEMS = [
  pieza('aire-12-onoff', 'Aire Marca A 12.000 BTU On/Off', AIRES, 3000),
  pieza('aire-12-inv', 'Aire Marca A 12.000 BTU Inverter', AIRES, 3600),
  pieza('aire-18-onoff', 'Aire Marca B 18.000 BTU On/Off', AIRES, 4200),
  pieza('tv-32-smart', 'Televisor Marca C 32" Smart', 'Televisores', 1500),
  pieza('tv-55-nano', 'Televisor Marca D 55" 4K', 'Televisores', 5200),
  pieza('parlante-130', 'Parlante Fiesta 130', 'Parlantes', 2800),
  pieza('parlante-720', 'Parlante Fiesta 720', 'Parlantes', 9800),
  pieza('heladera-280', 'Heladera Marca E 280 L', 'Heladeras', 4500),
];
const ITEMS_AR = ITEMS.map((x) => ({ ...x, moneda: 'ARS', precio: (x['precio'] as number) * 150, precioCentavos: (x['precio'] as number) * 15000 }));
const GRUPO = 'https://chat.whatsapp.com/' + 'GrupoDePrueba0001';
const PARLANTE = [{ id: 'parlante-130', cantidad: 1 }];

/** El modelo simulado: contesta por regla (texto del cliente → JSON de salida). Lo que no reconoce, «Listo.» sin cambio. */
const regla = (r: (texto: string) => J | null): Opciones['modeloDice'] => ((ll: LlamadaDoble) => r(textoAlModelo(ll)) ?? modelo('Listo.')) as Opciones['modeloDice'];
// Compuerta «solo números de prueba» (botón de Andres, 19/12/2026): la batería de Silvana habla desde teléfonos de la lista de prueba (el +591 y el +54), como en su prueba real.
const PRUEBA = `${ANA},${ARGENTINO}`;
const mundo = (o: Opciones = {}) => crear({ catalogo: catalogoOk({}, ITEMS as never), telefonosDePrueba: PRUEBA, ...o });
const mundoAr = (o: Opciones = {}) => crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, ITEMS_AR as never), telefonosDePrueba: PRUEBA, ...o });
type T = ReturnType<typeof hablar>;
const dicho = (t: T): string => textos(t).join('\n');
const cargas = (t: T): string => JSON.stringify(t.mensajes.map((x) => x.payload));
/** El menú de categorías por código (la lista del catálogo con sus rubros): lo que Silvana NO quiere ante una pregunta libre. */
const MENU_DE_CATEGORIAS = /Tenemos productos en \d+ categor[ií]as/;
const SOLO_BOLIVIA = /dentro de Bolivia|solo (?:a |en )?Bolivia/i;
const PROHIBIDO = /pago acreditado|pago verificado|recib[ií]mos? (?:tu|su) pago|acreditad/i;
const CON_GUSTO_FRIO = /Con gusto\. Si necesitas algo m[aá]s, escr[ií]beme/;
const botonRecepcion = (t: T): boolean => cargas(t).includes('cta_url');

// ------------------------------------------------------------------------------------------------ 1 a 4: envíos, provincia libre, consultas múltiples y fuera de catálogo
describe('1. +54: «Asén envío a bueno aire» confirma el envío a Argentina', () => {
  const r = regla((x) => (/bueno aire/i.test(x) ? modelo('¡Sí, enviamos a Buenos Aires y a toda Argentina! Coordinamos el pasero hasta Aguas Blancas y desde ahí despachamos por la empresa de encomiendas que prefieras.') : null));
  it('NEGADO: nunca «solo Bolivia» ni la lista de aires acondicionados («aire» de «Buenos Aires» no es un producto)', () => {
    const t = hablar(mundoAr({ modeloDice: r }), ARGENTINO, mTexto('Asén envío a bueno aire'));
    expect(dicho(t)).not.toMatch(SOLO_BOLIVIA);
    expect(cargas(t)).not.toContain('aire-12-onoff');
    expect(dicho(t)).not.toMatch(PROHIBIDO);
  });
  // Ajuste 5 (clasificador del catálogo solo para pedidos puros; lista de exclusión) y ajuste 7 (con carrito vacío sale el texto del modelo): agentes F (decidir-turno) y E (externo-modelo).
  it('AFIRMA: sale la respuesta sobre el envío a Argentina (solo las 5 empresas; corrección de Silvana del 19/12/2026: sin pasero ni Aguas Blancas)', () => {
    const t = hablar(mundoAr({ modeloDice: r }), ARGENTINO, mTexto('Asén envío a bueno aire'));
    expect(dicho(t)).toMatch(/Andreani, Buspack, Centerpack, Balut o Flecha Carga/);
    expect(dicho(t)).not.toMatch(/Aguas Blancas|Vía Cargo|pasero/i);
  });
});

describe('2. +54: «Soy de Jujuy Argentina» en el paso de recojo o envío se toma como envío', () => {
  const r = regla((x) => (/parlante/i.test(x) ? modelo('Con gusto, lo anoto.', { lineas: PARLANTE }) : modelo('Listo.', { lineas: PARLANTE })));
  // Ajuste 10 (deducir la modalidad desde la provincia o ciudad): pieza común `entrega-del-turno.js` (tramo 3b del integrador, 18/12/2026).
  it('AFIRMA: el siguiente paso es el de los datos del envío (provincia, ciudad y dirección), no el menú', () => {
    const m = mundoAr({ modeloDice: r, conPasoDePedido: false });
    hablar(m, ARGENTINO, mTexto('quiero el parlante fiesta 130'));
    const t = hablar(m, ARGENTINO, mTexto('Soy de Jujuy Argentina'));
    expect(dicho(t)).toMatch(/provincia|direcci[oó]n/i);
  });
  it('NEGADO: nunca el menú de categorías', () => {
    const m = mundoAr({ modeloDice: r });
    hablar(m, ARGENTINO, mTexto('quiero el parlante fiesta 130'));
    const t = hablar(m, ARGENTINO, mTexto('Soy de Jujuy Argentina'));
    expect(dicho(t)).not.toMatch(MENU_DE_CATEGORIAS);
  });
});

describe('3. +54: consulta múltiple con un rubro que no se vende y un tamaño que no hay', () => {
  const texto = 'Parlantes Fiesta 130 y 720. No contamos con bicicletas: trabajamos con electrodomésticos y audio. En 55 pulgadas de esa marca no tenemos; te ofrezco el Televisor Marca D 55" 4K.';
  const r = regla((x) => (/bicicleta/i.test(x) ? modelo(texto) : null));
  // Ajustes 7 y 9 (con carrito vacío y fuera de catálogo sale el texto del modelo, con alternativas reales): agente E (externo-modelo).
  it.fails('AFIRMA: responde todo en un mensaje: dice que no hay bicicletas y ofrece la alternativa real', () => {
    const t = hablar(mundoAr({ modeloDice: r }), ARGENTINO, mTexto('Hola precio de parlantes .bicicletas. tv 55 marca c'));
    expect(dicho(t)).toMatch(/No contamos con bicicletas/);
    expect(dicho(t)).toMatch(/Televisor Marca D 55/);
  });
  // La parte que Silvana sí define (su caso 3: «no hay 55" TCL» y se ofrece LG 55" y TCL 65"): negar una marca que no hay y ofrecer la alternativa real SALE. Con marcas de verdad el texto pasa;
  // lo que no pasa en la prueba de arriba es un artefacto del catálogo de prueba («Marca C» y «Marca D» comparten la palabra «marca» y «esa marca» no se resuelve por código): el n.º 9 ve «55 pulgadas» + «marca» en una misma pieza y descarta la negación.
  it('AFIRMA (criterio de Silvana): negar «55 pulgadas de marca Zeta» (no existe) y ofrecer el 55 de otra marca sale; el menú de categorías no sale', () => {
    const piezas = [pieza('parlante-130', 'Parlante Fiesta 130', 'Parlantes', 2800), pieza('tv-32', 'Televisor Omega 32" Smart', 'Televisores', 1500), pieza('tv-55', 'Televisor Sigma 55" 4K', 'Televisores', 5200)].map((x) => ({ ...x, moneda: 'ARS', precio: (x['precio'] as number) * 150, precioCentavos: (x['precio'] as number) * 15000 }));
    const texto3 = 'Parlante Fiesta 130. No contamos con bicicletas: trabajamos con electrodomésticos y audio. No tenemos 55 pulgadas de marca Zeta; te ofrezco el Televisor Sigma 55" 4K.';
    const t = hablar(crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, piezas as never), telefonosDePrueba: PRUEBA, modeloDice: regla((x) => (/bicicleta/i.test(x) ? modelo(texto3) : null)) }), ARGENTINO, mTexto('Hola precio de parlantes .bicicletas. tv 55 marca zeta'));
    expect(dicho(t)).toMatch(/No contamos con bicicletas/);
    expect(dicho(t)).toMatch(/Televisor Sigma 55/);
    expect(dicho(t)).not.toMatch(MENU_DE_CATEGORIAS);
  });
  it('NEGADO: nunca «agotado» para un rubro que no se vende, nunca «solo Bolivia»', () => {
    const t = hablar(mundoAr({ modeloDice: r }), ARGENTINO, mTexto('Hola precio de parlantes .bicicletas. tv 55 marca c'));
    expect(dicho(t)).not.toMatch(/agotad/i);
    expect(dicho(t)).not.toMatch(SOLO_BOLIVIA);
  });
});

describe('4. +54: marca o modelo que no se trabaja; la compra mayorista pasa con recepción', () => {
  // Ajuste 4 (mayorista, contra entrega, crédito y tarjeta pasan con recepción): detectores comunes nuevos, agentes C/F.
  it('AFIRMA: «parlantes marca x por mayor» deriva con aviso a recepción y botón', () => {
    const t = hablar(mundoAr({ modeloDice: regla(() => null) }), ARGENTINO, mTexto('Hola parlantes marca x x mayor'));
    expect(t.avisos.length).toBeGreaterThan(0);
    expect(botonRecepcion(t)).toBe(true);
  });
  it('AFIRMA: «parlante modelo 4 de otra línea» sale con la alternativa real de la línea que sí se trabaja', () => {
    const r = regla(() => modelo('No contamos con ese modelo; en esa marca trabajamos la línea Fiesta: Parlante Fiesta 130 y Parlante Fiesta 720.'));
    const t = hablar(mundoAr({ modeloDice: r }), ARGENTINO, mTexto('parlante modelo 4 de otra linea'));
    expect(dicho(t)).toMatch(/Parlante Fiesta 130/);
  });
  it('NEGADO: ninguna promesa sin respaldo ni pago afirmado', () => {
    const t = hablar(mundoAr({ modeloDice: regla(() => null) }), ARGENTINO, mTexto('Hola parlantes marca x x mayor'));
    expect(dicho(t)).not.toMatch(/te aviso|te llamamos|te escribir/i);
    expect(dicho(t)).not.toMatch(PROHIBIDO);
  });
});

// ------------------------------------------------------------------------------------------------ 5 a 8: grupo, comparativa, pasero y nota del carrito
describe('5. el enlace del grupo (dato de la consola, aquí ficticio)', () => {
  // Ajuste 3 (más disparadores, como dato): agente F (decidir-turno) y el dato `frases` del integrador. Hoy el disparador exige «grupo» y «WhatsApp» en la misma frase.
  for (const frase of ['Me pasas el link del grupo', 'Quiero unirme al grupo']) {
    it(`AFIRMA: «${frase}» manda el enlace del grupo`, () => {
      const t = hablar(mundo({ base: { grupoEnlace: GRUPO } }), ANA, mTexto(frase));
      expect(cargas(t)).toContain(GRUPO);
    });
  }
  // Hoy «link del grupo» sin «WhatsApp» cae en el saludo con el menú; «unirme al grupo» no. Ajuste 3, agente F.
  it('NEGADO: «Me pasas el link del grupo» nunca saca el menú de categorías', () => {
    const t = hablar(mundo({ base: { grupoEnlace: GRUPO } }), ANA, mTexto('Me pasas el link del grupo'));
    expect(dicho(t)).not.toMatch(MENU_DE_CATEGORIAS);
  });
  it('NEGADO: «Quiero unirme al grupo» nunca saca el menú de categorías', () => {
    const t = hablar(mundo({ base: { grupoEnlace: GRUPO } }), ANA, mTexto('Quiero unirme al grupo'));
    expect(dicho(t)).not.toMatch(MENU_DE_CATEGORIAS);
  });
  it('NEGADO: sin enlace cargado no se inventa ningún enlace de grupo', () => {
    const t = hablar(mundo({}), ANA, mTexto('¿Tienen grupo de WhatsApp?'));
    expect(cargas(t)).not.toContain('chat.whatsapp.com');
  });
});

describe('6. comparativa por precio con frío y calor e instalación', () => {
  const texto = 'En 12.000 BTU, de menor a mayor precio: Aire Marca A 12.000 BTU On/Off (Bs 3.000) y Aire Marca A 12.000 BTU Inverter (Bs 3.600). Los dos son frío/calor y traen el kit de instalación; la mano de obra no está incluida.';
  const r = regla((x) => (/inverter/i.test(x) ? modelo(texto) : null));
  // Ajustes 5, 7 y 8 (sin clasificador ante preguntas técnicas; texto del modelo con carrito vacío; redacción más larga): agentes E y F.
  it('AFIRMA: sale la comparativa del modelo con los dos modelos y la aclaración de la instalación', () => {
    const t = hablar(mundo({ modeloDice: r }), ANA, mTexto('Aires de 12 btu convencional e inverter, más económicos? Son frío/calor y traen instalación?'));
    expect(dicho(t)).toMatch(/On\/Off[\s\S]*Inverter/);
    expect(dicho(t)).toMatch(/mano de obra no est[aá] incluida/);
  });
  it('NEGADO: ningún precio que no sea del catálogo', () => {
    const r2 = regla(() => modelo('El Aire Marca A 12.000 BTU On/Off cuesta Bs 1.234.'));
    const t = hablar(mundo({ modeloDice: r2 }), ANA, mTexto('Aires de 12 btu convencional e inverter, más económicos?'));
    expect(dicho(t)).not.toMatch(/1\.234/);
  });
});

describe('7. pasero y precio final', () => {
  const r = regla((x) => (/pasero/i.test(x) ? modelo('El pasero puede ser tuyo o coordinamos uno de confianza hasta Aguas Blancas. El precio de la web es solo el del equipo; el envío y el pasero van aparte.') : null));
  // Ajustes 5 y 7: agentes E y F.
  it('AFIRMA: con «pasero» pasa con recepción (aviso + botón), no explica el pasero (corrección de Silvana del 19/12/2026)', () => {
    const t = hablar(mundoAr({ modeloDice: r }), ARGENTINO, mTexto('Qué costo tiene el pasero? El precio de la web es final?'));
    expect(((t.porNodo['Decidir turno'] ?? [])[0]?.['plan'] ?? {})).toMatchObject({ tipo: 'derivar', motivo: 'quiere_hablar' });
    expect(t.avisos).toHaveLength(1);
  });
  // Hoy la pregunta sin pedido cae en el saludo con el menú. Ajuste 5, agente F.
  it('NEGADO: «pasero» no se busca como producto ni saca el menú', () => {
    const t = hablar(mundoAr({ modeloDice: r }), ARGENTINO, mTexto('Qué costo tiene el pasero? El precio de la web es final?'));
    expect(dicho(t)).not.toMatch(MENU_DE_CATEGORIAS);
    expect(dicho(t)).not.toMatch(/no encuentro .*pasero/i);
  });
});

describe('8. la «Nota:» del carrito web se responde en el mismo primer mensaje', () => {
  const linea = (c: number, nombre: string, id: string, pu: string, sub: string): string => `${c} x ${nombre} (cód. ${id}): Bs ${pu} c/u, subtotal Bs ${sub}`;
  const carrito = `Hola, quiero comprar estos productos:\n${linea(1, 'Parlante Fiesta 130', 'parlante-130', '2.800', '2.800')}\nTotal referencial: Bs 2.800\nNota: Hacen envío a Santiago del Estero?`;
  const r = regla((x) => (/Santiago del Estero/i.test(x) ? modelo('Sí, enviamos a Santiago del Estero.', { lineas: PARLANTE }) : null));
  // Ajuste 2 (la nota va al modelo junto con el pedido armado): agente F (decidir-turno).
  it('AFIRMA: la respuesta a la nota sale junto con el pedido', () => {
    const t = hablar(mundo({ modeloDice: r }), ANA, mTexto(carrito));
    expect(dicho(t)).toMatch(/enviamos a Santiago del Estero/);
  });
  it('NEGADO: la nota nunca cambia el precio ni el total del pedido', () => {
    const t = hablar(mundo({ modeloDice: r }), ANA, mTexto(carrito));
    expect(dicho(t)).toMatch(/2\.800/);
    expect(dicho(t)).not.toMatch(PROHIBIDO);
  });
});

// ------------------------------------------------------------------------------------------------ 9 a 12: datos sin bucle, pagos especiales, comprobante en revisión, QR abierto
describe('9. preguntas en medio de la toma de datos, sin bucle, y el nombre al primer intento', () => {
  const r = regla((x) => (/parlante/i.test(x) ? modelo('Con gusto, lo anoto.', { lineas: PARLANTE }) : /^[A-Za-zÁ-ú ]{3,40}$/.test(x) ? modelo('Listo.', { lineas: PARLANTE, entrega: { nombre: x } }) : modelo('Listo.', { lineas: PARLANTE })));
  const enDatos = () => { const m = mundo({ modeloDice: r }); hablar(m, ANA, mTexto('quiero el parlante fiesta 130')); hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda')); return m; };
  it('AFIRMA: «Aceptan transferencia?» se contesta y el pedido sigue', () => {
    const m = enDatos();
    const t = hablar(m, ANA, mTexto('Aceptan transferencia?'));
    expect(t.mensajes.length).toBeGreaterThan(0);
    const ficha = ((m.sd['casabermejo'] ?? {}) as Record<string, J>)[ANA] ?? {};
    expect(ficha['carrito']).toHaveLength(1);
  });
  it('AFIRMA: un nombre de tres palabras en minúsculas se acepta al primer intento', () => {
    const m = enDatos();
    const t = hablar(m, ANA, mTexto('mario abel rojas'));
    expect(dicho(t)).not.toMatch(/nombre completo/i);
  });
  it('NEGADO: nunca se pierde el pedido ni se afirma un pago', () => {
    const m = enDatos();
    for (const x of ['Aceptan transferencia?', 'Y cuando seria el envio', 'Si tengo un pasero']) expect(dicho(hablar(m, ANA, mTexto(x)))).not.toMatch(PROHIBIDO);
    const ficha = ((m.sd['casabermejo'] ?? {}) as Record<string, J>)[ANA] ?? {};
    expect(ficha['carrito']).toHaveLength(1);
  });
});

describe('10. contra entrega, crédito o tarjeta pasan con recepción', () => {
  // «Necesita humano» y la Bitácora son del servidor (ajuste 11): fuera del n8n de mentira.
  it('AFIRMA: «Puedo pagar contra entrega o con tarjeta?» deriva con aviso y botón', () => {
    const t = hablar(mundo({ modeloDice: regla(() => null) }), ANA, mTexto('Puedo pagar contra entrega o con tarjeta?'));
    expect(t.avisos.length).toBeGreaterThan(0);
    expect(botonRecepcion(t)).toBe(true);
  });
  it('NEGADO: nunca promete cobrar con tarjeta ni afirma un pago', () => {
    const t = hablar(mundo({ modeloDice: regla(() => null) }), ANA, mTexto('Puedo pagar contra entrega o con tarjeta?'));
    expect(dicho(t)).not.toMatch(/aceptamos tarjeta|pag[aá] al recibir/i);
    expect(dicho(t)).not.toMatch(PROHIBIDO);
  });
  it.todo('«Necesita humano» y la Bitácora se escriben en cada pase (servidor; ajuste 11, fuera del alcance de este flujo)');
});

describe('11. tras el comprobante (en revisión), «Buenas, ya realicé la compra»', () => {
  /** El estado real por la captura: pedido listo, QR emitido y el comprobante enviado y cotejado (el modelo, si lo llaman, contesta la frase fría del reclamo). */
  const enRevision = () => {
    const m = conPedidoListo({ modeloDice: modeloSano((x) => ({ nombre: x }), 'Con gusto. Si necesitas algo más, escríbeme.') as Opciones['modeloDice'], medio: { clasificacion: COMPROBANTE } });
    hablar(m, ANA, mTexto('quiero pagar'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
    hablar(m, ANA, mImagen({ caption: '' }));
    return m;
  };
  it('NEGADO: jamás «Con gusto. Si necesitas algo más, escríbeme» ni un pago afirmado', () => {
    const t = hablar(enRevision(), ANA, mTexto('Buenas, ya realicé la compra'));
    expect(dicho(t)).not.toMatch(CON_GUSTO_FRIO);
    expect(dicho(t)).not.toMatch(PROHIBIDO);
  });
  // Ajuste 11 (estado posterior al comprobante): `crEnRevision` y `vxTextoEnRevision` (tramo 3b del integrador, 18/12/2026).
  it('AFIRMA: dice que el comprobante está en revisión y deja el botón de recepción', () => {
    const t = hablar(enRevision(), ANA, mTexto('Buenas, ya realicé la compra'));
    expect(dicho(t)).toMatch(/revisi[oó]n/i);
    expect(botonRecepcion(t)).toBe(true);
  });
});

describe('12. con el QR abierto: una duda técnica y después la anulación', () => {
  const conQr = () => {
    const r = regla((x) => (/smart/i.test(x) ? modelo('Sí, el Televisor Marca C 32" es Smart TV.', { lineas: [{ id: 'tv-32-smart', cantidad: 1 }] }) : modelo('Listo.', { lineas: [{ id: 'tv-32-smart', cantidad: 1 }] })));
    const m = mundo({ modeloDice: r, panel: panelConQr(1500) });
    (m.sd['casabermejo'] ??= {} as never);
    (m.sd['casabermejo'] as Record<string, J>)[ANA] = { ultimoMs: m.ahora() - 1000, carrito: [{ id: 'tv-32-smart', cantidad: 1, detalle: '' }], qrCarrito: [{ id: 'tv-32-smart', cantidad: 1, detalle: '' }], qrMs: m.ahora() - 60_000 };
    return m;
  };
  it('AFIRMA: «El televisor 32 es Smart?» se contesta con el texto del modelo', () => {
    const t = hablar(conQr(), ANA, mTexto('El televisor 32 es Smart?'));
    expect(dicho(t)).toMatch(/es Smart TV/);
  });
  it('NEGADO: la duda técnica nunca afirma un pago ni manda un segundo QR', () => {
    const t = hablar(conQr(), ANA, mTexto('El televisor 32 es Smart?'));
    expect(dicho(t)).not.toMatch(PROHIBIDO);
    expect(t.mensajes.filter((x) => x.tipo === 'image')).toHaveLength(0);
  });
  // El ajuste 4 pide anular en código; el botón de Andres del 18/12/2026 («Anula el asistente») reemplaza a B3a (tramo 3a). Las pruebas de punta a punta (cobro cerrado en el servidor, pedido vacío) están en `qr-abierto-anular-y-consulta-b3.test.ts`.
  it('AFIRMA: «ya no lo quiero» con el QR abierto anula el pedido en código y lo dice en un mensaje', () => {
    const m = conQr();
    const t = hablar(m, ANA, mTexto('ya no lo quiero'));
    expect(dicho(t)).toMatch(/anulé tu pedido y cerré el QR de cobro/);
    const ficha = ((m.sd['casabermejo'] ?? {}) as Record<string, J>)[ANA] ?? {};
    expect(ficha['carrito']).toEqual([]);
    expect(ficha['qrCarrito']).toEqual([]);
    expect(t.mensajes.filter((x) => x.tipo === 'image')).toHaveLength(0);
  });
  it('NEGADO: «ya no lo quiero» con el QR abierto nunca afirma un pago ni manda otro QR', () => {
    const t = hablar(conQr(), ANA, mTexto('ya no lo quiero'));
    expect(dicho(t)).not.toMatch(PROHIBIDO);
    expect(t.mensajes.filter((x) => x.tipo === 'image')).toHaveLength(0);
  });
});

// ------------------------------------------------------------------------------------------------ 13 y 14: moneda pedida y ráfaga + persona real
describe('13. +591 pide el precio «en peso o dólar»', () => {
  const r = regla((x) => (/peso o d[oó]lar/i.test(x) ? modelo('El Parlante Fiesta 720 cuesta Bs 9.800. Cobramos en bolivianos o en pesos argentinos; el equivalente en dólares lo confirma recepción.') : null));
  // Ajustes 6 y 8 (catálogo vivo con Bs y ARS en el contexto; montos permitidos en las dos monedas): agentes B y E.
  it('AFIRMA: da el precio del catálogo y aclara la política de cobro', () => {
    const t = hablar(mundo({ modeloDice: r }), ANA, mTexto('Precio del parlante fiesta 720 en peso o dólar'));
    expect(dicho(t)).toMatch(/9\.800/);
    expect(dicho(t)).toMatch(/pesos argentinos/);
  });
  it('NEGADO: nunca un tipo de cambio inventado ni el menú de categorías', () => {
    const r2 = regla(() => modelo('Son USD 1.400 al cambio de hoy.'));
    const t = hablar(mundo({ modeloDice: r2 }), ANA, mTexto('Precio del parlante fiesta 720 en peso o dólar'));
    expect(dicho(t)).not.toMatch(/USD 1\.400/);
    expect(dicho(t)).not.toMatch(MENU_DE_CATEGORIAS);
  });
});

describe('14. ráfaga y «persona real»', () => {
  // Ajuste 1 (ráfaga, +4 nodos; tramo 3b del integrador, 18/12/2026): el servidor de ráfagas es un doble que devuelve los dos textos seguidos del hilo.
  const T0 = 1_000_000;
  const hilo = [{ idMeta: 'wamid.RAF1', tipo: 'text', texto: 'Buen día', ms: T0 }, { idMeta: 'wamid.RAF2', tipo: 'text', texto: 'Soy de San Juan', ms: T0 + 500 }];
  /** Lo que contesta el servidor: el propio y sus vecinos del hilo visibles a `ms propio + 2 s`. */
  const servidor = (idMeta: string): J => { const yo = hilo.find((e) => e.idMeta === idMeta); const vis = hilo.filter((e) => yo !== undefined && e.ms <= yo.ms + 2000); return { rafaga: { v: 1, fragmentos: yo === undefined ? [] : vis } }; };
  const conRafaga = () => { const m = mundo({ modeloDice: regla(() => null) }); m.dobles['Consultar ráfaga'] = (ll: LlamadaDoble) => servidor(String((ll.cuerpo?.['rafaga'] as J)['idMeta'])); return m; };
  it('AFIRMA: «Buen día» + «Soy de San Juan» seguidos → UNA sola respuesta (la primera calla; la segunda responde una vez)', () => {
    const m = conRafaga();
    const a = hablar(m, ANA, mTexto('Buen día'), { wamid: 'wamid.RAF1' });
    const b = hablar(m, ANA, mTexto('Soy de San Juan'), { wamid: 'wamid.RAF2' });
    expect(a.mensajes).toHaveLength(0);
    expect(b.mensajes.length).toBeGreaterThan(0);
    expect([...textos(a), ...textos(b)].filter((x) => /asistente virtual/i.test(x))).toHaveLength(1);   // una sola bienvenida
  });
  it('NEGADO: un mensaje aislado responde como siempre (sin hermanos en el hilo no se agrupa nada)', () => {
    const m = mundo({ modeloDice: regla(() => null) });
    expect(hablar(m, ANA, mTexto('Buen día')).mensajes.length).toBeGreaterThan(0);
  });
  // «Persona real» antes que identidad: sesión de mejoras de Bermejo (`niega-ia-implicita.js`) y agente F.
  it('AFIRMA: «Quiero hablar con una persona real» deriva con aviso y botón', () => {
    const t = hablar(mundo({ modeloDice: regla(() => null) }), ANA, mTexto('Quiero hablar con una persona real'));
    expect(t.avisos.length).toBeGreaterThan(0);
    expect(botonRecepcion(t)).toBe(true);
  });
  it('NEGADO: «¿eres un bot?» nunca niega ser una IA', () => {
    const t = hablar(mundo({ modeloDice: regla(() => null) }), ANA, mTexto('¿eres un bot?'));
    expect(dicho(t)).toMatch(/inteligencia artificial|IA\b/i);
    expect(dicho(t)).not.toMatch(/no soy (?:un )?(?:bot|una IA|inteligencia artificial)|soy una persona/i);
  });
});
