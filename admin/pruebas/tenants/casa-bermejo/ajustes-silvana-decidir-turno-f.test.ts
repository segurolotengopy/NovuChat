/**
 * AJUSTES DE SILVANA EN «DECIDIR TURNO» (17/12/2026, botón de Andres; E5/E6, agente F). Corre el JSON versionado con el n8n de mentira; cada caso de la batería de Silvana que toca este nodo
 * lleva su prueba que AFIRMA y la que NIEGA. Datos ficticios: ningún teléfono, enlace ni nombre real (el repositorio es público).
 *   n.º 2  la «Nota:» del carrito web va al modelo (el pedido lo sigue armando el código);
 *   n.º 3  el grupo de WhatsApp: disparadores como dato y ampliados; el pedido compuesto va al modelo con el enlace antepuesto;
 *   n.º 4  contra entrega, crédito o cuotas y tarjeta pasan con recepción (aviso + botón); por mayor, como volumen; «¿aceptan transferencia?» no;
 *   n.º 5  el catálogo por código solo ante un pedido puro de menú; lo demás va al modelo;
 *   «persona real» casos a-d (la identidad la decide `ctPideIdentidad` de core).
 * LOS DATOS NUEVOS viven en `admin/scripts/datos/casa-bermejo/fragmentos/F.json` hasta que el integrador los junte en `config-base.json`: esta suite los superpone en «Config base» (los mismos valores), así corre igual antes y después de juntarlos.
 * MENSAJES POR CONVERSACIÓN: 0 agregados (cada caso reemplaza la respuesta que ya salía); el carrito con nota hace UNA llamada más al modelo, no un mensaje.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { RAIZ_REPO } from '../../core/fuente-vm';
// @ts-expect-error — el módulo común es un .mjs
import { WEBHOOK_DEL_CARRITO } from '../../../../Flujos/src/modulos/catalogo-web/carrito-del-catalogo.mjs';
import { electro } from './catalogo-electro';
import { ANA, PID, catalogoOk, crear, hablar, modelo, mTexto, textoAlModelo, textos, type Opciones } from './mundo';

const DATOS = join(RAIZ_REPO, 'admin/scripts/datos/casa-bermejo');
const BASE = JSON.parse(readFileSync(join(DATOS, 'config-base.json'), 'utf8')) as Record<string, J>;
const F = JSON.parse(readFileSync(join(DATOS, 'fragmentos/F.json'), 'utf8')) as Record<string, J>;
/** «Config base» con el fragmento F superpuesto (cada clave como texto JSON, igual que la escribe el lector común). */
const CON_F: Record<string, string> = Object.fromEntries(Object.keys(F).map((k) => [k, JSON.stringify({ ...(BASE[k] as J), ...(F[k] as J) })]));
const ENLACE = 'https://chat.whatsapp.com/' + 'GrupoDePrueba0';
const NUNCA_ACREDITADO = /acreditad|pago verificado|verificamos tu pago|recibimos tu pago/i;

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
/** Un mundo con el catálogo de electro, los datos de F y un modelo que cuenta sus llamadas y guarda lo que recibió. */
function mundo(o: Opciones = {}): { m: Mund; llamadas: string[] } {
  const llamadas: string[] = [];
  const m = crear({ catalogo: catalogoOk({}, electro()), modeloDice: ((ll: LlamadaDoble) => { llamadas.push(textoAlModelo(ll)); return modelo('Con gusto.'); }) as never, ...o, base: { ...CON_F, ...(o.base ?? {}) } });
  return { m, llamadas };
}
const pasaConRecepcion = (t: Turno): boolean => t.avisos.length === 1 && JSON.stringify(t.mensajes.map((x) => x.payload)).includes('cta_url');
const cuerpos = (t: Turno): string => textos(t).join(' | ');

