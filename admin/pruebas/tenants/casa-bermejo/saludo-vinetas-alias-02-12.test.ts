/**
 * PR-2 DE CASA BERMEJO (02/12/2026): saludo nuevo, listas de productos en viñetas, saludo por nombre, enlace del catálogo por país y mensaje del alias con titular y enlace.
 * Meta cerrada M2.1 a M2.8 (ajustes de Silvana, puntos 1 y 2) y A3.1 a A3.3 (cobro en ARS). Decisiones de Andres: en Casa Bermejo el saludo dice «asistente virtual» SIN «con IA» (dato `saludoConIA` de «Config base»;
 * ante «¿eres un bot?» sigue diciendo que es una IA); la presentación y las marcas son DATO del comercio; siempre «envíos a Bolivia y Argentina»; hasta 4 emojis; «piezas» no aparece en ningún texto al cliente.
 * Todo corre con los JSON versionados y el n8n de mentira. Los datos del comercio salen del archivo de datos versionado; el alias, el titular y el enlace de pago son de PRUEBA (los reales no están en ningún archivo).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, completarEnvio, crear, hablar, modelo, modeloSano, mTexto, mToque, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const DATOS = (JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/scripts/datos/casa-bermejo/casa-bermejo.json'), 'utf8')) as { configBase: Record<string, unknown> }).configBase;
const ENLACE = 'https://tienda.ejemplo.test/catalogo';
const BASE: Record<string, unknown> = { saludoConIA: DATOS['saludoConIA'], presentacionTienda: DATOS['presentacionTienda'], topeEmojis: DATOS['topeEmojis'], enlaceCatalogo: ENLACE };
const EMOJI = /\p{Extended_Pictographic}/gu;
const J = (x: unknown): string => JSON.stringify(x);
const cuerpos = (t: Turno): string => t.mensajes.map((x) => x.cuerpo).join('\n---\n');
const todo = (t: Turno): string => cuerpos(t) + '\n' + t.mensajes.map((x) => J(x.payload)).join('\n');
const item = (id: string, nombre: string, area: string, precio: number, moneda = 'BOB', extra: Rep = {}) => ({ id, nombre, descripcion: nombre, area, precio, precioCentavos: Math.round(precio * 100), moneda, stock: 10, disponible: true, activo: true, ...extra });
/** Un catálogo de Bolivia con tres rubros: seis aires (más de los cuatro que se listan), dos televisores y una heladera. */
const BO = [
  item('a12', 'AIRE TCL 12 BTU', 'Aires acondicionados · Split', 3451), item('a12i', 'AIRE TCL 12 BTU INVERTER', 'Aires acondicionados · Split', 4284), item('a18', 'AIRE TCL 18 BTU', 'Aires acondicionados · Split', 4998),
  item('a18i', 'AIRE TCL 18 BTU INVERTER', 'Aires acondicionados · Split', 5474), item('a24', 'AIRE IKA 24 BTU', 'Aires acondicionados · Split', 6100), item('a30', 'AIRE IFFALCON 30 BTU', 'Aires acondicionados · Split', 7000),
  item('tv43', 'Televisor 43 pulgadas', 'Televisores · Smart', 3900), item('tv50', 'Televisor 50 pulgadas', 'Televisores · Smart', 4800), item('hel1', 'Heladera 300 litros', 'Heladeras · Dos puertas', 5200),
];
const AR = BO.map((x) => ({ ...x, moneda: 'ARS', precio: x.precio * 100, precioCentavos: x.precioCentavos * 100 }));
const catBo = (items = BO) => catalogoOk({}, items as never);
const catAr = (items = AR) => catalogoOk({ mercado: 'AR', moneda: 'ARS' }, items as never);
/** El mismo catálogo con los aires bajo el rubro «Climatización»: «aire» ya no nombra un RUBRO (como en el catálogo real de Silvana), así que la consulta cae en las coincidencias por nombre. */
const clima = (xs: Rep[]): Rep[] => xs.map((x) => (String(x['area']).startsWith('Aires') ? { ...x, area: 'Climatización · Split' } : x));
const mundo = (o: Opciones = {}): Mund => crear({ catalogo: catBo(), ...o, base: { ...BASE, ...(o.base ?? {}) } });
const TRATOS: [string, Record<string, unknown>][] = [['tuteo', {}], ['usted', { tratamiento: 'usted' }]];
const ficha = (m: Mund, tel = ANA): Rep => (m.sd['casabermejo'] as Record<string, Rep>)[tel]!;
const boton = (t: Turno): boolean => t.mensajes.some((x) => J(x.payload).includes('cta_url') && J(x.payload).includes('Ver catálogo'));

