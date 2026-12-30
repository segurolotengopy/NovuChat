/**
 * «No contactar» frena los mensajes automáticos por igual, lo haya pedido el cliente o haya pasado a una persona.
 * `noContactarSinPedido` solo cambia lo que ve el CRM externo. Va en la raíz porque cruza módulos. Datos inventados.
 */
import { readFileSync } from 'node:fs';
import { Timestamp } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';
import { esPendienteDeSeguimiento } from '../functions/src/modulos/agenda/seguimientos.ts';
import { motivoParaNoRescatar } from '../functions/src/modulos/pedidos/rescates.ts';
import { armarLista } from '../scripts/modulos/campanas/salientes-logica.mjs';

const TEL = '59170000001';
const AHORA = Date.UTC(2026, 11, 28, 15);
const HACE_3_H = Timestamp.fromMillis(AHORA - 3 * 3_600_000);
const HACE_3_DIAS = Timestamp.fromMillis(AHORA - 72 * 3_600_000);

const decisiones = (marcas: Record<string, unknown>) => ({
  seguimiento: esPendienteDeSeguimiento({ solicitud: { etapa: 'horarios', seguimientos: 0, desde: HACE_3_H }, ultimoEn: HACE_3_H, ...marcas } as never, AHORA) !== null,
  rescate: motivoParaNoRescatar({ telefono: TEL, phoneNumberId: '1', ...marcas }, { phoneNumberId: '1', excluidos: new Set(), soloTelefonos: null }, AHORA) !== 'no_contactar',
  campana: armarLista({
    filas: [{ telefono: TEL, fecha: '2026-12-01', etapa: 'Nuevo' }], bajas: new Set(), telefonosDePrueba: new Set(), ahoraMs: AHORA, ventanaDias: 60, numero: '1',
    conversaciones: new Map([[`wa_${TEL}`, { phoneNumberId: '1', ultimoEntranteEn: HACE_3_DIAS, ...marcas }]]),
  }).destinatarios.length === 1,
});
const FRENADOS = { seguimiento: false, rescate: false, campana: false };
const LIBRES = { seguimiento: true, rescate: true, campana: true };

describe('mensajes automáticos con «no contactar»', () => {
  it.each([
    ['pedido del cliente o marca a mano', { noContactar: true }],
    ['pase a una persona', { noContactar: true, noContactarSinPedido: true }],
  ])('%s: seguimientos, rescates y campañas frenados', (_n, marcas) => {
    expect(decisiones(marcas)).toEqual(FRENADOS);
  });
  it.each([
    ['sin marca', {}],
    ['apagada a mano', { noContactar: false }],
    ['apagada a mano, con el resto del pase', { noContactar: false, noContactarSinPedido: true }],
  ])('contraprueba, %s: ninguno frena', (_n, marcas) => {
    expect(decisiones(marcas)).toEqual(LIBRES);
  });
  it('«Retomar» y el envío de la campaña, que deciden en su transacción, miran solo `noContactar`', () => {
    const leer = (r: string) => readFileSync(new URL(`../functions/src/core/conversacion/${r}`, import.meta.url), 'utf8');
    const retomar = leer('retomarConversacion.ts');
    const campana = leer('salidaCampana.ts');
    expect(retomar).toContain("if (conv.get('noContactar') === true) throw errorDeTurno('noContactar');");
    expect(campana).toContain("if (marcado(conv.get('noContactar'))");
    expect(retomar + campana).not.toContain('noContactarSinPedido');
  });
});
