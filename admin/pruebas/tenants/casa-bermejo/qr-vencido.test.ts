/**
 * QR VENCIDO CON ENVÍO POR ENLACE (defecto H2 de la revisión de seguridad del PR 1427): el QR que venció no sale nunca; el pedido queda anotado y lo coordina recepción (aviso + botón). Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import { ANA, COMPROBANTE, conPedidoListo, crear, hablar, mImagen, mTexto, panelOk, textos } from './mundo';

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
});
