/**
 * «RESPONDE Y VUELVE A PEDIR» (botón de Andres, 21/12/2026). En los pasos de DATOS del cierre (departamento, ciudad, nombre/CI/celular) y en el resumen con «Confirmar pedido» / «Corregir datos»,
 * una PREGUNTA del cliente que el código no contesta se responde con el texto del modelo (por la misma redacción del texto libre) y, en el MISMO mensaje, el código repite el paso pendiente.
 * Reemplaza, solo para preguntas, la regla del 26/11/2026 («en los pasos de datos el texto del modelo no se envía»). El dato que el cliente DA sigue sin texto del modelo.
 * Cada caso afirma EXACTAMENTE UN mensaje saliente (0 mensajes agregados por conversación). Sin QR hasta tocar el botón.
 */
import { describe, expect, it } from 'vitest';
import { ANA, BETO, BILLETERA, CELULAR_BO, crear, hablar, mLista, modelo, mTexto, mToque, textoAlModelo, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type FichaT = { entrega: Record<string, string>; pide: string[] };
type Interactivo = { type: string; body?: { text: string }; action?: { buttons?: { reply: { id: string; title: string } }[]; sections?: { rows: { id: string }[] }[] } };
const ficha = (m: Mund): FichaT => (m.sd['casabermejo'] as Record<string, FichaT>)[ANA]!;
const interactivo = (t: Turno): Interactivo => (t.mensajes[0]!.payload['interactive'] ?? {}) as Interactivo;
const botones = (t: Turno): string[] => (interactivo(t).action?.buttons ?? []).map((b) => b.reply.title);
const hayQr = (t: Turno): boolean => t.mensajes.some((x) => x.tipo === 'image');
const cuerpo = (t: Turno): string => t.mensajes[0]!.cuerpo;

const RESPUESTA = 'Sí, la billetera es de cuero genuino.';
const PREG = '¿la billetera es de cuero?';
// El modelo: agrega la billetera en el primer turno; ante una pregunta contesta `dice` (con su propia pregunta al final); ante un dato devuelve un texto que NO debe salir.
function conModelo(dice: string, o: Opciones = {}): Mund {
  let n = 0;
  return crear({
    base: { textoLibreParaTodos: 'true' }, ...o,
    modeloDice: (ll) => { n++; if (n === 1) return modelo('Con gusto.', { lineas: BILLETERA }); return textoAlModelo(ll).includes('?') ? modelo(dice, { lineas: BILLETERA }) : modelo('TEXTO-DEL-MODELO-QUE-NO-SALE', { lineas: BILLETERA, entrega: /Ana/.test(textoAlModelo(ll)) ? { nombre: 'Ana Pérez' } : {} }); },
  });
}
const conEnvio = (dice: string, o: Opciones = {}): Mund => { const m = conModelo(dice, o); hablar(m, ANA, mTexto('quiero una billetera')); hablar(m, ANA, mToque('entrega:envio', 'Envío')); return m; };
const enCiudad = (dice: string, o: Opciones = {}): Mund => { const m = conEnvio(dice, o); hablar(m, ANA, mLista('dep:cb', 'Cochabamba')); return m; };
const en3Datos = (dice: string, o: Opciones = {}): Mund => { const m = enCiudad(dice, o); hablar(m, ANA, mTexto('Cochabamba, oficina Zona Sur')); return m; };
const enResumen = (dice: string, o: Opciones = {}): Mund => { const m = en3Datos(dice, o); hablar(m, ANA, mTexto('Ana Pérez 4412345 ' + CELULAR_BO)); return m; };
const DICE = RESPUESTA + ' ¿Cuál es tu ciudad?';

describe('una pregunta en medio del cierre: el asistente responde y el MISMO mensaje vuelve a pedir el paso', () => {
  it('1. paso de la ciudad: la respuesta y la pregunta de la ciudad del código (sin la pregunta del modelo); `pide` y la ciudad no cambian; luego «Cochabamba» se captura', () => {
    const m = enCiudad(DICE);
    const t = hablar(m, ANA, mTexto(PREG));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).toContain(RESPUESTA);
    expect(cuerpo(t)).toMatch(/ciudad/i);
    expect(cuerpo(t)).not.toContain('¿Cuál es tu ciudad?');
    expect(cuerpo(t).indexOf(RESPUESTA)).toBeLessThan(cuerpo(t).search(/ciudad/i));
    expect(ficha(m).pide).toEqual(['ciudad']);
    expect(ficha(m).entrega['ciudad']).toBe('');
    const t2 = hablar(m, ANA, mTexto('Cochabamba'));
    expect(t2.mensajes).toHaveLength(1);
    expect(ficha(m).entrega['ciudad']).toBe('Cochabamba');
  });
  it('2. paso del departamento: la respuesta y la lista de los 9 departamentos otra vez (un solo mensaje interactivo)', () => {
    const m = conEnvio(DICE);
    const t = hablar(m, ANA, mTexto(PREG));
    expect(t.mensajes).toHaveLength(1);
    expect(interactivo(t).type).toBe('list');
    expect(interactivo(t).body?.text).toContain(RESPUESTA);
    expect((interactivo(t).action?.sections ?? []).flatMap((s) => s.rows)).toHaveLength(9);
    expect(ficha(m).pide).toEqual(['departamento']);
  });
  it('3. paso de nombre, CI y celular: la respuesta y la pregunta de los 3 datos', () => {
    const m = en3Datos(DICE);
    const t = hablar(m, ANA, mTexto(PREG));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).toContain(RESPUESTA);
    expect(cuerpo(t)).toMatch(/nombre completo/i);
    expect(ficha(m).pide).toEqual(['nombre', 'documento', 'celular']);
    expect(hayQr(t)).toBe(false);
  });
  it('4. resumen ya visto (24/12/2026): la respuesta y UNA línea del pedido pendiente con «Confirmar pedido» y «Corregir datos»; sin QR', () => {
    const m = enResumen(DICE);
    const t = hablar(m, ANA, mTexto(PREG));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).toContain(RESPUESTA);
    expect(cuerpo(t)).toContain('Pedido pendiente de confirmar:');
    expect(cuerpo(t)).not.toContain('Datos de entrega');
    expect(botones(t)).toHaveLength(2);
    expect(botones(t).join(' ')).toMatch(/Confirmar pedido/);
    expect(botones(t).join(' ')).toMatch(/Corregir datos/);
    expect(hayQr(t)).toBe(false);
    expect(cuerpo(t).length).toBeLessThanOrEqual(1024);
  });
  it('5. el texto del modelo que da por tomado un dato o por confirmado el pedido NO sale: solo el paso', () => {
    const m = enCiudad('Anoté tu ciudad. Tu pedido está confirmado.');
    const t = hablar(m, ANA, mTexto(PREG));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).not.toMatch(/anot|confirmado/i);
    expect(cuerpo(t)).toMatch(/ciudad/i);
    expect(ficha(m).entrega['ciudad']).toBe('');
    const m2 = enResumen('Tu pedido está confirmado. Anoté tus datos.');
    const t2 = hablar(m2, ANA, mTexto(PREG));
    expect(cuerpo(t2)).not.toMatch(/anot|esta confirmado|está confirmado/i);
    expect(hayQr(t2)).toBe(false);
  });
  it('6. un monto que no está en el catálogo o en dólares: la redacción lo quita (no sale el monto)', () => {
    for (const dice of ['La billetera cuesta Bs 9.999 con envío gratis.', 'La billetera cuesta USD 50 con envío.', 'La billetera cuesta 80 dólares, es de cuero.']) {
      const m = enCiudad(dice);
      const t = hablar(m, ANA, mTexto(PREG));
      expect(t.mensajes).toHaveLength(1);
      expect(cuerpo(t)).not.toMatch(/9\.?999|USD|dólares|dolares|\b50\b|\b80\b/);
      expect(cuerpo(t)).toMatch(/ciudad/i);
    }
  });
  it('7. el modelo dice que no sabe: sigue pasando con recepción (aviso + botón), como hoy', () => {
    const m = enCiudad('No tengo esa información, lo consulto con recepción.');
    const t = hablar(m, ANA, mTexto(PREG));
    expect(t.avisos.length).toBeGreaterThanOrEqual(1);
    expect(t.mensajes).toHaveLength(1);
    expect(JSON.stringify(t.mensajes[0]!.payload)).toMatch(/cta_url|button/);
    expect(ficha(m).pide).toEqual(['ciudad']);
  });
  it('8. el cliente DA el dato («Cochabamba»): se captura y el texto del modelo no sale (26/11/2026 intacto)', () => {
    const m = enCiudad(DICE);
    const t = hablar(m, ANA, mTexto('Cochabamba'));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).not.toContain('TEXTO-DEL-MODELO-QUE-NO-SALE');
    expect(ficha(m).entrega['ciudad']).toBe('Cochabamba');
  });
  it('9. con el texto libre apagado para ese teléfono (fuera de la lista de prueba y sin `textoLibreParaTodos`): solo el paso, como en main', () => {
    const m = enCiudad(DICE, { base: {}, telefonosDePrueba: BETO });
    const t = hablar(m, ANA, mTexto(PREG));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).not.toContain(RESPUESTA);
    expect(cuerpo(t)).toMatch(/ciudad/i);
    expect(ficha(m).pide).toEqual(['ciudad']);
  });
  it('10. una respuesta larga en el resumen: el cuerpo cabe en 1024, se conservan solo oraciones enteras y la línea del pendiente con sus dos botones sigue completa', () => {
    const larga = Array.from({ length: 30 }, (_, i) => `La billetera es de cuero genuino con costuras reforzadas número ${i + 1}.`).join(' ');
    const m = enResumen(larga);
    const t = hablar(m, ANA, mTexto(PREG));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t).length).toBeLessThanOrEqual(1024);
    expect(botones(t).join(' ')).toMatch(/Corregir datos/);
    expect(cuerpo(t)).toContain('Pedido pendiente de confirmar:');
    expect(cuerpo(t)).toMatch(/La billetera es de cuero genuino con costuras reforzadas número 1\./);
    expect(cuerpo(t)).not.toMatch(/…/);
    expect(hayQr(t)).toBe(false);
  });
  it('10b. una respuesta larga en el paso de la ciudad: queda en oraciones enteras y el paso sigue al final', () => {
    const larga = Array.from({ length: 40 }, (_, i) => `La billetera es de cuero genuino con costuras reforzadas número ${i + 1}.`).join(' ');
    const m = enCiudad(larga);
    const t = hablar(m, ANA, mTexto(PREG));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t).length).toBeLessThanOrEqual(1024);
    expect(cuerpo(t)).toMatch(/número \d+\.\n\n¿Cuál es la ciudad de destino\?/);   // la respuesta termina en una oración entera y el paso del código sigue completo
  });
  it('11. en el cierre no sale lo que el modelo diga del envío ni un plazo (revisión del PR #1400): «gratis», «sin costo», «llega en 2 días»; la respuesta útil sí sale', () => {
    const dice = RESPUESTA + ' El envío es gratis. Llega en 2 días hábiles. La entrega no tiene costo. En 24 horas la tienes.';
    for (const m of [enCiudad(dice), enResumen(dice)]) {
      const t = hablar(m, ANA, mTexto(PREG));
      expect(t.mensajes).toHaveLength(1);
      expect(cuerpo(t)).toContain(RESPUESTA);
      for (const no of ['El envío es gratis', 'Llega en 2 días', 'La entrega no tiene costo', 'En 24 horas']) expect(cuerpo(t)).not.toContain(no);
      expect(hayQr(t)).toBe(false);
    }
  });
  it('11b. si el modelo SOLO habla del envío o de un plazo, sale solo el paso, como en main', () => {
    // (Una GESTIÓN con plazo, «te la mandamos hoy mismo», no pasa por aquí: pasa con recepción por la regla de siempre, igual que en lo publicado.)
    const m = enCiudad('El envío es gratis. Llega en 2 días hábiles.');
    const t = hablar(m, ANA, mTexto(PREG));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).not.toMatch(/gratis|2 días/i);
    expect(cuerpo(t)).toMatch(/ciudad/i);
    expect(ficha(m).pide).toEqual(['ciudad']);
  });
  it('11c. ronda 2 de la revisión: un costo, un «gratis» o un plazo que NO hablan de entregar sí salen («de 9 a 18 horas», el grabado gratis, un cambio sin costo, «llegó hace una semana al local»)', () => {
    for (const extra of ['Atendemos de lunes a viernes de 9 a 18 horas.', 'El grabado de iniciales es gratis.', 'El cambio de talla es sin costo dentro de 7 días.', 'El producto llegó hace una semana al local.']) {
      const m = enCiudad(RESPUESTA + ' ' + extra);
      const t = hablar(m, ANA, mTexto(PREG));
      expect(t.mensajes).toHaveLength(1);
      expect(cuerpo(t), extra).toContain(RESPUESTA);
      expect(cuerpo(t), extra).toContain(extra);
      expect(cuerpo(t)).toMatch(/ciudad/i);
    }
  });
  it('11f. prueba real por WhatsApp (21/12/2026): la respuesta de Haiku con «(el precio es del equipo; el envío se suma aparte y se confirma antes de pagar)» ya no pasa con recepción: responde y vuelve a pedir la ciudad', () => {
    const REAL = '¡Sí! La billetera tiene resistencia al agua y al polvo IP68, así que aguanta bien salpicaduras y lluvia. Tiene garantía de 6 meses.\n\nTu pedido es la billetera (el precio es del equipo; el envío se suma aparte y se confirma antes de pagar). Para cerrar el envío me falta la ciudad de destino en Cochabamba, y tu nombre completo, CI y celular. ¿Me los compartes?';
    const m = enCiudad(REAL);
    const t = hablar(m, ANA, mTexto('¿la billetera es resistente al agua?'));
    expect(t.mensajes).toHaveLength(1);
    expect(t.avisos).toHaveLength(0);
    expect(cuerpo(t)).toContain('IP68');
    expect(cuerpo(t)).toMatch(/ciudad/i);
    expect(cuerpo(t)).not.toContain('Ya avisé a recepción');
    expect(ficha(m).pide).toEqual(['ciudad']);
  });
  it('11e. «Quitar la frase, sin pase» (botón de Andres del 21/12/2026; antes pasaba con recepción): una GESTIÓN con el envío se quita, sin pase; no sale el costo ni el plazo inventados y el mismo mensaje vuelve a pedir el paso', () => {
    for (const m of [enCiudad('El envío es gratis y te la mandamos hoy mismo.'), enCiudad(RESPUESTA + ' El envío es gratis y te la mandamos hoy mismo.'), enCiudad(RESPUESTA + ' El envío a Tarija cuesta Bs 80 y te lo coordino.')]) {
      const t = hablar(m, ANA, mTexto(PREG));
      expect(t.mensajes).toHaveLength(1);
      expect(t.avisos).toHaveLength(0);
      expect(cuerpo(t)).not.toMatch(/gratis|hoy mismo|Bs 80|te lo coordino|te la mandamos/i);
      expect(cuerpo(t)).toMatch(/ciudad/i);
    }
  });
  it('11d. ronda 2 de la revisión: la oración que se apoya en una quitada («Además incluye la caja.») tampoco sale; la respuesta útil sí', () => {
    const m = enCiudad(RESPUESTA + ' El envío es gratis. Además incluye la caja.');
    const t = hablar(m, ANA, mTexto(PREG));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).toContain(RESPUESTA);
    expect(cuerpo(t)).not.toMatch(/gratis|incluye la caja/i);
    expect(cuerpo(t)).toMatch(/ciudad/i);
  });
});