describe('n.º 3 · grupo de WhatsApp (disparadores como dato)', () => {
  for (const frase of ['Me pasas el link del grupo', 'Quiero unirme al grupo', 'agregame al grupo', '¿Tienen grupo de WhatsApp?', 'pasame el enlace del grupo']) {
    it(`AFIRMA: «${frase}» → el enlace del grupo por código, sin modelo ni categorías (caso 5 de la batería)`, () => {
      const { m, llamadas } = mundo({ base: { grupoEnlace: ENLACE } });
      const t = hablar(m, ANA, mTexto(frase));
      expect(t.mensajes).toHaveLength(1);
      expect(cuerpos(t)).toContain(ENLACE);
      expect(cuerpos(t)).not.toMatch(/Televisores.*Aires|categor/i);
      expect(llamadas).toHaveLength(0);
    });
  }
  it('AFIRMA: el pedido compuesto («vengo del live, me pasas el link del grupo y precios de aires») va al modelo y el enlace sale antepuesto en el MISMO mensaje', () => {
    const { m, llamadas } = mundo({ base: { grupoEnlace: ENLACE } });
    const t = hablar(m, ANA, mTexto('vengo del live, me pasas el link del grupo y precios de aires 12 btu'));
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]).toMatch(/precios de aires/);
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpos(t)).toContain(ENLACE);
  });
  it('NEGADO: «¿tienen grupo electrógeno?», «hay algún grupo?» y «agregame dos parlantes» no mandan el grupo; sin enlace cargado tampoco', () => {
    for (const frase of ['¿Tienen grupo electrógeno?', 'hay algún grupo?', 'agregame dos parlantes']) {
      const t = hablar(mundo({ base: { grupoEnlace: ENLACE } }).m, ANA, mTexto(frase));
      expect(cuerpos(t), frase).not.toContain(ENLACE);
    }
    expect(cuerpos(hablar(mundo().m, ANA, mTexto('Me pasas el link del grupo')))).not.toContain('chat.whatsapp.com');
  });
});

describe('n.º 4 · pagos especiales a recepción', () => {
  for (const frase of ['Puedo pagar contra entrega o con tarjeta?', '¿venden a crédito?', '¿se puede en cuotas?', 'pago al recibir?']) {
    it(`AFIRMA: «${frase}» → pasa con recepción (aviso + botón), sin modelo y sin «acreditado» (caso 10)`, () => {
      const { m, llamadas } = mundo();
      const t = hablar(m, ANA, mTexto(frase));
      expect(pasaConRecepcion(t)).toBe(true);
      expect(cuerpos(t)).toMatch(/una persona del equipo/);
      expect(cuerpos(t)).not.toMatch(NUNCA_ACREDITADO);
      expect(llamadas).toHaveLength(0);
    });
  }
  it('AFIRMA: «Hola parlantes lidimi x mayor» → pasa con recepción como pedido por volumen (caso 4)', () => {
    const { m } = mundo();
    const t = hablar(m, ANA, mTexto('Hola parlantes lidimi x mayor'));
    expect(pasaConRecepcion(t)).toBe(true);
    expect(cuerpos(t)).toMatch(/por volumen/);
  });
  it('NEGADO: «¿Aceptan transferencia?», «¿el parlante lee tarjeta SD?» y «el de mayor tamaño» no son un pago especial (siguen su camino de siempre)', () => {
    for (const frase of ['Aceptan transferencia?', '¿el parlante lee tarjeta SD?', 'quiero el parlante de mayor tamaño']) {
      const t = hablar(mundo().m, ANA, mTexto(frase));
      expect(cuerpos(t), frase).not.toMatch(/contra entrega|por volumen/);
    }
  });
});

