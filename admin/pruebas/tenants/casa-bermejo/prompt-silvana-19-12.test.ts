/**
 * El prompt de Haiku es el instructivo de Silvana del 19/12/2026, entero (secciones 0 a 7 y la tabla Frigorías ↔ BTU), más el formato técnico que lee el sistema.
 * El repositorio es público: el enlace del grupo NUNCA va literal en el prompt; entra por el marcador desde el dato `grupoEnlace`. Se prueba con el prompt realmente armado (`systemInstruction`).
 * El enlace de este archivo es ficticio.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, modelo, mTexto } from './mundo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';

const GRUPO = 'https://chat.whatsapp.com/EjemploDePrueba123';

function sistema(base: Record<string, unknown> = {}, tel: string = ANA): string {
  const llamadas: LlamadaDoble[] = [];
  const enPesos = tel === ARGENTINO ? { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [{ ...CATALOGO[1]!, moneda: 'ARS', precio: 595000, precioCentavos: 59500000, stock: 10, disponible: true }] as never) } : {};
  const m = crear({ base, ...enPesos, modeloDice: ((ll: LlamadaDoble) => { llamadas.push(ll); return modelo('Con gusto.'); }) as never });
  hablar(m, tel, mTexto('quiero un aire de 12 btu y no se si me conviene'));
  const c = (llamadas[llamadas.length - 1]?.cuerpo ?? {}) as { systemInstruction?: { parts?: { text?: string }[] } };
  return (c.systemInstruction?.parts ?? []).map((p) => p.text ?? '').join('\n');
}

describe('el prompt de Haiku es el instructivo de Silvana del 19/12', () => {
  const p = sistema({ grupoEnlace: GRUPO });
  // Decisión 5 de Andres (23/12/2026): moneda, pago y detalle de envío van solo en el prompt de su mercado (`p` es el de Bolivia).
  const pAr = sistema({ grupoEnlace: GRUPO }, ARGENTINO);
  it('lleva los encabezados 0 a 7 en su orden', () => {
    const e = ['#### 0. Reglas de Oro de Conversación', '#### 1. Quiénes Somos, Ubicación y Horarios', '#### 2. Envíos — Bolivia y Argentina', '#### 3. Medios de Pago, Moneda y Confianza', '#### 4. Regla Anti-Falso-Negativo', '#### 5. Conocimiento Técnico Verificado', '#### 6. Cierre Natural hacia Pedido o Asesor Humano', '#### 7. Ejemplos de Respuestas Ideales'];
    let desde = -1;
    for (const h of e) { const i = p.indexOf(h); expect(i, h).toBeGreaterThan(desde); desde = i; }
    for (const n of ['Ejemplo 1', 'Ejemplo 2', 'Ejemplo 3', 'Ejemplo 4']) expect(pAr).toContain(n);
    for (const n of ['Ejemplo 1', 'Ejemplo 3']) expect(p).toContain(n);
    for (const n of ['Ejemplo 2', 'Ejemplo 4']) expect(p).not.toContain(n);
  });
  it('lleva la tabla Frigorías ↔ BTU y el formato de salida del sistema', () => {
    expect(p).toContain('Equivalencia obligatoria Frigorías ↔ BTU: 3.000 FG = 12.000 BTU | 4.500 FG = 18.000 BTU | 6.000 FG = 24.000 BTU');
    expect(p).toContain('SALIDA. Responde SOLO un objeto JSON');
    expect(p).toContain('quiereHablar');
  });
  it('las correcciones de Silvana (19/12, noche) mandan: tú, 5 transportadoras, pagos por país y sin anular con comprobante', () => {
    expect(p).not.toMatch(/Vía Cargo|Mercado Pago|(?<!nunca ")\bvos\b|tenés|preferís|Acá tenés/);
    expect(pAr).toContain('Andreani, Buspack, Centerpack, Balut o Flecha Carga');
    expect(p).not.toContain('Andreani');
    expect(p).toContain('Bolivia: únicamente QR en Bolivianos (Bs).');
    // Orden de Andres del 23/12/2026 (quitar el alias; el pago en Argentina lo coordina recepción).
    expect(pAr).toContain('Argentina: en Pesos Argentinos (ARS), con el total antes del despacho; el pago lo coordina recepción con el botón.');
    expect(pAr).not.toMatch(/transferencia (?:por|con|a) alias/);
    expect(p).not.toContain('Argentina: en Pesos');
    expect(pAr).not.toContain('Bolivia: únicamente QR');
    expect(p).toContain('si ya envió el comprobante o está en revisión, no se anula');
    expect(pAr).not.toMatch(/Vía Cargo|Mercado Pago|(?<!nunca ")\bvos\b|tenés|preferís|Acá tenés/);
    expect(p).toContain('Nunca des precios en dólares');
    expect(p).toContain('JBL Boombox 4 (Azul, Camuflado y Negro)');
  });
  it('las Reglas de Oro repiten, literal de Silvana, el precio final y las reservas del Live, y resaltan la anulación y el tuteo (tanda de 29 casos, 20/12)', () => {
    const oro = p.slice(p.indexOf('#### 0.'), p.indexOf('#### 1.'));
    expect(oro).toContain('«Aclara con transparencia que el precio publicado en el catálogo corresponde al **equipo**; aparte se suma el costo del envío»');
    expect(oro).toContain('«comparte primero los datos verificados que sí tienes y ofrece confirmar ese detalle puntual con recepción sin inventar»');
    expect(oro).toContain('**Si dice *"ya no lo quiero"* o *"anula mi pedido"*, acéptalo con amabilidad sin insistir con el pago.**');
    expect(oro).toContain('**Trata al cliente siempre de "tú", en Bolivia y en Argentina (nunca "vos")**');
    expect(oro).toContain('Sigue siempre estas 5 reglas');
  });
  it('lote 3 (20/12): las Reglas de Oro llevan, literal de las respuestas ideales de Silvana, mayorista, dólares, disponibilidad, uso y anulación; el stock se dice «disponible» y NUNCA la cantidad', () => {
    const oro = p.slice(p.indexOf('#### 0.'), p.indexOf('#### 1.'));
    for (const f of ['Los precios publicados en la web son por unidad (minoristas). También vendemos al por mayor', 'para el valor exacto en dólares te paso con nuestro equipo de recepción', '¡Sí tenemos el JBL Boombox 4 disponible!', '¿Qué priorizas más?', 'No comentes la anulación (ni «anulado» ni «cancelado»)', 'ofrece las alternativas reales del catálogo vivo', 'el Boombox 4 pesa 5,9 kg']) expect(oro, f).toContain(f);
    expect(oro).toContain('nunca cuántas unidades hay');
    expect(oro).not.toContain('el pedido anterior queda anulado');   // botón de Andres, 24/12/2026: «anulado» solo lo dice el código cuando anuló
    // prueba negada: ni el encabezado del catálogo ni las reglas dejan dar «(2 unidades)» al cliente
    const cab = (JSON.parse(readFileSync(new URL('../../../scripts/datos/casa-bermejo/config-base.json', import.meta.url), 'utf8')) as { frases: Record<string, string> }).frases['b.promptCatalogoVivo'] ?? '';
    expect(cab).toContain('di que está disponible, nunca la cantidad');
    expect(cab).not.toMatch(/\(\d+ unidades?\)|no lo digas/);
    expect(oro).not.toMatch(/di(ga)? (la )?cantidad|indica (cu[aá]ntas|el stock)/i);
  });
  it('el enlace del grupo sale del dato `grupoEnlace`', () => {
    expect(p).toContain('`' + GRUPO + '`');
  });
  it('NEGADO: ningún `chat.whatsapp.com/` literal sin el dato, ni en el archivo de datos', () => {
    expect(sistema({ grupoEnlace: '' })).not.toContain('chat.whatsapp.com/');
    expect(readFileSync(new URL('../../../scripts/datos/casa-bermejo/config-base.json', import.meta.url), 'utf8')).not.toContain('chat.whatsapp.com/');
  });
  it('NEGADO: no quedan marcadores sin llenar', () => {
    expect(p).not.toMatch(/\{(UBICACION|HORARIO|GRUPO_ENLACE|NEGOCIO|PAIS|PAGO|EMOJIS|TRATO)\}/);
  });
});
