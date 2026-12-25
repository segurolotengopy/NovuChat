/**
 * QR VENCIDO CON ENVÍO POR ENLACE (defecto H2 de la revisión de seguridad del PR 1427): el QR que venció no sale nunca; el pedido queda anotado y lo coordina recepción (aviso + botón). Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import { AHORA, ANA, COMPROBANTE, conPedidoListo, crear, hablar, mImagen, mTexto, modelo, panelOk, textos } from './mundo';

const PROHIBIDO = /pago acreditado|pago verificado|recib[ií]mos? tu pago|acreditad[oa]|verificad[oa]|pagad[oa]|simulad[oa]/i;
const QR = 'https://us-east1-demo-novuchat-pruebas.cloudfunctions.net/imagenDeCobro?f=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const AYER = '2026-10-04';
const HOY = '2026-10-05';
const panelVence = (venceEl: string, cobro: Record<string, unknown> = {}) => panelOk({ cobroReal: { nombreCuenta: 'Cuenta del comercio', banco: 'Banco', venceEl }, cobro: { activo: true, qr: { url: QR }, pendiente: false, regla: 2, ...cobro } });
const todo = (t: ReturnType<typeof hablar>): string[] => [...textos(t), ...t.mensajes.map((x) => JSON.stringify(x.payload)), ...t.avisos.map((x) => x.cuerpo)];

describe('un QR vencido no sale por enlace', () => {
  it('NEGADO: el cliente pide pagar con el QR vencido: sin imagen ni enlace; recepción con botón y UN aviso', () => {
    const m = conPedidoListo({ panel: panelVence(AYER) });
    const t = hablar(m, ANA, mTexto('quiero pagar'));
    expect(t.mensajes.filter((x) => x.tipo === 'image')).toHaveLength(0);
    for (const x of todo(t)) { expect(x).not.toContain('imagenDeCobro'); expect(x).not.toMatch(PROHIBIDO); }
    expect(t.mensajes).toHaveLength(1);
    expect(JSON.stringify(t.mensajes[0]?.payload)).toContain('wa.me');
    expect(t.avisos).toHaveLength(1);
  });
  it('el último día de vigencia el QR sí sale, con los mismos dos mensajes', () => {
    const m = conPedidoListo({ panel: panelVence(HOY) });
    const t = hablar(m, ANA, mTexto('quiero pagar'));
    expect(t.mensajes.filter((x) => x.tipo === 'image')).toHaveLength(1);
    expect(t.mensajes).toHaveLength(2);
    expect(t.avisos).toHaveLength(0);
  });
  it('un cobro ya abierto sigue cotejando su comprobante aunque el QR haya vencido', () => {
    const m = crear({ panel: panelVence(AYER, { pendiente: true, monto: 450, pedido: 'WL1' }), medio: { clasificacion: COMPROBANTE } });
    const t = hablar(m, ANA, mImagen({ caption: '' }));
    expect(t.llamadas.cotejo).toHaveLength(1);
    for (const x of todo(t)) expect(x).not.toMatch(PROHIBIDO);
  });
  it('NEGADO: con un cobro abierto y QR vencido, insistir en pagar tampoco manda el QR', () => {
    const m = conPedidoListo();
    hablar(m, ANA, mTexto('quiero pagar'));
    m.dobles['Traer configuración'] = () => panelVence(AYER, { pendiente: false, vencidoHaceMin: 60 });
    const t = hablar(m, ANA, mTexto('quiero pagar ya'));
    expect(t.mensajes.filter((x) => x.tipo === 'image')).toHaveLength(0);
    for (const x of todo(t)) expect(x).not.toContain('imagenDeCobro');
  });
  // Pedido NUEVO con un cobro abierto en la ficha y el QR bancario vencido: queda anotado, botón de recepción y UN aviso; nunca «No pude calcular el monto».
  const pedidoNuevo = (cobro: Record<string, unknown>, o: Parameters<typeof conPedidoListo>[0] = {}) => {
    const m = conPedidoListo({ panel: panelVence(HOY), ...o });
    hablar(m, ANA, mTexto('quiero pagar'));
    m.dobles['Traer configuración'] = () => panelVence(AYER, cobro);
    m.dobles['Conversar con el modelo'] = () => ({ content: { parts: [{ text: JSON.stringify(modelo('Agregado.', { lineas: [{ id: 'billetera-cuero', cantidad: 3 }] })) }] } });
    return m;
  };
  const eventos = (t: ReturnType<typeof hablar>): unknown[] => (t.llamadas.ingesta ?? []).map((c) => (c as Record<string, unknown>)['evento']).filter(Boolean);
  for (const [nombre, cobro] of [['abierto', { pendiente: true }], ['en revisión', { enRevision: true }], ['recién vencido', { vencidoHaceMin: 60 }]] as const) {
    it(`NEGADO: pedido nuevo con cobro ${nombre}: sin imagen; botón y UN aviso; se pide cerrar el cobro anterior y la ficha suelta el QR`, () => {
      const m = pedidoNuevo(cobro);
      const t = hablar(m, ANA, mTexto('quiero 3 billeteras'));
      for (const x of todo(t)) { expect(x).not.toContain('No pude calcular el monto'); expect(x).not.toContain('imagenDeCobro'); expect(x).not.toMatch(PROHIBIDO); }
      expect(t.mensajes).toHaveLength(1);
      expect(t.mensajes[0]?.tipo).toBe('interactive');
      expect(JSON.stringify(t.mensajes[0]?.payload)).toContain('wa.me');
      expect(t.avisos).toHaveLength(1);
      expect(eventos(t)).toEqual(['cobro_cancelado']);
      expect((m.sd['casabermejo'] as Record<string, Record<string, unknown>>)[ANA]?.['qrHastaMs']).toBe(0);
    });
  }
  it('NEGADO: con un comprobante ya enviado, el pedido nuevo NO cierra el cobro: pasa a recepción con botón y aviso', () => {
    const m = pedidoNuevo({ enRevision: true });
    const ficha = (m.sd['casabermejo'] as Record<string, Record<string, unknown>>)[ANA]!;
    ficha['comprobanteMs'] = AHORA - 1000;
    const t = hablar(m, ANA, mTexto('quiero 3 billeteras'));
    expect(eventos(t)).not.toContain('cobro_cancelado');
    expect(t.avisos).toHaveLength(1);
    expect(JSON.stringify(t.mensajes[0]?.payload)).toContain('wa.me');
  });
  it('NEGADO: si el cobro anterior no se pudo cerrar, sigue habiendo botón y aviso, y no se da por soltado el QR', () => {
    const m = pedidoNuevo({ pendiente: true }, { cancelar: 'cae' });
    const t = hablar(m, ANA, mTexto('quiero 3 billeteras'));
    for (const x of todo(t)) expect(x).not.toContain('imagenDeCobro');
    expect(JSON.stringify(t.mensajes[0]?.payload)).toContain('wa.me');
    expect(t.avisos).toHaveLength(1);
    expect((m.sd['casabermejo'] as Record<string, Record<string, number>>)[ANA]!['qrHastaMs']).toBeGreaterThan(0);
  });
});
