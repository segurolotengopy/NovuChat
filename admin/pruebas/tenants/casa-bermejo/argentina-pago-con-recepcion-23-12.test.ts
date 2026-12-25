/**
 * ARGENTINA: EL PAGO LO COORDINA RECEPCIÓN (orden de Andres, 23/12/2026: «Quita el alias de pagos para Bermejo, coloca el mensaje de comunicación con recepción»).
 * El dato `cobroPorAliasAr` de «Config base» está apagado: al confirmar el pedido sale DIRECTO el mensaje a recepción con su botón, sin «Pagar», alias ni enlace de pago.
 * La pieza común del alias sigue probada con el dato encendido en `alias-ar.test.ts`. Se prueba NEGANDO, en las dos variantes del flujo; el servidor es un doble que ABRIRÍA
 * el alias si se lo llamara (así se comprueba que el flujo no lo llama).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, ARGENTINO as ARG, CARPETA, CATALOGO, PRODUCCION, PRUEBA, catalogoOk, completarEnvio, crear, hablar, mTexto, modelo, textoAlModelo, textos, type Opciones } from './mundo';

const BIL = 'billetera-cuero';
const ALIAS = 'casa.bermejo.pagos';
/** Nada de lo que ve un cliente de Argentina puede decir esto. */
const DEL_ALIAS = /alias|«Pagar»|pedido:alias|te paso los datos|le paso los datos|enlace de pago|toca el bot[oó]n «?pagar/i;
const PROMESA = /te avisamos|te avisar[eé]|te llamamos|te escribir[aá]n|lo consulto/i;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const itemAr = { ...CATALOGO[1], moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const catAr = () => catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [itemAr]);
const modeloAr = (ll: LlamadaDoble): Rep => modelo('Con gusto, lo anoto.', { lineas: [{ id: BIL, cantidad: 1 }], entrega: textoAlModelo(ll) === 'Ana Pérez 30123456' ? { nombre: 'Ana Pérez' } : {} });
const mToque = (id: string, title: string) => ({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title } } });
const visto = (t: ReturnType<typeof hablar>): string => [...textos(t), ...t.mensajes.map((x) => JSON.stringify(x.payload))].join('\n');
const conEnlaceARecepcion = (t: ReturnType<typeof hablar>) => t.mensajes.some((x) => { const s = JSON.stringify(x.payload); return s.includes('cta_url') && s.includes('wa.me'); });
const ficha = (m: ReturnType<typeof crear>, tel: string): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[tel] as Rep;

/** El servidor de alias como si estuviera abierto: si el flujo lo llama, se ve. */
function servidorAbierto(m: ReturnType<typeof crear>): string[] {
  const urls: string[] = [];
  m.dobles['Avisar al servidor'] = (ll) => { urls.push(ll.url); return { statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: 45000000, moneda: 'ARS', venceEn: new Date(m.ahora() + 30 * 60_000).toISOString(), reutilizado: false } } as never; };
  return urls;
}
function pedidoAr(o: Opciones = {}) {
  const m = crear({ catalogo: catAr(), modeloDice: modeloAr, ...o });
  const urls = servidorAbierto(m);
  const previos = [hablar(m, ARG, mTexto('una billetera')), hablar(m, ARG, mToque('entrega:envio', 'Envío'))];
  completarEnvio(m, ARG, 'AR');
  const t0 = hablar(m, ARG, mTexto('quiero pagar'));
  return { m, t0, urls, previos };
}

describe('el dato del comercio', () => {
  it.each([['producción', PRODUCCION], ['prueba', PRUEBA]] as const)('variante de %s: apagado en «Config base»', (_nombre, flujo) => {
    const cb = flujo.nodes.find((n) => n.name === 'Config base') as unknown as Rep;
    const a = (cb['parameters']['assignments']['assignments'] as Rep[]).find((x) => x['name'] === 'cobroPorAliasAr');
    expect(a).toMatchObject({ type: 'boolean', value: false });
  });
});

