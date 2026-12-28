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

const PRECIO = 45000;
const mundo = (tel: string, { conQr = false, dice = 'Con gusto. ¿Qué producto buscas?', extra = {} }: { conQr?: boolean; dice?: string; extra?: J } = {}): Mund => crear({
  enlaceCatalogo: ENLACE,
  base: { textoLibreParaTodos: 'true' },
  telefonosDePrueba: tel,
  panel: conQr ? panelConQr(450) : panelOk(),
  catalogo: tel === ARGENTINO ? catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) : catalogoOk(),
  modeloDice: modelo(dice, extra),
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
        const m = mundo(tel, { conQr: qr });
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
    const LARGO = Array.from({ length: 40 }, (_, i) => `Frase de prueba número ${'x'.repeat(1 + (i % 3))} sobre nuestra atención y la tienda.`).join(' ') + ' Esta es la frase final.';
    for (const frase of ['Hola', 'me pasa el catálogo con precios?', null]) {
      it(`texto de más de 1.000 caracteres ${frase === null ? 'en el primer «Hola» sin ficha' : `con «${frase}» de quien ya conversó`}: sale ENTERO, con la dirección al final`, () => {
        const m = mundo(tel, { dice: LARGO });
        if (frase !== null) sembrar(m, tel, 20);
        const t = hablar(m, tel, mTexto(frase ?? 'Hola'));
        expect(t.mensajes).toHaveLength(1);
        const payload = JSON.stringify(t.mensajes[0]!.payload);
        expect(payload).not.toContain('cta_url');
        expect(t.mensajes[0]!.cuerpo.length).toBeGreaterThan(1000);
        expect(t.mensajes[0]!.cuerpo).toContain('Esta es la frase final.');
        expect(t.mensajes[0]!.cuerpo.endsWith(`${ENLACE}?pais=${pais}`)).toBe(true);
      });
    }
    it('QR anulado con texto largo al volver a saludar: conserva la advertencia y el total', () => {
      const m = mundo(tel, { dice: LARGO, extra: { lineas: [{ id: 'billetera-cuero', cantidad: 2 }] }, conQr: true });
      sembrar(m, tel, 1, { carrito: [{ id: 'billetera-cuero', cantidad: 1, detalle: '' }], qrHastaMs: m.ahora() + HORA, qrCarrito: [{ id: 'billetera-cuero', cantidad: 1, precioCentavos: PRECIO, detalle: '' }] });
      const t = hablar(m, tel, mTexto('Hola, mejor que sean dos billeteras'));
      const sale = t.mensajes.map((x) => x.cuerpo).join(' ');
      if (tel === ANA) expect(sale).toMatch(/QR anterior quedó anulado/);
      expect(sale).toMatch(/Total: /);
      expect(sale).toContain('Esta es la frase final.');
    });
    it('NEGADO: «no quiero el catálogo, cuánto cuesta…» no lleva botón', () => {
      const m = mundo(tel);
      sembrar(m, tel, 20);
      const t = hablar(m, tel, mTexto('no quiero el catálogo, cuánto cuesta la billetera?'));
      expect(t.mensajes).toHaveLength(1);
      expect(botonesDeCatalogo(t)).toEqual([]);
    });
    const direccion = tel === ARGENTINO ? 'Buenos Aires, Palermo, Av. Santa Fe 1200' : 'Buena Vista, calle Los Pinos 45';
    it(`NEGADO: «${direccion}» durante la entrega no lleva el botón del catálogo`, () => {
      const m = mundo(tel);
      sembrar(m, tel, 1, { carrito: [{ id: 'billetera-cuero', cantidad: 1, detalle: '' }], entrega: tel === ANA ? { modo: 'Envío', departamento: 'dep:sc' } : { modo: 'Envío' }, pide: ['ciudad'] });
      const t = hablar(m, tel, mTexto(direccion));
      expect(t.mensajes.length).toBeGreaterThan(0);
      expect(botonesDeCatalogo(t)).toEqual([]);
    });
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
