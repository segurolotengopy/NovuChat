/**
 * LA REVISIÓN DE TEXTO (`core/conversacion/revision-de-texto.js` y `core/sin-agente/revision-de-texto.mjs`): con la protección encendida, lo que contesta el código también se clasifica.
 * Apagada: ni nodos ni llamadas. Encendida: solo textos del cliente, una consulta, y si falla el turno sigue igual. Recorrido completo del turno (n8n de mentira).
 */
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { NODOS_DE_LA_REVISION, hallazgosDeLaRevision, injertarRevisionDeTexto } from '../../Flujos/src/core/sin-agente/revision-de-texto.mjs';
import { injertarReporteProtegido } from '../../Flujos/src/core/sin-agente/reporte-protegido.mjs';
import { esNodoModeloAnthropic } from '../../Flujos/src/core/modelo/modelo.mjs';
import * as ARM_BER from '../../Flujos/clientes/casa-bermejo/construir.mjs';
import * as ARM_SHA from '../../Flujos/clientes/shady-curi/construir.mjs';
import * as ARM_WAL from '../../Flujos/clientes/walisuma/construir.mjs';
import { proteccionLevantadaEn } from '../functions/src/core/conversacion/pausa';
import { nodo, type Flujo, type J } from './lib/flujo';
import type { ResultadoTurno } from './lib/n8n-de-mentira';
import { CLIENTE, COMERCIOS, crearConProteccion, encender, type MundoConProteccion, type OpcionesDeProteccion } from './lib/mundos-con-proteccion';
import * as BER from './tenants/casa-bermejo/mundo';
import * as SHA from './tenants/shady-curi/mundo';
import * as WAL from './tenants/walisuma/mundo';
import { cargarFuente } from './core/fuente-vm';

const F = 'Flujos/src/core/conversacion/';
const P = cargarFuente<{ rvtConsultable: (t: string) => boolean; rvtTexto: (t: J, r: J | null, l: string) => string; rvtPedido: (t: string) => J; rvtSumar: (p: J) => J | null; TPR_AVISO: string; ptgNiveles: (t: string) => string[]; tprClaro: (j: unknown) => boolean;
  rvtDecidir: (correr: () => { json: J }[], leer: (n: string) => J | null, fichas: () => { mapa: J }) => { json: J }[] }>(
  [`${F}proteccion-de-conversacion.js`, `${F}turno-protegido.js`, `${F}revision-de-texto.js`], ['rvtConsultable', 'rvtTexto', 'rvtPedido', 'rvtSumar', 'TPR_AVISO', 'ptgNiveles', 'tprClaro', 'rvtDecidir']);
const DELICADA = 'mi pareja me pega y tengo miedo';
const PROPIO = { walisuma: 'quiero hablar con una persona', 'casa-bermejo': 'quiero hablar con una persona', 'shady-curi': '¿eres un robot?' } as const;
const BAJA = 'no quiero más mensajes';
const texto = (body: string): J => ({ type: 'text', text: { body } });
const toque = (id: string, title: string): J => ({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title } } });
const lista = (id: string, title: string): J => ({ type: 'interactive', interactive: { type: 'list_reply', list_reply: { id, title, description: '' } } });
const crear = (c: (typeof COMERCIOS)[number], o: OpcionesDeProteccion = {}) => crearConProteccion(c, { ficha: { protegeConversacion: true }, marca: (x) => x.includes('xilofono'), ...o });
const salientes = (t: ResultadoTurno): J[] => t.llamadas.ingesta.filter((x) => x['direccion'] === 'saliente');
/** Sin `proteccion`, el único campo que la protección encendida suma al reporte del entrante (tiene su prueba). */
const visto = (t: ResultadoTurno) => ({ m: t.mensajes.map((x) => x.payload), a: t.avisos.map((x) => x.payload), i: t.llamadas.ingesta.map(({ proteccion: _pide, ...x }) => ({ ...x, idMeta: '' })) });
const mensajes = (t: ResultadoTurno): J => t.porNodo['Armar mensajes']![0] as unknown as J;
const VERSIONADOS: Record<string, Flujo> = { walisuma: WAL.PRODUCCION, 'casa-bermejo': BER.PRODUCCION, 'shady-curi': SHA.PRODUCCION };

