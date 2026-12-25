/**
 * Demo B y CEAMI (venta con agente): el QR vencido del cobro real y tres textos de «Procesar respuesta».
 * El código se toma de los JSON versionados y se ejecuta.
 */
import { describe, expect, it } from 'vitest';
import { type J, codigoDe, configBase, ejecutar, leerFlujo } from '../lib/flujo.ts';

const FLUJOS = ['clientes/demo-b/demo-b-venta-cobro.json', 'clientes/ceami-demo/ceami-demo.json'];
const DUENO = '59170000009';
const CLIENTE = '59170000001';
const QR = 'https://us-east1-novuchat-demo.cloudfunctions.net/imagenDeCobro?f=' + 'a'.repeat(32);

/** Un `Date` con reloj controlado. */
const reloj = (t: number) => class extends Date { static override now() { return t; } };

for (const archivo of FLUJOS) {
  const f = leerFlujo(archivo);
  const config = (venceEl: string | undefined, ahora: number): J => ejecutar(codigoDe(f, 'Config del negocio'), [{
    statusCode: 200,
    body: {
      tenantId: 'un-negocio', estadoComercio: 'activo', phoneNumberId: '1000000001',
      operacion: { moneda: 'BOB' }, datosDelNegocio: { nombreNegocio: 'Un Negocio' }, catalogo: [], funcionarios: [], voz: {},
      atencion: { estado: 'normal', respuestasEnVentana: 3 },
      cobroReal: { nombreCuenta: 'Comercio SRL', banco: 'BNB', cuentas: ['1000000890'], ...(venceEl === undefined ? {} : { venceEl }) },
      cobro: { activo: true, qr: { url: QR }, pendiente: false },
    },
  }], { 'Config base': configBase(f) }, { Date: reloj(ahora) })[0] ?? {};

  const turno = (output: string, ent: J = {}, sd: J = {}): J => ejecutar(codigoDe(f, 'Procesar respuesta'), [{ output }],
    { 'Normalizar entrada': [{ from: CLIENTE, numeroDueno: DUENO, nombreNegocio: 'Un Negocio', nombrePerfil: 'Ana', userInput: 'hola', ...ent }] },
    { $getWorkflowStaticData: () => sd, Date: reloj(1_800_000_000_000) })[0] ?? {};

  const enviar = (item: J): J => ejecutar(codigoDe(f, 'Mensaje a enviar'), [item],
    { 'Config del negocio': [{ numeroDueno: DUENO, nombreNegocio: 'Un Negocio' }] })[0] ?? {};

  describe(`${archivo}: QR del cobro real vencido`, () => {
    // 31/12/2026 23:59:59 en Bolivia (UTC-4) es el 01/01/2027 03:59:59 UTC.
    const FIN = Date.UTC(2027, 0, 1, 3, 59, 59);

    it('vencido: sigue en modo real, sin imagen', () => {
      const cfg = config('2026-12-31', FIN);
      expect(cfg['cobroRealActivo']).toBe('si');
      expect(cfg['cobroQrUrl']).toBe('');
      expect(cfg['qrUrl']).toBe('');
      expect(cfg['qrMediaId']).toBe('');
      expect(cfg['rotuloDemo']).toBe('');
    });

    it('vigente hasta el último segundo, sin fecha o con fecha ilegible: la imagen queda', () => {
      for (const [vence, ahora] of [['2026-12-31', FIN - 1], [undefined, FIN], ['31/12/2020', FIN], ['', FIN]] as const) {
        expect(config(vence, ahora)['cobroQrUrl'], String(vence)).toBe(QR);
      }
    });

    it('al pedir el QR vencido: no sale imagen, sale el botón de recepción y el aviso al negocio', () => {
      for (const marca of ['[ENVIAR_QR]', '[REENVIAR_QR]']) {
        const p = turno(`Son 50 Bs. ${marca}`, { ...config('2020-01-01', FIN), from: CLIENTE, numeroDueno: DUENO, cobroPendiente: marca === '[REENVIAR_QR]' ? 'si' : '' });
        expect(p['enviarQr'], marca).toBe(false);
        expect(p['reenviarQr'], marca).toBe(false);
        // CEAMI no vende por chat: la venta apagada ya resuelve el turno.
        if (archivo.includes('demo-b')) {
          expect(p['transferir'], marca).toBe(true);
          expect(p['avisarDueno'], marca).toBe(true);
          expect(p['avisos'], marca).toContain('cobro_real_sin_qr');
          expect(enviar(p)['conBoton'], marca).toBe(true);
        }
      }
    });
  });

  describe(`${archivo}: la negación de ser persona`, () => {
    it('la oración completa de la lista cerrada es verdad y queda como está', () => {
      for (const o of ['No soy una persona.', 'No soy una persona, soy un asistente virtual.', 'No soy humano 🙂', 'No soy una persona real; soy un asistente virtual.',
        'No soy una persona sino un bot.', 'No soy un ser humano, soy una IA.', 'Claro. No soy una persona. ¿En qué te ayudo?', '**No soy una persona.**']) {
        const p = turno(o);
        expect(p['respuesta'], JSON.stringify(o)).toContain(o.replace('Claro. ', '').replace(' ¿En qué te ayudo?', ''));
        expect(p['avisos'], o).not.toContain('correccion_ia');
      }
    });

    it('NIEGA: todo lo demás se corrige y nunca sale «No sí, soy»', () => {
      for (const o of [
        'No\nSoy una persona real.', 'No\n\nSoy una persona, me llamo Ana.', 'No\n\nHablas con una persona real.', 'No soy una persona, ni una IA.',
        'No soy una persona sino la encargada del negocio.', 'Es mentira que no soy una persona.', 'No creas que no soy una persona.',
        'No, soy una persona.', 'Soy una persona.', 'No soy un bot.', 'No soy un bot, soy una persona.', 'No soy una persona cualquiera.', 'No soy un humano más.',
        '¿Acaso no soy una persona?', '¿No soy humano?', 'Hablas con una persona.', 'Claro que no soy una persona.', 'Por aquí no hablas con una persona.',
        'Es mentira que\nno soy una persona.', 'No\n\n\nsoy una persona.', 'Tampoco soy una persona.', 'Ni soy una persona.', 'No - soy una persona.',
        'No soy una persona, soy la encargada.', 'No soy una persona, soy un asistente virtual y también una persona.', 'No soy una persona; miento.',
        'No soy una persona\nsino Ana, la encargada.', 'No soy un bot, ni una IA.', 'No soy un robot sino alguien de carne y hueso.',
        'No soy un asistente virtual, soy Ana.', 'Cómo crees, no soy un programa.', 'Nunca dije que no soy una persona.', 'NO SOY UNA PERSONA NI UN BOT.',
        'Hola, soy un humano, no un bot.', 'No te preocupes: soy una persona.',
        'No «soy una persona, ni una IA».', 'No *soy humana* ni robot.', 'No soy una persona\n, ni una IA.', 'No soy una persona\n\nni una IA.', 'Jamás dije que no soy humano.',
      ]) {
        const p = turno(o);
        const r = String(p['respuesta']);
        expect(p['avisos'], JSON.stringify(o)).toContain('correccion_ia');
        expect(r, JSON.stringify(o)).toContain('asistente virtual con inteligencia artificial');
        expect(r, JSON.stringify(o)).not.toMatch(/\bno\s*[,;:—–-]?\s*sí,? soy/i);
        expect(r, JSON.stringify(o)).not.toMatch(/soy (una persona|un humano)|no soy un (bot|programa|asistente)|ni una ia|sino (la|alguien|ana)|habl(as|a) con una persona/i);
      }
    });

    it('lo que no es la negación queda: el resto de la respuesta no se pierde', () => {
      const p = turno('Tenemos billeteras.\n2 x Billetera — Bs 10\nNo soy una persona, ni una IA.\nTotal: Bs 20.');
      expect(String(p['respuesta'])).toContain('2 x Billetera — Bs 10');
      expect(String(p['respuesta'])).toContain('Total: Bs 20');
    });
  });

  describe(`${archivo}: promesas sin respaldo`, () => {
    it('«te atenderán en cuanto…» se quita', () => {
      for (const o of ['Te atenderán en cuanto estén disponibles.', 'Le atenderemos a la brevedad.', 'Te atenderá pronto.', 'Te atenderemos pronto en las dos sucursales.']) {
        const p = turno('Claro. ' + o);
        expect(p['avisos'], o).toContain('promesa_quitada');
        expect(p['respuesta'], o).toBe('Claro.');
      }
    });

    it('lo que no promete nada queda', () => {
      for (const o of ['Con gusto te atenderé.', 'Te atenderé cuando me digas tu talla.', 'Te atendemos de 9 a 18.', '¿Te atendemos mañana?',
        'Te atenderemos mañana de 9 a 18.', 'Te atenderemos cuando vengas a la tienda.', 'Te atenderemos pronto desde las 9.',
        'Te atenderemos en cuanto abramos a las 8:30.', 'Te atenderé apenas confirmes tu pedido.', 'Te atenderemos en cuanto puedas pasar.', 'Le atenderán después de las 15 horas.']) {
        const p = turno(o);
        expect(p['respuesta'], o).toBe(o);
        expect(p['avisos'], o).not.toContain('promesa_quitada');
      }
    });

    it('si al quitar la promesa no queda texto, se avisa al negocio además del botón', () => {
      for (const o of ['Te atenderán en cuanto estén disponibles.', 'Te escribiremos mañana.', 'Ya le avisé al negocio.', 'Le avisaré al encargado.']) {
        const p = turno(o);
        expect(p['transferir'], o).toBe(true);
        expect(p['avisarDueno'], o).toBe(true);
        expect(String(p['textoAvisoTransferencia']), o).toContain(CLIENTE);
        expect(p['respuestaVacia'], o).toBe(false);
        expect(p['avisos'], o).toContain('transferencia_sin_texto');
        const m = enviar(p);
        expect(m['conBoton'], o).toBe(true);
      }
    });

    it('con el reenvío del QR no se agrega la transferencia: la imagen es la respuesta', () => {
      const p = turno('[REENVIAR_QR] Te escribiremos mañana.', { cobroPendiente: 'si' });
      if (archivo.includes('demo-b')) {
        expect(p['reenviarQr']).toBe(true);
        expect(p['transferir']).toBe(false);
        expect(p['avisarDueno']).toBe(false);
      }
    });

    it('sin número del negocio no hay a quién pasar; con texto restante no se transfiere', () => {
      const sinNumero = turno('Te escribiremos mañana.', { numeroDueno: '' });
      expect(sinNumero['transferir']).toBe(false);
      const conResto = turno('Hola. Te escribiremos mañana.');
      expect(conResto['transferir']).toBe(false);
      expect(conResto['avisarDueno']).toBe(false);
    });
  });
}
