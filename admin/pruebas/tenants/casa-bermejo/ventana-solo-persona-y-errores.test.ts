/**
 * LA VENTANA DE 2 H SOLO LA ABREN EL PEDIDO DE UNA PERSONA Y LOS ERRORES REALES (hallazgo I2 de la revisión formal del PR #1142; decisión de Andres, 28/11/2026: «Sigue vendiendo»).
 * Medio de pago no cargado, factura y descuento AVISAN a recepción igual que antes (el mismo aviso y el botón, el mismo número de mensajes), pero NO abren la ventana:
 * si después el cliente escribe «una billetera», el asistente lo atiende normal. «Quiero hablar con una persona» y los errores reales (catálogo o modelo caído) sí la abren. Se prueba NEGANDO.
 * El pedido CORPORATIVO salió de esta lista por el botón de Andres del 15/12/2026 (B13 de la auditoría de venta, «deja de vender 2 horas»): ahora abre la ventana como las demás derivaciones.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, catalogoOk, crear, hablar, mTexto, modelo, textoAlModelo, textos, type Opciones } from './mundo';

const pieza = (id: string, nombre: string, precio: number): J => ({ id, nombre, descripcion: nombre, area: 'Hogar · Electro', precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 100, disponible: true });
const REAL = [pieza('lavadora-9kg', 'Lavadora Samsung 9 kg', 7655), pieza('billetera-cuero', 'Billetera de cuero', 450)];
const F = 'Con gusto. Si necesita algo más, escríbame.';
const COINC = 'Tenemos Billetera de cuero a Bs 450. ¿Le interesa?';
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const realista = (ll: LlamadaDoble): J => (/tapiz/i.test(textoAlModelo(ll)) ? modelo('Listo.', { lineas: [] }) : modelo('¡Hola! ¿En qué puedo ayudarle?'));
const mundo = (o: Opciones = {}) => crear({ catalogo: catalogoOk({}, REAL as never), modeloDice: realista, base: { tratamiento: 'usted' }, ...o });
const ficha = (m: ReturnType<typeof crear>): Rep => ((m.sd['casabermejo'] ?? {}) as Record<string, Rep>)[ANA] ?? {};

const MOTIVOS: Array<[string, string]> = [
  ['pregunta por un medio de pago no cargado', '¿aceptan tarjeta?'],
  ['pide factura', 'necesito factura por favor'],
  ['pide descuento', '¿me hacen descuento?'],
];

describe('I2: factura, descuento y medio de pago avisan pero NO abren la ventana', () => {
  for (const [nombre, frase] of MOTIVOS) {
    it(`NEGADO: ${nombre} («${frase}») → aviso con botón, sin ventana; después «una billetera» se atiende normal`, () => {
      const m = mundo();
      const t1 = hablar(m, ANA, mTexto(frase));
      expect(t1.avisos.length).toBe(1);
      expect(t1.mensajes.length).toBe(1);
      expect(JSON.stringify(t1.mensajes.map((x) => x.payload))).toContain('cta_url');
      expect(ficha(m).derivadoMs ?? 0).toBe(0);
      const t2 = hablar(m, ANA, mTexto('una billetera'));
      const txt = textos(t2).join(' ');
      expect(txt).not.toBe(F);
      expect(txt).not.toContain('Si necesita algo más, escríbame');
      expect(txt.replace(/\s+/g, ' ')).toContain(COINC);   // #1151: el párrafo y la pregunta final van separados por una línea en blanco (Estándar 3.1)
      expect(t2.avisos.length).toBe(0);
    });
  }
  it('CONTRARIA: «quiero hablar con una persona» → aviso, y dentro de la ventana «una billetera» sigue callado (como hoy)', () => {
    const m = mundo();
    const t1 = hablar(m, ANA, mTexto('quiero hablar con una persona'));
    expect(t1.avisos.length).toBe(1);
    expect(ficha(m).derivadoMs ?? 0).toBeGreaterThan(0);
    expect(textos(hablar(m, ANA, mTexto('una billetera'))).join(' ')).toBe(F);
  });
  it('B13 (botón de Andres, 15/12/2026): el pedido corporativo avisa con botón y SÍ abre la ventana; dentro de ella «una billetera» sigue callado', () => {
    const m = mundo();
    const t1 = hablar(m, ANA, mTexto('quiero un regalo corporativo'));
    expect(t1.avisos.length).toBe(1);
    expect(JSON.stringify(t1.mensajes.map((x) => x.payload))).toContain('cta_url');
    expect(ficha(m).derivadoMs ?? 0).toBeGreaterThan(0);
    expect(textos(hablar(m, ANA, mTexto('una billetera'))).join(' ')).toBe(F);
  });
  it('CONTRARIA: un error real (catálogo caído, sin configuración) sigue abriendo la ventana', () => {
    const m = mundo({ catalogo: 'cae' });
    const t1 = hablar(m, ANA, mTexto('hola'));
    expect(t1.avisos.length).toBe(1);
    expect(ficha(m).derivadoMs ?? 0).toBeGreaterThan(0);
  });
});
