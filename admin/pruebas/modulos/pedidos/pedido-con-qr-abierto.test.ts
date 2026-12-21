/**
 * Pedido con QR abierto (`Flujos/src/modulos/pedidos/pedido-con-qr-abierto.js`, prefijo `qa`): pieza común y pura.
 * `qaPideVaciar` se compara contra la regla original de vaciar (copiada aquí a propósito) con una tabla amplia.
 * Pruebas NEGADAS: «cancelar», «ya no quiero nada más» con el QR, pronombre sin QR. Datos inventados.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type Qa = {
  qaPideVaciar: (n: string, nombres: string[], qr: boolean) => '' | 'pedido' | 'forzar';
  qaTextoVaciado: (nombres: string[], usted: boolean) => string;
  qaTextoReemplazo: (nombres: string[], usted: boolean) => string;
  qaHablaDelPago: (n: string) => boolean;
  qaPagoYAnula: (n: string) => boolean;
  qaAnulaConQr: (n: string, nombres: string[]) => boolean;
};
const qa = cargarFuente<Qa>(['Flujos/src/modulos/pedidos/pedido-con-qr-abierto.js'],
  ['qaPideVaciar', 'qaTextoVaciado', 'qaTextoReemplazo', 'qaHablaDelPago', 'qaPagoYAnula', 'qaAnulaConQr']);

// Regla ORIGINAL (bm-venta.js, `piezaDelCarrito` y `ordenVaciar`), tal cual.
function original(tOrden: string, nombres: string[]): boolean {
  const piezaDelCarrito = nombres.some((nom) => nom.split(' ').some((w) => w.length >= 4 && new RegExp('\\b' + w + '\\b').test(tOrden)));
  return /\b(quita\w*|elimin\w*|borr\w*|vaci\w*|anul\w*)\s+(todo|todos|el pedido|mi pedido|la compra|mi compra)\b/.test(tOrden) || /\b(cancela|cancelar|saca|sacar)\s+todo\b/.test(tOrden)
    || /\bya no quiero (nada|ninguno|ninguna)\b/.test(tOrden) || /\bempez\w* (de nuevo|otra vez)\b|\bdesde cero\b/.test(tOrden)
    || (piezaDelCarrito && (/\b(quita\w*|saca\w*|elimin\w*|borr\w*)\b/.test(tOrden) || (/\bya no quiero (la|el|los|las|esa|ese|esas|esos)\b/.test(tOrden) && !/\b(envio|entrega|domicilio|recojo|retiro|delivery)\b/.test(tOrden))));
}
const NOMBRES = ['televisor zeta 50', 'parlante bluetooth'];
const FRASES = [
  'quita todo', 'quitame todo', 'elimina todos', 'borra el pedido', 'vacia mi pedido', 'anula mi pedido', 'anula el pedido', 'anulen la compra',
  'cancela todo', 'cancelar todo', 'saca todo', 'sacar todo', 'ya no quiero nada', 'ya no quiero ninguno', 'ya no quiero ninguna',
  'empecemos de nuevo', 'empezar otra vez', 'desde cero', 'quita el televisor', 'saca el parlante', 'elimina el bluetooth', 'borra el zeta',
  'ya no quiero el televisor', 'ya no quiero la zeta', 'ya no quiero el pedido', 'ya no quiero la entrega', 'ya no quiero el envio',
  'ya no quiero el televisor con envio', 'quita el cargador', 'saca eso', 'cancelar el pedido', 'cancelar mi pedido', 'cancelar', 'ya no quiero nada mas',
  'hola', 'cuanto cuesta el televisor', 'quiero otro parlante', 'ya no lo quiero', 'ya no la quiero', 'ya no los quiero', 'ya no las quiero',
  'no lo quiero ya', 'no lo quiero mas', 'no los quiero mas', 'quita uno', 'quitame el televisor', 'ya no quiero esa', 'ya no quiero ese parlante',
  'dejalo, ya no quiero el recojo', 'ya pague', 'como pago', 'quiero quitar el zeta', 'eliminar todo', 'borrar todos', 'vaciar la compra', 'anular mi compra',
];

describe('qaPideVaciar frente a la regla original', () => {
  for (const nombres of [NOMBRES, [], ['zeta']]) {
    for (const f of FRASES) {
      it(`${JSON.stringify(nombres)} · «${f}»`, () => {
        const antes = original(f, nombres);
        for (const qr of [false, true]) {
          const r = qa.qaPideVaciar(f, nombres, qr);
          if (antes) expect(['pedido', 'forzar']).toContain(r);
          else if (r !== '') {
            // Solo las frases nuevas de «forzar» pasan de falso a algo.
            expect(r).toBe('forzar');
            expect(/\banul\w* (?:el|mi) pedido\b|\bya no quiero (?:el|mi) pedido\b|\bya no (?:lo|la|los|las) quiero\b|\bno (?:lo|la|los|las) quiero (?:ya|mas)\b/.test(f)).toBe(true);
          }
        }
        // Sin QR y sin frases «forzar» propias, la respuesta es exactamente la original.
        const sinForzar = !/\banul\w* (?:el|mi) pedido\b|\bya no quiero (?:el|mi) pedido\b/.test(f);
        if (sinForzar) expect(qa.qaPideVaciar(f, nombres, false) !== '').toBe(antes);
      });
    }
  }
});

describe('qaPideVaciar: forzar', () => {
  it('con el QR abierto, el pronombre anula el pedido entero', () => {
    for (const f of ['ya no lo quiero', 'ya no la quiero', 'ya no los quiero', 'ya no las quiero', 'no lo quiero ya', 'no las quiero mas']) {
      expect(qa.qaPideVaciar(f, NOMBRES, true), f).toBe('forzar');
    }
  });
  it('negada: sin QR el pronombre no fuerza (responde quizá a una oferta)', () => {
    for (const f of ['ya no lo quiero', 'ya no las quiero', 'no lo quiero mas']) expect(qa.qaPideVaciar(f, NOMBRES, false), f).toBe('');
  });
  it('negada: qrAbierto distinto de true no cuenta', () => {
    expect(qa.qaPideVaciar('ya no lo quiero', NOMBRES, undefined as unknown as boolean)).toBe('');
  });
  it('«anular el pedido» y «ya no quiero el pedido» fuerzan con o sin QR', () => {
    for (const qr of [false, true]) {
      expect(qa.qaPideVaciar('anula mi pedido', NOMBRES, qr)).toBe('forzar');
      expect(qa.qaPideVaciar('ya no quiero el pedido', [], qr)).toBe('forzar');
    }
  });
  it('negada: «cancelar» y «ya no quiero nada más» no fuerzan', () => {
    for (const f of ['cancelar el pedido', 'cancelar', 'ya no quiero nada mas']) expect(qa.qaPideVaciar(f, NOMBRES, true) === 'forzar', f).toBe(false);
    expect(qa.qaPideVaciar('cancelar el pedido', NOMBRES, true)).toBe('');
  });
  it('entradas inválidas no rompen', () => {
    expect(qa.qaPideVaciar(undefined as unknown as string, undefined as unknown as string[], true)).toBe('');
  });
});

describe('textos', () => {
  const PAGO = /acreditad|verificad[oa] (el|tu|su) pago|recibimos (tu|su) pago/i;
  it('vaciado en tuteo y en usted', () => {
    expect(qa.qaTextoVaciado(['Televisor', 'Parlante'], false)).toBe('Quité Televisor, Parlante de tu pedido.');
    expect(qa.qaTextoVaciado(['Televisor'], true)).toBe('Quité Televisor de su pedido.');
    expect(qa.qaTextoVaciado([], false)).toBe('Quité todo de tu pedido.');
  });
  it('reemplazo en tuteo y en usted, con y sin nombres', () => {
    expect(qa.qaTextoReemplazo(['Televisor', 'Parlante'], false)).toBe('Reemplacé tu pedido anterior (Televisor, Parlante) por el de este mensaje.');
    expect(qa.qaTextoReemplazo(['Televisor'], true)).toBe('Reemplacé su pedido anterior (Televisor) por el de este mensaje.');
    expect(qa.qaTextoReemplazo([], false)).toBe('Reemplacé tu pedido anterior por el de este mensaje.');
  });
  it('negada: ningún texto afirma un pago', () => {
    for (const u of [false, true]) {
      expect(PAGO.test(qa.qaTextoVaciado(['A'], u))).toBe(false);
      expect(PAGO.test(qa.qaTextoReemplazo(['A'], u))).toBe(false);
    }
  });
});

describe('qaHablaDelPago', () => {
  it('reconoce pago, QR, comprobante, transferencia, depósito, cancelar y abonar', () => {
    for (const f of ['como pago', 'ya pague', 'mando el comprobante', 'el qr no abre', 'hice la transferencia', 'deposite ahora', 'cancelar el pedido', 'abono hoy']) {
      expect(qa.qaHablaDelPago(f), f).toBe(true);
    }
  });
  it('negada: una pregunta de envíos no habla del pago', () => {
    for (const f of ['hacen envios a santa cruz', 'hola', '']) expect(qa.qaHablaDelPago(f), f).toBe(false);
    expect(qa.qaHablaDelPago(undefined as unknown as string)).toBe(false);
  });
});

describe('qaPideVaciar: lo que NO se fuerza (revisión del 15/12/2026)', () => {
  it('negada: una negación, un «¿puedo anular…?» o un cambio de variante no vacían a la fuerza', () => {
    for (const f of ['no anules mi pedido', 'por favor no me anules el pedido', 'puedo anular mi pedido despues', 'como anulo el pedido',
      'ya no la quiero en rojo la quiero en negro', 'ya no lo quiero mejor dame el otro', 'ya no lo quiero con envio', 'ya no quiero el pedido quiero otro']) {
      expect(qa.qaPideVaciar(f, NOMBRES, true), f).not.toBe('forzar');
    }
  });
  it('sí se fuerza con el QR abierto: la frase sola, con cortesía, con motivo o como confirmación', () => {
    for (const f of ['ya no lo quiero', 'ya no lo quiero gracias', 'disculpa ya no lo quiero', 'ya no los quiero me arrepenti', 'si anula mi pedido', 'quiero anular mi pedido', 'no lo quiero mas']) {
      expect(qa.qaPideVaciar(f, NOMBRES, true), f).toBe('forzar');
    }
  });
});

describe('qaPagoYAnula: ya pagó y pide anular o que le devuelvan', () => {
  it('lo reconoce', () => {
    for (const f of ['ya pague pero ya no lo quiero', 'ya pague anula mi pedido', 'ya transferi ya no la quiero', 'hice el deposito anulen el pedido', 'ya no lo quiero devuelvanme mi dinero', 'quiero un reembolso', 'pague y me arrepenti']) expect(qa.qaPagoYAnula(f), f).toBe(true);
  });
  it('negada: pagar sin anular, anular sin haber pagado, devolver un producto', () => {
    for (const f of ['ya pague', 'ya hice la transferencia', 'anula mi pedido', 'ya no lo quiero', 'todavia no pague anula mi pedido', 'no he pagado ya no lo quiero', 'se puede devolver el televisor', 'ya cancele', 'como pago', '']) expect(qa.qaPagoYAnula(f), f).toBe(false);
    expect(qa.qaPagoYAnula(undefined as unknown as string)).toBe(false);
  });
});

describe('compuerta y seguridad del 15/12/2026', () => {
  const DOS = ['billetera de cuero', 'llavero de llama'];
  it('negada: nombrar UNA pieza de varias, o pedir otra cosa, no vacía el pedido entero a la fuerza', () => {
    for (const f of ['el llavero ya no lo quiero', 'los llaveros ya no los quiero', 'anula el pedido del llavero solo quiero la billetera', 'anula mi pedido y hazme uno con 2 billeteras', 'ya no lo quiero prefiero el parlante']) expect(qa.qaPideVaciar(f, DOS, true), f).not.toBe('forzar');
    expect(qa.qaPideVaciar('el llavero ya no lo quiero', ['llavero de llama'], true)).toBe('forzar');
  });
  it('con señales de un pago, anular lo ve una persona y nada se vacía por código', () => {
    for (const f of ['ya cancele anula mi pedido', 'ya pagamos anulen el pedido', 'ya realice el pago anula mi pedido', 'ya te mande el comprobante anula mi pedido', 'mi esposo ya pago anula mi pedido', 'ya esta pagado ya no lo quiero', 'ya pague quita todo']) {
      expect(qa.qaPagoYAnula(f), f).toBe(true);
      expect(qa.qaPideVaciar(f, DOS, true), f).toBe('');
    }
  });
  it('negada: sin pago de por medio', () => {
    for (const f of ['todavia no pague anula mi pedido', 'no he pagado nada anula el pedido', 'como pago ya no quiero el llavero', 'cancele mi pedido', 'cancelo con qr', 'anula mi pedido']) expect(qa.qaPagoYAnula(f), f).toBe(false);
  });
});

describe('qaAnulaConQr: con el QR abierto, anular el pedido entero', () => {
  const DOS = ['billetera de cuero', 'llavero de llama'];
  it('lo reconoce sin mirar si dijo que pagó', () => {
    for (const f of ['anula mi pedido', 'ya no lo quiero', 'ya yapee anula mi pedido', 'qr ya hecho ya no lo quiero', 'quita todo', 'anulen', 'ya no los queremos']) expect(qa.qaAnulaConQr(f, DOS), f).toBe(true);
    expect(qa.qaAnulaConQr('ya no quiero el llavero', ['llavero de llama'])).toBe(true);
  });
  it('negada: quitar una de varias, no anular, pagar («cancelar»), nada más', () => {
    for (const f of ['el llavero ya no lo quiero', 'quita la billetera', 'no anules mi pedido', 'ya no quiero nada mas gracias', 'quiero cancelar el pedido', 'como pago', 'ya pague', '']) expect(qa.qaAnulaConQr(f, DOS), f).toBe(false);
  });
});

describe('«ya no quiero nada» fuerza el vaciado (19/12/2026, variante de prueba en vivo: el modelo repetía las líneas)', () => {
  it('afirmada: «ya no quiero nada», «ya no quiero ninguno», «no, ya no quiero nada por ahora» fuerzan, con o sin QR', () => {
    for (const f of ['ya no quiero nada', 'ya no quiero ninguno', 'no ya no quiero nada por ahora']) for (const qr of [true, false]) expect(qa.qaPideVaciar(f, NOMBRES, qr), f).toBe('forzar');
  });
  it('negada: «ya no quiero nada más» (terminar) y un cambio («ya no quiero nada de eso, mejor otro») no fuerzan', () => {
    for (const f of ['ya no quiero nada mas', 'ya no quiero nada mas gracias', 'ya no quiero nada de eso mejor otro']) expect(qa.qaPideVaciar(f, NOMBRES, false), f).not.toBe('forzar');
  });
});