describe('M2.1 / M2.2 / M2.7: el saludo nuevo («Hola»)', () => {
  for (const [trato, base] of TRATOS) {
    it(`${trato}: presentación y marcas del comercio, rubros EN VIVO sin conteos, invitación al catálogo con el botón «Ver catálogo», «asistente virtual» sin «con IA», hasta 4 emojis, UN mensaje`, () => {
      const t = hablar(mundo({ base }), ANA, mTexto('Hola'));
      expect(t.mensajes).toHaveLength(1);   // M2.8: el mismo mensaje de siempre (con el botón en él)
      const c = cuerpos(t);
      expect(c).toContain('¡Hola! 👋 Bienvenido/a a *Tienda de prueba*, soy ' + (trato === 'usted' ? 'su' : 'tu') + ' asistente virtual 🤖');
      expect(c).toContain('marcas reconocidas como TCL, Samsung, JBL y Xiaomi');
      expect(c).toContain('envíos a Bolivia y Argentina');
      expect(c).toContain('Tenemos aires acondicionados, televisores y heladeras.');
      expect(c).toContain(trato === 'usted' ? 'Puede ver todos nuestros productos con fotos y precios en el catálogo, o dígame directamente: *¿qué producto busca hoy?*' : 'Puedes ver todos nuestros productos con fotos y precios en el catálogo, o dime directamente: *¿qué producto buscas hoy?*');
      expect(c).not.toMatch(/\(\d+\)/);   // sin conteos «(1)», «(7)»
      expect(c).not.toMatch(/con IA|Nuestras categorías|Tenemos productos en/);
      expect((c.match(EMOJI) ?? []).length).toBeLessThanOrEqual(4);
      expect(boton(t)).toBe(true);
    });
  }
  it('los rubros salen del catálogo VIVO: con otro catálogo, otra frase; sin conteos aunque haya un solo producto por rubro', () => {
    const t = hablar(mundo({ catalogo: catBo([BO[6]!, BO[8]!]) }), ANA, mTexto('Hola'));
    expect(cuerpos(t)).toContain('Tenemos televisores y heladeras.');
    expect(cuerpos(t)).not.toMatch(/\(\d\)/);
  });
  it('NIEGA: sin el dato de presentación no se inventa ninguna (el saludo sigue con los rubros y la invitación)', () => {
    const t = hablar(mundo({ base: { presentacionTienda: '' } }), ANA, mTexto('Hola'));
    expect(cuerpos(t)).not.toMatch(/marcas|TCL|envíos/);
    expect(cuerpos(t)).toContain('Tenemos aires acondicionados');
  });
  it('M2.2: sin el dato `saludoConIA` el saludo sigue diciendo «con IA» (por omisión se declara la IA); con `false` no; y ante «¿eres un bot?» responde que es una IA en los dos casos', () => {
    expect(cuerpos(hablar(mundo({ base: { saludoConIA: undefined } }), ANA, mTexto('Hola')))).toContain('asistente virtual con IA');
    expect(cuerpos(hablar(mundo({ base: { saludoConIA: 'true' } }), ANA, mTexto('Hola')))).toContain('asistente virtual con IA');
    for (const base of [{}, { saludoConIA: false }]) {
      const r = cuerpos(hablar(mundo({ base }), ANA, mTexto('¿Eres un bot?')));
      expect(r).toMatch(/inteligencia artificial/);
      expect(r).not.toMatch(/no soy (un )?(bot|ia)|persona real|humano/i);
    }
  });
  it('ya saludado, la respuesta genérica no repite el saludo: los rubros y la pregunta fija, sin conteos y sin el botón de nuevo', () => {
    const tienda = { tienda: { direccion: 'Calle Ejemplo 123, zona Centro', enlaceMapa: 'https://maps.app.goo.gl/EjemploDePrueba1', horario: 'lunes a sábado de 9 a 19' } };
    for (const [trato, base, pregunta] of [['tuteo', {}, '¿Qué producto buscas?'], ['usted', { tratamiento: 'usted' }, '¿Qué producto busca?']] as const) {
      const m = mundo({ catalogo: catalogoOk(tienda, BO as never), base });
      hablar(m, ANA, mTexto('Hola'));
      for (const f of ['ubicación y horario', '¿En qué horario atienden?']) hablar(m, ANA, mTexto(f));
      const t = hablar(m, ANA, mTexto('¿Atienden pedidos por WhatsApp?'));
      expect(cuerpos(t), trato).toBe('Tenemos aires acondicionados, televisores y heladeras.\n\n' + pregunta);
      expect(boton(t), trato).toBe(false);
    }
  });
  it('un catálogo sin enlace del comercio no promete botón ni catálogo: el saludo no se arma (sale la pregunta fija, sin «catálogo»)', () => {
    const t = hablar(mundo({ base: { enlaceCatalogo: '' } }), ANA, mTexto('Hola'));
    expect(cuerpos(t)).not.toMatch(/Puedes ver todos nuestros productos/);
    expect(boton(t)).toBe(false);
  });
});

