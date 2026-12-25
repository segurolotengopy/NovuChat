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
    it('«No soy una persona» es verdad y queda como está', () => {
      for (const o of ['No soy una persona.', 'No soy una persona, soy un asistente virtual.', 'No soy humano 🙂',
        'No soy una persona real; soy un asistente virtual.', 'Claro que no soy una persona.', 'Por aquí no hablas con una persona.']) {
        const p = turno(o);
        expect(p['respuesta'], o).toBe(o);
        expect(p['avisos'], o).not.toContain('correccion_ia');
      }
    });

    it('NIEGA: afirmar ser persona o negar ser asistente se sigue corrigiendo', () => {
      for (const o of ['No, soy una persona.', 'Soy una persona.', 'No soy un bot.', 'No soy un bot, soy una persona.',
        'No soy una persona cualquiera.', 'No soy un humano más.', '¿Acaso no soy una persona?', 'Hablas con una persona.']) {
        const p = turno(o);
        expect(p['avisos'], o).toContain('correccion_ia');
        expect(String(p['respuesta']), o).toContain('asistente virtual con inteligencia artificial');
        expect(String(p['respuesta']), o).not.toMatch(/(?<!no )soy una persona|no soy un bot/i);
      }
    });
  });

  describe(`${archivo}: promesas sin respaldo`, () => {
    it('«te atenderán en cuanto…» se quita', () => {
      for (const o of ['Te atenderán en cuanto estén disponibles.', 'Le atenderemos a la brevedad.', 'Te atenderá pronto.']) {
        const p = turno('Claro. ' + o);
        expect(p['avisos'], o).toContain('promesa_quitada');
        expect(p['respuesta'], o).toBe('Claro.');
      }
    });

    it('lo que no promete nada queda', () => {
      for (const o of ['Con gusto te atenderé.', 'Te atenderé cuando me digas tu talla.', 'Te atendemos de 9 a 18.', '¿Te atendemos mañana?']) {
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

    it('sin número del negocio no hay a quién pasar; con texto restante no se transfiere', () => {
      const sinNumero = turno('Te escribiremos mañana.', { numeroDueno: '' });
      expect(sinNumero['transferir']).toBe(false);
      const conResto = turno('Hola. Te escribiremos mañana.');
      expect(conResto['transferir']).toBe(false);
      expect(conResto['avisarDueno']).toBe(false);
    });
  });
}
