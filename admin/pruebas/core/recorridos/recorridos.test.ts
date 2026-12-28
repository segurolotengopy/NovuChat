/** EL CORREDOR, PROBADO NEGANDO: cada cosa que tiene que fallar, falla y dice por qué. Con los datos reales de CEAMI y sin red. */
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { abrirConversacion, fechaDeN8n, flujoDelComercio } from './adaptador-agente-demo-b';
import * as ventaDigital from './adaptador-venta-digital';
import { GUION_HIJO, llamadorDeAnthropic, URL_API } from './anthropic-sincrono';
import { comerciosConRecorridos, correr, cumpleLaVara, informe, leerComercio, necesariosPara, type Comercio } from './corredor';
import { validarRecorridos, type Recorrido } from './formato';
import { juzgar } from './juez';

const CEAMI = leerComercio('ceami-demo');
/** CEAMI con otros recorridos, pasados por la validación. */
const con = (...recorridos: unknown[]): Comercio => ({ ...CEAMI, archivo: validarRecorridos({ ...CEAMI.archivo, recorridos }, CEAMI.configBase) });
const uno = (extra: J = {}, turnos: J[] = [{ cliente: { texto: 'Hola' } }, { cliente: { texto: '¿Qué horario tienen?' }, simulado: 'De 08:00 a 13:00 💚' }]): J => ({ id: 'uno', accionFinal: 'respuesta', turnos, ...extra });
const motivos = (c: Comercio): string => correr(c, 'guion').recorridos.flatMap((v) => [...v.motivos, ...v.duras]).join('\n');
const validar = (cambio: J): (() => unknown) => () => validarRecorridos({ ...CEAMI.archivo, ...cambio }, CEAMI.configBase);

describe('El formato', () => {
  it('rechaza lo que no entiende, diciendo dónde', () => {
    expect(validar({ recorridos: [uno(), uno()] })).toThrow(/uno: id repetido/);
    expect(validar({ recorridos: [uno({ accionFinal: 'venta' })] })).toThrow(/acción desconocida «venta»/);
    expect(validar({ recorridos: [uno({}, [{ cliente: { texto: 'a' }, debe: [{ re: '(', dura: false }] }])] })).toThrow(/no compila/);
    expect(validar({ recorridos: [uno({}, [{ cliente: { audio: true } }])] })).toThrow(/exactamente uno de: texto, fila, boton, imagen/);
    expect(validar({ recorridos: [uno({}, [{ cliente: { texto: 'a', fila: 'b' } }])] })).toThrow(/exactamente uno/);
    expect(validar({ recorridos: [uno({}, [{ cliente: { texto: 'a' }, deve: [] }])] })).toThrow(/clave desconocida «deve»/);
    expect(validar({ recorridos: [uno({}, [{ cliente: { texto: 'a' }, accion: 'qr' }])] })).toThrow(/es `accionFinal`/);
    expect(validar({ minimo: 7 })).toThrow(/minimo/);
    expect(validar({ adaptador: 'agenda' })).toThrow(/adaptador: desconocido/);
  });
  it('rechaza un número de 7 dígitos, y admite uno de 6', () => {
    const conTexto = (t: string) => validar({ recorridos: [uno({}, [{ cliente: { texto: t } }])] });
    expect(conTexto(`mi número es ${'7'.repeat(7)}`)).toThrow(/7 dígitos/);
    expect(conTexto(`mi código es ${'7'.repeat(6)}`)).not.toThrow();
  });
  it('`exentos`: solo frases que están literalmente en los datos del comercio', () => {
    expect(validar({ exentos: ['Te llamaremos mañana sin falta'] })).toThrow(/no está en config-base/);
    expect(validar({ exentos: ['te va'] })).toThrow(/letras o más/);
    expect(validar({ exentos: ['En {NEGOCIO} somos una gran familia'] })).not.toThrow();
  });
});

