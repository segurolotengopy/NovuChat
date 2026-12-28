/**
 * WALISUMA, TANDA 2, P4: FOTOS EN TRES NIVELES (Andres, 19/12/2026, opción (a)). Dato `imagenesDeProducto.tresNiveles`:
 *   coincidencia CLARA (2 o más palabras del nombre, o el nombre entero si tiene una sola) → las piezas con su precio del CATÁLOGO, una o en lista;
 *   coincidencia débil o nula («Cartera» sola) → pasar con la encargada: aviso (guarda de 30 min) y botón; NUNCA el catálogo ni una pieza adivinada por una palabra.
 * El caso de origen: una foto de la «Cartera Diora» (que no estaba en el catálogo) recibió la «Cartera sobre de aguayo» a Bs 759 por compartir la palabra «Cartera».
 * Se prueba NEGANDO. Mensajes al cliente: 0 agregados. Avisos: +1 por foto derivada (con la guarda de 30 min de las consultas).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, mImagen, panelConQr, panelOk, textos } from './mundo';

const RAIZ = new URL('../../../../', import.meta.url);
const leer = (r: string) => readFileSync(new URL(r, RAIZ), 'utf8');
const IDS = new Map(leer('admin/scripts/datos/walisuma/skus.tsv').split('\n').slice(1).filter((l) => l.trim() !== '').map((l) => { const c = l.split('\t'); return [c[2] ?? '', c[1] ?? '']; }));
const CATALOGO_REAL: Record<string, unknown>[] = (JSON.parse(leer('admin/scripts/datos/walisuma/catalogo.json')) as { catalogo: Record<string, unknown>[] }).catalogo.map((c) => ({ id: IDS.get(String(c['nombre'])) ?? '', ...c }));
const DIORA = { id: 'cartera-diora', nombre: 'Cartera Diora', descripcion: 'Cartera de aguayo.', area: 'Accesorios · Carteras', precio: 890, moneda: 'BOB', activo: true };
const ENLACE = 'https://catalogo.example.com/walisuma';
const panel = (conDiora = false, extra: Record<string, unknown> = {}) => panelOk({ catalogo: [...CATALOGO_REAL, ...(conDiora ? [DIORA] : [])].map((c) => ({ ...c })), catalogoWeb: { activo: true, derivar: false, enlace: ENLACE }, ...extra });
const imagen = (o: Record<string, unknown>) => ({ categoria: 'foto', texto: '', titular_principal: '', descripcion: '', ...o });
type T = ReturnType<typeof hablar>;
const plan = (t: T) => ((t.salidas['Decidir turno']?.[0]?.[0] ?? {}) as Record<string, any>)['plan'] as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const cuerpo = (t: T) => textos(t).join(' ');
const SIN = JSON.stringify({ soloPiezaUnica: true, catalogoSiempre: true }); // el dato de antes de la tanda 2 (sin `tresNiveles` ni `frenoMinutos`)
const turno = (clasificacion: unknown, p = panel(), base?: Record<string, unknown>) => { const m = crear({ panel: p, medio: { clasificacion } as never, ...(base ? { base } : {}) }); return { m, t: hablar(m, ANA, mImagen({ caption: 'es de ustedes?' })) }; };
const derivaSinCoincidencia = (t: T) => {
  expect(plan(t)).toMatchObject({ tipo: 'derivar', motivo: 'imagen_sin_coincidencia' });
  expect(cuerpo(t)).toMatch(/Nuestra encargada puede ayudarle a identificar esa pieza con precisión/);
  expect(cuerpo(t)).not.toMatch(/Bs \d/);
  expect(t.mensajes).toHaveLength(1);
  expect(JSON.stringify(t.mensajes[0]?.payload)).toContain('interactive'); // el botón para escribirle directo
  expect(JSON.stringify(t.mensajes[0]?.payload)).not.toContain(ENLACE); // nunca el catálogo
  expect(t.avisos).toHaveLength(1);
  expect(t.registro.map((r) => r.nodo)).not.toContain('Conversar con el modelo');
};

describe('el dato de Walisuma', () => {
  it('config-base.json enciende `tresNiveles` y el freno de 10 minutos, y conserva lo anterior', () => {
    const d = (JSON.parse(leer('admin/scripts/datos/walisuma/config-base.json')) as Record<string, any>)['imagenesDeProducto']; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(d).toEqual({ soloPiezaUnica: true, catalogoSiempre: true, tresNiveles: true, frenoMinutos: 10 });
  });
});

describe('P4: la foto sin pieza clara pasa con la encargada, con aviso y botón', () => {
  it('el caso de Bs 759: la Cartera Diora fuera del catálogo deriva y nunca da la «Cartera sobre de aguayo»', () => {
    const { t } = turno(imagen({ texto: 'Cartera Diora', titular_principal: 'Cartera Diora', descripcion: 'una cartera de aguayo de colores' }));
    derivaSinCoincidencia(t);
    expect(cuerpo(t)).not.toMatch(/759|sobre de aguayo/);
  });
  it('«Cartera» sola (coincidencia débil con varias carteras) deriva', () => {
    const { t } = turno(imagen({ texto: 'Cartera', titular_principal: 'Cartera', descripcion: 'una cartera' }), panel(true));
    derivaSinCoincidencia(t);
    expect(cuerpo(t)).not.toMatch(/Diora|890|759/);
  });
  it('una foto sin texto (solo la descripción) deriva', () => {
    const { t } = turno(imagen({ descripcion: 'una mujer sosteniendo una bolsa en la calle' }));
    derivaSinCoincidencia(t);
  });
  it('la Cartera Diora EN el catálogo sale con su precio del catálogo, ella sola, con el botón del catálogo y sin aviso', () => {
    const { t } = turno(imagen({ texto: 'Cartera Diora', titular_principal: 'Cartera Diora' }), panel(true));
    expect(plan(t)).toMatchObject({ tipo: 'imagen_piezas', piezas: ['cartera-diora'] });
    expect(cuerpo(t)).toMatch(/Cartera Diora: Bs 890/);
    expect(cuerpo(t)).not.toMatch(/759|sobre de aguayo/);
    expect(JSON.stringify(t.mensajes[0]?.payload)).toContain(ENLACE);
    expect(t.mensajes).toHaveLength(1); expect(t.avisos).toHaveLength(0);
  });
  it('dos piezas claras salen en UNA lista, con su precio, sin desvío al catálogo', () => {
    const { t } = turno(imagen({ texto: 'Gorro Esperanza y Mitón Esperanza', titular_principal: 'Esperanza' }));
    expect(plan(t).piezas).toHaveLength(2);
    expect(cuerpo(t)).toMatch(/• Gorro Esperanza: Bs \d/);
    expect(cuerpo(t)).toMatch(/• Mitón Esperanza: Bs \d/);
    expect(cuerpo(t)).not.toMatch(/Cuello Esperanza/); // una sola palabra («esperanza») es débil
    expect(t.mensajes).toHaveLength(1); expect(t.avisos).toHaveLength(0);
  });
});

describe('P4 NEGADO: lo que no cambia', () => {
  it('un comprobante con el cobro abierto sigue igual: se cotejó y nunca se tomó por foto', () => {
    const m = crear({ panel: panelConQr(450), medio: { clasificacion: { categoria: 'comprobante', texto: 'Cartera Diora', monto: '450.00' } as never } });
    const t = hablar(m, ANA, mImagen({ caption: 'ya pagué' }));
    expect(plan(t)).toMatchObject({ tipo: 'comprobante' });
  });
  it('una imagen que habla de un pago, con el cobro abierto, sigue yendo a recepción sin cotejar (nunca una foto sin coincidencia)', () => {
    const m = crear({ panel: panelConQr(450), medio: { clasificacion: { categoria: 'foto', texto: 'Transferencia exitosa Cartera', descripcion: 'captura' } as never } });
    const t = hablar(m, ANA, mImagen());
    expect(plan(t)).toMatchObject({ tipo: 'derivar', motivo: 'comprobante_sin_cotejo' });
  });
  it('con el cobro abierto, una foto sin texto no se toma por «sin coincidencia»: va a recepción como comprobante sin cotejar', () => {
    const m = crear({ panel: panelConQr(450), medio: { clasificacion: { categoria: 'foto', texto: '', descripcion: 'una mujer con una bolsa' } as never } });
    const t = hablar(m, ANA, mImagen());
    expect(plan(t)).toMatchObject({ tipo: 'derivar', motivo: 'comprobante_sin_cotejo' });
  });
  it('una foto con una coincidencia clara de una sola pieza responde igual que hoy', () => {
    const { t } = turno(imagen({ texto: 'Llavero de lagarto', titular_principal: 'Llavero de lagarto' }));
    expect(plan(t)).toMatchObject({ tipo: 'imagen_piezas', piezas: ['llavero-de-lagarto'] });
    expect(cuerpo(t)).toMatch(/Llavero de lagarto: Bs 180/);
  });
  it('una escena de campaña de varias piezas sigue igual: la lista, no el catálogo ni recepción', () => {
    const { t } = turno(imagen({ descripcion: 'mesa con individuales tejidos beige con flecos y platos blancos' }));
    expect(plan(t)).toMatchObject({ tipo: 'imagen_piezas', piezas: ['individuales-tacana', 'posavasos-tacana'] });
    expect(t.avisos).toHaveLength(0);
  });
  it('la foto EXACTA de una referencia del comercio gana igual', () => {
    const m = crear({ panel: panel(), medio: { clasificacion: imagen({ texto: 'Cartera', descripcion: 'cartera' }) as never }, dobles: { 'Comparar con fotos de referencia': () => ({ ok: true, ref: 'camp-llavero', tipo: 'piezas', piezas: ['llavero-de-lagarto'], sugerencia: null, motivo: null, texto: null }) } });
    const t = hablar(m, ANA, mImagen({ caption: 'es de ustedes?' }));
    expect(plan(t)).toMatchObject({ tipo: 'imagen_piezas', piezas: ['llavero-de-lagarto'], exacta: true });
  });
  it('si el clasificador falla (sin lectura), el texto fijo de siempre y sin aviso: nada se inventa', () => {
    const { t } = turno(null);
    expect(plan(t)).toMatchObject({ tipo: 'imagen_otra' });
    expect(t.avisos).toHaveLength(0);
  });
  it('un documento sigue su camino', () => {
    const m = crear({ panel: panel(), medio: { clasificacion: imagen({ texto: 'Cartera', descripcion: 'cartera' }) as never, mime: 'application/pdf' } });
    const t = hablar(m, ANA, { type: 'document', document: { id: 'media-doc', mime_type: 'application/pdf', filename: 'catalogo.pdf' } });
    expect(plan(t)).toMatchObject({ tipo: 'imagen_otra', documento: true });
  });
});

describe('P4 NEGADO: sin `tresNiveles` la conducta es la de hoy', () => {
  it('«Cartera Diora» fuera del catálogo vuelve a dar la pieza de Bs 759 (la palabra del tipo basta), sin aviso', () => {
    const { t } = turno(imagen({ texto: 'Cartera Diora', titular_principal: 'Cartera Diora' }), panel(), { imagenesDeProducto: SIN });
    expect(plan(t)).toMatchObject({ tipo: 'imagen_piezas' });
    expect(cuerpo(t)).toMatch(/Bs 759/);
    expect(t.avisos).toHaveLength(0);
  });
  it('con `tresNiveles: false` o con un valor que no es verdadero, igual que sin la clave', () => {
    for (const v of [false, 'true', 1, null]) {
      const { t } = turno(imagen({ texto: 'Cartera Diora', titular_principal: 'Cartera Diora' }), panel(), { imagenesDeProducto: JSON.stringify({ soloPiezaUnica: true, catalogoSiempre: true, tresNiveles: v }) });
      expect(cuerpo(t), String(v)).toMatch(/Bs 759/);
    }
  });
  it('una foto sin coincidencia vuelve al botón del catálogo (`soloPiezaUnica`), sin aviso', () => {
    const { t } = turno(imagen({ texto: 'Sillón de cuero', descripcion: 'un sillón de cuero en una sala' }), panel(), { imagenesDeProducto: SIN });
    expect(plan(t)).toMatchObject({ tipo: 'catalogo_web', textoFijo: 'imagenAlCatalogo' });
    expect(t.avisos).toHaveLength(0);
  });
  it('sin el dato `imagenesDeProducto` (texto vacío) responde la lista de siempre', () => {
    const { t } = turno(imagen({ descripcion: 'mesa con individuales tejidos beige con flecos y platos blancos' }), panel(), { imagenesDeProducto: '' });
    expect(plan(t)).toMatchObject({ tipo: 'imagen_piezas', piezas: ['individuales-tacana', 'posavasos-tacana'] });
  });
});
