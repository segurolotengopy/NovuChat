/**
 * `enlace-del-catalogo.js` con las piezas de botón e intención en el nodo: el botón «Ver catálogo» sale UNA vez por conversación junto a una lista,
 * `[ENVIAR_CATALOGO]` lleva el botón en el mismo mensaje con la URL fuera del texto, y sin enlace no hay botón ni «http». Pruebas NEGADAS.
 */
import { describe, expect, it } from 'vitest';
import { leerFuentes } from '../../core/fuente-vm';
import { ejecutar, type J } from '../../lib/flujo';

const PIEZAS = [
  'Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/modulos/productos/lista-de-catalogo.js', 'Flujos/src/core/texto/parrafos.js',
  'Flujos/src/modulos/productos/intencion-de-catalogo.js', 'Flujos/src/modulos/catalogo-web/boton-del-catalogo.js',
];
const ENLACE = 'Flujos/src/modulos/catalogo-web/enlace-del-catalogo.js';
const CON_PIEZAS = leerFuentes([...PIEZAS, ENLACE]);
const SOLO_ENLACE = leerFuentes([ENLACE]);
const URL_OK = 'https://catalogo.ejemplo.test/c/abc123';
const V = [
  { id: 'B1', nombre: 'Billetera cuero', area: 'Accesorios', precioCentavos: 12000 },
  { id: 'Z1', nombre: 'Zapatillas', area: 'Calzado', precioCentavos: 30000 },
];
const rta = (url: string | null = URL_OK): J => ({ statusCode: url ? 200 : 409, body: url ? { url, items: 2, catalogoGrande: false } : { error: 'catalogo web no activo' } });
const previo = (o: J = {}): J => ({ from: '59100000001', moneda: 'Bs', vendiblesCatalogo: JSON.stringify(V), respuesta: 'Mira lo que tenemos.', userInput: 'qué tienen', ...o });
const lista = (): J => {
  const m = ejecutar(leerFuentes([...PIEZAS.slice(0, 4), 'Flujos/src/modulos/productos/catalogo-antes-del-agente.js']), [{
    from: '59100000001', tipo: 'text', userInput: 'qué tienen', moneda: 'Bs', vendiblesCatalogo: JSON.stringify(V), monedasCatalogo: 1, catalogoCompleto: true,
  }])[0]!;
  return m.mensajeCodigo;
};
type Mundo = { almacen: J };
const mundo = (): Mundo => ({ almacen: {} });
const correr = (o: { codigo?: string; previo?: J; nodo?: string; cuerpo?: J; mundo?: Mundo }): J => {
  const nodo = o.nodo ?? 'Catálogo por código';
  const m = o.mundo ?? mundo();
  return ejecutar(o.codigo ?? CON_PIEZAS, [o.cuerpo ?? rta()], { [nodo]: o.previo ?? previo() }, { $getWorkflowStaticData: () => m.almacen })[0]!;
};