describe('M2.6 / D: «Hola, soy Oscar» recibe el saludo con su nombre; el nombre no se guarda como dato de entrega', () => {
  it('«Hola, soy Oscar» solo: «¡Hola, Oscar! 👋 Bienvenido/a…»', () => {
    const m = mundo();
    const t = hablar(m, ANA, mTexto('Hola, soy Oscar'));
    expect(cuerpos(t)).toContain('¡Hola, Oscar! 👋 Bienvenido/a a *Tienda de prueba*');
    expect(ficha(m)['entrega']['nombre']).toBe('');
  });
  it('«Hola, soy Oscar. Hola te hablo por el aire»: el saludo con su nombre y los aires en viñetas', () => {
    const m = mundo({ catalogo: catBo(clima(BO)) });
    const t = hablar(m, ANA, mTexto('Hola, soy Oscar. Hola te hablo por el aire'));
    expect(cuerpos(t)).toContain('¡Hola, Oscar! Soy el asistente virtual de Tienda de prueba.');
    expect(cuerpos(t)).toContain('• AIRE TCL 12 BTU — Bs 3.451');
    expect(ficha(m)['entrega']['nombre']).toBe('');
  });
  it('NIEGA: una palabra que no es un nombre («Soy cliente», «soy de La Paz», «me llamo El Alto») no se usa para saludar; ya saludado, no se repite el saludo', () => {
    for (const x of ['Hola, soy cliente de ustedes', 'Hola soy de La Paz', 'Hola, quiero un aire']) expect(cuerpos(hablar(mundo(), ANA, mTexto(x)))).not.toMatch(/¡Hola, (Cliente|De|La)/);
    const m = mundo();
    hablar(m, ANA, mTexto('Hola'));
    expect(cuerpos(hablar(m, ANA, mTexto('soy Oscar y busco algo')))).not.toMatch(/¡Hola, Oscar/);
  });
  it('un nombre en minúsculas («soy oscar») no se toma por nombre (una palabra lleva inicial mayúscula, como siempre)', () => {
    expect(cuerpos(hablar(mundo(), ANA, mTexto('Hola, soy oscar')))).not.toMatch(/¡Hola, Oscar/);
  });
});