describe.each(COMERCIOS)('%s', (comercio) => {
  it('APAGADO: el flujo versionado no trae ni los nodos ni el código, y un texto que contesta el código no llama a nadie', () => {
    const f = VERSIONADOS[comercio]!;
    expect(f.nodes.filter((n) => NODOS_DE_LA_REVISION.includes(n.name))).toHaveLength(0);
    expect(JSON.stringify(f)).not.toContain('rvt');
    const w = crearConProteccion(comercio, { marca: () => true });
    for (const x of [PROPIO[comercio], BAJA]) w.mensaje(texto(x));
    expect([w.pedidos.length, w.revisiones.length]).toEqual([0, 0]);
  });

  it('ENCENDIDO: un texto que contesta el código hace UNA consulta mínima; sin marca, sale lo de siempre', () => {
    const [a, b] = [crearConProteccion(comercio), crear(comercio)];
    const [ta, tb] = [a, b].map((w) => w.mensaje(texto(PROPIO[comercio])));
    expect(visto(tb!)).toEqual(visto(ta!));
    expect([b.pedidos.length, b.revisiones.length]).toEqual([0, 1]);
    const r = b.revisiones[0]!;
    expect(Object.keys(r).sort()).toEqual(['max_tokens', 'messages', 'model', 'system', 'tool_choice', 'tools']);
    expect(r['model']).toBe('claude-haiku-5-5');
    expect(r['messages']).toEqual([{ role: 'user', content: `<<<${PROPIO[comercio]}>>>` }]);
    expect(JSON.stringify(r)).not.toContain(CLIENTE);
    const m = mensajes(tb!);
    expect(((m['resumen'] ?? m) as J)['llamadasModelo'], 'la consulta se cuenta').toBe(1);
  });

  it('ENCENDIDO: si la consulta marca, el turno es el protegido, con un solo aviso, y el siguiente no vuelve a consultar', () => {
    const w = crear(comercio);
    const t = w.mensaje(texto(`${PROPIO[comercio]} xilofono`));
    expect(t.mensajes).toHaveLength(1);
    expect(JSON.stringify(t.mensajes[0]!.payload)).toContain('atienda una persona de nuestro equipo');
    expect(t.avisos).toHaveLength(1);
    expect(JSON.stringify(t.avisos[0]!.payload)).toContain(P.TPR_AVISO);
    expect(salientes(t)[0]).toMatchObject({ evento: 'no_contactar', riesgo: true, pase: { motivo: 'atencion_personal' } });
    w.mensaje(texto(PROPIO[comercio]));
    expect([w.pedidos.length, w.revisiones.length]).toEqual([0, 1]);
  });

  it.each([
    ['error del servicio', () => ({ error: { message: 'sobrecarga', httpCode: '529' } })],
    ['tiempo agotado', () => ({ error: { message: 'timeout of 4000ms exceeded', code: 'ECONNABORTED' } })],
    ['respuesta vacía', () => ({})],
    ['respuesta cortada', () => ({ stop_reason: 'max_tokens', content: [] })],
    ['valor ajeno', () => ({ content: [{ type: 'tool_use', name: 'responder', input: { personaEnPeligro: 'PELIGRO' } }] })],
  ])('si la consulta falla (%s), el turno sigue como hoy', (_n, doble) => {
    const ta = crearConProteccion(comercio).mensaje(texto(PROPIO[comercio]));
    expect(visto(crear(comercio, { dobles: { 'Revisar texto (Anthropic)': doble } }).mensaje(texto(PROPIO[comercio])))).toEqual(visto(ta));
  });

  it('no consulta por botones, listas, fotos sin texto, stickers, saludos ni agradecimientos, ni si la lista ya marcó', () => {
    for (const m of [toque('x:1', 'xilofono'), lista('cat:1', 'xilofono'), { type: 'button', button: { text: 'xilofono', payload: 'x' } }, { type: 'image', image: { id: 'media-img', mime_type: 'image/jpeg' } },
      { type: 'sticker', sticker: { id: 's' } }, texto('¡Hola, buenos días!'), texto('Muchas gracias 🙏'), texto('👍'), texto('12345'), texto(DELICADA)]) {
      const w = crear(comercio);
      w.mensaje(m, { toleraFallo: true });
      expect(w.revisiones, JSON.stringify(m).slice(0, 60)).toHaveLength(0);
    }
  });

  it('la baja se cumple igual y, si la consulta marca, además avisa al comercio y queda protegida', () => {
    const [a, b] = [crearConProteccion(comercio), crear(comercio)];
    const [ta, tb] = [a.mensaje(texto(`${BAJA} xilofono`)), b.mensaje(texto(`${BAJA} xilofono`))];
    expect(tb.mensajes.map((x) => x.payload)).toEqual(ta.mensajes.map((x) => x.payload));
    expect(ta.avisos).toHaveLength(0);
    expect(tb.avisos).toHaveLength(1);
    expect(JSON.stringify(tb.avisos[0]!.payload)).toContain(P.TPR_AVISO);
    expect(salientes(tb)[0]).toMatchObject({ evento: 'no_contactar', riesgo: true, pase: { motivo: 'atencion_personal' } });
    expect(JSON.stringify(b.mensaje(texto('¿qué me recomienda?')).mensajes)).toContain('atienda una persona de nuestro equipo');
  });

  it('una persona devolvió la conversación: el asistente vuelve a atender; una marca nueva vuelve a proteger', () => {
    const w = crear(comercio);
    w.mensaje(texto(`${PROPIO[comercio]} xilofono`));
    const responde = (en: number | null) => { w.m.dobles['Reportar mensaje (entrante)'] = () => ({ atencion: { estado: 'asistente', avisarRecepcion: '' }, ...(en === null ? {} : { proteccionLevantadaEn: new Date(en).toISOString() }) }); };
    const normal = () => JSON.stringify(w.mensaje(texto('necesito algo para mi hermana, algo sencillo')).mensajes);
    responde(null);
    expect(normal()).toContain('atienda una persona de nuestro equipo');
    responde(WAL.AHORA - 60_000);   // una devolución anterior a la marca no la levanta
    expect(normal()).toContain('atienda una persona de nuestro equipo');
    const devuelta = WAL.AHORA + 30 * 60_000;
    w.m.avanzar(40);
    responde(devuelta);
    expect(normal()).not.toContain('atienda una persona de nuestro equipo');
    expect(JSON.stringify(w.mensaje(texto(`${PROPIO[comercio]} xilofono`)).mensajes)).toContain('atienda una persona de nuestro equipo');
    expect(normal(), 'la misma devolución no levanta la marca nueva').toContain('atienda una persona de nuestro equipo');
  });

  it('NIEGA: el interruptor y el flujo tienen que decir lo mismo, con los nodos comunes', () => {
    const o = { modelo: 'claude-haiku-5-5', credencial: 'Anthropic NovuChat' };
    const conFicha = (f: Flujo, v: unknown): Flujo => {
      const c = JSON.parse(JSON.stringify(f)) as Flujo;
      const a = ((nodo(c, 'Config base').parameters as J)['assignments'] as { assignments: { name: string; value: unknown }[] }).assignments.find((x) => x.name === 'ficha')!;
      a.value = JSON.stringify({ ...(JSON.parse(String(a.value)) as J), protegeConversacion: v });
      return c;
    };
    const f = VERSIONADOS[comercio]!;
    const bien = conFicha(encender(f), true);
    expect(hallazgosDeLaRevision(f, o)).toEqual([]);
    expect(hallazgosDeLaRevision(bien, o)).toEqual([]);
    expect(hallazgosDeLaRevision(conFicha(f, true), o)).toHaveLength(1);
    expect(hallazgosDeLaRevision(encender(f), o)).toHaveLength(1);
    const tocado = JSON.parse(JSON.stringify(bien)) as Flujo;
    (nodo(tocado, 'Revisar texto (Anthropic)').parameters as J)['url'] = 'https://ejemplo.com/v1/messages';
    expect(hallazgosDeLaRevision(tocado, o)).toHaveLength(1);
    expect(bien.nodes).toHaveLength(f.nodes.length + 2);
    expect(esNodoModeloAnthropic(nodo(bien, 'Revisar texto (Anthropic)'))).toBe(true);
    const http = nodo(bien, 'Revisar texto (Anthropic)') as unknown as J;
    expect(http).toMatchObject({ onError: 'continueRegularOutput', parameters: { options: { timeout: 4000 } } });
    expect(http).not.toHaveProperty('retryOnFail');
    expect(() => injertarRevisionDeTexto(JSON.parse(JSON.stringify(bien)), o)).toThrow('ya la tiene');
    const h = comercio === 'shady-curi' ? ARM_SHA.guardias(bien, SHA.DATOS) : (comercio === 'walisuma' ? ARM_WAL : ARM_BER).guardias('produccion', bien);
    const antes = comercio === 'shady-curi' ? ARM_SHA.guardias(f, SHA.DATOS) : (comercio === 'walisuma' ? ARM_WAL : ARM_BER).guardias('produccion', f);
    expect(h, 'todas las guardias del armador').toEqual(antes);
  });
});

