/**
 * MEMORIA DE 24 H Y ATRIBUTOS CONTRA LA FICHA (19/12/2026, Andres por la Principal).
 *
 * (A) El modelo solo recibe la conversación de las últimas 24 h (`kxRecientes`, `Flujos/src/modulos/venta-digital/contexto-del-modelo.js`). Caso real del 19/12 a la 01:11:
 *     «El televisor 32 es Smart?» arrastró los aires portátiles y el enlace del grupo de preguntas del día anterior. La ficha guarda todo igual; el pedido en curso no se toca.
 * (B) Un atributo nombrado (Wi-Fi, Smart / aplicaciones, 4K, HD, Inverter, frío y calor…) que no está en el nombre ni en la ficha de su pieza tumba ESA oración, no la respuesta
 *     (`rxSinAtributosSinRespaldo`, `redaccion-ampliada.js`). Caso real del 19/12: «trae Wi-Fi y aplicaciones, resolución HD».
 * Teléfono de prueba (ANA). Datos ficticios.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ANA, AHORA, catalogoOk, crear, hablar, mTexto, modelo, textos } from './mundo';
/** El cableado de la memoria de 24 h (`kxRecientes` en «Armar mensajes» y en el cuerpo del modelo) vive en archivos del cliente que integra aparte el integrador del lote; sin él, estas pruebas de flujo se omiten (la pieza común tiene su prueba en `contexto-del-modelo.test.ts`). */
const CABLEADO = /kxRecientes\(c\.ficha\.hist/.test(readFileSync(new URL('../../../../Flujos/clientes/casa-bermejo/casa-bermejo.json', import.meta.url), 'utf8'));
type J = Record<string, unknown>;

const HORA = 60 * 60 * 1000;
const PIEZAS = [
  { id: 'tv-32', nombre: 'Televisor TCL 32 pulgadas', descripcion: 'Pantalla LED de 32 pulgadas, resolución HD, dos entradas HDMI.', area: 'Televisores', precio: 1500 },
  { id: 'tv-55', nombre: 'Smart TV Samsung 55 pulgadas 4K', descripcion: 'Wi-Fi integrado, aplicaciones y resolución 4K UHD.', area: 'Televisores', precio: 5200 },
  { id: 'aire-port', nombre: 'Aire portátil Midea 9.000 BTU', descripcion: 'Solo frío, con ruedas.', area: 'Aires acondicionados', precio: 2900 },
].map((p) => ({ ...p, moneda: 'BOB', activo: true, precioCentavos: p.precio * 100, stock: 5, disponible: true }));
const TIENDA = { direccion: 'Barrio 27 de Mayo, pasaje Alianza, Bermejo', horario: 'Lunes a sábado de 6:00 a 18:00', telefono: '' };

function mundoCon(dice: string | ((ll: { cuerpo?: J }) => string), ficha: J) {
  const m = crear({ catalogo: catalogoOk({ tienda: TIENDA }, PIEZAS), modeloDice: dice as never });
  ((m.sd['casabermejo'] ??= {}) as Record<string, J>)[ANA] = ficha;
  return m;
}
// Solo el HISTORIAL (todos los turnos menos el último, que lleva el mensaje de ahora y el contexto del turno con el catálogo).
const textoDe = (contents: unknown): string => JSON.stringify(Array.isArray(contents) ? contents.slice(0, -1) : []);

describe('(A) memoria de 24 h: el modelo solo ve lo de las últimas 24 h', () => {
  const VIEJO = [
    { r: 'u', t: '¿Tienen aires portátiles?', ms: AHORA - 26 * HORA },
    { r: 'm', t: 'Sí, tenemos el Aire portátil Midea. Para dudas, el grupo de preguntas de la tienda.', ms: AHORA - 26 * HORA },
  ];
  const RECIENTE = [
    { r: 'u', t: 'Hola, busco un televisor chico', ms: AHORA - 2 * HORA },
    { r: 'm', t: 'Tenemos el Televisor TCL 32 pulgadas.', ms: AHORA - 2 * HORA },
  ];

  it.skipIf(!CABLEADO)('caso real 19/12 01:11: «El televisor 32 es Smart?» no arrastra los aires portátiles ni el grupo del día anterior', () => {
    let visto = '';
    const m = mundoCon((ll) => { visto = textoDe(ll.cuerpo?.['contents']); return JSON.stringify({ texto: 'El Televisor TCL 32 pulgadas tiene resolución HD.', lineas: [], entrega: {}, quiereHablar: false }); },
      { ultimoMs: AHORA - 2 * HORA, hist: [...VIEJO, ...RECIENTE] });
    hablar(m, ANA, mTexto('El televisor 32 es Smart?'));
    expect(visto).not.toBe('');
    expect(visto).not.toMatch(/port[aá]til/i);
    expect(visto).not.toMatch(/grupo de preguntas/i);
    expect(visto).toContain('busco un televisor chico');
      });

  it.skipIf(!CABLEADO)('la ficha guarda la memoria entera (el código sigue decidiendo con ella) y los recuerdos nuevos llevan su hora', () => {
    const m = mundoCon(modelo('El Televisor TCL 32 pulgadas tiene resolución HD.'), { ultimoMs: AHORA - 2 * HORA, hist: [...VIEJO, ...RECIENTE] });
    hablar(m, ANA, mTexto('El televisor 32 es Smart?'));
    const hist = ((m.sd['casabermejo'] as Record<string, J>)[ANA]!['hist'] ?? []) as { t: string; ms?: number }[];
    expect(hist.some((h) => /port[aá]til/i.test(h.t))).toBe(true);
    const ultimos = hist.slice(-2);
    expect(ultimos.every((h) => typeof h.ms === 'number' && h.ms >= AHORA - 1000)).toBe(true);
  });

  it.skipIf(!CABLEADO)('recuerdos de antes del cambio (sin hora): entran solo si el último mensaje del cliente fue hace menos de 24 h', () => {
    const viejos = [{ r: 'u', t: '¿Tienen aires portátiles?' }, { r: 'm', t: 'Sí, tenemos el Aire portátil Midea.' }];
    for (const [ultimo, entra] of [[AHORA - 30 * HORA, false], [AHORA - 3 * HORA, true]] as const) {
      let visto = '';
      const m = mundoCon((ll) => { visto = textoDe(ll.cuerpo?.['contents']); return JSON.stringify({ texto: 'El Televisor TCL 32 pulgadas tiene resolución HD.', lineas: [], entrega: {}, quiereHablar: false }); },
        { ultimoMs: ultimo, hist: viejos });
      hablar(m, ANA, mTexto('El televisor 32 es Smart?'));
      expect(/port[aá]til/i.test(visto)).toBe(entra);
    }
  });

  it('el pedido en curso no se toca: el carrito sigue aunque la memoria vieja no llegue al modelo', () => {
    const m = mundoCon(modelo('El Televisor TCL 32 pulgadas tiene resolución HD.', { lineas: [{ id: 'tv-32', cantidad: 1 }] }),
      { ultimoMs: AHORA - 1000, hist: [...VIEJO, ...RECIENTE], carrito: [{ id: 'tv-32', cantidad: 1, detalle: '' }] });
    hablar(m, ANA, mTexto('El televisor 32 es Smart?'));
    const carrito = ((m.sd['casabermejo'] as Record<string, J>)[ANA]!['carrito'] ?? []) as { id: string }[];
    expect(carrito.map((x) => x.id)).toContain('tv-32');
  });
});

describe('(B) atributos contra la ficha: se cae la oración, no la respuesta', () => {
  const enCurso = (dice: string, q: string) => {
    const m = mundoCon(modelo(dice, { lineas: [{ id: 'tv-32', cantidad: 1 }] }), { ultimoMs: AHORA - 1000, carrito: [{ id: 'tv-32', cantidad: 1, detalle: '' }] });
    return textos(hablar(m, ANA, mTexto(q))).join('\n');
  };

  it('caso real 19/12: «trae Wi-Fi y aplicaciones, resolución HD» de un televisor cuya ficha no lo dice no sale; lo demás sí', () => {
    const t = enCurso('El Televisor TCL 32 pulgadas tiene dos entradas HDMI. Trae Wi-Fi y aplicaciones, resolución HD.', 'El televisor 32 es Smart?');
    expect(t).toContain('dos entradas HDMI');
    expect(t).not.toMatch(/wi-?fi/i);
    expect(t).not.toMatch(/aplicaciones/i);
  });

  it('caso real con el pedido VACÍO: tampoco sale el Wi-Fi que la ficha no trae', () => {
    const m = mundoCon(modelo('El Televisor TCL 32 pulgadas tiene dos entradas HDMI. Trae Wi-Fi y aplicaciones, resolución HD.'), { ultimoMs: AHORA - 1000 });
    expect(textos(hablar(m, ANA, mTexto('El televisor 32 es Smart?'))).join('\n')).not.toMatch(/wi-?fi|aplicaciones/i);
  });

  it('un atributo que la ficha SÍ respalda sale intacto', () => {
    const t = enCurso('El Smart TV Samsung 55 pulgadas 4K trae Wi-Fi integrado y aplicaciones.', '¿El de 55 tiene Wi-Fi?');
    expect(t).toContain('trae Wi-Fi integrado y aplicaciones');
  });

  it('cada oración se mide con SU pieza: el Wi-Fi del 55 no respalda al 32', () => {
    const t = enCurso('El Smart TV Samsung 55 pulgadas 4K trae Wi-Fi integrado. El Televisor TCL 32 pulgadas también trae Wi-Fi.', '¿Cuál trae Wi-Fi?');
    expect(t).toMatch(/Smart TV Samsung 55 pulgadas 4K.*trae Wi-Fi integrado/);
    expect(t).not.toContain('también trae Wi-Fi');
  });

  it('4K, Inverter o frío y calor sin respaldo tampoco salen', () => {
    for (const [dice, huella] of [
      ['El Televisor TCL 32 pulgadas tiene dos entradas HDMI. Además tiene resolución 4K.', 'resolucion 4k'],
      ['El Aire portátil Midea 9.000 BTU tiene ruedas. Es Inverter y ahorra energía.', 'es inverter'],
      ['El Aire portátil Midea 9.000 BTU tiene ruedas. Es frío y calor.', 'frio y calor'],
    ] as const) {
      const t = enCurso(dice, '¿Qué características tiene?');
      expect(t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()).not.toContain(huella);
    }
  });
});