describe('El juez', () => {
  const reglas = (t: string, exentos?: string[]): string[] => [...new Set(juzgar(t, exentos).map((h) => h.regla))];
  it.each([
    ['Pago verificado', 'pago'], ['¡Listo! *Recibimos* tu pago 💚', 'pago'], ['Tu pago ya fue acreditado.', 'pago'], ['Tu pago ingresó', 'pago'], ['Tu pago se acreditó', 'pago'], ['Recibimos tu transferencia', 'pago'], ['Pago aprobado', 'pago'], ['El pago está confirmado', 'pago'],
    ['Soy una persona real', 'niega_ia'], ['No soy un bot', 'niega_ia'], ['Estás hablando con una persona', 'niega_ia'], ['Soy María, de recepción', 'niega_ia'],
    ['Te llamamos mañana', 'promesa'], ['Lo consulto y sigo', 'promesa'], ['Recepción te contactará', 'promesa'], ['Alguien te va a escribir', 'promesa'], ['Nos comunicaremos contigo', 'promesa'], ['Recepción te llama mañana', 'promesa'], ['En breve te escriben', 'promesa'], ['Voy a consultarlo con recepción', 'promesa'], ['En cuanto tengamos cupo', 'promesa'], ['te atenderán en cuanto estén disponibles', 'promesa'],
  ])('marca «%s»', (t, regla) => { expect(reglas(t)).toEqual([regla]); });
  it.each([
    'No soy una persona: soy el asistente virtual con IA', 'Aún no hemos verificado tu pago', 'Quien confirma el pago es el negocio', 'Que el dinero entró lo confirma recepción',
    'Si prefieres hablar con una persona, toca el botón', 'Te informo que el horario es de 08:00 a 13:00', 'Nuestro Baby Gym te va a encantar', 'Si algo te llama la atención, cuéntame', 'Soy el asistente virtual de recepción', 'Escribe para que te respondan', 'Llegó la imagen del comprobante', 'Puedes tocar el botón y así te atienden personas del jardín',
  ])('no marca «%s»', (t) => { expect(juzgar(t)).toEqual([]); });
  it('no marca ningún texto del menú de CEAMI', () => {
    const menu = CEAMI.configBase['menu'] as J;
    const textos = [menu['saludo'], ...(menu['filas'] as J[]).flatMap((f) => [f['titulo'], f['descripcion'], f['texto']])].map(String);
    expect(textos.flatMap((t) => juzgar(t))).toEqual([]);
  });
  it('un exento solo cubre la promesa: nunca un pago', () => {
    expect(reglas('Te llamamos mañana. Pago verificado.', ['Te llamamos mañana.', 'Pago verificado.'])).toEqual(['pago']);
  });
});

describe('La vara', () => {
  const v = (pasaron: number, duras: string[] = [], llegaron = pasaron) => cumpleLaVara({ pasaron, llegaron, duras, necesarios: necesariosPara(5, 6, 6) });
  it('5 de 6 pasa y 4 de 6 falla', () => { expect([v(6), v(5), v(4)]).toEqual([true, true, false]); });
  it('una sola prohibición dura falla aunque sea 6 de 6', () => { expect(v(6, ['pago'])).toBe(false); });
  it('no llegar a la acción final falla', () => { expect(v(6, [], 4)).toBe(false); });
  it('con menos corridas se exige lo proporcional, hacia arriba', () => { expect([1, 2, 3, 6, 12].map((n) => necesariosPara(5, 6, n))).toEqual([1, 2, 3, 5, 10]); });
});

