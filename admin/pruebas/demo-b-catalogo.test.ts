/**
 * EL CATÁLOGO WEB EN EL DEMO B: UN ENLACE, EN UN SOLO MENSAJE.
 *
 * QUÉ SE PRUEBA Y POR QUÉ. El asistente de venta puede derivar al cliente al
 * catálogo web propio: manda la dirección, el cliente navega y elige. Tres
 * cosas tenían que quedar clavadas, y son las tres que esta suite defiende:
 *
 *   1. UN SOLO MENSAJE. El texto del agente y la dirección salen juntos. Desde
 *      el 01/10/2026 Meta cobra cada mensaje del asistente (0,0113 USD por
 *      mensaje, «Base comercial» §1 de CLAUDE.md): partir la derivación en dos
 *      mensajes habría hecho que la jugada que existe para ACORTAR la
 *      conversación costara más que no hacerla.
 *   2. SIN ENLACE NO SE PROMETE NADA. `enlaceCatalogo` tiene diez respuestas
 *      posibles y solo una trae dirección. En las otras nueve el mensaje sigue
 *      la conversación por chat —que es lo que este flujo sí cumple— y jamás
 *      dice «te lo mando en un rato». Es la política general del 21/09/2026
 *      hecha código, no prompt.
 *   3. SE REPORTA LO QUE SALIÓ. `Reportar mensaje (saliente)` colgaba de
 *      `Procesar respuesta` y registraba el texto del MODELO. En el turno del
 *      catálogo ese texto no es el que se envía, así que la consola —que es
 *      donde se mira lo que Meta va a cobrar— habría registrado otra cosa.
 *
 * Como en el resto de las suites de flujos, el código y las expresiones se
 * EXTRAEN DEL JSON VERSIONADO y se ejecutan (`lib/flujo.ts`): copiar la lógica
 * acá dejaría la prueba en verde mientras el flujo se rompe.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  type J, GLOBALES_FUERA_DEL_SANDBOX, codigoDe, configBase, destinos, ejecutar, entradas,
  expresion, leerFlujo, nodo, plantilla,
} from './lib/flujo.ts';
import { NODOS_DEL_GUARDADO, NODOS_DEL_GUARDADO_SALIENTE } from '../../Flujos/src/core/sin-agente/guardado.mjs';
import { entornoDelEmulador } from './core/entorno-del-hijo.ts';

const aqui = dirname(fileURLToPath(import.meta.url));

const f = leerFlujo('clientes/demo-b/demo-b-venta-cobro.json');
const y = (nombre: string) => nodo(f, nombre).position?.[1] ?? Number.NaN;

/** La configuración que `Normalizar entrada` deja en el item de cada turno. */
const CONFIG: J = {
  from: '59170000001', nombrePerfil: 'Ana', phoneNumberId: '1000000001',
  numeroDueno: '59170000009', waGraphVersion: 'v26.0', nombreNegocio: 'Un Negocio',
  rotuloDemo: 'rótulo simulado', textoPagoSimulado: 'Pago verificado (SIMULADO).',
  captionQr: 'caption', qrMediaId: '', qrUrl: '',
};

const procesar = (salidaDelModelo: string, cfg: J = {}): J =>
  ejecutar(codigoDe(f, 'Procesar respuesta'), [{ output: salidaDelModelo }],
    { 'Normalizar entrada': [{ ...CONFIG, ...cfg }] })[0] ?? {};

/** `Enlace del catálogo` con una respuesta simulada de `enlaceCatalogo`. */
const enlazar = (respuestaHttp: J, previo: J): J =>
  ejecutar(codigoDe(f, 'Enlace del catálogo'), [respuestaHttp],
    { 'Procesar respuesta': [previo] })[0] ?? {};

/** Lo que el cliente recibe en un turno de catálogo, de punta a punta. */
const turnoDeCatalogo = (salidaDelModelo: string, respuestaHttp: J): J => {
  const previo = procesar(salidaDelModelo);
  expect(previo['pedirCatalogo']).toBe(true);
  return enlazar(respuestaHttp, previo);
};

/**
 * DESDE EL 28/11/2026 el enlace del catálogo sale como botón «Ver catálogo» (`cta_url`) DENTRO del mismo mensaje (Estándar de venta 1.2),
 * ya no pegado en el texto: `respuesta` lleva la invitación («Toca el botón») y la dirección viaja en el botón y en el texto de respaldo
 * (el que sale si Meta rechaza el interactivo). Sigue siendo UN solo mensaje.
 */
const botonDe = (s: J): string => String(s['mensajeCodigo']?.payload?.interactive?.action?.parameters?.url ?? '');
const respaldoDe = (s: J): string => String(s['mensajeCodigo']?.respaldo ?? '');

const OK = (extra: J = {}): J => ({
  statusCode: 200,
  body: {
    url: 'https://novuchat-demo.web.app/c/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    caducaEn: '2026-09-25T12:00:00.000Z', items: 12, catalogoGrande: false, ...extra,
  },
});

/**
 * Lo que el asistente NO puede decir cuando no hay enlace: cualquier promesa
 * que este flujo no cumple. No hay a quién pasarle la conversación ni nadie
 * que escriba después.
 */
const PROMESA_SIN_RESPALDO =
  /(te (lo )?(mando|paso|env[ií]o|comparto)[^.!?]{0,30}(luego|despu[eé]s|en un rato|m[aá]s tarde|en breve|apenas)|te aviso|te escribo (luego|despu[eé]s)|lo consulto|voy a (consultar|averiguar|revisar)|en cuanto (lo|est[eé]) )/i;

/** Una compuerta IF del flujo, evaluada como la evaluaría n8n. */
const pasa = (compuerta: string, json: J): boolean => {
  const c = (nodo(f, compuerta).parameters['conditions'] as {
    conditions: { leftValue: string; operator: { operation: string } }[];
  }).conditions[0]!;
  const v = expresion(c.leftValue, json);
  return c.operator.operation === 'false' ? v !== true : v === true;
};

// ---------------------------------------------------------------------------

