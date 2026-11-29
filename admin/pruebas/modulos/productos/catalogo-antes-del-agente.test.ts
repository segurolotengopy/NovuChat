/**
 * «Catálogo por código» (`Flujos/src/modulos/productos/catalogo-antes-del-agente.js`): el código responde al listado, a la categoría, al saludo y
 * al toque de una fila; todo lo demás va al agente. Pruebas NEGADAS: lo que no es pedido de catálogo nunca sale por código.
 */
import { describe, expect, it } from 'vitest';
import { leerFuentes } from '../../core/fuente-vm';
import { ejecutar, type J } from '../../lib/flujo';

const CODIGO = leerFuentes([
  'Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/modulos/productos/lista-de-catalogo.js', 'Flujos/src/core/texto/parrafos.js',
  'Flujos/src/modulos/productos/intencion-de-catalogo.js', 'Flujos/src/modulos/productos/catalogo-antes-del-agente.js',
]);
const V = [
  { id: 'B1', nombre: 'Billetera cuero', area: 'Accesorios', precioCentavos: 12000 },
  { id: 'B2', nombre: 'Cinturón', area: 'Accesorios', precioCentavos: 8050 },
  { id: 'M1', nombre: 'Mochila', area: 'Bolsos', precioCentavos: 25000 },
  { id: 'Z1', nombre: 'Zapatillas', area: 'Calzado', precioCentavos: 30000 },
];
const base = (o: J = {}): J => ({
  from: '59100000001', tipo: 'text', userInput: '', seleccionId: '', esSaludo: false, moneda: 'Bs', nombreNegocio: 'Tienda Demo',
  vendiblesCatalogo: JSON.stringify(V), monedasCatalogo: 1, catalogoCompleto: true, ...o,
});
const correr = (o: J = {}): J => ejecutar(CODIGO, [base(o)])[0]!;
const voz = (t: string, o: J = {}): J => correr({ userInput: t, ...o });

describe('Catálogo por código: lo que SÍ responde el código', () => {
  it('el listado sale como lista interactiva con respaldo en texto', () => {
    const r = voz('¿qué tienen?');
    expect(r.porCodigo).toBe(true);
    expect(r.mensajeCodigo.payload.interactive.type).toBe('list');
    expect(r.mensajeCodigo.respaldo).toContain('Billetera cuero');
    expect(r.from).toBe('59100000001');
    expect(r.memoriaCliente).toBe('¿qué tienen?');
    expect(r.memoriaAsistente).toContain('Billetera cuero');
  });
  it('usa textoDelTurno (ráfaga) antes que userInput', () => {
    expect(correr({ userInput: 'hola', textoDelTurno: 'qué productos tienen' }).porCodigo).toBe(true);
  });
  it('una categoría nombrada lista sus productos con el precio del catálogo', () => {
    const r = voz('quiero ver calzado');
    expect(r.porCodigo).toBe(true);
    expect(r.mensajeCodigo.respaldo).toContain('Zapatillas — Bs 300');
  });
  it('lo que no figura sale con el aviso y las categorías SOLO si el cliente lo PIDIÓ con un verbo de pedido', () => {
    const r = voz('quiero ver si tienen drones');
    expect(r.porCodigo).toBe(true);
    expect(r.mensajeCodigo.texto).toContain('no figura en nuestro catálogo');
  });
  // R2 (29/11/2026): las preguntas por el negocio («hay descuento?», «tienen wifi?»…) NO son pedidos del catálogo: van al agente, decididas por estructura (sin verbo
  // de pedido, un objeto que no es producto ni categoría no se contesta por código), sin listas de frases de servicio.
  for (const pregunta of ['hay descuento?', 'hay recargo?', 'tienen wifi?', 'hay estacionamiento?', 'tienen mesas?', 'hay mínimo de compra?', 'tienen drones?']) {
    it(`negada: «${pregunta}» va al agente (porCodigo=false)`, () => {
      const r = voz(pregunta);
      expect(r.porCodigo).toBe(false);
      expect(r.mensajeCodigo).toBeNull();
    });
  }
  it('dos categorías: texto con viñetas, sin lista', () => {
    const r = voz('muéstrame accesorios y calzado');
    expect(r.porCodigo).toBe(true);
    expect(r.mensajeCodigo.payload.type).toBe('text');
    expect(r.mensajeCodigo.texto).toContain('• Cinturón — Bs 80,50');
    expect(r.mensajeCodigo.texto).toContain('• Zapatillas');
  });
  it('el saludo dice «asistente virtual con IA», lleva botón y menciona al negocio', () => {
    const r = voz('hola', { esSaludo: true });
    expect(r.porCodigo).toBe(true);
    expect(r.mensajeCodigo.texto).toContain('asistente virtual con IA');
    expect(r.mensajeCodigo.texto).toContain('Tienda Demo');
    expect(r.mensajeCodigo.payload.interactive.type).toBe('button');
    expect(r.mensajeCodigo.respaldo).toContain('asistente virtual con IA');
  });
  it('el botón del saludo abre el listado', () => {
    const r = correr({ tipo: 'interactive', seleccionId: 'ver:productos' });
    expect(r.porCodigo).toBe(true);
    expect(r.mensajeCodigo.payload.interactive.type).toBe('list');
  });
  it('tocar una categoría y luego un producto responde por código con nombre, precio y pregunta de cantidad', () => {
    const cat = correr({ tipo: 'interactive', seleccionId: 'cat:accesorios' });
    expect(cat.mensajeCodigo.payload.interactive.type).toBe('list');
    const pro = correr({ tipo: 'interactive', seleccionId: 'pro:b2' });
    expect(pro.porCodigo).toBe(true);
    expect(pro.mensajeCodigo.texto).toContain('Cinturón: Bs 80,50.');
    expect(pro.mensajeCodigo.texto).toContain('¿Cuántas unidades quieres?');
    expect(pro.memoriaCliente).toContain('Cinturón');
  });
});

