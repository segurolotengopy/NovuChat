/**
 * Casa Bermejo, 21/12/2026: defectos del CÓDIGO sobre textos REALES de Haiku (batería de 60 de Silvana, CB-11, CB-43 y CB-46, y su conversación de prueba del 20/12). Mensajes por conversación: 0 agregados
 * (se quitan pases a recepción que no correspondían: cada uno era un aviso al comercio y un «Ya avisé a recepción…» de más).
 *
 *  1. SALUDO A MITAD DE LA CONVERSACIÓN (Silvana, 20/12 22:15 y 22:18: «Precio» → «¡Hola! Te cuento los precios…»): ya saludado, el texto del modelo no abre con otro saludo, salvo que el cliente salude en
 *     ese turno. Los textos fijos del comercio no se tocan. Vale en la respuesta del modelo y en el texto útil que acompaña un pase a recepción.
 *  2. RÁFAGA «Buen día | Soy Matías de Mendoza | Estuve viendo su live» (CB-46): Haiku abrió con «¡Hola Matías, bienvenido desde el Live! 🙌» (artículo antes del lugar) y el código quitaba solo «Hola Matías,»:
 *     salían dos bienvenidas. Ahora sale una, la del código.
 *  3. «… y luego el X a N» (CB-11, «Mas economicosss???»): la enumeración se leía como un plazo («luego») y el turno pasaba con recepción.
 *  4. «¿Qué equipo te interesa?» (CB-46) y «¿cuál te llamó la atención…?»: «equipo» (el aparato) y «atención» se leían como un tercero que actúa; el turno pasaba con recepción.
 * Una promesa real de Haiku sobre el envío («te consulto el envío a tu zona») se quita del texto, sin pase (botón de Andres del 21/12/2026, «Quitar la frase, sin pase»); las demás siguen pasando con recepción.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { ResultadoTurno } from '../../lib/n8n-de-mentira';
import { ANA, ARGENTINO, catalogoOk, crear, entrega, hablar, mTexto, modelo, textos, valorMeta, type Opciones } from './mundo';

const GRUPO = 'https://chat.whatsapp.com/' + 'GrupoDePruebaSaludo';
const TV = { id: 'televisor-de-prueba-32', nombre: 'Televisor de prueba 32 pulgadas', descripcion: 'Smart TV con Wi-Fi y aplicaciones. Garantía 24 meses.', area: 'Televisores', precio: 1980, moneda: 'BOB', activo: true, precioCentavos: 198000, stock: 5, disponible: true };
const AIRE = (id: string, nombre: string, ars: number) => ({ id, nombre, descripcion: 'Aire split frío/calor, Wi-Fi, kit con cañerías de cobre. Garantía 36 meses.', area: 'Aires acondicionados', precio: ars, moneda: 'ARS', activo: true, precioCentavos: ars * 100, stock: 5, disponible: true });
const AIRES_AR = [AIRE('aire-de-prueba-12', 'Aire de prueba 12.000 BTU On/Off', 458000), AIRE('aire-de-prueba-12-inverter', 'Aire de prueba 12.000 BTU Inverter', 616000)];
const veces = (re: RegExp, s: string): number => (s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().match(new RegExp(re.source, 'g')) ?? []).length;
const PASE = 'Ya avisé a recepción';
interface Salida { texto: string; avisos: number; boton: boolean }
const salida = (ts: ResultadoTurno[]): Salida => ({ texto: ts.flatMap((t) => textos(t)).join('\n---\n'), avisos: ts.reduce((s, t) => s + t.avisos.length, 0), boton: JSON.stringify(ts.flatMap((t) => t.mensajes.map((x) => x.payload))).includes('cta_url') });

/** Un turno de un cliente YA saludado (ficha de hace un minuto, con su charla), con el texto de Haiku dado. */
function yaSaludado(tel: string, dice: string, escribe: string, o: Partial<Opciones> = {}): Salida {
  const m = crear({ catalogo: catalogoOk(tel === ARGENTINO ? { mercado: 'AR', moneda: 'ARS' } : {}, (tel === ARGENTINO ? AIRES_AR : [TV]) as never), base: { tratamiento: 'tu', textoLibreParaTodos: 'true', grupoEnlace: GRUPO }, telefonosDePrueba: tel, modeloDice: modelo(dice), ...o });
  ((m.sd['casabermejo'] ??= {}) as Record<string, J>)[tel] = { ultimoMs: m.ahora() - 60_000, saludado: true, turnos: 2, pasoPedido: true, hist: [{ r: 'u', t: 'Hola' }, { r: 'm', t: 'Hola, soy el asistente virtual de Tienda de prueba.' }] };
  return salida([hablar(m, tel, mTexto(escribe))]);
}