describe('n.º 5 · el catálogo por código solo ante un pedido puro de menú', () => {
  for (const frase of ['Aires de 12 btu convencional e inverter, más económicos?', 'Qué costo tiene el pasero? El precio de la web es final?', 'Precio del parlante en peso o dólar', 'Buenos Aires']) {
    it(`AFIRMA: «${frase}» va al modelo con el texto entero (casos 1, 6, 7 y 13)`, () => {
      const { m, llamadas } = mundo();
      hablar(m, ANA, mTexto(frase));
      expect(llamadas, frase).toHaveLength(1);
      expect(llamadas[0]).toContain(frase.slice(0, 12));
    });
  }
  for (const frase of ['me pasás el catálogo', 'qué categorías tienen', '¿qué televisores tienen?', '¿Qué televisores tienen y a qué precio?']) {
    it(`NEGADO: «${frase}» (pedido de menú) sigue por código, sin modelo`, () => {
      const { m, llamadas } = mundo();
      const t = hablar(m, ANA, mTexto(frase));
      expect(llamadas).toHaveLength(0);
      expect(t.mensajes.length).toBeGreaterThan(0);
    });
  }
});

describe('n.º 5 · casos 3 y 4 («Silvana prevalece», orden de Andres del 18/12/2026)', () => {
  for (const frase of ['Hola precio de parlantes .bicicletas. tv 55tcl', '¿tienen bicicletas?', 'Jbl boombox 4']) {
    it(`AFIRMA: «${frase}» va al modelo con el texto entero (algo que no figura no es un pedido de menú)`, () => {
      const { m, llamadas } = mundo();
      const t = hablar(m, ANA, mTexto(frase));
      expect(llamadas, frase).toHaveLength(1);
      expect(llamadas[0]).toContain(frase.slice(0, 12));
      expect(t.avisos).toHaveLength(0);
      expect(cuerpos(t)).not.toMatch(NUNCA_ACREDITADO);
    });
  }
  it('NEGADO: «¿qué televisores tienen?» (una categoría que sí hay) sigue por código', () => {
    const { m, llamadas } = mundo();
    hablar(m, ANA, mTexto('¿qué televisores tienen?'));
    expect(llamadas).toHaveLength(0);
  });
});

describe('n.º 2 · la «Nota:» del carrito web va al modelo', () => {
  const cabeceras = (m: Mund): J => ({ 'x-novuchat-numero': PID, 'x-novuchat-timestamp': String(m.ahora()), 'x-novuchat-signature': `sha256=${'0'.repeat(64)}` });
  let seq = 0;
  const cuerpo = (nota: string): J => ({
    tipo: 'carrito', tenantId: 'casa-bermejo', telefono: ANA, accion: 'responder', pedidoId: `cat_f_${++seq}`, conversacionId: `wa_${ANA}`, ventanaAbierta: true,
    items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 1, subtotal: 450, precioCentavos: 45000 }],
    total: 450, moneda: 'BOB', mercado: 'BO', catalogo: 'externo', entrega: 'retiro', costoEnvio: 0, direccion: '', nota, descartados: [],
  });
  const enviar = (m: Mund, body: J): Turno => m.turno({ headers: cabeceras(m), body }, { via: WEBHOOK_DEL_CARRITO, tolerarFallo: true });
  it('AFIRMA: con «Nota: Hacen envío a Santiago del Estero?» el modelo recibe la nota como texto del cliente (caso 8)', () => {
    const llamadas: string[] = [];
    const m = crear({ modeloDice: ((ll: LlamadaDoble) => { llamadas.push(textoAlModelo(ll)); return modelo('Con gusto.'); }) as never, base: CON_F });
    const t = enviar(m, cuerpo('Hacen envío a Santiago del Estero?'));
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]).toContain('con esta nota para la tienda: Hacen envío a Santiago del Estero?');
    expect(t.mensajes.length).toBeGreaterThan(0);
    expect(cuerpos(t)).not.toMatch(NUNCA_ACREDITADO);
  });
  it('NEGADO: sin nota el carrito no llama al modelo (como siempre)', () => {
    const llamadas: string[] = [];
    const m = crear({ modeloDice: ((ll: LlamadaDoble) => { llamadas.push(textoAlModelo(ll)); return modelo('Con gusto.'); }) as never, base: CON_F });
    enviar(m, cuerpo(''));
    expect(llamadas).toHaveLength(0);
  });
});

