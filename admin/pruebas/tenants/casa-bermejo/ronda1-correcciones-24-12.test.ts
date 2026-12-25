/** Ronda 1 de correcciones (revisión de código y seguridad, 24/12/2026). Teléfonos ficticios. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, conPedidoListo, crear, hablar, mTexto, mToque, modelo, panelConQr, sembrarEntrega, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
const fichaDe = (m: Mund, tel = ANA): { carrito?: unknown[]; qrCarrito?: unknown[] } => (m.sd['casabermejo'] as Record<string, never>)?.[tel] ?? {};
const carrito = (m: Mund, tel = ANA): number => (fichaDe(m, tel).carrito ?? []).length;
const libre = { base: { textoLibreParaTodos: 'true' } };
const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const AR = { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) };
const conQr = (extra: Opciones = {}): Mund => {
  const m = conPedidoListo({ ...libre, ...extra });
  expect(hablar(m, ANA, mTexto('quiero pagar')).mensajes.map((x) => x.tipo)).toContain('image');
  m.dobles['Traer configuración'] = () => panelConQr(450);   // el servidor ya ve el cobro pendiente
  return m;
};
const anotadoAr = (): Mund => {
  const m = crear({ ...libre, ...AR, modeloDice: (() => modelo('Anotado.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] })) as Opciones['modeloDice'] });
  sembrarEntrega(m, ARGENTINO, { modo: 'Retiro en tienda', nombre: 'Ana Pérez', documento: '30123456', celular: ['11', '5555', '0101'].join('') });
  hablar(m, ARGENTINO, mTexto('quiero una billetera'));
  expect(textos(hablar(m, ARGENTINO, mTexto('quiero pagar')))[0]).toContain('Anoté tu pedido');
  return m;
};
const anuloAlgo = (x: string): boolean => /Quité|anulé|queda anulad|la anulación/i.test(x);

describe('B1: «cancela el pedido» no vacía por código', () => {
  const CONSERVAN = ['¿Cuándo se cancela el pedido?', '¿Se cancela el pedido al recoger?', 'mi esposo cancela el pedido', '¿quién cancela el pedido?', 'Ya no quiero cancelar el pedido', 'ya no quiero cancelar', '¿Cancela el pedido?', 'cancela el pedido mi hermano'];
  for (const texto of CONSERVAN) {
    it(`NEGADA sin QR: «${texto}»`, () => {
      const m = conPedidoListo({ ...libre });
      const t = hablar(m, ANA, mTexto(texto));
      expect(carrito(m)).toBe(1);
      expect(textos(t).join('\n')).not.toSatisfy(anuloAlgo);
    });
    it(`NEGADA con QR: «${texto}»`, () => {
      const m = conQr();
      const t = hablar(m, ANA, mTexto(texto));
      expect(carrito(m)).toBe(1);
      expect((fichaDe(m).qrCarrito ?? []).length).toBe(1);
      expect(textos(t).join('\n')).not.toSatisfy(anuloAlgo);
    });
  }
  for (const texto of ['cancela mi pedido', 'Por favor cancela el pedido', 'Hola, cancelen mi compra']) {
    it(`DUDA: «${texto}» pregunta con los dos botones y no vacía (ronda 3)`, () => {
      const m = conPedidoListo({ ...libre });
      expect(textos(hablar(m, ANA, mTexto(texto))).join('\n')).toContain('¿Quieres anular tu pedido o pagarlo?');
      expect(carrito(m)).toBe(1);
    });
  }
  for (const texto of ['ya no quiero cancelar', 'Ya no quiero cancelar el pedido']) {
    it(`«${texto}» pregunta con los dos botones (no deja que el modelo diga «anulado»)`, () => {
      const m = conPedidoListo({ ...libre });
      expect(textos(hablar(m, ANA, mTexto(texto)))[0]).toContain('¿Quieres anular tu pedido o pagarlo?');
      expect(carrito(m)).toBe(1);
    });
  }
  it('«Quiero cancelar mi compra» recibe los dos botones', () => {
    const m = conPedidoListo({ ...libre });
    expect(textos(hablar(m, ANA, mTexto('Quiero cancelar mi compra')))[0]).toContain('¿Quieres anular tu pedido o pagarlo?');
    expect(carrito(m)).toBe(1);
  });
});

describe('B2: AR con el pedido anotado, una despedida no avisa una anulación', () => {
  for (const texto of ['Ya no quiero nada más, gracias', 'Ya no quiero cancelar', '¿Cuándo se cancela el pedido?']) {
    it(`NEGADA: «${texto}»`, () => {
      const t = hablar(anotadoAr(), ARGENTINO, mTexto(texto));
      expect(textos(t).join('\n')).not.toContain('la anulación la confirma recepción');
    });
  }
});

describe('B3: la condición de pago no abre una afirmación', () => {
  const pieza = (n: string): string => readFileSync(join(__dirname, '../../../../Flujos/src/modulos/venta-digital', n), 'utf8');
  const red = compileFunction(`${pieza('cobro.js')}\n${pieza('texto-libre-del-modelo.js')}\nreturn vxAfirmaPagoRecibido;`)() as (t: string) => boolean;
  for (const t of ['Ya enviamos con el pago total confirmado de tu pedido antes del despacho.',
    'Hoy despachamos con el pago total confirmado de tu pedido por transferencia antes del despacho, tal como hiciste.',
    'Con el pago total confirmado de tu compra antes del despacho, queda todo en orden.',
    'Con el pago total confirmado de tu pedido antes del despacho.',
    'Ya enviamos con el pago total confirmado antes del despacho.',
    'Listo, trabajamos con pago total confirmado antes del despacho.',
    'Tu pago total ya se confirmó.']) it(`cae: ${t}`, () => expect(red(t)).toBe(true));
  const prompt = (JSON.parse(readFileSync(join(__dirname, '../../../scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as Record<string, unknown>);
  const frases = JSON.stringify(prompt).match(/Trabajamos en pesos argentinos, únicamente[^.»]*\.|trabajamos con QR en bolivianos, únicamente[^.»]*\./gi) ?? [];
  it('la frase del prompt sigue saliendo', () => {
    expect(frases.length).toBeGreaterThan(0);
    for (const f of frases) expect(red(f), f).toBe(false);
  });
});

describe('B4: dos consultas con una pieza nombrada no quedan sin respuesta', () => {
  const PREGUNTAS = ['¿La billetera incluye el envío y qué garantía tiene?', '¿Qué garantía tiene la billetera y hacen envíos?'];
  for (const [mercado, tel] of [['BO', ANA], ['AR', ARGENTINO]] as const) {
    const otro = mercado === 'AR' ? AR : {};
    for (const q of PREGUNTAS) {
      it(`${mercado}: «${q}» con línea del modelo conserva el dato del comercio`, () => {
        const m = crear({ ...libre, ...otro, conPasoDePedido: true, modeloDice: modelo('Con gusto.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }) });
        expect(textos(hablar(m, tel, mTexto(q))).join('\n')).toMatch(/env[ií]|garant|importador/i);
      });
    }
    it(`${mercado}: con el texto del modelo vacío, sale el dato del comercio`, () => {
      const m = crear({ ...libre, ...otro, modeloDice: modelo('') });
      expect(textos(hablar(m, tel, mTexto('¿Hacen envíos, tienen garantía?'))).join('\n')).toMatch(/enviamos|garant|importador/i);
    });
    it(`${mercado}: si el modelo contesta las dos, no se pega el dato`, () => {
      const dice = 'Sí, hacemos envíos a todo el país. Los equipos tienen garantía oficial.';
      const x = textos(hablar(crear({ ...libre, ...otro, modeloDice: modelo(dice) }), tel, mTexto('¿Hacen envíos, tienen garantía?'))).join('\n');
      expect(x).toContain('garantía oficial');
      expect(x.match(/env[ií]os/gi) ?? []).toHaveLength(1);
    });
  }
});

describe('B5: con señal de pago no se anula ni se cierra el QR', () => {
  for (const texto of ['cancela mi pedido, te mandé la plata', 'ya no quiero ese pedido, ya les giré', 'cancela mi compra, ya hice el giro', 'anula mi pedido, te mandé la plata']) {
    for (const [nombre, hacer] of [['sin QR', () => conPedidoListo({ ...libre })], ['con QR', () => conQr()]] as const) {
      it(`${nombre}: «${texto}» pasa con recepción`, () => {
        const m = hacer();
        const t = hablar(m, ANA, mTexto(texto));
        expect(carrito(m)).toBe(1);
        if (nombre === 'con QR') expect((fichaDe(m).qrCarrito ?? []).length).toBe(1);
        expect(t.avisos).toHaveLength(1);
        expect(textos(t).join('\n')).not.toSatisfy(anuloAlgo);
      });
    }
  }
  for (const texto of ['¿cuánta plata es?', '¿cuánto dinero es en total?']) {
    it(`NEGADA: «${texto}» no es un pago hecho`, () => {
      expect(hablar(conPedidoListo({ ...libre }), ANA, mTexto(texto)).avisos).toHaveLength(0);
    });
  }
});

describe('I1: la respuesta con el pendiente no niega un destino', () => {
  const resumen = (dice: string): string => {
    const m = conPedidoListo({ ...libre, modeloDice: ((ll: unknown) => (JSON.stringify(ll).includes('SUCRE_AQUI') ? modelo(dice) : modelo('Anotado.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }))) as Opciones['modeloDice'] });
    return textos(hablar(m, ANA, mTexto('¿envían a Sucre? SUCRE_AQUI'))).join('\n');
  };
  for (const no of ['Sucre está fuera de nuestra zona de envío.', 'No tenemos cobertura de envío a Sucre.', 'Por ahora no enviamos a Sucre.']) {
    it(`quita «${no}» y conserva lo demás`, () => {
      const x = resumen(`La garantía es de 6 meses. ${no}`);
      expect(x).not.toContain(no);
    });
    it(`solo «${no}»: sale el resumen`, () => expect(resumen(no)).not.toContain(no));
  }
});

describe('baratos: el botón viejo no vacía un pedido nuevo; el servidor caído no da por anulado', () => {
  it('«Anular pedido» de un pedido anterior vuelve a preguntar', () => {
    const m = conPedidoListo({ ...libre });
    hablar(m, ANA, mToque('anular:si:viejo', 'Anular pedido'));
    expect(carrito(m)).toBe(1);
  });
  for (const t of ['ok', 'está bien', 'correcto', 'de acuerdo', 'adelante', '¿mis datos están bien?']) {
    it(`«${t}» muestra el resumen entero`, () => {
      let listo = false;
      const m = conPedidoListo({ ...libre, modeloDice: (() => (listo ? modelo('Con gusto.') : modelo('Buena elección.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }))) as Opciones['modeloDice'] });
      listo = true;
      const x = textos(hablar(m, ANA, mTexto(t)))[0]!;
      expect(x).not.toContain('Pedido pendiente de confirmar');
    });
  }
  it('control: «gracias» sí recibe la línea del pendiente', () => {
    let listo = false;
    const m = conPedidoListo({ ...libre, modeloDice: (() => (listo ? modelo('Con gusto.') : modelo('Buena elección.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }))) as Opciones['modeloDice'] });
    listo = true;
    expect(textos(hablar(m, ANA, mTexto('gracias')))[0]).toContain('Pedido pendiente de confirmar');
  });
  it('con el QR abierto y el servidor caído, anular no dice que anuló', () => {
    const m = conQr();
    m.dobles['Avisar al servidor'] = () => ({ statusCode: 503, body: {} });
    const t = hablar(m, ANA, mTexto('anula mi pedido'));
    expect(textos(t).join('\n')).toContain('no pude cerrar el cobro');
    expect(textos(t).join('\n')).not.toMatch(/anulé/);
    expect(carrito(m)).toBe(1);
  });
});
