/**
 * EL ARMADOR COMÚN DE LAS VENTAS DIGITALES (`Flujos/src/modulos/venta-digital/construir-venta.mjs`, Etapa 1 de la migración de Walisuma).
 *
 * `crearArmadorDeVenta(manifiesto)` recibe TODO lo propio de un negocio como dato (manifiesto) u opción (`null` = apagada). Esta prueba usa un negocio
 * de mentira (nada de ningún cliente) y NIEGA primero:
 *   - un manifiesto incompleto o mal formado lanza, clave por clave; una opción sin declarar lanza (una opción apagada por olvido no se nota);
 *   - cada opción encendida pide lo suyo y apagada (`null`) no lo pide: crm, ráfaga, enmascarado;
 *   - cada dato del manifiesto cambia exactamente lo que dice: tope de nodos, anfitriones, marcadores, credenciales libres en la prueba, decisión de avisos,
 *     datos exigidos y condiciones de publicación.
 * Mensajes por conversación: 0 (es un armador de archivos; no envía nada).
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs sin tipos
import { crearArmadorDeVenta, nombreLocal, SUFIJO_LOCAL, URL_AVISAR_EXPR, URL_COTEJAR_EXPR } from '../../../../Flujos/src/modulos/venta-digital/construir-venta.mjs';
// @ts-expect-error módulo .mjs sin tipos
import { WEBHOOK_DEL_CARRITO } from '../../../../Flujos/src/modulos/catalogo-web/carrito-del-catalogo.mjs';
import { entornoDelEmulador } from '../../core/entorno-del-hijo.ts';
import { hallazgosDeLaRafaga } from '../../../../Flujos/src/core/rafaga/rafaga.mjs';
import { injertarFichaDelAnuncio, NODO_FICHA, NODO_PREGUNTA } from '../../../../Flujos/src/modulos/campanas/ficha-del-anuncio.mjs';

import { fileURLToPath } from 'node:url';

type M = Record<string, unknown>;
const RAFAGA = { ancla: { nodo: 'Puerta del turno', salida: 0, destino: '¿Bajar medio?' }, fuente: 'Normalizar entrada', campos: { texto: 'texto' }, consumidor: 'Decidir turno', puerta: "$('Puerta del turno').first().json.ruta === 'sigue'", posicion: [0, 0] };
const CRM = { rama: { credencial: '@@cred:crm', desde: 'Armar mensajes', paquete: 'crm-decidir-senales', x: 0, y: 0 }, vaciarEnPrueba: ['planillaId'] };
const ENMASCARADO = { archivo: 'src/lib/x.js', constante: 'xEnmascarar', marca: '@@x-enmascarar@@', nodo: 'Reportar mensaje (entrante)' };

/** Un manifiesto completo de un negocio de mentira. */
const manifiesto = (cambios: M = {}): M => ({
  tenant: 'comercio-de-prueba',
  nombreComercio: 'Comercio de Prueba',
  carpeta: '/ruta/que/no/se/lee',
  archivoDeDatos: '/ruta/que/no/se/lee/datos.json',
  flujos: { produccion: 'flujo.json', prueba: 'flujo.prueba.json' },
  topeDeNodos: 80,
  config: { plantilla: 'flujo.plantilla.json', raiz: '../..', librerias: [], comun: [], paquetes: {}, variantes: [] },
  formasConfig: { modelo: /^m-\d$/ },
  credenciales: ['ingesta', 'graph'],
  camposObligatorios: ['telefono'],
  clavesExigidas: { umbral: 'el monto que declara el comercio' },
  reporteSaliente: "={{ JSON.stringify({ evento: 'no_contactar', reglaCobro: 2 }) }}",
  decisionDeAvisos: 'decidirAviso',
  anfitrionesExtra: [],
  conMarcadorExtra: [],
  libresEnPruebaExtra: [],
  publicacion: { aprobadas: ['plantillaA', 'plantillaB'], umbralPositivo: { clave: 'umbral', pendiente: 'el comercio no dijo el monto' }, planillaId: 'planillaId' },
  crm: CRM,
  rafaga: RAFAGA,
  enmascarado: ENMASCARADO,
  ...cambios,
});
/** Con `crm: null` y sin `publicacion` propia, el manifiesto no lleva `planillaId` (H4: con el miniCRM apagado está prohibida). */
const sinPlanilla = (): M => { const { planillaId: _p, ...resto } = (manifiesto().publicacion as M); return resto; };
const armador = (cambios: M = {}) => crearArmadorDeVenta(manifiesto(cambios.crm === null && cambios.publicacion === undefined ? { ...cambios, publicacion: sinPlanilla() } : cambios));
const nodo = (name: string, extra: M = {}) => ({ name, type: 'n8n-nodes-base.set', position: [0, 0], parameters: {}, ...extra });
const vacio = { nodes: [] as unknown[], connections: {} };

describe('manifiesto incompleto lanza', () => {
  it('el manifiesto completo de mentira crea el armador con toda su API', () => {
    const a = armador();
    for (const f of ['cargarDatos', 'reemplazarTextos', 'leerReceptorDeOrigen', 'hallazgosDelReceptor', 'anfitrionPermitido', 'guardias', 'guardiaDePublicacion', 'armar', 'construir', 'lineaDeComandos']) expect(typeof a[f], f).toBe('function');
  });
  const OBLIGATORIAS = ['tenant', 'nombreComercio', 'carpeta', 'archivoDeDatos', 'flujos', 'topeDeNodos', 'config', 'formasConfig', 'credenciales', 'camposObligatorios', 'clavesExigidas', 'reporteSaliente', 'decisionDeAvisos', 'anfitrionesExtra', 'conMarcadorExtra', 'libresEnPruebaExtra', 'publicacion'];
  for (const c of OBLIGATORIAS) {
    it(`sin «${c}» lanza y nombra la clave`, () => {
      expect(() => armador({ [c]: undefined })).toThrow(new RegExp(`manifiesto incompleto: falta .*«${c}»`));
    });
  }
  for (const c of ['crm', 'rafaga', 'enmascarado']) {
    it(`la opción «${c}» sin declarar lanza; declarada en null (apagada) NO lanza`, () => {
      expect(() => armador({ [c]: undefined })).toThrow(new RegExp(`manifiesto incompleto: falta .*«${c}»`));
      expect(() => armador({ [c]: null })).not.toThrow();
    });
  }
  it('sin nada, o con algo que no es un objeto, lanza', () => {
    expect(() => crearArmadorDeVenta(undefined)).toThrow(/manifiesto incompleto/);
    expect(() => crearArmadorDeVenta(null)).toThrow(/manifiesto incompleto/);
    expect(() => crearArmadorDeVenta([])).toThrow(/manifiesto incompleto/);
    expect(() => crearArmadorDeVenta({})).toThrow(/manifiesto incompleto: falta/);
  });
  it('cada clave con la forma equivocada lanza', () => {
    const malos: [string, unknown][] = [
      ['tenant', ''], ['nombreComercio', 5], ['carpeta', '  '], ['archivoDeDatos', null], ['reporteSaliente', ''], ['decisionDeAvisos', 0],
      ['flujos', { produccion: 'a.json' }], ['flujos', { prueba: 'a.json' }], ['flujos', 'a.json'],
      ['topeDeNodos', 0], ['topeDeNodos', '75'], ['topeDeNodos', 1.5],
      ['config', []], ['formasConfig', null], ['clavesExigidas', []], ['publicacion', {}],
      ['credenciales', {}], ['camposObligatorios', 'telefono'], ['anfitrionesExtra', null], ['conMarcadorExtra', {}], ['libresEnPruebaExtra', 'x'],
      ['publicacion', { aprobadas: [], umbralPositivo: { clave: 'u', pendiente: 'p' }, planillaId: 'z' }],
      ['publicacion', { aprobadas: ['a'], umbralPositivo: { clave: 'u' }, planillaId: 'z' }],
      ['publicacion', { aprobadas: ['a'], umbralPositivo: { clave: 'u', pendiente: 'p' } }],
      ['crm', {}], ['crm', { rama: {}, vaciarEnPrueba: 'x' }], ['crm', 'si'],
      ['rafaga', []], ['rafaga', true],
      ['enmascarado', { archivo: 'a', constante: 'b', marca: 'c' }], ['enmascarado', {}], ['enmascarado', 'x'],
    ];
    for (const [c, v] of malos) expect(() => armador({ [c]: v }), `${c}=${JSON.stringify(v)}`).toThrow(/manifiesto incompleto/);
  });
});

