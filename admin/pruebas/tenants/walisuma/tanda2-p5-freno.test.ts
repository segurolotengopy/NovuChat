/**
 * WALISUMA, TANDA 2, P5: FRENO A LA RÁFAGA DE IMÁGENES, opción A (Andres, 19/12/2026). Dato `imagenesDeProducto.frenoMinutos` (1 a 60; Walisuma: 10).
 * La respuesta a una imagen SIN coincidencia abre una ventana en la ficha (`imagenFrenoHastaMs`); dentro de ella, otra imagen sin coincidencia (o con el texto `imagenAlCatalogo`) sale como `nada` / `freno_imagenes`.
 * NUNCA se frena con un cobro abierto ni un comprobante. Costo: hasta n-1 mensajes MENOS en una ráfaga de n imágenes; 1 solo aviso (con su guarda de 30 min).
 * LÍMITE DECLARADO: las imágenes que llegan A LA VEZ, en ejecuciones paralelas de n8n, leen la ficha antes de que la primera la escriba y todas responden; el freno actúa desde la segunda tanda.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, crear, entrega, mImagen, mTexto, modelo, panelConQr, panelOk, valorMeta } from './mundo';

const RAIZ = new URL('../../../../', import.meta.url);
const leer = (r: string) => readFileSync(new URL(r, RAIZ), 'utf8');
const IDS = new Map(leer('admin/scripts/datos/walisuma/skus.tsv').split('\n').slice(1).filter((l) => l.trim() !== '').map((l) => { const c = l.split('\t'); return [c[2] ?? '', c[1] ?? '']; }));
const CATALOGO_REAL: Record<string, unknown>[] = (JSON.parse(leer('admin/scripts/datos/walisuma/catalogo.json')) as { catalogo: Record<string, unknown>[] }).catalogo.map((c) => ({ id: IDS.get(String(c['nombre'])) ?? '', ...c }));
const ENLACE = 'https://catalogo.example.com/walisuma';
const panel = (extra: Record<string, unknown> = {}) => panelOk({ catalogo: CATALOGO_REAL.map((c) => ({ ...c })), catalogoWeb: { activo: true, derivar: false, enlace: ENLACE }, ...extra });
const imagen = (o: Record<string, unknown>) => ({ categoria: 'foto', texto: '', titular_principal: '', descripcion: '', ...o });
const SIN_COINCIDENCIA = imagen({ texto: 'Sillón de cuero', descripcion: 'un sillón de cuero en una sala' });
const CON_COINCIDENCIA = imagen({ texto: 'Llavero de lagarto', titular_principal: 'Llavero de lagarto' });
const COMPROBANTE = { categoria: 'comprobante', texto: 'Transferencia', monto: '450.00', cuentaDestino: '1*****9', nombreCuenta: 'WALISUMA', fecha: '05/10/2026', hora: '10:00', banco: 'Banco' };
const dato = (o: Record<string, unknown>) => ({ imagenesDeProducto: JSON.stringify({ soloPiezaUnica: true, catalogoSiempre: true, ...o }) });
type Mundo = ReturnType<typeof crear>;
type R = ReturnType<Mundo['turno']>;
let n = 0;
/** Una imagen (o el mensaje dado) como su propia ejecución; `min` es lo que avanza el reloj antes de este turno (0,1 = 6 segundos). */
const enviar = (m: Mundo, min = 0.1, msg: J = mImagen({ caption: 'esta?' })): R => m.turno(entrega(valorMeta(msg, ANA, { wamid: `wamid.F${++n}` })), { avanzarMin: min, tolerarFallo: true });
const plan = (t: R): J => ((t.salidas['Decidir turno']?.[0]?.[0] ?? {}) as J)['plan'] as J;
const mensajes = (ts: R[]) => ts.reduce((s, t) => s + t.mensajes.length, 0);
const avisos = (ts: R[]) => ts.reduce((s, t) => s + t.avisos.length, 0);
/** Un mundo cuya foto se puede cambiar entre turnos (y, si se pide, cuyo panel pasa a tener un cobro real abierto). */
function mundo(base?: J, p = panel()) {
  const estado = { foto: SIN_COINCIDENCIA as unknown, cobro: false };
  const m = crear({ panel: p, ...(base ? { base } : {}), modeloDice: modelo('Con gusto. ¿Qué pieza le interesa?'), dobles: {
    'Describir imagen': () => ({ content: { parts: [{ text: JSON.stringify(estado.foto) }] } }),
    'Traer configuración': () => (estado.cobro ? panelConQr(450, { catalogo: CATALOGO_REAL.map((c) => ({ ...c })) }) : p),
  } });
  return { m, estado };
}
const ficha = (m: Mundo) => ((m.sd['walisuma'] as Record<string, J>)[ANA] ?? {}) as J;

