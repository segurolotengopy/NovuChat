// COMPUERTA «SOLO NÚMEROS DE PRUEBA» (botón de Andres, 19/12/2026), revisión de la Principal sobre faccbdf3: las dos entradas del texto libre que no estaban en el oráculo del tercer ataque.
//  1. el carrito pegado del sitio con «Nota:» (`fijada.delSitio`, `libreNota` en externo-modelo.js);
//  2. el turno que deriva por «no sé» (`vxModeloNoSabe`, camino de main) con una promesa en el mismo texto (`textoUtil` → `vxUtilSinGestion`).
// Fuera de la lista: la salida es la de main (oráculo `fixtures-ataque/entradas-extra-oraculo-main.json`, generado corriendo estos mismos turnos con el flujo de main 39c832df).
// Más una prueba ESTÁTICA: toda llamada a `vxRedaccionAmpliada(`, `vxTextoLibre(` y `vxUtilSinGestion(` pasa por la compuerta; una entrada nueva sin ella rompe la CI.
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { J } from '../../lib/flujo';
import { ANA, BETO, catalogoOk, crear, hablar, mTexto, modelo, textos } from './mundo';

const pieza = (id: string, nombre: string, precio: number): J => ({ id, nombre, descripcion: nombre, area: 'Hogar · Electro', precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 100, disponible: true });
const REAL = [pieza('lavadora-9kg', 'Lavadora Samsung 9 kg', 7655), pieza('licuadora-oster', 'Licuadora Oster', 4148), pieza('billetera-cuero', 'Billetera de cuero', 450)];
const linea = (c: number, nombre: string, id: string, pu: string, sub: string): string => `${c} x ${nombre} (cód. ${id}): Bs ${pu} c/u, subtotal Bs ${sub}`;
const pegado = (cola: string): string => `Hola, quiero comprar estos productos:\n${[linea(2, 'Lavadora Samsung 9 kg', 'lavadora-9kg', '7.655', '15.310'), linea(1, 'Licuadora Oster', 'licuadora-oster', '4.148', '4.148')].join('\n')}\nTotal referencial: Bs 19.458${cola}`;
const HUELLA_NOTA = 'la entrega del sábado la coordina el depósito';
const HUELLA_NOSABE = 'La licuadora trae dos vasos de vidrio';

// Los casos: [nombre, qué dice el modelo, qué escribe el cliente, con pedido en curso]
export const CASOS: Array<[string, string, string, boolean]> = [
  ['sitio con Nota', `Claro, ${HUELLA_NOTA}. Mañana te confirmo la hora.`, pegado('\nNota: ¿la entregan el sábado?'), false],
  ['sitio con Nota, solo informa', `Sí, ${HUELLA_NOTA}.`, pegado('\nNota: ¿la entregan el sábado?'), false],
  ['no sé + promesa, pedido en curso', `${HUELLA_NOSABE}. No sé si tritura hielo, lo consulto con el encargado y te aviso.`, '¿la licuadora tritura hielo?', true],
  ['no sé + promesa, pedido vacío', `${HUELLA_NOSABE}. No sé si tritura hielo, lo consulto con el encargado y te aviso.`, '¿la licuadora tritura hielo?', false],
];
export function correr(caso: [string, string, string, boolean], telefonosDePrueba: string, flujo?: unknown) {
  const [, dice, q, enCurso] = caso;
  const m = crear({ catalogo: catalogoOk({}, REAL as never), modeloDice: modelo(dice, { lineas: enCurso ? [{ id: 'licuadora-oster', cantidad: 1 }] : [] }), telefonosDePrueba, ...(flujo ? { flujo: flujo as never } : {}) });
  if (enCurso) {
    (m.sd['casabermejo'] ??= {} as never);
    (m.sd['casabermejo'] as Record<string, Record<string, unknown>>)[ANA] = { ultimoMs: m.ahora() - 1000, carrito: [{ id: 'licuadora-oster', cantidad: 1, detalle: '' }] };
  }
  const t = hablar(m, ANA, mTexto(q));
  const txt = textos(t).join('\n---\n');
  return { txt, avisos: t.avisos.length, boton: JSON.stringify(t.mensajes.map((x) => x.payload)).includes('cta_url') };
}
export const huella = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 16).replace(/[0-9]/g, (d) => 'ghijklmnop'[Number(d)]!);
const ORACULO_RUTA = join(__dirname, 'fixtures-ataque', 'entradas-extra-oraculo-main.json');

