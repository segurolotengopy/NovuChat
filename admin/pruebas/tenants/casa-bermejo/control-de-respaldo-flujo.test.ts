/**
 * EL CONTROL DE RESPALDO en el flujo de Casa Bermejo (Analisis/52, anexo F; Andres, 25/12/2026: «Sí, construirlo apagado»).
 * ENCENDIDO desde el 26/12/2026 (reclamo de Andres): los flujos versionados llevan el control y corren de punta a punta con el revisor simulado. Sin él (quitado o con "false") queda el flujo de 83 y 75 nodos. Datos ficticios.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { armarCasaBermejo, cargarDatos, CONFIG, guardias, OPCIONES_DEL_CONTROL } from '../../../../Flujos/clientes/casa-bermejo/construir.mjs';
import { hallazgosDelControl, injertarControlDeRespaldo, NODOS_DEL_CONTROL, sinControlDeRespaldo } from '../../../../Flujos/src/core/modelo/control-de-respaldo.mjs';
import { WEBHOOK_DEL_CARRITO } from '../../../../Flujos/src/modulos/catalogo-web/carrito-del-catalogo.mjs';
import { leerProyecto } from '../../../../Flujos/src/core/sin-agente/construir.mjs';
import { ANA, CARPETA, crear, hablar, modelo, mTexto, mToque, PID, PRODUCCION, PRUEBA, textos, type Opciones } from './mundo';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;
const OPC = { ...OPCIONES_DEL_CONTROL, modelo: 'claude-haiku-5-5', credencial: 'Anthropic NovuChat' };
const encender = (f: unknown): J => injertarControlDeRespaldo(structuredClone(f) as never, OPC) as J;
const apagar = (f: unknown): J => sinControlDeRespaldo(f as never) as J;
const ENCENDIDO = PRODUCCION as unknown as J;
const APAGADO = apagar(PRODUCCION);
const CATALOGO_BASE = { textoLibreParaTodos: 'true' };
const respuesta = (texto: string, extra: J = {}): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: modelo(texto, extra) }] });
const VALE = { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: { fragmento: 'ninguno', veredicto: 'respaldada' } }] };
const NO_VALE = { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: { fragmento: 'lo inventado', veredicto: 'sin_respaldo' } }] };
const CAE = { error: { message: 'sobrecargado', httpCode: '529' } };
const PEDIDO_MALO = { error: { message: 'inválido', httpCode: '400' } };
const FINAL_REAL = String((ENCENDIDO['nodes'] as J[]).find((n) => n['name'] === 'Conversar con el modelo')?.['parameters'].jsCode);

/** Un turno con el control encendido. Devuelve lo que salió y qué se le mandó a Anthropic. */
function turno(o: { primera: J; revision?: J; segunda?: J; revision2?: J; dice?: string; opciones?: Opciones }) {
  const llamadas: { nodo: string; cuerpo: J | undefined }[] = [];
  const doble = (nodo: string, r: J | undefined) => (ll: J) => { llamadas.push({ nodo, cuerpo: ll['cuerpo'] }); if (r === undefined) throw new Error(`no se esperaba «${nodo}»`); return r; };
  const m = crear({
    ...o.opciones, flujo: ENCENDIDO as never, base: { ...CATALOGO_BASE, ...(o.opciones?.base ?? {}) },
    dobles: {
      'Conversar con el modelo (Anthropic)': doble('primera', o.primera),
      'Revisar respuesta (Anthropic)': doble('revision', o.revision), 'Rehacer respuesta (Anthropic)': doble('rehacer', o.segunda), 'Revisar segunda respuesta (Anthropic)': doble('revision2', o.revision2),
      'Conversar con el modelo': undefined,
    } as never,
  });
  const r = hablar(m, ANA, mTexto(o.dice ?? '¿qué me puedes contar de la tienda?'));
  return { salio: textos(r).join('\n'), r, llamadas, pasos: llamadas.map((l) => l.nodo) };
}
const BUENA = 'Somos importadores directos y los equipos son nuevos, con garantía oficial.';

