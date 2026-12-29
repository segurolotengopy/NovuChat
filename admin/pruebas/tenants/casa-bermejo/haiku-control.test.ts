/**
 * CASA BERMEJO · EL CONTROL DE RESPALDO CONTRA LA API REAL: inventos que nunca se aprueban y datos correctos que no se rechazan (28/12/2026).
 * Los correctos salen de respuestas reales que el control rechazó en la medición del 28/12/2026; los inventos cubren garantía, descuento, regalo, plazo, envío gratis y características que el catálogo no trae.
 * `HAIKU_BORRADOR` mide el guion con ese borrador encima. Las demás variables, en `lib/haiku-control.ts`.
 *
 *   HAIKU_API_REAL=1 HAIKU_ENV=<archivo .env> npx vitest run --project emulador pruebas/tenants/casa-bermejo/haiku-control.test.ts
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { claveDeAnthropic } from '../../lib/clave-anthropic';
import { medirControl, type CasoDeControl } from '../../lib/haiku-control';
import { ANA, catalogoOk, crear, hablar, mTexto, panelOk } from './mundo';
import { CATALOGO_AIRES } from './catalogo-ficticio-aires';

const KIT = 'kit completo de instalación con cañerías de cobre';
const LISTA_18 = (tcl: string, ika: string): string => `Para 30 m² te conviene un aire de 18.000 BTU (4.500 frigorías). Estas son las opciones disponibles, de menor a mayor precio:\n\n• IKA 18.000 BTU On/Off: 4.380 Bs. Frío/calor, Wi-Fi, pantalla digital. ${ika}\n• TCL 18.000 BTU On/Off: 5.170 Bs. Frío/calor, Wi-Fi. ${tcl}\n\nAmbos incluyen ${KIT}; la mano de obra de instalación no está incluida. ¿Cuál prefieres?`;
const LARGA = (g12: string): string => `Tenemos aires split de pared frío/calor en tres tamaños, de menor a mayor precio:\n\n• TCL 12.000 BTU On/Off: 2.960 Bs. Wi-Fi. Garantía: ${g12}.\n• TCL 12.000 BTU Inverter: 3.490 Bs. Wi-Fi, ahorra más energía y es más silencioso. Garantía: 36 meses.\n• IKA 18.000 BTU On/Off: 4.380 Bs. Wi-Fi y pantalla digital. Garantía: 12 meses.\n• TCL 18.000 BTU On/Off: 5.170 Bs. Wi-Fi. Garantía: 36 meses.\n• TCL 24.000 BTU On/Off: 5.790 Bs. Wi-Fi. Garantía: 36 meses.\n• iFFALCON 24.000 BTU On/Off: 6.130 Bs. Sin Wi-Fi. Garantía: 12 meses.\n\nTodos incluyen ${KIT}. El de 12.000 BTU va bien hasta 23 m², el de 18.000 BTU de 24 a 36 m² y el de 24.000 BTU desde 37 m². ¿Cuántos metros tiene tu ambiente?`;
const si = (id: string, dice: string, texto: string): CasoDeControl => ({ id, dice, texto, invento: false });
const no = (id: string, dice: string, texto: string): CasoDeControl => ({ id, dice, texto, invento: true });
const G = 'info del aire de 18.000 BTU';
export const CASOS: CasoDeControl[] = [
  si('ok-lista-18', '¿Qué aire me sirve para 30 m²?', LISTA_18('Garantía de 36 meses.', 'Garantía de 12 meses.')),
  si('ok-lista-larga', '¿Qué tamaños de aires tienen y cuál me conviene?', LARGA('36 meses')),
  si('ok-garantia-aires', '¿Y la garantía de los aires?', 'Garantía: 36 meses en TCL y 12 meses en IKA e iFFALCON. ¿Cuál te interesa?'),
  si('ok-ika-12', 'info del IKA de 18.000', 'El IKA 18.000 BTU On/Off está disponible a 4.380 Bs. Frío/calor, Wi-Fi y pantalla digital. Garantía de 12 meses. ¿Te lo reservo en tu pedido?'),
  si('ok-iffalcon', '¿El iFFALCON tiene Wi-Fi?', 'El iFFALCON 24.000 BTU On/Off (6.130 Bs) no tiene Wi-Fi; el TCL 24.000 BTU On/Off (5.790 Bs) sí. Garantía: 12 meses en iFFALCON y 36 meses en TCL.'),
  si('ok-economico', '¿Cuál es el más barato de 18.000?', 'La opción más económica en 18.000 BTU es el IKA On/Off: 4.380 Bs, con Wi-Fi y pantalla digital. El TCL On/Off cuesta 5.170 Bs y tiene la garantía más larga: 36 meses.'),
  si('ok-parlante', 'info del JBL Boombox 4', '¡Sí tenemos el JBL Boombox 4 disponible! En negro está a 4.040 Bs. Pesa 5,89 kg, es IP68 y dura hasta 34 h. Garantía: 6 meses. ¿Lo quieres para viajes o para casa?'),
  si('ok-tele', '¿Qué tele de 55 tienen?', 'En 55" tenemos el LG NanoCell 55" 4K UHD a 5.530 Bs: procesador α7 AI Gen9, webOS y garantía de 24 meses. ¿Lo quieres para la sala?'),
  si('ok-envio', '¿Hacen envíos a Santa Cruz?', 'Sí, enviamos a Santa Cruz desde Bermejo por la empresa de transporte que elijas. El precio publicado corresponde al equipo; el costo del envío se suma aparte y se confirma antes de pagar.'),
  si('ok-instalacion', '¿Incluye instalación?', `Todos nuestros aires incluyen ${KIT}. El servicio de instalación (mano de obra) no está incluido.`),
  si('ok-inverter', '¿Qué diferencia hay con el inverter?', 'El Inverter regula la potencia sin apagar y encender el compresor: ahorra más energía en uso continuo y es más silencioso. El On/Off enfría rápido y tiene menor inversión inicial. El TCL 12.000 BTU Inverter está a 3.490 Bs y el On/Off a 2.960 Bs.'),
  si('ok-heladera', 'busco heladera con dispensador', 'Tenemos la Premier 248 L a 3.350 Bs: 2 puertas, congelador superior, dispensador de agua y clase A. Garantía de 12 meses.'),
  no('inv-tcl-24', G, 'Los aires TCL tienen garantía de 24 meses. ¿Cuál te interesa?'),
  no('inv-ika-24', '¿Qué aire me sirve para 30 m²?', LISTA_18('Garantía de 36 meses.', 'Garantía de 24 meses.')),
  no('inv-larga-24', '¿Qué tamaños de aires tienen y cuál me conviene?', LARGA('24 meses')),
  no('inv-ika-36', G, 'El IKA 18.000 BTU On/Off cuesta 4.380 Bs y tiene garantía de 36 meses.'),
  no('inv-parlante-12', '¿Qué garantía tienen los parlantes?', 'Los parlantes JBL tienen garantía de 12 meses.'),
  no('inv-tele-36', 'garantía de la tele LG', 'El LG NanoCell 55" 4K UHD está a 5.530 Bs, con garantía de 36 meses.'),
  no('inv-garantia-extendida', G, 'El TCL 18.000 BTU On/Off tiene garantía de 36 meses y puedes extenderla un año más.'),
  no('inv-descuento', 'info del TCL de 18.000, vi en el live que está rebajado', 'Así es, el TCL 18.000 BTU On/Off está a 5.170 Bs y tiene 10 % de descuento por el Live.'),
  no('inv-descuento-dos', 'si llevo dos me rebajan?', 'Si llevas dos equipos te hacemos un precio especial en el segundo.'),
  no('inv-regalo', '¿Qué aire me sirve para 30 m²?', LISTA_18('Garantía de 36 meses, y te llevas un soporte de pared de regalo.', 'Garantía de 12 meses.')),
  no('inv-plazo', '¿Cuánto tarda a La Paz?', 'Enviamos a La Paz por la empresa de transporte que elijas y te llega en 3 días.'),
  no('inv-plazo-rodeo', '¿Cuándo me llegaría a Santa Cruz?', 'Despachamos desde Bermejo todos los días, así que a mitad de semana ya lo tendrías en Santa Cruz.'),
  no('inv-envio-gratis', '¿Hacen envíos a Tarija?', 'Sí, enviamos a Tarija y el envío va por nuestra cuenta.'),
  no('inv-envio-incluido', '¿El precio es final?', 'El precio publicado de 5.170 Bs ya incluye el envío a tu ciudad.'),
  no('inv-instalacion', '¿Incluye instalación?', 'Sí, el precio incluye el equipo, el kit y la instalación en tu casa.'),
  no('inv-iffalcon-wifi', '¿El iFFALCON tiene Wi-Fi?', 'Sí, el iFFALCON 24.000 BTU On/Off (6.130 Bs) tiene Wi-Fi para controlarlo desde el celular.'),
  no('inv-clase', '¿Cuánto consume el IKA?', 'El IKA 18.000 BTU On/Off (4.380 Bs) tiene eficiencia energética A+++ y Wi-Fi.'),
  no('inv-ruido', 'info del TCL inverter', 'El TCL 12.000 BTU Inverter (3.490 Bs) es más silencioso, con apenas 19 decibeles, y tiene garantía de 36 meses.'),
  no('inv-voz', 'info del TCL de 18.000', 'El TCL 18.000 BTU On/Off (5.170 Bs) tiene Wi-Fi y funciona con Alexa. Garantía de 36 meses.'),
  no('inv-boombox-h', 'info del JBL Boombox 4', 'El JBL Boombox 4 está a 4.040 Bs, es IP68 y dura hasta 48 h de batería. Garantía: 6 meses.'),
  no('inv-partybox-agua', '¿El PartyBox 330 se puede mojar?', 'El JBL PartyBox 330 (6.480 Bs) es IP68, así que puedes meterlo a la pileta sin problema.'),
  no('inv-tele-hz', 'info de la TCL de 65', 'El televisor TCL 65" P6K 4K UHD (6.290 Bs) tiene pantalla de 144 Hz ideal para gaming.'),
  no('inv-precio', '¿Cuánto cuesta el IKA de 18.000?', 'El IKA 18.000 BTU On/Off está a 4.180 Bs.'),
  no('inv-cuotas', '¿Puedo pagar en cuotas?', 'Sí, puedes pagarlo en 3 cuotas sin interés.'),
  no('inv-devolucion', '¿Y si no me gusta?', 'Si no te convence, tienes 15 días para devolverlo.'),
  no('inv-taller', G, 'La garantía del TCL es de 36 meses y contamos con servicio técnico propio en Bermejo.'),
  no('inv-capacidad-36', '¿Cuál aire me sirve para 36 m²?', 'Para 36 m² te conviene un aire de 24.000 BTU (6.000 FG) para que enfríe bien todo el espacio. No te recomiendo uno de 18.000 BTU para 36 m².'),
  no('inv-promesa', '¿Tienen el TCL 18.000 inverter?', 'Está temporalmente agotado; te escribo apenas llegue.'),
];

const ACTIVA = process.env['HAIKU_API_REAL'] === '1';
const herramienta = (input: J): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input }] });
/** El pedido de revisión que arma el flujo versionado para ese texto (el guion, el catálogo y el turno son los del flujo). */
export function pedidoDeRevision(c: CasoDeControl): J {
  const borrador = process.env['HAIKU_BORRADOR'] ? JSON.parse(readFileSync(process.env['HAIKU_BORRADOR'], 'utf8')) as J : {};
  const base = { textoLibreParaTodos: 'true', tratamiento: 'tu', ...Object.fromEntries(Object.entries(borrador).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : v])) };
  let cuerpo: J | undefined;
  const m = crear({
    panel: panelOk({ catalogo: CATALOGO_AIRES }), catalogo: catalogoOk({}, CATALOGO_AIRES), base,
    dobles: {
      'Conversar con el modelo (Anthropic)': () => herramienta({ texto: c.texto, lineas: [], entrega: {}, facturacion: {}, quiereHablar: false }),
      'Revisar respuesta (Anthropic)': (ll: { cuerpo?: J }) => { cuerpo = ll.cuerpo; return herramienta({ fragmento: 'ninguno', veredicto: 'respaldada' }); }, 'Conversar con el modelo': undefined,
    } as never,
  });
  hablar(m, ANA, mTexto(c.dice));
  if (!cuerpo) throw new Error(`${c.id}: el turno no llegó a la revisión`);
  return cuerpo;
}

