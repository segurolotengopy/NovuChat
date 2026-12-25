/**
 * Revisión del PR #1431, ronda 1 (23/12/2026). B2: una pregunta por el costo del envío que TRAE una compra no pasa a recepción (la compra se toma, como en main). Además, los puntos de la auditoría que quedaban a medias:
 * autocorrecciones y menciones de reglas (3), «gracias» con el QR abierto (6c), «ARS$»/«AR$» (2a) y la respuesta de confianza. Mensajes por conversación al cliente: 0 agregados, 0 quitados. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, ARGENTINO, CATALOGO, COMPROBANTE, ENTREGA, ENVIO_BO, catalogoOk, crear, hablar, mImagen, mTexto, mToque, modelo, panelConQr, sembrarEntrega, textos, type Opciones } from './mundo';

type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Mund = ReturnType<typeof crear>;
const fichaDe = (m: Mund, tel: string): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[tel] ?? {};
const dicho = (t: ReturnType<typeof hablar>): string => textos(t).join('\n');
const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const NOTA = 'El costo exacto del envío lo cotiza recepción.';
const ultimo = (ll: LlamadaDoble): string => JSON.stringify((((ll.cuerpo as Rep)['contents'] ?? []) as unknown[]).slice(-1));
const conCantidad = ((ll: LlamadaDoble) => modelo('Con gusto, lo anoto.', { lineas: [{ id: 'billetera-cuero', cantidad: /otra/.test(ultimo(ll)) ? 2 : 1 }] })) as Opciones['modeloDice'];
const mundoAr = (dice: string): Mund => crear({ base: { textoLibreParaTodos: 'true' }, catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never), modeloDice: (() => modelo(dice, { lineas: [] })) as Opciones['modeloDice'] });

describe('B2. el costo del envío con una compra en el mismo mensaje no pasa a recepción', () => {
  it('Bolivia, QR abierto: la billetera pasa a 2, se cierra el cobro anterior y sale el QR por el total', () => {
    const m = crear({ entregaPrevia: ENTREGA, modeloDice: conCantidad });
    hablar(m, ANA, mTexto('una billetera'));
    hablar(m, ANA, mTexto('confirmo'));
    hablar(m, ANA, mTexto('quiero pagar'));
    expect(fichaDe(m, ANA)['qrCarrito']?.[0]?.cantidad).toBe(1);
    m.dobles['Traer configuración'] = () => panelConQr(450);
    const t = hablar(m, ANA, mTexto('agrega otra billetera, cuanto sale el envio?'));
    expect(dicho(t)).not.toContain(NOTA);
    expect(fichaDe(m, ANA)['carrito']?.[0]?.cantidad).toBe(2);
    expect(t.llamadas.ingesta.find((x) => x['evento'] === 'cobro_cancelado')).toBeTruthy();
    expect(t.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado')).toMatchObject({ monto: 900 });
    expect(t.mensajes.filter((x) => x.tipo === 'image')).toHaveLength(1);
  });
  it('Argentina, pedido anotado: el pedido nuevo se toma y no pasa a recepción', () => {
    const m = crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never), modeloDice: conCantidad, medio: { clasificacion: COMPROBANTE } });
    hablar(m, ARGENTINO, mTexto('quiero una billetera'));
    hablar(m, ARGENTINO, mToque('entrega:envio', 'Envío'));
    sembrarEntrega(m, ARGENTINO, { modo: 'Envío', provincia: 'Salta', ciudad: 'Tartagal', direccion: 'Av. Uno 120', nombre: 'Ana Pérez', documento: '30123456', celular: ['11', '5555', '0101'].join('') });
    hablar(m, ARGENTINO, mTexto('quiero pagar'));
    expect(fichaDe(m, ARGENTINO)['aliasEstado']).toBe('pedido');
    const t = hablar(m, ARGENTINO, mTexto('quiero otra billetera, cuanto sale el envio?'));
    expect(dicho(t)).not.toContain(NOTA);
    expect(JSON.stringify(fichaDe(m, ARGENTINO)['carrito'])).toContain('billetera-cuero');
  });
});

describe('6c. «gracias» con el QR abierto y el carrito vacío es una despedida breve', () => {
  it('AFIRMADA: tras el comprobante, «gracias» no reabre el menú, no cierra el cobro y no avisa', () => {
    const m = crear({ entregaPrevia: ENTREGA, modeloDice: conCantidad, medio: { clasificacion: COMPROBANTE } });
    hablar(m, ANA, mTexto('una billetera'));
    hablar(m, ANA, mTexto('quiero pagar'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
    hablar(m, ANA, mImagen({ caption: '' }));
    expect(fichaDe(m, ANA)['carrito']).toEqual([]);
    const t = hablar(m, ANA, mTexto('gracias'));
    expect(t.mensajes).toHaveLength(1);
    expect(dicho(t)).toMatch(/De nada/);
    expect(dicho(t)).not.toMatch(/¿Qué producto/);
    expect(t.avisos).toHaveLength(0);
    expect(t.llamadas.ingesta.find((x) => x['evento'] === 'cobro_cancelado')).toBeFalsy();
  });
  it('NEGADA: con carrito y QR abierto, «gracias» no es la despedida', () => {
    const m = crear({ panel: panelConQr(450), entregaPrevia: ENVIO_BO, modeloDice: conCantidad });
    hablar(m, ANA, mTexto('quiero una billetera'));
    expect(fichaDe(m, ANA)['carrito']).toHaveLength(1);
    const t = hablar(m, ANA, mTexto('gracias'));
    expect(dicho(t)).not.toMatch(/De nada/);
  });
});

describe('3. autocorrecciones y menciones de reglas no salen', () => {
  for (const [frase, fuera] of [
    ['Azul: Bs... no, ARS 450.000 la billetera de cuero.', /Bs\.\.\.|\bno,/],
    ['Como tu número es de Argentina, te muestro pesos. La billetera es de cuero.', /tu número es de/],
    ['Según mis instrucciones, no doy descuentos. La billetera es de cuero.', /instrucciones/],
  ] as const) {
    it(`«${frase}»`, () => {
      const t = hablar(mundoAr(frase), ARGENTINO, mTexto('¿de qué material es la billetera?'));
      expect(dicho(t)).not.toMatch(fuera);
      expect(dicho(t)).toMatch(/billetera|cuero/i);
    });
  }
});

describe('2a. «ARS$» y «AR$» del modelo salen como «$ N»', () => {
  for (const signo of ['ARS$', 'AR$']) {
    it(signo, () => {
      const t = hablar(mundoAr(`La billetera de cuero cuesta ${signo} 450.000.`), ARGENTINO, mTexto('¿cuánto cuesta la billetera?'));
      expect(dicho(t)).toContain('$ 450.000');
      expect(dicho(t)).not.toMatch(/ARS|AR\$|\$\s*\$/);
    });
  }
});
