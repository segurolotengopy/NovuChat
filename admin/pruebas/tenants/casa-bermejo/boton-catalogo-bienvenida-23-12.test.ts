/**
 * EL BOTÓN «VER CATÁLOGO» EN LA BIENVENIDA (reclamo del 23/12/2026): un número que ya conversó en las últimas 48 h (`ficha.saludado` en true) recibía la bienvenida SIN el botón, y quien pedía «categorías» o el catálogo
 * en texto libre lo recibía solo si el modelo mencionaba el enlace. El botón va en el MISMO mensaje (0 agregados), con `pais=ar` para +54 y `pais=bo` para el resto. Teléfonos ficticios de `mundo.ts`.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, modelo, mTexto, panelConQr, panelOk } from './mundo';

const ENLACE = 'https://catalogo.example.com';
const HORA = 3_600_000;
const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;

const mundo = (tel: string, conQr = false): Mund => crear({
  enlaceCatalogo: ENLACE,
  base: { textoLibreParaTodos: 'true' },
  telefonosDePrueba: tel,
  panel: conQr ? panelConQr(450) : panelOk(),
  catalogo: tel === ARGENTINO ? catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) : catalogoOk(),
  modeloDice: modelo('Con gusto. ¿Qué producto buscas?'),
});
const fichas = (m: Mund): Record<string, J> => (m.sd['casabermejo'] ??= {} as never) as Record<string, J>;
/** La ficha de quien ya conversó hace `horas` (saludado), con lo que se le agregue. */
const sembrar = (m: Mund, tel: string, horas: number, extra: J = {}): void => {
  const ms = m.ahora() - horas * HORA;
  fichas(m)[tel] = { saludado: true, ultimoMs: ms, ultimoMensajeMs: ms, pasoPedido: true, ...extra };
};
const botonesDeCatalogo = (t: Turno): string[] => (JSON.stringify(t.mensajes.map((x) => x.payload)).match(/https:\/\/catalogo\.example\.com[^"\\\s]*/g) ?? []);
const conBoton = (t: Turno, pais: string): void => {
  expect(t.mensajes).toHaveLength(1);
  expect(JSON.stringify(t.mensajes[0]!.payload)).toContain('cta_url');
  expect(botonesDeCatalogo(t)).toEqual([`${ENLACE}?pais=${pais}`]);
};

for (const [tel, pais] of [[ARGENTINO, 'ar'], [ANA, 'bo']] as const) {
  describe(`pais=${pais}`, () => {
    const casos: [string, number | null, boolean][] = [['sin ficha', null, false], ['con ficha de 20 h', 20, false], ['con ficha de 20 h y QR abierto', 20, true], ['con ficha de 47 h', 47, false]];
    for (const [nombre, horas, qr] of casos) {
      it(`«Hola» ${nombre}: un solo mensaje con el botón del catálogo`, () => {
        const m = mundo(tel, qr);
        if (horas !== null) sembrar(m, tel, horas, qr ? { qrHastaMs: m.ahora() + HORA, qrCarrito: [{ id: 'billetera-cuero', cantidad: 1, precioCentavos: 45000, detalle: '' }] } : {});
        conBoton(hablar(m, tel, mTexto('Hola')), pais);
      });
    }
    for (const frase of ['categorías', 'me pasa el catálogo con precios?']) {
      it(`«${frase}» en el segundo turno: con el botón`, () => {
        const m = mundo(tel);
        hablar(m, tel, mTexto('Hola'));
        conBoton(hablar(m, tel, mTexto(frase)), pais);
      });
    }
    for (const frase of ['gracias', 'cuánto pesa el parlante?']) {
      it(`NEGADO: «${frase}» en el segundo turno no lleva botón nuevo`, () => {
        const m = mundo(tel);
        hablar(m, tel, mTexto('Hola'));
        const t = hablar(m, tel, mTexto(frase));
        expect(t.mensajes).toHaveLength(1);
        expect(botonesDeCatalogo(t)).toEqual([]);
      });
    }
    it('NEGADO: con un pedido en curso, el mensaje que ya lleva botones o lista no gana el del catálogo', () => {
      const m = mundo(tel);
      sembrar(m, tel, 1, { carrito: [{ id: 'billetera-cuero', cantidad: 1, detalle: '' }] });
      const t = hablar(m, tel, mTexto('quiero pagar'));
      expect(t.mensajes).toHaveLength(1);
      expect(JSON.stringify(t.mensajes[0]!.payload)).toContain('"interactive"');
      expect(botonesDeCatalogo(t)).toEqual([]);
    });
  });
}