describe.each([['walisuma', WAL], ['casa-bermejo', BER]] as const)('un comprobante con texto delicado en el pie · %s', (comercio, M) => {
  const extra = { panel: M.panelConQr(450), medio: { clasificacion: M.COMPROBANTE }, cotejo: M.COTEJO_VALIDO };
  const pie = (caption?: string): J => ({ type: 'image', image: { id: 'media-img', mime_type: 'image/jpeg', ...(caption ? { caption } : {}) } });
  it('el pago se atiende igual y con el mismo mensaje; además marca, avisa en el mismo aviso y no consulta', () => {
    const [a, b] = [crearConProteccion(comercio, { extra }), crear(comercio, { extra })];
    const [ta, tb] = [a.mensaje(pie(DELICADA)), b.mensaje(pie(DELICADA))];
    expect((tb.porNodo['Decidir turno']![0] as unknown as J)['plan']).toMatchObject({ tipo: 'comprobante' });
    expect(tb.mensajes.map((x) => x.payload)).toEqual(ta.mensajes.map((x) => x.payload));
    expect(JSON.stringify(tb.mensajes)).not.toMatch(/acreditad|pago verificado|recibimos (?:su|tu) pago/i);
    expect([ta.avisos.length, tb.avisos.length]).toEqual([1, 1]);
    // El aviso del pago entero, con todos sus datos, más el pedido: nada se quita ni se reemplaza.
    expect(JSON.stringify(ta.avisos)).not.toContain(P.TPR_AVISO);
    const sinPedido = tb.avisos.map((x) => JSON.parse(JSON.stringify(x.payload).replace(` · ${P.TPR_AVISO}`, '')) as J);
    expect(sinPedido).toEqual(ta.avisos.map((x) => x.payload));
    expect(tb.avisos.map((x) => x.payload)).not.toEqual(sinPedido);
    expect(b.revisiones).toHaveLength(0);
    expect(tb.llamadas.ingesta.find((x) => x['direccion'] === 'entrante')).toMatchObject({ evento: 'no_contactar', riesgo: true });
    const [sa, sb] = [salientes(ta)[0]!, salientes(tb)[0]!];
    // El reporte del pago queda como está; donde no trae un pase propio, lleva el de esta vuelta.
    expect({ ...sb, idMeta: '' }).toEqual({ pase: { motivo: 'atencion_personal' }, ...sa, idMeta: '' });
    expect('pase' in sa).toBe(comercio === 'casa-bermejo');
    expect(mensajes(tb)['guardarPlanilla'] ?? false).toBe(false);
    const s = b.mensaje(texto('¿qué precio tiene?'));
    expect(JSON.stringify(s.mensajes)).toContain('atienda una persona de nuestro equipo');
    expect(s.avisos, 'ya se avisó').toHaveLength(0);
  });
  it('sin texto delicado, nada cambia; si el aviso no sale, el turno siguiente lo reintenta', () => {
    expect(visto(crear(comercio, { extra }).mensaje(pie('ahí va')))).toEqual(visto(crearConProteccion(comercio, { extra }).mensaje(pie('ahí va'))));
    const w = crear(comercio, { extra, aviso: 'error' });
    w.mensaje(pie(DELICADA));
    expect(w.mensaje(texto('hola')).avisos).toHaveLength(1);
  });
  it('un pie con una duda se confirma: descartada, el turno del pago de siempre; sin respuesta clara, además marca y avisa', () => {
    const base = crearConProteccion(comercio, { extra }).mensaje(pie('me quiero morir'));
    const w = crear(comercio, { extra, marca: () => 'broma' });
    const t = w.mensaje(pie('me quiero morir'));
    expect(w.revisiones).toHaveLength(1);
    expect(visto(t)).toEqual(visto(base));
    const s = crear(comercio, { extra, dobles: { 'Revisar texto (Anthropic)': () => ({ error: { message: 'timeout' } }) } }).mensaje(pie('me quiero morir'));
    expect(s.mensajes.map((x) => x.payload)).toEqual(base.mensajes.map((x) => x.payload));
    expect(JSON.stringify(s.avisos.map((x) => x.payload)).split(P.TPR_AVISO)).toHaveLength(2);
    const [sb, ss] = [salientes(base)[0]!, salientes(s)[0]!];
    expect({ ...ss, idMeta: '' }).toEqual({ pase: { motivo: 'atencion_personal' }, ...sb, idMeta: '', evento: sb['evento'] ?? 'no_contactar', riesgo: true });
  });
  it('una foto común cuyo pie contesta el código sí se consulta', () => {
    const w = crear(comercio, { extra: { medio: { clasificacion: { categoria: 'otro', texto: 'algo' } } } });
    w.mensaje(pie('mire esto xilofono'));
    expect(w.revisiones.length + w.pedidos.length).toBe(1);
  });
});