/** La conducta se corre con el flujo de producción (el arnés entra por el receptor; la variante de prueba comparte el código y el dato, verificado arriba y por `construir.mjs --verificar`). */
describe('Argentina (+54): recepción, sin alias', () => {
  it('al confirmar: UN mensaje con botón a recepción, sin «Pagar», alias ni enlace de pago; un solo aviso; el pedido se reporta igual', () => {
    const { t0 } = pedidoAr();
    expect(t0.mensajes).toHaveLength(1);
    expect(t0.avisos).toHaveLength(1);
    expect(conEnlaceARecepcion(t0)).toBe(true);
    expect(textos(t0).join(' ')).toMatch(/El pago por transferencia lo coordina recepción: no hagas ninguna transferencia todavía\./);
    expect(textos(t0).join(' ')).toMatch(/Ya avis[eé] a recepci[oó]n/);
    expect(visto(t0)).not.toMatch(DEL_ALIAS);
    expect(visto(t0)).not.toMatch(PROMESA);
    expect(visto(t0)).not.toContain('"buttons"');
    const ev = t0.llamadas.ingesta.find((x) => x['evento'] === 'pedido_sin_cobro') as Rep;
    expect(ev['lineas']).toHaveLength(1);
    expect(ev['entrega']).toBeDefined();
  });
  it.each(['¿cómo pago?', 'pagar', 'quiero pagar', '¿aceptan transferencia?'])('después del pedido, «%s»: sin alias ni «te paso los datos», y sin llamar al servidor de alias', (frase) => {
    const { m, urls } = pedidoAr();
    const t = hablar(m, ARG, mTexto(frase));
    expect(t.mensajes.length).toBeLessThanOrEqual(1);
    expect(visto(t)).not.toMatch(DEL_ALIAS);
    expect(visto(t)).not.toContain(ALIAS);
    expect(urls.filter((u) => /AliasArs/.test(u))).toHaveLength(0);
  });
  it('con el pedido a medias, «¿cómo pago?» dice que lo coordina recepción, sin alias', () => {
    const m = crear({ catalogo: catAr(), modeloDice: modeloAr });
    hablar(m, ARG, mTexto('una billetera'));
    const t = hablar(m, ARG, mTexto('¿cómo pago?'));
    expect(textos(t).join(' ')).toContain('Para Argentina el pago es en pesos argentinos, el total antes del despacho, y lo coordina recepción');   // sin «(ARS)»: la auditoría del 23/12 (punto 2a) lo quita de lo que ve el «+54»
    expect(visto(t)).not.toMatch(DEL_ALIAS);
  });
  it('un botón «Pagar» viejo termina en recepción aunque el servidor abriera el alias: no se lo llama', () => {
    const { m, urls } = pedidoAr();
    expect(ficha(m, ARG)['aliasEstado']).toBe('pedido');   // la ficha no cambia de forma: el contador de mensajes sin avance sigue igual
    const t = hablar(m, ARG, mToque('pedido:alias', 'Pagar'));
    expect(urls.filter((u) => /AliasArs/.test(u))).toHaveLength(0);
    expect(t.mensajes).toHaveLength(1);
    expect(t.avisos).toHaveLength(0);
    expect(conEnlaceARecepcion(t)).toBe(true);
    expect(textos(t).join(' ')).toMatch(/lo coordina recepción/);
    expect(visto(t)).not.toContain(ALIAS);
    expect(visto(t)).not.toMatch(DEL_ALIAS);
  });
});

describe('Bolivia (+591) no cambia: el mismo recorrido con el dato apagado y encendido da lo mismo', () => {
  it('mensajes, avisos, reportes y fichas idénticos', () => {
    const correr = (cobroPorAliasAr: boolean) => {
      const m = crear({ base: { cobroPorAliasAr }, modeloDice: modelo('Con gusto, lo anoto.', { lineas: [{ id: BIL, cantidad: 1 }] }) });
      const turnos = ['una billetera', '¿cómo pago?', 'pagar'].map((x) => hablar(m, ANA, mTexto(x)));
      turnos.push(hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda')), hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567')), hablar(m, ANA, mTexto('quiero pagar')), hablar(m, ANA, mTexto('¿cómo pago?')));
      // Los identificadores de mensaje son un contador de la prueba: se normalizan.
      return JSON.stringify([turnos.map((t) => [t.mensajes.map((x) => x.payload), t.avisos.map((x) => x.cuerpo), t.llamadas.ingesta]), ficha(m, ANA)]).replace(/wamid\.[A-Za-z0-9]+|entrega-\d+/g, 'ID');
    };
    expect(correr(false)).toBe(correr(true));
  });
});

describe('los textos que un cliente de Argentina puede ver', () => {
  const datos = JSON.parse(readFileSync(join(CARPETA, '../../../admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as Rep;
  it('ninguno ofrece alias ni «te paso los datos»', () => {
    for (const k of ['g.pagoArTu', 'g.pagoArUsted']) expect(datos['frasesSalida'][k], k).not.toMatch(DEL_ALIAS);
    for (const k of ['procedimientoPagoArgentinaTu', 'procedimientoPagoArgentinaUsted']) expect(datos['frases'][k], k).not.toMatch(DEL_ALIAS);
    for (const k of ['pedido_ar', 'alias_cerrado', 'comprobante_sin_alias', 'alias_vencido', 'alias_en_revision', 'alias_problema']) expect(datos['derivacionIntros'][k], k).not.toMatch(DEL_ALIAS);
    const prompt = [...(datos['promptVoz'] as string[]), ...(datos['promptVozB'] as string[])].join('\n');
    expect(prompt).not.toMatch(/transferencia (por|con|a) alias/i);
  });
});
