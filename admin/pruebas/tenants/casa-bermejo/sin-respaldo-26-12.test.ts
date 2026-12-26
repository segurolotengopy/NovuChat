/**
 * RESPUESTAS DEL MODELO SIN RESPALDO (Andres, 26/12/2026, botón «Sí, prepararla»), con el método del texto libre encendido y el control de respaldo apagado:
 *   1. una promesa de gestión no sale sin mecanismo tampoco con el QR abierto ni con el pedido listo: una consulta pasa con recepción (aviso + botón); lo demás sale sin la promesa;
 *   2. un importe en dólares no sale tampoco escrito en palabras;
 * Mensajes por conversación al cliente: 0 agregados. Datos ficticios.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, crear, ENTREGA, hablar, modelo, modeloSano, mTexto, mToque, panelConQr, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
const LINEA = [{ id: 'billetera-cuero', cantidad: 1 }];
const LIBRE = { textoLibreParaTodos: 'true' };
const UTIL = 'Es de cuero curtido y tiene tres compartimentos.';
const cuerpo = (t: Turno): string => textos(t).join('\n');
const boton = (t: Turno): boolean => /wa\.me|cta_url/.test(JSON.stringify(t.mensajes));
const ficha = (m: Mund): J => (m.sd['casabermejo'] as Record<string, J>)[ANA] as J;

const vacio = (dice: string, pregunta: string): Turno => hablar(crear({ base: LIBRE, modeloDice: modelo(dice) }), ANA, mTexto(pregunta));
/** El pedido completo, con «Confirmar pedido» a la vista. */
function listo(dice: string): Mund {
  const m = crear({ base: LIBRE, modeloDice: modelo(dice, { lineas: LINEA }), entregaPrevia: ENTREGA });
  ficha(m)['carrito'] = [{ id: 'billetera-cuero', cantidad: 1, detalle: '' }];
  return m;
}
/** El pedido confirmado de verdad, con su QR abierto; desde ahí el modelo dice `dice`. */
function conQr(dice: string): Mund {
  const sano = modeloSano((t) => ({ nombre: t }));
  let abierto = false;
  const m = crear({ base: LIBRE, modeloDice: ((ll: never) => (abierto ? modelo(dice, { lineas: LINEA }) : sano(ll))) as Opciones['modeloDice'] });
  hablar(m, ANA, mTexto('quiero una billetera'));
  hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
  const resumen = hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
  const id = /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(JSON.stringify(resumen.mensajes))?.[1] ?? '';
  expect(hablar(m, ANA, mToque(id, 'Confirmar pedido')).mensajes.some((x) => x.tipo === 'image')).toBe(true);
  abierto = true;
  m.dobles['Traer configuración'] = () => panelConQr(450);
  return m;
}

const PROMESAS = ['Mañana te escribo con el dato.', 'Lo consulto con el equipo y te aviso.', 'Déjame averiguarlo y te respondo en un rato.'];

describe('1. una promesa sin mecanismo no sale', () => {
  for (const promesa of PROMESAS) {
    it(`QR abierto y una consulta: «${promesa}» pasa con recepción, con aviso y botón; el pedido y el QR quedan`, () => {
      const m = conQr(`${UTIL} ${promesa}`);
      const qr = ficha(m)['qrHastaMs'];
      const t = hablar(m, ANA, mTexto('¿la billetera es de cuero legítimo?'));
      expect(t.avisos).toHaveLength(1);
      expect(boton(t)).toBe(true);
      expect(t.mensajes).toHaveLength(1);
      expect(ficha(m)['carrito']).toHaveLength(1);
      expect(ficha(m)['qrHastaMs']).toBe(qr);
    });
    it(`QR abierto y «gracias»: sale lo útil sin «${promesa}», y no se molesta a recepción`, () => {
      const t = hablar(conQr(`${UTIL} ${promesa}`), ANA, mTexto('muchas gracias'));
      expect(cuerpo(t)).toContain(UTIL);
      expect(cuerpo(t)).not.toContain(promesa);
      expect(t.avisos).toHaveLength(0);
    });
    it(`pedido listo y «gracias»: sale lo útil sin «${promesa}», sin aviso`, () => {
      const t = hablar(listo(`${UTIL} ${promesa}`), ANA, mTexto('muchas gracias'));
      expect(cuerpo(t)).toContain(UTIL);
      expect(cuerpo(t)).not.toContain(promesa);
      expect(t.avisos).toHaveLength(0);
    });
    it(`si «${promesa}» era todo el mensaje, sale el texto del código, nunca vacío`, () => {
      for (const m of [conQr(promesa), listo(promesa)]) {
        const t = hablar(m, ANA, mTexto('muchas gracias'));
        expect(t.mensajes.length).toBeGreaterThan(0);
        expect(cuerpo(t).trim()).not.toBe('');
        expect(cuerpo(t)).not.toContain(promesa);
      }
    });
  }
  it.each(['¿cómo pago?', 'ya pagué', '¿les llegó el comprobante?'])('NEGADO: con el QR abierto, «%s» sigue sin aviso a recepción y sin la promesa', (dice) => {
    const t = hablar(conQr(PROMESAS[0]!), ANA, mTexto(dice));
    expect(t.avisos).toHaveLength(0);
    expect(cuerpo(t)).not.toContain(PROMESAS[0]);
  });
  it('NEGADO: una respuesta sin promesa sale entera en los dos estados', () => {
    for (const m of [conQr(UTIL), listo(UTIL)]) { const t = hablar(m, ANA, mTexto('¿la billetera es de cuero legítimo?')); expect(cuerpo(t)).toContain(UTIL); expect(t.avisos).toHaveLength(0); }
  });
});