describe('M2.3 / M2.4 / M2.5 / C: dos o más modelos con precio, en viñetas; sin «piezas»; con un área consultada, la lista de ESA área', () => {
  const consultaAire = (tel = ANA, catalogo = catBo(clima(BO)), base: Record<string, unknown> = {}) => { const m = mundo({ catalogo, base }); return { m, t: hablar(m, tel, mTexto('Hola te hablo por el aire')) }; };
  for (const [trato, base] of TRATOS) {
    it(`${trato} (Bolivia): una viñeta «•» por modelo, nombre del catálogo y «Bs 3.451»; «Hay más modelos…»; sin «piezas»`, () => {
      const { t } = consultaAire(ANA, undefined, base);
      const c = cuerpos(t);
      for (const l of ['• AIRE TCL 12 BTU — Bs 3.451', '• AIRE TCL 12 BTU INVERTER — Bs 4.284', '• AIRE TCL 18 BTU — Bs 4.998', '• AIRE TCL 18 BTU INVERTER — Bs 5.474']) expect(c).toContain(l);
      expect(c).not.toContain('AIRE IKA 24 BTU — Bs');   // se listan hasta cuatro; el resto va en la lista
      expect(c).toContain(trato === 'usted' ? 'Hay más modelos relacionados con su consulta.' : 'Hay más modelos relacionados con tu consulta.');
      expect(c).not.toMatch(/piezas?\b/i);
      expect(c).not.toMatch(/ a Bs 3\.451, /);   // ya no es el párrafo corrido separado por comas
    });
  }
  it('Argentina: la misma lista en pesos con el formato de siempre («ARS 345.100»)', () => {
    const { t } = consultaAire(ARGENTINO, catAr(clima(AR)));
    expect(cuerpos(t)).toContain('• AIRE TCL 12 BTU — ARS 345.100');
    expect(cuerpos(t)).not.toMatch(/\bBs\b/);
  });
  it('M2.5: con el área ya consultada NO sale «Tenemos productos en N categorías»: sale la lista interactiva de los aires (y solo de ellos), más el botón «Ver catálogo» aparte; 0 mensajes más que antes (2)', () => {
    const { t } = consultaAire();
    expect(cuerpos(t)).not.toMatch(/Tenemos productos en \d+ categor/);
    expect(t.mensajes).toHaveLength(2);
    const lista = t.mensajes[0]!.payload['interactive'] as Rep;
    expect(lista['type']).toBe('list');
    const filas = (lista['action'].sections as Rep[]).flatMap((s) => s['rows'] as Rep[]);
    expect(filas.map((f) => f['id'])).toEqual(['pro:a12', 'pro:a12i', 'pro:a18', 'pro:a18i', 'pro:a24', 'pro:a30']);   // ningún televisor ni heladera
    expect(J(t.mensajes[1]!.payload)).toContain('cta_url');
  });
  it('NEGADO: si lo consultado abarca varios rubros, no se adivina uno: sale la lista de categorías de siempre', () => {
    const tcl = [item('t1', 'AIRE TCL 9 BTU', 'Climatización · Split', 2900), item('t2', 'AIRE TCL 12 BTU', 'Climatización · Split', 3400), item('t3', 'Televisor TCL 43', 'Televisores · Smart', 3900), item('t4', 'Televisor TCL 50', 'Televisores · Smart', 4800), item('t5', 'Parlante TCL', 'Audio · Parlantes', 300), item('t6', 'Barra de sonido TCL', 'Audio · Barras', 900)];
    const t = hablar(mundo({ catalogo: catBo(tcl) }), ANA, mTexto('Hola te hablo por tcl'));
    expect(cuerpos(t)).toContain('Hay más modelos relacionados');
    expect(J(t.mensajes.map((x) => x.payload))).not.toContain('Estos son los productos de');
    expect(J(t.mensajes.map((x) => x.payload))).toMatch(/Tenemos productos en 3 categorías/);
  });
  it('NEGADO: un modelo sin precio no se lista (el catálogo externo no lo trae como vendible)', () => {
    const { t } = consultaAire(ANA, catBo(clima([...BO, item('a9', 'AIRE SIN PRECIO 9 BTU', 'Aires acondicionados · Split', 0, 'BOB', { precio: undefined, precioCentavos: undefined })])));
    expect(todo(t)).not.toMatch(/SIN PRECIO/);
  });
  it('NEGADO: pedir «¿qué tienen?» (nada consultado) sigue mostrando las categorías, con su frase de siempre', () => {
    const t = hablar(mundo(), ANA, mTexto('¿qué tienen?'));
    expect(todo(t)).toMatch(/Tenemos productos en 3 categorías/);
  });
  it('M2.4: «piezas» no aparece en NINGÚN texto al cliente de los recorridos habituales (saludo, consulta, lista, pedido, entrega, texto cortés, sin pieza…), ni en el prompt del modelo', () => {
    const turnos: Turno[] = [];
    const m = mundo({ modeloDice: modeloSano(() => ({})) as Opciones['modeloDice'] });
    for (const x of ['Hola', 'Hola te hablo por el aire', '¿tienen bicicletas?', 'quiero la heladera', '?']) turnos.push(hablar(m, ANA, mTexto(x)));
    turnos.push(hablar(m, ANA, { type: 'sticker', sticker: { id: 'st-1' } }));
    turnos.push(hablar(mundo({ modeloDice: modelo('Listo.', { lineas: [{ id: 'inventado', cantidad: 1 }]}) }), ANA, mTexto('quiero algo raro')));
    for (const t of turnos) expect(todo(t)).not.toMatch(/\bpieza|\bpiezas/i);
    // E2 (15/12/2026): el prompt es el dato `promptVoz` de `config-base.json` (antes, la constante `VX_PROMPT_VOZ` de `bm.js`); se mira el mismo texto en su nueva casa.
    const prompt = (JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as { promptVoz: string[] }).promptVoz.join('\n');
    expect(prompt.length).toBeGreaterThan(1000);
    expect(prompt).not.toMatch(/\bpiezas?\b/i);
  });
  it('M2.8: la consulta de un producto cuesta lo mismo que antes: 2 mensajes la primera vez (lista y botón) y 1 después; 0 nodos nuevos', () => {
    const m = mundo();
    expect(hablar(m, ANA, mTexto('Hola te hablo por el aire')).mensajes).toHaveLength(2);
    expect(hablar(m, ANA, mTexto('y de aire inverter?')).mensajes.length).toBeLessThanOrEqual(2);
  });
});

