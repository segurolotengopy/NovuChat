/**
 * B9, B15 y B20 de la auditoría de venta (14/12/2026), decisiones de Andres del 15/12/2026 (pieza común `Flujos/src/modulos/pedidos/consultas-del-cliente.js`, `qd*`).
 *  - Envíos (B9) y confianza o garantía (B15): responde el CÓDIGO con el TEXTO DEL COMERCIO (datos `textos.textoEnvios` y `textos.textoConfianza`, sin empresas, precios ni plazos), antepuesto en el MISMO
 *    mensaje a la pregunta fija o al paso pendiente. Sin modelo, sin aviso. Sin el dato, pasa con recepción (aviso + botón).
 *  - Estado del pedido (B20): dice lo que el código sabe del último pedido y pasa con recepción (aviso + botón, a lo más uno cada 30 min), sin abrir la ventana de 2 h.
 * Mensajes al cliente: 0 agregados. Se prueba NEGANDO.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ANA, CARPETA, crear, hablar, mTexto, mToque, modelo, modeloSano, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const J = (x: unknown): string => JSON.stringify(x);
const fichaDe = (m: Mund): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[ANA] ?? {};
const todo = (t: Turno): string => t.mensajes.map((x) => x.cuerpo + ' ' + J(x.payload)).join(' | ') + ' ' + J(t.avisos);
const conModelo = (t: Turno): boolean => t.ejecutados.has('Conversar con el modelo');
const conBoton = (t: Turno): boolean => t.mensajes.some((x) => /cta_url/.test(J(x.payload)));
const PROHIBIDO = /acreditad|verificad[oa] (el|tu|su) pago|recibimos (tu|su) pago|te aviso|te avisamos|te llamamos|te llamaremos/i;
const TEXTOS = (JSON.parse(readFileSync(join(CARPETA, '../../../admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as Rep)['textos'] as Record<string, string>;
// Tramo 3b (18/12/2026, ajuste n.º 5 de Silvana): con un destino nombrado el texto de envíos es el de ese destino (Bolivia o Argentina); sin destino sigue el general.
const ENVIOS = /(?:Realizamos envíos a toda Bolivia y a toda Argentina|Realizamos envíos a toda Bolivia 🚚|enviamos a Potosí, La Paz y a toda Bolivia)/;   // 19/12/2026: el país del teléfono manda (`envios-por-pais-19-12.test.ts`)
const CONFIANZA = /importadores directos/;
const nuevo = (o: Opciones = {}): Mund => crear({ modeloDice: modeloSano((t) => ({ nombre: t })) as Opciones['modeloDice'], ...o });

describe('B9 y B15: envíos y confianza con el texto del comercio', () => {
  it('los datos del comercio existen, sin empresas, precios ni plazos con cifras', () => {
    for (const k of ['textoEnvios', 'textoConfianza']) {
      expect(typeof TEXTOS[k]).toBe('string');
      expect(TEXTOS[k]).not.toMatch(/\d|Bs|ARS|\$|días hábiles/);
    }
  });
  for (const pregunta of ['¿realizan envíos?', 'hacen envíos a Potosí?', '¿por qué empresa envían?']) {
    it(`pedido vacío, «${pregunta}»: un mensaje con el texto de envíos y «¿Qué producto buscas?»; sin aviso y sin modelo`, () => {
      const m = nuevo();
      const t = hablar(m, ANA, mTexto(pregunta));
      expect(t.mensajes).toHaveLength(1);
      expect(textos(t)[0]).toMatch(ENVIOS);
      expect(textos(t)[0]).toMatch(/¿Qué producto buscas\?/);
      expect(t.avisos).toHaveLength(0);
      expect(conModelo(t)).toBe(false);
      expect(todo(t)).not.toMatch(PROHIBIDO);
    });
  }
  it('en el primer contacto sale el saludo delante', () => {
    const t = hablar(nuevo(), ANA, mTexto('¿realizan envíos?'));
    expect(textos(t)[0]).toMatch(/asistente virtual/);
  });
  for (const pregunta of ['¿son confiables?', '¿tiene garantía?', '¿es seguro comprarles?']) {
    it(`«${pregunta}»: el texto de confianza del comercio, sin aviso y sin modelo`, () => {
      const t = hablar(nuevo(), ANA, mTexto(pregunta));
      expect(textos(t)[0]).toMatch(CONFIANZA);
      expect(t.avisos).toHaveLength(0);
      expect(conModelo(t)).toBe(false);
      expect(todo(t)).not.toMatch(PROHIBIDO);
    });
  }
  it('con el trato de usted, la pregunta fija va en usted', () => {
    const t = hablar(nuevo({ base: { tratamiento: 'usted' } }), ANA, mTexto('¿realizan envíos?'));
    expect(textos(t)[0]).toMatch(ENVIOS);
    expect(textos(t)[0]).toMatch(/¿Qué producto busca\?/);
  });
  it('con el nombre pendiente: el dato y detrás la pregunta del paso; `pide` no cambia y el turno siguiente guarda el nombre', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
    const pide = J(fichaDe(m)['pide']);
    const t = hablar(m, ANA, mTexto('¿Hacen envíos a Potosí?'));
    expect(textos(t)[0]).toMatch(ENVIOS);
    expect(textos(t)[0]).toMatch(/nombre/i);
    expect(J(fichaDe(m)['pide'])).toBe(pide);
    expect(conModelo(t)).toBe(false);
    hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
    expect(fichaDe(m)['entrega']['nombre']).toBe('Ana Pérez');
  });
  it('sin el dato del comercio: pasa con recepción (aviso + botón), nunca se improvisa', () => {
    const sin = { ...TEXTOS }; delete sin['textoEnvios'];
    const t = hablar(nuevo({ base: { textos: J(sin) } }), ANA, mTexto('¿realizan envíos?'));
    expect(t.avisos).toHaveLength(1);
    expect(conBoton(t)).toBe(true);
    expect(textos(t).join(' ')).not.toMatch(ENVIOS);
  });
  it('NEGADO: el mensaje «COMPRAR» del sitio (con su leyenda del envío) arma el pedido y no recibe el texto de envíos', () => {
    const t = hablar(nuevo(), ANA, mTexto('Hola, quiero comprar estos productos:\n1 x Billetera de cuero (cód. billetera-cuero): Bs 450 c/u, subtotal Bs 450\nTotal referencial: Bs 450\nEl precio final y el envío se confirman por WhatsApp'));
    expect(textos(t).join(' ')).not.toMatch(ENVIOS);
    expect(textos(t).join(' ')).toMatch(/Billetera de cuero/);
  });
  for (const frase of ['quiero envío', 'te envío mis datos', '¿envío el comprobante aquí?', 'me llegó roto, quiero la garantía']) {
    it(`NEGADO: «${frase}» no recibe el texto del comercio`, () => {
      const t = hablar(nuevo(), ANA, mTexto(frase));
      expect(textos(t).join(' ')).not.toMatch(ENVIOS);
      expect(textos(t).join(' ')).not.toMatch(CONFIANZA);
    });
  }
});

describe('B20: «¿cómo va mi pedido?» dice lo que el código sabe y pasa con recepción', () => {
  const conPedido = (): Mund => {
    const m = nuevo();
    ((m.sd['casabermejo'] ??= {}) as Rep)[ANA] = { ultimoMs: m.ahora() - 1000, pasoPedido: true, pedidos: 1, qrCarrito: [{ id: 'billetera-cuero', cantidad: 1, precioCentavos: 45000, detalle: '' }] };
    return m;
  };
  it('con un pedido: el resumen con el total, el botón y un aviso con su motivo; sin ventana de 2 h', () => {
    const m = conPedido();
    const t = hablar(m, ANA, mTexto('¿Cómo va mi pedido?'));
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t)[0]).toMatch(/Tu último pedido por este chat/);
    expect(textos(t)[0]).toMatch(/Billetera de cuero/);
    expect(textos(t)[0]).toMatch(/Bs 450/);
    expect(conBoton(t)).toBe(true);
    expect(t.avisos).toHaveLength(1);
    expect(J(t.avisos)).toMatch(/estado de su pedido/);
    expect(fichaDe(m)['derivadoMs'] ?? 0).toBe(0);
    expect(todo(t)).not.toMatch(PROHIBIDO);
    // repetido antes de 30 minutos: el aviso no sale otra vez
    const t2 = hablar(m, ANA, mTexto('¿Cómo va mi pedido?'));
    expect(t2.avisos).toHaveLength(0);
  });
  it('sin pedido: solo el paso con recepción (aviso + botón), sin resumen', () => {
    const t = hablar(nuevo(), ANA, mTexto('¿Cómo va mi pedido?'));
    expect(textos(t)[0]).not.toMatch(/Tu último pedido/);
    expect(conBoton(t)).toBe(true);
  });
  it('NEGADO: «¿cuándo llega mi pedido?» no es una consulta de estado reconocida (sigue al modelo, como hoy)', () => {
    const m = crear({ modeloDice: modelo('Con gusto. ¿Qué pieza te interesa?') });
    const t = hablar(m, ANA, mTexto('¿cuándo llega mi pedido?'));
    expect(textos(t).join(' ')).not.toMatch(/Tu último pedido/);
  });
});