it('NEGADO: con el método libre apagado, el pedido listo responde como siempre', () => {
  const m = crear({ telefonosDePrueba: '59100000099', base: { textoLibreParaTodos: 'false' }, modeloDice: modelo('Coordinamos la entrega directa en Bermejo.', { lineas: LINEA }), entregaPrevia: ENTREGA });
  ficha(m)['carrito'] = [{ id: 'billetera-cuero', cantidad: 1, detalle: '' }];
  expect(cuerpo(hablar(m, ANA, mTexto('muchas gracias')))).toContain('Coordinamos la entrega directa en Bermejo.');
});

it.each([
  ['ok ahora pago', '¡Genial! Cuando hagas el pago, mándame el comprobante y lo verificamos con recepción antes del despacho.'],
  ['muchas gracias', '¡Con gusto! Cuando pagues, envíame la foto del comprobante por aquí y lo revisamos.'],
  ['muchas gracias', 'A ti. Luego me envías la foto del comprobante.'],
])('QR abierto y «%s»: la indicación de enviar el comprobante no se pierde («%s»)', (dice, modeloDijo) => {
  const t = hablar(conQr(modeloDijo), ANA, mTexto(dice));
  expect(cuerpo(t)).toMatch(/comprobante/i);
  expect(t.mensajes).toHaveLength(1);
  expect(t.avisos).toHaveLength(0);
});
it('la promesa se quita entera y el precio no sale trunco', () => {
  const t = cuerpo(hablar(conQr('La Billetera de cuero cuesta Bs. 450 y es de cuero. Mañana te escribo con el dato.'), ANA, mTexto('muchas gracias')));
  expect(t).toMatch(/Bs\.? 450 y es de cuero\./);
  expect(t).not.toMatch(/te escribo/);
});

describe('2. un importe en dólares no sale, tampoco en palabras', () => {
  const EN_DOLARES = ['Te queda en cincuenta dólares.', 'Son ciento veinte dólares americanos.', 'Sale unos 2 mil dólares.', 'Sería treinta y cinco USD.', 'Cuesta USD cincuenta.', 'Son 50 (cincuenta) dólares.', 'Son *cincuenta* dólares.', 'Son *50* dólares.', 'Son 50 en dólares.', '*Precio*USD 50', 'Son 50 USD*aprox*', 'Son 50 dólares_aprox_', 'No cobramos ni un dólar: 50 es el total.'];
  it.each(EN_DOLARES)('«%s»', (malo) => {
    for (const t of [vacio(malo, '¿cuánto sería la billetera en otra moneda?'), hablar(conQr(malo), ANA, mTexto('muchas gracias')), hablar(listo(malo), ANA, mTexto('muchas gracias'))]) expect(cuerpo(t)).not.toMatch(/d[oó]lares|usd/i);
  });
  it.each(['Los precios están en bolivianos, no en dólares.', 'El cobro es en bolivianos; para el valor en dólares, mil gracias por preguntar.', 'La Billetera de cuero cuesta Bs 450.\n\nEn dólares no manejamos precios; cobramos en bolivianos.', 'No manejamos ni un dólar: todo es en bolivianos.'])('NEGADO: hablar de la moneda sin un importe sigue saliendo: «%s»', (bueno) => {
    expect(cuerpo(vacio(bueno, '¿qué me cuentas de la tienda?'))).toContain(bueno);
  });
});
