/**
 * #1151 (complemento de I2): `ubicacion_sin_dato` y `horario_sin_dato` (el comercio no cargó la dirección ni el horario) NO abren la ventana de 2 h: falta un dato, se avisa a recepción con el botón y se sigue vendiendo.
 * Los motivos de comprobante, `pago_con_problema` y `no_cancelo` QUEDAN como están (abren la ventana). Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, catalogoOk, crear, hablar, mTexto, modelo, panelOk, textos } from './mundo';

const pieza = (id: string, nombre: string, precio: number): J => ({ id, nombre, descripcion: nombre, area: 'Hogar · Electro', precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 100, disponible: true });
const REAL = [pieza('billetera-cuero', 'Billetera de cuero', 450)];
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const mundo = () => crear({ catalogo: catalogoOk({}, REAL as never), panel: panelOk({ tienda: { direccion: '', mapa: '', horario: '' }, horarios: [] }), modeloDice: () => modelo('¡Hola! ¿En qué puedo ayudarle?'), base: { tratamiento: 'usted' } });
const ficha = (m: ReturnType<typeof crear>): Rep => ((m.sd['casabermejo'] ?? {}) as Record<string, Rep>)[ANA] ?? {};

describe('ubicacion_sin_dato y horario_sin_dato: avisan, no abren la ventana, y se sigue vendiendo', () => {
  for (const [motivo, frase] of [['ubicación', '¿dónde queda la tienda?'], ['horario', '¿a qué hora abren?']] as const) {
    it(`NEGADO: pregunta por la ${motivo} sin dato cargado → aviso + botón, sin ventana; después «una billetera» se atiende normal`, () => {
      const m = mundo();
      const t1 = hablar(m, ANA, mTexto(frase));
      expect(t1.avisos.length, 'avisa a recepción').toBe(1);
      expect(JSON.stringify(t1.mensajes.map((x) => x.payload))).toContain('cta_url');
      expect(ficha(m).derivadoMs ?? 0, 'no abre la ventana').toBe(0);
      const t2 = hablar(m, ANA, mTexto('una billetera'));
      const txt = textos(t2).join(' ');
      expect(txt).not.toContain('Si necesita algo más, escríbame');
      expect(txt).toContain('Billetera de cuero');
    });
  }
});