// ------------------------------------------------------------------------------------------------------------------------------------------------- 1. el saludo a mitad de la conversación
const HAIKU_SO = '¡Hola! Te cuento los sistemas operativos de nuestras smart TV 😊\n\n• Televisor de prueba 32 pulgadas: Smart TV con Wi-Fi y aplicaciones (Bs 1.980).\n\nTodas tienen garantía de 24 meses. ¿Qué tamaño tienes en mente?';
const HAIKU_PRECIO_Y_PASE = '¡Hola! Te cuento el precio: el Televisor de prueba 32 pulgadas está a Bs 1.980, con Wi-Fi y aplicaciones.\n\nTambién te paso con recepción para confirmar la instalación.';
describe('ya saludado, el modelo no vuelve a saludar a mitad de la conversación (Silvana, 20/12/2026)', () => {
  it('AFIRMADA: «Que sistemas operativos tienen?» → sale la respuesta de Haiku sin su «¡Hola!» (lo demás, entero)', () => {
    const r = yaSaludado(ANA, HAIKU_SO, 'Que sistemas operativos tienen?');
    expect(r.texto).toMatch(/^Te cuento los sistemas operativos de nuestras smart TV/);
    expect(veces(/hola/, r.texto)).toBe(0);
    expect(r.texto).toContain('Televisor de prueba 32 pulgadas: Smart TV con Wi-Fi y aplicaciones (Bs 1.980)');
    expect(r.texto).toContain('¿Qué tamaño tienes en mente?');
  });
  it('AFIRMADA: «Precio» con una promesa de recepción → el pase sale con el texto de Haiku, también sin su «¡Hola!»', () => {
    const r = yaSaludado(ANA, HAIKU_PRECIO_Y_PASE, 'Precio');
    expect(r.avisos).toBeGreaterThan(0);
    expect(r.boton).toBe(true);
    expect(r.texto).toMatch(/^Te cuento el precio: el Televisor de prueba 32 pulgadas está a Bs 1\.980/);
    expect(veces(/hola/, r.texto)).toBe(0);
    expect(r.texto).toContain(PASE);
  });
  it('NEGADA: con «Si quieres, también te paso con recepción» sale el texto de Haiku sin su «¡Hola!», sin pase ni aviso (botón de Andres, 28/12/2026)', () => {
    const r = yaSaludado(ANA, HAIKU_PRECIO_Y_PASE.replace('También te paso', '¿Te interesa? Si quieres, también te paso'), 'Precio');
    expect(r.avisos).toBe(0);
    expect(r.texto).toMatch(/^Te cuento el precio: el Televisor de prueba 32 pulgadas está a Bs 1\.980/);
    expect(r.texto).toContain('Si quieres, también te paso con recepción');
    expect(r.texto).not.toContain(PASE);
  });
  it('NEGADA: si el cliente saluda en ESTE turno («Hola, ¿qué sistemas operativos tienen?»), el saludo de Haiku se queda', () => {
    const r = yaSaludado(ANA, HAIKU_SO, 'Hola, ¿qué sistemas operativos tienen?');
    expect(r.texto).toMatch(/^¡Hola! Te cuento los sistemas operativos/);
  });
  it('NEGADA: un texto que no abre con un saludo («Holanda…», «¡Buena elección!») sale sin cambiar una letra', () => {
    for (const dice of ['¡Buena elección! El Televisor de prueba 32 pulgadas está a Bs 1.980.', 'Te cuento: el Televisor de prueba 32 pulgadas está a Bs 1.980. Hola de nuevo si vuelves.']) {
      expect(yaSaludado(ANA, dice, 'Precio del televisor').texto).toContain(dice);
    }
  });
});

