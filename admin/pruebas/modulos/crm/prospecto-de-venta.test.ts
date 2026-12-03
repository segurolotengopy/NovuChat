/**
 * MÓDULO miniCRM · PROSPECTO DE LA VENTA DIGITAL (`crm/prospecto-de-venta.js`, `crmProspectoDeVenta`; Etapa 5 de la migración de la venta digital, 02/12/2026).
 * Vocabulario CERRADO: el texto libre del cliente, las líneas, los montos, la dirección, el NIT y la CI nunca pasan. Mensajes por conversación: 0.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const M = cargarFuente<Record<string, (d: J) => J>>(['Flujos/src/modulos/crm/prospecto-de-venta.js'], ['crmProspectoDeVenta']);
const p = (d: J): J => M['crmProspectoDeVenta']!({ from: '+591 0000 0011', ahoraMs: 1_000, anuncio: false, avisoSalio: false, nombrePerfil: 'Ana Pérez', fichaAntes: {}, plan: {}, ...d });

describe('crmProspectoDeVenta', () => {
  it('lo que pidió: compra, comprobante, llamada, volumen, factura, consulta de catálogo y consulta para recepción', () => {
    expect(p({ tipo: 'qr' })).toMatchObject({ quePidio: 'Compra', senales: { inicioCompra: true, pidioLlamada: false, llegoPorAnuncio: false }, telefono: '59100000011' });
    expect(p({ tipo: 'pedido_sin_cobro' })['quePidio']).toBe('Compra');
    expect(p({ tipo: 'comprobante', plan: { resultado: 'cuadra' } })).toMatchObject({ quePidio: 'Comprobante de pago', senales: { inicioCompra: true } });
    expect(p({ tipo: 'derivar', plan: { motivo: 'quiere_hablar' }, avisoSalio: true })).toMatchObject({ quePidio: 'Hablar con una persona', derivacion: 'Pidió hablar con una persona', senales: { pidioLlamada: true } });
    expect(p({ tipo: 'derivar', plan: { motivo: 'corporativo' } })['quePidio']).toBe('Pedido corporativo o por volumen');
    expect(p({ tipo: 'derivar', plan: { motivo: 'factura' } })['quePidio']).toBe('Factura');
    expect(p({ tipo: 'derivar', plan: { motivo: 'otro' }, avisoSalio: true })).toMatchObject({ quePidio: 'Consulta para recepción', derivacion: 'Consulta para recepción' });
    expect(p({ tipo: 'factura_datos' })['quePidio']).toBe('Factura');
    expect(p({ tipo: 'modelo', anuncio: true })).toMatchObject({ quePidio: 'Consulta de catálogo', anuncio: true, senales: { llegoPorAnuncio: true } });
  });
  it('NEGADO: un comprobante ilegible, por reintentar o ya cotejado no inicia la compra; sin pedido previo, tampoco una consulta', () => {
    for (const resultado of ['ilegible', 'reintentar', 'ya_cotejado']) expect(p({ tipo: 'comprobante', plan: { resultado } })['senales']['inicioCompra'], resultado).toBe(false);
    expect(p({ tipo: 'modelo' })['senales']['inicioCompra']).toBe(false);
    expect(p({ tipo: 'modelo', fichaAntes: { pedidos: 1 } })['senales']['inicioCompra']).toBe(true);
    expect(p({ tipo: 'modelo', fichaAntes: { comprobanteMs: 5 } })['senales']['inicioCompra']).toBe(true);
    expect(p({ tipo: 'nada' })['quePidio']).toBeUndefined();
  });
  it('NEGADO: jamás el texto del cliente, las líneas, los montos, la dirección ni el NIT; el nombre es solo el del perfil, limpio', () => {
    const x = p({ tipo: 'qr', plan: { texto: 'mi NIT es 482910301', lineas: [{ id: 'a' }], total: 45000, entrega: { direccion: 'Calle 5 #12' }, nit: '482910301', razonSocial: 'Ana SRL' }, nombrePerfil: '<b>Ana</b> 123 Pérez-Gómez' });
    expect(JSON.stringify(x)).not.toMatch(/482910301|45000|Calle 5|Ana SRL|"lineas"/);
    expect(x['nombre']).toBe('bAnab Pérez-Gómez');
    expect(x['nombre']).not.toMatch(/[<>\d]/);
    expect(p({ tipo: 'qr', nombrePerfil: '-- ' + 'x'.repeat(80) })['nombre'].length).toBeLessThanOrEqual(58);
    expect(p({ tipo: 'qr', from: 'abc' })['telefono']).toBe('');
    expect(p({ tipo: 'qr' })['nombreDePerfil']).toBe(true);
  });
});
