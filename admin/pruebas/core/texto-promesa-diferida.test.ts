/**
 * Core · texto · `pdPromesaDiferida` (regla de Andres, 21/12/2026: pase real). Se carga con `node:vm` (contexto vacío, como el Code de n8n).
 * Cada positivo trae su negado. Los datos son frases genéricas; ningún nombre de cliente.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from './fuente-vm';

type Res = { hay: boolean; resto: string };
const { pdPromesaDiferida } = cargarFuente<{ pdPromesaDiferida: (t: unknown) => Res }>(['Flujos/src/core/texto/promesa-diferida.js'], ['pdPromesaDiferida']);
const sinTildes = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '');

const CINCO = [
  'Nuestra encargada le va a confirmar la disponibilidad.',
  'La encargada se lo confirma en breve.',
  'Nuestra encargada lo revisará y le dará una respuesta.',
  'Le estaremos escribiendo pronto.',
  'Pronto tendrá noticias nuestras.',
];
const POSITIVOS = [
  ...CINCO, 'Le estaremos escribiendo.', 'Tendrá noticias nuestras.', 'Te confirmarán la hora.', 'Recepción le llamará mañana.', 'Alguien le avisará cuando esté lista.',
  'Nuestro equipo confirmará los detalles.', 'Se pondrá en contacto con usted.', 'Nos pondremos en contacto.', 'Le pongo en contacto con la encargada.',
  'Puedo dejarlo anotado para que ella lo revise.', 'Lo registro para que la encargada lo confirme.', 'Para que ella le escriba, deme su número.',
  'Estamos revisando su consulta.', 'Esto lo atiende directamente nuestra encargada.', 'Te aviso.', 'Lo consulto.', 'Le confirmamos en breve.', 'Se lo confirmará recepción.',
];
const NEGADOS = [
  'Nuestra encargada atiende de lunes a viernes de 10:00 a 19:00.', 'Trabajamos junto a la comunidad Tacana.', 'Le confirmo que la pieza es de baby alpaca.',
  'La pieza se entrega en bolsa kraft.', 'Su pedido se confirmará al pagar el QR.', '¿Desea que nuestra encargada le confirme la disponibilidad?', 'Le encantará.',
  'Puede escribirle directamente a nuestra encargada con el botón.', 'Nuestra encargada puede precisar ese detalle.', 'Con gusto le ayudamos a elegir.',
  'La encargada atiende de lunes a viernes.', 'La consulta es sobre la encargada de la tienda.', 'Le enviaremos el QR al confirmar su pedido.', 'Quedamos atentos a su respuesta.', 'Es una pieza única, tejida a mano.', 'Ya lo dejo anotado.',
];

describe('core/texto/promesa-diferida · pdPromesaDiferida', () => {
  it('las cinco frases de la lista cerrada se detectan, con y sin tildes', () => {
    for (const f of CINCO) {
      expect(pdPromesaDiferida(f).hay, f).toBe(true);
      expect(pdPromesaDiferida(sinTildes(f)).hay, sinTildes(f)).toBe(true);
    }
  });
  it('POSITIVOS: cada promesa se detecta y no deja nada', () => {
    for (const f of POSITIVOS) {
      const r = pdPromesaDiferida(f);
      expect(r.hay, f).toBe(true);
      expect(r.resto, f).toBe('');
      expect(pdPromesaDiferida(sinTildes(f)).hay, sinTildes(f)).toBe(true);
    }
  });
  it('NEGADOS: lo que el flujo sí cumple o no promete sale igual', () => {
    for (const f of NEGADOS) {
      const r = pdPromesaDiferida(f);
      expect(r.hay, f).toBe(false);
      expect(r.resto, f).toBe(f);
    }
  });
  it('resto: conserva las oraciones informativas y quita la promesa', () => {
    expect(pdPromesaDiferida('El chal es de baby alpaca. Nuestra encargada le va a confirmar la disponibilidad.')).toEqual({ hay: true, resto: 'El chal es de baby alpaca.' });
  });
  it('NEGADO: sin promesa el texto sale idéntico, con sus saltos y espacios', () => {
    const t = 'El chal es de baby alpaca.\n\nCuesta Bs 450.  ';
    expect(pdPromesaDiferida(t)).toEqual({ hay: false, resto: t });
  });
  it('caracteres invisibles dentro de una palabra no esconden la promesa', () => {
    expect(pdPromesaDiferida('La encar​gada se lo confirma en breve.').hay).toBe(true);
    expect(pdPromesaDiferida('La encar​gada atiende de lunes a viernes.').hay).toBe(false);
  });
  it('bordes: vacío, null, número, indefinido no lanzan; 5.000 caracteres en menos de 50 ms', () => {
    for (const v of ['', null, 42, undefined]) expect(() => pdPromesaDiferida(v)).not.toThrow();
    expect(pdPromesaDiferida('').hay).toBe(false);
    expect(pdPromesaDiferida(null).hay).toBe(false);
    const largo = 'Tenemos chales de baby alpaca y bufandas de vicuña tejidas a mano. '.repeat(80).slice(0, 5000);
    const t0 = Date.now();
    pdPromesaDiferida(largo);
    expect(Date.now() - t0).toBeLessThan(50);
    const patologico = 'le '.repeat(1700);
    const t1 = Date.now();
    pdPromesaDiferida(patologico);
    expect(Date.now() - t1).toBeLessThan(50);
  });
});