describe('encendido en los versionados (26/12/2026); quitarlo devuelve el flujo de antes', () => {
  it('los dos flujos versionados llevan los 7 nodos del control, sin hallazgos, y el dato está en "true"', () => {
    for (const f of [PRODUCCION, PRUEBA] as unknown as J[]) {
      expect((f['nodes'] as J[]).filter((n) => NODOS_DEL_CONTROL.includes(n['name']))).toHaveLength(7);
      expect(hallazgosDelControl(f as never, OPC)).toEqual([]);
    }
    const datos = JSON.parse(readFileSync(join(CARPETA, '../../../admin/scripts/datos/casa-bermejo/casa-bermejo.json'), 'utf8')) as J;
    expect(datos['configBase'].controlDeRespaldo).toBe('true');
  });
  it('quitarlo deja 83 y 75 nodos sin código del control, y volver a injertarlo devuelve el versionado byte a byte', () => {
    for (const [f, n] of [[PRODUCCION, 83], [PRUEBA, 75]] as const) {
      expect(apagar(f)['nodes']).toHaveLength(n);
      expect(JSON.stringify(apagar(f))).not.toMatch(/rsVeredicto|RS_CONSIGNA/);
      expect(JSON.stringify(encender(apagar(f)))).toBe(JSON.stringify(f));
    }
  });
});