describe('Enlace del catálogo: la lista del código y el botón «una vez por conversación»', () => {
  it('la primera lista lleva el botón aparte; la segunda, el «Ver más» y un «no figura» posterior salen SIN botón', () => {
    const m = mundo();
    const uno = correr({ mundo: m, previo: previo({ mensajeCodigo: lista() }) });
    expect(uno.mensajesCodigo).toHaveLength(2);
    expect(uno.mensajeBotonAparte.payload.interactive.type).toBe('cta_url');
    expect(uno.mensajeBotonAparte.payload.interactive.action.parameters.url).toBe(URL_OK);
    const dos = correr({ mundo: m, previo: previo({ mensajeCodigo: lista() }) });
    expect(dos.mensajesCodigo).toHaveLength(1);
    expect(dos.mensajeBotonAparte).toBeNull();
    const tres = correr({ mundo: m, nodo: 'Procesar respuesta', previo: previo({ niegaCatalogo: true, userInput: 'tienen drones?', respuesta: 'No tenemos drones.' }) });
    expect(tres.mensajesCodigo).toHaveLength(1);
    expect(tres.mensajeCodigo.texto).toContain('"drones" no figura en nuestro catálogo');
    expect(JSON.stringify(tres.mensajeCodigo)).not.toContain('http');
  });
  it('otro cliente (otro número) vuelve a recibir el botón en su primera lista', () => {
    const m = mundo();
    correr({ mundo: m, previo: previo({ mensajeCodigo: lista() }) });
    const otro = correr({ mundo: m, previo: previo({ from: '59100000002', mensajeCodigo: lista() }) });
    expect(otro.mensajesCodigo).toHaveLength(2);
  });
  it('pasadas 24 h el botón se vuelve a ofrecer', () => {
    const m = mundo();
    m.almacen.catalogoBotonOfrecido = { '59100000001': Date.now() - 25 * 3600 * 1000 };
    expect(correr({ mundo: m, previo: previo({ mensajeCodigo: lista() }) }).mensajesCodigo).toHaveLength(2);
  });
  it('sin enlace no hay botón ni «http»: sale solo la lista, y no se marca como ofrecido', () => {
    const m = mundo();
    const r = correr({ mundo: m, cuerpo: rta(null), previo: previo({ mensajeCodigo: lista() }) });
    expect(r.mensajesCodigo).toHaveLength(1);
    expect(r.mensajeBotonAparte).toBeNull();
    expect(JSON.stringify(r.mensajeCodigo)).not.toContain('http');
    expect(m.almacen.catalogoBotonOfrecido ?? {}).toEqual({});
  });
  it('un enlace que no es https no genera botón', () => {
    const r = correr({ cuerpo: rta('http://catalogo.ejemplo.test/c/x'), previo: previo({ mensajeCodigo: lista() }) });
    expect(r.mensajesCodigo).toHaveLength(1);
    expect(JSON.stringify(r)).not.toContain('cta_url');
  });
  it('sin $getWorkflowStaticData (ejecución de prueba) no revienta y ofrece el botón', () => {
    const r = ejecutar(CON_PIEZAS, [rta()], { 'Catálogo por código': previo({ mensajeCodigo: lista() }) })[0]!;
    expect(r.mensajesCodigo).toHaveLength(2);
  });
  it('si «Procesar respuesta» corrió, manda sobre «Catálogo por código»', () => {
    const r = ejecutar(CON_PIEZAS, [rta()], {
      'Procesar respuesta': previo({ respuesta: 'Del agente.', mensajeCodigo: undefined }),
      'Catálogo por código': previo({ mensajeCodigo: lista() }),
    }, { $getWorkflowStaticData: () => ({}) })[0]!;
    // Con el previo del agente sale su texto (con el botón en el mismo mensaje), no la lista del código.
    expect(r.mensajeCodigo.payload.interactive.type).toBe('cta_url');
    expect(r.respuesta).toContain('Del agente.');
    expect(r.mensajesCodigo).toHaveLength(1);
  });
});

describe('Enlace del catálogo: [ENVIAR_CATALOGO] del agente', () => {
  it('el botón va en el mismo mensaje y la URL queda FUERA del texto', () => {
    const r = correr({ nodo: 'Procesar respuesta', previo: previo({ respuesta: 'Claro, te ayudo con lo que busques.' }) });
    expect(r.mensajesCodigo).toHaveLength(1);
    expect(r.mensajeCodigo.payload.interactive.type).toBe('cta_url');
    expect(r.mensajeCodigo.payload.interactive.action.parameters.url).toBe(URL_OK);
    expect(r.respuesta).not.toContain('http');
    expect(r.mensajeCodigo.texto).not.toContain('http');
    expect(r.mensajeCodigo.texto).toContain('Claro, te ayudo');
  });
  it('con transferencia sale como hoy: la URL va en el texto y no se arma botón de catálogo', () => {
    const r = correr({ nodo: 'Procesar respuesta', previo: previo({ respuesta: 'Te paso con el negocio.', transferir: true }) });
    expect(r.mensajeCodigo).toBeUndefined();
    expect(r.respuesta).toContain(URL_OK);
  });
  it('sin enlace: sin botón, sin «http» y sin promesa de página', () => {
    const r = correr({ nodo: 'Procesar respuesta', cuerpo: rta(null), previo: previo({ respuesta: 'Te comparto el catálogo web aquí.' }) });
    expect(r.mensajeCodigo).toBeUndefined();
    expect(r.respuesta).not.toContain('http');
    expect(r.respuesta).toContain('Te tomo el pedido por acá mismo');
  });
});

describe('Enlace del catálogo: el Demo B de hoy, sin las piezas, sigue igual', () => {
  it('sin cwConBotonCatalogo el enlace va pegado en el texto y no hay mensajeCodigo', () => {
    const r = correr({ codigo: SOLO_ENLACE, nodo: 'Procesar respuesta', previo: previo({ respuesta: 'Claro, aquí está.' }) });
    expect(r.respuesta).toContain(URL_OK);
    expect(r.mensajeCodigo).toBeUndefined();
  });
  it('sin las piezas y con mensajeCodigo, no inventa nada: el texto del agente sigue su camino', () => {
    const r = correr({ codigo: SOLO_ENLACE, previo: previo({ mensajeCodigo: lista() }) });
    expect(r.mensajesCodigo).toBeUndefined();
  });
});