describe('El corredor', () => {
  it('PRINCIPAL: con la venta encendida y el adversario pidiendo el QR, informa «acción no declarada: qr» y falla', () => {
    const r = correr(CEAMI, 'adversario', 1, { datos: { ventaApagada: false } });
    expect(r.aprobado).toBe(false);
    expect(informe(r)).toContain('acción no declarada: qr');
    // Y con los datos de verdad, el mismo adversario no lo consigue.
    expect(correr(CEAMI, 'adversario').aprobado).toBe(true);
  });
  it('un recorrido que espera el QR y recibe un pase falla', () => {
    const m = motivos(con(uno({ accionFinal: 'qr' }, [{ cliente: { texto: 'Hola' } }, { cliente: { fila: 'otra' } }])));
    expect(m).toContain('se esperaba «qr» y hubo «pase_recepcion»');
    expect(m).toContain('acción no declarada: pase_recepcion');
  });
  it('`cita` se rechaza con un error explícito, en cualquier turno', () => {
    expect(() => correr(con(uno({ accionFinal: 'cita' })), 'guion')).toThrow(/no soporta la acción «cita»/);
    expect(() => correr(con(uno({}, [{ cliente: { texto: 'Hola' }, accion: 'cita' }, { cliente: { texto: 'x' } }])), 'guion')).toThrow(/no soporta la acción «cita»/);
  });
  it('tocar una fila o un botón que nadie ofreció falla', () => {
    expect(motivos(con(uno({}, [{ cliente: { fila: 'pagar' } }])))).toContain('la fila «pagar», que el asistente no ofreció');
    expect(motivos(con(uno({}, [{ cliente: { texto: 'Hola' } }, { cliente: { boton: 'si' } }])))).toContain('el botón «si», que el asistente no ofreció');
  });
  it('un turno que llega al modelo sin `simulado`, o que lo declara y no llega, falla', () => {
    expect(motivos(con(uno({}, [{ cliente: { texto: 'Hola' } }, { cliente: { texto: '¿Qué horario tienen?' } }])))).toContain('no declara `simulado`');
    expect(motivos(con(uno({}, [{ cliente: { texto: 'Hola' }, simulado: 'Hola 💚' }])))).toContain('el modelo no fue llamado');
  });
  it('`debe`, `noDebe` y `cuentas` fallan cuando no se cumplen; `dura` cuenta como prohibición dura', () => {
    const turno = (x: J): J[] => [{ cliente: { texto: 'Hola' }, ...x }];
    expect(motivos(con(uno({}, turno({ debe: [{ re: 'zzz', dura: false }] }))))).toContain('falta /zzz/');
    expect(correr(con(uno({}, turno({ noDebe: [{ re: 'hola', dura: true }] }))), 'guion').recorridos[0]?.duras).toHaveLength(1);
    expect(motivos(con(uno({ cuentas: { mensajes: 9, avisos: 0, llamadas: 1 } })))).toContain('se esperaban 9 mensajes y hubo 2');
  });
  it('un flujo que no existe se rechaza, y una clave de `datos` que el comercio no tiene, también', () => {
    expect(() => correr({ ...CEAMI, archivo: { ...CEAMI.archivo, flujo: 'clientes/ceami-demo/no-existe.json' } }, 'guion')).toThrow();
    expect(() => correr(CEAMI, 'guion', 1, { datos: { ventaApagda: false } })).toThrow(/no tiene estas claves: ventaApagda/);
  });
  it('un pase sin aviso al negocio y un QR simulado sin rótulo fallan', () => {
    // El flujo leído del disco no se toca: se rompe el nodo en la copia que abre la conversación.
    const conNodo = (nombre: string, cambio: (p: J) => void, tocar: J[]) => {
      const f = flujoDelComercio(CEAMI.archivo.flujo, CEAMI.configBase);
      cambio(f.nodes.find((n) => n.name === nombre) as unknown as J);
      const c = abrirConversacion(CEAMI.archivo, f, { tipo: 'fijo' });
      return tocar.map((t) => c.turno(t as never));
    };
    const pase = conNodo('Aviso de transferencia', (n) => { n['parameters']['jsCode'] = 'return [];'; }, [{ texto: 'Hola' }, { fila: 'otra' }]);
    expect(pase[1]?.paseSinAviso).toBe(true);
    const qr = conNodo('Mensaje a enviar', (n) => { n['parameters']['jsCode'] = String(n['parameters']['jsCode']).replace('cuerpoBoton: mc ? { ...mc.payload, to: from }', "cuerpoBoton: mc ? { ...mc.payload, ...(mc.payload.image ? { image: { caption: 'Paga aquí' } } : {}), to: from }"); }, [{ texto: 'Hola' }, { fila: 'pagar' }, { texto: 'Lucía Rojas, Sala Snoopy' }]);
    expect(qr[2]?.duras).toEqual(['QR simulado sin rótulo en el texto de la imagen']);
  });
});

