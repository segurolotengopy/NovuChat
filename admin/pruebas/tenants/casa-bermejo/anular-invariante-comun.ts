/** Común de las pruebas `anular-invariante-*` (partidas para que cada archivo termine antes). Teléfonos ficticios. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, conPedidoListo, crear, hablar, mTexto, modelo, panelConQr, sembrarEntrega, textos, type Opciones } from './mundo';

export type Mund = ReturnType<typeof crear>;
export type Estado = 'listo' | 'qr' | 'anotado';
export type Salida = 'anula' | 'pregunta' | 'recepcion' | 'sigue';
export const ESTADOS: Estado[] = ['listo', 'qr', 'anotado'];
export const FIX = join(__dirname, '../../fixtures');
export const FRASES = JSON.parse(readFileSync(join(FIX, 'anular-frases-24-12.json'), 'utf8')) as string[];
export const ESPERADO = JSON.parse(readFileSync(join(FIX, 'anular-esperado-24-12.json'), 'utf8')) as Record<string, string>;
export const libre = { base: { textoLibreParaTodos: 'true' } };
export const norm = (t: string): string => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const MAIN = compileFunction(`${readFileSync(join(FIX, 'pedido-con-qr-abierto.main-2026-12-24.js'), 'utf8')}\nreturn { qaPideVaciar, qaAnulaConQr };`)() as {
  qaPideVaciar: (n: string, nombres: string[], qr: boolean) => string; qaAnulaConQr: (n: string, nombres: string[]) => boolean;
};
export const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
export const LINEA = [{ id: 'billetera-cuero', cantidad: 1 }];

export function mundo(estado: Estado, lineasDespues: unknown[] = estado === 'anotado' ? [] : LINEA): { m: Mund; tel: string } {
  let ya = false;
  const modeloDice = (() => modelo('Con gusto.', { lineas: ya ? lineasDespues : LINEA })) as Opciones['modeloDice'];
  let m: Mund;
  const tel = estado === 'anotado' ? ARGENTINO : ANA;
  if (estado === 'anotado') {
    m = crear({ ...libre, catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never), modeloDice });
    sembrarEntrega(m, ARGENTINO, { modo: 'Retiro en tienda', nombre: 'Ana Pérez', documento: '30123456', celular: ['11', '5555', '0101'].join('') });
    hablar(m, ARGENTINO, mTexto('quiero una billetera'));
    expect(textos(hablar(m, ARGENTINO, mTexto('quiero pagar')))[0]).toContain('Anoté tu pedido');
  } else {
    m = conPedidoListo({ ...libre, modeloDice });
    if (estado === 'qr') { expect(hablar(m, ANA, mTexto('quiero pagar')).mensajes.map((x) => x.tipo)).toContain('image'); m.dobles['Traer configuración'] = () => panelConQr(450); }
  }
  ya = true;
  return { m, tel };
}
export const ficha = (m: Mund, tel: string): { carrito?: unknown[]; qrCarrito?: unknown[] } => (m.sd['casabermejo'] as Record<string, never>)[tel]!;
export function correr(estado: Estado, frase: string, lineas?: unknown[]): { salida: Salida; dicho: string } {
  const { m, tel } = mundo(estado, lineas);
  const antes = [ficha(m, tel).carrito?.length ?? 0, ficha(m, tel).qrCarrito?.length ?? 0];
  const t = hablar(m, tel, mTexto(frase));
  const dicho = textos(t).join('\n');
  const despues = [ficha(m, tel).carrito?.length ?? 0, ficha(m, tel).qrCarrito?.length ?? 0];
  if (despues[0]! < antes[0]! || (estado === 'anotado' && dicho.includes('la anulación la confirma recepción'))) return { salida: 'anula', dicho };
  expect(despues, `${estado} «${frase}» no debe tocar pedido ni QR`).toEqual(antes);
  if (dicho.includes('¿Quieres anular tu pedido')) { expect(t.avisos).toHaveLength(0); return { salida: 'pregunta', dicho }; }
  return { salida: t.avisos.length > 0 ? 'recepcion' : 'sigue', dicho };
}
// Lo que main hacía con el QR abierto: la salida del QR (sin cambios en esta tanda) no anula ante una duda ni ante «no anules».
const SALIDA = compileFunction(`${readFileSync(join(__dirname, '../../../../Flujos/src/modulos/venta-digital/salida-del-qr-abierto.js'), 'utf8')}\nreturn [SQ_RE_DUDA_ANULAR, SQ_RE_NO_ANULES];`)() as RegExp[];
export const mainAnula = (estado: Estado, frase: string): boolean => (estado === 'qr' ? !SALIDA.some((re) => re.test(norm(frase))) && MAIN.qaAnulaConQr(norm(frase), ['billetera de cuero']) : MAIN.qaPideVaciar(norm(frase), ['billetera de cuero'], false) === 'forzar');

/** Lo único que main anulaba y aquí se conserva en silencio: (a) la negación pegada al verbo y (b) la pregunta por el estado o la consecuencia. Lista fija. */
export const CONSERVAN: string[] = [
  '¿Está anulado mi pedido?', '¿ya anularon mi pedido?', '¿mi pedido fue anulado?', '¿se anula mi pedido?', '¿se anula el pedido si no pago hoy?', '¿qué pasa si ya no quiero el pedido?', '¿qué pasa si anula mi pedido?', 'no quiero anular mi pedido',
  '¿se anula? no quiero que anulen mi pedido', '¿se anula el pedido si no pago hoy? no quiero que se anule mi pedido', '¿ya anularon mi pedido? yo no dije anula mi pedido', 'no quiero anular mi pedido, puse anula mi pedido por error', 'no canceles, lo de anula mi pedido fue un error', 'no quiero cancelar todavía, ya no quiero el pedido grande', '¿se anula mi pedido? ya no lo quiero perder',   // revisión del PR 1457: una parte exenta y la orden citada o negada
];

export function tabla(parte: number, partes: number): void {
 describe(`tabla fija: cada frase en cada estado (parte ${parte + 1} de ${partes})`, () => {
  const medido: Record<string, string> = {};
  for (const frase of FRASES.filter((_, i) => i % partes === parte)) {
    it(`«${frase}»`, () => {
      medido[frase] = ESTADOS.map((e) => {
        const r = correr(e, frase);
        if (r.salida === 'anula') expect(mainAnula(e, frase), `${e}: main no anulaba «${frase}»`).toBe(true);
        if (r.salida === 'sigue' && mainAnula(e, frase)) expect(CONSERVAN, `${e}: main anulaba «${frase}» y aquí se conserva en silencio`).toContain(frase);   // sentido inverso
        if (r.salida !== 'anula') expect(r.dicho, `${e} «${frase}»`).not.toMatch(/anulé tu pedido|Quité|queda anulad/i);
        if (e === 'anotado') expect(r.dicho).not.toMatch(/pagarlo|\bQR\b/);
        return r.salida;
      }).join(' / ');
      if (process.env['SALIDA_TABLA']) writeFileSync(process.env['SALIDA_TABLA'], JSON.stringify(medido, null, 1));
      else expect(medido[frase], 'listo / qr / anotado').toBe(ESPERADO[frase]);
    });
  }
});
}
