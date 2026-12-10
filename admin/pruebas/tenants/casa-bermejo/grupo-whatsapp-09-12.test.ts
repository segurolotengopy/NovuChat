/**
 * GRUPO DE WHATSAPP (Emil, por Andres, 09/12/2026): «¿tienen grupo de WhatsApp?» lo contesta el CÓDIGO con UN mensaje: la imagen del QR del grupo
 * con el enlace en el pie (o el texto con el enlace si no hay imagen). 0 mensajes agregados: reemplaza la respuesta. Corre el JSON versionado con el n8n de mentira.
 * NEGADO: sin enlace configurado sigue el camino normal; una frase sin «grupo» no lo manda; el modelo no se llama.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, crear, hablar, mTexto, textos } from './mundo';

const ENLACE = 'https://chat.whatsapp.com/' + 'AbCdEfGhIjKlMnOp';
const IMAGEN = 'https://storage.googleapis.com/casabermejo-prod-medios/tenants/casa-bermejo/publico/medios/_whatsapp/grupo-whatsapp.png';
const tipoDe = (p: J): string => String(p['type']);

describe('grupo de WhatsApp', () => {
  for (const frase of ['¿Tienen grupo de WhatsApp?', 'hay grupo de wsp?', 'tienen algún grupo de whatsapp?']) {
    it(`«${frase}» → UNA imagen del QR con el enlace en el pie, sin modelo`, () => {
      let llamadas = 0;
      const m = crear({ base: { grupoEnlace: ENLACE, grupoImagen: IMAGEN }, modeloDice: (() => { llamadas++; return {} as J; }) as never });
      const t = hablar(m, ANA, mTexto(frase));
      expect(t.mensajes).toHaveLength(1);
      const p = t.mensajes[0]!.payload;
      expect(tipoDe(p)).toBe('image');
      const img = p['image'] as J;
      expect(img['link']).toBe(IMAGEN);
      expect(String(img['caption'])).toContain(ENLACE);
      expect(llamadas).toBe(0);
    });
  }
  it('con enlace y sin imagen: un texto con el enlace; en usted, «Únase»', () => {
    const t = hablar(crear({ base: { grupoEnlace: ENLACE, tratamiento: 'usted' } }), ANA, mTexto('¿Tienen grupo de WhatsApp?'));
    expect(t.mensajes).toHaveLength(1);
    expect(tipoDe(t.mensajes[0]!.payload)).toBe('text');
    expect(textos(t).join(' ')).toMatch(/Únase con este enlace/);
    expect(textos(t).join(' ')).toContain(ENLACE);
  });
});

describe('NEGADO: grupo de WhatsApp', () => {
  it('sin enlace configurado no se manda ningún grupo', () => {
    const t = hablar(crear({}), ANA, mTexto('¿Tienen grupo de WhatsApp?'));
    expect(JSON.stringify(t.mensajes.map((x) => x.payload))).not.toContain('chat.whatsapp.com');
    expect(t.mensajes.some((x) => tipoDe(x.payload) === 'image')).toBe(false);
  });
  for (const frase of ['¿Tienen WhatsApp de la tienda?', '¿Tienen grupo electrógeno?', 'hay algún grupo?']) {
    it(`«${frase}» (sin «grupo» o sin «WhatsApp») no lo manda`, () => {
      const t = hablar(crear({ base: { grupoEnlace: ENLACE, grupoImagen: IMAGEN } }), ANA, mTexto(frase));
      expect(JSON.stringify(t.mensajes.map((x) => x.payload))).not.toContain('chat.whatsapp.com');
    });
  }
});