describe('cada opción tiene su prueba negada', () => {
  it('miniCRM (`crm`): encendido exige su rama completa; apagado (`null`) no pide nada del miniCRM', () => {
    const con = armador().guardias('produccion', vacio) as string[];
    expect(con.some((x) => x.startsWith('miniCRM: falta el nodo'))).toBe(true);
    expect(con.some((x) => /miniCRM: faltan los datos `crm`/.test(x))).toBe(true);
    const sin = armador({ crm: null }).guardias('produccion', vacio) as string[];
    expect(sin.filter((x) => /miniCRM/.test(x))).toEqual([]);
  });
  it('miniCRM encendido: una credencial de Google que no es la del negocio se rechaza; apagado no mira', () => {
    const flujo = { nodes: [nodo('Agregar fila', { credentials: { googleApi: { name: 'de otro negocio' } } })], connections: {} };
    expect((armador().guardias('produccion', flujo) as string[]).join(' ')).toMatch(/usa una credencial de Google que no es la de este negocio \(Google Sheets miniCRM \(crm-comercio-de-prueba\)\)/);
    expect((armador({ crm: null }).guardias('produccion', flujo) as string[]).join(' ')).not.toMatch(/credencial de Google/);
  });
  it('miniCRM: sin `crm` en los datos, `cargarDatos` lo exige solo si la opción está encendida', () => {
    const d = datosValidos();
    expect(() => armador().cargarDatos(d)).toThrow(/crm: falta/);
    expect(() => armador({ crm: null }).cargarDatos(d)).not.toThrow();
  });
  it('ráfaga (`rafaga`): encendida exige sus cuatro nodos; apagada no', () => {
    const pedido = (hallazgosDeLaRafaga(vacio, { exigir: true, campos: RAFAGA.campos, fuente: RAFAGA.fuente, consumidor: RAFAGA.consumidor }) as string[]);
    expect(pedido.length).toBeGreaterThan(0);
    const con = armador().guardias('produccion', vacio) as string[];
    const sin = armador({ rafaga: null }).guardias('produccion', vacio) as string[];
    for (const x of pedido) { expect(con, x).toContain(x); expect(sin, x).not.toContain(x); }
  });
  it('enmascarado (`enmascarado`): sin la opción el armado no busca ninguna librería; con ella, una carpeta sin la librería lanza', () => {
    // Un `armar` mínimo: la carpeta no existe. Con la opción encendida lee la librería y falla; apagada, sigue hasta lo siguiente (que también falla, pero por otra causa).
    const proyecto = { plantilla: { nodes: [], connections: {} }, paquetes: {}, librerias: [], comun: [] };
    expect(() => armador({ crm: null }).armar(proyecto, {}, { archivo: 'flujo.prueba.json' })).toThrow(/ENOENT|no such file/);
    expect(() => armador({ crm: null, enmascarado: null }).armar(proyecto, {}, { archivo: 'flujo.prueba.json' })).toThrow(/falta el dato «credenciales\.graphPrueba»/);
  });
});