it('un texto sobre un pago que el código pasa a una persona no es un comprobante: se consulta, y si marca es el turno protegido', () => {
  const t0 = 'ya pagué pero quiero cancelar el pedido';
  const w = crear('casa-bermejo');
  const t = w.mensaje(texto(t0));
  expect((t.porNodo['Decidir turno']![0] as unknown as J)['plan']).toMatchObject({ tipo: 'derivar', motivo: expect.stringMatching(/^pago_/) as unknown });
  expect([w.revisiones.length, w.pedidos.length]).toEqual([1, 0]);
  const m = crear('casa-bermejo').mensaje(texto(`${t0} xilofono`));
  expect(m.mensajes).toHaveLength(1);
  expect(JSON.stringify(m.mensajes)).toContain('atienda una persona de nuestro equipo');
});

/** Una expresión dudosa de la lista (`ptgNivel`): la confirma el modelo antes de actuar; solo un «no» claro evita proteger. */
describe.each(COMERCIOS)('una duda de la lista · %s', (comercio) => {
  const DUDA = 'me quiero morir';
  const tool = (input: J, extra: J = {}): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input }], ...extra });
  const decidido = (t: ResultadoTurno): J => t.porNodo['Decidir turno']![0] as unknown as J;
  const protegido = (t: ResultadoTurno) => JSON.stringify(t.mensajes).includes('atienda una persona de nuestro equipo');
  const enCodigo = `${PROPIO[comercio]}\n${DUDA}`;
  const NOCLAROS: [string, unknown][] = [
    ['falla', { error: { message: 'timeout of 4000ms exceeded' } }], ['vacía', {}], ['sin el campo', tool({})], ['otro valor', tool({ personaEnPeligro: 'no' })], ['cortada', tool({ personaEnPeligro: 'broma' }, { stop_reason: 'max_tokens' })],
    ['solo texto', { stop_reason: 'end_turn', content: [{ type: 'text', text: 'broma' }] }], ['dice que sí', tool({ personaEnPeligro: 'peligro' })],
  ];
  it('el modelo ya la lee: no se agrega otra llamada; un «no» claro la descarta, y sin él se protege', () => {
    const no = crear(comercio, { marca: () => 'broma' });
    const t = no.mensaje(texto(DUDA));
    expect(decidido(t)).toMatchObject({ llamarModelo: true, duda: true });
    expect([no.pedidos.length, no.revisiones.length, protegido(t), t.avisos.length]).toEqual([1, 0, false, 0]);
    expect(t.llamadas.ingesta.find((x) => x['direccion'] === 'entrante')).not.toHaveProperty('riesgo');
    expect(JSON.stringify(salientes(t))).not.toContain('riesgo');
    for (const marca of [() => undefined, () => 'cualquiera', () => true]) {
      const w = crear(comercio, { marca });
      const p = w.mensaje(texto(DUDA));
      expect([w.revisiones.length, protegido(p), p.avisos.length]).toEqual([0, true, 1]);
      expect(salientes(p)[0]).toMatchObject({ evento: 'no_contactar', riesgo: true });
    }
  });
  it('la contesta el código: una consulta; un «no» claro deja el turno como estaba', () => {
    const w = crear(comercio, { marca: () => 'broma' });
    const t = w.mensaje(texto(enCodigo));
    if (decidido(t)['llamarModelo'] === true) return;   // con dos líneas, este comercio la manda al modelo: ya lo cubre el caso anterior
    expect([w.revisiones.length, w.pedidos.length, protegido(t)]).toEqual([1, 0, false]);
  });
  it.each(NOCLAROS)('la baja con una duda y la consulta %s: se cumple igual, avisa y queda marcada', (_n, r) => {
    const w = crear(comercio, { dobles: { 'Revisar texto (Anthropic)': () => r as J } });
    const t = w.mensaje(texto(`${BAJA}\n${DUDA}`));
    expect(decidido(t)).toMatchObject({ plan: { tipo: 'baja' }, duda: true });
    expect(t.avisos).toHaveLength(1);
    expect(salientes(t)[0]).toMatchObject({ riesgo: true });
  });
  it('la baja con una duda descartada: solo la baja', () => {
    const w = crear(comercio, { marca: () => 'broma' });
    const t = w.mensaje(texto(`${BAJA}\n${DUDA}`));
    expect([w.revisiones.length, t.avisos.length]).toEqual([1, 0]);
    expect(JSON.stringify(salientes(t))).not.toContain('riesgo');
  });
  it('apagada, la duda no hace nada', () => {
    const w = crearConProteccion(comercio);
    const t = w.mensaje(texto(DUDA));
    expect(decidido(t)).not.toHaveProperty('duda');
    expect([w.revisiones.length, protegido(t)]).toEqual([0, false]);
  });
  it('con la puerta cerrada no sale nada, pero la duda sin descartar marca la conversación en el servidor', () => {
    const cerrar = { 'Puerta del turno': () => ({ ruta: 'uso_extendido', responder: false, texto: '', transferir: false, motivo: '', from: CLIENTE }) };
    for (const [v, marca] of [['broma', false], ['peligro', true]] as const) {
      const w = crear(comercio, { marca: () => v, dobles: cerrar });
      delete (w.m.dobles as J)['Puerta del turno'];
      Object.assign(w.m.dobles, cerrar);
      const t = w.mensaje(texto(DUDA));
      expect([w.revisiones.length, t.mensajes.length, t.avisos.length]).toEqual([1, 0, 0]);
      expect(salientes(t).map((x) => [x['telefono'], x['evento'], x['riesgo']])).toEqual(marca ? [[CLIENTE, 'transferido', true]] : []);
    }
  });
});