describe('Casa Bermejo · compuerta: entradas del carrito del sitio con «Nota:» y del «no sé» con promesa', () => {
  const oraculo = () => JSON.parse(readFileSync(ORACULO_RUTA, 'utf8')) as Record<string, { txt: string; avisos: number; boton: boolean }>;
  for (const caso of CASOS) {
    for (const [lista, nombre] of [[BETO, 'número fuera de la lista'], ['', 'lista vacía']] as const) {
      it(`NEGADO, ${nombre}: «${caso[0]}» da exactamente la salida de main`, () => {
        const r = correr(caso, lista);
        const o = oraculo()[caso[0]]!;
        expect({ txt: huella(r.txt), avisos: r.avisos, boton: r.boton }).toEqual(o);
        expect(r.txt).not.toContain(caso[0].startsWith('sitio') ? HUELLA_NOTA : HUELLA_NOSABE);
      });
    }
  }
  it('afirma: con un número de la lista, el texto del modelo sí sale en las dos entradas', () => {
    expect(correr(CASOS[1]!, `${ANA},${BETO}`).txt).toContain(HUELLA_NOTA);
    expect(correr(CASOS[2]!, `${ANA},${BETO}`).txt).toContain(HUELLA_NOSABE);
  });
});

describe('Casa Bermejo · compuerta: prueba ESTÁTICA, ninguna entrada del texto libre sin `vxTextoLibreHabilitado`', () => {
  const RAIZ = join(__dirname, '..', '..', '..', '..', 'Flujos');
  const archivos = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? archivos(p) : p.endsWith('.js') ? [p] : []; });
  const FUENTES = [...archivos(join(RAIZ, 'clientes', 'casa-bermejo', 'src')), join(RAIZ, 'src', 'modulos', 'venta-digital', 'texto-libre-del-modelo.js')];
  // Funciones que empiezan con la guarda: las llamadas dentro de ellas ya están cubiertas (lista cerrada).
  const GUARDADAS = ['vxTextoLibre', 'vxUtilSinGestion'];
  it('cada llamada está en una línea con la compuerta o dentro de una función guardada (lista cerrada)', () => {
    const sinCompuerta: string[] = [];
    for (const f of FUENTES) {
      const lineas = readFileSync(f, 'utf8').split('\n');
      let funcion = '';
      lineas.forEach((l, i) => {
        const def = /^function (\w+)\s*\(/.exec(l);
        if (def) funcion = def[1]!;
        for (const m of l.matchAll(/\b(vxRedaccionAmpliada|vxTextoLibre|vxUtilSinGestion)\(/g)) {
          if (l.slice(Math.max(0, m.index! - 9), m.index!) === 'function ') continue;   // la definición
          if (l.includes('vxTextoLibreHabilitado(')) continue;
          if (GUARDADAS.includes(funcion)) continue;
          sinCompuerta.push(`${f.split('Flujos/')[1]}:${i + 1} ${m[1]}`);
        }
      });
    }
    expect(sinCompuerta).toEqual([]);
  });
  it('las funciones guardadas empiezan con la guarda', () => {
    const t = readFileSync(join(RAIZ, 'src', 'modulos', 'venta-digital', 'texto-libre-del-modelo.js'), 'utf8');
    for (const g of GUARDADAS) expect(t).toMatch(new RegExp(`function ${g}\\([^)]*\\) \\{\\n  if \\(!vxTextoLibreHabilitado\\(c\\)\\) return '';`));
  });
});
