/**
 * WALISUMA, LA FICHA VIGENTE DEL ANUNCIO EN EL FLUJO (módulo `campanas`, 23/12/2026). Corre el JSON versionado de producción: el relé es un doble.
 * La ficha entra al modelo como UN bloque de datos en la última entrada de usuario, nunca en el sistema; sin respuesta útil el turno sigue con el `referral`.
 * Mensajes por conversación agregados: 0.
 */
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, modelo, mTexto, panelOk, PRUEBA, textos, type Opciones } from './mundo';

type J = Record<string, unknown>;
const NODO = 'Ficha del anuncio';
const ABRE = '<<<ANUNCIO';
const ID = '9'.repeat(12);
const TEXTO = 'Quiero regalar algo a mi madre';
const referral = (extra: J = {}): J => ({ source_id: ID, source_type: 'ad', headline: 'Titular del mensaje', body: 'Cuerpo del mensaje', ...extra });
const ficha = (creativo: J) => () => ({ statusCode: 200, body: { version: 1, anuncio: { id: ID, nombre: 'interno de campaña' }, creativo } });

interface Corrida { t: ReturnType<typeof hablar>; cuerpos: J[] }
/** Un turno con anuncio: guarda cada cuerpo que llegó al modelo. */
function turno(op: Opciones & { ref?: J | null; texto?: string; respuesta?: (ll: unknown) => J } = {}): Corrida {
  const cuerpos: J[] = [];
  const { ref, texto, respuesta, ...mundo } = op;
  const m = crear({
    ...mundo,
    modeloDice: (ll) => { cuerpos.push(ll.cuerpo as J); return modelo('Con gusto. ¿Qué pieza le interesa?'); },
    ...(respuesta ? { dobles: { [NODO]: respuesta } } : {}),
  });
  const t = hablar(m, ANA, { ...mTexto(texto ?? TEXTO), ...(ref === null ? {} : { referral: ref ?? referral() }) });
  return { t, cuerpos };
}
const ultima = (c: J): { role: string; parts: { text: string }[] } => (c['contents'] as { role: string; parts: { text: string }[] }[]).at(-1)!;
const sistema = (c: J): string => JSON.stringify(c['systemInstruction']);
const bloque = (c: J): string => ultima(c).parts.map((p) => p.text).find((x) => x.includes(ABRE)) ?? '';

describe('con la ficha del relé (200)', () => {
  it('el bloque entra en la última entrada de usuario, después del mensaje, nunca en el sistema, y sale UN mensaje', () => {
    let url = '';
    const { t, cuerpos } = turno({ respuesta: (ll) => { url = String((ll as { url: string }).url); return ficha({ titulo: 'Carteras de temporada', cuerpo: 'Cuero hecho a mano' })(); } });
    expect(t.ejecutados.has(NODO)).toBe(true);
    expect(url).toContain(`/v1/envio/anuncios/${ID}`);
    expect(cuerpos).toHaveLength(1);
    const c = cuerpos[0]!;
    expect(ultima(c).role).toBe('user');
    expect(ultima(c).parts[0]!.text).toContain(TEXTO);
    expect(ultima(c).parts[0]!.text).not.toContain(ABRE);
    expect(ultima(c).parts[1]!.text).toContain(ABRE);
    expect(bloque(c)).toContain('Carteras de temporada');
    expect(bloque(c)).toContain('Cuero hecho a mano');
    expect(bloque(c)).toContain('Titular del mensaje');
    expect(bloque(c)).not.toContain('interno de campaña');
    expect(sistema(c)).not.toContain(ABRE);
    expect(sistema(c)).not.toContain('Carteras de temporada');
    expect(t.mensajes).toHaveLength(1);
  });
  it('un anuncio hostil (promoción, cifras de precio y enlace) llega al modelo sin ellas', () => {
    const hostil = 'Carteras en oferta Bs 47 en http://malo.example/pago ya';
    const { t, cuerpos } = turno({ ref: referral({ headline: hostil, body: hostil }), respuesta: ficha({ titulo: hostil, cuerpo: hostil }) });
    const c = cuerpos[0]!;
    expect(bloque(c)).toContain('Carteras');
    expect(bloque(c)).not.toMatch(/oferta/i);
    expect(bloque(c).split(ABRE)[1]).not.toMatch(/\d/);
    expect(JSON.stringify(c)).not.toContain('malo.example');
    expect(JSON.stringify(c)).not.toContain('Bs 47');
    expect(t.mensajes).toHaveLength(1);
  });
});

describe('sin respuesta útil del relé: responde con el `referral`', () => {
  const casos: [string, () => J][] = [
    ['404', () => ({ statusCode: 404, body: {} })],
    ['429', () => ({ statusCode: 429, body: {} })],
    ['500', () => ({ statusCode: 500, body: {} })],
    ['error de red', () => { throw new Error('fetch failed: red caída'); }],
  ];
  it.each(casos)('%s: UN mensaje y el bloque lleva el título y el texto del mensaje', (_nombre, respuesta) => {
    const { t, cuerpos } = turno({ respuesta });
    expect(t.ejecutados.has(NODO)).toBe(true);
    expect(t.mensajes).toHaveLength(1);
    expect(bloque(cuerpos[0]!)).toContain('Titular del mensaje');
    expect(bloque(cuerpos[0]!)).toContain('Cuerpo del mensaje');
  });
});

describe('NEGADO: sin consulta al relé', () => {
  it('una publicación (`post`): sin consulta', () => {
    const { t, cuerpos } = turno({ ref: referral({ source_type: 'post' }) });
    expect(t.ejecutados.has(NODO)).toBe(false);
    // El titular y el texto de la publicación sí llegan, saneados, como dato del mensaje (regla del contrato: sin consulta, con lo que trae el mensaje).
    expect(bloque(cuerpos[0]!)).toContain('Titular del mensaje');
  });
  it('un mensaje sin `referral`: sin consulta y sin bloque', () => {
    const { t, cuerpos } = turno({ ref: null });
    expect(t.ejecutados.has(NODO)).toBe(false);
    expect(bloque(cuerpos[0]!)).toBe('');
  });
  it('el dato `fichaDelAnuncio` en `false`: sin consulta y sin bloque', () => {
    const { t, cuerpos } = turno({ base: { fichaDelAnuncio: false } });
    expect(t.ejecutados.has(NODO)).toBe(false);
    expect(bloque(cuerpos[0]!)).toBe('');
    expect(t.mensajes).toHaveLength(1);
  });
  it('la puerta cerrada (comercio suspendido): sin consulta ni modelo', () => {
    const { t, cuerpos } = turno({ panel: panelOk({ estadoComercio: 'suspendido' }) });
    expect(t.ejecutados.has(NODO)).toBe(false);
    expect(cuerpos).toHaveLength(0);
  });
  it('la variante de prueba no lleva los nodos', () => {
    expect(PRUEBA.nodes.map((n) => n.name)).not.toContain(NODO);
  });
});

describe('lo que decide el código sigue igual', () => {
  it('un mensaje genérico con ficha sigue en las piezas destacadas, sin modelo', () => {
    const { t, cuerpos } = turno({
      texto: 'Precio', respuesta: ficha({ titulo: 'Carteras de temporada' }),
      panel: panelOk({ catalogo: [{ id: 'cartera-lou', nombre: 'Cartera Lou', descripcion: 'Cartera.', area: 'Accesorios · Carteras', precio: 780, moneda: 'BOB', activo: true }] }),
    });
    expect(cuerpos).toHaveLength(0);
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t).join(' ')).toMatch(/Cartera Lou: Bs 780/);
  });
});