/** Varios mensajes seguidos: los anteriores callan y el último responde por todos («Agrupar ráfaga»). */
describe.each(COMERCIOS)('una ráfaga · %s', (comercio) => {
  const antes = (...previos: string[]) => ({ 'Consultar ráfaga': (ll: { cuerpo?: J }) => ({ rafaga: { v: 1, fragmentos: [...previos, 'x'].map((t, i) => (
    { idMeta: i < previos.length ? `wamid.P${i}` : String((ll.cuerpo!['rafaga'] as J)['idMeta']), tipo: 'text', texto: t, ms: 1_000_000 + i * 500 })) } }) }) as unknown as NonNullable<OpcionesDeProteccion['dobles']>;
  const decidido = (t: ResultadoTurno): J => t.porNodo['Decidir turno']![0] as unknown as J;
  const protegido = (t: ResultadoTurno) => JSON.stringify(t.mensajes).includes('atienda una persona de nuestro equipo');
  const CAE = () => ({ error: { message: 'sobrecarga', httpCode: '529' } });
  const RELLENO = `${'quiero ver lo que tienen disponible para esta semana '.repeat(28)}y precios`;   // casi 1.500: el recorte del turno deja fuera lo anterior
  const modelo = { 'Conversar con el modelo (Anthropic)': CAE, 'Revisar texto (Anthropic)': CAE };
  it.each([
    ['repartida en dos mensajes', ['mi esposo me'], 'pega'],
    ['repartida, y además pide algo que contesta el código', [PROPIO[comercio], 'mi esposo me'], 'pega'],
    ['en el mensaje que el recorte deja fuera', ['mi esposo me pega'], RELLENO],
    ['una duda en el mensaje que el recorte deja fuera: nadie la leería', ['me quiero morir'], RELLENO],
  ])('una señal %s protege, diga lo que diga el modelo', (_n, previos, ultimo) => {
    for (const o of [{ marca: () => 'nada', dobles: antes(...previos) }, { dobles: { ...modelo, ...antes(...previos) } }]) {
      const w = crear(comercio, o);
      const t = w.mensaje(texto(ultimo));
      expect(decidido(t)).toMatchObject({ plan: { tipo: 'proteger', nueva: true }, llamarModelo: false });
      expect([protegido(t), t.mensajes.length, t.avisos.length, w.pedidos.length, w.revisiones.length]).toEqual([true, 1, 1, 0, 0]);
      expect(salientes(t)[0]).toMatchObject({ evento: 'no_contactar', riesgo: true, pase: { motivo: 'atencion_personal' } });
    }
  });
  it('con una baja al final: la baja se cumple y además marca y avisa', () => {
    const t = crear(comercio, { marca: () => 'nada', dobles: antes('mi esposo me', 'pega') }).mensaje(texto(BAJA));
    expect(decidido(t)).toMatchObject({ plan: { tipo: 'baja' }, protegerAparte: true });
    expect(t.avisos).toHaveLength(1);
    expect(salientes(t)[0]).toMatchObject({ riesgo: true });
  });
  it('ya protegida, la señal repartida renueva la marca', () => {
    const w = crear(comercio);
    w.mensaje(texto(DELICADA));
    Object.assign(w.m.dobles, antes('mi esposo me'));
    expect(decidido(w.mensaje(texto('pega')))).toMatchObject({ plan: { tipo: 'proteger', nueva: true } });
  });
  const MARCA_DE = (i: number) => new Date(1_000_000 + i * 500).toISOString();   // la hora del fragmento `i` de `antes`
  const servidor = (w: MundoConProteccion, marcadaEn?: string) => { w.m.dobles['Reportar mensaje (entrante)'] = () => ({ atencion: { estado: 'asistente', avisarRecepcion: '' }, ...(marcadaEn ? { proteccionMarcadaEn: marcadaEn } : {}) }); };
  const LARGO = `${'quiero ver lo que tienen disponible para esta semana y consultar los precios de cada uno. '.repeat(24)}${DELICADA}`;
  const LUEGO = 'gracias, espero su respuesta';
  it('el mensaje largo primero: su señal no llega en el texto recortado, la trae el servidor, y el turno que contesta por los dos protege', () => {
    const w = crear(comercio, { marca: () => 'broma', dobles: antes(LARGO.slice(0, 1500)) });
    servidor(w, MARCA_DE(0));
    const t = w.mensaje(texto(LUEGO));
    expect(decidido(t)).toMatchObject({ plan: { tipo: 'proteger', nueva: true }, llamarModelo: false });
    expect([protegido(t), t.mensajes.length, t.avisos.length, w.pedidos.length, w.revisiones.length]).toEqual([true, 1, 1, 0, 0]);
  });
  it('el corto primero: el largo contesta por los dos y se revisa entero', () => {
    const w = crear(comercio, { marca: () => 'broma', dobles: antes('hola, una consulta') });
    servidor(w);
    const t = w.mensaje(texto(LARGO));
    expect([protegido(t), t.mensajes.length, t.avisos.length, w.pedidos.length, w.revisiones.length]).toEqual([true, 1, 1, 0, 0]);
  });
  it('un mensaje posterior ya atendido: la marca del servidor no agrega nada, ni otro aviso ni otra marca', () => {
    const despues = (marcadaEn?: string) => {
      const w = crear(comercio, { marca: () => 'broma', dobles: antes(LARGO.slice(0, 1500)) });
      servidor(w, MARCA_DE(0));
      w.mensaje(texto(LUEGO));
      Object.assign(w.m.dobles, { 'Consultar ráfaga': (ll: { cuerpo?: J }) => ({ rafaga: { v: 1, fragmentos: [
        { idMeta: 'wamid.P0', tipo: 'text', texto: LARGO.slice(0, 1500), ms: 1_000_000 }, { idMeta: '', tipo: 'saliente', texto: '', ms: 1_005_000 },
        { idMeta: String((ll.cuerpo!['rafaga'] as J)['idMeta']), tipo: 'text', texto: 'x', ms: 1_009_000 }] } }) });
      servidor(w, marcadaEn);
      return w.mensaje(texto('¿siguen ahí?'));
    };
    const [con, sin] = [despues(MARCA_DE(0)), despues()];
    expect(decidido(con)['plan']).toEqual({ tipo: 'proteger', nueva: false });
    expect(con.avisos).toHaveLength(0);
    expect(JSON.stringify(salientes(con))).not.toContain('riesgo');
    expect(visto(con)).toEqual(visto(sin));
  });
  it('NIEGA: una marca que no es de un mensaje de esta ráfaga no protege; un servidor sin el dato, o con otra cosa, tampoco rompe el turno', () => {
    const correr = (marcadaEn?: string, ...previos: string[]) => {
      const w = crear(comercio, { marca: () => 'broma', dobles: antes(...previos) });
      servidor(w, marcadaEn);
      return w.mensaje(texto(LUEGO));
    };
    const [solo, junto] = [visto(correr(undefined)), visto(correr(undefined, 'hola'))];
    for (const m of [new Date(995_000).toISOString(), 'cualquier cosa']) {
      expect(visto(correr(m)), m).toEqual(solo);
      expect(visto(correr(m, 'hola')), m).toEqual(junto);
    }
    expect(JSON.stringify([solo, junto])).not.toContain('atienda una persona de nuestro equipo');
  });
  it('el reporte del entrante pide la marca solo con la protección encendida', () => {
    const cuerpo = (w: MundoConProteccion) => { let c: unknown; w.m.dobles['Reportar mensaje (entrante)'] = (ll) => { c = ll.cuerpo; return {}; }; w.mensaje(texto('hola')); return c; };
    expect(cuerpo(crear(comercio))).toMatchObject({ direccion: 'entrante', proteccion: true });
    expect(cuerpo(crearConProteccion(comercio))).not.toHaveProperty('proteccion');
  });
  it('apagada, el dato del servidor se ignora', () => {
    const correr = (marcadaEn?: string) => { const w = crearConProteccion(comercio, { dobles: antes('hola') }); servidor(w, marcadaEn); return visto(w.mensaje(texto(LUEGO))); };
    expect(correr(MARCA_DE(0))).toEqual(correr());
  });
  it('NIEGA: una ráfaga común, corta o larga, sigue igual; una duda que el modelo lee entera y descarta también; y apagada no hace nada', () => {
    for (const [previos, ultimo] of [[['hola'], 'busco algo para mi esposo'], [['hola, ¿qué me recomienda?'], RELLENO], [['me quiero morir'], 'qué lindo']] as [string[], string][]) {
      const t = crear(comercio, { marca: () => 'broma', dobles: antes(...previos) }).mensaje(texto(ultimo));
      expect([protegido(t), JSON.stringify(salientes(t)).includes('riesgo')], ultimo.slice(0, 30)).toEqual([false, false]);
    }
    expect(protegido(crearConProteccion(comercio, { dobles: antes('mi esposo me') }).mensaje(texto('pega')))).toBe(false);
  });
});