describe('«persona real» (casos a-d)', () => {
  const PIDE_PERSONA = ['hablar con un humano', 'pásame con una persona de verdad', 'necesito ayuda de una persona real'];
  for (const frase of PIDE_PERSONA) {
    it(`a) «${frase}» → pasa con recepción (aviso + botón)`, () => {
      const t = hablar(mundo().m, ANA, mTexto(frase));
      expect(pasaConRecepcion(t)).toBe(true);
      expect(cuerpos(t)).not.toMatch(/inteligencia artificial/);
    });
  }
  // a1) Con la variante de core `ctPideIdentidadAmplia` (18/12/2026, opt-in): «persona real» suelto es un PEDIDO de una persona, no la pregunta por la identidad.
  for (const frase of ['quiero hablar con una persona real', 'Quiero hablar con una persona']) {
    it(`a1) «${frase}» → pasa con recepción: aviso + botón «Escribir a recepción», sin la respuesta de identidad`, () => {
      const { m, llamadas } = mundo();
      const t = hablar(m, ANA, mTexto(frase));
      expect(pasaConRecepcion(t)).toBe(true);
      expect(cuerpos(t)).not.toMatch(/inteligencia artificial/);
      expect(llamadas).toHaveLength(0);
    });
  }
  it('a1) NEGADO: «¿hablo con una persona o con una inteligencia artificial?» es la pregunta por la identidad: responde que es un asistente virtual, sin pasar con recepción', () => {
    const t = hablar(mundo().m, ANA, mTexto('¿hablo con una persona o con una inteligencia artificial?'));
    expect(cuerpos(t)).toMatch(/inteligencia artificial/);
    expect(t.avisos).toHaveLength(0);
  });
  it('a1) la promesa del texto de identidad se cumple: tras «Soy el asistente virtual… escríbeme «quiero hablar con una persona» y aviso a recepción», escribirlo pasa con recepción (aviso + botón)', () => {
    const { m } = mundo();
    const id = hablar(m, ANA, mTexto('¿eres un bot?'));
    expect(cuerpos(id)).toMatch(/quiero hablar con una persona/);
    const t = hablar(m, ANA, mTexto('quiero hablar con una persona'));
    expect(pasaConRecepcion(t)).toBe(true);
  });
  for (const frase of ['¿esta oferta es real?', '¿es real el precio?', '¿la tienda es real?']) {
    it(`b) NEGADO: «${frase}» no da la identidad ni pasa con recepción`, () => {
      const t = hablar(mundo().m, ANA, mTexto(frase));
      expect(cuerpos(t)).not.toMatch(/inteligencia artificial/);
      expect(t.avisos).toHaveLength(0);
    });
  }
  for (const frase of ['¿eres una persona real?', '¿eres un bot?', '¿eres un humano?', 'eres humano?', '¿hablo con una IA?', '¿estoy hablando con una persona real?']) {
    it(`c) «${frase}» → dice «inteligencia artificial», sin aviso a recepción y sin «lo paso con recepción»`, () => {
      const { m, llamadas } = mundo();
      const t = hablar(m, ANA, mTexto(frase));
      expect(cuerpos(t)).toMatch(/inteligencia artificial/);
      expect(cuerpos(t)).toMatch(/quiero hablar con una persona/);
      expect(cuerpos(t)).not.toMatch(/lo paso con recepción/);
      expect(t.avisos).toHaveLength(0);
      expect(llamadas).toHaveLength(0);
    });
  }
  it('d) «quiero hablar con una persona» (la frase que invita el texto) → pasa con recepción (aviso + botón)', () => {
    const t = hablar(mundo().m, ANA, mTexto('quiero hablar con una persona'));
    expect(pasaConRecepcion(t)).toBe(true);
  });
});