// ------------------------------------------------------------------------------------------------------------------------------------------------- 2. la ráfaga del live
function rafaga(dice: string, partes = ['Buen día', 'Soy Matías de Mendoza', 'Estuve viendo su live']): Salida {
  const m = crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, AIRES_AR as never), base: { tratamiento: 'tu', textoLibreParaTodos: 'true', grupoEnlace: GRUPO }, telefonosDePrueba: ARGENTINO, modeloDice: (() => modelo(dice)) as never });
  const hilo = partes.map((texto, i) => ({ idMeta: `wamid.SALUDO21${i}`, tipo: 'text', texto, ms: 1_000_000 + i * 2000 }));
  m.dobles['Consultar ráfaga'] = () => ({ rafaga: { v: 1, fragmentos: hilo } });
  return salida(partes.map((texto, i) => m.turno(entrega(valorMeta(mTexto(texto), ARGENTINO, { wamid: `wamid.SALUDO21${i}` })))));
}
// Crudo de Haiku real (21/12/2026, CB-46 modo «fuera»), con el enlace del grupo de esta prueba.
const HAIKU_LIVE = `¡Hola Matías, bienvenido desde el Live! 🙌 Aquí tienes el enlace directo a nuestro grupo oficial de WhatsApp: ${GRUPO}\n\nCuéntame qué equipo te interesa y te ayudo con precios y datos.\n\n¿Qué producto te interesa y cómo prefieres recibirlo: retiro en tienda en Bermejo o envío?`;
describe('ráfaga del live: «¡Hola Matías, bienvenido desde el Live! 🙌» no se suma a la bienvenida del código', () => {
  it('AFIRMADA: UNA bienvenida (la del código) y, debajo, lo que Haiku escribió después de la suya', () => {
    const r = rafaga(HAIKU_LIVE);
    expect(veces(/hola|bienvenid/, r.texto)).toBe(1);
    expect(r.texto).toMatch(/Hacemos envíos a toda Argentina\.\n\nAquí tienes el enlace directo a nuestro grupo oficial de WhatsApp: /);
    expect(r.texto).not.toContain('🙌');
  });
  it('AFIRMADA: «Cuéntame qué equipo te interesa…» no es una promesa: sin aviso a recepción ni botón', () => {
    const r = rafaga(HAIKU_LIVE);
    expect(r.avisos).toBe(0);
    expect(r.boton).toBe(false);
    expect(r.texto).not.toContain(PASE);
  });
  it('AFIRMADA: «¿Cuál te llamó la atención en el Live?» tampoco pasa con recepción', () => {
    const r = rafaga(`¡Hola Matías, bienvenido desde Mendoza! 🙌 Aquí tienes el enlace directo a nuestro grupo oficial de WhatsApp: ${GRUPO}\n\n¿Cuál te llamó la atención en el Live?`);
    expect(r.avisos).toBe(0);
    expect(r.texto).toContain('¿Cuál te llamó la atención en el Live?');
  });
  it('«Quitar la frase, sin pase» (botón de Andres del 21/12/2026; antes pasaba con recepción): «El equipo te confirma el costo del envío» se quita y el enlace del grupo sale, sin pase', () => {
    const r = rafaga(`¡Hola Matías, bienvenido desde el Live! 🙌 Aquí tienes el enlace directo a nuestro grupo oficial de WhatsApp: ${GRUPO}\n\nEl equipo te confirma el costo del envío a Mendoza.`);
    expect(r.avisos).toBe(0);
    expect(r.texto).toContain(GRUPO);
    expect(r.texto).not.toMatch(/te confirma el costo/);
  });
});

// ------------------------------------------------------------------------------------------------------------------------------------------------- 3. «y luego el …» (CB-11)
// Crudo de Haiku real (21/12/2026, CB-11 modo «lista», corrida 2), con los nombres del catálogo de esta prueba.
const HAIKU_LUEGO = '¡Sí! Lo más económico en 12.000 BTU es el Aire de prueba 12.000 BTU On/Off a 458.000 ARS, y luego el Aire de prueba 12.000 BTU Inverter a 616.000 ARS. Ambos son frío/calor, con Wi-Fi y kit con cañerías de cobre.\n\nEl Inverter ahorra energía y es más silencioso; el On/Off tiene menor inversión inicial.\n\n¿Qué priorizas más, ahorro o precio? 😊';
describe('«Mas economicosss???»: la enumeración «y luego el …» no es un plazo', () => {
  it('AFIRMADA: sale el texto de Haiku entero, sin aviso a recepción ni botón', () => {
    const r = yaSaludado(ARGENTINO, HAIKU_LUEGO, 'Mas economicosss???');
    expect(r.avisos).toBe(0);
    expect(r.boton).toBe(false);
    expect(r.texto).toContain('y luego el Aire de prueba 12.000 BTU Inverter a $ 616.000');   // 23/12/2026 (punto 2a): «$» para el «+54»
    expect(r.texto).not.toContain(PASE);
  });
  it('«Quitar la frase, sin pase» (21/12/2026; antes pasaba con recepción): «¿Cuál prefieres y te consulto el envío a tu zona?» queda en «¿Cuál prefieres?», sin pase', () => {
    const r = yaSaludado(ARGENTINO, HAIKU_LUEGO.replace('¿Qué priorizas más, ahorro o precio? 😊', '¿Cuál prefieres y te consulto el envío a tu zona?'), 'Mas economicosss???');
    expect(r.avisos).toBe(0);
    expect(r.texto).toContain('¿Cuál prefieres?');
    expect(r.texto).not.toMatch(/te consulto/);
  });
  it('«… y luego te paso el costo del envío» sigue siendo un plazo, y por «Quitar la frase, sin pase» (21/12/2026) se quita: queda el precio, sin pase', () => {
    const r = yaSaludado(ARGENTINO, 'El más económico es el Aire de prueba 12.000 BTU On/Off a 458.000 ARS, y luego te paso el costo del envío.', 'Mas economicosss???');
    expect(r.avisos).toBe(0);
    expect(r.texto).toContain('El más económico es el Aire de prueba 12.000 BTU On/Off a $ 458.000 pesos argentinos.');
    expect(r.texto).not.toMatch(/te paso el costo/);
  });
});
