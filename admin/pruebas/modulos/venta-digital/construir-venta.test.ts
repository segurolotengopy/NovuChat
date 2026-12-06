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
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs sin tipos
import { crearArmadorDeVenta } from '../../../../Flujos/src/modulos/venta-digital/construir-venta.mjs';
import { hallazgosDeLaRafaga } from '../../../../Flujos/src/core/rafaga/rafaga.mjs';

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