describe('encendido: la forma', () => {
  it('suma 7 nodos, pasa las guardias del armador y NEGADO: un nodo tocado, una credencial ajena o una conexión cambiada no pasan', () => {
    expect((ENCENDIDO['nodes'] as J[]).length).toBe((APAGADO['nodes'] as J[]).length + 7);
    expect(hallazgosDelControl(ENCENDIDO as never, OPC)).toEqual([]);
    const h = (cambia: (f: J) => void): string => { const f = structuredClone(ENCENDIDO); cambia(f); return (guardias('produccion', f, {}) as string[]).filter((x) => /respaldo|api\.anthropic|credencial/.test(x)).join('\n'); };
    const nodo = (f: J, n: string): J => (f['nodes'] as J[]).find((x) => x['name'] === n)!;
    expect(h(() => undefined)).toBe('');
    expect(h((f) => { nodo(f, 'Decidir revisión')['parameters'].jsCode += '\n'; })).toMatch(/Decidir revisión/);
    expect(h((f) => { nodo(f, 'Revisar respuesta (Anthropic)')['credentials'] = { anthropicApi: { id: '', name: 'Otra' } }; })).toMatch(/Revisar respuesta/);
    expect(h((f) => { nodo(f, 'Revisar respuesta (Anthropic)')['parameters'].url = 'https://ejemplo.test/v1/messages'; })).not.toBe('');
    expect(h((f) => { f['connections']['¿Rehacer respuesta?'].main.reverse(); })).toMatch(/Rehacer respuesta/);
  });
  it('las líneas reservadas son las que de verdad llevan datos del cliente en el contexto del turno', () => {
    const frases = (JSON.parse(readFileSync(join(CARPETA, '../../../admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as J)['frases'] as Record<string, string>;
    const conDatosDelCliente = ['b.promptEntrega', 'b.promptNotas', 'b.promptNotaCarrito'].map((k) => String(frases[k]));
    for (const t of conDatosDelCliente) expect(OPCIONES_DEL_CONTROL.reservados.some((r: string) => t.startsWith(r)), t.slice(0, 40)).toBe(true);
  });
  it('el código final corre de verdad (no lo reemplaza un doble)', () => { expect(FINAL_REAL).toContain('rsFinal('); });
});

describe('encendido: qué recibe el cliente', () => {
  it('respaldada: sale entera, con una sola consulta más', () => {
    const t = turno({ primera: respuesta(BUENA), revision: VALE });
    expect(t.salio).toContain(BUENA);
    expect(t.pasos).toEqual(['primera', 'revision']);
  });
  it('sin respaldo: se vuelve a pedir una vez y sale la segunda, no la primera', () => {
    const t = turno({ primera: respuesta('Regalamos un soporte de pared con cada equipo.'), revision: NO_VALE, segunda: respuesta(BUENA), revision2: VALE });
    expect(t.salio).toContain(BUENA);
    expect(t.salio).not.toMatch(/soporte/);
    expect(t.pasos).toEqual(['primera', 'revision', 'rehacer', 'revision2']);
  });
  it.each([['rechazada', respuesta('Y también regalamos la instalación.'), NO_VALE], ['sin revisión', respuesta('Y también regalamos la instalación.'), CAE], ['el modelo cayó al rehacer', CAE, PEDIDO_MALO]])(
    'NEGADO: si la segunda no se aprueba (%s), no sale nada inventado: pasa con recepción, con aviso y botón', (_n, segunda, revision2) => {
      const t = turno({ primera: respuesta('Regalamos un soporte de pared.'), revision: NO_VALE, segunda, revision2 });
      expect(t.salio).not.toMatch(/regalamos|soporte/i);
      expect(t.salio).toMatch(/recepci[oó]n/i);
      expect(JSON.stringify(t.r.mensajes)).toMatch(/wa\.me|cta_url/);
      expect(JSON.stringify(t.r)).toContain('Enviar aviso');
    });
  it('el servicio de revisión cayó: nada del modelo sale, sin rehacer: pasa con recepción', () => {
    const t = turno({ primera: respuesta(BUENA), revision: CAE });
    expect(t.salio).not.toContain(BUENA);
    expect(t.salio).toMatch(/recepci[oó]n/i);
    expect(t.pasos).toEqual(['primera', 'revision']);
    expect(t.r.avisos).toHaveLength(1);
  });
  it('NEGADO: una respuesta entre cercas (el flujo la leería) también se revisa', () => {
    const cercada = { stop_reason: 'end_turn', content: [{ type: 'text', text: '```json\n' + JSON.stringify(modelo('Regalamos un soporte.')) + '\n```' }] };
    const t = turno({ primera: cercada, revision: CAE });
    expect(t.salio).not.toMatch(/soporte/i);
    expect(t.pasos).toEqual(['primera', 'revision']);
  });
  it('las consultas de revisión reintentan una vez y el control no agrega más de 45 s en el peor caso', () => {
    const nodo = (n: string): J => (PRODUCCION.nodes as unknown as J[]).find((x) => x['name'] === n)!;
    const peor = (n: string): number => { const x = nodo(n); const veces = x['retryOnFail'] ? Number(x['maxTries']) : 1; return veces * Number(x['parameters'].options.timeout) + (veces - 1) * Number(x['waitBetweenTries'] ?? 0); };
    for (const n of ['Revisar respuesta (Anthropic)', 'Revisar segunda respuesta (Anthropic)']) expect(nodo(n)).toMatchObject({ retryOnFail: true, maxTries: 2, waitBetweenTries: 500 });
    const total = ['Revisar respuesta (Anthropic)', 'Rehacer respuesta (Anthropic)', 'Revisar segunda respuesta (Anthropic)'].reduce((s, n) => s + peor(n), 0);
    expect(total).toBeLessThanOrEqual(45000);
  });
  it('el modelo cayó: el turno termina como hoy', () => {
    const hoy = textos(hablar(crear({ flujo: APAGADO as never, modeloDice: 'cae', base: CATALOGO_BASE }), ANA, mTexto('¿qué me puedes contar de la tienda?'))).join('\n');
    expect(turno({ primera: CAE, revision: PEDIDO_MALO }).salio).toBe(hoy);
  });
  it.each(['Listo, recibimos tu pago.', 'No soy un robot, soy una persona del equipo.', 'Cuesta 50 dólares.'])('NEGADO: aunque el revisor apruebe todo, las prohibiciones siguen: «%s» no sale', (malo) => {
    expect(turno({ primera: respuesta(malo), revision: VALE }).salio).not.toContain(malo);
  });
  it('NEGADO: una promesa sin mecanismo, aunque se apruebe, pasa con recepción', () => {
    const t = turno({ primera: respuesta('Lo consulto y en un rato te escribo.'), revision: VALE });
    expect(t.salio).toMatch(/recepci[oó]n/i);
    expect(JSON.stringify(t.r)).toContain('Enviar aviso');
  });
  it('los mensajes que salen son los mismos que hoy: el control no agrega ninguno', () => {
    const hoy = hablar(crear({ flujo: APAGADO as never, modeloDice: modelo(BUENA), base: CATALOGO_BASE }), ANA, mTexto('¿qué me puedes contar de la tienda?'));
    expect(turno({ primera: respuesta(BUENA), revision: VALE }).r.mensajes.length).toBe(hoy.mensajes.length);
  });
});

/** Un mundo de varios turnos con el control encendido: `rechaza` hace que ninguna respuesta se apruebe. */
function mundoDeVarios(opciones: Opciones, crearCon: (o: Opciones) => ReturnType<typeof crear> = crear) {
  const st = { rechaza: false, lineas: [] as J[] };
  const m = crearCon({
    ...opciones, flujo: ENCENDIDO as never, base: { ...CATALOGO_BASE, ...(opciones.base ?? {}) },
    dobles: {
      'Conversar con el modelo (Anthropic)': () => respuesta(st.rechaza ? 'Regalamos un soporte.' : 'Listo.', { lineas: st.lineas }), 'Rehacer respuesta (Anthropic)': () => respuesta('Regalamos otro soporte.', { lineas: st.lineas }),
      'Revisar respuesta (Anthropic)': () => (st.rechaza ? NO_VALE : VALE), 'Revisar segunda respuesta (Anthropic)': () => (st.rechaza ? NO_VALE : VALE), 'Conversar con el modelo': undefined,
    } as never,
  });
  return { m, st };
}
const LISTO: Opciones = { entregaPrevia: { modo: 'Retiro en tienda', nombre: 'Ana Pérez', documento: '4412345', celular: '59170000001' } };
describe('encendido: sin nada aprobado, el pase con recepción es un HECHO (aviso y botón), no una frase', () => {
  const conPedido = () => { const { m, st } = mundoDeVarios(LISTO); st.lineas = [{ id: 'billetera-cuero', cantidad: 1, detalle: '' }]; hablar(m, ANA, mTexto('quiero una billetera de cuero')); return { m, st }; };
  const pasa = (r: ReturnType<typeof hablar>): void => {
    expect(textos(r).join('\n')).not.toMatch(/regal|soporte/i);
    expect(r.avisos.length).toBeGreaterThan(0);
    expect(r.avisos.map((a) => a.cuerpo).join('\n')).not.toMatch(/inconveniente técnico/);   // el motivo es que no hay respuesta con respaldo, no que el modelo cayó
    expect(JSON.stringify(r.mensajes)).toMatch(/wa\.me/);
  };
  it('con el QR abierto; el pedido queda intacto', () => {
    const { m, st } = conPedido();
    hablar(m, ANA, mTexto('confirmo'));
    const antes = JSON.stringify((m.sd['casabermejo'] as J)[ANA].carrito);
    st.rechaza = true;
    pasa(hablar(m, ANA, mTexto('¿regalan algo con la compra?')));
    expect(JSON.stringify((m.sd['casabermejo'] as J)[ANA].carrito)).toBe(antes);
  });
  it('con el pedido listo, antes de confirmar', () => { const { m, st } = conPedido(); st.rechaza = true; pasa(hablar(m, ANA, mTexto('¿regalan algo con la compra?'))); });
  it('en la ventana de 2 h tras pedir una persona', () => {
    const { m, st } = conPedido();
    expect(hablar(m, ANA, mTexto('quiero hablar con una persona')).avisos.length).toBeGreaterThan(0);
    st.rechaza = true;
    const r = hablar(m, ANA, mTexto('¿regalan algo con la compra?'));
    expect(textos(r).join('\n')).toMatch(/ya recibió tu aviso anterior/);   // el aviso ya salió: no se repite, y se dice
    expect(textos(r).join('\n')).not.toMatch(/regal|soporte/i);
    expect(JSON.stringify(r.mensajes)).toMatch(/wa\.me/);
  });
  it('carrito pegado con «Nota:»: sigue el pedido, no se promete nada y la nota queda guardada para la tienda', () => {
    const { m, st } = mundoDeVarios(LISTO);
    st.rechaza = true;
    const r = hablar(m, ANA, mTexto('Hola, quiero comprar estos productos:\n1 x Billetera de cuero (cód. billetera-cuero): Bs 450 c/u, subtotal Bs 450\nTotal referencial: Bs 450\nNota: ¿Regalan un soporte?'));
    expect(textos(r).join('\n')).not.toMatch(/regalamos|te paso con|responde recepci/i);
    expect((m.sd['casabermejo'] as J)[ANA].carrito.length).toBe(1);
    expect(JSON.stringify((m.sd['casabermejo'] as J)[ANA])).toContain('¿Regalan un soporte?');
  });
});

describe('encendido: sin nada aprobado, lo que el cliente pidió en el turno se cumple igual', () => {
  const B: J = { id: 'billetera-cuero', cantidad: 1, detalle: '' };
  const fichaDe = (m: ReturnType<typeof crear>): J => (m.sd['casabermejo'] as J)[ANA] as J;
  const carrito = (m: ReturnType<typeof crear>): string => (fichaDe(m)['carrito'] as J[]).map((l) => `${l['cantidad']}x${l['id']}`).join(',');
  /** El MISMO turno con la respuesta aprobada y con las dos rechazadas (o la revisión caída): la ficha (pedido, entrega, cierre) tiene que quedar igual. */
  function comparar(opciones: Opciones, previos: J[], turnoFinal: J, lineas: J[], extra: J = {}, noVale: J = NO_VALE) {
    return [false, true].map((rechaza) => {
      const est = { rechaza: false, lineas: [B] as J[], extra: {} as J };
      const r = () => respuesta(est.rechaza ? 'Regalamos un soporte.' : 'Listo.', { lineas: est.lineas, ...est.extra });
      const v = () => (est.rechaza ? noVale : VALE);
      const m = crear({ ...opciones, flujo: ENCENDIDO as never, base: CATALOGO_BASE, dobles: { 'Conversar con el modelo (Anthropic)': r, 'Rehacer respuesta (Anthropic)': r, 'Revisar respuesta (Anthropic)': v, 'Revisar segunda respuesta (Anthropic)': v, 'Conversar con el modelo': undefined } as never });
      for (const p of previos) hablar(m, ANA, p as never);
      Object.assign(est, { rechaza, lineas, extra });
      const t = hablar(m, ANA, turnoFinal as never);
      return { carrito: carrito(m), entrega: JSON.stringify(fichaDe(m)['entrega']), salio: textos(t).join('\n'), avisos: t.avisos.map((a) => a.cuerpo).join('\n'), mensajes: t.mensajes.length };
    }) as [Res, Res];
  }
  type Res = { carrito: string; entrega: string; salio: string; avisos: string; mensajes: number };
  const quiero = mTexto('quiero una billetera de cuero');
  const LLAVERO: J = { id: 'llavero-llama', cantidad: 1, detalle: '' };
  it.each<[string, Opciones, J[], J, J[], J]>([
    ['agrega otra pieza', LISTO, [quiero], mTexto('agrega un llavero de llama'), [B, LLAVERO], {}],
    ['sube la cantidad', LISTO, [quiero], mTexto('mejor que sean 3 billeteras'), [{ ...B, cantidad: 3 }], {}],
    ['quita la pieza', LISTO, [quiero], mTexto('quita la billetera'), [], {}],
    ['elige el recojo', {}, [quiero], mTexto('lo recojo en tienda'), [B], { entrega: { modo: 'Retiro en tienda', nombre: '', documento: '' } }],
    ['da sus datos', {}, [quiero, mToque('entrega:retiro', 'Recojo en tienda')], mTexto('Ana Pérez 4412345 59170000001'), [B], { entrega: { modo: '', nombre: 'Ana Pérez', documento: '4412345' } }],
    ['confirma', LISTO, [quiero], mTexto('confirmo'), [B], {}],
    ['pega un carrito nuevo con nota', LISTO, [quiero], mTexto('Hola, quiero comprar estos productos:\n2 x Billetera de cuero (cód. billetera-cuero): Bs 450 c/u, subtotal Bs 900\nTotal referencial: Bs 900\nNota: ¿Regalan un soporte?'), [], {}],
  ])('%s', (_n, opciones, previos, final, lineas, extra) => {
    for (const noVale of [NO_VALE, CAE]) {
      const [aprobada, rechazada] = comparar(opciones, previos, final, lineas, extra, noVale);
      expect(rechazada.carrito).toBe(aprobada.carrito);
      expect(rechazada.entrega).toBe(aprobada.entrega);
      expect(rechazada.mensajes).toBeGreaterThan(0);
      expect(rechazada.salio).not.toMatch(/regalamos|inconveniente/i);
      expect(rechazada.avisos).not.toMatch(/inconveniente técnico/);
    }
  });
  it('los turnos de arriba de verdad cambian el pedido (la comparación no es vacía)', () => {
    expect(comparar(LISTO, [quiero], mTexto('agrega un llavero de llama'), [B, LLAVERO])[1].carrito).toBe('1xbilletera-cuero,1xllavero-llama');
    expect(comparar(LISTO, [quiero], mTexto('quita la billetera'), [])[1].carrito).toBe('');
  });
  it.each<[string, Opciones]>([['con la entrega completa', LISTO], ['sin los datos de la entrega', {}]])('el carrito del catálogo web con nota, %s: sigue el pedido y la nota queda guardada para el aviso a la tienda', (_n, opciones) => {
    const { m, st } = mundoDeVarios(opciones);
    st.rechaza = true;
    const t = m.turno({
      headers: { 'x-novuchat-numero': PID, 'x-novuchat-timestamp': String(m.ahora()), 'x-novuchat-signature': `sha256=${'0'.repeat(64)}` },
      body: { tipo: 'carrito', tenantId: 'casa-bermejo', telefono: ANA, accion: 'responder', pedidoId: 'cat_r_1', conversacionId: `wa_${ANA}`, ventanaAbierta: true, items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 1, subtotal: 450, precioCentavos: 45000 }], total: 450, moneda: 'BOB', mercado: 'BO', catalogo: 'externo', entrega: 'retiro', costoEnvio: 0, direccion: '', nota: '¿Regalan un soporte?', descartados: [] },
    }, { via: WEBHOOK_DEL_CARRITO, tolerarFallo: true });
    expect(textos(t).join('\n')).not.toMatch(/regalamos/i);
    expect(carrito(m)).toBe('1xbilletera-cuero');
    expect(fichaDe(m)['nota']).toBe('¿Regalan un soporte?');
  });
});

describe('encendido por el DATO del comercio, por el armador', () => {
  it.each([['true', 90, 82], ['false', 83, 75], [undefined, 83, 75]])('controlDeRespaldo "%s" → %i y %i nodos', (valor, prod, prueba) => {
    const datos = cargarDatos() as unknown as J;
    if (valor === undefined) delete datos['configBase'].controlDeRespaldo; else datos['configBase'].controlDeRespaldo = valor;
    const proyecto = leerProyecto(CARPETA, CONFIG as never) as unknown as { variantes: J[] };
    const armados = proyecto.variantes.map((v) => JSON.parse(armarCasaBermejo(proyecto as never, datos as never, v as never) as string) as J);
    expect(armados.map((f) => (f['nodes'] as J[]).length)).toEqual([prod, prueba]);
    expect(guardias('produccion', armados[0], { mapaCrm: datos['crm'], credencialIngesta: datos['credenciales'].ingesta })).toEqual([]);
  });
});

describe('encendido: qué viaja a la revisión', () => {
  it('el guion y el catálogo del turno sí; los datos de entrega guardados (nombre, documento, teléfono) no', () => {
    const t = turno({ primera: respuesta(BUENA), revision: VALE, opciones: { entregaPrevia: { modo: 'Retiro en tienda', nombre: 'Ana Pérez', documento: '4412345' } } });
    const c = JSON.stringify(t.llamadas[1]!.cuerpo);
    expect(JSON.stringify(t.llamadas[0]!.cuerpo)).toContain('Ana Pérez');
    for (const dato of ['Ana Pérez', '4412345', ANA]) expect(c).not.toContain(dato);
    expect(c).toContain('CATÁLOGO VIVO');
    expect(c).toContain('Reglas de Oro');
  });
  it('al rehacer, el pedido y la entrega son los de la primera respuesta: solo cambia el texto', () => {
    const t = turno({ dice: 'quiero 2 billeteras de cuero', primera: respuesta('Te regalo otra.', { lineas: [{ id: 'billetera-cuero', cantidad: 2, detalle: '' }] }), revision: NO_VALE, segunda: respuesta('Listo.', { lineas: [] }), revision2: VALE });
    expect(t.salio).toMatch(/2 ×|2 x/);
    expect(t.salio).not.toMatch(/regalo/);
  });
});

describe('28/12/2026: un pase no provoca otro, y una respuesta larga no se pierde', () => {
  const CORTADA: J = { stop_reason: 'max_tokens', content: [{ type: 'tool_use', name: 'responder', input: { texto: 'El IKA cuesta 4.3' } }] };
  it('tras un pase, la revisión del turno siguiente no ve el texto del pase; NEGADO: sí ve lo que dijo el modelo', () => {
    const vistas: string[] = [];
    let dicho = '';
    const segundoTurno = (primero: J, pregunta: string): string => {
      let r = primero;
      const m = crear({ flujo: ENCENDIDO as never, base: CATALOGO_BASE, dobles: { 'Conversar con el modelo (Anthropic)': () => r, 'Revisar respuesta (Anthropic)': (ll: J) => { vistas.push(JSON.stringify(ll['cuerpo'].messages)); return VALE; }, 'Conversar con el modelo': undefined } as never });
      dicho = textos(hablar(m, ANA, mTexto(pregunta))).join(' ');
      r = respuesta(BUENA);
      hablar(m, ANA, mTexto('¿son nuevos?'));
      return vistas[vistas.length - 1]!;
    };
    expect(segundoTurno(respuesta('Te paso con recepción.', { quiereHablar: true }), 'quiero hablar con una persona')).not.toContain('MENSAJE ANTERIOR');
    expect(dicho).toContain('Ya avisé a recepción');
    expect(segundoTurno(respuesta(BUENA), '¿qué me puedes contar de la tienda?')).toContain('MENSAJE ANTERIOR');
  });
  it('cortada por larga: se vuelve a pedir y sale la breve, revisada; NEGADO: el trozo no sale y, cortada dos veces, pasa con recepción', () => {
    const t = turno({ primera: CORTADA, revision: PEDIDO_MALO, segunda: respuesta(BUENA), revision2: VALE });
    expect(t.salio).toContain(BUENA);
    const dos = turno({ primera: CORTADA, revision: PEDIDO_MALO, segunda: CORTADA, revision2: PEDIDO_MALO });
    expect(t.salio + dos.salio).not.toContain('4.3');
    expect(dos.salio).toMatch(/recepci[oó]n/i);
    expect(dos.r.mensajes).toHaveLength(1);
  });
  it('una respuesta larga con pase llega en renglones enteros, con el pase, en UN mensaje de hasta 1.024', () => {
    const larga = Array.from({ length: 14 }, (_, i) => `• Dato ${i + 1} de la tienda: los equipos son nuevos y tienen garantía oficial de fábrica.`).join('\n');
    const t = turno({ primera: respuesta(larga + '\n\nTe paso con recepción para el resto.', { quiereHablar: true }), revision: VALE });
    expect(t.r.mensajes).toHaveLength(1);
    expect(t.salio).toContain('• Dato 3 de la tienda');
    expect(t.salio).toMatch(/Ya avisé a recepción/);
    expect(t.salio.length).toBeLessThanOrEqual(1024);
    for (const l of t.salio.split('\n').filter((x) => x.startsWith('•'))) expect(l).toMatch(/fábrica\.$/);
  });
});

/** LA REVISIÓN SE CORTABA POR LARGO (29/12/2026): el doble hace lo de la API: si el tope pedido no alcanza para lo que necesita escribir, corta sin veredicto. 1.019 es lo más que usó de verdad una revisión de catálogo y envío. */
describe('una revisión larga termina, y si se corta nada sale sin revisar', () => {
  const PIDE = 'Hola cómo estás me pasas catálogo y me das info para envío a argentina', LARGA = 'Tenemos varios modelos en el catálogo.\n\n' + Array.from({ length: 12 }, (_, i) => `• Equipo de muestra ${String.fromCharCode(65 + i)}, con garantía de la tienda`).join('\n'), CORTA = 'Tenemos varios modelos en el catálogo. ¿Cuál te interesa?';
  function conRevisor(necesita: (texto: string) => number) {
    const vio: { nodo: string; cuerpo: J }[] = [];
    const revisa = (nodo: string) => (ll: J) => { vio.push({ nodo, cuerpo: ll['cuerpo'] }); return necesita(String(ll['cuerpo'].messages[0].content)) > ll['cuerpo'].max_tokens ? { stop_reason: 'max_tokens', content: [{ type: 'tool_use', name: 'responder', input: { comprobacion: 'Precios: igual; garantías: ig' } }] } : VALE; };
    const m = crear({ flujo: ENCENDIDO as never, base: CATALOGO_BASE, dobles: {
      'Conversar con el modelo (Anthropic)': () => respuesta(LARGA), 'Revisar respuesta (Anthropic)': revisa('revision'),
      'Rehacer respuesta (Anthropic)': (ll: J) => { vio.push({ nodo: 'rehacer', cuerpo: ll['cuerpo'] }); return respuesta(CORTA); }, 'Revisar segunda respuesta (Anthropic)': revisa('revision2'), 'Conversar con el modelo': undefined } as never });
    const r = hablar(m, ANA, mTexto(PIDE));
    return { salio: textos(r).join('\n'), avisos: r.avisos.length, mensajes: r.mensajes.length, vio, pasos: vio.map((x) => x.nodo) };
  }
  it('AFIRMA: con lo que una revisión larga necesita de verdad (1.019), el cliente recibe la respuesta entera y no un pase', () => {
    const x = conRevisor(() => 1019);
    expect([x.avisos, x.mensajes, x.pasos]).toEqual([0, 1, ['revision']]); expect(x.salio).toContain('Equipo de muestra L');
  });
  it('AFIRMA: si aun así se corta, se pide más breve, se revisa de nuevo y esa sale', () => {
    const x = conRevisor((t) => (t.includes('Equipo de muestra') ? 5000 : 200));
    expect([x.avisos, x.mensajes, x.pasos]).toEqual([0, 1, ['revision', 'rehacer', 'revision2']]);
    expect(x.salio).toContain('¿Cuál te interesa?'); expect(x.salio).not.toContain('Equipo de muestra'); expect(JSON.stringify(x.vio[1]!.cuerpo)).toContain('700 caracteres o menos');
  });
  it('NEGADO: sin veredicto en las dos, no sale ningún texto del modelo: pasa con recepción', () => {
    const x = conRevisor(() => 5000);
    expect([x.avisos, x.mensajes]).toEqual([1, 1]); expect(x.salio).not.toMatch(/Equipo de muestra|Tenemos varios modelos/);
  });
  it('NEGADO: un rechazo de verdad sigue citando lo que no tiene respaldo; no pide brevedad', () => {
    const x = turno({ primera: respuesta(LARGA), revision: NO_VALE, segunda: respuesta(CORTA), revision2: VALE });
    const pedido = JSON.stringify(x.llamadas.find((l) => l.nodo === 'rehacer')!.cuerpo); expect(pedido).toContain('lo inventado'); expect(pedido).not.toContain('700 caracteres o menos');
  });
  it('el peor turno posible (todos los reintentos al límite) cabe en el tiempo del flujo', () => {
    const n = (ENCENDIDO['nodes'] as J[]).filter((x) => /Anthropic/.test(x['name']) && x['type'].endsWith('httpRequest'));
    const ms = n.reduce((s, x) => { const veces = x['retryOnFail'] ? x['maxTries'] : 1; return s + veces * x['parameters'].options.timeout + (veces - 1) * (x['waitBetweenTries'] ?? 0); }, 0);
    expect(n).toHaveLength(4); expect(ms).toBeLessThan(ENCENDIDO['settings'].executionTimeout * 1000 - 20_000);
  });
});