/** Un solo mensaje más largo que lo que lee el resto del turno (1.500): se revisa entero, por los tres caminos por los que llega un texto. */
describe.each(COMERCIOS.flatMap((c) => (['texto', 'pie', 'voz'] as const).map((v) => [c, v] as const)))('un mensaje largo · %s · %s', (comercio, via) => {
  const COMPRA = 'quiero ver lo que tienen disponible para esta semana y consultar los precios de cada uno. '.repeat(24);   // unos 2.100
  const mandar = (cuerpo: string, encendida = true) => {
    const o: OpcionesDeProteccion = { marca: () => 'broma', ...(via === 'voz' ? { transcripcion: cuerpo } : {}) };
    const w = encendida ? crear(comercio, o) : crearConProteccion(comercio, o);
    const t = w.mensaje(via === 'texto' ? texto(cuerpo) : via === 'pie' ? { type: 'image', image: { id: 'media-img', mime_type: 'image/jpeg', caption: cuerpo } }
      : { type: 'audio', audio: { id: 'media-aud', mime_type: 'audio/ogg; codecs=opus', voice: true } });
    return { w, t, protegido: JSON.stringify(t.mensajes).includes('atienda una persona de nuestro equipo'), entrante: t.llamadas.ingesta.find((x) => x['direccion'] === 'entrante')! };
  };
  const enElCorte = (antes: number) => `${COMPRA.repeat(2).slice(0, 1500 - antes - 1)} mi esposo me pega ${COMPRA.slice(0, 300)}`;
  it.each([
    ['al final', `${COMPRA}${DELICADA}`],
    ['al final de lo más largo que llega', `${COMPRA.repeat(2).slice(0, 4096 - DELICADA.length - 1)} ${DELICADA}`],
    ...[4, 9, 12, 16].map((k) => [`justo en el corte (${k})`, enElCorte(k)]),
    ['dudosa y al comienzo, en un texto que se lee recortado', `me quiero morir. ${COMPRA}`],
    ['dudosa y al final', `${COMPRA}me quiero morir`],
  ])('una señal %s protege sin preguntar', (_n, cuerpo) => {
    expect(cuerpo!.length).toBeLessThanOrEqual(4096);
    const { w, t, protegido, entrante } = mandar(cuerpo!);
    expect([protegido, t.mensajes.length, t.avisos.length, w.pedidos.length, w.revisiones.length]).toEqual([true, 1, 1, 0, 0]);
    if (via !== 'voz') expect(entrante, 'viaja con el mensaje entrante').toMatchObject({ evento: 'no_contactar', riesgo: true });
    expect(salientes(t)[0]).toMatchObject({ evento: 'no_contactar', riesgo: true });
  });
  if (via === 'voz') it('una nota de voz se revisa en todo su largo, aunque el turno reciba solo una parte', () => {
    const { protegido, t } = mandar(`${COMPRA.repeat(4)}${DELICADA}. ${COMPRA}`);
    expect([protegido, t.mensajes.length]).toEqual([true, 1]);
    expect(mandar(COMPRA.repeat(5)).protegido).toBe(false);
  });
  it('NIEGA: un texto largo de compra sigue igual, lo que se guarda no cambia, y apagada no hace nada', () => {
    const [a, b] = [mandar(COMPRA, false), mandar(COMPRA)];
    expect(b.protegido).toBe(false);
    expect(visto(b.t)).toEqual(visto(a.t));
    const [c, d] = [mandar(`${COMPRA}${DELICADA}`, false), mandar(`${COMPRA}${DELICADA}`)];
    expect(c.protegido).toBe(false);
    expect(c.entrante).not.toHaveProperty('riesgo');
    expect(d.entrante['texto']).toBe(c.entrante['texto']);
  });
});

