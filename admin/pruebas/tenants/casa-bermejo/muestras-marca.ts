/** Corre las muestras de marca o modelo contra el flujo: qué líneas quedan en el pedido cuando el modelo simulado propone las indicadas. */
import type { J } from '../../lib/flujo';
import { ANA, ARGENTINO, catalogoOk, crear, hablar, mTexto, modelo } from './mundo';
import propia from './muestra-marca-o-modelo.json';
import revisor from './muestra-del-revisor.json';
import segunda from './muestra-segunda-revision.json';

type Fila = [string, string, string, number];
const P: Fila[] = [['tv-tcl-55', 'Televisor TCL 55" 4K Google TV', 'Televisores', 3470], ['tv-sam-32', 'Televisor Samsung 32" Smart', 'Televisores', 1870], ['flip-7', 'Parlante JBL Flip 7 Rojo', 'Parlantes', 1190]];
function cat(filas: Fila[], ar: boolean, desc: Record<string, string>) {
  const xs = filas.map(([id, nombre, area, p]) => { const n = ar ? p * 150 : p; return { id, nombre, descripcion: desc[area] ?? '', area, precio: n, precioCentavos: n * 100, moneda: ar ? 'ARS' : 'BOB', activo: true, stock: 6, disponible: true }; });
  return ar ? catalogoOk({ mercado: 'AR', moneda: 'ARS' }, xs) : catalogoOk({}, xs);
}
function carrito(filas: Fila[], mercado: string, frase: string, propuestas: string, desc: Record<string, string> = {}): string {
  const tel = mercado === 'AR' ? ARGENTINO : ANA;
  const lineas = propuestas.split(',').map((x) => ({ id: x.split(':')[0]!, cantidad: Number(x.split(':')[1]) }));
  let dice = modelo('¿Qué producto buscas?');
  const m = crear({ catalogo: cat(filas, mercado === 'AR', desc), modeloDice: () => dice, telefonosDePrueba: tel, base: { textoLibreParaTodos: 'true', tratamiento: 'tu', ofrecimientoSinPase: 'true' } });
  hablar(m, tel, mTexto('Hola'));
  dice = modelo('Listo, lo anoto en tu pedido.', { lineas });
  hablar(m, tel, mTexto(frase));
  return ((((m.sd['casabermejo'] as J | undefined)?.[tel] as J | undefined)?.['carrito'] ?? []) as J[]).map((l) => `${String(l['id'])}:${String(l['cantidad'])}`).join(',');
}
export interface Caso { grupo: 'propia-normal' | 'propia-ajena' | 'revisor-normal' | 'revisor-ajena' | 'segunda-normal' | 'segunda-ajena'; frase: string; propuestas: string; correr: () => string }
const propios = (grupo: Caso['grupo'], frases: string[]): Caso[] => frases.map((frase) => ({ grupo, frase, propuestas: 'tv-tcl-55:1', correr: () => carrito(P, 'BO', frase, 'tv-tcl-55:1') }));
const ajenos = (grupo: Caso['grupo'], filas: string[][], desc?: Record<string, string>): Caso[] => filas.map(([mercado, frase, propuestas]) => ({ grupo, frase: frase!, propuestas: propuestas!, correr: () => carrito(revisor.catalogo as Fila[], mercado!, frase!, propuestas!, desc) }));
export const CASOS: Caso[] = [...propios('propia-normal', propia.normales), ...propios('propia-ajena', propia.ajenas), ...ajenos('revisor-normal', revisor.normales), ...ajenos('revisor-ajena', revisor.ajenas),
  ...ajenos('segunda-normal', segunda.normales, segunda.descripciones), ...ajenos('segunda-ajena', segunda.ajenas, segunda.descripciones)];
