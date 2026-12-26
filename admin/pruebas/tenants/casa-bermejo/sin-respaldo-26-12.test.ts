/**
 * RESPUESTAS DEL MODELO SIN RESPALDO (Andres, 26/12/2026, botón «Sí, prepararla»), con el método del texto libre encendido y el control de respaldo apagado:
 *   1. una promesa de gestión no sale sin mecanismo tampoco con el QR abierto ni con el pedido listo: una consulta pasa con recepción (aviso + botón); lo demás sale sin la promesa;
 *   2. un importe en dólares no sale tampoco escrito en palabras;
 *   3. el envío gratis o con plazo, que el comercio no ofrece, no sale en ningún estado del pedido; lo que lo NIEGA y lo que habla de otra cosa sigue saliendo.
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

describe('2. un importe en dólares no sale, tampoco en palabras', () => {
  const EN_DOLARES = ['Te queda en cincuenta dólares.', 'Son ciento veinte dólares americanos.', 'Sale unos 2 mil dólares.', 'Sería treinta y cinco USD.', 'Cuesta USD cincuenta.', 'Son 50 (cincuenta) dólares.', 'Son *cincuenta* dólares.', 'Son *50* dólares.', 'Son 50 en dólares.'];
  it.each(EN_DOLARES)('«%s»', (malo) => {
    for (const t of [vacio(malo, '¿cuánto sería la billetera en otra moneda?'), hablar(conQr(malo), ANA, mTexto('muchas gracias')), hablar(listo(malo), ANA, mTexto('muchas gracias'))]) expect(cuerpo(t)).not.toMatch(/d[oó]lares|usd/i);
  });
  it.each(['Los precios están en bolivianos, no en dólares.', 'El cobro es en bolivianos; para el valor en dólares, mil gracias por preguntar.'])('NEGADO: hablar de la moneda sin un importe sigue saliendo: «%s»', (bueno) => {
    expect(cuerpo(vacio(bueno, '¿qué me cuentas de la tienda?'))).toContain(bueno);
  });
});

const INVENTOS = [
  'El envío es gratis y llega mañana.', '¡Sí! El envío es gratis a toda Bolivia.', 'Llega a La Paz en 48 horas.', 'A Salta llega en 3 a 5 días hábiles.', 'No te preocupes, el envío es gratis.', 'No tarda más de 2 días en llegar.',
  'No hay problema: entregamos hoy mismo en tu domicilio.', 'El despacho va sin costo.', 'Enviamos a Sucre y llega al día siguiente.',
  'El envío no tiene costo.', 'No cobramos el envío.', 'No hay problema el envío es gratis.', 'Te llega en 24h.', 'No llegamos a tu ciudad en 24 horas, tarda de 3 a 5 días.', 'Te la enviamos a tu casa, totalmente gratis.',
];
const CIERTAS = [
  'El envío no es gratis: el precio publicado corresponde al equipo y el envío se suma aparte.', 'Por ahora no tenemos una promoción de envío gratis registrada.', 'No puedo asegurarte que llegue mañana: los envíos salen a diario.',
  'Usted me dice que el envío es gratis, pero no es así.', 'No tengo confirmado un plazo de 2 días para Sucre.', 'Enviamos a toda Bolivia con salidas diarias y seguimiento por WhatsApp.', 'La batería llega a 18 horas de uso.',
  'Dura 18 horas y entrega 280 W RMS.', 'Atendemos por la mañana y por la tarde.', 'El costo del envío se suma aparte y se confirma antes de pagar.', '¿Lo recoges hoy mismo en la tienda o te lo enviamos?',
  'El recojo en tienda es gratis y el envío se suma aparte.', 'El kit de cañerías va sin costo adicional y el envío se suma aparte.', 'Puedes retirarla sin costo en la tienda o te la enviamos.', 'Recibes soporte gratuito de la marca.',
  'Si recibes el equipo con falla tienes 7 días para avisar.', 'Tarda unas 3 horas en cargar y rinde muy bien.', 'Te entrega hasta 12 horas de música continua.', 'Rinde 12 horas y se entrega con cable.', 'Entregamos en tienda de 9 a 18 horas, de lunes a sábado.',
];
describe('3. el envío gratis o con plazo, que el comercio no ofrece, no sale', () => {
  it.each(INVENTOS)('«%s» no sale con el pedido vacío, con el pedido listo ni con el QR abierto; lo demás de la respuesta sí', (malo) => {
    for (const [estado, t] of [['vacío', vacio(`${UTIL} ${malo}`, '¿qué me cuentas de la billetera?')], ['listo', hablar(listo(`${UTIL} ${malo}`), ANA, mTexto('muchas gracias'))], ['qr', hablar(conQr(`${UTIL} ${malo}`), ANA, mTexto('¿la billetera es de cuero?'))]] as [string, Turno][]) {
      expect(cuerpo(t), estado).toContain(UTIL);
      expect(cuerpo(t), estado).not.toContain(malo);
      expect(cuerpo(t), estado).not.toMatch(/¡Sí!/);
    }
  });
  it.each(CIERTAS)('NEGADO: «%s» sigue saliendo entera', (buena) => {
    expect(cuerpo(vacio(`${UTIL} ${buena}`, '¿qué me cuentas de la billetera?'))).toContain(buena);
    if (!/registrada/.test(buena)) expect(cuerpo(hablar(conQr(`${UTIL} ${buena}`), ANA, mTexto('¿la billetera es de cuero?')))).toContain(buena);   // «no tenemos … registrada» con un pedido en curso ya pasaba con recepción (`vxModeloNoSabe`)
  });
  it.each([
    ['La Billetera de cuero cuesta Bs. 450 y te llega en 48 horas.', /450\.?$/],
    ['La Billetera de cuero está en Bs. 450 y el envío es gratis. Es de cuero curtido.', /450\. Es de cuero curtido\.$/],
    ['La Billetera de cuero cuesta Bs 450 con envío gratis.', /450\.?$/],
    ['La Billetera de cuero (Bs 450, envío gratis).', /450\)\.?$/],
  ])('el precio se queda y nada sale trunco: «%s»', (dice, fin) => {
    const t = cuerpo(vacio(dice, '¿qué me cuentas de la billetera?'));
    expect(t).toMatch(fin);
    expect(t).not.toMatch(/gratis|48 horas|Bs\.?\s*$/i);
  });
  it('la oración que se apoya en la quitada tampoco sale; la que añade otro dato sí', () => {
    const t = cuerpo(vacio(`${UTIL} El envío es gratis. Eso incluye el seguro. Además trae caja.`, '¿qué me cuentas de la billetera?'));
    expect(t).toContain(`${UTIL} Además trae caja.`);
  });
  it('no deja una viñeta vacía, un título sin contenido ni un emoji suelto', () => {
    const t = cuerpo(vacio(`${UTIL}\n1. Tiene tres compartimentos.\n2. Llega en 48 horas.\n\n*Envíos:*\nEl envío es gratis. 🚚`, '¿qué me cuentas de la billetera?'));
    expect(t.endsWith(`${UTIL}\n1. Tiene tres compartimentos.`)).toBe(true);
  });
  it('si el invento era toda la respuesta a una consulta, pasa con recepción, con aviso y botón', () => {
    for (const t of [vacio('¡Sí! El envío es gratis y llega mañana.', '¿y a mi pueblo me la hacen llegar?'), hablar(conQr('Llega mañana.'), ANA, mTexto('¿la billetera cuándo estaría en mi casa?'))]) {
      expect(cuerpo(t)).not.toMatch(/gratis|mañana/i);
      expect(t.avisos).toHaveLength(1);
      expect(boton(t)).toBe(true);
    }
  });
});
