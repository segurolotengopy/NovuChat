/**
 * WALISUMA, TANDA 5 (21/12/2026): el método aprobado por Andres tras el PR #1395.
 *  P1. El texto del modelo que promete una acción futura de la encargada o del equipo se convierte en un pase real (frase `consultaSinDato`, botón y UN aviso); el pedido del turno se conserva.
 *  P2. Toda forma de hablar de existencias se rechaza y responde el código.
 *  P4. «¿Cuántas quedan?»: la pieza nombrada, luego la última de la charla, luego la mostrada fuera del pedido, luego el pedido.
 *  P5. El regateo no recibe un «no podemos…»: sale en positivo y pasa con la encargada.
 *  P6. «Ya pagué» pide la foto del comprobante, por código: sin modelo, sin aviso.
 * Cada caso lleva su negado. Costo: cada turno es UN mensaje (0 agregados).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO } from '../../core/fuente-vm';
import { ANA, COMPROBANTE, ENTREGA, crear, entregaEnElSegundoTurno, hablar, mImagen, modelo, mTexto, panelConQr, textos } from './mundo';

const BIL = 'billetera-cuero';
const cuerpo = (t: ReturnType<typeof hablar>) => textos(t).join(' ');
const conBoton = (t: ReturnType<typeof hablar>) => JSON.stringify(t.mensajes[0]?.payload ?? {}).includes('wa.me');
const PASE = /Nuestra encargada puede precisar ese detalle/;
const AVISO = /consulta que el asistente no pudo confirmar/;
const avisos = (t: ReturnType<typeof hablar>) => t.avisos.filter((a) => AVISO.test(JSON.stringify(a.payload)));
const PROMESAS = [
  'Nuestra encargada le va a confirmar la disponibilidad.',
  'La encargada se lo confirma en breve.',
  'Nuestra encargada lo revisará y le dará una respuesta.',
  'Le estaremos escribiendo pronto.',
  'Pronto tendrá noticias nuestras.',
];
const STOCK = ['Tenemos dos en tienda.', 'Hay cuatro en La Paz.', 'Tenemos 3 en tienda.', 'Es la única que queda.', 'Quedan pocas unidades.'];
// Un comercio SIN los datos de la tanda 5 (conducta anterior): sin `promesaAPase` ni `temasAdicionales`.
const SIN_TANDA5 = (extra: Record<string, unknown> = {}) => ({ redaccion: JSON.stringify({ maximo: 700, maxOraciones: 4, piezasQueParecenPago: ['billetera'], negativaSinRespaldo: { respaldos: [] }, ...extra }) });
const EXIST = { consulta: ['\\bcuant[oa]s?\\s+(?:\\w+\\s+){0,4}(?:quedan?|hay|tienen|tienes|disponibles?)\\b'], conPieza: '{PIEZA} figura en nuestro catálogo a {PRECIO} y puede pedirla por este chat.', sinPieza: 'Nuestras piezas figuran en el catálogo, cada una con su precio, y puede pedirlas por este chat.' };

describe('P1. la promesa del modelo pasa a un pase real', () => {
  for (const promesa of PROMESAS) {
    it(`«${promesa}»: pase con botón y UN aviso, sin la promesa y con el texto útil`, () => {
      const t = hablar(crear({ modeloDice: modelo(`El chal es de baby alpaca. ${promesa}`) }), ANA, mTexto('¿De qué es el chal?'));
      expect(t.mensajes).toHaveLength(1);
      expect(conBoton(t)).toBe(true);
      expect(cuerpo(t)).toMatch(PASE);
      expect(avisos(t)).toHaveLength(1);
      expect(cuerpo(t)).toMatch(/baby alpaca/);
      expect(cuerpo(t)).not.toContain(promesa);
    });
    it(`NEGADO «${promesa}»: sin el dato \`promesaAPase\` no hay aviso`, () => {
      const t = hablar(crear({ base: SIN_TANDA5(), modeloDice: modelo(`El chal es de baby alpaca. ${promesa}`) }), ANA, mTexto('¿De qué es el chal?'));
      expect(avisos(t)).toHaveLength(0);
      expect(t.mensajes).toHaveLength(1);
    });
  }
  it('con un pedido en el turno, el carrito se conserva', () => {
    const t = hablar(crear({ modeloDice: modelo('Anotado. La encargada se lo confirma en breve.', { lineas: [{ id: BIL, cantidad: 1 }] }) }), ANA, mTexto('Quiero 1 Billetera de cuero'));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).toMatch(/Billetera de cuero/);
    expect(cuerpo(t)).toMatch(PASE);
    expect(avisos(t)).toHaveLength(1);
    expect(conBoton(t)).toBe(true);
  });
  it('NEGADO: lo que el flujo cumple («le enviaremos el QR al confirmar») no avisa', () => {
    const t = hablar(crear({ modeloDice: modelo('Le enviaremos el QR al confirmar su pedido.') }), ANA, mTexto('¿Cómo sigue?'));
    expect(avisos(t)).toHaveLength(0);
    expect(cuerpo(t)).not.toMatch(PASE);
  });
});

describe('P2. toda forma de existencias se rechaza', () => {
  for (const f of STOCK) {
    it(`«${f}»: sale la respuesta del código, sin la cifra, con botón y UN aviso`, () => {
      const m2 = crear({ modeloDice: (ll) => (((ll.cuerpo?.['contents'] ?? []) as unknown[]).length <= 1 ? modelo('La billetera de cuero cuesta Bs 450.') : modelo(f)) });
      hablar(m2, ANA, mTexto('Hola, ¿tienen la billetera de cuero?'));
      const t = hablar(m2, ANA, mTexto('¿Y de qué color es?'));
      expect(cuerpo(t)).toMatch(/figura en nuestro catálogo a Bs 450/);
      expect(conBoton(t)).toBe(true);
      expect(avisos(t)).toHaveLength(1);
      expect(cuerpo(t)).not.toContain(f);
    });
    it(`NEGADO «${f}»: con \`sinCantidadesEnPalabras\` en falso el texto del modelo sale`, () => {
      const m2 = crear({ base: SIN_TANDA5({ sinCantidadesEnPalabras: false, existencias: EXIST }), modeloDice: modelo(f) });
      const t = hablar(m2, ANA, mTexto('¿Y de qué color es?'));
      expect(avisos(t)).toHaveLength(0);
    });
  }
});

describe('P2b. una enumeración de variantes no es existencias (ronda 2)', () => {
  it('«Hay dos en el catálogo: la clásica y la de lagarto.» sale tal cual, sin avisos', () => {
    const texto = 'Hay dos en el catálogo: la clásica y la de lagarto.';
    const m2 = crear({ modeloDice: (ll) => (((ll.cuerpo?.['contents'] ?? []) as unknown[]).length <= 1 ? modelo('Con gusto.') : modelo(texto)) });
    hablar(m2, ANA, mTexto('Hola'));
    const t = hablar(m2, ANA, mTexto('¿Qué billeteras tienen?'));
    expect(cuerpo(t)).toContain(texto);
    expect(avisos(t)).toHaveLength(0);
  });
});

describe('P4. «¿Cuántas quedan?» responde con la pieza correcta', () => {
  const turnos = (m: ReturnType<typeof crear>) => {
    hablar(m, ANA, mTexto('Quiero 1 Billetera de cuero'));
  };
  const modeloP4 = (conBufanda: boolean) => (ll: { cuerpo?: Record<string, unknown> }) => {
    const n = ((ll.cuerpo?.['contents'] ?? []) as unknown[]).length;
    if (n <= 1) return modelo('Anotado.', { lineas: [{ id: BIL, cantidad: 1 }] });
    if (n <= 3 && conBufanda) return modelo('La Bufanda de vicuña cuesta Bs 7.795.', { lineas: [{ id: BIL, cantidad: 1 }] });
    return modelo('Con gusto.', { lineas: [{ id: BIL, cantidad: 1 }] });
  };
  it('pedido de la billetera, luego se consulta la bufanda: la respuesta es la bufanda', () => {
    const m = crear({ modeloDice: modeloP4(true) });
    turnos(m);
    hablar(m, ANA, mTexto('¿Cuánto cuesta la Bufanda de vicuña?'));
    const t = hablar(m, ANA, mTexto('¿Cuántas quedan?'));
    expect(cuerpo(t)).toMatch(/Bufanda de vicuña figura en nuestro catálogo a Bs 7\.795/);
    expect(cuerpo(t)).not.toMatch(/Billetera/);
    expect(conBoton(t)).toBe(true);
    expect(avisos(t)).toHaveLength(1);
    expect(t.mensajes).toHaveLength(1);
  });
  it('NEGADO: sin el turno de la bufanda, responde la billetera del pedido', () => {
    const m = crear({ modeloDice: modeloP4(false) });
    turnos(m);
    const t = hablar(m, ANA, mTexto('¿Cuántas quedan?'));
    expect(cuerpo(t)).toMatch(/Billetera de cuero figura en nuestro catálogo a Bs 450/);
    expect(cuerpo(t)).not.toMatch(/Bufanda/);
  });
  it('dos piezas nombradas en el turno anterior: sale el texto sin pieza', () => {
    const m = crear({ modeloDice: modeloP4(false) });
    hablar(m, ANA, mTexto('¿Cuánto cuestan la Bufanda de vicuña y la Billetera de cuero?'));
    const t = hablar(m, ANA, mTexto('¿Cuántas quedan?'));
    expect(cuerpo(t)).toMatch(/Nuestras piezas figuran en el catálogo/);
    expect(cuerpo(t)).not.toMatch(/Bufanda de vicuña figura/);
  });
});

describe('P5. el regateo sale en positivo', () => {
  const NO = 'No podemos ofrecerle un precio distinto. La Billetera de cuero está a Bs 450.';
  it('sin «no podemos», con el precio, el pase y UN aviso', () => {
    const t = hablar(crear({ modeloDice: modelo(NO) }), ANA, mTexto('Entonces déjemela en Bs 300'));
    expect(cuerpo(t)).not.toMatch(/No podemos/);
    expect(cuerpo(t)).toMatch(/Bs 450/);
    expect(cuerpo(t)).toMatch(PASE);
    expect(conBoton(t)).toBe(true);
    expect(avisos(t)).toHaveLength(1);
    expect(t.mensajes).toHaveLength(1);
  });
  it('NEGADO: sin `temasAdicionales` ni `promesaAPase` sale la negativa del modelo', () => {
    const t = hablar(crear({ base: SIN_TANDA5(), modeloDice: modelo(NO) }), ANA, mTexto('Entonces déjemela en Bs 300'));
    expect(cuerpo(t)).toMatch(/No podemos ofrecerle/);
    expect(avisos(t)).toHaveLength(0);
  });
});

describe('P6. «Ya pagué» pide la foto del comprobante', () => {
  const D10 = /Con gusto\. Envíenos por este chat la foto o captura de su comprobante, con el monto, la fecha y la cuenta de destino a la vista\./;
  const sinModelo = () => {
    let n = 0;
    const m = crear({ modeloDice: () => { n++; return modelo('Con gusto.'); } });
    return { m, llamadas: () => n };
  };
  for (const frase of ['Ya pagué', 'Ya les transferí', '¿Ya les llegó mi pago?']) {
    it(`«${frase}»: el texto fijo, 0 llamadas al modelo, 0 avisos y nunca una acreditación`, () => {
      const { m, llamadas } = sinModelo();
      const t = hablar(m, ANA, mTexto(frase));
      expect(cuerpo(t)).toMatch(D10);
      expect(llamadas()).toBe(0);
      expect(t.avisos).toHaveLength(0);
      expect(t.mensajes).toHaveLength(1);
      expect(cuerpo(t)).not.toMatch(/recib|acredit|verific|lleg[oó] su pago/i);
    });
  }
  it('NEGADO: «Todavía no pagué» y «¿Cómo pago?» no reciben el texto', () => {
    for (const frase of ['Todavía no pagué', '¿Cómo pago?']) {
      const { m } = sinModelo();
      expect(cuerpo(hablar(m, ANA, mTexto(frase))), frase).not.toMatch(D10);
    }
  });
  it('NEGADO: un «ya pagué» con más contenido o en presente no recibe el texto y va al modelo', () => {
    for (const frase of ['Ya pagué, ¿cuándo llega?', 'Ya pagué y quiero cambiar la dirección de envío a Sucre', 'Ya pago con QR', 'No sé si ya pagué']) {
      const { m, llamadas } = sinModelo();
      const t = hablar(m, ANA, mTexto(frase));
      expect(cuerpo(t), frase).not.toMatch(D10);
      expect(llamadas(), frase).toBe(1);
      expect(t.mensajes, frase).toHaveLength(1);
    }
  });
  it('NEGADO: con un comprobante de menos de 23,5 h en revisión, «Ya pagué» no repite el pedido de la foto', () => {
    const m = crear({ modeloDice: entregaEnElSegundoTurno(modelo('Con gusto.', { lineas: [{ id: BIL, cantidad: 1 }], entrega: ENTREGA })), medio: { clasificacion: COMPROBANTE } });
    hablar(m, ANA, mTexto('una billetera'));
    hablar(m, ANA, mTexto('quiero pagar'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
    hablar(m, ANA, mImagen({ caption: '' }));
    expect(cuerpo(hablar(m, ANA, mTexto('Ya pagué')))).not.toMatch(D10);
  });
  it('NEGADO: «Ya pagué, quiero anular el pedido» con un QR abierto sigue igual', () => {
    const m = crear({ panel: panelConQr(450), modeloDice: modelo('Con gusto.') });
    expect(cuerpo(hablar(m, ANA, mTexto('Ya pagué, quiero anular el pedido')))).not.toMatch(D10);
  });
  it('NEGADO: sin `textos.pidaComprobante` en el dato, sigue igual (va al modelo)', () => {
    const { pidaComprobante: _p, ...resto } = (JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/scripts/datos/walisuma/config-base.json'), 'utf8')) as { textos: Record<string, unknown> }).textos;
    let n = 0;
    const m = crear({ base: { textos: JSON.stringify(resto) }, modeloDice: () => { n++; return modelo('Con gusto.'); } });
    const t = hablar(m, ANA, mTexto('Ya pagué'));
    expect(cuerpo(t)).not.toMatch(D10);
    expect(n).toBe(1);
  });
});
