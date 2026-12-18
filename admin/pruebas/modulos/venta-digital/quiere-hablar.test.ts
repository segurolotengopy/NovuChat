/**
 * Módulo venta-digital · `vdQuiereHablar` (motor.js): deriva a recepción solo un PEDIDO de hablar con una persona, no una mención («la encargada me dijo que…»).
 * Función pura sobre el texto ya normalizado (minúsculas, sin tildes). Sin texto ni nombre de cliente.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO } from '../../core/fuente-vm';

const MOTOR = readFileSync(join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital/motor.js'), 'utf8');
// Solo la función y sus constantes (el resto de `motor.js` necesita las demás librerías): del primer `VD_QH_PERSONA` hasta el cierre de `vdQuiereHablar`.
const INICIO = MOTOR.indexOf('const VD_QH_MAIN');
const FIN = MOTOR.indexOf('\n}\n', MOTOR.indexOf('function vdQuiereHablar')) + 3;
const quiere = vm.runInNewContext(`${MOTOR.slice(INICIO, FIN)}\n(vdQuiereHablar);`, Object.create(null)) as (n: unknown) => boolean;

const PIDEN = [
  'quiero hablar con un asesor', 'hablar con alguien', 'pasame con la encargada', 'necesito un asesor', 'comunicame con recepcion', 'que me llamen', 'llamenme',
  'atencion al cliente', 'asesor', 'recepcion por favor', 'un asesor?', 'encargada porfa', 'quiero hablar con una persona', 'hola, quiero hablar con la encargada',
  'quisiera hablar con un humano', 'pasenme con un asesor por favor', 'necesito hablar con recepcion', 'quiero una asesora', 'hola asesor', 'encargado', 'me pueden pasar con alguien? quiero hablar con una persona',
  'quiero que me llamen', 'conectame con un vendedor', 'quiero hablar con una persona real',
];
const NO_PIDEN = [
  'la encargada me dijo que el envio sale manana', 'ya hable con el asesor y me dio el precio', 'el asesor me paso este link', 'en recepcion me dijeron que tenian talla m',
  'mi encargado de compras quiere 3', 'la asesora me dijo que costaba 120', 'hable con la encargada ayer y quedamos en el precio', 'segun el asesor la talla m me queda bien',
  'me atendio la encargada y me dio el catalogo', 'el encargado de la tienda me envio la foto', 'dejo el paquete en recepcion', 'mi asesor dice que me conviene el rojo',
  'la recepcion del edificio recibio mi paquete', 'me dijeron en recepcion que ya llego',
  'hola quiero 3 pares de la talla m', 'la encargada me dijo que pasaba por mi pedido el jueves', '', 'quiero comprar una chompa',
];

// La regex de main (origin/main antes de este cambio), para el comparador, y el normalizador del turno (minúsculas, sin tildes ni signos).
const main = (n: string): boolean => /\b(hablar con (una |un )?(persona|humano|asesor|asesora|encargado|encargada|vendedor|vendedora|alguien|recepcion)|asesor|asesora|encargad[oa]|recepcion|atencion al cliente|que me llamen|llamenme|llamarme)\b/.test(n);
const norm = (t: string): string => t.normalize('NFKC').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Menciones narrativas (la persona actuó en el pasado o es un tercero) que main derivaba sin que el cliente lo pidiera: ahora siguen al modelo.
// Con la regla de duda, una frase narrada con «quiero/necesito» o «por favor» vuelve a derivar como en main (p. ej. «quiero el modelo que me recomendó el asesor»): no hay regresión frente a main.
const NARRATIVOS_ESPERADOS = [
  'la encargada me dijo que el envío sale mañana', 'ya hablé con el asesor y me dio el precio', 'el asesor me pasó este link', 'la asesora me dijo que costaba 120', 'mi encargado de compras quiere 3', 'segun la encargada ya llegó',
  'hablé con recepción', 'la encargada quiere hablar conmigo', 'la encargada quiere que le mande el comprobante',
  'dejé el comprobante en recepción hace rato', 'hable con el asesor', 'ya hable con el asesor', 'la encargada me envió una foto borrosa', 'mi asesor de ventas me dijo que hoy llega', 'mi encargada de compras quiere 3 docenas', 'según la encargada mañana llega',
];
// Pedidos nuevos que main no derivaba.
const ADICIONES_ESPERADAS = ['eres un bot? quiero una persona', 'quiero un humano', 'quiero hablar con el vendedor'];

describe('venta-digital · vdQuiereHablar: solo un pedido real de hablar con una persona', () => {
  it.each(PIDEN)('deriva: «%s»', (t) => { expect(quiere(t)).toBe(true); });
  it.each(NO_PIDEN)('NEGADO, sigue al modelo: «%s»', (t) => { expect(quiere(t)).toBe(false); });
  it('tolera un valor que no es texto', () => { expect(quiere(undefined)).toBe(false); expect(quiere(null)).toBe(false); });
  it('MIXTO: una narrativa con un pedido explícito en la misma frase DERIVA (el pedido gana)', () => {
    for (const t of ['la encargada me dijo que el envio sale manana, quiero hablar con ella', 'el asesor me paso este link pero pasame con un asesor', 'la encargada me dijo que si, necesito hablar con una persona'])
      expect(quiere(t), t).toBe(true);
  });
  it('REGRESIÓN (revisión ronda 1): pedidos de usted, con «a», de tercera persona y mensajes cortos que main derivaba siguen derivando', () => {
    for (const c of ['me comunica con la encargada', 'comuniqueme con un asesor', 'paseme con la encargada', 'me pasan con la encargada', 'me puede pasar con la encargada', 'me atiende un asesor?', 'pasame a un asesor', 'derivame a recepcion',
      'que me contacte un asesor', 'que me escriba un asesor', 'quiero ser atendido por un asesor', 'esta la encargada?', 'se encuentra la encargada?', 'la encargada esta?', 'necesito ayuda de un asesor', 'numero de la encargada', 'whatsapp de la encargada',
      'contacto de recepcion', 'recepcion porfavor', 'hola buenas tardes, un asesor por favor', 'asesor de ventas', 'asesor de ventas por favor']) expect(quiere(norm(c)), c).toBe(true);
  });
  it('COMPARADOR contra main: todo caso de la lista que main derivaba sigue derivando, salvo los NARRATIVOS_ESPERADOS; y solo cambian de lado esos y las ADICIONES_ESPERADAS', () => {
    const casos = readFileSync(join(RAIZ_REPO, 'admin/pruebas/modulos/venta-digital/fixtures/quiere-hablar-casos.txt'), 'utf8').split('\n').filter(Boolean);
    expect(casos.length).toBeGreaterThanOrEqual(240);
    const cambiaron = casos.filter((c) => main(norm(c)) !== quiere(norm(c)));
    const perdidos = cambiaron.filter((c) => main(norm(c)));
    const ganados = cambiaron.filter((c) => !main(norm(c)));
    // Las 40 frases mixtas (narrada + pedido, también las 6 dudosas que main derivaba) y «no me contesta/responde» DERIVAN todas.
    for (const c of casos.slice(150, 190)) expect(quiere(norm(c)), c).toBe(true);
    for (const c of ['la encargada no me responde', 'el asesor no me contesta', 'la encargada no me contesta', 'la asesora no me atiende']) expect(quiere(norm(c)), c).toBe(true);
    expect(perdidos.sort()).toEqual([...NARRATIVOS_ESPERADOS].sort());
    expect(ganados.sort()).toEqual([...ADICIONES_ESPERADAS].sort());
  });
  it('hay al menos 15 casos de cada lado', () => { expect(PIDEN.length).toBeGreaterThanOrEqual(15); expect(NO_PIDEN.length).toBeGreaterThanOrEqual(15); });
});