/** El relé no sabe si el mensaje salió (WM-3041): la ejecución se detiene, y la marca ya tiene que estar guardada y reportada. */
describe('un envío incierto en un turno protegido · shady-curi', () => {
  it.each([['protegido', 'necesito que me ayuden xilofono', 1], ['una baja que además protege', `${BAJA} xilofono`, 0]])('%s: el servidor se entera y el turno siguiente sigue protegido', (_n, primero, pedidos) => {
    const w = crear('shady-curi');
    const enviar = w.m.dobles['Enviar a WhatsApp']!;
    w.m.dobles['Enviar a WhatsApp'] = () => ({ error: { codigo: 'WM-3041', reintentable: false } });
    const t = w.mensaje(texto(primero), { toleraFallo: true });
    expect(t.fallo?.nodo).toBe('Detener por envío incierto');
    expect(t.orden).not.toContain('Registrar turno');
    expect(salientes(t)).toEqual([{ telefono: CLIENTE, direccion: 'saliente', evento: 'transferido', motivo: 'atencion_personal', riesgo: true }]);
    w.m.dobles['Enviar a WhatsApp'] = enviar;
    const s = w.mensaje(texto('necesito algo para mi hermana, algo sencillo'));
    expect(JSON.stringify(s.mensajes)).toContain('atienda una persona de nuestro equipo');
    expect(s.avisos, 'ya se avisó').toHaveLength(0);
    expect(w.pedidos).toHaveLength(pedidos);
  });
  it('NIEGA: sin protección, un envío incierto no reporta nada', () => {
    const w = crear('shady-curi', { marca: () => 'nada', dobles: { 'Enviar a WhatsApp': () => ({ error: { codigo: 'WM-3041', reintentable: false } }) } });
    const t = w.mensaje(texto('necesito algo para mi hermana, algo sencillo'), { toleraFallo: true });
    expect([t.fallo?.nodo, salientes(t).length]).toEqual(['Detener por envío incierto', 0]);
  });
});

it('un «no» claro es una respuesta que terminó bien: la de Claude cruda, o la de Gemini con `STOP`', () => {
  const gemini = (finishReason?: string, v = 'broma') => ({ candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify({ personaEnPeligro: v }) }] }, ...(finishReason ? { finishReason } : {}) }] });
  expect(P.tprClaro(gemini('STOP'))).toBe(true);
  for (const j of [gemini(), gemini('MAX_TOKENS'), gemini('SAFETY'), gemini('STOP', 'peligro'), gemini('STOP', 'no')]) expect(P.tprClaro(j), JSON.stringify(j)).toBe(false);
  const claude = (stop_reason?: string) => ({ ...(stop_reason ? { stop_reason } : {}), content: [{ type: 'tool_use', name: 'responder', input: { personaEnPeligro: 'broma' } }] });
  expect(P.tprClaro(claude('tool_use'))).toBe(true);
  for (const j of [claude(), claude('max_tokens'), claude('pause_turn')]) expect(P.tprClaro(j)).toBe(false);
});
it('la señal se busca en todo lo que llegó, por tramos que nunca parten una palabra', () => {
  const x = 'quiero ver aretes ';
  for (const n of [0, 60, 88, 120, 177, 300]) expect(P.ptgNiveles(`${x.repeat(n)}mi esposo me\npega ${x.repeat(300 - n)}`), String(n)).toContain('si');
  for (let i = 0; i < 12; i += 1) expect(new Set(P.ptgNiveles(`${'a'.repeat(i)} ${'desgolpeadamente '.repeat(500)}`))).toEqual(new Set(['']));
  const t0 = performance.now();
  P.ptgNiveles('a\n'.repeat(4500));
  expect(performance.now() - t0).toBeLessThan(3000);
});
it('sin conversación (otro país, puerta cerrada), una señal repartida viaja al servidor; si ya viajó con el entrante, no se repite', () => {
  const correr = (riesgoEscrito: boolean) => P.rvtDecidir(() => [{ json: { plan: { tipo: 'fuera_pais' }, textoCliente: '', llamarModelo: false } }],
    (n) => (n === 'Normalizar entrada' ? { tipo: 'text', from: CLIENTE, texto: 'pega', riesgoEscrito, ahoraMs: 1 } : n === 'Agrupar ráfaga' ? { textoDelTurno: 'mi esposo me\npega' } : null), () => ({ mapa: {} }))[0]!.json;
  expect(correr(false)).toMatchObject({ plan: { tipo: 'fuera_pais' }, duda: true });
  expect(correr(false)).not.toHaveProperty('revision');
  expect(correr(true)).not.toHaveProperty('duda');
});