describe('P5: 25 fotos sin coincidencia seguidas dan 1 mensaje y 1 aviso', () => {
  it('Walisuma (frenoMinutos 10, tresNiveles): la primera pasa con la encargada; las otras 24 salen como `nada` / `freno_imagenes`', () => {
    const { m } = mundo();
    const ts = Array.from({ length: 25 }, () => enviar(m));
    expect(mensajes(ts)).toBe(1);
    expect(avisos(ts)).toBe(1);
    expect(plan(ts[0]!)).toMatchObject({ tipo: 'derivar', motivo: 'imagen_sin_coincidencia' });
    for (const t of ts.slice(1)) expect(plan(t)).toMatchObject({ tipo: 'nada', motivo: 'freno_imagenes' });
    expect(Number(ficha(m)['imagenFrenoHastaMs'])).toBeGreaterThan(m.ahora());
  });
  it('el freno también cubre el texto `imagenAlCatalogo` (sin `tresNiveles`): 25 fotos, 1 mensaje', () => {
    const { m } = mundo(dato({ frenoMinutos: 10 }));
    const ts = Array.from({ length: 25 }, () => enviar(m));
    expect(plan(ts[0]!)).toMatchObject({ tipo: 'catalogo_web', textoFijo: 'imagenAlCatalogo' });
    expect(mensajes(ts)).toBe(1);
  });
  it('pasados los 10 minutos vuelve a responder (sin un segundo aviso: la guarda de 30 min) y abre otra ventana', () => {
    const { m } = mundo();
    const a = enviar(m); const b = enviar(m);
    expect(a.mensajes).toHaveLength(1); expect(b.mensajes).toHaveLength(0);
    const c = enviar(m, 11);
    expect(plan(c)).toMatchObject({ tipo: 'derivar', motivo: 'imagen_sin_coincidencia' });
    expect(c.mensajes).toHaveLength(1);
    expect(c.avisos).toHaveLength(0);
    expect(plan(enviar(m))).toMatchObject({ tipo: 'nada', motivo: 'freno_imagenes' });
  });
  it('la frontera de la ventana: a los 9,9 minutos frena; pasados los 10, responde', () => {
    const { m } = mundo();
    enviar(m);
    expect(plan(enviar(m, 9.9))).toMatchObject({ tipo: 'nada', motivo: 'freno_imagenes' });
    expect(plan(enviar(m, 0.2))).toMatchObject({ tipo: 'derivar' });
  });
});

describe('P5 NEGADO: lo que nunca se frena', () => {
  it('una foto CON coincidencia responde siempre y no abre la ventana', () => {
    const { m, estado } = mundo();
    estado.foto = CON_COINCIDENCIA;
    const ts = [enviar(m), enviar(m), enviar(m)];
    for (const t of ts) expect(plan(t)).toMatchObject({ tipo: 'imagen_piezas', piezas: ['llavero-de-lagarto'] });
    expect(mensajes(ts)).toBe(3);
    expect(Number(ficha(m)['imagenFrenoHastaMs'] ?? 0)).toBe(0);
  });
  it('una foto con coincidencia, enviada DENTRO de la ventana abierta por otra sin coincidencia, responde', () => {
    const { m, estado } = mundo();
    expect(enviar(m).mensajes).toHaveLength(1);
    expect(enviar(m).mensajes).toHaveLength(0);
    estado.foto = CON_COINCIDENCIA;
    const t = enviar(m);
    expect(plan(t)).toMatchObject({ tipo: 'imagen_piezas', piezas: ['llavero-de-lagarto'] });
    expect(t.mensajes).toHaveLength(1);
  });
  it('un texto responde dentro de la ventana', () => {
    const { m } = mundo();
    enviar(m);
    expect(enviar(m).mensajes).toHaveLength(0);
    const t = enviar(m, 0.1, mTexto('hola, quiero una billetera'));
    expect(t.mensajes).toHaveLength(1);
  });
  it('un comprobante con el cobro abierto responde (se cotejó) dentro de la ventana', () => {
    const { m, estado } = mundo();
    enviar(m);
    expect(enviar(m).mensajes).toHaveLength(0); // la ventana está abierta
    estado.cobro = true; estado.foto = COMPROBANTE;
    const t = enviar(m);
    expect(plan(t)).toMatchObject({ tipo: 'comprobante' });
    expect(t.mensajes.length).toBeGreaterThan(0);
  });
  it('con la ventana abierta y un cobro real abierto, una imagen que habla de un pago o sin coincidencia NO se frena: va a recepción', () => {
    for (const foto of [imagen({ texto: 'Transferencia exitosa', descripcion: 'captura de pantalla' }), SIN_COINCIDENCIA, imagen({ descripcion: '' })]) {
      const { m, estado } = mundo();
      enviar(m);
      expect(enviar(m).mensajes).toHaveLength(0);
      estado.cobro = true; estado.foto = foto;
      const t = enviar(m);
      expect(plan(t), JSON.stringify(foto)).toMatchObject({ tipo: 'derivar', motivo: 'comprobante_sin_cotejo' });
      expect(t.mensajes).toHaveLength(1);
    }
  });
  it('`frenoMinutos` fuera de 1 a 60, o que no es un entero, no frena (conducta de hoy)', () => {
    for (const v of [0, -5, 61, 1.5, '10', null, true]) {
      const { m } = mundo(dato({ tresNiveles: true, frenoMinutos: v }));
      expect(mensajes(Array.from({ length: 5 }, () => enviar(m))), String(v)).toBe(5);
    }
  });
});

describe('P5 NEGADO: sin el dato, la conducta es la de hoy (25 fotos, 25 mensajes)', () => {
  it('sin `frenoMinutos`, cada foto sin coincidencia responde y la ficha no abre ventana', () => {
    const { m } = mundo(dato({ tresNiveles: true }));
    expect(mensajes(Array.from({ length: 25 }, () => enviar(m)))).toBe(25);
    expect(Number(ficha(m)['imagenFrenoHastaMs'] ?? 0)).toBe(0);
  });
  it('sin `imagenesDeProducto`, igual', () => {
    const { m } = mundo({ imagenesDeProducto: '' });
    expect(mensajes(Array.from({ length: 25 }, () => enviar(m)))).toBe(25);
  });
});
