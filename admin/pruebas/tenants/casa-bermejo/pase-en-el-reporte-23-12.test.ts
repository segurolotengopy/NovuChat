/**
 * Auditoría de la comercial (23/12/2026), punto 7 (parte del flujo): cada turno que pasa con recepción manda `pase: { motivo }` en el reporte saliente, para que la consola muestre «Necesita humano».
 * Mensajes por conversación al cliente: 0 agregados, 0 quitados. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, COMPROBANTE, catalogoOk, crear, hablar, mTexto, mToque, modelo, sembrarEntrega, textos, type Opciones } from './mundo';

type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Turno = ReturnType<typeof hablar>;
const pases = (t: Turno): Rep[] => (t.llamadas.ingesta as Rep[]).filter((x) => x['direccion'] === 'saliente' && x['pase'] !== undefined);
const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const libre = (texto: string) => crear({ base: { textoLibreParaTodos: 'true' }, modeloDice: (() => modelo(texto, { lineas: [] })) as Opciones['modeloDice'] });

describe('punto 7: el reporte saliente lleva el pase', () => {
  it('AFIRMADA: «quiero hablar con una persona» → aviso aceptado y `pase` en el reporte', () => {
    const t = hablar(crear(), ANA, mTexto('quiero hablar con una persona'));
    expect(t.avisos).toHaveLength(1);
    expect(pases(t)).toHaveLength(1);
    expect(pases(t)[0]!['pase']).toEqual({ motivo: 'quiere_hablar' });
    expect(pases(t)[0]!['evento']).not.toBe('transferido');
  });
  it('AFIRMADA: con el aviso repetido (30 minutos) el pase sale igual', () => {
    const m = crear();
    hablar(m, ANA, mTexto('quiero hablar con una persona'));
    const t = hablar(m, ANA, mTexto('quiero hablar con una persona'));
    expect(t.avisos).toHaveLength(0);
    expect(pases(t)).toHaveLength(1);
  });
  for (const frase of ['Avisé al equipo.', 'Ya notifiqué a recepción.', 'Recepción ya está avisada.', 'Ya di aviso a la tienda.', 'Hemos avisado a recepción.', 'Dejé avisado al equipo.']) {
    it(`AFIRMADA: «${frase}» del modelo → aviso aceptado y pase`, () => {
      const t = hablar(libre('La billetera es de cuero. ' + frase), ANA, mTexto('¿de qué material es la billetera?'));
      expect(textos(t).join(' ')).not.toBe('');
      expect(t.avisos).toHaveLength(1);
      expect(pases(t)).toHaveLength(1);
    });
  }
  it('AFIRMADA (decisión 1): el pedido anotado de Argentina marca el pase', () => {
    const m = crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never), modeloDice: (() => modelo('Anotada.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] })) as Opciones['modeloDice'], medio: { clasificacion: COMPROBANTE } });
    hablar(m, ARGENTINO, mTexto('quiero una billetera'));
    hablar(m, ARGENTINO, mToque('entrega:envio', 'Envío'));
    sembrarEntrega(m, ARGENTINO, { modo: 'Envío', provincia: 'Salta', ciudad: 'Tartagal', direccion: 'Av. Uno 120', nombre: 'Ana Pérez', documento: '30123456', celular: ['11', '5555', '0101'].join('') });
    const t = hablar(m, ARGENTINO, mTexto('quiero pagar'));
    expect(t.avisos).toHaveLength(1);
    expect(pases(t)).toHaveLength(1);
    expect(pases(t)[0]!['pase']).toEqual({ motivo: 'pedido' });
  });
  it('NEGADA: «hola» no lleva pase', () => {
    expect(pases(hablar(crear(), ANA, mTexto('Hola')))).toHaveLength(0);
  });
});