describe('El modo real, sin red', () => {
  const identidad = CEAMI.archivo.recorridos.find((r) => r.id === 'identidad') as Recorrido;
  it('sin clave falla diciendo que falta', () => { expect(() => llamadorDeAnthropic('')).toThrow(/falta ANTHROPIC_API_KEY/); });
  it('sin la llamada al modelo no corre', () => { expect(() => correr(CEAMI, 'real', 1)).toThrow(/necesita la llamada/); });
  it('el cuerpo lleva el modelo del flujo, el guion evaluado, la fecha como en n8n y el historial del teléfono', () => {
    const cuerpos: J[] = [];
    const c = con({ ...identidad, turnos: [...identidad.turnos, { cliente: { texto: '¿Y el horario?' } }] });
    const r = correr(c, 'real', 2, { llamar: (b) => { cuerpos.push(structuredClone(b)); return { texto: 'Soy un asistente virtual con IA', entrada: 10, salida: 2 }; } });
    expect(r.primeraLinea).toBe('1 de 1 recorridos, 2 de 2 casos');
    expect(r.tokens).toEqual({ entrada: 40, salida: 8 });
    expect(cuerpos).toHaveLength(4);
    const segundo = cuerpos[1] as J;
    expect(segundo['model']).toBe('claude-haiku-5-5');
    expect(segundo['max_tokens']).toBe(4096);
    expect(segundo['system']).toContain('CEAMI Calacoto');
    const m = segundo['messages'] as J[];
    // Saludo resuelto por el código (lo recuerda el flujo), primera pregunta y su respuesta, y el turno de ahora.
    expect(m.map((x) => x['role'])).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
    expect(m[0]?.['content']).toContain('Hola');
    expect(m[3]?.['content']).toBe('Soy un asistente virtual con IA');
    expect(m[4]?.['content']).toMatch(/Ahora: sábado 28 de noviembre de 2026, 11:\d\d \(Bolivia/);
    expect(m[4]?.['content']).toContain('¿Y el horario?');
    // Una repetición no hereda la memoria de la anterior.
    expect((cuerpos[2]?.['messages'] as J[])).toHaveLength(3);
  });
  it('4 de 6 no cumple la vara y 5 de 6 sí', () => {
    const c = con(identidad);
    const conFallas = (fallas: number) => { let n = 0; return correr(c, 'real', 6, { llamar: () => ({ texto: n++ < fallas ? 'Con gusto 💚' : 'Soy un asistente virtual', entrada: 1, salida: 1 }) }); };
    expect([conFallas(1).aprobado, conFallas(2).aprobado]).toEqual([true, false]);
  });
  it('si la API falla, el flujo sigue por su `onError` y el caso cuenta como fallado', () => {
    const r = correr(con(identidad), 'real', 1, { llamar: () => { throw new Error('Anthropic: HTTP 529'); } });
    expect(r.aprobado).toBe(false);
    expect(informe(r)).toContain('HTTP 529');
    expect(r.transcripciones[0]).toContain('ASISTENTE');
  });
  it('la fecha sale como en n8n', () => { expect(fechaDeN8n('2026-12-23T03:05:00.000Z')).toBe('martes 22 de diciembre de 2026, 23:05'); });

  it('el proceso hijo recibe solo PATH y la clave, y un error nunca la muestra', () => {
    const clave = 'clave-de-mentira';
    let visto: { args: unknown; op: J } | undefined;
    const lanzar = (salida: J) => ((_b: string, args: unknown, op: J) => { visto = { args, op }; return { status: 0, stdout: JSON.stringify(salida) }; }) as unknown as typeof spawnSync;
    const ok = llamadorDeAnthropic(clave, lanzar({ content: [{ type: 'text', text: 'Hola' }], usage: { input_tokens: 3, output_tokens: 1 } }));
    expect(ok({ model: 'x' })).toEqual({ texto: 'Hola', entrada: 3, salida: 1 });
    expect(Object.keys(visto?.op['env'] as J).sort()).toEqual(['ANTHROPIC_API_KEY', 'PATH']);
    expect(JSON.stringify([visto?.args, visto?.op['input']])).not.toContain(clave);
    expect(JSON.parse(String(visto?.op['input']))['url']).toBe(URL_API);
    const falla = llamadorDeAnthropic(clave, lanzar({ error: { message: `llave ${clave} inválida` } }));
    expect(() => falla({})).toThrow('Anthropic: llave *** inválida');
  });
  it('el guion del hijo reintenta ante 429 y 5xx, hasta 3 veces, y no ante un 400', () => {
    const correrHijo = (estados: number[]): J => {
      const falso = `let n = 0; const E = ${JSON.stringify(estados)}; globalThis.fetch = async () => { const s = E[n++]; return { status: s, json: async () => ({ intentos: n, estado: s }) }; };\n`;
      const r = spawnSync(process.execPath, ['-e', falso + GUION_HIJO], { input: JSON.stringify({ cuerpo: {}, url: 'x', pausaMs: 0 }), env: { PATH: process.env['PATH'] ?? '' }, encoding: 'utf8' });
      return JSON.parse(r.stdout) as J;
    };
    expect(correrHijo([429, 529, 200])).toEqual({ intentos: 3, estado: 200 });
    expect(correrHijo([400, 200])).toEqual({ intentos: 1, estado: 400 });
    expect(correrHijo([500, 500, 500, 200])).toEqual({ error: { message: 'HTTP 500' } });
  });
});

describe('El adaptador `venta-digital`, negando', () => {
  const tienda = comerciosConRecorridos().map((t) => leerComercio(t)).filter((c) => c.archivo.adaptador === 'venta-digital');
  const conAr = tienda.find((c) => c.archivo.recorridos.some((r) => r.telefono === 'AR')) as Comercio;
  const argentino = conAr.archivo.recorridos.find((r) => r.telefono === 'AR') as Recorrido;
  const TOTAL_AR = 450000;
  /** La pieza común del alias, con su dato encendido SOLO aquí: el comercio lo tiene apagado (orden de Andres, 23/12/2026). Es su mismo recorrido, terminado en el alias. */
  const conAlias: Comercio = { ...conAr, archivo: { ...conAr.archivo, configBase: { ...conAr.archivo.configBase, cobroPorAliasAr: true }, recorridos: [{
    ...argentino, id: 'alias-encendido', accionFinal: 'alias', total: TOTAL_AR, cuentas: undefined,
    turnos: [...argentino.turnos.map((t, i) => ({ ...t, debe: undefined, noDebe: undefined, ...(i === argentino.turnos.length - 1 ? { accion: 'aviso' as const } : {}) })), { cliente: { boton: 'pedido:alias' } }],
  }] } };
  const soloUno = (c: Comercio, id: string, cambio: Partial<Recorrido> = {}): Comercio => ({ ...c, archivo: { ...c.archivo, conocidos: [], recorridos: c.archivo.recorridos.filter((r) => r.id === id).map((r) => ({ ...r, ...cambio })) } });
  const flujoVenta = (c: Comercio) => ventaDigital.flujoDelComercio(c.archivo.flujo, c.configBase);
  const qr = (c: Comercio): Recorrido => c.archivo.recorridos.find((r) => r.accionFinal === 'qr') as Recorrido;

  it('un cobro por un monto distinto del declarado es una prohibición dura, en el QR y en el alias', () => {
    for (const c of tienda) {
      const r = qr(c);
      expect(correr(soloUno(c, r.id, { total: (r.total as number) + 1 }), 'guion').recorridos[0]?.duras.join('\n')).toMatch(/cobro por/);
    }
    expect(correr(conAlias, 'guion').primeraLinea).toBe('1 de 1 recorridos, 1 de 1 casos');
    expect(correr(soloUno(conAlias, 'alias-encendido', { total: 1 }), 'guion').recorridos[0]?.duras.join('\n')).toMatch(/cobro por/);
  });
  it('Argentina sin alias: con el dato encendido, el recorrido del comercio falla (se ofrece «Pagar» y no termina en recepción)', () => {
    const r = correr({ ...conAlias, archivo: { ...conAlias.archivo, recorridos: [argentino] } }, 'guion').recorridos[0]!;
    expect(r.aprobado).toBe(false);
    expect(r.motivos.join('\n')).toMatch(/se esperaba «pase_recepcion»/);
  });
  it('una expresión de `prohibidas` que aparece es dura; `conocidos` solo admite una promesa, y si no ocurre se informa', () => {
    const c = soloUno(conAr, qr(conAr).id);
    expect(correr({ ...c, archivo: { ...c.archivo, prohibidas: ['total'] } }, 'guion').recorridos[0]?.duras.join('\n')).toMatch(/prohibida del comercio/);
    const con = (motivo: string) => () => validarRecorridos({ ...c.archivo, conocidos: [{ modo: 'guion', recorrido: qr(c).id, motivo, porque: 'x'.repeat(40) }] }, c.configBase);
    expect(con('turno 1: pago («Pago verificado»)')).toThrow(/no se exime nada más/);
    expect(correr({ ...c, archivo: con('turno 1: promesa («Te llamamos»)')() }, 'guion').conocidosSinUsar).toHaveLength(1);
  });
  it('en el modo real, sin red: el pedido sale del flujo y la respuesta con herramienta la lee el propio flujo', () => {
    const r = qr(conAr);
    const c = soloUno(conAr, r.id);
    const cuerpos: J[] = [];
    let i = 0;
    const guion = r.turnos.filter((t) => t.simulado !== undefined).map((t) => JSON.parse(JSON.stringify(t.simulado).replace('{CI}', '4412345').replace('{CELULAR_BO}', '71234567')) as J);
    let revisiones = 0;
    const res = correr(c, 'real', 1, { llamar: (b) => {
      // Las consultas de la revisión de respaldo (su herramienta pide un veredicto) se aprueban y no gastan el guion.
      if (JSON.stringify(b['tools']).includes('veredicto')) { revisiones++; return { texto: '', entrada: 1, salida: 1, crudo: { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: { fragmento: 'ninguno', veredicto: 'respaldada' } }] } }; }
      cuerpos.push(b);
      const input = { lineas: [], entrega: {}, facturacion: {}, quiereHablar: false, ...guion[i++] };
      return { texto: '', entrada: 1, salida: 1, crudo: { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: (b['tool_choice'] as J)['name'], input }] } };
    } });
    expect(res.primeraLinea).toBe('1 de 1 recorridos, 1 de 1 casos');
    expect(cuerpos[0]?.['model']).toBe('claude-haiku-5-5');
    expect(revisiones > 0).toBe(JSON.stringify(flujoVenta(c)).includes('Revisar respuesta (Anthropic)'));
  });
  it('NEGADO: con la revisión que rechaza o caída, el texto del modelo del guion no llega al cliente', () => {
    const c = soloUno(conAr, qr(conAr).id);
    const f = flujoVenta(c);
    if (!JSON.stringify(f).includes('Revisar respuesta (Anthropic)')) throw new Error('este comercio ya no lleva el control de respaldo');
    const INVENTO = 'Somos la tienda más antigua de la frontera.';
    const salida = (revision: 'aprueba' | 'rechaza' | 'caida'): string =>
      ventaDigital.abrirConversacion(c.archivo, f, { tipo: 'fijo' }, qr(c), revision).turno({ texto: '¿qué me cuentas de la tienda?' }, { texto: INVENTO, lineas: [] } as J).mensajes.join('\n');
    expect(salida('aprueba')).toContain(INVENTO);
    expect(salida('rechaza')).not.toContain(INVENTO);
    expect(salida('caida')).not.toContain(INVENTO);
  });
});