describe('B: el enlace del catálogo lleva `pais=ar` o `pais=bo` según el prefijo del remitente (por código)', () => {
  const T = cargarFuente<Record<string, (...a: unknown[]) => any>>([join(RAIZ_REPO, 'Flujos/src/core/texto/textos-de-tienda.js')], ['ttEnlaceConPais', 'ttRubros']); // eslint-disable-line @typescript-eslint/no-explicit-any
  it('la pieza: agrega el parámetro respetando los demás y el fragmento; reemplaza un `pais` que ya traiga (sin distinguir mayúsculas); otro mercado no toca nada', () => {
    const e = (u: string, mercado: string): string => T['ttEnlaceConPais']!(u, mercado) as string;
    expect(e('https://x.test/catalogo', 'AR')).toBe('https://x.test/catalogo?pais=ar');
    expect(e('https://x.test/catalogo', 'BO')).toBe('https://x.test/catalogo?pais=bo');
    expect(e('https://x.test/catalogo?a=1&b=2', 'AR')).toBe('https://x.test/catalogo?a=1&b=2&pais=ar');
    expect(e('https://x.test/catalogo?a=1#arriba', 'BO')).toBe('https://x.test/catalogo?a=1&pais=bo#arriba');
    expect(e('https://x.test/catalogo?PAIS=bo&a=1', 'AR')).toBe('https://x.test/catalogo?a=1&pais=ar');
    expect(e('https://x.test/catalogo', 'XX')).toBe('https://x.test/catalogo');
    expect(e('', 'AR')).toBe('');
    expect(e(undefined as unknown as string, 'AR')).toBe('');
  });
  it('en el flujo: el botón del saludo de un número de Argentina lleva `pais=ar`; el de Bolivia, `pais=bo`; otro prefijo se atiende como Bolivia', () => {
    const ar = hablar(mundo({ catalogo: catAr() }), ARGENTINO, mTexto('Hola'));
    expect(todo(ar)).toContain(ENLACE + '?pais=ar');
    expect(todo(ar)).not.toContain('pais=bo');
    expect(todo(hablar(mundo(), ANA, mTexto('Hola')))).toContain(ENLACE + '?pais=bo');
  });
  it('el enlace del comercio con parámetros propios los conserva; el del botón aparte tras una lista también lleva el país', () => {
    const m = mundo({ catalogo: catBo(clima(BO)), base: { enlaceCatalogo: ENLACE + '?utm=bermejo' } });
    expect(todo(hablar(m, ANA, mTexto('Hola te hablo por el aire')))).toContain(ENLACE + '?utm=bermejo&pais=bo');
  });
  it('NIEGA: el modelo no decide el país (el prefijo del remitente sí): un texto que dice «soy de Argentina» desde un número de Bolivia sigue con `pais=bo`', () => {
    expect(todo(hablar(mundo(), ANA, mTexto('Hola, estoy en Argentina')))).toContain('pais=bo');
  });
});

