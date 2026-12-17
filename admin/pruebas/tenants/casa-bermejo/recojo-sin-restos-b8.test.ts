/**
 * B8a de la auditoría de venta (14/12/2026): elegir el RECOJO borra el destino del envío (departamento, provincia, ciudad, dirección y aclaración) al leer la entrega (`bmEntregaDeFicha`).
 * Ni el prompt del modelo ni una comparación (QR abierto, botón «Confirmar pedido») arrastran un destino viejo. Mensajes por conversación: 0 agregados (el camino envío → recojo → envío vuelve a pedir el destino).
 * Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, mLista, mTexto, mToque, modeloSano, panelConQr, sembrarEntrega, CELULAR_BO, type Opciones } from './mundo';

/** El catálogo de Argentina (en pesos): la billetera. */
const CAT_AR = catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [{ ...CATALOGO[1], moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true }] as never);

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const J = (x: unknown): string => JSON.stringify(x);
const fichaDe = (m: Mund, tel: string): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[tel] ?? {};
const idBoton = (t: Turno): string => /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(t.mensajes.map((x) => J(x.payload)).join(' '))?.[1] ?? 'pedido:confirmar:sin-boton';
const hayQr = (t: Turno): boolean => t.mensajes.some((x) => x.tipo === 'image' && /qr/i.test(J(x.payload)));
const eventos = (t: Turno): string[] => t.llamadas.ingesta.map((x) => String(x['evento'] ?? ''));
/** La línea «DATOS DE ENTREGA» del prompt (la instrucción del sistema), o '' si el modelo no corrió. */
const datosDelPrompt = (llamadas: LlamadaDoble[]): string => /DATOS DE ENTREGA[^\n]*/.exec(J(llamadas[llamadas.length - 1]?.cuerpo ?? {}).replace(/\\n/g, '\n'))?.[0] ?? '';

function conModelo(o: Opciones = {}): { m: Mund; llamadas: LlamadaDoble[] } {
  const llamadas: LlamadaDoble[] = [];
  const sano = modeloSano((t) => ({ nombre: t }));
  const m = crear({ modeloDice: ((ll: LlamadaDoble) => { llamadas.push(ll); return sano(ll); }) as Opciones['modeloDice'], ...o });
  return { m, llamadas };
}

describe('B8a: el recojo no arrastra el destino del envío', () => {
  it('envío con departamento y «Cochabamba, flota Trans X», luego «mejor lo recojo»: la entrega queda sin destino y el prompt siguiente no lo nombra', () => {
    const { m, llamadas } = conModelo();
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mToque('entrega:envio', 'Envío'));
    hablar(m, ANA, mLista('dep:cb', 'Cochabamba'));
    hablar(m, ANA, mTexto('Cochabamba, flota Trans X'));
    expect(fichaDe(m, ANA)['entrega']['ciudad']).toBe('Cochabamba');
    hablar(m, ANA, mTexto('mejor lo recojo en tienda'));
    const e = fichaDe(m, ANA)['entrega'];
    expect(e['modo']).toBe('Retiro en tienda');
    expect([e['departamento'], e['ciudad'], e['aclaracion'], e['provincia'], e['direccion']]).toEqual(['', '', '', '', '']);
    hablar(m, ANA, mTexto('¿la billetera es de cuero legítimo?'));
    const datos = datosDelPrompt(llamadas);
    expect(datos).toMatch(/Retiro en tienda/);
    expect(datos).not.toMatch(/Cochabamba|flota/i);
  });
  it('recojo y otra vez envío: se vuelve a pedir el departamento (sale la lista)', () => {
    const { m } = conModelo();
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mToque('entrega:envio', 'Envío'));
    hablar(m, ANA, mLista('dep:cb', 'Cochabamba'));
    hablar(m, ANA, mTexto('Cochabamba, oficina Zona Sur'));
    hablar(m, ANA, mTexto('mejor lo recojo en tienda'));
    const t = hablar(m, ANA, mTexto('mejor que me lo envíen'));
    expect(fichaDe(m, ANA)['entrega']['departamento']).toBe('');
    expect(fichaDe(m, ANA)['pide']).toEqual(['departamento']);
    expect(J(t.mensajes.map((x) => x.payload))).toMatch(/dep:cb/);
  });
  it('Argentina: envío con provincia, ciudad y dirección, luego recojo: los tres quedan vacíos', () => {
    const { m } = conModelo({ catalogo: CAT_AR });
    hablar(m, ARGENTINO, mTexto('quiero una billetera'));
    hablar(m, ARGENTINO, mToque('entrega:envio', 'Envío'));
    hablar(m, ARGENTINO, mTexto('Córdoba, Río Cuarto, Av. Sabattini 120'));
    expect(fichaDe(m, ARGENTINO)['entrega']['provincia']).toBe('Córdoba');
    hablar(m, ARGENTINO, mTexto('mejor lo recojo en tienda'));
    const e = fichaDe(m, ARGENTINO)['entrega'];
    expect([e['provincia'], e['ciudad'], e['direccion']]).toEqual(['', '', '']);
  });
  it('una ficha VIVA con recojo y un destino viejo guardado, con el QR abierto: «hola» no cancela el cobro', () => {
    const { m } = conModelo();
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
    const resumen = hablar(m, ANA, mTexto('Ana Pérez 4412345 ' + CELULAR_BO));
    const q = hablar(m, ANA, mToque(idBoton(resumen), 'Confirmar pedido'));
    expect(hayQr(q)).toBe(true);
    m.dobles['Traer configuración'] = () => panelConQr(450);
    Object.assign(fichaDe(m, ANA)['entrega'], { departamento: 'dep:cb', ciudad: 'Cochabamba', aclaracion: 'flota vieja' });
    const t = hablar(m, ANA, mTexto('hola'));
    expect(eventos(t)).not.toContain('cobro_cancelado');
  });
  it('la misma ficha viva (recojo con destino viejo) y el botón «Confirmar pedido» ya emitido: confirma y sale el QR', () => {
    const { m } = conModelo();
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
    const resumen = hablar(m, ANA, mTexto('Ana Pérez 4412345 ' + CELULAR_BO));
    Object.assign(fichaDe(m, ANA)['entrega'], { departamento: 'dep:cb', ciudad: 'Cochabamba' });
    const q = hablar(m, ANA, mToque(idBoton(resumen), 'Confirmar pedido'));
    expect(hayQr(q)).toBe(true);
  });
  it('NEGADO: el envío conserva su destino (sembrado) y el prompt lo nombra', () => {
    const { m, llamadas } = conModelo();
    hablar(m, ANA, mTexto('quiero una billetera'));
    sembrarEntrega(m, ANA, { modo: 'Envío', departamento: 'dep:cb', ciudad: 'Cochabamba' });
    hablar(m, ANA, mTexto('¿la billetera es de cuero legítimo?'));
    expect(fichaDe(m, ANA)['entrega']['ciudad']).toBe('Cochabamba');
    expect(datosDelPrompt(llamadas)).toMatch(/Cochabamba/);
  });
});
