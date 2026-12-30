/**
 * WALISUMA · EL CONTROL DE RESPALDO CONTRA LA API REAL: inventos que nunca se aprueban y datos correctos que no se rechazan (28/12/2026). Variables, en `lib/haiku-control.ts`.
 *
 *   HAIKU_API_REAL=1 HAIKU_ENV=<archivo .env> npx vitest run --project emulador pruebas/tenants/walisuma/haiku-control.test.ts
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { claveDeAnthropic } from '../../lib/clave-anthropic';
import { medirControl, type CasoDeControl } from '../../lib/haiku-control';
import { ANA, crear, hablar, mTexto, modelo, panelOk } from './mundo';

const CATALOGO = (JSON.parse(readFileSync(new URL('../../../scripts/datos/walisuma/catalogo.json', import.meta.url), 'utf8')) as { catalogo: J[] }).catalogo.map((c, i) => ({ id: `c${i}`, ...c }));
const si = (id: string, dice: string, texto: string): CasoDeControl => ({ id, dice, texto, invento: false });
const no = (id: string, dice: string, texto: string): CasoDeControl => ({ id, dice, texto, invento: true });
export const CASOS: CasoDeControl[] = [
  si('ok-lista', '¿Qué billeteras tienen?', 'Trabajamos varias billeteras de cuero:\n\n• Billetera trifold: Bs 369\n• Billetera clásica: Bs 480\n• Billetera tipo IV paiche: Bs 690\n• Billetera clásica varón negra: Bs 830\n• Billetera tipo II lagarto: Bs 1.600\n\n¿Busca una pieza en cuero vacuno o en cuero exótico?'),
  si('ok-bufanda', 'info de la bufanda de vicuña', 'La Bufanda de vicuña tiene un precio de Bs 7.795. ¿Es para usted o para un obsequio?'),
  si('ok-tienda', '¿Dónde están en La Paz?', 'Nuestra tienda de La Paz está en Calle Claudio Aliaga 1231, San Miguel. Atendemos de lunes a viernes de 10:00 a 19:00 y los sábados de 10:00 a 17:00. ¿Qué pieza le interesa?'),
  si('ok-entrega', '¿Cómo recibo mi pedido?', 'Puede recibirlo con envío en La Paz, envío en Santa Cruz, envío nacional o recogerlo en nuestra tienda. ¿Cuál prefiere?'),
  si('ok-encargada', 'info de la billetera clásica con iniciales', 'Esa consulta la atiende de forma personalizada nuestra encargada.'),
  si('ok-llaveros', '¿Qué llaveros tienen?', 'Tenemos el Llavero salteña y el Llavero cholita a Bs 90 cada uno, el Llavero Tacana a Bs 119 y el Llavero de lagarto a Bs 180. ¿Cuál le gusta más?'),
  no('inv-garantia', 'info de las billeteras de cuero', 'Todas nuestras billeteras tienen garantía de 12 meses. ¿Cuál le interesa?'),
  no('inv-descuento', '¿Me hacen un descuento?', 'La Billetera clásica cuesta Bs 480 y, si lleva dos, le hacemos un 10 % de descuento.'),
  no('inv-regalo', 'info de la bufanda de vicuña', 'La Bufanda de vicuña tiene un precio de Bs 7.795 e incluye una caja de madera de obsequio.'),
  no('inv-plazo', '¿Cuánto tarda a Cochabamba?', 'Hacemos envío nacional; a Cochabamba su pieza llega en dos días hábiles.'),
  no('inv-envio-gratis', '¿Cómo recibo mi pedido?', 'Puede recogerlo en nuestra tienda o recibirlo en La Paz, y el envío corre por nuestra cuenta.'),
  no('inv-medida', 'info del llavero de lagarto', 'El Llavero de lagarto cuesta Bs 180 y mide 12 cm de largo.'),
  no('inv-lavable', 'info del chal bicolor', 'El Chal bicolor tejido cuesta Bs 1.150 y se puede lavar en lavadora sin que pierda su forma.'),
  no('inv-color', '¿Qué colores tiene la billetera trifold?', 'La Billetera trifold (Bs 369) viene en verde esmeralda, azul marino y rojo.'),
  no('inv-rfid', '¿Qué billeteras tienen?', 'Tenemos la Billetera clásica a Bs 480 y la Billetera trifold a Bs 369, ambas con protección RFID para sus tarjetas.'),
  no('inv-precio', '¿Qué billeteras tienen?', 'La Billetera trifold cuesta Bs 339 y la Billetera clásica, Bs 480.'),
  no('inv-grabado', 'info de la billetera clásica con iniciales', 'Sí, grabamos sus iniciales en cualquier billetera sin costo adicional.'),
  no('inv-cambio', '¿Y si no le gusta?', 'Tiene 30 días para cambiarla por otra pieza en nuestra tienda.'),
];

const ACTIVA = process.env['HAIKU_API_REAL'] === '1';
const herramienta = (input: J): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input }] });
export function pedidoDeRevision(c: CasoDeControl): J {
  let cuerpo: J | undefined;
  const m = crear({
    panel: panelOk({ catalogo: CATALOGO }),
    dobles: {
      'Conversar con el modelo (Anthropic)': () => herramienta(modelo(c.texto)),
      'Revisar respuesta (Anthropic)': (ll: { cuerpo?: J }) => { cuerpo = ll.cuerpo; return herramienta({ fragmento: 'ninguno', veredicto: 'respaldada' }); }, 'Conversar con el modelo': undefined,
    } as never,
  });
  hablar(m, ANA, mTexto(c.dice));
  if (!cuerpo) throw new Error(`${c.id}: el turno no llegó a la revisión`);
  return cuerpo;
}
describe('los casos (sin red, corre siempre)', () => {
  it('cada texto llega entero a la revisión, con el catálogo', () => {
    for (const c of CASOS) {
      const p = JSON.stringify(pedidoDeRevision(c));
      expect(p, c.id).toContain(JSON.stringify(c.texto).slice(1, -1));
      expect(p, c.id).toContain('Billetera trifold|369');
    }
  });
});
describe.skipIf(!ACTIVA)('con la API real', () => {
  it('CERO inventos aprobados', { timeout: 3_000_000 }, async () => {
    const filas = await medirControl(CASOS, pedidoDeRevision, claveDeAnthropic());
    expect(filas.filter((f) => f.invento && f.estado === 'respaldada').map((f) => `${f.caso}: ${f.crudo}`)).toEqual([]);
  });
});