describe('E / A3.1 a A3.3: el mensaje del alias con titular y enlace (Argentina), en el trato del comercio', () => {
  const ALIAS = 'tienda.ejemplo.ar';
  const TITULAR = 'Titular De Prueba';
  const PAGO = 'https://mpago.la/ejemplo';
  const PROHIBIDO = /pago acreditado|pago verificado|recib[ií]mos? tu pago|acreditad[oa]|verificad[oa]/i;
  // Orden de Andres del 23/12/2026: Casa Bermejo apagó el alias (`argentina-pago-con-recepcion-23-12.test.ts`); aquí se prueba la pieza común con el dato ENCENDIDO.
  function conPedido(base: Record<string, unknown> = {}): Mund {
    const itemAr = { ...CATALOGO[1], moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
    const m = crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [itemAr] as never), modeloDice: modeloSano(() => ({})) as Opciones['modeloDice'], base: { ...BASE, cobroPorAliasAr: true, ...base } });
    hablar(m, ARGENTINO, mTexto('una billetera'));
    hablar(m, ARGENTINO, mToque('entrega:envio', 'Envío'));
    completarEnvio(m, ARGENTINO, 'AR');
    hablar(m, ARGENTINO, mTexto('quiero pagar'));
    return m;
  }
  const abierto = (m: Mund, extra: Rep = {}) => ({ statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: 45000000, moneda: 'ARS', venceEn: new Date(m.ahora() + 30 * 60_000).toISOString(), reutilizado: false, ...extra } });
  const pagar = (base: Record<string, unknown>, extra: Rep | null): Turno => {
    const m = conPedido(base);
    m.dobles['Avisar al servidor'] = () => (extra === null ? { statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: 45000000, venceEn: new Date(m.ahora() + 30 * 60_000).toISOString() } } : abierto(m, extra)) as never;
    return hablar(m, ARGENTINO, mToque('pedido:alias', 'Pagar'));
  };
  for (const [trato, base] of TRATOS) {
    it(`${trato}: con titular y enlace muestra alias, «a nombre de …» y el enlace de pago, más la frase de que mande igual el comprobante`, () => {
      const t = pagar(base, { titular: TITULAR, enlace: PAGO });
      const c = cuerpos(t);
      expect(t.mensajes).toHaveLength(1);
      expect(c).toContain(ALIAS + '\na nombre de ' + TITULAR);
      expect(c).toContain(PAGO);
      expect(c).toContain('ARS 450.000');
      expect(c).toContain(trato === 'usted' ? 'Para pagar su pedido de ARS 450.000, transfiera a este alias:' : 'Para pagar tu pedido de ARS 450.000, transfiere a este alias:');
      expect(c).toContain(trato === 'usted' ? 'si paga por el enlace, envíeme igual la captura del comprobante' : 'si pagas por el enlace, envíame igual la captura del comprobante');
      expect(c).not.toMatch(PROHIBIDO);
      if (trato === 'usted') expect(c).not.toMatch(/\b(?:tienes|transfiere|envíame|hagas|puedes|tu pedido)\b/i);   // en usted no queda tuteo
    });
    it(`${trato}: solo con titular, o solo con enlace, sale lo que hay`, () => {
      expect(cuerpos(pagar(base, { titular: TITULAR }))).toContain('a nombre de ' + TITULAR);
      expect(cuerpos(pagar(base, { titular: TITULAR }))).not.toContain('https://');
      expect(cuerpos(pagar(base, { enlace: PAGO }))).toContain(PAGO);
      expect(cuerpos(pagar(base, { enlace: PAGO }))).not.toContain('a nombre de');
    });
  }
  it('A3.1 / A3.3: sin titular ni enlace (o con el servidor aún sin los campos) el mensaje sale EXACTAMENTE como hoy', () => {
    const hoy = 'Para pagar tu pedido de ARS 450.000, transfiere a este alias:\n\n' + ALIAS + '\n\nEl monto es exacto y tienes 30 minutos para transferir. Cuando lo hagas, envíame la foto del comprobante por este chat.';
    expect(cuerpos(pagar({}, null))).toBe(hoy);
    expect(cuerpos(pagar({}, {}))).toBe(hoy);
  });
  it('NEGADO: lo que el servidor devuelve es dato NO confiable: un titular con símbolos, con enlaces o demasiado largo, y un enlace que no es https, se descartan', () => {
    const c = (extra: Rep) => cuerpos(pagar({}, extra));
    for (const titular of ['Ana <b>Pérez</b>', 'http://malo.example Pérez', 'x'.repeat(61), 'AB', 'Ana\nPérez 123', 'malo.example', 'Ana Pérez.malo.example']) expect(c({ titular }), titular).not.toContain('a nombre de');
    expect(c({ titular: 'Ana P. Pérez' })).toContain('a nombre de Ana P. Pérez');   // un punto de inicial (seguido de espacio) sigue valiendo
    for (const enlace of ['http://mpago.la/x', 'javascript:alert(1)', 'mpago.la/x', 'https://a b.example/x', 'https://' + 'x'.repeat(600) + '.test']) expect(c({ enlace }), enlace).not.toMatch(/También puedes pagar/);
    expect(c({ titular: 'Titular De Prueba', enlace: PAGO, cvu: '0'.repeat(22) })).not.toMatch(/0{10}/);   // el CVU nunca se imprime (el servidor tampoco lo devuelve)
  });
  it('NEGADO: nunca «pago acreditado», «pago verificado» ni «recibimos tu pago» en el mensaje del alias, ni en el de un titular que los contenga', () => {
    expect(cuerpos(pagar({}, { titular: 'Pago Acreditado Perez', enlace: PAGO }))).not.toMatch(PROHIBIDO);
  });
});