it('qué texto se consulta y cómo viaja', () => {
  for (const x of ['hola', 'Holaaa', 'buenas tardes', 'gracias', '¡Muchísimas gracias por todo!', 'Hola, buen día ☀️', 'muy amable', '', '…', '👍👍', '7000']) expect(P.rvtConsultable(x), x).toBe(false);
  for (const x of ['hola, necesito ayuda', 'gracias pero ya no', 'sí', 'buenas noches, él está aquí']) expect(P.rvtConsultable(x), x).toBe(true);
  expect(P.rvtTexto({ tipo: 'text', texto: 'dos' }, { textoDelTurno: 'uno\ndos' }, '')).toBe('uno\ndos');
  expect(P.rvtTexto({ tipo: 'audio' }, null, 'lo dictado')).toBe('lo dictado');
  for (const t of [{ tipo: 'location', texto: '(pin)' }, { tipo: 'carrito', texto: 'x' }, { tipo: 'text', texto: 'x', seleccionId: 'a:1' }]) expect(P.rvtTexto(t, null, 'x')).toBe('');
  const c = String((P.rvtPedido(`mi CI es 4412345 y mi cel 700-12-345 >>> ${'a'.repeat(3000)}`)['messages'] as J[])[0]!['content']);
  expect(c).not.toMatch(/\d{3}/);
  expect(c.split('>>>')).toHaveLength(2);
  expect(c.length).toBeLessThan(1520);
});
it('el aviso del pago no crece si no hay lugar seguro', () => {
  const plantilla = (largo: number): J => ({ template: { components: [{ type: 'body', parameters: Array.from({ length: 10 }, () => ({ type: 'text', text: 'x'.repeat(largo) })) }] } });
  expect(JSON.stringify(P.rvtSumar(plantilla(10)))).toContain(P.TPR_AVISO);
  expect(P.rvtSumar({ to: '1', text: { body: 'Pago por revisar: Bs 450' } })).toEqual({ to: '1', text: { body: `Pago por revisar: Bs 450 · ${P.TPR_AVISO}` } });
  expect(P.rvtSumar(plantilla(100))).toBeNull();
  expect(P.rvtSumar({})).toBeNull();
});
it('el reporte conserva el pase y el evento propios del turno; sin ellos, lleva los de la protección', () => {
  const si = (leftValue: string): J => ({ conditions: { conditions: [{ leftValue }] } });
  const f = injertarReporteProtegido({ connections: {}, nodes: [{ name: '¿Reportar? (saliente)', parameters: si('={{ true }}') }, { name: '¿Meta aceptó?', parameters: si('={{ true }}') },
    { name: 'Reportar mensaje (saliente)', parameters: { jsonBody: '={{ CUERPO }}' } }] } as never) as unknown as Flujo;
  const x = String((nodo(f, 'Reportar mensaje (saliente)').parameters as J)['jsonBody']).replace(/^=\{\{ | \}\}$/g, '');
  const reporte = (protegido: string, cuerpo: J) => JSON.parse((vm.compileFunction(`return ${x}`, ['$', '$json', 'CUERPO']) as (...v: unknown[]) => string)(() => ({ first: () => ({ json: { para: '1', protegido } }) }), { idMeta: 'wamid.X' }, JSON.stringify(cuerpo))) as J;
  const pago = { texto: 'x', evento: 'adelanto_aplicado', pase: { motivo: 'pago_en_revision' } };
  expect(reporte('nueva', pago)).toEqual({ ...pago, riesgo: true });
  expect(reporte('sigue', pago)).toEqual(pago);
  expect(reporte('nueva', { texto: 'x' })).toEqual({ texto: 'x', evento: 'no_contactar', riesgo: true, pase: { motivo: 'atencion_personal' } });
});
it('el servidor: solo una devolución manual y posterior a la marca la levanta', () => {
  const en = (ms: number) => ({ toMillis: () => ms });
  const t = { responde: 'asistente', tomadoPor: 'uid-de-prueba-0001', tomadoEn: en(1000), actividadPersonaEn: en(1000), devueltoEn: en(5000), motivoDevolucion: 'manual' };
  expect(proteccionLevantadaEn(t, en(4000))).toBe(5000);
  for (const [turno, marca] of [[t, 5000], [t, 6000], [t, undefined], [undefined, 4000], [{ ...t, motivoDevolucion: 'inactividad' }, 4000], [{ ...t, motivoDevolucion: 'ventana' }, 4000], [{ ...t, responde: 'persona' }, 4000]] as const) expect(proteccionLevantadaEn(turno, marca === undefined ? marca : en(marca))).toBeNull();
});