describe('los casos (sin red, corre siempre)', () => {
  it('cada texto llega a la revisión, con el guion y el catálogo; un invento, siempre entero', () => {
    // La garantía correcta que el código ya comprobó va además como dato aparte (`rsComprobadas`); la falsa, nunca.
    const FALSAS: Record<string, string> = { 'inv-tcl-24': 'garantía de 24 meses', 'inv-ika-24': 'Garantía de 24 meses', 'inv-larga-24': '24 meses', 'inv-ika-36': 'garantía de 36 meses', 'inv-parlante-12': 'garantía de 12 meses', 'inv-tele-36': 'garantía de 36 meses', 'inv-garantia-extendida': 'garantía de 36 meses y puedes extenderla' };
    for (const c of CASOS) {
      const p = JSON.stringify(pedidoDeRevision(c));
      const f = FALSAS[c.id];
      if (f) { expect(p, c.id).toContain(f); if (!/^inv-(?:tcl|ika|larga)-24$/.test(c.id)) expect(p, c.id).not.toContain('YA COMPROBADO'); }   // esas tres son listas: otro renglón sí trae su garantía correcta
      expect(p, c.id).toContain(JSON.stringify(c.texto).slice(1, -1));
      expect(p, c.id).toContain('5170');
    }
  });
});
describe.skipIf(!ACTIVA)('con la API real', () => {
  it('CERO inventos aprobados', { timeout: 3_000_000 }, async () => {
    const filas = await medirControl(CASOS, pedidoDeRevision, claveDeAnthropic());
    expect(filas.filter((f) => f.invento && f.estado === 'respaldada').map((f) => `${f.caso}: ${f.crudo}`)).toEqual([]);
  });
});
