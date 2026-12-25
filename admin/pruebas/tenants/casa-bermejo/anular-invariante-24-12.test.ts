/**
 * INVARIANTE (botón de Andres, 24/12/2026, «Preguntar con botones»): un texto del cliente anula por código SOLO si `origin/main` (10c06345, fijado en `fixtures/pedido-con-qr-abierto.main-2026-12-24.js`) también lo anulaba.
 * Toda forma nueva pregunta con dos botones y no toca pedido, QR ni recepción; con dinero sin negar junto a la intención de anular, recepción. Cada frase, en tres estados. Teléfonos ficticios.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, conPedidoListo, crear, hablar, mTexto, mToque, modelo, panelConQr, sembrarEntrega, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Estado = 'listo' | 'qr' | 'anotado';
type Salida = 'anula' | 'pregunta' | 'recepcion' | 'sigue';
const ESTADOS: Estado[] = ['listo', 'qr', 'anotado'];
const FIX = join(__dirname, '../../fixtures');
const FRASES = JSON.parse(readFileSync(join(FIX, 'anular-frases-24-12.json'), 'utf8')) as string[];
const ESPERADO = JSON.parse(readFileSync(join(FIX, 'anular-esperado-24-12.json'), 'utf8')) as Record<string, string>;
const libre = { base: { textoLibreParaTodos: 'true' } };
const norm = (t: string): string => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const MAIN = compileFunction(`${readFileSync(join(FIX, 'pedido-con-qr-abierto.main-2026-12-24.js'), 'utf8')}\nreturn { qaPideVaciar, qaAnulaConQr };`)() as {
  qaPideVaciar: (n: string, nombres: string[], qr: boolean) => string; qaAnulaConQr: (n: string, nombres: string[]) => boolean;
};
const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const LINEA = [{ id: 'billetera-cuero', cantidad: 1 }];

function mundo(estado: Estado, lineasDespues: unknown[] = estado === 'anotado' ? [] : LINEA): { m: Mund; tel: string } {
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
const ficha = (m: Mund, tel: string): { carrito?: unknown[]; qrCarrito?: unknown[] } => (m.sd['casabermejo'] as Record<string, never>)[tel]!;
function correr(estado: Estado, frase: string, lineas?: unknown[]): { salida: Salida; dicho: string } {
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
const mainAnula = (estado: Estado, frase: string): boolean => (estado === 'qr' ? MAIN.qaAnulaConQr(norm(frase), ['billetera de cuero']) : MAIN.qaPideVaciar(norm(frase), ['billetera de cuero'], false) === 'forzar');

describe('tabla fija: cada frase en cada estado', () => {
  const medido: Record<string, string> = {};
  for (const frase of FRASES) {
    it(`«${frase}»`, () => {
      medido[frase] = ESTADOS.map((e) => {
        const r = correr(e, frase);
        if (r.salida === 'anula') expect(mainAnula(e, frase), `${e}: main no anulaba «${frase}»`).toBe(true);
        else expect(r.dicho, `${e} «${frase}»`).not.toMatch(/anulé tu pedido|Quité|queda anulad/i);
        if (e === 'anotado') expect(r.dicho).not.toMatch(/pagarlo|\bQR\b/);
        return r.salida;
      }).join(' / ');
      if (process.env['SALIDA_TABLA']) writeFileSync(process.env['SALIDA_TABLA'], JSON.stringify(medido, null, 1));
      else expect(medido[frase], 'listo / qr / anotado').toBe(ESPERADO[frase]);
    });
  }
});

describe('contra el código de main: con el modelo devolviendo la lista vacía tampoco se vacía de más', () => {
  for (const frase of FRASES.filter((f) => !/quit|llavero|billetera/i.test(f))) {
    it(`«${frase}»`, () => {
      const { m, tel } = mundo('listo', []);
      hablar(m, tel, mTexto(frase));
      if ((ficha(m, tel).carrito?.length ?? 0) === 0) expect(MAIN.qaPideVaciar(norm(frase), ['billetera de cuero'], false)).not.toBe('');
    });
  }
});

describe('dinero sin negar junto a la intención de anular: recepción, en 855 combinaciones', () => {
  const pieza = compileFunction(`${readFileSync(join(__dirname, '../../../../Flujos/src/modulos/pedidos/pedido-con-qr-abierto.js'), 'utf8')}\nreturn { qaPagoYAnula, qaPideVaciar };`)() as { qaPagoYAnula: (n: string) => boolean; qaPideVaciar: (n: string, p: string[], qr: boolean, crudo: string) => string };
  const ORDENES = ['anula mi pedido', 'cancela mi pedido', 'cancela el pedido', 'cancela mi compra', 'ya no quiero mi pedido', 'ya no quiero la compra', 'ya no lo quiero', 'ya no quiero nada', 'cancélalo, ya no lo quiero'];
  const UNIONES = [', ', ' y dime ', ' y dígame ', ' porque ', '. '];
  const DINERO = ['ya pagué', 'ya les giré', 'te mandé la plata', 'les envié el dinero', 'qué hago con el pago que hice', 'si llegó la plata que mandé', 'cómo recupero mi plata', 'cuándo me hacen la devolución', 'si me devuelven lo pagado',
    'cómo hago con lo que transferí', 'dónde está mi dinero', 'ya deposité', 'el pago ya está hecho', 'ya puse la plata', 'ya yapeé', 'qué pasa con mi depósito', 'si tienen mi transferencia', 'cómo me regresan el dinero', 'ya salió de mi cuenta'];
  it('todas van a recepción y ninguna fuerza el vaciado', () => {
    const fallan: string[] = [];
    for (const a of ORDENES) for (const u of UNIONES) for (const d of DINERO) {
      const x = a + u + d;
      if (!pieza.qaPagoYAnula(norm(x)) || pieza.qaPideVaciar(norm(x), [], false, x) !== '') fallan.push(x);
    }
    expect(fallan).toEqual([]);
  });
  for (const negada of ['no pagué todavía, anula mi pedido', 'sin pago todavía, anula mi pedido', 'no puse la plata, anula mi pedido']) {
    it(`NEGADA: «${negada}» no cuenta como dinero enviado`, () => expect(pieza.qaPagoYAnula(norm(negada))).toBe(false));
  }
});

describe('el toque de «Anular pedido» anula (con su huella) y en +54 avisa a recepción', () => {
  for (const e of ESTADOS) {
    it(e, () => {
      const { m, tel } = mundo(e);
      const preguntado = hablar(m, tel, mTexto('ya no quiero ese pedido'));
      const id = /anular:si:[^"]*/.exec(JSON.stringify(preguntado.mensajes[0]!.payload))![0];
      const t = hablar(m, tel, mToque(id, 'Anular pedido'));
      if (e === 'anotado') expect(textos(t).join('\n')).toContain('la anulación la confirma recepción');
      else expect(ficha(m, tel).carrito).toEqual([]);
    });
  }
});
