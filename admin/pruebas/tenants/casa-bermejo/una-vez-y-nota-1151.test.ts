/**
 * #1151 (28/11/2026): (1) «Una vez» en D-A: el botón «Ver catálogo» sale con la primera lista de la conversación y las siguientes van SIN botón; las dos mitades se fijan (el botón aún no salió → el 2.º turno vago SÍ lo lleva;
 * ya salió → no). (2) E4(c): la nota que escribe el cliente entra por UNA sola ruta, el mensaje pegado del sitio; ahí, si pasa de 500 puntos de código, se recorta Y se avisa al cliente (D-1), y no hay otra ruta que la deje entrar en silencio.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { ResultadoTurno } from '../../lib/n8n-de-mentira';
import { ANA, CARPETA, catalogoOk, crear, hablar, mTexto } from './mundo';
import { ENLACE_CATALOGO, electro, modeloNiegaEncuentro } from './catalogo-electro';

const abrir = () => crear({ catalogo: catalogoOk({}, electro()), enlaceCatalogo: ENLACE_CATALOGO, modeloDice: modeloNiegaEncuentro });
const decir = (m: ReturnType<typeof abrir>, f: string): ResultadoTurno => hablar(m, ANA, mTexto(f), { toleraFallo: true });
const boton = (t: ResultadoTurno): boolean => t.mensajes.some((e) => JSON.stringify(e.payload).includes('"cta_url"') && JSON.stringify(e.payload).includes(ENLACE_CATALOGO));
const lista = (t: ResultadoTurno): boolean => t.mensajes.some((e) => JSON.stringify(e.payload).includes('"list"'));

describe('«Una vez» en D-A (el 2.º mensaje vago con el pedido vacío)', () => {
  const fichaDe = (m: ReturnType<typeof abrir>): J => ((m.sd['casabermejo'] as Record<string, J>)[ANA] as J);
  it('el botón YA salió con el 1.er vago (saludo con «Ver catálogo»): el 2.º turno vago muestra las categorías SIN botón y no deriva; el 3.º pasa con recepción (NEGADO: el botón no se repite)', () => {
    const m = abrir(); const t1 = decir(m, 'hmm'); const t2 = decir(m, 'hmm'); const t3 = decir(m, 'hmm');
    expect(boton(t1)).toBe(true);
    expect(fichaDe(m)['catalogoOfrecido']).toBe(true);
    expect(lista(t2)).toBe(true);
    expect(boton(t2)).toBe(false);
    expect(t2.avisos.length).toBe(0);
    expect(t3.avisos.length).toBe(1);
  });
  it('el botón AÚN NO salió (ficha sin `catalogoOfrecido`, p. ej. caducada): el 2.º turno vago SÍ lleva las categorías con el botón «Ver catálogo»', () => {
    const m = abrir(); decir(m, 'hmm');
    fichaDe(m)['catalogoOfrecido'] = false;
    const t2 = decir(m, 'hmm');
    expect(lista(t2)).toBe(true);
    expect(boton(t2)).toBe(true);
    expect(t2.avisos.length).toBe(0);
  });
});

describe('E4(c): la nota entra por UNA sola ruta y, si pasa de 500, se recorta y se AVISA', () => {
  const SRC = join(CARPETA, 'src');
  const fuentes = ['lib', 'nodos'].flatMap((d) => readdirSync(join(SRC, d)).filter((f) => f.endsWith('.js')).map((f) => ({ f: `${d}/${f}`, s: readFileSync(join(SRC, d, f), 'utf8') })));
  it('`vxNs.notaDelSitio` (la lectura de «Nota:» del mensaje pegado) se llama solo desde el turno del pedido y desde el aviso de recorte; ningún otro código escribe `nota` desde un texto del cliente', () => {
    const llamadas = fuentes.flatMap(({ f, s }) => (s.match(/vxNs\.notaDelSitio\(/g) ?? []).map(() => f));
    // Tramo 3b (18/12/2026, ajuste n.º 2 de Silvana, caso 8): `decidir-turno` la lee una vez más, SOLO para pasarle la nota recortada a 500 al modelo (`notaCarrito`); no la guarda como `nota` ni decide nada con ella.
    expect(new Set(llamadas)).toEqual(new Set(['lib/externo-modelo.js', 'nodos/decidir-turno.js'])); // la librería de la venta (definición, aviso de recorte y turno del pedido) y el turno que se la pasa al modelo
    const textoNota = fuentes.filter(({ s }) => /textoNota/.test(s)).map(({ f }) => f).sort();
    expect(textoNota).toEqual(['lib/externo-modelo.js', 'lib/externo-motor.js', 'nodos/decidir-turno.js']);
  });
  it('un mensaje pegado con una nota de más de 500 puntos de código queda en 500 y el cliente lo lee en el MISMO mensaje; con 500 justos no hay aviso (NEGADO)', () => {
    const pegado = (nota: string): string => `Hola, quiero comprar estos productos:\n1 x Billetera de cuero (cód. billetera-cuero): Bs 450 c/u, subtotal Bs 450\nTotal referencial: Bs 450\nNota: ${nota}`;
    const larga = 'a'.repeat(300) + ' ' + 'b'.repeat(300);
    const m = crear({ modeloDice: modeloNiegaEncuentro });
    const t = hablar(m, ANA, mTexto(pegado(larga)), { toleraFallo: true });
    expect(t.mensajes.map((e) => e.cuerpo).join('\n')).toMatch(/nota era muy larga: qued[oó] anotada solo hasta los primeros 500 caracteres/);
    const ficha = (m.sd['casabermejo'] as Record<string, J>)[ANA] as J;
    expect(Array.from(String(ficha['nota'])).length).toBe(500);
    const m2 = crear({ modeloDice: modeloNiegaEncuentro });
    const t2 = hablar(m2, ANA, mTexto(pegado('c'.repeat(500))), { toleraFallo: true });
    expect(t2.mensajes.map((e) => e.cuerpo).join('\n')).not.toMatch(/muy larga/);
  });
});