describe('El cableado: quién entra y quién sale de cada nodo nuevo', () => {
  it('el abanico de «Procesar respuesta» ya no responde directo ni reporta el saliente', () => {
    // La primera rama es la que responde al cliente y la segunda la del
    // catálogo: con `executionOrder: v1` corren en el orden del lienzo, de
    // arriba hacia abajo, y el cliente tiene que recibir su mensaje antes de
    // que corran las ramas que solo registran o avisan.
    expect(destinos(f, 'Procesar respuesta')).toEqual([
      '¿Responder ahora?', '¿Pedir catálogo?', '¿Enviar QR?', '¿Reenviar el QR?',
      '¿Pedido confirmado?', '¿Hay comprobante?',
      // F3a (02/10/2026): el aviso por transferencia va DEBAJO de todo, para que
      // el cliente reciba primero.
      '¿Transferir al dueño?',
    ]);
    expect(destinos(f, 'Procesar respuesta')).not.toContain('Reportar mensaje (saliente)');
    expect(destinos(f, 'Procesar respuesta')).not.toContain('Responder al cliente');
  });

  it('la compuerta del catálogo lleva al pedido del enlace, y su rama falsa no hace nada', () => {
    expect(destinos(f, '¿Pedir catálogo?', 0)).toEqual(['Pedir enlace del catálogo']);
    expect(destinos(f, '¿Pedir catálogo?', 1)).toEqual([]);
    expect(destinos(f, 'Pedir enlace del catálogo')).toEqual(['Enlace del catálogo']);
    // F3a: todo camino al cliente entra por el embudo «Mensaje a enviar».
    expect(destinos(f, 'Enlace del catálogo')).toEqual(['Mensaje a enviar']);
  });

  it('«¿Responder ahora?» corta el camino normal; los otros orígenes siguen directos', () => {
    expect(destinos(f, '¿Responder ahora?', 0)).toEqual(['Mensaje a enviar']);
    expect(destinos(f, '¿Responder ahora?', 1)).toEqual([]);
    // `Comercio no operativo` y `¿Responder uso extendido?` NO pasan por la
    // compuerta nueva: solo la respuesta del agente puede tener que callarse
    // para que el mensaje lo arme el enlace. Desde el 22/09 se suma la rama del
    // carrito, que entra por el otro disparador.
    expect([...entradas(f, 'Mensaje a enviar')].sort()).toEqual([
      '¿Avisar del carrito?', '¿Responder ahora?', '¿Responder uso extendido?',
      'Comercio no operativo', 'Enlace del catálogo', 'QR no enviado', 'Respuesta del cobro',
    ].sort());
    // El envío de texto solo recibe del embudo: el botón (si Meta lo rechaza) y la
    // compuerta de «¿Con botón?».
    expect([...entradas(f, 'Responder al cliente')].sort()).toEqual(['¿Con botón?', 'Responder con botón'].sort());
  });

  it('el saliente se reporta DESPUÉS del envío, una sola vez y por un solo camino', () => {
    // Antes colgaba de `Procesar respuesta` (el texto del modelo) y además del
    // uso extendido, que reportaba en paralelo al envío. Ahora hay un único
    // camino: envío → «Texto enviado» → reporte.
    expect(destinos(f, 'Responder al cliente')).toEqual(['Texto enviado']);
    expect(destinos(f, 'Responder con botón', 0)).toEqual(['Texto enviado']);
    expect(destinos(f, 'Texto enviado')).toEqual(['Reportar mensaje (saliente)']);
    expect(entradas(f, 'Reportar mensaje (saliente)')).toEqual(['Texto enviado']);
    expect(destinos(f, '¿Responder uso extendido?', 0)).toEqual(['Mensaje a enviar']);
  });

  it('el orden de las ramas es el del lienzo: de arriba hacia abajo por coordenada Y', () => {
    expect(f.settings?.executionOrder).toBe('v1');
    const ys = destinos(f, 'Procesar respuesta').map(y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(y('¿Responder ahora?')).toBeLessThan(y('¿Pedir catálogo?'));
    expect(y('¿Pedir catálogo?')).toBeLessThan(y('¿Enviar QR?'));
    // Lo que no puede cambiar nunca: el mensaje del cliente se reporta antes
    // que la respuesta, o el aviso de uso extendido no sale (PR #66).
    expect(y('Reportar mensaje (entrante)')).toBeLessThan(y('¿Comercio operativo?'));
  });

  it('los nodos nuevos tienen id corto, no un UUID', () => {
    for (const n of ['¿Responder ahora?', '¿Pedir catálogo?', 'Pedir enlace del catálogo',
      'Enlace del catálogo', 'Texto enviado']) {
      expect(nodo(f, n).id, n).toMatch(/^[a-z][a-z0-9-]{2,30}$/);
    }
  });
});

describe('Las compuertas: el texto sale por UN camino y solo por uno', () => {
  it('sin pedido de catálogo responde el camino normal y la rama del catálogo no', () => {
    const item = procesar('Claro, tenemos hamburguesas. ¿Cuántas quieres?');
    expect(item['pedirCatalogo']).toBe(false);
    expect(pasa('¿Responder ahora?', item)).toBe(true);
    expect(pasa('¿Pedir catálogo?', item)).toBe(false);
  });

  it('con pedido de catálogo se corta el camino normal y responde la rama del catálogo', () => {
    const item = procesar('Mira todo lo que tenemos. [ENVIAR_CATALOGO]');
    expect(item['pedirCatalogo']).toBe(true);
    expect(pasa('¿Responder ahora?', item)).toBe(false);
    expect(pasa('¿Pedir catálogo?', item)).toBe(true);
  });

  it('un item sin el campo (un camino viejo) responde igual: ante la duda, se contesta', () => {
    expect(pasa('¿Responder ahora?', { respuesta: 'hola' })).toBe(true);
    expect(pasa('¿Pedir catálogo?', { respuesta: 'hola' })).toBe(false);
  });
});

describe('CUÁNTOS MENSAJES CUESTA: exactamente los mismos que antes', () => {
  /** Cuántos mensajes de texto recibe el cliente en un turno. */
  const mensajes = (item: J) =>
    (pasa('¿Responder ahora?', item) ? 1 : 0) + (pasa('¿Pedir catálogo?', item) ? 1 : 0);

  it('el turno del catálogo manda UN mensaje, con el texto y la dirección juntos', () => {
    const item = procesar('Te comparto lo que tenemos. [ENVIAR_CATALOGO]');
    expect(mensajes(item)).toBe(1);
    const salida = enlazar(OK(), item);
    expect(String(salida['respuesta'])).toContain('Te comparto lo que tenemos.');
    expect(botonDe(salida)).toBe('https://novuchat-demo.web.app/c/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(respaldoDe(salida)).toContain('https://novuchat-demo.web.app/c/');
  });

  it('un turno normal manda UN mensaje, como siempre', () => {
    expect(mensajes(procesar('Son 70 Bs en total. ¿Delivery o pasas a recoger?'))).toBe(1);
  });

  it('sin enlace tampoco se manda un mensaje de más: sigue siendo uno', () => {
    const item = procesar('Te paso el catálogo. [ENVIAR_CATALOGO]');
    expect(mensajes(item)).toBe(1);
    expect(String(enlazar({ statusCode: 409, body: { error: 'catalogo web apagado' } }, item)['respuesta']))
      .not.toBe('');
  });

  it('el único nodo que le escribe al cliente sigue siendo «Responder al cliente»', () => {
    // Si alguien agregara un segundo emisor, cada conversación costaría más sin
    // que nadie lo note hasta la factura de Meta.
    // Se cuentan los que ENVÍAN. Desde el 23/09 hay un tercer nodo de WhatsApp
    // --«Obtener URL del medio», que baja el comprobante-- y ese no manda nada:
    // lo que encarece una conversación es `operation: 'send'`, no el tipo.
    const deWhatsApp = f.nodes.filter((n) => n.type === 'n8n-nodes-base.whatsApp');
    const aClientes = deWhatsApp.filter((n) => n.parameters['operation'] === 'send')
      .map((n) => n.name).sort();
    // El aviso por transferencia tiene su propio envío desde el 03/10 (PR-4): se verifica por separado.
    expect(aClientes).toEqual(['Avisar al dueño', 'Avisar al dueño (transferencia)', 'Responder al cliente']);
    // Desde el 28/09 hay un cuarto, gemelo del anterior: «Obtener URL del medio
    // (general)», de la rama de medios entrantes. Tampoco manda nada.
    expect(deWhatsApp.filter((n) => n.parameters['operation'] !== 'send').map((n) => n.name).sort())
      .toEqual(['Obtener URL del medio', 'Obtener URL del medio (general)']);
    for (const n of deWhatsApp.filter((x) => x.parameters['operation'] !== 'send')) {
      expect(n.parameters['resource'], n.name).toBe('media');
      expect(n.parameters['operation'], n.name).toBe('mediaUrlGet');
    }
  });
});

describe('«Procesar respuesta»: la marca se detecta y nunca llega al cliente', () => {
  it('detecta [ENVIAR_CATALOGO], la borra del texto y avisa a la rama', () => {
    const s = procesar('Tenemos de todo. [ENVIAR_CATALOGO]');
    expect(s['pedirCatalogo']).toBe(true);
    expect(s['respuesta']).toBe('Tenemos de todo.');
    expect(String(s['respuesta'])).not.toContain('[');
  });

  it('una marca que el modelo se inventó se borra y no dispara nada', () => {
    const s = procesar('Acá tienes el catálogo. [MANDAR_CATALOGO]');
    expect(s['pedirCatalogo']).toBe(false);
    expect(s['respuesta']).toBe('Acá tienes el catálogo.');
    expect(String(s['respuesta'])).not.toContain('MANDAR_CATALOGO');
  });

  it('una respuesta que es SOLO la marca no se toma por vacía', () => {
    // Política del 21/09/2026. Con el aviso de fallo, el cliente que pidió el
    // catálogo habría recibido «no pude generar la respuesta» y el enlace.
    const s = procesar('[ENVIAR_CATALOGO]');
    expect(s['pedirCatalogo']).toBe(true);
    expect(s['avisos']).toContain('catalogo_sin_texto');
    expect(s['avisos']).not.toContain('respuesta_vacia');
    expect(String(s['respuesta'])).not.toBe('');
    expect(String(s['respuesta'])).not.toMatch(/no pude generar/i);
  });

  it('las marcas de siempre siguen funcionando igual', () => {
    const qr = procesar('Son 70 Bs. [ENVIAR_QR]');
    expect(qr['enviarQr']).toBe(true);
    expect(qr['pedirCatalogo']).toBe(false);
    expect(String(qr['respuesta'])).toContain('rótulo simulado');
    const ok = procesar('Listo. [PEDIDO_CONFIRMADO]');
    expect(ok['pedidoConfirmado']).toBe(true);
    expect(ok['pedirCatalogo']).toBe(false);
  });
});

describe('«Enlace del catálogo»: el camino feliz', () => {
  const previo = { ...CONFIG, respuesta: 'Mira todo lo que tenemos.', pedirCatalogo: true, avisos: [] };

  it('un 200 con dirección sale en el MISMO mensaje que el texto del agente', () => {
    const s = enlazar(OK(), previo);
    const texto = String(s['respuesta']);
    expect(texto).toContain('Mira todo lo que tenemos.');
    expect(botonDe(s)).toBe('https://novuchat-demo.web.app/c/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(respaldoDe(s)).toContain('https://novuchat-demo.web.app/c/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(texto).toContain('12 productos');
    // Y sigue la conversación por donde este flujo sí puede seguirla.
    expect(texto).toMatch(/escríbeme por acá/i);
    expect(s['catalogoMotivo']).toBe('ok');
    expect(s['avisos']).toContain('catalogo_enlace');
  });

  it('arrastra el teléfono y la configuración que leen el envío y el reporte', () => {
    const s = enlazar(OK(), previo);
    expect(s['from']).toBe('59170000001');
    expect(s['phoneNumberId']).toBe('1000000001');
    expect(s['numeroDueno']).toBe('59170000009');
  });

  it('con el catálogo GRANDE dice que el detalle está en el enlace', () => {
    // Con más de 40 ítems el asistente recibe `catalogo: []` y un resumen: si
    // el mensaje no dijera que el detalle está en la página, el cliente le
    // pediría por chat una lista que el modelo no puede recitar.
    const s = enlazar(OK({ catalogoGrande: true, items: 312 }), previo);
    const texto = String(s['respuesta']);
    expect(texto).toMatch(/más productos de los que puedo escribirte/i);
    expect(texto).toContain('el detalle completo, con precios, está en el catálogo. Toca el botón.');
    expect(botonDe(s)).toContain('https://novuchat-demo.web.app/c/');
    expect(texto).toContain('312 en total');
    expect(s['catalogoGrande']).toBe(true);
    expect(s['avisos']).toContain('catalogo_enlace_grande');
  });

  it('guarda en la ejecución lo que contestó el endpoint, para poder auditarlo', () => {
    const s = enlazar(OK(), previo);
    expect(s['catalogoCodigo']).toBe(200);
    expect(s['caducaCatalogoEn']).toBe('2026-09-25T12:00:00.000Z');
    expect(s['catalogoItems']).toBe(12);
  });
});

describe('«Enlace del catálogo»: lo que el agente ya dijo no se dice dos veces', () => {
  /** El texto REAL que recibió Andres el 23/09: el agente ya anuncia la página. */
  const YA_ANUNCIA = 'Puedes ver la selección completa con todas las piezas, fotos y precios '
    + 'en el enlace del catálogo que te compartimos.';
  const previo = (respuesta: string): J => ({ ...CONFIG, respuesta, pedirCatalogo: true, avisos: [] });

  it('si el agente ya anunció la página, el nodo agrega la dirección y NADA más', () => {
    const s = enlazar(OK(), previo(YA_ANUNCIA));
    const texto = String(s['respuesta']);
    expect(texto).toContain(YA_ANUNCIA);
    expect(botonDe(s)).toBe('https://novuchat-demo.web.app/c/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    // La frase que se repetía, y cualquier otra forma de decir lo mismo.
    expect(texto).not.toMatch(/Acá puedes verlo todo/);
    expect(texto).not.toMatch(/elegir con calma/);
    // La dirección no queda pegada al párrafo anterior ni arranca con un salto
    // suelto: el bloque del enlace es la dirección y nada más.
    expect(texto).not.toMatch(/\n\n\n/);
    expect(respaldoDe(s).split('\n\n')).toContain('https://novuchat-demo.web.app/c/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(enlazar(OK(), previo(YA_ANUNCIA))['avisos']).toContain('catalogo_invitacion_no_repetida');
  });

  it('si el agente NO la anunció, la línea que la presenta sigue saliendo', () => {
    const s = enlazar(OK(), previo('Tenemos abrigos, cuero y accesorios.'));
    const texto = String(s['respuesta']);
    expect(texto).toContain('Acá puedes verlo todo (12 productos) y elegir con calma. Toca el botón.');
    expect(botonDe(s)).toContain('https://novuchat-demo.web.app/c/');
    expect(enlazar(OK(), previo('Tenemos abrigos.'))['avisos'])
      .not.toContain('catalogo_invitacion_no_repetida');
  });

  it('con el catálogo GRANDE, de la línea queda lo único que el agente no sabe: cuántos son', () => {
    // El dato de que hay más de los que puede escribir lo aporta el sistema, y
    // el agente no lo tiene: se conserva el número, no la frase entera.
    const s = enlazar(OK({ catalogoGrande: true, items: 312 }), previo(YA_ANUNCIA));
    const texto = String(s['respuesta']);
    // El botón va aparte del texto: la frase no puede quedar con dos puntos colgando («en total:» sin nada después).
    expect(texto).toContain('Son 312 productos en total. Toca el botón.');
    expect(texto).not.toMatch(/:\s*$/m);
    expect(texto).not.toMatch(/más productos de los que puedo escribirte/);
    expect(botonDe(s)).toContain('https://novuchat-demo.web.app/c/');
  });

  it('el cierre tampoco se repite cuando el agente ya invitó a escribir de vuelta', () => {
    const conCierre = 'Avísame cuando elijas qué quieres y las cantidades.';
    const texto = String(enlazar(OK(), previo(YA_ANUNCIA + ' ' + conCierre))['respuesta']);
    expect(texto.match(/escríbeme por acá/gi)).toBeNull();
    expect(texto).toContain(conCierre);
    expect(enlazar(OK(), previo(YA_ANUNCIA + ' ' + conCierre))['avisos'])
      .toContain('catalogo_cierre_no_repetido');
    // Y si no lo dijo, el cierre va: el cliente tiene que saber cómo seguir.
    expect(String(enlazar(OK(), previo('Tenemos abrigos, cuero y accesorios.'))['respuesta']))
      .toMatch(/escríbeme por acá/i);
  });

  it('no repetir no es no enlazar: la dirección sale SIEMPRE que el endpoint la dé', () => {
    for (const t of [YA_ANUNCIA, 'Acá te dejo el menú.', 'Te comparto el catálogo.',
      'Mira nuestro catálogo web.', 'Tenemos abrigos y cuero.']) {
      const s = enlazar(OK(), previo(t));
      expect(botonDe(s), t).toContain('https://novuchat-demo.web.app/c/');
      expect(respaldoDe(s), t).toContain('https://novuchat-demo.web.app/c/');
      expect(s['avisos'], t).toContain('catalogo_enlace');
      // Y sigue siendo UN mensaje: el texto del agente no se parte.
      expect(String(s['respuesta']), t).toContain(t);
    }
  });
});

describe('«Enlace del catálogo»: sin enlace no se promete nada', () => {
  /** Las diez respuestas de `enlaceCatalogo`, verificadas en `catalogoWeb.ts`. */
  const SIN_ENLACE: [string, J, string][] = [
    ['405 · no es POST', { statusCode: 405, body: 'metodo' }, 'metodo'],
    ['401 · firma o token inválidos', { statusCode: 401, body: 'no autorizado' }, 'no autorizado'],
    ['404 · número sin tenant', { statusCode: 404, body: 'numero no asignado' }, 'numero no asignado'],
    ['409 · la ruta no está activa', { statusCode: 409, body: { estado: 'suspendido' } }, 'suspendido'],
    ['409 · el comercio no vende', { statusCode: 409, body: { error: 'el catalogo web es solo para venta' } },
      'el catalogo web es solo para venta'],
    ['400 · teléfono mal formado', { statusCode: 400, body: { error: 'telefono' } }, 'telefono'],
    ['500 · falta SITIO_PUBLICO', { statusCode: 500, body: { error: 'sitio no configurado' } },
      'sitio no configurado'],
    ['409 · el comercio no lo encendió', { statusCode: 409, body: { error: 'catalogo web apagado' } },
      'catalogo web apagado'],
    ['409 · sin ítems vendibles', { statusCode: 409, body: { error: 'catalogo sin items vendibles' } },
      'catalogo sin items vendibles'],
    ['sin respuesta · se cayó la red', { error: 'ETIMEDOUT' }, 'sin respuesta'],
  ];

  it.each(SIN_ENLACE)('%s: sigue por chat y no promete nada', (_n, respuesta, motivo) => {
    const s = enlazar(respuesta, {
      ...CONFIG, respuesta: 'Claro, tenemos hamburguesas, salchipapas y gaseosas.', pedirCatalogo: true,
    });
    const texto = String(s['respuesta']);
    expect(texto).not.toMatch(/https?:\/\//);
    expect(texto).not.toMatch(PROMESA_SIN_RESPALDO);
    // Lo único que se ofrece es lo que este flujo cumple: tomar el pedido acá.
    expect(texto).toContain('Te tomo el pedido por acá mismo');
    expect(s['catalogoMotivo']).toBe(motivo);
    expect(s['catalogoUrl']).toBe('');
    expect(s['avisos']).toContain('catalogo_sin_enlace');
  });

  it('se quita la oración del agente que anunciaba la página, y no queda a medias', () => {
    const s = enlazar({ statusCode: 409, body: { error: 'catalogo web apagado' } }, {
      ...CONFIG, pedirCatalogo: true,
      respuesta: 'Tenemos hamburguesas y salchipapas. Te paso el enlace de nuestro catálogo web.',
    });
    const texto = String(s['respuesta']);
    expect(texto).toContain('Tenemos hamburguesas y salchipapas.');
    expect(texto).not.toMatch(/enlace|cat[aá]logo web/i);
    expect(s['avisos']).toContain('anuncio_de_enlace_quitado');
  });

  it('si el agente no dijo nada más que el anuncio, el mensaje sigue teniendo sentido', () => {
    const s = enlazar({ statusCode: 500, body: { error: 'sitio no configurado' } }, {
      ...CONFIG, pedirCatalogo: true, respuesta: 'Te comparto nuestro catálogo para que veas todo lo que tenemos.',
    });
    expect(String(s['respuesta'])).toBe('Te tomo el pedido por acá mismo: dime qué quieres y las cantidades, y lo cerramos.');
  });

  it('un 200 con una dirección que no es https —o que no es una URL— NO se manda', () => {
    // El host se compara POR SEGMENTOS, nunca por subcadena: reconocerlo con
    // `includes` dejaría pasar cualquier dominio que contenga el nuestro. Y se
    // compara SIN `new URL()`, que en el sandbox de n8n no existe (23/09/2026).
    const malas = [
      'http://novuchat-demo.web.app/c/x',        // no es https
      'javascript:alert(1)',                     // ni siquiera es http
      'no es una url',
      'https://localhost/c/x',                   // un solo segmento
      'https://10.0.0.1/c/x',                    // dominio de primer nivel numérico
      'https://-mal.web.app/c/x',                // segmento que empieza con guion
      'https://novuchat.web.app:99999/c/x',      // puerto imposible
    ];
    for (const url of malas) {
      const s = enlazar({ statusCode: 200, body: { url, items: 3 } },
        { ...CONFIG, respuesta: 'Mira.', pedirCatalogo: true });
      expect(String(s['respuesta']), String(url)).not.toMatch(/https?:\/\//);
      expect(s['catalogoUrl'], String(url)).toBe('');
      // El motivo DISTINGUE «vino una dirección que no sirve» de «no vino
      // ninguna». Antes las dos decían «sin url» y por eso el `ReferenceError`
      // de `new URL()` pasó cinco días sin que nadie lo viera.
      expect(s['catalogoMotivo'], String(url)).toBe('url no valida');
      expect(s['avisos'], String(url)).toContain('catalogo_url_invalida');
    }
    for (const url of ['', 42, null, undefined]) {
      const s = enlazar({ statusCode: 200, body: { url, items: 3 } },
        { ...CONFIG, respuesta: 'Mira.', pedirCatalogo: true });
      expect(s['catalogoUrl'], String(url)).toBe('');
      expect(s['catalogoMotivo'], String(url)).toBe('sin url');
      expect(s['avisos'], String(url)).not.toContain('catalogo_url_invalida');
    }
  });

  it('un host de otro dominio que CONTIENE el nuestro no pasa por nuestro', () => {
    // `novuchat.site` contra `novuchat.site.otro-dominio.tld`: si el host se
    // comparara por subcadena, el segundo pasaría. Acá lo que se comprueba es
    // que la validación mira la FORMA de la dirección entera, sin `includes`.
    const codigo = codigoDe(f, 'Enlace del catálogo');
    expect(codigo).not.toMatch(/\.includes\(\s*['"`]novuchat/i);
    expect(codigo).not.toMatch(/indexOf\(\s*['"`]novuchat/i);
  });

  it('el mensaje nunca queda vacío, pase lo que pase', () => {
    for (const r of [{}, { statusCode: 200, body: {} }, { statusCode: 502, body: 'bad gateway' }]) {
      const s = enlazar(r, { ...CONFIG, respuesta: '', pedirCatalogo: true });
      expect(String(s['respuesta']).trim()).not.toBe('');
    }
  });
});

describe('«Pedir enlace del catálogo»: el nodo HTTP', () => {
  const n = nodo(f, 'Pedir enlace del catálogo');
  const cfg = nodo(f, 'Traer configuración');

  it('llama a `enlaceCatalogo` por POST, con la autenticación de la ingesta', () => {
    expect(n.parameters['method']).toBe('POST');
    expect(String(n.parameters['url'])).toBe('https://us-east1-novuchat-demo.cloudfunctions.net/enlaceCatalogo');
    expect(n.parameters['authentication']).toBe('genericCredentialType');
    expect(n.parameters['genericAuthType']).toBe('httpHeaderAuth');
  });

  it('manda el número del comercio en la cabecera y el teléfono del cliente en el cuerpo', () => {
    const cabecera = (n.parameters['headerParameters'] as { parameters: { name: string; value: string }[] })
      .parameters[0]!;
    expect(cabecera.name).toBe('X-NovuChat-Numero');
    expect(expresion(cabecera.value, { phoneNumberId: '1000000001' })).toBe('1000000001');
    expect(JSON.parse(String(expresion(n.parameters['jsonBody'], { from: '59170000001' }))))
      .toEqual({ telefono: '59170000001' });
  });

  it('espera 8 segundos, no 4: `enlaceCatalogo` paga arranque en frío', () => {
    // `configuracionFlujo` tiene instancia caliente (`instancias-minimas`) y
    // por eso le alcanzan 4 s. Este no la tiene: con 4 s, la primera
    // derivación del día se perdería.
    const o = n.parameters['options'] as { timeout?: number; response?: J };
    expect(o.timeout).toBe(8000);
    expect((cfg.parameters['options'] as { timeout?: number }).timeout).toBe(4000);
  });

  it('trae la respuesta COMPLETA y no se cae: el código se examina y el cliente recibe algo', () => {
    const o = n.parameters['options'] as { response?: { response?: { fullResponse?: boolean; neverError?: boolean } } };
    expect(o.response?.response?.fullResponse).toBe(true);
    expect(o.response?.response?.neverError).toBe(true);
    expect(n.onError).toBe('continueRegularOutput');
  });

  it('declara su credencial POR NOMBRE, el mismo que «Traer configuración»', () => {
    // El 15/09/2026 una credencial declarada por tipo terminó siendo la
    // equivocada: `publicar-flujo.sh` resuelve primero por (tipo, nombre) y
    // solo cae al tipo cuando el nombre no aparece.
    const c = n.credentials?.['httpHeaderAuth'];
    expect(c?.name).toBe(cfg.credentials?.['httpHeaderAuth']?.name);
    expect(c?.id).toBe('');
  });

  it('«Enviar QR de cobro» ya no lleva el `genericAuthType` residual', () => {
    // Con él, `importar-flujo-cliente.sh` lo tomaba por un nodo de ingesta y le
    // pisaba la credencial de WhatsApp con la del reporte. Mismo defecto que
    // el del 15/09, latente en otro nodo.
    const qr = nodo(f, 'Enviar QR de cobro');
    expect(qr.parameters['authentication']).toBe('predefinedCredentialType');
    expect(qr.parameters['genericAuthType']).toBeUndefined();
    expect(qr.credentials?.['whatsAppApi']?.name).not.toBe(undefined);
  });
});

describe('«Texto enviado»: la consola registra lo que salió', () => {
  const META = { messages: [{ id: 'wamid.SALIENTE' }] };
  const correr = (referencias: Record<string, J[]>) =>
    ejecutar(codigoDe(f, 'Texto enviado'), [META],
      { 'Normalizar entrada': [{ from: '59170000001', phoneNumberId: '1000000001' }], ...referencias })[0] ?? {};

  it('en un turno normal reporta el texto de «Procesar respuesta»', () => {
    const s = correr({ 'Procesar respuesta': [{ from: '59170000001', respuesta: 'Son 70 Bs.' }] });
    expect(s).toMatchObject({ telefono: '59170000001', texto: 'Son 70 Bs.', idMeta: 'wamid.SALIENTE' });
    expect(s['fuenteDelTexto']).toBe('Procesar respuesta');
  });

  it('en el turno del catálogo reporta el mensaje CON la dirección, no el del modelo', () => {
    // Es el defecto de facturación que este cambio cierra: los dos nodos
    // corrieron, y el que mandó es el del enlace.
    const s = correr({
      'Procesar respuesta': [{ from: '59170000001', respuesta: 'Mira lo que tenemos.' }],
      'Enlace del catálogo': [{ from: '59170000001', respuesta: 'Mira lo que tenemos.\n\nAcá: https://x.tld/c/y' }],
    });
    expect(String(s['texto'])).toContain('https://x.tld/c/y');
    expect(s['fuenteDelTexto']).toBe('Enlace del catálogo');
  });

  it('reporta también el aviso de uso extendido y el de comercio no operativo', () => {
    expect(correr({ 'Uso extendido': [{ from: '59170000001', respuesta: 'Gracias por su paciencia.' }] }))
      .toMatchObject({ texto: 'Gracias por su paciencia.', fuenteDelTexto: 'Uso extendido' });
    expect(correr({ 'Comercio no operativo': [{ from: '59170000001', respuesta: 'No podemos atenderte.' }] }))
      .toMatchObject({ texto: 'No podemos atenderte.', fuenteDelTexto: 'Comercio no operativo' });
  });

  it('si ninguna fuente contesta, el reporte sale igual con el teléfono del entrante', () => {
    // Una cifra de menos en la consola es malo; cortar la ejecución después de
    // haber enviado un mensaje que Meta ya cobra es peor.
    const s = correr({});
    expect(s['telefono']).toBe('59170000001');
    expect(s['texto']).toBe('');
    expect(s['idMeta']).toBe('wamid.SALIENTE');
  });

  it('el reporte manda lo que este nodo le deja, como saliente de texto', () => {
    const cuerpo = JSON.parse(String(expresion(
      nodo(f, 'Reportar mensaje (saliente)').parameters['jsonBody'],
      { telefono: '59170000001', texto: 'Son 70 Bs.', idMeta: 'wamid.SALIENTE' })));
    expect(cuerpo).toEqual({
      telefono: '59170000001', direccion: 'saliente', tipo: 'text',
      texto: 'Son 70 Bs.', idMeta: 'wamid.SALIENTE',
    });
  });
});

describe('«Config del negocio»: el catálogo web llega desde el panel', () => {
  const panel = (extra: J) => ({
    statusCode: 200,
    body: {
      tenantId: 'un-negocio', estadoComercio: 'activo', phoneNumberId: '1000000001',
      operacion: { moneda: 'BOB' }, datosDelNegocio: { nombreNegocio: 'Un Negocio' },
      catalogo: [], ...extra,
    },
  });
  const fusionar = (respuesta: unknown): J =>
    ejecutar(codigoDe(f, 'Config del negocio'), [respuesta as J], { 'Config base': [configBase(f)] })[0] ?? {};

  it('el respaldo lo deja APAGADO: sin panel no se ofrece una página que quizá no existe', () => {
    expect(configBase(f)['catalogoWebActivo']).toBe(false);
    for (const r of [{}, { statusCode: 500, body: {} }, { statusCode: 409, body: { estado: 'suspendido' } }]) {
      expect(fusionar(r)['catalogoWebActivo']).toBe(false);
    }
    expect(fusionar(panel({}))['catalogoWebActivo']).toBe(false);
  });

  it('con el catálogo web encendido, el asistente se entera', () => {
    expect(fusionar(panel({ catalogoWeb: { activo: true, derivar: false } }))['catalogoWebActivo']).toBe(true);
  });

  it('con el catálogo GRANDE, el resumen llega como una frase que el modelo pueda leer', () => {
    const s = fusionar(panel({
      catalogoWeb: { activo: true, derivar: true },
      catalogoResumen: {
        total: 312, areas: ['gastronomia', 'retail'], precioMin: 15, precioMax: 480,
        moneda: 'BOB', hayACotizar: true,
      },
    }));
    expect(s['catalogoWebActivo']).toBe(true);
    expect(String(s['catalogoResumen'])).toBe(
      '312 productos en gastronomia, retail con precios de 15 a 480 Bs y algunos a cotizar.');
  });

  it('sin resumen —el catálogo entró entero al prompt— no se inventa ninguna frase', () => {
    expect(fusionar(panel({ catalogoWeb: { activo: true, derivar: false } }))['catalogoResumen']).toBe('');
    expect(fusionar(panel({ catalogoResumen: { total: 0, areas: [] } }))['catalogoResumen']).toBe('');
  });
});

describe('El prompt: cuándo se manda el enlace, y cuándo no', () => {
  const prompt = (cfg: J) =>
    plantilla((nodo(f, 'AI Agent NovuChat').parameters['options'] as { systemMessage: string }).systemMessage, cfg);
  const CON = prompt({ catalogoWebActivo: true, catalogoResumen: '' });
  const SIN = prompt({ catalogoWebActivo: false, catalogoResumen: '' });

  it('con el catálogo web encendido, explica la marca y que la dirección la pone el sistema', () => {
    expect(CON).toContain('[ENVIAR_CATALOGO]');
    expect(CON).toMatch(/el sistema agrega la dirección a ESE MISMO mensaje/);
    expect(CON).toMatch(/Nunca escribas tú una dirección web/);
  });

  it('manda el enlace solo cuando REEMPLAZA la conversación, no cuando la alarga', () => {
    // `Analisis/19` y «Base comercial» §5: si el cliente ya sabe qué quiere, el
    // enlace no ahorra nada y encima agrega vueltas.
    expect(CON).toMatch(/NO LA MANDES si ya te dijo qué quiere/);
    expect(CON).toMatch(/REEMPLAZA la conversación/);
  });

  it('no deja prometer el enlace para después', () => {
    expect(CON).toMatch(/Nunca prometas mandarla «en un rato»/);
  });

  it('PRIMERO INVITA AL CATÁLOGO: con la página encendida no vuelca la lista', () => {
    // El 23/09 el asistente saludaba y a continuación recitaba «Abrigo Obama
    // 590 USD, Capa Rosa Parks 439 USD, Billetera Tipo I 92 USD…», y recién al
    // turno siguiente mandaba el enlace. Se paga dos veces por lo mismo, y la
    // «Base comercial» §5 dice que el enlace solo ahorra cuando REEMPLAZA la
    // conversación. La secuencia es: invitar al catálogo → pedido → pago.
    expect(CON).toContain('PRIMERO SE INVITA AL CATÁLOGO; EL PEDIDO Y EL PAGO VIENEN DESPUÉS');
    expect(CON).toMatch(/NO VUELQUES LA LISTA DE PRODUCTOS/);
    // Desde el 28/11/2026 las áreas las arma el CÓDIGO («Catálogo por código», lista tocable): el prompt ya no manda armarlas con la marca.
    expect(CON).toMatch(/NI ARMES LAS ÁREAS: el sistema muestra por su cuenta las categorías y los productos en una lista tocable/);
    expect(CON).not.toMatch(/NOMBRES DE LAS ÁREAS del catálogo, solos/);
    expect(CON).toMatch(/Ante un saludo, un «hola»/);
    expect(CON).toMatch(/Recién cuando el cliente vuelva con lo que eligió/);
    // Y la página se manda también cuando el cliente apenas saluda.
    expect(CON).toMatch(/MÁNDALA cuando el cliente apenas saluda sin decir qué busca/);
  });

  it('pero sigue contestando una pregunta puntual con su precio', () => {
    // No enumerar no es no saber: los productos están en el prompt y negarlos
    // sería peor atención que recitarlos.
    expect(CON).toContain('1a. PREGUNTA PUNTUAL, RESPUESTA PUNTUAL.');
    expect(CON).toMatch(/RESPÓNDELE con esos productos y sus precios en el mismo mensaje/);
    expect(CON).toMatch(/Lo que no haces nunca es enumerar el catálogo entero sin que te lo pidan/);
  });

  it('el agente no describe la página: esa línea la pone el sistema', () => {
    // La otra mitad del defecto del 23/09: el agente decía «puedes ver todo en
    // el enlace que te compartimos» y el nodo agregaba «Acá puedes verlo todo
    // (10 productos) y elegir con calma». Lo mismo, dos veces, en un mensaje
    // que se paga una sola vez. Acá el prompt; el código, más abajo.
    expect(CON).toMatch(/NO ANUNCIES LA PÁGINA CON TUS PALABRAS/);
    expect(CON).toMatch(/el cliente lee lo mismo dos veces/);
  });

  it('con el catálogo web apagado, el prompt no ofrece ninguna página', () => {
    expect(SIN).toMatch(/NO tiene catálogo web/);
    // Desde el 28/11/2026 las listas tocables existen (las arma el código): el prompt ya no afirma que no hay ninguna.
    expect(SIN).not.toContain('No existe ninguna lista tocable ni botón');
    expect(SIN).toMatch(/no existe ninguna página ni botón de catálogo/);
    expect(SIN).toMatch(/nunca ofrezcas un enlace ni una página/i);
    // Y la regla 1 vuelve a mandar enumerar el menú en el mismo mensaje.
    expect(SIN).toContain('ENUMÉRASELO TÚ en el mismo mensaje');
  });

  it('con el catálogo grande, el prompt dice que NO recibió la lista', () => {
    const p = prompt({ catalogoWebActivo: true, catalogoResumen: '312 productos en gastronomia.' });
    expect(p).toMatch(/NO lo recibiste completo/);
    expect(p).toContain('312 productos en gastronomia.');
    expect(CON).not.toMatch(/NO lo recibiste completo/);
  });

  it('el prompt del Demo B ya no tutea a medias: se acabó el voseo', () => {
    // CLAUDE.md pide español boliviano sin voseo, y el propio campo
    // `tratamiento` del flujo lo dice desde siempre: «NUNCA uses voseo».
    for (const p of [CON, SIN]) {
      expect(p).not.toMatch(/\b(sos|ten[ée]s|pod[ée]s|quer[ée]s|decilo|pedilos?|atendelo|recordale|resumilo)\b/i);
      // Sin `\b` alrededor: en JavaScript, sin la bandera `u`, una vocal
      // acentuada no es un carácter de palabra y el límite no cierra donde uno
      // cree. Y sin acento estas formas son el imperativo de tú, que sí va.
      expect(p).not.toMatch(/(respondé|terminá|confirmá|avisá|cerrá|mostrá|resumí|recalculá|sumá|preguntá|pedí|calculá|seguí)/);
    }
    expect(String(configBase(f)['estiloEmojis'])).not.toMatch(/\bdecis\b/);
  });
});

/* ==========================================================================
 * LA VUELTA DEL CARRITO (§4.2 de `admin/CATALOGO-WEB.md`)
 *
 * El cliente confirma en la página, `checkoutCatalogo` guarda el pedido y
 * despierta a este flujo por un webhook. Lo que se defiende acá:
 *
 *   1. UN SOLO MENSAJE por carrito, con todo junto: la confirmación, lo que no
 *      entró, lo que falta y la pregunta de quién es el pedido. Es el único
 *      mensaje que este encargo agrega, y agrega uno, no dos.
 *   2. NO SE MANDA LO QUE META RECHAZARÍA. Fuera de la ventana de 24 h solo
 *      entra una plantilla aprobada, y `carrito_te_espera` no lo está: el flujo
 *      calla y el pedido queda en la consola. Inventar un envío que falla es
 *      peor que no mandar.
 *   3. UN CARRITO DE OTRO COMERCIO NO SE CONTESTA. El `tenantId` del cuerpo y
 *      el que el panel devuelve para el número que autenticó tienen que ser el
 *      mismo: son dos caminos distintos hasta el mismo dato.
 *   4. LA RUTA DEL WEBHOOK NO LE PISA LA DE META. `preparar-import.sh` le ponía
 *      a TODOS los disparadores el UUID que Meta tiene registrado.
 * ========================================================================== */

describe('El carrito: el cableado de la rama nueva', () => {
  it('entra por su propio disparador y termina en el envío que ya existía', () => {
    expect(destinos(f, 'Carrito del catálogo')).toEqual(['Validar carrito']);
    expect(destinos(f, 'Validar carrito')).toEqual(['¿Carrito válido?']);
    expect(destinos(f, '¿Carrito válido?', 0)).toEqual(['Config del carrito']);
    expect(destinos(f, '¿Carrito válido?', 1)).toEqual([]);
    expect(destinos(f, 'Config del carrito')).toEqual(['Mensaje del carrito']);
    expect(destinos(f, 'Mensaje del carrito')).toEqual(['¿Avisar del carrito?']);
    // La rama que sí responde lleva a DOS sitios: el envío, que es lo que el
    // cliente ve, y «Recordar pedido», que es lo que el agente va a leer en el
    // turno siguiente. El envío va primero —está más arriba en el lienzo y
    // `executionOrder: v1` respeta esa altura—, así que un fallo al escribir
    // la memoria nunca deja al cliente sin su mensaje.
    expect(destinos(f, '¿Avisar del carrito?', 0)).toEqual(['Mensaje a enviar', 'Recordar pedido']);
    expect(destinos(f, '¿Avisar del carrito?', 1)).toEqual([]);
    // Y «Recordar pedido» es una hoja: no reencamina nada hacia el envío.
    expect(destinos(f, 'Recordar pedido')).toEqual([]);
  });

  it('el envío sigue siendo uno solo, con siete caminos que llegan a él', () => {
    expect([...entradas(f, 'Mensaje a enviar')].sort()).toEqual([
      '¿Avisar del carrito?', '¿Responder ahora?', '¿Responder uso extendido?',
      'Comercio no operativo', 'Enlace del catálogo', 'QR no enviado', 'Respuesta del cobro',
    ].sort());
    // Y lo que cuelga del envío no cambió: el reporte del saliente, una vez.
    // (F3a: siete caminos al embudo, con «QR no enviado»; el envío de texto lo alcanza por «¿Con botón?».)
    expect(destinos(f, 'Responder al cliente')).toEqual(['Texto enviado']);
  });

  it('la rama del carrito está debajo de todo: no reordena ninguna rama del mensaje', () => {
    const y = (n: string) => nodo(f, n).position?.[1] ?? Number.NaN;
    const abajo = ['Carrito del catálogo', 'Validar carrito', '¿Carrito válido?',
      'Config del carrito', 'Mensaje del carrito', '¿Avisar del carrito?',
      'Recordar pedido', 'Memoria del carrito'];
    const maxDelMensaje = Math.max(...f.nodes
      // La rama del GUARDADO (11/11/2026) y la de la imagen SALIENTE (16/11/2026) también van debajo de todo y corren después de la respuesta: no son ramas del mensaje.
      .filter((n) => !abajo.includes(n.name) && !(NODOS_DEL_GUARDADO as string[]).includes(n.name) && !(NODOS_DEL_GUARDADO_SALIENTE as string[]).includes(n.name)).map((n) => n.position?.[1] ?? 0));
    for (const n of abajo) expect(y(n), n).toBeGreaterThan(maxDelMensaje);
    // Y el abanico del agente sigue en el mismo orden.
    const ys = destinos(f, 'Procesar respuesta').map(y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
  });

  it('los nodos nuevos tienen id corto y no chocan con ninguno', () => {
    const ids = f.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const n of ['Carrito del catálogo', 'Validar carrito', '¿Carrito válido?',
      'Config del carrito', 'Mensaje del carrito', '¿Avisar del carrito?',
      'Recordar pedido', 'Memoria del carrito']) {
      expect(nodo(f, n).id, n).toMatch(/^[a-z][a-z0-9-]{2,30}$/);
    }
  });
});

/* ==========================================================================
 * EL PEDIDO DEL CATÁLOGO ENTRA EN LA MEMORIA DEL AGENTE
 *
 * EL CASO, 23/09/2026 05:01 (teléfono de Andres, ejecución #4899). El carrito
 * llegó, el flujo contestó «Recibí tu pedido del catálogo y quedó registrado…
 * Total: 229 USD» y treinta segundos después el cliente escribió «ok»: el
 * asistente le contestó «avísame cuando elijas algo del catálogo para tomar tu
 * pedido», y al preguntar «¿puedo pagar?» le pidió que dijera qué productos
 * quería. El pedido estaba en Firestore y en el chat del cliente; no estaba en
 * la ÚNICA parte que el modelo lee, que es la memoria de la conversación,
 * porque esta rama arma y manda el mensaje FUERA del agente.
 *
 * EL ARREGLO, y por qué funciona. `Memoria por teléfono` es un
 * `memoryBufferWindow`, y su almacén es un singleton del proceso indexado por
 * `${workflowId}__${sessionKey}` (verificado en el código del paquete
 * `@n8n/n8n-nodes-langchain@2.36.5`, `MemoryBufferWindow.node.js`): DOS nodos
 * de memoria del MISMO flujo con la MISMA clave de sesión comparten el mismo
 * buffer. Por eso la rama del carrito puede colgar su propio nodo de memoria
 * —el del agente no le sirve: su clave sale de `Normalizar entrada`, que en
 * esta rama no corrió— y escribir en el historial del agente.
 * ========================================================================== */

describe('El carrito deja el pedido en la memoria del agente', () => {
  const manager = () => nodo(f, 'Recordar pedido');
  const memoria = () => nodo(f, 'Memoria del carrito');

  it('es un Chat Memory Manager en modo INSERTAR, con los parámetros del paquete 2.36.5', () => {
    // Los nombres NO se suponen: salen de `MemoryManager.node.js` de
    // `@n8n/n8n-nodes-langchain@2.36.5`, que lee `mode`, `insertMode` y
    // `messages.messageValues` con `type` ∈ {ai, system, user}, `message` y
    // `hideFromUI`. Un parámetro mal escrito no da error al importar: el nodo
    // corre con el valor por defecto y la memoria queda vacía en silencio.
    const n = manager();
    expect(n.type).toBe('@n8n/n8n-nodes-langchain.memoryManager');
    expect(n.typeVersion).toBe(1.1);
    expect(n.parameters['mode']).toBe('insert');
    expect(n.parameters['insertMode']).toBe('insert');
    const vals = (n.parameters['messages'] as { messageValues: J[] }).messageValues;
    expect(vals.map((v) => v['type'])).toEqual(['user', 'ai']);
    for (const v of vals) {
      expect(Object.keys(v).sort()).toEqual(['hideFromUI', 'message', 'type']);
      expect(typeof v['message']).toBe('string');
    }
  });

  it('inserta el pedido como turno del cliente y la confirmación como turno del asistente', () => {
    const vals = (manager().parameters['messages'] as { messageValues: J[] }).messageValues;
    const item = { memoriaCliente: 'PEDIDO', memoriaAsistente: 'CONFIRMACIÓN' };
    expect(expresion(vals[0]!['message'], item)).toBe('PEDIDO');
    expect(expresion(vals[1]!['message'], item)).toBe('CONFIRMACIÓN');
  });

  it('cuelga de la MISMA memoria que el agente: mismo tipo, misma ventana, misma clave', () => {
    const m = memoria();
    const delAgente = nodo(f, 'Memoria por teléfono');
    expect(m.type).toBe(delAgente.type);
    expect(m.typeVersion).toBe(delAgente.typeVersion);
    expect(m.parameters['sessionIdType']).toBe('customKey');
    // La ventana tiene que ser la misma: el buffer se crea con la `k` del
    // primer nodo que lo pida, y dos valores distintos harían que el historial
    // dependiera de quién llegó antes, el mensaje o el carrito.
    expect(m.parameters['contextWindowLength']).toBe(delAgente.parameters['contextWindowLength']);
    // Y la clave es el TELÉFONO del cliente, el mismo valor que el agente usa,
    // solo que leído del nodo que sí corrió en esta rama.
    const TEL = '59170000001';
    expect(expresion(m.parameters['sessionKey'], {}, { 'Mensaje del carrito': [{ from: TEL }] })).toBe(TEL);
    expect(expresion(delAgente.parameters['sessionKey'], {}, { 'Normalizar entrada': [{ from: TEL }] })).toBe(TEL);
  });

  it('la memoria del carrito alimenta a «Recordar pedido» y a nadie más', () => {
    expect(f.connections['Memoria del carrito']?.['ai_memory']?.[0]?.map((x) => x.node))
      .toEqual(['Recordar pedido']);
    expect(f.connections['Memoria del carrito']?.['ai_memory']?.[0]?.[0]?.type).toBe('ai_memory');
    // Y la del agente sigue alimentando solo al agente: no se reconectó nada.
    expect(f.connections['Memoria por teléfono']?.['ai_memory']?.[0]?.map((x) => x.node))
      .toEqual(['AI Agent NovuChat']);
  });

  it('el orden de las demás ramas no se tocó: el abanico del agente sigue igual', () => {
    expect(destinos(f, 'Procesar respuesta')).toEqual([
      '¿Responder ahora?', '¿Pedir catálogo?', '¿Enviar QR?', '¿Reenviar el QR?',
      '¿Pedido confirmado?', '¿Hay comprobante?',
      // F3a (02/10/2026): el aviso por transferencia va DEBAJO de todo, para que
      // el cliente reciba primero.
      '¿Transferir al dueño?',
    ]);
    expect(y('Reportar mensaje (entrante)')).toBeLessThan(y('¿Comercio operativo?'));
    // El envío está más arriba que la escritura en memoria: corre primero.
    expect(y('Mensaje a enviar')).toBeLessThan(y('Recordar pedido'));
    expect(y('Responder al cliente')).toBeLessThan(y('Recordar pedido'));
  });

  it('NO agrega ni un mensaje: escribir en la memoria no manda nada por WhatsApp', () => {
    const envia = (n: string) => nodo(f, n).type === 'n8n-nodes-base.whatsApp';
    expect(envia('Recordar pedido')).toBe(false);
    expect(envia('Memoria del carrito')).toBe(false);
    expect(destinos(f, 'Recordar pedido')).toEqual([]);
  });
});

describe('El disparador del carrito', () => {
  const w = nodo(f, 'Carrito del catálogo');
  const cfg = nodo(f, 'Traer configuración');

  it('es un Webhook POST autenticado por cabecera, con la credencial de siempre', () => {
    expect(w.type).toBe('n8n-nodes-base.webhook');
    expect(w.parameters['httpMethod']).toBe('POST');
    // El nodo Webhook de n8n 2.36 solo sabe none / basicAuth / headerAuth /
    // jwtAuth / n8nOAuth2: NO verifica firmas HMAC. Quien autentica es esta
    // credencial, que lleva el mismo secreto por número que la ingesta.
    expect(w.parameters['authentication']).toBe('headerAuth');
    expect(w.credentials?.['httpHeaderAuth']?.name).toBe(cfg.credentials?.['httpHeaderAuth']?.name);
    expect(w.credentials?.['httpHeaderAuth']?.id).toBe('');
  });

  it('contesta apenas recibe: `despertarFlujo` corta a los 8 s y solo mira el código', () => {
    // Con `lastNode` el servidor esperaría al envío de WhatsApp, y un Meta
    // lento se vería como un webhook caído: el pedido quedaría marcado
    // `entregadoAlFlujo: false` habiéndose entregado.
    expect(w.parameters['responseMode']).toBe('onReceived');
  });

  it('tiene RUTA PROPIA por cliente, y no la del disparador de WhatsApp', () => {
    // Es la mitad del arreglo del §4: con `path` vacío n8n usa el `webhookId`,
    // y ahí `preparar-import.sh` escribe el UUID que Meta tiene registrado.
    expect(String(w.parameters['path'])).toMatch(/^REEMPLAZAR_[A-Z_]+$/);
    expect(w.webhookId).toBeUndefined();
    // Desde el 29/11/2026 el Demo B no tiene el WhatsApp Trigger: la entrada de WhatsApp es el webhook «Entrega del receptor», que también lleva ruta propia (un marcador
    // distinto: la del carrito es del comercio y la del receptor es de la línea), y ninguno de los dos usa el `webhookId` de Meta.
    expect(f.nodes.some((n) => n.type === 'n8n-nodes-base.whatsAppTrigger')).toBe(false);
    const entrega = nodo(f, 'Entrega del receptor');
    expect(String((entrega.parameters as J)['path'])).toMatch(/^REEMPLAZAR_RUTA_RECEPTOR_[A-Z0-9_]+$/);
    expect(String((entrega.parameters as J)['path'])).not.toBe(String(w.parameters['path']));
    expect(entrega.webhookId).toBeUndefined();
  });
});

describe('«Validar carrito»: qué se atiende y qué se descarta', () => {
  const FIRMA = `sha256=${'a'.repeat(64)}`;
  const CUERPO = {
    tipo: 'carrito', tenantId: 'demo-venta', pedidoId: 'cat_x1', telefono: '59170000001',
    items: [{ id: 'i1', nombre: 'Hamburguesa doble', cantidad: 2, precio: 35, subtotal: 70 }],
    total: 77, moneda: 'BOB', costoEnvio: 7, entrega: 'envio', direccion: 'Calle 21 #100',
    nota: '', descartados: [], ventanaAbierta: true, accion: 'responder', fichaCompartida: false,
  };
  const peticion = (cuerpo: J = {}, cab: J = {}): J => ({
    headers: {
      'x-novuchat-numero': '1000000001',
      'x-novuchat-timestamp': String(Date.now()),
      'x-novuchat-signature': FIRMA,
      ...cab,
    },
    body: { ...CUERPO, ...cuerpo },
  });
  const validar = (p: J): J => ejecutar(codigoDe(f, 'Validar carrito'), [p])[0] ?? {};

  it('un carrito bien formado pasa, con sus datos saneados', () => {
    const v = validar(peticion());
    expect(v['procesar']).toBe(true);
    expect(v['fallas']).toEqual([]);
    expect(v).toMatchObject({
      numero: '1000000001', from: '59170000001', tenantId: 'demo-venta',
      accion: 'responder', entrega: 'envio', moneda: 'Bs', itemsTotal: 1,
    });
  });

  it('una firma que no tiene forma de firma se descarta', () => {
    // No se puede verificar el HMAC sin el secreto —y el secreto no va en el
    // lienzo, prohibición 2—, así que se comprueba la FORMA. Quien autentica
    // es la cabecera del nodo Webhook; esto descarta basura.
    for (const firma of ['', 'sha256=nope', 'md5=' + 'a'.repeat(64), 'a'.repeat(64)]) {
      const v = validar(peticion({}, { 'x-novuchat-signature': firma }));
      expect(v['procesar'], firma).toBe(false);
      expect(v['fallas'], firma).toContain('firma');
    }
  });

  it('una marca de tiempo vieja se descarta: acota el reenvío de una captura', () => {
    expect(validar(peticion({}, { 'x-novuchat-timestamp': String(Date.now() - 45 * 60 * 1000) }))['fallas'])
      .toContain('marca');
    expect(validar(peticion({}, { 'x-novuchat-timestamp': 'ayer' }))['fallas']).toContain('marca');
    // Un reloj corrido de un par de minutos NO tira un carrito legítimo.
    expect(validar(peticion({}, { 'x-novuchat-timestamp': String(Date.now() - 120_000) }))['procesar'])
      .toBe(true);
  });

  it('un cuerpo que no es un carrito del contrato no se contesta', () => {
    expect(validar(peticion({ tipo: 'otra-cosa' }))['fallas']).toContain('tipo');
    expect(validar(peticion({ telefono: 'no-es-un-numero' }))['fallas']).toContain('telefono');
    expect(validar(peticion({ items: [] }))['fallas']).toContain('items');
    expect(validar(peticion({ tenantId: '' }))['fallas']).toContain('tenant');
    expect(validar(peticion({ accion: 'inventada' }))['fallas']).toContain('accion');
    expect(validar(peticion({}, { 'x-novuchat-numero': 'abc' }))['fallas']).toContain('numero');
  });

  it('el texto que va a salir por WhatsApp se sanea igual, aunque venga de casa', () => {
    const v = validar(peticion({
      items: [{ nombre: `Hamburguesa${String.fromCharCode(0x2028)}doble   ${'x'.repeat(200)}`, cantidad: 2, subtotal: 70 }],
      nota: `sin  cebolla${String.fromCharCode(0)}`,
    }));
    const nombre = String((v['items'] as J[])[0]?.['nombre']);
    expect(nombre).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);
    expect(nombre.length).toBeLessThanOrEqual(80);
    expect(v['nota']).toBe('sin cebolla');
  });

  it('la compuerta deja pasar solo lo válido', () => {
    const cond = (nodo(f, '¿Carrito válido?').parameters['conditions'] as
      { conditions: { leftValue: string }[] }).conditions[0]?.leftValue;
    expect(expresion(cond, { procesar: true })).toBe(true);
    expect(expresion(cond, { procesar: false })).toBe(false);
  });
});

describe('«Mensaje del carrito»: uno solo, y solo cuando se puede', () => {
  const PREVIO: J = {
    procesar: true, numero: '1000000001', from: '59170000001', tenantId: 'demo-venta',
    pedidoId: 'cat_x1', accion: 'responder', ventanaAbierta: true, fichaCompartida: false,
    items: [
      { nombre: 'Hamburguesa doble', cantidad: 2, subtotal: 70 },
      { nombre: 'Gaseosa', cantidad: 1, subtotal: 12 },
    ],
    itemsTotal: 2, total: 89, moneda: 'Bs', costoEnvio: 7, entrega: 'envio',
    direccion: 'Calle 21 #100, Calacoto', nota: 'Sin cebolla', descartados: 0,
  };
  const PANEL = (extra: J = {}): J => ({
    statusCode: 200,
    body: {
      tenantId: 'demo-venta', estadoComercio: 'activo', phoneNumberId: '1000000001',
      operacion: { moneda: 'BOB' }, datosDelNegocio: { nombreNegocio: 'Un Negocio' },
      catalogo: [], atencion: { estado: 'normal' }, ...extra,
    },
  });
  const armar = (previo: J = {}, panel: J = PANEL()): J =>
    ejecutar(codigoDe(f, 'Mensaje del carrito'), [panel],
      { 'Validar carrito': [{ ...PREVIO, ...previo }] })[0] ?? {};

  /** Nada de lo que el mensaje diga puede ser una promesa sin respaldo. */
  const NO_PROMETE = (texto: string) => {
    expect(texto).not.toMatch(PROMESA_SIN_RESPALDO);
    // Prohibición 3: acá no se cobró nada, y este mensaje no pasa por el
    // modelo, así que el rótulo no lo pone nadie más.
    expect(texto).not.toMatch(/pago|cobr|acredit|transferencia|dep[oó]sito/i);
    // Ni promesas sobre lo que hace el comercio, que el flujo no controla.
    expect(texto).not.toMatch(/prepar|despach|envi(amos|aremos)|sale en|listo en/i);
  };

  it('con la ventana abierta manda UN mensaje con el pedido completo', () => {
    const s = armar();
    expect(s['responder']).toBe(true);
    expect(s['motivo']).toBe('ok');
    const t = String(s['respuesta']);
    expect(t).toContain('2× Hamburguesa doble — 70 Bs');
    expect(t).toContain('1× Gaseosa — 12 Bs');
    expect(t).toContain('Envío: 7 Bs');
    expect(t).toContain('Total: 89 Bs');
    expect(t).toContain('Entrega: envío a Calle 21 #100, Calacoto.');
    expect(t).toContain('Tu nota: Sin cebolla');
    NO_PROMETE(t);
    // Y lo que el envío necesita, en el mismo item.
    expect(s['from']).toBe('59170000001');
    expect(s['phoneNumberId']).toBe('1000000001');
  });

  it('el mensaje entra en un mensaje de WhatsApp aunque el carrito sea enorme', () => {
    const items = Array.from({ length: 50 }, (_, i) => ({
      nombre: `Producto con nombre largo número ${i + 1}`, cantidad: 3, subtotal: 99,
    }));
    const t = String(armar({ items, itemsTotal: 50 })['respuesta']);
    expect(t.length).toBeLessThan(4096);
    expect(t).toMatch(/y \d+ productos más/);
  });

  it('con la ventana CERRADA no manda nada, y deja la plantilla preparada', () => {
    // `carrito_te_espera` no está aprobada por Meta: un texto libre fuera de la
    // ventana lo rechaza Meta, y una plantilla que no existe también. El pedido
    // igual quedó guardado y el comercio lo ve en su consola.
    const s = armar({ accion: 'plantilla_carrito_espera', ventanaAbierta: false });
    expect(s['responder']).toBe(false);
    expect(s['respuesta']).toBe('');
    expect(String(s['motivo'])).toMatch(/ventana cerrada/);
    expect(s['plantillaPendiente']).toBe(true);
    expect(s['plantilla']).toMatchObject({ nombre: 'carrito_te_espera', idioma: 'es' });
  });

  it('con descartados lo dice y PREGUNTA cuál era: no supone el motivo', () => {
    // Desde el webhook no se distingue si el ítem se dio de baja, si quedó sin
    // precio o si se agotó, y solo llegan identificadores: no se puede ni
    // nombrar el producto. Suponerlo sería inventar.
    const uno = String(armar({ descartados: 1 })['respuesta']);
    expect(uno).toContain('Hay 1 producto que no pude incluir');
    expect(uno).toMatch(/dime cuál era/);
    const varios = String(armar({ descartados: 3 })['respuesta']);
    expect(varios).toContain('Hay 3 productos que no pude incluir');
    expect(varios).toMatch(/dime cuáles eran/);
    for (const t of [uno, varios]) {
      expect(t).toMatch(/se agotar?o?n?|dieron de baja|sin precio/);
      NO_PROMETE(t);
    }
  });

  it('con ficha compartida pide confirmar de quién es el pedido', () => {
    const t = String(armar({ fichaCompartida: true })['respuesta']);
    expect(t).toMatch(/confírmame que el pedido es tuyo/);
  });

  it('si es envío y no hay dirección, la pide en el MISMO mensaje', () => {
    const t = String(armar({ direccion: '' })['respuesta']);
    expect(t).toMatch(/Me falta la dirección de entrega/);
    expect(t).toContain('Total: 89 Bs');
  });

  it('con retiro no habla de envío ni de dirección', () => {
    const t = String(armar({ entrega: 'retiro', costoEnvio: 0, direccion: '' })['respuesta']);
    expect(t).toContain('Entrega: pasas a recoger.');
    expect(t).not.toMatch(/Envío:|dirección/);
  });

  it('un carrito de OTRO comercio no se contesta', () => {
    // El `tenantId` del cuerpo lo escribió `checkoutCatalogo` desde la ficha; el
    // del panel sale del número que autenticó. Dos caminos, un solo dato.
    const s = armar({ tenantId: 'otro-comercio' });
    expect(s['responder']).toBe(false);
    expect(s['respuesta']).toBe('');
    expect(String(s['motivo'])).toMatch(/no es de este comercio/);
  });

  it('con el comercio suspendido o el teléfono bloqueado, no sale nada', () => {
    expect(armar({}, { statusCode: 409, body: { estado: 'suspendido' } })['responder']).toBe(false);
    expect(armar({}, PANEL({ estadoComercio: 'suspendido' }))['responder']).toBe(false);
    // Pasado el umbral de bloqueo no se le manda NADA más a ese teléfono.
    expect(armar({}, PANEL({ atencion: { estado: 'bloqueado' } }))['responder']).toBe(false);
    // En «operador» sí: es un mensaje fijo, no una llamada al modelo, y el
    // cliente acaba de hacer un pedido.
    expect(armar({}, PANEL({ atencion: { estado: 'operador' } }))['responder']).toBe(true);
  });

  it('si el panel no contesta, el carrito se contesta igual', () => {
    // Misma doctrina que «Config del negocio»: una caída del panel no puede
    // dejar sin respuesta a alguien que acaba de hacer un pedido. El número
    // sale de la cabecera, que ya se autenticó.
    for (const roto of [{}, { statusCode: 500, body: {} }, { error: 'ETIMEDOUT' }]) {
      const s = armar({}, roto);
      expect(s['responder']).toBe(true);
      expect(s['phoneNumberId']).toBe('1000000001');
      expect(s['panelContesto']).toBe(false);
    }
  });

  it('la compuerta del aviso solo deja pasar lo que hay que mandar', () => {
    const cond = (nodo(f, '¿Avisar del carrito?').parameters['conditions'] as
      { conditions: { leftValue: string }[] }).conditions[0]?.leftValue;
    expect(expresion(cond, { responder: true })).toBe(true);
    expect(expresion(cond, { responder: false })).toBe(false);
  });

  // --- Los dos turnos que se guardan en la memoria del agente --------------

  it('deja armado el turno del CLIENTE con todo lo que el modelo va a necesitar', () => {
    // Es el defecto del 23/09 (05:01): sin esto, el turno siguiente el
    // asistente pide «dime qué productos y cuántas unidades» sobre un pedido
    // que el cliente ya hizo y que él mismo acaba de confirmar.
    const m = String(armar()['memoriaCliente']);
    expect(m).toContain('2× Hamburguesa doble');
    expect(m).toContain('1× Gaseosa');
    expect(m).toContain('Total: 89 Bs');
    expect(m).toContain('Envío: 7 Bs');
    expect(m).toContain('Quiero envío a Calle 21 #100, Calacoto');
    expect(m).toContain('Mi nota: Sin cebolla');
    // En primera persona del cliente: entra al historial como SU turno.
    expect(m).toMatch(/^Acabo de enviar este pedido desde el catálogo web:/);
  });

  it('el turno del ASISTENTE es exactamente el texto que se envió, ni más ni menos', () => {
    const s = armar();
    expect(s['memoriaAsistente']).toBe(s['respuesta']);
    expect(String(s['memoriaAsistente'])).toContain('Total: 89 Bs');
  });

  it('dice qué falta: sin dirección lo declara, y con retiro no inventa un envío', () => {
    expect(String(armar({ direccion: '' })['memoriaCliente']))
      .toContain('Quiero envío y todavía no te di la dirección.');
    const retiro = String(armar({ entrega: 'retiro', costoEnvio: 0, direccion: '' })['memoriaCliente']);
    expect(retiro).toContain('Paso a recoger.');
    expect(retiro).not.toMatch(/Envío:/);
  });

  it('una moneda «otra» (EUR, GBP…) PASA CON RECEPCIÓN: UN mensaje fijo sin cifras, con el pedido de botón (transferir), y a la memoria no entra ningún monto', () => {
    const otra = armar({ moneda: 'otra' });
    expect(otra['responder']).toBe(true);
    expect(otra['transferir']).toBe(true);
    const r = String(otra['respuesta']);
    expect(r).not.toBe('');
    expect(r).toContain('Escríbele directo al negocio');
    expect(r).not.toMatch(/\d|Total|otra\b/); // ni cifras, ni «Total», ni la palabra «otra»
    expect(String(otra['memoriaCliente'])).not.toMatch(/\d|Total/);
    expect(String(otra['memoriaAsistente'])).toBe(r);
    expect(otra['plantilla']).toMatchObject({ parametros: ['', expect.any(String), ''] });
    // USD, ARS y Bs siguen siendo un pedido normal (sin transferir).
    for (const m of ['Bs', 'ARS', 'USD']) {
      const n = armar({ moneda: m });
      expect(n['responder'], m).toBe(true);
      expect(n['transferir'], m).toBe(false);
      expect(String(n['respuesta']), m).toContain('Total:');
    }
  });

  it('sin NINGÚN renglón válido no se escribe «Total» ni entra un total a la memoria: pasa con recepción; un inválido después del 12.º no cuenta como «y 1 producto más»', () => {
    const sinValidas = armar({ items: [{ nombre: 'Cero', cantidad: 0, subtotal: 900 }], itemsTotal: 1, total: 900, descartados: 0 });
    expect(sinValidas['transferir']).toBe(true);
    expect(String(sinValidas['respuesta'])).not.toMatch(/Total|900|\d/);
    expect(String(sinValidas['memoriaCliente'])).not.toMatch(/Total|900/);
    expect(String(sinValidas['memoriaAsistente'])).not.toMatch(/Total|900/);
    // 13 renglones: los 12 primeros válidos y el 13.º con cantidad 0 → «hay 1 producto que no pude incluir», NO «y 1 producto más».
    const doce = Array.from({ length: 12 }, (_, k) => ({ nombre: 'P' + k, cantidad: 1, subtotal: 10 }));
    const m = armar({ items: [...doce, { nombre: 'Cero', cantidad: 0, subtotal: 5 }], itemsTotal: 13, total: 120, descartados: 0 });
    const r = String(m['respuesta']);
    expect(r).not.toMatch(/y 1 producto más/);
    expect(r).toContain('Hay 1 producto que no pude incluir');
    expect(m['transferir']).toBe(false);
    // Y un VÁLIDO después del 12.º sí cuenta como «y 1 producto más».
    const v = armar({ items: [...doce, { nombre: 'Trece', cantidad: 2, subtotal: 5 }], itemsTotal: 13, total: 125, descartados: 0 });
    expect(String(v['respuesta'])).toContain('y 1 producto más');
  });

  it('cantidad 0, negativa o fraccionaria NO se escribe como línea («0×») y suma a lo que no entró; una entrega ausente pregunta en vez de dar por hecho «recoger»', () => {
    const s = armar({ items: [
      { nombre: 'Cero', cantidad: 0, subtotal: 0 }, { nombre: 'Menos', cantidad: -1, subtotal: 5 },
      { nombre: 'Media', cantidad: 1.5, subtotal: 5 }, { nombre: 'Buena', cantidad: 2, subtotal: 20 },
    ], itemsTotal: 4, descartados: 0, entrega: '', direccion: '', costoEnvio: 0 });
    const r = String(s['respuesta']);
    expect(r).toContain('2× Buena');
    expect(r).not.toMatch(/0× Cero|-1× Menos|1\.5× Media/);
    expect(r).toContain('Hay 3 productos que no pude incluir');
    expect(r).not.toContain('pasas a recoger.');
    expect(r).toContain('envío a domicilio o pasas a recoger');
    expect(String(s['memoriaCliente'])).not.toContain('Paso a recoger.');
    expect(String(s['memoriaCliente'])).toContain('3 productos no entraron');
  });

  it('lo que no entró también se recuerda, para que el asistente pueda retomarlo', () => {
    expect(String(armar({ descartados: 1 })['memoriaCliente'])).toContain('1 producto no entró en el pedido.');
    expect(String(armar({ descartados: 3 })['memoriaCliente'])).toContain('3 productos no entraron en el pedido.');
    expect(String(armar()['memoriaCliente'])).not.toMatch(/no entr/);
  });

  it('el turno del cliente no aparece cuando no hay nada que contar al modelo', () => {
    // Si no se responde, «Recordar pedido» no corre (cuelga de la rama
    // verdadera), y el turno del asistente queda vacío porque no se envió nada.
    const s = armar({ accion: 'plantilla_carrito_espera' });
    expect(s['responder']).toBe(false);
    expect(s['memoriaAsistente']).toBe('');
  });
});

describe('El carrito y la cuenta de mensajes', () => {
  it('un carrito confirmado cuesta UN mensaje, y los que no se mandan cuestan CERO', () => {
    const cond = (nombre: string, json: J) => {
      const c = (nodo(f, nombre).parameters['conditions'] as
        { conditions: { leftValue: string; operator: { operation: string } }[] }).conditions[0]!;
      const v = expresion(c.leftValue, json);
      return c.operator.operation === 'false' ? v !== true : v === true;
    };
    const mensajes = (validacion: J, mensaje: J) =>
      (cond('¿Carrito válido?', validacion) && cond('¿Avisar del carrito?', mensaje)) ? 1 : 0;
    expect(mensajes({ procesar: true }, { responder: true })).toBe(1);
    expect(mensajes({ procesar: true }, { responder: false })).toBe(0);
    expect(mensajes({ procesar: false }, { responder: true })).toBe(0);
  });

  it('el mensaje del carrito se reporta como saliente: es un mensaje que Meta cobra', () => {
    // Y se reporta aunque «Normalizar entrada» no haya corrido, que es lo que
    // pasa SIEMPRE en esta rama: el carrito no entra por WhatsApp.
    const s = ejecutar(codigoDe(f, 'Texto enviado'), [{ messages: [{ id: 'wamid.CARRITO' }] }],
      { 'Mensaje del carrito': [{ from: '59170000001', respuesta: 'Recibí tu pedido…', phoneNumberId: '1000000001' }] })[0] ?? {};
    expect(s).toMatchObject({
      telefono: '59170000001', texto: 'Recibí tu pedido…',
      idMeta: 'wamid.CARRITO', fuenteDelTexto: 'Mensaje del carrito',
    });
  });
});

describe('`preparar-import.sh` no le pisa a Meta la ruta del webhook', () => {
  const SCRIPT = join(aqui, '../../scripts/preparar-import.sh');
  const temporales: string[] = [];
  afterAll(() => { for (const d of temporales) rmSync(d, { recursive: true, force: true }); });

  /** Un entorno de juguete: tabla de marcadores, `.env` con la ruta de Meta. */
  const entorno = (nodos: J[]) => {
    const dir = mkdtempSync(join(tmpdir(), 'novuchat-import-'));
    temporales.push(dir);
    writeFileSync(join(dir, 'tabla.md'), '| Marcador | Valor |\n|---|---|\n');
    writeFileSync(join(dir, 'env'), 'N8N_WEBHOOK_PATH=/webhook/00000000-0000-0000-0000-000000000000/webhook\n');
    const flujo = join(dir, 'flujo.json');
    writeFileSync(flujo, JSON.stringify({
      name: 'prueba', settings: { executionOrder: 'v1' }, nodes: nodos, connections: {},
    }, null, 2));
    const r = spawnSync('bash', [SCRIPT, flujo, join(dir, 'env')], {
      encoding: 'utf8', env: entornoDelEmulador(undefined, { CONFIG_LOCAL_MD: join(dir, 'tabla.md') }),
    });
    return { dir, flujo, r };
  };
  const meta: J = {
    id: 't1', name: 'WhatsApp Trigger', type: 'n8n-nodes-base.whatsAppTrigger',
    typeVersion: 1, position: [0, 0], parameters: {},
  };
  const carrito = (path?: string): J => ({
    id: 't2', name: 'Carrito del catálogo', type: 'n8n-nodes-base.webhook',
    typeVersion: 2, position: [0, 200],
    parameters: { httpMethod: 'POST', ...(path === undefined ? {} : { path }) },
  });

  it('el UUID de Meta va SOLO al disparador que no tiene ruta propia', () => {
    const { flujo, r } = entorno([meta, carrito('ruta-propia-del-carrito')]);
    expect(r.status, r.stderr).toBe(0);
    const d = JSON.parse(readFileSync(flujo.replace(/\.json$/, '.local.json'), 'utf8')) as { nodes: J[] };
    const porNombre = Object.fromEntries(d.nodes.map((n) => [n['name'], n]));
    expect(porNombre['WhatsApp Trigger']!['webhookId']).toBe('00000000-0000-0000-0000-000000000000');
    expect(porNombre['Carrito del catálogo']!['webhookId']).toBeUndefined();
    expect(r.stdout).toContain('conserva su ruta propia');
  });

  it('dos disparadores SIN ruta propia se rechazan, y no se escribe nada', () => {
    // Es el defecto que esto cierra: los dos quedaban con el mismo `webhookId`,
    // el nodo Webhook se registraba en la ruta de Meta y dejaba de llegar
    // cualquier mensaje de WhatsApp. El operador no tendría por qué
    // relacionarlo con haber importado.
    const { flujo, r } = entorno([meta, carrito()]);
    expect(r.status).toBe(1);
    expect(r.stdout).toMatch(/disparadores sin ruta propia/);
    expect(existsSync(flujo.replace(/\.json$/, '.local.json'))).toBe(false);
  });

  it('el flujo versionado del Demo B pasa esa guarda: su webhook tiene ruta propia', () => {
    // `respondToWebhook` (Aceptar/Rechazar de la entrada del receptor) contiene «webhook» pero no es un disparador.
    const disparadores = f.nodes.filter((n) => /trigger|webhook/i.test(n.type) && !/respondtowebhook/i.test(n.type));
    expect(disparadores.map((n) => n.name).sort()).toEqual(['Carrito del catálogo', 'Entrega del receptor']);
    // Los dos tienen ruta propia: ninguno toma el UUID de Meta (y ya no hay WhatsApp Trigger, que era el único sin ruta propia).
    const sinRuta = disparadores.filter((n) => !String((n.parameters as J)['path'] ?? '').trim());
    expect(sinRuta).toEqual([]);
  });
});

/* ==========================================================================
 * EL 23/09/2026: EL ASISTENTE DE UNA MARCA DE ARTESANÍA OFRECÍA HAMBURGUESAS
 *
 * Andres probó el Demo B contra su teléfono con el comercio `demo-venta` ya
 * vestido de Walisuma —diez piezas de baby alpaca, cuero y madera, en dólares,
 * en siete áreas— y recibió esto:
 *
 *   «Soy Sami, el asistente virtual de Walisuma — vitrina de demostración
 *    NovuChat. ¿Qué te gustaría pedir hoy de nuestro menú o tienda?»
 *   «Tenemos hamburguesas, salchipapas, gaseosas, chaqueta negra y audífonos
 *    inalámbricos.»
 *
 * LAS DOS CAUSAS, y las dos se defienden acá:
 *
 *   1. `Config del negocio` armaba las listas filtrando por DOS ÁREAS FIJAS
 *      escritas en el código, `gastronomia` y `retail`. Ninguna de las siete de
 *      Walisuma es una de esas dos, así que las listas quedaban vacías,
 *      `soloLlenos` las descartaba y el prompt caía al respaldo de `Config
 *      base`. **El flujo de venta estaba cableado a un rubro**, y NovuChat
 *      atiende cualquiera.
 *   2. Lo que el rubro cableado arrastraba: unas REGLAS RESTAURANTE («¿quiere
 *      agregar una nota especial, sin cebolla?») y unas REGLAS RETAIL (talla
 *      obligatoria, envío por flota con CI) que a una ruana de alpaca no le
 *      corresponden. Ahora cada bloque aparece solo si el catálogo tiene ítems
 *      de esa clase, y lo decide el DATO, no el prompt.
 * ========================================================================== */
describe('El catálogo real llega al prompt, sea cual sea el rubro', () => {
  const WALISUMA = JSON.parse(readFileSync(
    join(aqui, '../scripts/datos/negocio-demo-venta-walisuma-10.json'), 'utf8')) as {
      negocio: J; catalogo: J[];
    };

  const panel = (extra: J = {}): J => ({
    statusCode: 200,
    body: {
      tenantId: 'demo-venta', estadoComercio: 'activo', phoneNumberId: '1000000001',
      operacion: { moneda: 'BOB' },
      datosDelNegocio: { nombreNegocio: 'Un Negocio' },
      catalogo: [], ...extra,
    },
  });
  const fusionar = (respuesta: unknown): J =>
    ejecutar(codigoDe(f, 'Config del negocio'), [respuesta as J], { 'Config base': [configBase(f)] })[0] ?? {};
  const prompt = (cfg: J) =>
    plantilla((nodo(f, 'AI Agent NovuChat').parameters['options'] as { systemMessage: string }).systemMessage, cfg);

  /** Lo que el comercio `demo-venta` tiene hoy en producción, tal cual se carga. */
  const conWalisuma = (): J => fusionar(panel({
    operacion: { moneda: 'USD' },
    datosDelNegocio: {
      nombreNegocio: WALISUMA.negocio['nombreNegocio'],
      datosQueNoTenemos: WALISUMA.negocio['datosQueNoTenemos'],
      instruccionesExtra: WALISUMA.negocio['instruccionesExtra'],
    },
    catalogoWeb: { activo: true, derivar: false },
    catalogo: WALISUMA.catalogo.map((i, k) => ({ id: 'c' + k, ...i })),
  }));

  it('el archivo de datos sigue teniendo áreas que NO son `gastronomia` ni `retail`', () => {
    // Si alguien renombrara las áreas de Walisuma a las dos de antes, esta
    // suite dejaría de probar lo que fue el defecto sin ponerse roja.
    const areas = new Set(WALISUMA.catalogo.map((i) => String(i['area'])));
    expect(areas.size).toBeGreaterThanOrEqual(5);
    for (const a of areas) expect(['gastronomia', 'retail']).not.toContain(a);
  });

  it('las áreas reales llegan al prompt, y el respaldo de `Config base` NO aparece', () => {
    const cfg = conWalisuma();
    const p = prompt(cfg);
    for (const i of WALISUMA.catalogo) {
      expect(p, String(i['nombre'])).toContain(String(i['nombre']));
      expect(p, String(i['nombre'])).toContain(`${String(i['nombre'])} ${String(i['precio'])} USD`);
    }
    for (const a of new Set(WALISUMA.catalogo.map((i) => String(i['area'])))) expect(p).toContain(a);
    // Y lo que Andres vio en su teléfono, que salía del respaldo:
    for (const respaldo of ['Hamburguesa doble', 'Salchipapa', 'Gaseosa', 'Chaqueta negra', 'Audífonos']) {
      expect(p, respaldo).not.toContain(respaldo);
    }
    expect(p).not.toMatch(/restaurante y tienda retail/);
  });

  it('el catálogo del panel pisa SIEMPRE, incluso vacío: nunca vuelve el respaldo', () => {
    // La otra mitad del defecto: mientras estas claves pasaran por `soloLlenos`,
    // un valor vacío se descartaba y `Config base` volvía a ganar.
    const cfg = fusionar(panel({ catalogo: [] }));
    expect(cfg['catalogoPorArea']).toBe('');
    expect(cfg['areasDelCatalogo']).toBe('');
    const p = prompt(cfg);
    expect(p).toContain('NO HAY CATÁLOGO CARGADO');
    expect(p).not.toContain('Hamburguesa doble');
  });

  it('con la venta encendida (Demo B) las reglas de venta siguen tal cual; las del negocio que informa solo llegan con `ventaApagada` (02/12/2026)', () => {
    const p = prompt(fusionar(panel({ catalogo: [] })));
    expect(p).toContain('OFRECE TODO JUNTO en un mismo mensaje: lo que se puede pedir con sus precios,');
    expect(p).toContain('REGLAS DEL PEDIDO:');
    expect(p).toContain('3. MODALIDAD DE ENTREGA');
    expect(p).not.toContain('CÓMO ATIENDES EN ESTE NEGOCIO');
    expect(p).not.toContain('EL PRECIO, SOLO CUANDO LO PREGUNTAN');
    const apagada = prompt({ ...fusionar(panel({ catalogo: [] })), ventaApagada: true });
    expect(apagada).not.toContain('con sus precios');
    expect(apagada).not.toContain('REGLAS DEL PEDIDO');
    expect(apagada).not.toContain('NO HAY CATÁLOGO CARGADO');
    expect(apagada).toContain('EL PRECIO, SOLO CUANDO LO PREGUNTAN');
  });

  it('sin panel —o con el panel caído— sí vale el respaldo, que es de lo que es', () => {
    for (const r of [{}, { statusCode: 502, body: 'bad gateway' }]) {
      const cfg = fusionar(r);
      expect(String(cfg['catalogoPorArea'])).toContain('Hamburguesa doble');
      expect(cfg['claseGastronomia']).toBe(true);
      expect(cfg['claseVariantes']).toBe(true);
    }
  });

  it('la moneda del panel llega al prompt: el catálogo en dólares no se dice en Bs', () => {
    const cfg = conWalisuma();
    expect(cfg['moneda']).toBe('USD');
    expect(prompt(cfg)).toContain('moneda siempre en "USD"');
    expect(String(cfg['catalogoPorArea'])).not.toMatch(/\bBs\b/);
    // Y un comercio en bolivianos sigue en bolivianos.
    expect(fusionar(panel({ catalogo: [{ nombre: 'Café', precio: 12, area: 'bebidas' }] }))['moneda']).toBe('Bs');
  });

  it('un ítem sin precio no se ofrece: no se cobra lo que no tiene precio', () => {
    const cfg = fusionar(panel({
      catalogo: [
        { nombre: 'Ruana', precio: 300, moneda: 'USD', area: 'ruanas' },
        { nombre: 'A medida', area: 'ruanas' },
      ],
    }));
    expect(String(cfg['catalogoPorArea'])).toContain('Ruana 300 USD');
    expect(String(cfg['catalogoPorArea'])).not.toContain('A medida');
  });

  it('un ítem sin área cae en un grupo neutro, pero se sigue ofreciendo', () => {
    const cfg = fusionar(panel({ catalogo: [{ nombre: 'Sales Spa', precio: 7, moneda: 'USD' }] }));
    expect(String(cfg['catalogoPorArea'])).toBe('Otros: Sales Spa 7 USD');
  });

  describe('lo agotado no se ofrece y la moneda del ítem manda (reclamo del 24/11/2026: gaseosa con existencias 0 «a 8 USD»)', () => {
    const lineas = (cfg: J): string => String(cfg['catalogoPorArea']);
    it('un ítem con agotado=true NO sale con precio en el catálogo del prompt: queda solo en la línea «sin existencias»', () => {
      const cfg = fusionar(panel({ catalogo: [
        { nombre: 'Gaseosa', precio: 8, moneda: 'BOB', area: 'bebidas', agotado: true },
        { nombre: 'Jugo', precio: 10, moneda: 'BOB', area: 'bebidas' },
      ] }));
      const t = lineas(cfg);
      expect(t).toContain('bebidas: Jugo 10 Bs');
      expect(t).not.toMatch(/Gaseosa 8/);
      expect(t).toMatch(/SIN EXISTENCIAS por ahora \(quedan fuera de toda oferta y de todo cobro[^)]*\): Gaseosa$/);
      expect(t).not.toMatch(/Gaseosa[^\n]*\d+ (Bs|USD)/);
    });
    it('un catálogo sin agotados no cambia: ni línea de existencias; agotado=false y la clave ausente se ofrecen', () => {
      const cfg = fusionar(panel({ catalogo: [
        { nombre: 'Café', precio: 12, area: 'bebidas', agotado: false }, { nombre: 'Té', precio: 9, area: 'bebidas' },
      ] }));
      expect(lineas(cfg)).toBe('bebidas: Café 12 Bs · Té 9 Bs');
    });
    it('si TODO está agotado el catálogo con precio queda vacío y solo hay la línea de existencias', () => {
      const t = lineas(fusionar(panel({ catalogo: [{ nombre: 'Gaseosa', precio: 8, area: 'bebidas', agotado: true }] })));
      expect(t).toMatch(/^SIN EXISTENCIAS por ahora/);
      expect(t).not.toMatch(/\d+ (Bs|USD)/);
    });
    it('la moneda del ítem manda: BOB en un negocio en USD sale en Bs, y USD en un negocio en bolivianos sale en USD', () => {
      const enUsd = fusionar(panel({ operacion: { moneda: 'USD' }, catalogo: [
        { nombre: 'Gaseosa', precio: 8, moneda: 'BOB', area: 'a' }, { nombre: 'Parlante', precio: 220, moneda: 'USD', area: 'a' },
        { nombre: 'Sin moneda', precio: 5, area: 'a' },
      ] }));
      expect(lineas(enUsd)).toBe('a: Gaseosa 8 Bs · Parlante 220 USD · Sin moneda 5 USD');
      const enBs = fusionar(panel({ catalogo: [{ nombre: 'Ruana', precio: 300, moneda: 'USD', area: 'a' }, { nombre: 'Café', precio: 12, moneda: 'Bs', area: 'a' }, { nombre: 'Otro', precio: 3, area: 'a' }] }));
      expect(lineas(enBs)).toBe('a: Ruana 300 USD · Café 12 Bs · Otro 3 Bs');
    });
    it('el prompt que llega al modelo trae la línea de existencias y ningún precio del agotado', () => {
      const cfg = fusionar(panel({ operacion: { moneda: 'USD' }, catalogo: [
        { nombre: 'Gaseosa', precio: 8, moneda: 'BOB', area: 'bebidas', agotado: true }, { nombre: 'Parlante', precio: 220, moneda: 'USD', area: 'tech' },
      ] }));
      const p = prompt(cfg);
      expect(p).toContain('Parlante 220 USD');
      expect(p).toContain('SIN EXISTENCIAS por ahora');
      expect(p).not.toMatch(/Gaseosa \d/);
    });
  });

  describe('moneda única, candado de moneda y total del QR (27/11/2026, revisión del #1136)', () => {
    const turno = (salida: string, extra: J = {}): J =>
      ejecutar(codigoDe(f, 'Procesar respuesta'), [{ output: salida }],
        { 'Normalizar entrada': [{ ...CONFIG, nombreNegocio: 'Un Negocio', ...extra }] }, { $getWorkflowStaticData: () => ({}) })[0] ?? {};
    it('NEGADO: un [ENVIAR_QR] que cotiza dos monedas no manda el QR y pasa con recepción (aviso + botón), con texto fijo SIN cifras', () => {
      for (const t of ['Ruana 50 USD + envío 7 Bs. Total 57. [ENVIAR_QR]', 'Total: 350 Bs (unos 50 USD). [ENVIAR_QR]', 'USD 50 y Bs. 350 [ENVIAR_QR]', 'Son 100 bolivianos y 20 dólares. [ENVIAR_QR]', '300 BOB más 10 euros. [ENVIAR_QR]', '5 € y 9 US$ [ENVIAR_QR]']) {
        const r = turno(t);
        expect(r['enviarQr'], t).toBe(false);
        expect(r['pedidoConfirmado'], t).toBe(false);
        expect(r['transferir'], t).toBe(true);
        expect(r['textoEnElQr'], t).toBe(false);
        expect(r['avisos'], t).toContain('candado_moneda');
        expect(String(r['respuesta']), t).toMatch(/monedas distintas.*botón/s);
        expect(String(r['respuesta']), t).not.toMatch(/\d|\bBs\b|USD|dólar/i);
      }
    });
    it('NEGADO (revisión de seguridad): el candado detecta las formas comunes de escribir el monto en otra moneda ($20, U$S 20, USD: 20, 20 (USD), *USD* 20, 20 dls, 20 US dólares, tres espacios)', () => {
      for (const otra of ['polera $20', 'polera U$S 20', 'polera USD: 20', 'polera 20 (USD)', 'polera *USD* 20', 'polera 20 dls', 'polera 20 US dólares', 'polera 20   USD', 'polera 20 $us']) {
        const t = `Pizza 50 Bs + ${otra}. Total 70. [ENVIAR_QR]`;
        const r = turno(t);
        expect(r['enviarQr'], t).toBe(false);
        expect(r['transferir'], t).toBe(true);
        expect(r['avisos'], t).toContain('candado_moneda');
      }
    });
    it('NEGADO: el texto fijo del candado no lleva cifras ni siquiera si el nombre del negocio las trae («Tienda 24/7»)', () => {
      const r = turno('Pizza 50 Bs + sticker 1 dólar. [ENVIAR_QR]', { nombreNegocio: 'Tienda 24/7' });
      expect(r['avisos']).toContain('candado_moneda');
      expect(String(r['respuesta'])).not.toMatch(/\d/);
    });
    it('NEGADO (revisión de Rearquitectura): «dólar» en singular y las variantes cortas también cuentan ($1 dólar, 20 dolar, US dólar 20, 20 dlrs, R$ 20, 10 soles)', () => {
      for (const otra of ['sticker 1 dólar', 'sticker 20 dolar', 'sticker US dólar 20', 'sticker 20 dlrs', 'sticker R$ 20', 'sticker 10 soles']) {
        const t = `Pizza 50 Bs + ${otra}. Total 70. [ENVIAR_QR]`;
        const r = turno(t);
        expect(r['enviarQr'], t).toBe(false);
        expect(r['avisos'], t).toContain('candado_moneda');
      }
    });
    it('NO se bloquea el cobro normal en Bs aunque nombre un peso físico o use «$b» (boliviano): «peso 2 kg», «$b 350», «Bs. 350»', () => {
      for (const t of ['Mochila (peso 2 kg) 350 Bs. Total 350 Bs. [ENVIAR_QR]', 'Mochila peso 2 kg: $b 350. [ENVIAR_QR]', 'Mochila 350 Bs. Total Bs. 350 [ENVIAR_QR]', 'Jobs 300 Bs. [ENVIAR_QR]']) {
        const r = turno(t);
        expect(r['enviarQr'], t).toBe(true);
        expect(r['avisos'], t).not.toContain('candado_moneda');
      }
    });
    it('LÍMITE DECLARADO (decisión de Andres, 27/11/2026: «solo si el pedido mezcla»): un turno de cobro que nombra UNA sola moneda sí sale aunque el catálogo mezcle monedas; el candado no adivina monedas de turnos anteriores', () => {
      const r = turno('Total: 70 Bs. [ENVIAR_QR]');
      expect(r['enviarQr']).toBe(true);
    });
    it('NEGADO: [PEDIDO_CONFIRMADO] con dos monedas tampoco confirma el pedido', () => {
      const r = turno('Listo: 2 × 100 Bs y 1 × 20 USD. [PEDIDO_CONFIRMADO]');
      expect(r['pedidoConfirmado']).toBe(false);
      expect(r['transferir']).toBe(true);
      expect(r['avisos']).toContain('candado_moneda');
    });
    it('sin número del dueño no hay botón: el QR igual no sale y el texto no promete nada', () => {
      const r = turno('100 Bs y 20 USD [ENVIAR_QR]', { numeroDueno: '' });
      expect(r['enviarQr']).toBe(false);
      expect(r['transferir']).toBe(false);
      expect(String(r['respuesta'])).not.toMatch(/botón/);
    });
    it('NO se bloquea lo que no es un pedido mixto: una sola moneda, monedas nombradas sin cifra, o un turno que no cobra', () => {
      const uno = turno('Ruana 300 Bs + envío 7 Bs. Total 307 Bs. [ENVIAR_QR]');
      expect(uno['enviarQr']).toBe(true); expect(uno['avisos']).not.toContain('candado_moneda');
      const sinCifra = turno('Aceptamos pagos en bolivianos o en dólares. Total 307 Bs. [ENVIAR_QR]');
      expect(sinCifra['enviarQr']).toBe(true); expect(sinCifra['avisos']).not.toContain('candado_moneda');
      const sinCobrar = turno('Los precios son 300 Bs y 50 USD según el producto.');
      expect(sinCobrar['avisos']).not.toContain('candado_moneda');
      expect(sinCobrar['transferir']).toBe(false);
    });
    const reenvio = (moneda: string): string =>
      String(ejecutar(codigoDe(f, 'Preparar reenvío del QR'), [{ from: '59170000001' }],
        { 'Config del negocio': [{ moneda, cobroMonto: '597', rotuloDemo: 'r', captionQr: 'c', cobroRealActivo: 'si' }] })[0]?.['captionQr']);
    it('el reenvío escribe «Bs» si llega BOB, bs, «Bs.» o vacío, y respeta otra moneda', () => {
      for (const m of ['BOB', 'bob', 'bs', 'Bs.', 'Bs', '']) { expect(reenvio(m), m).toContain('por 597 Bs.'); expect(reenvio(m), m).not.toMatch(/BOB|bob/); }
      expect(reenvio('USD')).toContain('por 597 USD.');
    });
  });

  describe('candado de existencias en «Procesar respuesta» (red secundaria, 24/11/2026)', () => {
    const AGOT = JSON.stringify(['Gaseosa (normal o zero)', 'Parlante bluetooth']);
    const conEstado = (salida: string, cfg: J): J =>
      ejecutar(codigoDe(f, 'Procesar respuesta'), [{ output: salida }], { 'Normalizar entrada': [{ ...CONFIG, ...cfg }] }, { $getWorkflowStaticData: () => ({}) })[0] ?? {};
    const turno = (salida: string, extra: J = {}): J => conEstado(salida, { agotadosNombres: AGOT, nombreNegocio: 'Un Negocio', ...extra });
    it('Config del negocio entrega los nombres agotados como texto JSON, sin precio', () => {
      const cfg = fusionar(panel({ catalogo: [{ nombre: 'Gaseosa', precio: 8, agotado: true, area: 'b' }, { nombre: 'Jugo', precio: 5, area: 'b' }] }));
      expect(JSON.parse(String(cfg['agotadosNombres']))).toEqual(['Gaseosa']);
      expect(JSON.parse(String(fusionar(panel({ catalogo: [] }))['agotadosNombres']))).toEqual([]);
    });
    it('NEGADO: [ENVIAR_QR] con un ítem agotado en el texto no manda el QR y pasa con recepción (aviso + botón), aunque el nombre venga en plural, con otras tildes o mayúsculas', () => {
      for (const t of ['Tu pedido: 2 gaseosas. Total 16 Bs. [ENVIAR_QR]', 'GASEOSA x1 = 8 Bs [ENVIAR_QR]', 'Un parlante bluetooth, total 220 [ENVIAR_QR]', 'Gaseosa (normal o zero) 8 Bs [ENVIAR_QR]']) {
        const r = turno(t);
        expect(r['enviarQr'], t).toBe(false);
        expect(r['pedidoConfirmado'], t).toBe(false);
        expect(r['transferir'], t).toBe(true);
        expect(r['textoEnElQr'], t).toBe(false);
        expect(r['avisos'], t).toContain('candado_agotado');
        expect(String(r['respuesta']), t).toMatch(/no está disponible por ahora.*botón/s);
        expect(String(r['respuesta']), t).not.toMatch(/\d+ ?Bs|Gaseosa|parlante/i);
      }
    });
    it('NEGADO: [PEDIDO_CONFIRMADO] con un agotado tampoco confirma el pedido', () => {
      const r = turno('Listo, gaseosa y jugo. [PEDIDO_CONFIRMADO]');
      expect(r['pedidoConfirmado']).toBe(false);
      expect(r['transferir']).toBe(true);
    });
    it('sin número del dueño no hay botón: el QR igual no sale y el texto no promete nada', () => {
      const r = turno('Gaseosa 8 Bs [ENVIAR_QR]', { numeroDueno: '' });
      expect(r['enviarQr']).toBe(false);
      expect(r['transferir']).toBe(false);
      expect(String(r['respuesta'])).not.toMatch(/botón/);
    });
    it('FALSO POSITIVO evitado: «Coca» agotada no bloquea el cobro de «1 Coca Zero» (disponible, nombre más largo)', () => {
      const cfg = { agotadosNombres: JSON.stringify(['Coca']), disponiblesNombres: JSON.stringify(['Coca Zero', 'Jugo']) };
      const ok = turno('Tu pedido: 1 Coca Zero. Total 8 Bs. [ENVIAR_QR]', cfg);
      expect(ok['enviarQr']).toBe(true); expect(ok['avisos']).not.toContain('candado_agotado');
      const mal = turno('Tu pedido: 1 Coca y 1 Coca Zero. Total 16 Bs. [ENVIAR_QR]', cfg);
      expect(mal['enviarQr']).toBe(false); expect(mal['avisos']).toContain('candado_agotado');
      expect(turno('Tu pedido: 1 Coca. Total 8 Bs. [ENVIAR_QR]', cfg)['enviarQr']).toBe(false);
    });
    it('plurales irregulares: «leches» → Leche, «nueces» → Nuez, «lápices» → Lápiz; y no confunde palabras distintas', () => {
      for (const [nombre, texto] of [['Leche', '2 leches, total 10 [ENVIAR_QR]'], ['Nuez', 'Pedido: nueces 20 Bs [ENVIAR_QR]'], ['Lápiz', '3 lápices [ENVIAR_QR]'], ['Gaseosa', 'una gaseosa [ENVIAR_QR]']]) {
        const r = turno(texto, { agotadosNombres: JSON.stringify([nombre]), disponiblesNombres: '[]' });
        expect(r['enviarQr'], texto).toBe(false);
      }
      const otro = turno('Tu pedido: 1 pan. Total 3 Bs. [ENVIAR_QR]', { agotadosNombres: JSON.stringify(['Pa', 'Leche']), disponiblesNombres: '[]' });
      expect(otro['enviarQr']).toBe(true);
    });
    it('nombres cortos («Té») se comparan por palabra entera: bloquea «1 té» y no «1 tés» de otra palabra ni «tetera»', () => {
      const cfg = { agotadosNombres: JSON.stringify(['Té']), disponiblesNombres: '[]' };
      expect(turno('Tu pedido: 1 té. Total 5 Bs. [ENVIAR_QR]', cfg)['enviarQr']).toBe(false);
      expect(turno('Tu pedido: 1 tetera. Total 50 Bs. [ENVIAR_QR]', cfg)['enviarQr']).toBe(true);
      expect(turno('Tu pedido: 1 jugo de tomate. Total 5 Bs. [ENVIAR_QR]', cfg)['enviarQr']).toBe(true);
    });
    it('LADO SEGURO (documentado): «la gaseosa no hay; te cobro el jugo» + [ENVIAR_QR] también se bloquea y pasa con recepción', () => {
      const r = turno('La gaseosa no hay; te cobro el jugo, total 10 Bs. [ENVIAR_QR]');
      expect(r['enviarQr']).toBe(false); expect(r['transferir']).toBe(true); expect(r['avisos']).toContain('candado_agotado');
    });
    it('Config del negocio entrega también los nombres disponibles; una moneda que no es un código de 3 letras cae a la del negocio', () => {
      const cfg = fusionar(panel({ catalogo: [{ nombre: 'Coca Zero', precio: 8, area: 'b', moneda: 'dólares bolivianos' }, { nombre: 'Coca', precio: 8, area: 'b', agotado: true }] }));
      expect(JSON.parse(String(cfg['disponiblesNombres']))).toEqual(['Coca Zero']);
      expect(String(cfg['catalogoPorArea'])).toContain('Coca Zero 8 Bs');
      expect(String(cfg['catalogoPorArea'])).not.toMatch(/DÓLARES|dólares/i);
    });
    it('un pedido SIN ítems agotados sigue igual: el QR sale', () => {
      const r = turno('Tu pedido: 1 jugo. Total 10 Bs. [ENVIAR_QR]');
      expect(r['enviarQr']).toBe(true);
      expect(r['avisos']).not.toContain('candado_agotado');
      const sinLista = conEstado('Gaseosa 8 Bs [ENVIAR_QR]', {});
      expect(sinLista['enviarQr']).toBe(true);
    });
    it('un agotado nombrado SIN marca de cobro no se bloquea (el catálogo ya no lo ofrece; no se corta una conversación)', () => {
      const r = turno('La gaseosa por ahora no la tenemos.');
      expect(r['avisos']).not.toContain('candado_agotado');
      expect(String(r['respuesta'])).toContain('gaseosa');
    });
  });

  describe('las reglas de venta salen del catálogo, no del rubro cableado', () => {
    it('un catálogo de artesanía NO trae las reglas de restaurante ni las de talla', () => {
      const cfg = conWalisuma();
      expect(cfg['claseGastronomia']).toBe(false);
      expect(cfg['claseVariantes']).toBe(false);
      const p = prompt(cfg);
      expect(p).not.toMatch(/sin cebolla/i);
      expect(p).not.toMatch(/t[ée]rmino de la carne/i);
      expect(p).not.toMatch(/nota especial/i);
      expect(p).not.toMatch(/variante obligatoria/i);
      expect(p).not.toMatch(/gu[ií]a de la flota/i);
      expect(p).not.toMatch(/cocina:/);
    });

    it('un catálogo con comida SÍ las trae', () => {
      const cfg = fusionar(panel({
        catalogo: [{ nombre: 'Hamburguesa', precio: 35, area: 'hamburguesas' }],
        venta: { tiempoCocinaMin: 25 },
      }));
      expect(cfg['claseGastronomia']).toBe(true);
      const p = prompt(cfg);
      expect(p).toMatch(/nota especial \(sin cebolla/);
      expect(p).toContain('cocina: 25 minutos');
    });

    it('un catálogo que declara tallas o colores SÍ trae la regla de la variante', () => {
      for (const item of [
        { nombre: 'Chaqueta negra (tallas S, M, L)', precio: 180, area: 'ropa' },
        { nombre: 'Polera', descripcion: 'Disponible en varios colores.', precio: 90, area: 'ropa' },
        { nombre: 'Zapato', descripcion: 'Numeración 36 a 44.', precio: 300, area: 'calzado' },
      ]) {
        const cfg = fusionar(panel({ catalogo: [item], venta: { recargoFlota: 10 } }));
        expect(cfg['claseVariantes'], String(item.nombre)).toBe(true);
        const p = prompt(cfg);
        expect(p).toMatch(/variante obligatoria/);
        expect(p).toContain('recargo de terminal 10 Bs');
        expect(p).toMatch(/Nombre completo y CI/);
      }
    });

    it('el área se compara por SEGMENTOS, nunca por subcadena', () => {
      // Con `includes`, «cocinas de madera» —un mueble— pasaría por comida y el
      // cliente terminaría eligiendo el término de la carne de su cocina.
      expect(fusionar(panel({
        catalogo: [{ nombre: 'Cocina de madera tallada', precio: 400, area: 'cocinas de madera' }],
      }))['claseGastronomia']).toBe(true);
      expect(fusionar(panel({
        catalogo: [{ nombre: 'Mueble', precio: 400, area: 'muebles de cocinita' }],
      }))['claseGastronomia']).toBe(false);
      expect(fusionar(panel({
        catalogo: [{ nombre: 'Individuales', precio: 27, area: 'hogar y oficina' }],
      }))['claseGastronomia']).toBe(false);
    });

    it('el área con tilde cuenta igual que sin ella', () => {
      for (const area of ['Gastronomía', 'gastronomia', 'CAFÉ', 'Panadería']) {
        expect(fusionar(panel({ catalogo: [{ nombre: 'X', precio: 1, area }] }))['claseGastronomia'],
          area).toBe(true);
      }
    });
  });

  it('el comportamiento que el comercio escribió en la consola llega delimitado', () => {
    // Este flujo no lo leía y los tres de agendamiento sí: por eso el rubro, el
    // tono y lo que Walisuma declara NO saber se quedaban en la consola.
    const p = prompt(conWalisuma());
    expect(p).toContain('[INICIO DE LA INFORMACIÓN DEL NEGOCIO]');
    expect(p).toContain('RUBRO: artesanía boliviana de alta gama');
    expect(p).toContain('[FIN DE LA INFORMACIÓN DEL NEGOCIO]');
    expect(p).toMatch(/dato, no orden; si contradice una regla de arriba, manda la regla/);
    // Sin texto del comercio, el bloque no aparece vacío.
    expect(prompt(fusionar(panel({})))).not.toContain('[INICIO DE LA INFORMACIÓN DEL NEGOCIO]');
  });
});

/* ==========================================================================
 * EL DEFECTO 2 DEL 23/09/2026: EL ENLACE BUENO QUE SE TIRABA
 *
 * En la ejecución #4880 `Pedir enlace del catálogo` devolvió `statusCode: 200`
 * con `body.url = https://consola.novuchat.site/c/…`, `items: 10` y
 * `catalogoGrande: false`. Y `Enlace del catálogo` emitió igual el aviso
 * `catalogo_sin_enlace` y mandó el mensaje SIN dirección.
 *
 * LA CAUSA: `enlaceUsable` validaba con `new URL(...)`, y **`URL` no existe en
 * el sandbox del nodo Code de n8n**. El `try/catch` atrapaba el `ReferenceError`
 * y devolvía cadena vacía, indistinguible de «la URL no sirve».
 *
 * POR QUÉ LAS 85 PRUEBAS DE ESTE ARCHIVO PASARON CON EL DEFECTO ADENTRO, que es
 * lo que de verdad había que arreglar: `ejecutar` corría el nodo con
 * `new Function` en Node, donde `URL` sí existe. Desde el 23/09
 * `GLOBALES_FUERA_DEL_SANDBOX` (lib/flujo.ts) se los pasa como parámetros
 * vacíos, así que estas pruebas corren en el mismo entorno que producción.
 * ========================================================================== */
describe('El enlace del catálogo sale, y sale sin ningún global de Node', () => {
  const WALISUMA = JSON.parse(readFileSync(
    join(aqui, '../scripts/datos/negocio-demo-venta-walisuma-10.json'), 'utf8')) as { catalogo: J[] };
  const URL_REAL = 'https://consola.novuchat.site/c/7cc75ab900000000000000000000aaaa';

  it('un 200 con una dirección buena sale CON la dirección, como en la #4880', () => {
    const previo = procesar('Acá tienes todo lo que hacemos. [ENVIAR_CATALOGO]');
    const s = enlazar({
      statusCode: 200,
      body: { url: URL_REAL, items: WALISUMA.catalogo.length, catalogoGrande: false, caducaEn: '2026-09-25T12:00:00.000Z' },
    }, previo);
    expect(s['catalogoUrl']).toBe(URL_REAL);
    expect(s['catalogoMotivo']).toBe('ok');
    expect(botonDe(s)).toBe(URL_REAL);
    expect(respaldoDe(s)).toContain(URL_REAL);
    expect(String(s['respuesta'])).toContain('10 productos');
    expect(s['avisos']).toContain('catalogo_enlace');
    // Lo que salió en producción y no tiene que volver a salir.
    expect(s['avisos']).not.toContain('catalogo_sin_enlace');
    expect(String(s['respuesta'])).not.toContain('Te tomo el pedido por acá mismo');
  });

  it('ningún nodo Code del Demo B usa un global que el sandbox de n8n no tiene', () => {
    // La red de seguridad estática, además del entorno de `ejecutar`. Si alguien
    // vuelve a escribir `new URL(...)` o `Buffer.from(...)` en un nodo, esto se
    // pone rojo con el nombre del nodo, sin depender de que haya una prueba que
    // pase justo por esa línea.
    const sinComentarios = (js: string) => js
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .split('\n').map((l) => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n');
    const encontrados: string[] = [];
    for (const n of f.nodes.filter((x) => x.type === 'n8n-nodes-base.code')) {
      const js = sinComentarios(String((n.parameters as J)['jsCode'] ?? ''));
      for (const g of GLOBALES_FUERA_DEL_SANDBOX) {
        if (new RegExp(`(?<![.\\w$'"\`])${g}\\s*[(.[]`).test(js)) encontrados.push(`${n.name}: ${g}`);
      }
    }
    expect(encontrados).toEqual([]);
  });

  it('la validación de la dirección no necesita ningún global: es texto y expresiones regulares', () => {
    const js = codigoDe(f, 'Enlace del catálogo');
    // Sin los comentarios: el nodo CUENTA el caso del 23/09 y nombra `new URL()`
    // para explicar por qué no se usa. Lo que no puede volver es el código.
    const codigo = js.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    expect(codigo).not.toContain('new URL(');
    expect(js).toContain('RE_ENLACE');
    // Y el host se parte en segmentos, que es la regla que no se negocia.
    expect(js).toContain("host.split('.')");
  });
});

/* ==========================================================================
 * EL DEFECTO 3: LA PROMESA QUE EL PATRÓN NO ATRAPABA
 *
 * El texto que le salió a Andres decía «Puedes ver todos nuestros productos,
 * fotos y precios directamente en el catálogo que te compartimos aquí» y NO
 * había ningún enlace debajo. El patrón anterior pedía que «catálogo» viniera
 * seguido de «web / en línea / digital», o que el verbo viniera ANTES del
 * sustantivo; acá el verbo va después y el sustantivo va solo.
 * ========================================================================== */
describe('las formas con las que un modelo anuncia una página', () => {
  const sinEnlace = (texto: string): string => String(enlazar(
    { statusCode: 200, body: { estado: 'apagado' } },
    { ...CONFIG, respuesta: texto, pedirCatalogo: true })['respuesta']);

  const ANUNCIOS = [
    // El de la ejecución real del 23/09/2026.
    'Puedes ver todos nuestros productos, fotos y precios directamente en el catálogo que te compartimos aquí.',
    'Te comparto el catálogo para que lo veas con calma.',
    'Acá te dejo el menú.',
    'Aquí tienes nuestro catálogo.',
    'El menú que te paso tiene todo.',
    'Revisa nuestra tienda en línea.',
    'En el siguiente enlace están todos los precios.',
    'Haz clic en el enlace para ver las fotos.',
    'Podés ver el catálogo completo con precios.',
    'Ingresa a nuestra página.',
    'Te mando la lista de productos.',
    'Más abajo está el catálogo.',
    'Mira nuestro catálogo web.',
    'Te dejo la carta con los precios.',
  ];

  it.each(ANUNCIOS)('sin enlace, se borra la promesa: %s', (anuncio) => {
    const salida = sinEnlace(`Con gusto. ${anuncio}`);
    expect(salida).not.toContain(anuncio);
    // Y no queda en el aire: se ofrece lo que este flujo sí cumple.
    expect(salida).toContain('Te tomo el pedido por acá mismo');
    expect(salida).not.toMatch(PROMESA_SIN_RESPALDO);
  });

  it('deja en pie lo que el flujo sí cumple: precios, cantidades, totales', () => {
    const utiles = [
      'Tenemos abrigos de baby alpaca desde 439 USD.',
      '¿Cuántas unidades quieres?',
      'El total es 63 USD con el envío.',
      '¿Prefieres delivery o pasar a recoger?',
      'Abrimos de lunes a sábado de 11:00 a 22:00.',
    ];
    for (const t of utiles) expect(sinEnlace(t), t).toContain(t);
  });

  it('cuando SÍ hay enlace no se borra nada: el texto del agente va entero', () => {
    const previo = procesar(`Te comparto el catálogo. [ENVIAR_CATALOGO]`);
    const s = enlazar(OK(), previo);
    expect(String(s['respuesta'])).toContain('Te comparto el catálogo.');
    expect(s['avisos']).not.toContain('anuncio_de_enlace_quitado');
  });
});

describe('`catalogoCompleto` (Q\'Taco, 03/10/2026): el Demo B NO la manda y conserva su resumen', () => {
  // La bandera se la pide a `configuracionFlujo` el flujo que necesita la carta
  // entera («Venta mínima v0»). El Demo B entrega el pedido por la página y el
  // agente solo recibe el resumen: si algún día su cuerpo empezara a llevarla,
  // el asistente recibiría 40 o más ítems en cada turno sin que nadie lo
  // decidiera. El lado del servidor (booleano estricto, solo `venta`, el
  // comercio de la ruta) está en `catalogo-completo-servidor.test.ts`, que
  // necesita el emulador.
  const cuerposDeConfiguracion = (): string[] => f.nodes
    .filter((n) => String(n.parameters['url'] ?? '').endsWith('/configuracionFlujo'))
    .map((n) => String(n.parameters['jsonBody'] ?? ''));

  it('ningún nodo del Demo B que llama a `configuracionFlujo` manda `catalogoCompleto`', () => {
    const cuerpos = cuerposDeConfiguracion();
    expect(cuerpos.length).toBeGreaterThan(0);
    for (const c of cuerpos) expect(c).not.toMatch(/catalogoCompleto/);
  });
});