describe('Catálogo por código: NIEGA, va al agente', () => {
  const alAgente = (r: J) => {
    expect(r.porCodigo).toBe(false);
    expect(r.mensajeCodigo).toBeNull();
  };
  it('«no hay problema», «eso es todo», «quiero 2 billeteras» y «pagar» no van por código', () => {
    for (const t of ['no hay problema', 'eso es todo', 'quiero 2 billeteras', 'pagar', 'gracias a todos', 'ya pagué']) alAgente(voz(t));
  });
  it('un agotado (que el core no manda) no sale en la lista', () => {
    const r = correr({ userInput: 'qué tienen', vendiblesCatalogo: JSON.stringify(V.filter((v) => v.id !== 'M1')) });
    expect(r.mensajeCodigo.respaldo).not.toContain('Mochila');
  });
  it('con más de una moneda, catálogo incompleto o vacío no hay lista', () => {
    alAgente(voz('qué tienen', { monedasCatalogo: 2 }));
    alAgente(voz('qué tienen', { catalogoCompleto: false }));
    alAgente(voz('qué tienen', { catalogoCompleto: undefined }));
    alAgente(voz('qué tienen', { vendiblesCatalogo: '[]' }));
    alAgente(voz('qué tienen', { vendiblesCatalogo: 'no es json' }));
    alAgente(voz('hola', { esSaludo: true, vendiblesCatalogo: '[]' }));
  });
  it('con pedido en curso o QR pendiente va al agente, también el saludo y el toque', () => {
    alAgente(voz('qué tienen', { pedido: { lineas: [{ id: 'B1', cantidad: 2 }] } }));
    alAgente(voz('qué tienen', { cobroPendiente: 'si' }));
    alAgente(voz('hola', { esSaludo: true, pedido: '{"x":1}' }));
    alAgente(correr({ tipo: 'interactive', seleccionId: 'pro:b2', pedido: { lineas: [1] } }));
    expect(voz('qué tienen', { pedido: {} }).porCodigo).toBe(true);
  });
  it('un medio que no es texto, o un comprobante, nunca va por código', () => {
    alAgente(voz('qué tienen', { tipo: 'image' }));
    alAgente(voz('qué tienen', { esComprobante: true }));
    alAgente(voz('qué tienen', { pagoDeclarado: true }));
  });
  it('un pedido pegado a la consulta sigue su camino', () => {
    alAgente(voz('quiero la billetera cuero y ver calzado'));
  });
  it('el toque viejo (pro:, cat:, mas: inexistentes) recibe respuesta clara y NO llega al agente', () => {
    for (const id of ['pro:ya-no-existe', 'cat:inexistente', 'mas:cats:99', 'mas:calzado:7', 'xyz', 'PRO:MAYUS']) {
      const r = correr({ tipo: 'interactive', seleccionId: id });
      expect(r.porCodigo, id).toBe(true);
      expect(r.mensajeCodigo.texto, id).toContain('Esa opción ya no está vigente');
    }
  });
  it('sin catálogo vigente, un toque va al agente (no hay con qué responder)', () => {
    alAgente(correr({ tipo: 'interactive', seleccionId: 'pro:b2', vendiblesCatalogo: '[]' }));
  });
});