describe('opción `fichaDelAnuncio` (la ficha vigente del anuncio): apagada por omisión y con su prueba negada', () => {
  const CRED = 'AAB1 envío · REEMPLAZAR_ALIAS';
  const FICHA = { credencial: CRED, posicion: [0, 0] };
  const conFicha = (cambios: M = {}) => armador({ fichaDelAnuncio: FICHA, datosDelTenant: ['identidad', 'fichaDelAnuncio'], ...cambios });
  /** El tramo mínimo donde va la ficha: «¿Bajar medio?» (salida 1) → «Decidir turno». */
  const base = () => ({ nodes: [nodo('¿Bajar medio?'), nodo('Decidir turno', { parameters: { jsCode: 'function faBloque(t) { return t; }' } }), nodo('Armar mensajes')], connections: { '¿Bajar medio?': { main: [[], [{ node: 'Decidir turno', type: 'main', index: 0 }]] } } });
  const injertado = (credencial = CRED) => injertarFichaDelAnuncio(base(), { antes: '¿Bajar medio?', salida: 1, despues: 'Decidir turno', expresionId: "={{ $('Normalizar entrada').first().json.anuncioId }}", credencial, posicion: [0, 0] });
  const dice = (a: ReturnType<typeof armador>, variante: string, flujo: unknown) => (a.guardias(variante, flujo) as string[]).filter((x) => /^ficha del anuncio|^«Ficha del anuncio» tiene|^«¿Pedir la ficha del anuncio\?» \(salida|^«¿Bajar medio\?» \(salida|no está conectado a «¿Pedir|la pieza común de la ficha/.test(x)).join(' | ');

  it('ausente o `null` no lanza; una opción mal formada lanza', () => {
    expect(() => armador()).not.toThrow();
    expect(() => armador({ fichaDelAnuncio: null })).not.toThrow();
    for (const mala of [false, true, 'si', [], {}, { credencial: CRED }, { posicion: [0, 0] }, { credencial: 'otra', posicion: [0, 0] }, { credencial: 'AAB1 envío · ', posicion: [0, 0] }, { credencial: CRED, posicion: [0] }, { credencial: CRED, posicion: ['0', 0] }, { ...FICHA, extra: 1 }]) {
      expect(() => conFicha({ fichaDelAnuncio: mala }), JSON.stringify(mala)).toThrow(/manifiesto incompleto: «fichaDelAnuncio»/);
    }
    expect(() => conFicha()).not.toThrow();
  });
  it('encendida sin el dato `fichaDelAnuncio` en `datosDelTenant` lanza', () => {
    expect(() => conFicha({ datosDelTenant: ['identidad'] })).toThrow(/`datosDelTenant` tiene que incluir «fichaDelAnuncio»/);
    expect(() => conFicha({ datosDelTenant: undefined })).toThrow(/tiene que incluir «fichaDelAnuncio»/);
  });
  it('encendida: producción exige los dos nodos y la pieza en «Decidir turno»; con ellos queda limpio', () => {
    expect(dice(conFicha(), 'produccion', injertado())).toBe('');
    const sinNodos = dice(conFicha(), 'produccion', base());
    expect(sinNodos).toContain(`falta el nodo «${NODO_PREGUNTA}»`);
    expect(sinNodos).toContain(`falta el nodo «${NODO_FICHA}»`);
    expect(sinNodos).toContain(`tiene que ir a «${NODO_PREGUNTA}»`);
    const sinPieza = injertado() as { nodes: { name: string; parameters: M }[] };
    sinPieza.nodes.find((n) => n.name === 'Decidir turno')!.parameters['jsCode'] = 'return [];';
    expect(dice(conFicha(), 'produccion', sinPieza)).toMatch(/no lleva la pieza común de la ficha del anuncio/);
  });
  it('NEGADO: «Decidir turno» que llama a faConBloque sin traer la pieza es un hallazgo, también con la ficha apagada', () => {
    const llama = (codigo: string) => { const f = base() as { nodes: { name: string; parameters: M }[] }; f.nodes.find((n) => n.name === 'Decidir turno')!.parameters['jsCode'] = codigo; return f; };
    const todo = (f: unknown) => (armador().guardias('produccion', f) as string[]).join(' | ');
    expect(todo(llama('return faConBloque(c, false, t, null);'))).toMatch(/llama a `faConBloque` y no trae la pieza común/);
    expect(todo(llama('function faConBloque(c) { return c; }\nreturn faConBloque(c, false, t, null);'))).not.toMatch(/llama a `faConBloque`/);
    expect(todo(llama('return [];'))).not.toMatch(/llama a `faConBloque`/);
  });
  it('credencial distinta de la declarada: hallazgo', () => {
    expect(dice(conFicha(), 'produccion', injertado('AAB1 envío · REEMPLAZAR_OTRO'))).toMatch(/tiene que usar la credencial declarada/);
  });
  it('NEGADO: la credencial del relé en otro nodo es un hallazgo (y en el suyo no)', () => {
    const f = injertado() as { nodes: { name: string; credentials?: M }[] };
    expect(dice(conFicha(), 'produccion', f)).not.toMatch(/usa una credencial del relé/);
    f.nodes.find((n) => n.name === 'Armar mensajes')!.credentials = { httpHeaderAuth: { id: '', name: CRED } };
    expect(dice(conFicha(), 'produccion', f)).toMatch(/«Armar mensajes» usa una credencial del relé/);
  });
  it('la variante de prueba no lleva ninguno de los dos nodos', () => {
    expect(dice(conFicha(), 'prueba', injertado())).toMatch(/no va en este flujo \(la variante de prueba no lo lleva\)/);
    expect(dice(conFicha(), 'prueba', base())).toBe('');
  });
  it('sin la opción, los dos nodos se rechazan en las dos variantes', () => {
    for (const variante of ['produccion', 'prueba']) {
      const h = dice(armador(), variante, injertado());
      expect(h, variante).toContain(`«${NODO_PREGUNTA}» no va en este flujo`);
      expect(h, variante).toContain(`«${NODO_FICHA}» no va en este flujo`);
    }
    expect(dice(armador(), 'produccion', base())).toBe('');
  });
  describe('`--publicable`: la base y el alias sustituidos vuelven a la forma versionada antes de las guardias', () => {
    type Nodo = { name: string; parameters: M; credentials: { httpHeaderAuth: { id: string; name: string } } };
    const ALIAS = 'AAB1 envío · comercio-x';
    /** El flujo armado, con «Ficha del anuncio» como la deja la importación. */
    const preparado = (cambio: (n: Nodo) => void = () => {}) => {
      const f = injertado() as unknown as { nodes: Nodo[] };
      const n = f.nodes.find((x) => x.name === NODO_FICHA)!;
      n.parameters['url'] = String(n.parameters['url']).replace('REEMPLAZAR_URL_INTERNA_DEL_RELE', 'http://rele.interno.test:8081');
      n.credentials.httpHeaderAuth.name = ALIAS;
      cambio(n);
      return f;
    };
    const BASES = ['http://rele.interno.test:8081'];
    const juzgar = (f: unknown, bases: unknown = BASES) => dice(conFicha(), 'produccion', conFicha().conFichaCanonica(f, bases));
    it('con la base y el alias sustituidos se acepta, sin tocar el flujo de entrada; sin canonizar se rechaza', () => {
      const f = preparado();
      expect(juzgar(f)).toBe('');
      expect(f).toEqual(preparado());
      expect(dice(conFicha(), 'produccion', f)).toMatch(/ficha del anuncio/);
    });
    it('NIEGA: otra ruta, URL con consulta, credencial sin el prefijo y marcador pendiente', () => {
      const url = (cambio: (u: string) => string) => preparado((n) => { n.parameters['url'] = cambio(String(n.parameters['url'])); });
      expect(juzgar(url((u) => u.replace('/anuncios/', '/mensajes/')))).toMatch(/URL canónica/);
      expect(juzgar(url((u) => `${u}?x=1`))).toMatch(/URL canónica/);
      expect(juzgar(url((u) => u.replace('http://rele.interno.test:8081', ['http://usuario:clave', 'rele.interno.test'].join('@'))))).toMatch(/URL canónica/);
      expect(juzgar(url((u) => u.replace('http://rele.interno.test:8081', 'REEMPLAZAR_OTRA_BASE')))).toMatch(/URL canónica/);
      expect(juzgar(preparado((n) => { n.credentials.httpHeaderAuth.name = 'Otra credencial'; }))).toMatch(/credencial/);
      expect(juzgar(preparado((n) => { n.credentials.httpHeaderAuth.name = 'AAB1 envío · '; }))).toMatch(/credencial/);
    });
    it('NIEGA: una base que no está (exacta) en la lista permitida, o sin lista, no se canoniza y la guardia la rechaza', () => {
      const a = (base: string) => preparado((n) => { n.parameters['url'] = String(n.parameters['url']).replace('http://rele.interno.test:8081', base); });
      expect(juzgar(a('https://malo.example'))).toMatch(/URL canónica/);
      expect(juzgar(a('http://rele.interno.test:8082'))).toMatch(/URL canónica/);
      expect(juzgar(a('http://rele.interno.test'))).toMatch(/URL canónica/);
      expect(juzgar(preparado(), [])).toMatch(/URL canónica/);
      expect(juzgar(preparado(), null)).toMatch(/URL canónica/);
      expect(juzgar(preparado(), [''])).toMatch(/URL canónica/);
      expect(juzgar(a('HTTP://Rele.Interno.Test:8081'.replace('HTTP', 'http')), [' http://rele.interno.test:8081 '])).toBe('');
    });
    it('NIEGA: con una credencial declarada sin marcador, el alias distinto no se cambia; sin la opción no se toca nada', () => {
      const fija = conFicha({ fichaDelAnuncio: { credencial: 'AAB1 envío · fijo', posicion: [0, 0] } });
      expect(dice(fija, 'produccion', fija.conFichaCanonica(preparado(), BASES))).toMatch(/tiene que usar la credencial declarada/);
      const f = preparado();
      expect(armador().conFichaCanonica(f)).toBe(f);
    });
  });

  it('el anfitrión: el nodo de la ficha solo admite el marcador del relé con la ruta de anuncios', () => {
    const url = '=REEMPLAZAR_URL_INTERNA_DEL_RELE/v1/envio/anuncios/{{ 1 }}';
    expect(conFicha().anfitrionPermitido(url, NODO_FICHA)).toBe(true);
    for (const mala of ['REEMPLAZAR_URL', 'https://graph.facebook.com/x', '=REEMPLAZAR_URL_INTERNA_DEL_RELE/v1/envio/mensajes']) expect(conFicha().anfitrionPermitido(mala, NODO_FICHA), mala).toBe(false);
    expect(armador().anfitrionPermitido(url, NODO_FICHA)).toBe(false);
    expect(conFicha().anfitrionPermitido(url, 'Otro nodo')).toBe(false);
  });
});

describe('opción `errorWorkflow` (la alerta de envío incierto): apagada por omisión y con su prueba negada', () => {
  const MARCA = 'REEMPLAZAR_ID_ERROR_WORKFLOW';
  const dice = (a: ReturnType<typeof armador>, variante: string, errorWorkflow?: string, o?: M) =>
    (a.guardias(variante, { ...vacio, settings: errorWorkflow === undefined ? {} : { errorWorkflow } }, o) as string[]).filter((x) => /errorWorkflow/.test(x));
  it('apagada, ninguna variante puede llevarlo', () => {
    for (const v of ['produccion', 'prueba']) { expect(dice(armador(), v)).toEqual([]); expect(dice(armador(), v, MARCA)).toHaveLength(1); }
  });
  it('encendida, producción exige el marcador EXACTO y la de prueba sigue sin llevarlo', () => {
    const a = armador({ errorWorkflow: true });
    expect(dice(a, 'produccion', MARCA)).toEqual([]);
    for (const malo of [undefined, '', 'idDeLaAlerta01']) expect(dice(a, 'produccion', malo), String(malo)).toHaveLength(1);
    expect(dice(a, 'prueba')).toEqual([]);
    expect(dice(a, 'prueba', MARCA)).toHaveLength(1);
  });
  it('en `--publicable` (flujo ya preparado) vale un id con forma de n8n; vacío, ausente u otra forma, no', () => {
    const a = armador({ errorWorkflow: true });
    expect(dice(a, 'produccion', 'idDeLaAlerta01', { errorWorkflowResuelto: true })).toEqual([]);
    for (const malo of [undefined, '', '={{ $json.x }}']) expect(dice(a, 'produccion', malo, { errorWorkflowResuelto: true }), String(malo)).toHaveLength(1);
  });
  it('un valor que no es verdadero o falso lanza', () => {
    expect(() => armador({ errorWorkflow: MARCA })).toThrow(/«errorWorkflow» tiene que ser verdadero, falso o null/);
  });
});

describe('H4 y H5 (Etapa 3a): la planilla y la credencial del miniCRM solo existen con el miniCRM encendido', () => {
  it('H4: con `crm` encendido, `planillaId` es obligatorio; con `crm: null`, está prohibida', () => {
    const pub = manifiesto().publicacion as M;
    expect(() => crearArmadorDeVenta(manifiesto({ publicacion: sinPlanilla() }))).toThrow(/manifiesto incompleto: «publicacion» necesita «planillaId» con el miniCRM encendido/);
    expect(() => crearArmadorDeVenta(manifiesto({ publicacion: { ...pub, planillaId: '' } }))).toThrow(/necesita «planillaId»/);
    expect(() => crearArmadorDeVenta(manifiesto({ crm: null, publicacion: pub }))).toThrow(/«publicacion\.planillaId» está prohibido con «crm: null»/);
    expect(() => crearArmadorDeVenta(manifiesto({ crm: null, publicacion: { ...pub, planillaId: '' } }))).toThrow(/prohibido/);
    expect(() => crearArmadorDeVenta(manifiesto({ crm: null, publicacion: sinPlanilla() }))).not.toThrow();
    expect(() => crearArmadorDeVenta(manifiesto())).not.toThrow();
  });
  it('H4: `guardiaDePublicacion` mira la planilla solo con el miniCRM encendido', () => {
    const flujo = (cb: M) => ({ nodes: [nodo('Config base', { parameters: { assignments: { assignments: Object.entries(cb).map(([name, value]) => ({ name, value })) } } }), ...NODOS_PR3.map((n) => nodo(n)), nodo('Guardar comprobante')] });
    const sinHoja = { plantillaA: 'APPROVED', umbral: 100 };
    expect(armador().guardiaDePublicacion({ flujo: flujo(sinHoja), datos: {} }).join(' ')).toMatch(/planillaId sin un id real/);
    expect(armador({ crm: null }).guardiaDePublicacion({ flujo: flujo(sinHoja), datos: {} })).toEqual([]);
  });
  it('H5: `armar` con `crm: null` rechaza una credencial `@@cred:crm` y nombra el nodo; con `crm` encendido no la rechaza', () => {
    const conCredencial = (): M => ({ nodes: [nodo('Nodo de Sheets', { credentials: { googleSheetsOAuth2Api: { id: '', name: '@@cred:crm' } } })], connections: {} });
    const proyecto = (): M => ({ plantilla: conCredencial(), paquetes: {}, librerias: [], comun: [] });
    expect(() => armador({ crm: null, enmascarado: null }).armar(proyecto(), {}, { archivo: 'flujo.prueba.json' })).toThrow(/flujo\.prueba\.json · Nodo de Sheets: la credencial «@@cred:crm» necesita el miniCRM encendido/);
    // Contraprueba: sin la credencial, el mismo armado llega a su error de siempre (el dato de la credencial de prueba).
    const sinCred = { plantilla: { nodes: [nodo('Nodo de Sheets')], connections: {} }, paquetes: {}, librerias: [], comun: [] };
    expect(() => armador({ crm: null, enmascarado: null }).armar(sinCred, {}, { archivo: 'flujo.prueba.json' })).toThrow(/falta el dato «credenciales\.graphPrueba»/);
  });
});

describe('cada dato del manifiesto cambia lo que dice', () => {
  it('topeDeNodos: pasarse del tope es un hallazgo; `opciones.tope` lo pisa', () => {
    const tres = { nodes: [nodo('A'), nodo('B'), nodo('C')], connections: {} };
    const pasa = (a: ReturnType<typeof armador>, o?: M) => (a.guardias('prueba', tres, o) as string[]).some((x) => /tiene 3 nodos y el tope es/.test(x));
    expect(pasa(armador({ topeDeNodos: 2 }))).toBe(true);
    expect(pasa(armador({ topeDeNodos: 3 }))).toBe(false);
    expect(pasa(armador({ topeDeNodos: 80 }), { tope: 2 })).toBe(true);
  });
  it('anfitrionesExtra: un anfitrión fuera de la lista se rechaza hasta que el manifiesto lo declara; los comunes y los marcadores pasan siempre', () => {
    const url = 'https://servicio.ejemplo.test/api';
    expect(armador().anfitrionPermitido(url)).toBe(false);
    expect(armador({ anfitrionesExtra: ['servicio.ejemplo.test'] }).anfitrionPermitido(url)).toBe(true);
    expect(armador().anfitrionPermitido('https://graph.facebook.com/v26.0/x')).toBe(true);
    expect(armador().anfitrionPermitido('REEMPLAZAR_URL')).toBe(true);
    expect(armador({ anfitrionesExtra: ['servicio.ejemplo.test'] }).anfitrionPermitido('https://otro.ejemplo.test/a')).toBe(false);
  });
  it('conMarcadorExtra: un marcador REEMPLAZAR_ en un nodo solo se tolera en los declarados', () => {
    const flujo = { nodes: [nodo('Nodo X', { parameters: { a: 'REEMPLAZAR_ABC' } })], connections: {} };
    expect((armador().guardias('produccion', flujo) as string[]).join(' ')).toMatch(/el nodo «Nodo X» trae un marcador REEMPLAZAR_/);
    expect((armador({ conMarcadorExtra: ['Nodo X'] }).guardias('produccion', flujo) as string[]).join(' ')).not.toMatch(/el nodo «Nodo X» trae un marcador REEMPLAZAR_/);
    expect((armador({ conMarcadorExtra: ['Otro'] }).guardias('produccion', flujo) as string[]).join(' ')).toMatch(/el nodo «Nodo X» trae un marcador REEMPLAZAR_/);
  });
  it('libresEnPruebaExtra: en la prueba, una credencial de cabecera sin «prueba» en el nombre solo se tolera en los nodos declarados', () => {
    const flujo = { nodes: [nodo('Nodo Libre', { credentials: { httpHeaderAuth: { name: 'la de produccion' } } })], connections: {} };
    const dice = (a: ReturnType<typeof armador>, v: string) => (a.guardias(v, flujo) as string[]).join(' ');
    expect(dice(armador(), 'prueba')).toMatch(/la prueba usa una credencial de producción en «Nodo Libre»/);
    expect(dice(armador({ libresEnPruebaExtra: ['Nodo Libre'] }), 'prueba')).not.toMatch(/credencial de producción en «Nodo Libre»/);
    // en producción no rige
    expect(dice(armador(), 'produccion')).not.toMatch(/credencial de producción en «Nodo Libre»/);
  });
  it('decisionDeAvisos: «Armar avisos» tiene que llevar la función de decisión declarada (y las comunes)', () => {
    const avisos = (codigo: string) => ({ nodes: [nodo('Armar avisos', { parameters: { jsCode: codigo } })], connections: {} });
    const lleva = avisos('const r = decidirAviso(x); apPlantillaAviso(r); avPlantilla(r);');
    const dice = (a: ReturnType<typeof armador>, f: unknown) => (a.guardias('prueba', f) as string[]).join(' ');
    expect(dice(armador(), lleva)).not.toMatch(/«Armar avisos» no lleva la decisión ni la plantilla/);
    expect(dice(armador({ decisionDeAvisos: 'otraFuncion' }), lleva)).toMatch(/«Armar avisos» no lleva la decisión ni la plantilla/);
    expect(dice(armador(), avisos('const r = decidirAviso(x); avPlantilla(r);'))).toMatch(/«Armar avisos» no lleva la decisión ni la plantilla/);
  });
  it('decisionDeAvisos: un nombre con caracteres de expresión regular no rompe la guardia', () => {
    const f = { nodes: [nodo('Armar avisos', { parameters: { jsCode: 'a.b(x); apPlantillaAviso(r); avPlantilla(r);' } })], connections: {} };
    expect((armador({ decisionDeAvisos: 'a.b' }).guardias('prueba', f) as string[]).join(' ')).not.toMatch(/«Armar avisos» no lleva la decisión/);
    expect((armador({ decisionDeAvisos: 'axb' }).guardias('prueba', f) as string[]).join(' ')).toMatch(/«Armar avisos» no lleva la decisión/);
  });
  it('la guardia de siempre sigue: un WhatsApp Trigger y `subscriptions` son hallazgos', () => {
    const t = { nodes: [nodo('T', { type: 'n8n-nodes-base.whatsAppTrigger' })], connections: {} };
    expect((armador().guardias('prueba', t) as string[]).join(' ')).toMatch(/WhatsApp Trigger/);
    const s = { nodes: [nodo('S', { notes: 'usa subscriptions' })], connections: {} };
    expect((armador().guardias('prueba', s) as string[]).join(' ')).toMatch(/subscriptions/);
  });
});

describe('Etapa 7b: la marca `@@vd+<paquetes>:<nodo>` incluye un nodo de `venta-digital/nodos/`', () => {
  const conMarca = (marca: string, paquetes: Record<string, string[]> = {}): M => ({ plantilla: { nodes: [nodo('Nodo del módulo', { parameters: { jsCode: marca } })], connections: {} }, paquetes, librerias: [], comun: [] });
  const armarCon = (proyecto: M) => armador({ crm: null, enmascarado: null }).armar(proyecto, {}, { archivo: 'flujo.prueba.json' });
  it('NEGADO: un paquete que el config no declara lanza y nombra el paquete y el nodo del flujo', () => {
    expect(() => armarCon(conMarca('@@vd+inexistente:armar-avisos'))).toThrow(/flujo\.prueba\.json · Nodo del módulo: el config no declara el paquete «inexistente»/);
  });
  it('NEGADO: un nodo que el módulo no trae lanza y lo nombra', () => {
    expect(() => armarCon(conMarca('@@vd+filtro:no-existe', { filtro: ['// x'] }))).toThrow(/el módulo no trae el nodo «no-existe»/);
  });
  it('NEGADO: una ruta con `..` o con mayúsculas no es una marca del módulo y nunca lee fuera de `nodos/`', () => {
    for (const m of ['@@vd+filtro:../construir-venta', '@@vd+filtro:..%2Fmotor', '@@vd+filtro:Armar-Avisos']) {
      expect(() => armarCon(conMarca(m, { filtro: ['// x'] })), m).toThrow();
      try { armarCon(conMarca(m, { filtro: ['// x'] })); } catch (e) { expect(String((e as Error).message), m).not.toMatch(/el módulo no trae el nodo/); }
    }
  });
  it('con paquete y nodo válidos, la marca se resuelve (el armado sigue hasta un error posterior que no es el de la marca)', () => {
    let mensaje = '';
    try { armarCon(conMarca('@@vd+filtro:armar-avisos', { filtro: ['// x'] })); } catch (e) { mensaje = String((e as Error).message); }
    expect(mensaje).not.toMatch(/el config no declara el paquete|el módulo no trae el nodo|marca @@/);
  });
});

describe('datos y publicación salen del manifiesto', () => {
  it('cargarDatos: el archivo válido pasa; sin una clave exigida, sin un campo obligatorio, con una credencial que no es marcador o con una forma mala, lanza nombrando el campo', () => {
    expect(() => armador({ crm: null }).cargarDatos(datosValidos())).not.toThrow();
    expect(() => armador({ crm: null }).cargarDatos(datosValidos((d) => { delete d.configBase.umbral; }))).toThrow(/configBase\.umbral: falta la clave \(el monto que declara el comercio\)/);
    expect(() => armador({ crm: null }).cargarDatos(datosValidos((d) => { delete d.configBase.telefono; }))).toThrow(/configBase\.telefono: falta/);
    expect(() => armador({ crm: null }).cargarDatos(datosValidos((d) => { d.credenciales.graph = 'un-token-real'; }))).toThrow(/credenciales\.graph: tiene que ser un marcador/);
    expect(() => armador({ crm: null }).cargarDatos(datosValidos((d) => { delete d.credenciales.ingesta; }))).toThrow(/credenciales\.ingesta: falta/);
    expect(() => armador({ crm: null }).cargarDatos(datosValidos((d) => { d.configBase.modelo = 'otro'; }))).toThrow(/configBase\.modelo: forma no válida/);
    expect(() => armador({ crm: null }).cargarDatos(datosValidos((d) => { d.receptor.ruta = 'una-ruta-real'; }))).toThrow(/receptor\.ruta: tiene que ser un marcador/);
  });
  it('cargarDatos: la lista de credenciales es la del manifiesto (una credencial extra exigida falla si el archivo no la trae)', () => {
    expect(() => armador({ crm: null, credenciales: ['ingesta', 'graph', 'gemini'] }).cargarDatos(datosValidos())).toThrow(/credenciales\.gemini: falta/);
  });
  it('cargarDatos: el nombre del archivo de datos en los errores sale del manifiesto (`archivoDeDatos`), no del código', () => {
    expect(() => armador({ crm: null }).cargarDatos(join(tmp(), 'no-existe.json'))).toThrow(/no existe el archivo de datos/);
    const ruta = join(tmp(), 'roto.json');
    writeFileSync(ruta, '{ no es json');
    expect(() => armador({ crm: null }).cargarDatos(ruta)).toThrow(/^datos\.json: no es un JSON válido$/);
  });
  it('guardiaDePublicacion: cada condición nombra su clave y usa los nombres del manifiesto; todo en regla no da hallazgos', () => {
    const flujo = (cb: M) => ({ nodes: [nodo('Config base', { parameters: { assignments: { assignments: Object.entries(cb).map(([name, value]) => ({ name, value })) } } }), ...NODOS_PR3.map((n) => nodo(n)), nodo('Guardar comprobante')] });
    const bien = { plantillaA: 'APPROVED', umbral: 100, planillaId: 'a'.repeat(30) };
    const a = armador();
    expect(a.guardiaDePublicacion({ flujo: flujo(bien), datos: {} })).toEqual([]);
    expect(a.guardiaDePublicacion({ flujo: flujo({ ...bien, plantillaA: 'PENDING' }), datos: {} })).toEqual(['ni plantillaA ni plantillaB son APPROVED (Meta no aprobó ninguna plantilla del aviso de pedido)']);
    expect(a.guardiaDePublicacion({ flujo: flujo({ ...bien, plantillaA: 'PENDING', plantillaB: 'APPROVED' }), datos: {} })).toEqual([]);
    expect(a.guardiaDePublicacion({ flujo: flujo({ ...bien, umbral: 0 }), datos: {} })).toEqual(['umbral sin declarar: el comercio no dijo el monto']);
    expect(a.guardiaDePublicacion({ flujo: flujo({ ...bien, planillaId: 'REEMPLAZAR_X' }), datos: {} }).join(' ')).toMatch(/planillaId sin un id real de la hoja del miniCRM \(marcador o vacío\): sin la planilla de Comercio de Prueba el flujo no guarda prospectos/);
  });
  it('guardiaDePublicacion: un flujo vacío, o sin nodos de la conversación, no se publica', () => {
    const h = armador().guardiaDePublicacion({ flujo: vacio, datos: {} }) as string[];
    expect(h).toContain('el flujo no trae nodos');
    expect(h.join(' ')).toMatch(/es un ESQUELETO \(PR-2\) y no se puede publicar: faltan 11 nodos/);
    expect(h).toContain('no se puede leer la configuración base');
  });
  it('guardiaDePublicacion: un marcador REEMPLAZAR_ en cualquier parte del flujo se reporta, sin mostrar valores', () => {
    const h = armador().guardiaDePublicacion({ flujo: { nodes: [nodo('X', { parameters: { a: 'REEMPLAZAR_UNA_RUTA' } })] }, datos: {} }) as string[];
    expect(h).toContain('marcador sin sustituir: REEMPLAZAR_UNA_RUTA');
  });
});


// --------------------------------------------------------------------------- Etapa E1 (14/12/2026): opciones nuevas, APAGADAS por omisión
// Cada opción tiene DOS pruebas: apagada (ausente, `null` o `false`) la salida es la de siempre; encendida produce lo del manifiesto que la usa. Negocio de mentira: ningún nombre ni dominio de un cliente.
describe('E1: las opciones nuevas están apagadas por omisión y el manifiesto de siempre no las declara', () => {
  const NUEVAS = ['catalogoExterno', 'destinosDelAlias', 'verificadorInterno', 'carritoEstricto', 'exigirEnCodigo', 'local'];
  it('el manifiesto de mentira no declara ninguna y crea el armador; declararlas apagadas (`null`/`false`) también', () => {
    for (const c of NUEVAS) expect((manifiesto() as M)[c], c).toBeUndefined();
    expect(() => armador()).not.toThrow();
    expect(() => armador({ catalogoExterno: null, destinosDelAlias: false, verificadorInterno: null, carritoEstricto: false, exigirEnCodigo: null, local: null })).not.toThrow();
  });
  it('NEGADO: cada opción con la forma equivocada lanza `manifiesto incompleto`', () => {
    const malos: [string, unknown][] = [
      ['catalogoExterno', {}], ['catalogoExterno', { anfitriones: [], expresionMercado: 'x' }], ['catalogoExterno', { anfitriones: ['Mal Host'], expresionMercado: 'x' }], ['catalogoExterno', { anfitriones: ['a.test'] }], ['catalogoExterno', 'si'],
      ['destinosDelAlias', 'si'], ['carritoEstricto', 1],
      ['verificadorInterno', 'https://x.test/v'], ['verificadorInterno', ''], ['verificadorInterno', 5],
      ['exigirEnCodigo', {}], ['exigirEnCodigo', [{ cuando: 'a', exige: [], texto: 't' }]], ['exigirEnCodigo', [{ cuando: 'a', exige: ['b'] }]],
      ['local', {}], ['local', { clavesLocales: [], formas: { x: 'no es función' } }], ['local', { clavesLocales: 'x', formas: {} }],
    ];
    for (const [c, v] of malos) expect(() => armador({ [c]: v }), `${c}=${JSON.stringify(v)}`).toThrow(/manifiesto incompleto/);
  });
  it('`publicacion`: `umbralPositivo` o `declarado`, uno solo; `exigirEnlaceDelCatalogo` y `leyendaDeclarado` con su forma', () => {
    const pub = manifiesto().publicacion as M;
    const { umbralPositivo: _u, ...sinUmbral } = pub;
    const declarado = { clave: 'costo', pendiente: 'el comercio no dijo el costo' };
    expect(() => crearArmadorDeVenta(manifiesto({ publicacion: { ...sinUmbral, declarado } }))).not.toThrow();
    expect(() => crearArmadorDeVenta(manifiesto({ publicacion: { ...pub, declarado } }))).toThrow(/no los dos/);
    expect(() => crearArmadorDeVenta(manifiesto({ publicacion: sinUmbral }))).toThrow(/manifiesto incompleto/);
    expect(() => crearArmadorDeVenta(manifiesto({ publicacion: { ...sinUmbral, declarado: { clave: 'costo' } } }))).toThrow(/manifiesto incompleto/);
    expect(() => crearArmadorDeVenta(manifiesto({ publicacion: { ...pub, exigirEnlaceDelCatalogo: 'si' } }))).toThrow(/exigirEnlaceDelCatalogo/);
    expect(() => crearArmadorDeVenta(manifiesto({ publicacion: { ...pub, leyendaDeclarado: '' } }))).toThrow(/leyendaDeclarado/);
  });
});

describe('E1: `catalogoExterno` (el nodo «Traer catálogo» y su guardia literal)', () => {
  const HOST = 'tienda.ejemplo.test';
  const EXPR = "{{ ((d) => d.length < 10 ? 'X' : 'BO')(String($('Normalizar entrada').first().json.from || '')) }}";
  const RUTA = '/api/novuchat/v1/catalogo?mercado=';
  const con = () => armador({ catalogoExterno: { anfitriones: [HOST], expresionMercado: EXPR } });
  const url = (h: string, expr = EXPR) => `=https://${h}${RUTA}${expr}`;
  it('apagada: «Traer catálogo» se juzga como un nodo HTTP más (la lista de anfitriones comunes) y nada de la tienda cambia', () => {
    const a = armador();
    expect(a.anfitrionPermitido(url(HOST), 'Traer catálogo')).toBe(false);
    expect(a.anfitrionPermitido('=REEMPLAZAR_URL_CATALOGO' + RUTA + EXPR, 'Traer catálogo')).toBe(false);
    // el nodo con un proxy no es un hallazgo de publicación (la opción apagada no lo mira)
    const flujo = { nodes: [nodo('Traer catálogo', { parameters: { url: url('otro.test'), options: { proxy: 'http://p' } } })] };
    expect((a.guardiaDePublicacion({ flujo, datos: {} }) as string[]).join(' ')).not.toMatch(/Traer catálogo/);
  });
  it('encendida: solo la base (marcador o un anfitrión EXACTO) + la ruta v1 + la expresión LITERAL; todo lo demás se rechaza', () => {
    const a = con();
    expect(a.anfitrionPermitido(url(HOST), 'Traer catálogo')).toBe(true);
    expect(a.anfitrionPermitido('=REEMPLAZAR_URL_CATALOGO' + RUTA + EXPR, 'Traer catálogo')).toBe(true);
    for (const malo of [url('otro.ejemplo.test'), url(HOST + ':8443'), url(HOST + '.evil.test'), url('x.' + HOST), url(HOST, "{{ 'AR' }}"), url(HOST, EXPR + ' '), `=http://${HOST}${RUTA}${EXPR}`, `=https://${HOST}/api/novuchat/v1/inventario?mercado=${EXPR}`]) expect(a.anfitrionPermitido(malo, 'Traer catálogo'), malo).toBe(false);
    // la misma URL en OTRO nodo no entra: solo vale para «Traer catálogo»
    expect(a.anfitrionPermitido(url(HOST), 'Otro nodo')).toBe(false);
  });
  it('encendida: la guardia de publicación exige que el Bearer no se desvíe (query, cabeceras, proxy, certificados, redirecciones) y que el host sea el de la lista', () => {
    const flujo = (parameters: M) => ({ nodes: [nodo('Traer catálogo', { parameters })] });
    const dice = (p: M) => (con().guardiaDePublicacion({ flujo: flujo(p), datos: {} }) as string[]).join(' ');
    expect(dice({ url: url(HOST) })).not.toMatch(/Traer catálogo/);
    expect(dice({ url: url(HOST), sendQuery: true })).toMatch(/no puede llevar query, cabeceras propias, proxy/);
    expect(dice({ url: url(HOST), sendHeaders: true })).toMatch(/no puede llevar query/);
    expect(dice({ url: url(HOST), options: { proxy: 'http://p' } })).toMatch(/no puede llevar query/);
    expect(dice({ url: url(HOST), options: { allowUnauthorizedCerts: true } })).toMatch(/no puede llevar query/);
    expect(dice({ url: url(HOST), options: { redirect: { redirect: { followRedirects: true } } } })).toMatch(/no puede llevar query/);
    expect(dice({ url: url(HOST), options: { redirect: { redirect: { followRedirects: false } } } })).not.toMatch(/no puede llevar query/);
    expect(dice({ url: url('otro.test') })).toMatch(/«Traer catálogo» apunta a un host que no está en la lista de anfitriones de la tienda/);
  });
  it('`cargarDatos` exige `catalogoUrl` = marcador solo con la opción encendida', () => {
    const d = datosValidos();
    expect(() => armador({ crm: null }).cargarDatos(d)).not.toThrow();
    expect(() => armador({ crm: null, catalogoExterno: { anfitriones: [HOST], expresionMercado: EXPR } }).cargarDatos(d)).toThrow(/catalogoUrl: tiene que ser exactamente REEMPLAZAR_URL_CATALOGO/);
    expect(() => armador({ crm: null, catalogoExterno: { anfitriones: [HOST], expresionMercado: EXPR } }).cargarDatos(datosValidos((x) => { x.catalogoUrl = 'REEMPLAZAR_URL_CATALOGO'; }))).not.toThrow();
  });
});

describe('E1: `destinosDelAlias` (las dos llamadas con destino fijo)', () => {
  const flujo = { nodes: [nodo('Cotejar en el servidor', { type: 'n8n-nodes-base.httpRequest', parameters: { url: URL_COTEJAR_EXPR } }), nodo('Avisar al servidor', { type: 'n8n-nodes-base.httpRequest', parameters: { url: URL_AVISAR_EXPR, method: 'POST', jsonBody: "evento: 'cobro_cancelado'" } })], connections: {} };
  it('las expresiones solo nombran dos destinos fijos de la consola y ningún dato del flujo en la ruta', () => {
    expect(URL_COTEJAR_EXPR).toMatch(/^=\{\{ \$json\.cuerpoAlias \? 'https:\/\/[a-z0-9.-]+\/cotejarAliasArs' : 'https:\/\/[a-z0-9.-]+\/cotejarComprobanteVenta' \}\}$/);
    expect(URL_AVISAR_EXPR).toMatch(/pedirAliasArs' : 'https:\/\/[a-z0-9.-]+\/ingesta' \}\}$/);
  });
  it('apagada: esa expresión no es un destino válido (ni el anfitrión ni la guardia de los nodos la aceptan)', () => {
    const a = armador();
    expect(a.anfitrionPermitido(URL_COTEJAR_EXPR, 'Cotejar en el servidor')).toBe(false);
    expect(a.anfitrionPermitido(URL_AVISAR_EXPR, 'Avisar al servidor')).toBe(false);
    const h = (a.guardias('prueba', flujo) as string[]).join(' ');
    expect(h).toMatch(/«Cotejar en el servidor» no llama a cotejarComprobanteVenta/);
    expect(h).toMatch(/«Avisar al servidor» no hace POST a la ingesta/);
  });
  it('encendida: la expresión EXACTA de cada nodo pasa; cualquier variante, o la misma en otro nodo, no', () => {
    const a = armador({ destinosDelAlias: true });
    expect(a.anfitrionPermitido(URL_COTEJAR_EXPR, 'Cotejar en el servidor')).toBe(true);
    expect(a.anfitrionPermitido(URL_AVISAR_EXPR, 'Avisar al servidor')).toBe(true);
    expect(a.anfitrionPermitido(URL_COTEJAR_EXPR, 'Avisar al servidor')).toBe(false);
    expect(a.anfitrionPermitido(URL_COTEJAR_EXPR.replace('cotejarAliasArs', 'otraRuta'), 'Cotejar en el servidor')).toBe(false);
    const h = (a.guardias('prueba', flujo) as string[]).join(' ');
    expect(h).not.toMatch(/«Cotejar en el servidor» no llama a cotejarComprobanteVenta/);
    expect(h).not.toMatch(/«Avisar al servidor» no hace POST a la ingesta/);
  });
});

describe('E1: `verificadorInterno` (la URL interna del receptor, solo en su nodo)', () => {
  const INTERNA = 'http://receptor.interno.test:8081/v1/interno/verificar';
  const verificar = (u: string) => ({ nodes: [nodo('Verificar firma con el receptor', { type: 'n8n-nodes-base.httpRequest', parameters: { url: u, jsonBody: 'wabaIdEsperado: "REEMPLAZAR_WABA"' } })], connections: {} });
  it('apagada: la URL interna no se admite en ningún nodo, y mencionarla en otro nodo no es hallazgo', () => {
    const a = armador();
    expect(a.anfitrionPermitido(INTERNA, 'Verificar firma con el receptor')).toBe(false);
    expect((a.guardias('produccion', verificar(INTERNA)) as string[]).join(' ')).toMatch(/«Verificar firma con el receptor» llama a un anfitrión no permitido(?! \()/);
    const otro = { nodes: [nodo('Otro', { parameters: { a: 'receptor-clientes' } })], connections: {} };
    expect((a.guardias('produccion', otro) as string[]).join(' ')).not.toMatch(/menciona el verificador interno/);
  });
  it('encendida: solo la constante EXACTA, y solo en «Verificar firma con el receptor»; en cualquier otro nodo es hallazgo', () => {
    const a = armador({ verificadorInterno: INTERNA });
    expect(a.anfitrionPermitido(INTERNA, 'Verificar firma con el receptor')).toBe(true);
    expect(a.anfitrionPermitido('REEMPLAZAR_URL', 'Verificar firma con el receptor')).toBe(true);
    for (const malo of [INTERNA + '/', INTERNA.replace('http:', 'https:'), INTERNA.replace(':8081', ':8082'), INTERNA.replace('verificar', 'otra'), INTERNA + '?x=1', INTERNA.toUpperCase()]) expect(a.anfitrionPermitido(malo, 'Verificar firma con el receptor'), malo).toBe(false);
    expect(a.anfitrionPermitido(INTERNA, 'Otro nodo')).toBe(false);
    expect((a.guardias('produccion', verificar(INTERNA)) as string[]).join(' ')).not.toMatch(/llama a un anfitrión no permitido/);
    expect((a.guardias('produccion', verificar(INTERNA.replace('http:', 'https:'))) as string[]).join(' ')).toMatch(/solo el marcador o la URL interna exacta del verificador/);
    const otro = { nodes: [nodo('Otro', { parameters: { a: 'receptor-clientes' } })], connections: {} };
    expect((a.guardias('prueba', otro) as string[]).join(' ')).toMatch(/el nodo «Otro» menciona el verificador interno del receptor/);
  });
});

describe('E1: `carritoEstricto` (el dato del carrito y su credencial única)', () => {
  const carrito = (cred: string) => ({ nodes: [nodo(WEBHOOK_DEL_CARRITO, { type: 'n8n-nodes-base.webhook', parameters: { path: 'REEMPLAZAR_RUTA_CARRITO_COMERCIO_DE_PRUEBA' }, credentials: { httpHeaderAuth: { name: cred } } }), nodo('Traer configuración', { credentials: { httpHeaderAuth: { name: 'la de la ingesta' } } })], connections: {} });
  it('apagada: `cargarDatos` no exige `carritoMarcador` y la credencial del carrito no se compara con la de «Traer configuración»', () => {
    expect(() => armador({ crm: null }).cargarDatos(datosValidos())).not.toThrow();
    expect((armador().guardias('produccion', carrito('otra')) as string[]).join(' ')).not.toMatch(/MISMA credencial/);
  });
  it('encendida: `carritoMarcador` tiene que ser exactamente el marcador del tenant', () => {
    const a = armador({ crm: null, carritoEstricto: true });
    expect(() => a.cargarDatos(datosValidos())).toThrow(/carritoMarcador: tiene que ser exactamente REEMPLAZAR_RUTA_CARRITO_COMERCIO_DE_PRUEBA/);
    expect(() => a.cargarDatos(datosValidos((d) => { d.carritoMarcador = 'REEMPLAZAR_RUTA_CARRITO_OTRO'; }))).toThrow(/carritoMarcador/);
    expect(() => a.cargarDatos(datosValidos((d) => { d.carritoMarcador = 'REEMPLAZAR_RUTA_CARRITO_COMERCIO_DE_PRUEBA'; }))).not.toThrow();
  });
  it('encendida: el webhook del carrito tiene que usar LA MISMA credencial que «Traer configuración» (también con la ruta ya sustituida)', () => {
    const a = armador({ carritoEstricto: true });
    expect((a.guardias('produccion', carrito('otra')) as string[]).join(' ')).toMatch(/«Carrito del catálogo» debe usar la MISMA credencial de cabecera que «Traer configuración»/);
    expect((a.guardias('produccion', carrito('la de la ingesta')) as string[]).join(' ')).not.toMatch(/MISMA credencial/);
    expect((a.guardias('produccion', carrito('otra'), { rutaCarritoSustituida: true }) as string[]).join(' ')).toMatch(/MISMA credencial/);
  });
});

describe('E1: `exigirEnCodigo` (una pieza común que un nodo tiene que traer)', () => {
  const REGLA = { cuando: 'function usaLibreria', exige: ['function piezaA(', 'function piezaB('], texto: 'usa la librería pero no trae las piezas comunes: son obligatorias' };
  const flujo = (codigo: string) => ({ nodes: [nodo('Nodo X', { parameters: { jsCode: codigo } })], connections: {} });
  it('apagada: usar la librería sin las piezas no es hallazgo', () => {
    expect((armador().guardias('prueba', flujo('function usaLibreria() {}')) as string[]).join(' ')).not.toMatch(/piezas comunes/);
  });
  it('encendida: sin todas las piezas es hallazgo y nombra el nodo; con todas, o sin la librería, no', () => {
    const a = armador({ exigirEnCodigo: [REGLA] });
    const dice = (c: string) => (a.guardias('prueba', flujo(c)) as string[]).join(' ');
    expect(dice('function usaLibreria() {}')).toMatch(/«Nodo X» usa la librería pero no trae las piezas comunes: son obligatorias/);
    expect(dice('function usaLibreria() {} function piezaA() {}')).toMatch(/«Nodo X» usa la librería/);
    expect(dice('function usaLibreria() {} function piezaA() {} function piezaB() {}')).not.toMatch(/piezas comunes/);
    expect(dice('function otra() {}')).not.toMatch(/piezas comunes/);
  });
});

describe('E1: `local` (`--local --datos <archivo>.local.json`)', () => {
  const FORMAS = { 'configBase.telefono': (v: string) => /^\d{8,12}$/.test(v) };
  const CLAVES = ['nombreFlujo', 'nombreFlujoPrueba', 'credenciales', 'receptor', 'pruebaRuta', 'configBase'];
  const local = () => armador({ crm: null, local: { clavesLocales: CLAVES, formas: FORMAS } });
  const archivoLocal = (d: unknown, sufijo = SUFIJO_LOCAL): string => { const r = join(tmp(), `l-${Math.random().toString(36).slice(2)}${sufijo}`); writeFileSync(r, JSON.stringify(d)); return r; };
  it('los nombres locales salen del nombre del flujo', () => {
    expect(SUFIJO_LOCAL).toBe('.local.json');
    expect(nombreLocal('x.json')).toBe('x.local.json');
    expect(nombreLocal('x.prueba.json')).toBe('x.prueba.local.json');
  });
  it('apagada: `cargarDatosLocal` y `construirLocal` lanzan; `--local` es un argumento desconocido (sale 2) y `--publicable` no corre las guardias de lo armado', () => {
    expect(() => armador({ crm: null }).cargarDatosLocal(archivoLocal({}), datosValidos())).toThrow(/«local» está apagada/);
    expect(() => armador({ crm: null }).construirLocal({ datosLocal: archivoLocal({}) })).toThrow(/«local» está apagada/);
    const AQUI = fileURLToPath(new URL('.', import.meta.url));
    const r = spawnSync(process.execPath, [join(AQUI, '../../../../Flujos/clientes/walisuma/construir.mjs'), '--local', '--datos', 'x.local.json'], { encoding: 'utf8', env: entornoDelEmulador({}) });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/argumento desconocido: --local --datos x\.local\.json\. Solo existen --verificar y --publicable; sin argumentos escribe los JSON\./);
  });
  it('encendida: fusiona sobre los versionados (una clave local gana) y nombra el campo de lo que rechaza', () => {
    const a = local();
    const v = datosValidos();
    const d = a.cargarDatosLocal(archivoLocal({ nombreFlujo: 'Mi flujo', credenciales: { ingesta: 'Credencial real de ingesta' }, configBase: { telefono: '59170000001' } }), v);
    expect(d.nombreFlujo).toBe('Mi flujo');
    expect(d.credenciales).toMatchObject({ ingesta: 'Credencial real de ingesta', graph: 'REEMPLAZAR_CRED_GRAPH' });
    expect(d.configBase).toMatchObject({ telefono: '59170000001', umbral: 100 });
    expect(() => a.cargarDatosLocal(archivoLocal({}, '.json'), v)).toThrow(/tiene que terminar en \.local\.json/);
    expect(() => a.cargarDatosLocal(join(tmp(), 'no-existe.local.json'), v)).toThrow(/no existe el archivo de datos local/);
    expect(() => a.cargarDatosLocal(archivoLocal({ otra_cosa: 1 }), v)).toThrow(/«clave no reconocida»: no existe en los datos versionados/);
    expect(() => a.cargarDatosLocal(archivoLocal({ configBase: { apiKey: 'x' } }), v)).toThrow(/nombre de clave de un secreto/);
    expect(() => a.cargarDatosLocal(archivoLocal({ credenciales: { graph: 'EAAabcdefghijklmnop' } }), v)).toThrow(/el valor parece un token o una clave/);
    expect(() => a.cargarDatosLocal(archivoLocal({ configBase: { telefono: 'abc' } }), v)).toThrow(/configBase\.telefono: forma no válida/);
    expect(() => a.cargarDatosLocal(archivoLocal({ configBase: { modelo: 'm-2' } }), v)).not.toThrow(); // `modelo` tiene forma cerrada en `formasConfig` del manifiesto
    expect(() => a.cargarDatosLocal(archivoLocal({ configBase: { modelo: 'otro' } }), v)).toThrow(/configBase\.modelo: forma no válida/);
    expect(() => a.cargarDatosLocal(archivoLocal({ configBase: { texto_libre: 'hola' } }), v)).toThrow(/no existe en los datos versionados/);
  });
  it('encendida: un texto libre que no está en la lista blanca (`formas`) ni en `formasConfig` no se cambia por un archivo local', () => {
    const v = datosValidos((d) => { d.configBase.mensaje = 'texto'; });
    expect(() => local().cargarDatosLocal(archivoLocal({ configBase: { mensaje: 'otro texto' } }), v)).toThrow(/configBase\.mensaje: ese dato no se cambia desde un archivo local/);
  });
  it('encendida: `marcadoresDeLoArmado` solo devuelve marcadores que existen en los datos versionados', () => {
    const v = datosValidos();
    const flujo = { nodes: [nodo('A', { parameters: { a: 'REEMPLAZAR_TEL', b: 'REEMPLAZAR_AJENO' } })] };
    expect(local().marcadoresDeLoArmado([flujo], v)).toEqual(['REEMPLAZAR_TEL']);
  });
});

describe('E1: `publicacion.declarado`, `exigirEnlaceDelCatalogo` y `leyendaDeclarado`', () => {
  const sinUmbral = (): M => { const { umbralPositivo: _u, ...r } = (manifiesto().publicacion as M); return r; };
  const pub = (extra: M) => ({ ...sinUmbral(), declarado: { clave: 'costo', pendiente: 'el comercio no dijo el costo' }, ...extra });
  const flujo = (cb: M) => ({ nodes: [nodo('Config base', { parameters: { assignments: { assignments: Object.entries(cb).map(([name, value]) => ({ name, value })) } } }), ...NODOS_PR3.map((n) => nodo(n)), nodo('Guardar comprobante')] });
  const bien = { plantillaA: 'APPROVED', costo: 'A convenir', planillaId: 'a'.repeat(30) };
  it('`declarado`: un texto vacío o ausente es hallazgo; con texto, no (y un `umbralPositivo` de 0 sí lo es: el de siempre)', () => {
    const a = armador({ publicacion: pub({}) });
    expect(a.guardiaDePublicacion({ flujo: flujo(bien), datos: {} })).toEqual([]);
    expect(a.guardiaDePublicacion({ flujo: flujo({ ...bien, costo: '  ' }), datos: {} })).toEqual(['costo sin declarar: el comercio no dijo el costo']);
    expect(a.guardiaDePublicacion({ flujo: flujo({ plantillaA: 'APPROVED', planillaId: 'a'.repeat(30) }), datos: {} })).toEqual(['costo sin declarar: el comercio no dijo el costo']);
    expect(armador().guardiaDePublicacion({ flujo: flujo({ ...bien, umbral: 0 }), datos: {} })).toEqual(['umbral sin declarar: el comercio no dijo el monto']);
  });
  it('`exigirEnlaceDelCatalogo`: apagada no mira `enlaceCatalogo`; encendida exige un https con ruta y sin barra final', () => {
    const dice = (a: ReturnType<typeof armador>, enlace?: string) => (a.guardiaDePublicacion({ flujo: flujo({ ...bien, ...(enlace === undefined ? {} : { enlaceCatalogo: enlace }) }), datos: {} }) as string[]).join(' | ');
    expect(dice(armador({ publicacion: pub({}) }))).toBe('');
    const a = armador({ publicacion: pub({ exigirEnlaceDelCatalogo: true }) });
    expect(dice(a)).toMatch(/enlace del catálogo sin valor/);
    expect(dice(a, 'http://x.test/catalogo')).toMatch(/enlace del catálogo sin valor/);
    expect(dice(a, 'https://x.test')).toMatch(/apunta a la portada/);
    expect(dice(a, 'https://x.test/catalogo/')).toMatch(/termina en barra/);
    expect(dice(a, 'https://x.test/catalogo')).toBe('');
  });
  it('la planilla solo se exige a la variante de PRODUCCIÓN (la de prueba la lleva vacía a propósito)', () => {
    const conPrueba = { nodes: [...flujo({ plantillaA: 'APPROVED', umbral: 100 }).nodes, nodo('Entrada de prueba')] };
    expect(armador().guardiaDePublicacion({ flujo: conPrueba, datos: {} })).toEqual([]);
    expect((armador().guardiaDePublicacion({ flujo: flujo({ plantillaA: 'APPROVED', umbral: 100 }), datos: {} }) as string[]).join(' ')).toMatch(/planillaId sin un id real/);
  });
});

// --------------------------------------------------------------------------- auxiliares
const NODOS_PR3 = ['Decidir turno', 'Interpretar lectura', '¿Cotejar?', 'Cotejar en el servidor', '¿Conversar con el modelo?', 'Conversar con el modelo', '¿Avisar al servidor?', 'Avisar al servidor', 'Armar avisos', '¿Hay avisos?', 'Enviar aviso'];
const temporales: string[] = [];
function tmp(): string {
  if (!temporales.length) temporales.push(mkdtempSync(join(tmpdir(), 'construir-venta-')));
  return temporales[0] as string;
}
afterAll(() => { for (const d of temporales) rmSync(d, { recursive: true, force: true }); });
/** Un archivo de datos válido para el manifiesto de mentira (credenciales como marcador, receptor como marcador). Devuelve su ruta. */
function datosValidos(cambiar?: (d: any) => void): string { // eslint-disable-line @typescript-eslint/no-explicit-any
  const d = {
    nombreFlujo: 'Flujo de prueba',
    nombreFlujoPrueba: 'Flujo de prueba (prueba)',
    credenciales: { ingesta: 'REEMPLAZAR_CRED_INGESTA', graph: 'REEMPLAZAR_CRED_GRAPH' },
    receptor: { ruta: 'REEMPLAZAR_RUTA', urlVerificador: 'REEMPLAZAR_URL', wabaIdEsperado: 'REEMPLAZAR_WABA' },
    pruebaRuta: 'REEMPLAZAR_RUTA_PRUEBA',
    configBase: { telefono: 'REEMPLAZAR_TEL', umbral: 100, modelo: 'm-1' },
  };
  cambiar?.(d);
  const ruta = join(tmp(), `datos-${temporales.length}-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(ruta, JSON.stringify(d));
  return ruta;
}
