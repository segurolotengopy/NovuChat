/**
 * MENÚ INTERACTIVO POR DATOS Y COBRO DE DEMOSTRACIÓN (B2, 29/11/2026; meta cerrada del diseño de la dueña del core).
 *
 * Corre el JSON VERSIONADO del Demo B con el n8n de mentira: el código y las condiciones son los reales; la red (panel, modelo, Meta) son dobles.
 * El dato `menu` entra por «Config base» (como lo escribe el armado de B0: TEXTO JSON). Se escribe NEGANDO:
 *   (1) el cableado: +1 nodo, incluido por manifiesto, sin copia en `Flujos/clientes/`;
 *   (2) sin dato `menu` el nodo no hace nada (el Demo B queda igual turno a turno: las suites de equivalencia y de paridad del Demo B siguen en verde);
 *   (3) la validación del dato: 10 filas, 24, 72, 1024, 20 y una acción desconocida → el nodo no actúa y avisa;
 *   (4) saludo más lista, toque `mi:`, toque viejo, `responder`, `recepcion` (botón más aviso) y texto libre al agente;
 *   (5) el cobro de demostración entero, sin frases prohibidas y con exactamente UN aviso; vencimiento a las 2 horas (Andres, 02/12/2026; antes 30 minutos); dos números no comparten estado;
 *   (6) «Catálogo por código» respeta un `porCodigo` previo.
 * Teléfonos y nombres ficticios.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codigoDe, ejecutar, leerFlujo, nodo, type J } from '../../lib/flujo.ts';
import { crearDemoB, payload, panelSimulado, texto, toqueFila, TEL } from '../../lib/demo-b-mundo.ts';
import { RAIZ_REPO } from '../../core/fuente-vm';

const f = leerFlujo('clientes/demo-b/demo-b-venta-cobro.json');
const destinos = (n: string, salida = 0): string[] => (f.connections[n]?.['main']?.[salida] ?? []).map((e) => e.node);
const OTRO = '59100000022';
const RECEPCION = '59100000099';

const MENU = {
  saludo: '¡Hola! Soy el asistente virtual con IA del Jardín de Ejemplo (demostración).\n\n¿En qué te ayudo? Elige una opción.',
  boton: 'Ver opciones',
  filas: [
    { id: 'guarderia', titulo: 'Guardería', descripcion: 'Horarios, propuesta y ubicación', accion: 'responder', texto: 'Somos un jardín donde cada niño aprende jugando. Horario de guardería: lunes a viernes de 08:00 a 13:00.' },
    { id: 'gym', titulo: 'Baby Gym', descripcion: 'Para bebés de 6 meses a 2 años', accion: 'responder', texto: 'Baby Gym para bebés de 6 meses a 2 años. Martes y jueves.' },
    { id: 'talleres', titulo: 'Talleres', descripcion: 'Taller de temporada', accion: 'responder', texto: 'Taller de temporada, de 08:00 a 12:30. Cupos limitados.' },
    { id: 'pagar', titulo: 'Pagar mensualidad', descripcion: 'Recibe el QR y envía tu comprobante', accion: 'cobro', campos: ['el nombre completo del alumno o alumna', 'su sala'] },
    { id: 'otra', titulo: 'Otra consulta', descripcion: 'Hablar con recepción', accion: 'recepcion' },
  ],
};
const menuCon = (cambio: (m: typeof MENU & J) => void): J => { const m = structuredClone(MENU) as typeof MENU & J; cambio(m); return m; };

/** Un Demo B con el dato `menu` en «Config base» y un negocio SIN catálogo (lo de venta se apaga por datos). */
const conMenu = (menu: unknown = MENU, base: J = {}, panel: () => J = () => panelSimulado({ catalogo: [] })) => {
  // «Avisar al dueño (transferencia)» es un nodo de WhatsApp (no HTTP): el destinatario y el texto están en sus parámetros, y se toman de ahí.
  const tomados: { a: string; cuerpo: string }[] = [];
  const w = crearDemoB(f, {
    base: { menu: typeof menu === 'string' ? menu : JSON.stringify(menu), ...base },
    panel,
    enlace: () => ({ statusCode: 409, body: { error: 'catalogo web apagado' } }),
    dobles: {
      'Avisar al dueño (transferencia)': (l) => {
        tomados.push({ a: String(l.parametros['recipientPhoneNumber'] ?? ''), cuerpo: String(l.parametros['textBody'] ?? '') });
        return { messages: [{ id: 'wamid.AV2' }] };
      },
      // Un medio que NO es de un cobro en curso sigue su camino de siempre: aquí, demasiado grande, lo anuncia «Medio no aceptado» y va al agente.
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
const SIN_MEMORIA = { $getWorkflowStaticData: () => ({}) };
const imagen = (from = TEL): J => payload({ id: `wamid.IMG${Math.random().toString(36).slice(2)}`, type: 'image', image: { id: '900000000000001', mime_type: 'image/jpeg' } }, from);
const de = (m: J, from: string): J => { const c = structuredClone(m); c['messages'][0].from = from; c['contacts'][0].wa_id = from; return c; };
/** El tipo de cada mensaje; lo que sale por el nodo de WhatsApp «Responder al cliente» (sin cuerpo HTTP) es texto. */
const tipoDe = (r: { mensajes: { payload: J }[] }): string[] => r.mensajes.map((m) => String(m.payload['interactive']?.['type'] ?? m.payload['type'] ?? 'text'));
const todoLoEnviado = (r: { mensajes: { payload: J }[]; avisos: { payload: J; cuerpo: string }[] }): string => JSON.stringify([r.mensajes.map((m) => m.payload), r.avisos.map((a) => [a.payload, a.cuerpo])]);
const PROHIBIDAS = /pago acreditado|verificad|recibimos tu pago/i;
const PROMESAS = /te atenderemos|te llamamos|te llamaremos|agendamos|te escribir[aá]n|te avisamos|en breve|muy pronto/i;

describe('(1) El cableado: +1 nodo (99 → 100), incluido por manifiesto', () => {
  it('106 nodos (100 + la entrada del receptor: −1 +6 +1); «Menú por código» es un Code con id corto, entre «¿Es un comprobante?» (falso) y «¿Trae un medio?»', () => {
    expect(f.nodes.length).toBe(106);
    expect(nodo(f, 'Menú por código').type).toBe('n8n-nodes-base.code');
    expect(nodo(f, 'Menú por código').id).toMatch(/^[a-z][a-z0-9-]{2,30}$/);
    expect(destinos('¿Es un comprobante?', 1)).toEqual(['Menú por código']);
    expect(destinos('Menú por código')).toEqual(['¿Trae un medio?']);
    expect(destinos('¿Trae un medio?', 1)).toEqual(['Catálogo por código']);
  });
  it('NIEGA: nadie más llega a «Menú por código», y sigue estando antes de «Catálogo por código»', () => {
    const entradas = Object.entries(f.connections).filter(([, c]) => (c['main'] ?? []).some((s) => s.some((e) => e.node === 'Menú por código'))).map(([n]) => n);
    expect(entradas).toEqual(['¿Es un comprobante?']);
  });
  it('el aviso usa el camino que el lienzo ya tenía: «¿Responde el código?» (verdadero) → «¿Transferir al dueño?», DESPUÉS de la respuesta', () => {
    expect(destinos('¿Responde el código?', 0)).toEqual(['Pedir enlace del catálogo', 'Recordar pedido', '¿Transferir al dueño?']);
    const y = (n: string) => nodo(f, n).position?.[1] ?? Number.NaN;
    expect(y('Pedir enlace del catálogo')).toBeLessThan(y('¿Transferir al dueño?'));
  });
  it('el manifiesto lo INCLUYE como lista de archivos comunes, en este orden', () => {
    const m = JSON.parse(readFileSync(join(RAIZ_REPO, 'Flujos/manifiestos/clientes/demo-b/demo-b-venta-cobro.json'), 'utf8')) as { codigo: Record<string, unknown> };
    expect(m.codigo['Menú por código']).toEqual(['core/sin-agente/mensajes.js', 'core/texto/parrafos.js', 'core/conversacion/aviso-recepcion.js',
      'core/sin-agente/avisos.js', 'modulos/cobros/cobro-de-demostracion.js', 'modulos/menu-interactivo/menu-por-codigo.js']);
  });
  it('NIEGA: no hay ninguna copia de las dos piezas bajo `Flujos/clientes/`', () => {
    const copias: string[] = [];
    const recorrer = (dir: string): void => {
      for (const e of readdirSync(dir)) {
        const r = join(dir, e);
        if (statSync(r).isDirectory()) recorrer(r);
        else if (/menu-por-codigo|cobro-de-demostracion/.test(e)) copias.push(r);
      }
    };
    recorrer(join(RAIZ_REPO, 'Flujos/clientes'));
    expect(copias).toEqual([]);
  });
});

describe('(2) Sin dato `menu` el nodo no hace nada', () => {
  it('el nodo devuelve el MISMO item, sin una sola clave nueva', () => {
    const entrada = { from: TEL, tipo: 'text', userInput: 'Hola', esSaludo: true, seleccionId: '', numeroDueno: RECEPCION };
    const salida = ejecutar(codigoDe(f, 'Menú por código'), [entrada], {}, SIN_MEMORIA);
    expect(salida).toEqual([entrada]);
    expect(salida[0]).toBe(entrada); // el mismo objeto, no una copia retocada
    expect(ejecutar(codigoDe(f, 'Menú por código'), [{ ...entrada, menu: '' }], {}, SIN_MEMORIA)).toEqual([{ ...entrada, menu: '' }]);
  });
  it('NIEGA: en el Demo B sin menú el saludo lo sigue respondiendo el catálogo (botón «Ver productos»), no una lista del menú, y no queda memoria del menú', () => {
    const w = crearDemoB(f);
    const r = w.mundo.turno(texto('Hola'));
    expect(r.fallo).toBeNull();
    expect(tipoDe(r)).toEqual(['button', 'cta_url']);
    expect(r.salidas['Menú por código']?.[0]?.[0]?.['porCodigo']).toBeUndefined();
    expect(w.mundo.sd['mi']).toBeUndefined();
    expect(w.mundo.sd['cd']).toBeUndefined();
    expect(r.avisos).toHaveLength(0);
  });
  it('NIEGA: sin menú, un toque `mi:` cualquiera no lo toma el menú', () => {
    const w = crearDemoB(f);
    const r = w.mundo.turno(toqueFila('mi:guarderia', 'Guardería'));
    expect(r.salidas['Menú por código']?.[0]?.[0]?.['porCodigo']).toBeUndefined();
  });
});

describe('(3) La validación del dato: lo que no cabe hace que el nodo NO actúe y avise, sin romper el turno', () => {
  const INVALIDOS: [string, unknown, RegExp][] = [
    ['más de 10 filas', menuCon((m) => { m.filas = Array.from({ length: 11 }, (_, i) => ({ ...MENU.filas[0]!, id: `f${i}` })); }), /mas de 10 filas/],
    ['un título de 25', menuCon((m) => { m.filas[0]!.titulo = 'x'.repeat(25); }), /fila 1: titulo/],
    ['una descripción de 73', menuCon((m) => { m.filas[1]!.descripcion = 'x'.repeat(73); }), /fila 2: descripcion/],
    ['un texto de 1025', menuCon((m) => { m.filas[2]!.texto = 'x'.repeat(1025); }), /fila 3: texto/],
    ['una acción desconocida', menuCon((m) => { m.filas[0]!.accion = 'agendar'; }), /fila 1: accion desconocida/],
    ['un botón de 21', menuCon((m) => { m.boton = 'x'.repeat(21); }), /boton/],
    ['un saludo de 1025', menuCon((m) => { m.saludo = 'x'.repeat(1025); }), /saludo/],
    ['sin filas', menuCon((m) => { m.filas = []; }), /sin filas/],
    ['un id repetido', menuCon((m) => { m.filas[1]!.id = 'guarderia'; }), /id repetido/],
    ['un id con mayúsculas', menuCon((m) => { m.filas[0]!.id = 'Guarderia'; }), /id invalido/],
    ['`responder` sin texto', menuCon((m) => { m.filas[0]!.texto = ''; }), /necesita texto/],
    ['`cobro` sin campos', menuCon((m) => { delete (m.filas[3] as J)['campos']; }), /necesita de 1 a 4 campos/],
    ['`cobro` con 5 campos', menuCon((m) => { (m.filas[3] as J)['campos'] = ['a', 'b', 'c', 'd', 'e']; }), /necesita de 1 a 4 campos/],
    // Prohibición 3 (revisión del #1183, obligatorio 3a): la red COMÚN de palabras prohibidas rechaza el dato entero.
    ['un texto de fila que afirma un pago', menuCon((m) => { m.filas[0]!.texto = 'Tu pago fue acreditado. Gracias.'; }), /fila 1: trae una frase prohibida/],
    ['un título de fila «Pago verificado»', menuCon((m) => { m.filas[1]!.titulo = 'Pago verificado'; }), /fila 2: trae una frase prohibida/],
    ['una descripción con «recibimos tu pago»', menuCon((m) => { m.filas[2]!.descripcion = 'Ya recibimos tu pago'; }), /fila 3: trae una frase prohibida/],
    ['un saludo con «verificado»', menuCon((m) => { m.saludo = 'Hola. Tu pago está verificado.'; }), /saludo, el boton o el titulo traen una frase prohibida/],
    ['un texto que no es JSON', '{ roto', /no es un objeto/],
    ['una lista en vez de un objeto', [], /no es un objeto/],
  ];
  for (const [nombre, dato, motivo] of INVALIDOS) {
    it(`NIEGA: ${nombre}`, () => {
      const w = conMenu(dato);
      const r = w.mundo.turno(texto('Hola, quiero información'));
      expect(r.fallo).toBeNull();
      const it0 = r.salidas['Menú por código']![0]![0]!;
      expect(it0['porCodigo']).toBeUndefined();
      expect((it0['avisos'] as string[]).join(' | ')).toMatch(/^menu_invalido: /);
      expect((it0['avisos'] as string[]).join(' | ')).toMatch(motivo);
      expect(JSON.stringify(r.mensajes.map((m) => m.payload))).not.toContain('"list"');
      expect(r.mensajes).toHaveLength(1); // el turno no se pierde: lo contesta el agente
    });
  }
  it('en los topes exactos SÍ actúa: 10 filas, 24, 72, 1024 y 20', () => {
    const justo = menuCon((m) => {
      m.boton = 'b'.repeat(20);
      m.saludo = 's'.repeat(1024);
      m.filas = Array.from({ length: 10 }, (_, i) => ({ id: `f${i}`, titulo: 't'.repeat(24), descripcion: 'd'.repeat(72), accion: 'responder', texto: 'x'.repeat(1024) }));
    });
    const r = conMenu(justo).mundo.turno(texto('Hola'));
    expect(tipoDe(r)).toEqual(['list']);
    expect((r.mensajes[0]!.payload['interactive'] as J)['action']['sections'][0]['rows']).toHaveLength(10);
  });
});

describe('(4) Con datos: saludo más lista, toques y acciones', () => {
  it('el primer mensaje (aunque no sea un «hola») recibe el saludo y UNA lista de 5 filas con el botón; el agente no corre', () => {
    const w = conMenu();
    const r = w.mundo.turno(texto('Buenas tardes, quisiera información del jardín por favor'));
    expect(r.fallo).toBeNull();
    expect(w.agente).toHaveLength(0);
    expect(r.mensajes).toHaveLength(1);
    expect(tipoDe(r)).toEqual(['list']);
    const i = r.mensajes[0]!.payload['interactive'] as J;
    expect(i['body']['text']).toBe(MENU.saludo);
    expect(i['action']['button']).toBe('Ver opciones');
    expect(i['action']['sections'][0]['rows'].map((x: J) => [x['id'], x['title']])).toEqual([
      ['mi:guarderia', 'Guardería'], ['mi:gym', 'Baby Gym'], ['mi:talleres', 'Talleres'], ['mi:pagar', 'Pagar mensualidad'], ['mi:otra', 'Otra consulta'],
    ]);
    expect(r.mensajes[0]!.a).toBe(TEL);
    expect(r.avisos).toHaveLength(0);
    expect(w.memoria).toHaveLength(1); // el agente se entera por su memoria de lo que mostró el código
  });
  it('NIEGA: el segundo mensaje de texto libre NO repite la lista: va al agente; un «hola» posterior sí la trae', () => {
    const w = conMenu();
    w.mundo.turno(texto('Hola'));
    const r = w.mundo.turno(texto('¿Cuánto cuesta la guardería?'));
    expect(w.agente).toHaveLength(1);
    expect(tipoDe(r)).toEqual(['text']);
    expect(r.salidas['Menú por código']![0]![0]!['porCodigo']).toBeUndefined();
    expect(tipoDe(w.mundo.turno(texto('Hola')))).toEqual(['list']);
    expect(w.agente).toHaveLength(1);
  });
  it('`responder`: el toque `mi:<id>` da el texto del dato, sin modelo y sin aviso', () => {
    const w = conMenu();
    w.mundo.turno(texto('Hola'));
    const r = w.mundo.turno(toqueFila('mi:guarderia', 'Guardería'));
    expect(w.agente).toHaveLength(0);
    expect(r.mensajes).toHaveLength(1);
    expect(r.mensajes[0]!.payload['type']).toBe('text');
    expect(r.mensajes[0]!.cuerpo).toContain('lunes a viernes de 08:00 a 13:00');
    expect(r.mensajes[0]!.cuerpo).not.toMatch(/Bs|precio/i); // el precio no es un dato del menú: lo da el agente solo si preguntan
    expect(r.avisos).toHaveLength(0);
  });
  it('un toque VIEJO (un id que ya no está) recibe la lista otra vez y nunca llega al agente', () => {
    const w = conMenu();
    const r = w.mundo.turno(toqueFila('mi:ya-no-existe', 'Vieja'));
    expect(w.agente).toHaveLength(0);
    expect(tipoDe(r)).toEqual(['list']);
    expect((r.mensajes[0]!.payload['interactive'] as J)['body']['text']).toMatch(/salió del menú/);
  });
  it('NIEGA: el toque de OTRA pieza (una fila del catálogo) no lo toma el menú', () => {
    const w = conMenu();
    const r = w.mundo.turno(toqueFila('pro:h1', 'Hamburguesa doble'));
    expect(r.salidas['Menú por código']![0]![0]!['porCodigo']).toBeUndefined();
  });
  it('`recepcion`: un mensaje con el botón para escribir directo (wa.me de recepción) MÁS exactamente un aviso a recepción con nombre y teléfono', () => {
    const w = conMenu();
    const r = w.mundo.turno(toqueFila('mi:otra', 'Otra consulta'));
    expect(r.fallo).toBeNull();
    expect(w.agente).toHaveLength(0);
    expect(tipoDe(r)).toEqual(['cta_url']);
    expect((r.mensajes[0]!.payload['interactive'] as J)['action']['parameters']['url']).toMatch(new RegExp(`^https://wa\\.me/${RECEPCION}\\?text=`));
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]!.a).toBe(RECEPCION);
    expect(r.avisos[0]!.cuerpo).toContain(`Ana (+${TEL})`);
    expect(r.avisos[0]!.cuerpo).toContain('Otra consulta');
    // El orden: primero la respuesta al cliente, después el aviso.
    expect(r.orden.indexOf('Responder con botón')).toBeLessThan(r.orden.indexOf('Avisar al dueño (transferencia)'));
    expect(todoLoEnviado(r)).not.toMatch(PROMESAS);
  });
  it('NIEGA: sin número de recepción no hay botón, ni se nombra un botón, ni sale un aviso', () => {
    const w = conMenu(MENU, { numeroDueno: '' });
    const r = w.mundo.turno(toqueFila('mi:otra', 'Otra consulta'));
    expect(tipoDe(r)).toEqual(['text']);
    expect(r.mensajes[0]!.cuerpo).not.toMatch(/bot[oó]n/i);
    expect(r.avisos).toHaveLength(0);
  });
  it('NIEGA: si quien escribe ES la recepción no hay botón a su propio chat ni aviso a sí misma', () => {
    const w = conMenu();
    const r = w.mundo.turno(de(toqueFila('mi:otra', 'Otra consulta'), RECEPCION));
    expect(tipoDe(r)).toEqual(['text']);
    expect(r.avisos).toHaveLength(0);
  });
  it('NIEGA: ningún texto fijo del código promete algo sin mecanismo', () => {
    const fuente = ['Flujos/src/modulos/menu-interactivo/menu-por-codigo.js', 'Flujos/src/modulos/cobros/cobro-de-demostracion.js']
      .map((r) => readFileSync(join(RAIZ_REPO, r), 'utf8').split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n')).join('\n');
    expect(fuente).not.toMatch(PROMESAS);
    expect(fuente).not.toMatch(PROHIBIDAS);
  });
});

describe('(5) El cobro de demostración, entero', () => {
  /** Hasta el envío de la imagen: saludo, «Pagar mensualidad» y los datos. */
  const hastaLaImagen = (w: ReturnType<typeof conMenu>, from = TEL, datos = 'Manuel Bellido, Sala Snoopy') => {
    w.mundo.turno(de(texto('Hola'), from));
    const pide = w.mundo.turno(de(toqueFila('mi:pagar', 'Pagar mensualidad'), from));
    const qr = w.mundo.turno(de(texto(datos), from));
    return { pide, qr };
  };

  it('pide los campos → imagen rotulada → recibe imagen → texto fijo sin palabras prohibidas → exactamente 1 aviso', () => {
    const w = conMenu();
    const { pide, qr } = hastaLaImagen(w);
    // 1. pide los campos del dato, en un mensaje, sin modelo.
    expect(pide.mensajes).toHaveLength(1);
    expect(pide.mensajes[0]!.cuerpo).toContain('el nombre completo del alumno o alumna');
    expect(pide.mensajes[0]!.cuerpo).toContain('su sala');
    expect(pide.avisos).toHaveLength(0);
    // 2. la imagen de demostración, con el rótulo SIMULADO del core como pie (el de «Config base», entero y al principio).
    const rotulo = String((nodo(f, 'Config base').parameters['assignments'] as J)['assignments'].find((a: J) => a['name'] === 'captionQr')['value']);
    expect(rotulo).toMatch(/DEMOSTRACIÓN/);
    expect(rotulo).toMatch(/SIMULADO/);
    expect(qr.mensajes).toHaveLength(1);
    expect(qr.mensajes[0]!.payload['type']).toBe('image');
    expect(qr.mensajes[0]!.a).toBe(TEL);
    const img = qr.mensajes[0]!.payload['image'] as J;
    expect(img['id']).toBe('1000000000000001');
    expect(String(img['caption']).startsWith(rotulo)).toBe(true);
    expect(img['caption']).toContain('Manuel Bellido (Sala Snoopy)');
    expect(qr.avisos).toHaveLength(0);
    // 3. llega una imagen: texto FIJO y UN aviso.
    const fin = w.mundo.turno(imagen());
    expect(fin.fallo).toBeNull();
    expect(w.agente).toHaveLength(0);
    expect(fin.ejecutados.has('Obtener URL del medio (general)')).toBe(false); // no entra además a la rama de medios
    expect(fin.mensajes).toHaveLength(1);
    const t = fin.mensajes[0]!.cuerpo;
    expect(t).toContain('Llegó la imagen del comprobante de Manuel Bellido (Sala Snoopy).');
    expect(t).toContain('Quien confirma el pago es Un Negocio');
    expect(t).toMatch(/DEMOSTRACIÓN/);
    expect(t).toMatch(/SIMULADO/);
    expect(fin.avisos).toHaveLength(1);
    expect(fin.avisos[0]!.a).toBe(RECEPCION);
    expect(fin.avisos[0]!.cuerpo).toContain(`Ana (+${TEL})`);
    expect(fin.avisos[0]!.cuerpo).toContain('Manuel Bellido');
    expect(fin.avisos[0]!.cuerpo).toContain('Sala Snoopy');
    expect(fin.avisos[0]!.cuerpo).toMatch(/DEMOSTRACIÓN/);
    // Ningún camino del recorrido afirma un pago ni promete nada.
    for (const r of [pide, qr, fin]) {
      expect(todoLoEnviado(r)).not.toMatch(PROHIBIDAS);
      expect(todoLoEnviado(r)).not.toMatch(PROMESAS);
    }
  });
  it('NIEGA: una segunda imagen ya no es de este cobro: no repite el texto fijo ni manda otro aviso', () => {
    const w = conMenu(MENU, {}, () => panelSimulado({ catalogo: [] }));
    hastaLaImagen(w);
    expect(w.mundo.turno(imagen()).avisos).toHaveLength(1);
    const otra = w.mundo.turno(imagen(), { tolerarFallo: true });
    expect(otra.salidas['Menú por código']![0]![0]!['porCodigo']).toBeUndefined();
    expect(otra.avisos).toHaveLength(0);
    expect(w.mundo.sd['cd'][TEL]).toBeUndefined();
  });
  it('NIEGA: el rótulo no es un dato editable: aunque el menú traiga un `captionQr` propio, el pie es el del core', () => {
    const w = conMenu(menuCon((m) => { (m as J)['captionQr'] = 'Pago real'; (m.filas[3] as J)['captionQr'] = 'Pago real'; (m.filas[3] as J)['rotulo'] = 'Pago real'; }));
    const { qr } = hastaLaImagen(w);
    expect(JSON.stringify(qr.mensajes[0]!.payload)).not.toContain('Pago real');
    expect(String((qr.mensajes[0]!.payload['image'] as J)['caption'])).toMatch(/^🧪 DEMOSTRACIÓN — cobro SIMULADO/);
  });
  it('NIEGA: con cobro REAL el cobro de demostración no actúa (los dos modos son excluyentes): pasa con una persona', () => {
    const real = () => panelSimulado({ catalogo: [], cobroSimulado: undefined, cobroReal: { nombreCuenta: 'Cuenta', banco: 'Banco' } }, { activo: true, qr: { url: 'https://us-east1-demo-novuchat-pruebas.cloudfunctions.net/imagenDeCobro?f=' + 'a'.repeat(32) } });
    const w = conMenu(MENU, {}, real);
    w.mundo.turno(texto('Hola'));
    const r = w.mundo.turno(toqueFila('mi:pagar', 'Pagar mensualidad'));
    expect(r.salidas['Menú por código']![0]![0]!['cobroRealActivo']).toBe('si');
    expect(tipoDe(r)).toEqual(['cta_url']);
    expect(JSON.stringify(r.mensajes.map((m) => m.payload))).not.toMatch(/SIMULADO|DEMOSTRACI/);
    expect(w.mundo.sd['cd']?.[TEL]).toBeUndefined();
    expect(r.avisos).toHaveLength(1);
  });
  it('NIEGA: sin imagen de demostración (el marcador sin resolver y sin enlace) no se pide ningún dato: pasa con una persona', () => {
    const w = conMenu(MENU, { qrMediaId: 'REEMPLAZAR_MEDIA_ID_QR_DEMO', qrUrl: '' }, () => panelSimulado({ catalogo: [], cobroSimulado: {} }));
    const r = w.mundo.turno(toqueFila('mi:pagar', 'Pagar mensualidad'));
    expect(tipoDe(r)).toEqual(['cta_url']);
    expect(w.mundo.sd['cd']?.[TEL]).toBeUndefined();
  });
  it('si en vez de los datos llega una imagen, vuelve a pedirlos (y no hay aviso)', () => {
    const w = conMenu();
    w.mundo.turno(texto('Hola'));
    w.mundo.turno(toqueFila('mi:pagar', 'Pagar mensualidad'));
    const r = w.mundo.turno(imagen());
    expect(r.mensajes).toHaveLength(1);
    expect(r.mensajes[0]!.cuerpo).toContain('Antes de la imagen necesito los datos');
    expect(r.avisos).toHaveLength(0);
    expect(w.mundo.sd['cd'][TEL]['paso']).toBe('campos');
  });
  // Andres, 02/12/2026 (botón): 2 horas en vez de 30 minutos. En CEAMI el QR salió a las 12:14 y la foto llegó a las 12:50: con 30 minutos ya había vencido.
  for (const min of [36, 100, 119]) {
    it(`el estado sigue vivo a los ${min} minutos: la imagen todavía es el comprobante (vence a las 2 horas)`, () => {
      const w = conMenu();
      hastaLaImagen(w);
      const r = w.mundo.turno(imagen(), { avanzarMin: min });
      expect(r.avisos).toHaveLength(1);
      expect(r.mensajes[0]!.cuerpo).toContain('Llegó la imagen del comprobante');
    });
  }
  it('el estado VENCE a las 2 horas: a los 121 minutos la imagen ya no es el comprobante', () => {
    const despues = conMenu();
    hastaLaImagen(despues);
    const a121 = despues.mundo.turno(imagen(), { avanzarMin: 121, tolerarFallo: true });
    expect(a121.salidas['Menú por código']![0]![0]!['porCodigo']).toBeUndefined();
    expect(a121.avisos).toHaveLength(0);
    expect(JSON.stringify(a121.mensajes.map((m) => m.payload))).not.toContain('Llegó la imagen del comprobante');
    expect(despues.mundo.sd['cd'][TEL]).toBeUndefined();
  });
  it('NIEGA: dos números de origen no comparten estado: la imagen del segundo no cierra el cobro del primero ni lleva sus datos', () => {
    const w = conMenu();
    hastaLaImagen(w, TEL, 'Manuel Bellido, Sala Snoopy');
    w.mundo.turno(de(texto('Hola'), OTRO));
    // El segundo número manda una imagen sin haber pedido pagar: no es un comprobante de nadie.
    const ajena = w.mundo.turno(imagen(OTRO), { tolerarFallo: true });
    expect(ajena.salidas['Menú por código']![0]![0]!['porCodigo']).toBeUndefined();
    expect(ajena.avisos).toHaveLength(0);
    expect(w.mundo.sd['cd'][TEL]['paso']).toBe('comprobante');
    // Y con su propio cobro, cada uno recibe SUS datos.
    w.mundo.turno(de(toqueFila('mi:pagar', 'Pagar mensualidad'), OTRO));
    const qrOtro = w.mundo.turno(de(texto('Lucía Rojas, Sala Azul'), OTRO));
    expect(qrOtro.mensajes[0]!.a).toBe(OTRO);
    expect(String((qrOtro.mensajes[0]!.payload['image'] as J)['caption'])).toContain('Lucía Rojas (Sala Azul)');
    expect(String((qrOtro.mensajes[0]!.payload['image'] as J)['caption'])).not.toContain('Manuel');
    const finPrimero = w.mundo.turno(imagen(TEL));
    expect(finPrimero.mensajes[0]!.cuerpo).toContain('Manuel Bellido (Sala Snoopy)');
    expect(finPrimero.mensajes[0]!.cuerpo).not.toContain('Lucía');
    expect(finPrimero.mensajes[0]!.a).toBe(TEL);
    expect(w.mundo.sd['cd'][OTRO]['paso']).toBe('comprobante');
  });
  it('elegir otra opción del menú abandona el cobro a medias', () => {
    const w = conMenu();
    w.mundo.turno(texto('Hola'));
    w.mundo.turno(toqueFila('mi:pagar', 'Pagar mensualidad'));
    w.mundo.turno(toqueFila('mi:gym', 'Baby Gym'));
    expect(w.mundo.sd['cd'][TEL]).toBeUndefined();
  });
});

describe('(7) Revisión del #1183: aviso una vez cada 24 h, comprobante pendiente por código y nada prohibido repetido', () => {
  const AFIRMA = /verificad|acreditad|recibimos tu pago/i;
  const hastaLaImagen = (w: ReturnType<typeof conMenu>, datos = 'Manuel Bellido, Sala Snoopy') => {
    w.mundo.turno(texto('Hola'));
    w.mundo.turno(toqueFila('mi:pagar', 'Pagar mensualidad'));
    return w.mundo.turno(texto(datos));
  };

  it('NIEGA (1): tres toques seguidos de «Otra consulta» = UN aviso; el botón sale las tres veces', () => {
    const w = conMenu();
    const rs = [1, 2, 3].map(() => w.mundo.turno(toqueFila('mi:otra', 'Otra consulta')));
    expect(rs.map((r) => r.avisos.length)).toEqual([1, 0, 0]);
    expect(rs.map((r) => tipoDe(r))).toEqual([['cta_url'], ['cta_url'], ['cta_url']]);
    expect(rs[1]!.salidas['Menú por código']![0]![0]!['avisos']).toContain('aviso_dueno_repetido');
    expect(rs[1]!.salidas['Menú por código']![0]![0]!['avisarDueno']).toBeUndefined();
  });
  it('(1) pasado el plazo de 24 h vuelve a avisar; a las 23 h 59 min todavía no', () => {
    const w = conMenu();
    expect(w.mundo.turno(toqueFila('mi:otra', 'Otra consulta')).avisos).toHaveLength(1);
    expect(w.mundo.turno(toqueFila('mi:otra', 'Otra consulta'), { avanzarMin: 24 * 60 - 1 }).avisos).toHaveLength(0);
    expect(w.mundo.turno(toqueFila('mi:otra', 'Otra consulta'), { avanzarMin: 2 }).avisos).toHaveLength(1);
  });
  it('NIEGA (1): dos teléfonos no comparten el tope', () => {
    const w = conMenu();
    expect(w.mundo.turno(toqueFila('mi:otra', 'Otra consulta')).avisos).toHaveLength(1);
    const otro = w.mundo.turno(de(toqueFila('mi:otra', 'Otra consulta'), OTRO));
    expect(otro.avisos).toHaveLength(1);
    expect(otro.avisos[0]!.cuerpo).toContain(`+${OTRO}`);
    expect(w.mundo.turno(toqueFila('mi:otra', 'Otra consulta')).avisos).toHaveLength(0);
  });
  it('NIEGA (1): el tope es el MISMO estado que el del agente: tras un aviso por [TRANSFERIR] el toque ya no avisa', () => {
    const w = conMenu();
    w.mundo.turno(texto('Hola'));
    w.cambiarModelo(() => 'Te paso con recepción. [TRANSFERIR]');
    expect(w.mundo.turno(texto('quiero hablar con alguien')).avisos).toHaveLength(1);
    expect(w.mundo.turno(toqueFila('mi:otra', 'Otra consulta')).avisos).toHaveLength(0);
  });

  it('NIEGA (2): esperando el comprobante, «ya pagué» recibe por código el pedido de la imagen (0 agente, 0 avisos); la imagen da el texto fijo y 1 aviso en total', () => {
    const w = conMenu();
    w.cambiarModelo(() => 'Pago verificado (SIMULADO). [PEDIDO_CONFIRMADO]');
    const qr = hastaLaImagen(w);
    const ya = w.mundo.turno(texto('ya pagué'));
    expect(ya.fallo).toBeNull();
    expect(w.agente).toHaveLength(0);
    expect(ya.avisos).toHaveLength(0);
    expect(ya.mensajes).toHaveLength(1);
    expect(ya.mensajes[0]!.cuerpo).toContain('envía aquí la imagen (foto o captura) del comprobante');
    expect(w.mundo.sd['cd'][TEL]['paso']).toBe('comprobante');
    const fin = w.mundo.turno(imagen());
    expect(w.agente).toHaveLength(0);
    expect(fin.mensajes[0]!.cuerpo).toContain('Llegó la imagen del comprobante de Manuel Bellido (Sala Snoopy).');
    expect(qr.avisos.length + ya.avisos.length + fin.avisos.length).toBe(1);
    for (const r of [qr, ya, fin]) expect(todoLoEnviado(r)).not.toMatch(AFIRMA);
  });
  it('NIEGA (2): con menú y SIN QR de demostración pendiente, un [PEDIDO_CONFIRMADO] del agente no da la confirmación simulada ni el aviso del pedido', () => {
    const w = conMenu();
    w.mundo.turno(texto('Hola'));
    w.cambiarModelo(() => 'Listo. [PEDIDO_CONFIRMADO]');
    const r = w.mundo.turno(texto('ya pagué'));
    expect(w.agente).toHaveLength(1);
    const p = r.salidas['Procesar respuesta']![0]![0]!;
    expect(p['pedidoConfirmado']).toBe(false);
    expect(p['avisos']).toContain('confirmacion_sin_qr_de_demo');
    expect(String(p['respuesta'])).not.toContain(String(p['textoPagoSimulado'] ?? 'Pago verificado'));
    expect(todoLoEnviado(r)).not.toMatch(AFIRMA);
    expect(r.avisos).toHaveLength(0);
  });
  it('control (2): SIN menú el Demo B confirma como siempre (la confirmación simulada sigue saliendo)', () => {
    const w = crearDemoB(f, { modelo: () => 'Listo. [PEDIDO_CONFIRMADO]' });
    const r = w.mundo.turno(texto('ya pagué'));
    const p = r.salidas['Procesar respuesta']![0]![0]!;
    const ent = r.salidas['Normalizar entrada']![0]![0]!;
    expect(p['pedidoConfirmado']).toBe(true);
    expect(String(p['respuesta'])).toContain(String(ent['textoPagoSimulado']));
  });

  it('NIEGA (3b): lo que escribe el cliente no se repite si trae una frase prohibida: forma neutra en el pie, el texto fijo y el aviso', () => {
    const w = conMenu();
    const qr = hastaLaImagen(w, 'Ana, pago acreditado');
    expect(String((qr.mensajes[0]!.payload['image'] as J)['caption'])).toContain('Datos anotados: los datos que enviaste.');
    const fin = w.mundo.turno(imagen());
    expect(fin.mensajes[0]!.cuerpo).toContain('Llegó la imagen del comprobante con los datos que enviaste.');
    expect(fin.avisos).toHaveLength(1);
    expect(fin.avisos[0]!.cuerpo).toContain('omitido');
    for (const r of [qr, fin]) expect(todoLoEnviado(r)).not.toMatch(AFIRMA);
    expect(JSON.stringify(w.memoria)).not.toMatch(AFIRMA);
  });
  it('NIEGA (3b): el nombre del negocio con una frase prohibida no se repite: «el negocio»', () => {
    const w = conMenu(MENU, {}, () => panelSimulado({ catalogo: [], datosDelNegocio: { nombreNegocio: 'Pago Acreditado SRL' } }));
    hastaLaImagen(w);
    const fin = w.mundo.turno(imagen());
    expect(fin.mensajes[0]!.cuerpo).toContain('Quien confirma el pago es el negocio');
    const otra = w.mundo.turno(toqueFila('mi:otra', 'Otra consulta'));
    for (const r of [fin, otra]) expect(todoLoEnviado(r)).not.toMatch(AFIRMA);
  });
  it('control (3b): datos limpios se repiten tal cual', () => {
    const w = conMenu();
    const qr = hastaLaImagen(w, 'Lucía Rojas, Sala Azul');
    expect(String((qr.mensajes[0]!.payload['image'] as J)['caption'])).toContain('Datos anotados: Lucía Rojas (Sala Azul).');
  });
});

describe('(6) «Catálogo por código» respeta un `porCodigo` previo', () => {
  const previo = { payload: { type: 'text', text: { body: 'del menú' } }, texto: 'del menú', respaldo: 'del menú' };
  const base = {
    from: TEL, tipo: 'text', userInput: 'Hola', esSaludo: true, seleccionId: '', nombreNegocio: 'Un Negocio', moneda: 'Bs', monedasCatalogo: 1, catalogoCompleto: true,
    vendiblesCatalogo: JSON.stringify([{ id: 'h1', nombre: 'Hamburguesa doble', area: 'Comidas', precioCentavos: 3500 }]),
  };
  it('con `porCodigo === true` el item sale INTACTO: mismo mensaje, misma respuesta y misma memoria', () => {
    const it0 = { ...base, porCodigo: true, mensajeCodigo: previo, respuesta: 'del menú', memoriaCliente: 'Hola', memoriaAsistente: 'del menú' };
    expect(ejecutar(codigoDe(f, 'Catálogo por código'), [it0], {})).toEqual([it0]);
  });
  it('NIEGA: no lo pisa con su objeto `no` cuando el catálogo no tiene nada que decir (catálogo vacío)', () => {
    const it0 = { ...base, vendiblesCatalogo: '[]', esSaludo: false, userInput: 'una consulta', porCodigo: true, mensajeCodigo: previo, respuesta: 'del menú', memoriaCliente: 'x', memoriaAsistente: 'del menú' };
    const s = ejecutar(codigoDe(f, 'Catálogo por código'), [it0], {})[0]!;
    expect(s['porCodigo']).toBe(true);
    expect(s['mensajeCodigo']).toEqual(previo);
    expect(s['respuesta']).toBe('del menú');
  });
  it('NIEGA: tampoco lo pisa con SU saludo cuando el catálogo sí respondería', () => {
    const s = ejecutar(codigoDe(f, 'Catálogo por código'), [{ ...base, porCodigo: true, mensajeCodigo: previo, respuesta: 'del menú' }], {})[0]!;
    expect(JSON.stringify(s['mensajeCodigo'])).not.toContain('Ver productos');
  });
  it('control: sin `porCodigo` previo (o con otro valor) el catálogo decide como siempre', () => {
    for (const extra of [{}, { porCodigo: false }, { porCodigo: 'true' }]) {
      const s = ejecutar(codigoDe(f, 'Catálogo por código'), [{ ...base, ...extra }], {})[0]!;
      expect(s['porCodigo'], JSON.stringify(extra)).toBe(true);
      expect(JSON.stringify(s['mensajeCodigo']), JSON.stringify(extra)).toContain('Ver productos');
    }
  });
});

describe('(8) Las marcas {NEGOCIO}, {DIRECCION} y {HORARIO} del menú se reemplazan con los datos de la consola (22/12/2026)', () => {
  const panelDe = (nombre: string, direccion = 'Calle Uno 12') => (): J => panelSimulado({ catalogo: [], datosDelNegocio: { nombreNegocio: nombre, direccion } });
  const MENU_MARCAS = menuCon((m) => {
    m.saludo = 'Hola, soy el asistente virtual de {NEGOCIO}. Estamos en {DIRECCION}.';
    (m as J)['titulo'] = '{NEGOCIO}';
    m.filas[0]!.texto = 'Atendemos {HORARIO} en {NEGOCIO}.';
  });
  const salida = (menu: unknown, nombre: string) => {
    const w = conMenu(menu, {}, panelDe(nombre));
    const r = w.mundo.turno(texto('Hola, quiero información'));
    expect(r.fallo).toBeNull();
    return { r, it0: r.salidas['Menú por código']![0]![0]! };
  };
  it('el saludo y la fila llevan los valores de la consola y el título cabe', () => {
    const { r, it0 } = salida(MENU_MARCAS, 'Otro Nombre');
    expect(it0['porCodigo']).toBe(true);
    const lista = JSON.stringify(r.mensajes.map((m) => m.payload));
    expect(lista).toContain('Hola, soy el asistente virtual de Otro Nombre. Estamos en Calle Uno 12.');
    expect(lista).toContain('"title":"Otro Nombre"');
    expect(lista).not.toContain('{NEGOCIO}');
    expect(lista).not.toContain('Nombre Base');
  });
  it('el texto de una fila lleva los valores de la consola al tocarla', () => {
    const w = conMenu(MENU_MARCAS, {}, panelDe('Otro Nombre'));
    w.mundo.turno(texto('Hola, quiero información'));
    const r = w.mundo.turno(toqueFila('mi:guarderia', 'Guardería'));
    expect(JSON.stringify(r.mensajes.map((m) => m.payload))).toContain('Atendemos lunes a sábado en Otro Nombre.');
  });
  it('NEGADO: un nombre de 30 caracteres no cabe de título y la sección queda «Opciones» (nada se recorta)', () => {
    const nombre = 'N'.repeat(30);
    const { r } = salida(MENU_MARCAS, nombre);
    const lista = JSON.stringify(r.mensajes.map((m) => m.payload));
    expect(lista).toContain('"title":"Opciones"');
    expect(lista).not.toContain('"title":"' + nombre.slice(0, 24));
    expect(lista).toContain(nombre); // el saludo lo lleva entero
  });
  it('NEGADO: un saludo de más de 1024 tras expandir es `menu_invalido` y el turno sigue (lo contesta el agente)', () => {
    const menu = menuCon((m) => { m.saludo = 'x'.repeat(1010) + ' {NEGOCIO}'; });
    const { r, it0 } = salida(menu, 'Nombre Largo De Prueba');
    expect(it0['porCodigo']).toBeUndefined();
    expect((it0['avisos'] as string[]).join(' | ')).toMatch(/^menu_invalido: saludo/);
    expect(r.mensajes).toHaveLength(1);
  });
  it('NEGADO: un nombre que contiene otra marca o `$&` sale literal en el menú (una sola pasada)', () => {
    for (const nombre of ['A {HORARIO}', 'A $& $1 {x}']) {
      const { r } = salida(MENU_MARCAS, nombre);
      expect(JSON.stringify(r.mensajes.map((m) => m.payload))).toContain(`de ${nombre}. Estamos en`);
    }
  });
  it('NEGADO: una frase prohibida en el nombre se rechaza igual que hoy', () => {
    const { it0 } = salida(MENU_MARCAS, 'Pago verificado SA');
    expect(it0['porCodigo']).toBeUndefined();
    expect((it0['avisos'] as string[]).join(' | ')).toMatch(/^menu_invalido: .*frase prohibida/);
  });
});
