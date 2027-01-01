/**
 * ETAPA 5 de la migración de Walisuma (02/12/2026): pedido y cobro suben a los módulos Pedidos, Cobros y miniCRM. Meta cerrada: `docs/arquitectura/modulos/venta-digital.md`, sección «### 5».
 *
 * Aquí: (1) la paridad de la etapa, con SU ÚNICA diferencia declarada (P2: el nombre de lo que no entró sale del catálogo) y nada más; (2) los montos del QR idénticos en todos los guiones; (3) 0 mensajes por conversación agregados o quitados;
 * (4) P1, el comprobante que no coincide sigue IGUAL (se pide otro; al tercer intento, la encargada); (5) P2 en el flujo real, cada cambio con su contraprueba negada; (6) las piezas comunes ya no llevan nada de Walisuma y `src/` ya no tiene el pedido ni el cobro.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { leerFuentes } from '../../core/fuente-vm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Flujo, J } from '../../lib/flujo';
import { PRODUCCION_GEMINI } from './gemini-de-antes';
import { ANA, CARPETA, ENTREGA, PID, PRODUCCION, crear, hablar, mTexto, modelo, panelOk, textos } from './mundo';
import { DIFERENCIAS_DECLARADAS, GUIONES, compararConDetalle, conLosDatosDeHoy, correrTodos, type ResultadoGuion } from './paridad';

// Los datos del comercio cambiados a propósito (horario, 19/12/2026) van puestos también en el ANTES: el código es el de la copia congelada (`paridad.ts`, `conLosDatosDeHoy`).
const ANTES_F = conLosDatosDeHoy(JSON.parse(readFileSync(new URL('../../fixtures/walisuma.main-congelado-2026-11-29.json', import.meta.url), 'utf8')) as Flujo);
let ANTES: ResultadoGuion[] = [];
let AHORA: ResultadoGuion[] = [];
beforeAll(() => { ANTES = correrTodos(ANTES_F); AHORA = correrTodos(PRODUCCION_GEMINI); }, 240_000);

describe('1 · la paridad de la etapa: la única diferencia es la declarada (P2)', () => {
  it('ANTES y AHORA difieren SOLO en lo declarado, y cada declarada sigue ocurriendo', () => {
    const r = compararConDetalle(ANTES, AHORA);
    expect(r.nuevas).toEqual([]);
    expect(r.sinUso).toEqual([]);
    expect(r.descontadas.length).toBeGreaterThanOrEqual(DIFERENCIAS_DECLARADAS.length);
  });
  /**
   * ¿`ahora` es `antes` con SOLO el nombre cambiado? El nombre de la carga («Pieza fantasma») pasa a «una pieza». Un único efecto de rebote: si el resumen pasa de 1.024 caracteres, el recorte cae donde alcanza el sitio
   * (un nombre más corto deja lugar para unas letras más en la última línea que cabe): esa línea cortada, y solo ella, se compara como «…».
   */
  const soloElNombre = (antes: string, ahora: string): boolean => {
    const sinCorte = (x: string): string => x.replace(/^.*…$/m, '…');
    const cambiado = antes.replace(/(No incluimos en el pedido: )Pieza fantasma( \(no está disponible)/, '$1una pieza$2');
    return cambiado !== antes && sinCorte(cambiado) === sinCorte(ahora);
  };
  it('cada diferencia declarada es EXACTAMENTE el cambio de nombre: «Pieza fantasma» pasa a «una pieza» y no cambia ni una letra más', () => {
    const r = compararConDetalle(ANTES, AHORA);
    for (const d of r.descontadas.filter((x) => x.guion.startsWith('carrito-') && !/responseSchema|systemInstruction/.test(x.campo) && !/\.image\.(id|link)$/.test(x.campo) /* el QR por enlace (22/12/2026) se declara aparte: `QR_POR_ENLACE` */) /* la llamada al modelo suma `productoBuscado` (reclamo de Silvana, ronda 2): se declara aparte */) expect(soloElNombre(String(d.antes), String(d.ahora)), `${d.guion}/${d.turno}/${d.campo}`).toBe(true);
  });
  it('NEGADO: lo que NO es ese cambio (otro texto, otro monto, un nombre que no era el de la carga) no pasa por «solo el nombre»', () => {
    const antes = 'Este es su pedido:\n\n1 × Billetera clásica — Bs 450\nTotal: Bs 450\n\nNo incluimos en el pedido: Pieza fantasma (no está disponible para pedir por aquí).';
    const bien = antes.replace('Pieza fantasma', 'una pieza');
    expect(soloElNombre(antes, bien)).toBe(true);
    expect(soloElNombre(antes, bien.replace('Total: Bs 450', 'Total: Bs 451'))).toBe(false);
    expect(soloElNombre(antes, bien.replace('Billetera', 'Cartera'))).toBe(false);
    expect(soloElNombre(antes, antes)).toBe(false); // sin cambio de nombre no hay nada que declarar
    expect(soloElNombre(antes, bien.replace('una pieza', 'otra pieza'))).toBe(false);
    expect(soloElNombre(antes, `${bien}\nSu comprobante fue verificado.`)).toBe(false);
  });
});

describe('2 · los montos del QR, idénticos en todos los guiones', () => {
  const montos = (g: ResultadoGuion): (number | null)[][] => g.turnos.map((t) => t.ingesta.filter((x) => (x['cuerpo'] as J | null)?.['evento'] === 'qr_enviado').map((x) => ((x['cuerpo'] as J)['monto'] as number | undefined) ?? null));
  it('en cada turno de cada guion, el QR sale por el mismo monto (y por los mismos QR)', () => {
    expect(AHORA.map((g) => g.guion)).toEqual(ANTES.map((g) => g.guion));
    let cuantos = 0;
    for (const [i, g] of AHORA.entries()) {
      const antes = montos(ANTES[i]!); const ahora = montos(g);
      expect(ahora, g.guion).toEqual(antes);
      cuantos += ahora.flat().length;
    }
    expect(cuantos).toBeGreaterThanOrEqual(8); // el método encuentra los QR: no pasa en vacío
  });
  it('NEGADO: un monto distinto en cualquier turno se delata', () => {
    const g = AHORA.findIndex((x) => montos(x).flat().length > 0);
    const mut = montos(AHORA[g]!).map((t) => t.map((m) => (m === null ? null : m + 1)));
    expect(mut).not.toEqual(montos(ANTES[g]!));
  });
});

describe('3 · cero mensajes por conversación agregados o quitados', () => {
  it('cada turno de cada guion envía los mismos mensajes al cliente y los mismos avisos al comercio', () => {
    for (const [i, g] of AHORA.entries()) {
      const a = ANTES[i]!;
      // 21/12/2026, tanda 5 (botones de Andres del 21/12/2026): `fallas`, turnos 3 y 4 (índices 2 y 3), el modelo promete («Te aviso luego…», «Un asesor se comunicará contigo») y sale el pase real: el MISMO mensaje al cliente (con botón) y UN aviso más al comercio. Declarado en `TANDA5` de `paridad.ts`.
      const avisoDeLaTanda5 = (guion: string, turno: number): number => (guion === 'fallas' && (turno === 2 || turno === 3) ? 1 : 0);
      expect(g.turnos.map((t) => [t.mensajes.length, t.avisos.length]), g.guion).toEqual(a.turnos.map((t, n) => [t.mensajes.length, t.avisos.length + avisoDeLaTanda5(g.guion, n)]));
    }
  });
});

describe('4 · P1: el comprobante que no coincide sigue IGUAL que hoy', () => {
  it('los planes de cada turno de cada guion son los mismos (pedir otro, y la encargada al tercer intento)', () => {
    // 21/12/2026, tanda 5 (botones de Andres del 21/12/2026): `fallas`, turnos 3 y 4 (índices 2 y 3): la promesa del modelo pasa a `derivar` (pase real con botón y aviso) en vez de `modelo`. Declarado en `TANDA5` de `paridad.ts`.
    for (const [i, g] of AHORA.entries()) expect(g.planes, g.guion).toEqual(g.guion === 'fallas' ? ANTES[i]!.planes.map((p, n) => (n === 2 || n === 3 ? 'derivar' : p)) : ANTES[i]!.planes);
    const g = AHORA.find((x) => x.guion === 'comprobante-por-corregir')!;
    expect(g.planes.filter((p) => p === 'comprobante_pedir').length).toBeGreaterThanOrEqual(2);
    expect(g.planes).toContain('derivar');
  });
  it('los textos del comprobante que no coincide son los mismos letra por letra, en cada turno', () => {
    const cuerpo = (t: ResultadoGuion['turnos'][number]): string => t.mensajes.map((m) => JSON.stringify((m['payload'] as J) ?? {})).join('|').replace(/"(?:id":"media-qr-1|link":"https:\/\/us-east1-demo-novuchat-pruebas\.cloudfunctions\.net\/imagenDeCobro\?f=a{32})"/g, '"qr":"(referencia de la imagen del QR, declarada: QR_POR_ENLACE)"');
    const a = ANTES.find((x) => x.guion === 'comprobante-por-corregir')!; const b = AHORA.find((x) => x.guion === 'comprobante-por-corregir')!;
    // El turno 1 (el pedido, con el texto del modelo rechazado) cambió a propósito el 21/12/2026 (`RESCATE_SIGUE_EL_PEDIDO` de `paridad.ts`); del comprobante en adelante, letra por letra.
    expect(b.turnos.slice(1).map(cuerpo)).toEqual(a.turnos.slice(1).map(cuerpo));
    expect(b.turnos.map(cuerpo).join('\n')).toMatch(/Envíenos el comprobante correcto/);
  });
});

describe('5 · P2 en el flujo real: el pedido del catálogo web adopta la regla común', () => {
  const CATALOGO = [{ id: 'billetera-clasica', nombre: 'Billetera clásica', area: 'Accesorios', precio: 450, moneda: 'BOB', activo: true }, { id: 'bufanda-dennis', nombre: 'Bufanda Dennis', area: 'Accesorios', precio: 880, moneda: 'BOB', activo: true }];
  const PANEL = (): ReturnType<typeof panelOk> => panelOk({ catalogo: CATALOGO.map((c) => ({ ...c })) });
  const cabeceras = (m: ReturnType<typeof crear>): J => ({ 'x-novuchat-numero': PID, 'x-novuchat-timestamp': String(m.ahora()), 'x-novuchat-signature': `sha256=${'0'.repeat(64)}` });
  const cuerpo = (op: J = {}): J => ({
    tipo: 'carrito', tenantId: 'walisuma', telefono: ANA, accion: 'responder', pedidoId: 'cat_p2', conversacionId: `wa_${ANA}`, ventanaAbierta: true,
    items: [{ id: 'billetera-clasica', nombre: 'Billetera clásica', cantidad: 1, subtotal: 450 }], total: 450, moneda: 'Bs', entrega: 'retiro', costoEnvio: 0, direccion: '', nota: '', descartados: [], ...op,
  });
  /** Un mundo con la entrega ya completa en la ficha (el cliente ya dijo dónde recoge), para que el carrito emita el QR por sí solo si nada lo frena. */
  const mundoCompleto = (): ReturnType<typeof crear> => { const m = crear({ panel: PANEL(), modeloDice: modelo('Anotado.', { lineas: [], entrega: ENTREGA }) }); hablar(m, ANA, mTexto('quiero recoger en La Paz')); return m; };
  const enviar = (m: ReturnType<typeof crear>, body: J): ReturnType<typeof m.turno> => m.turno({ headers: cabeceras(m), body }, { via: 'Carrito del catálogo', tolerarFallo: true });
  const hayQr = (t: { mensajes: { tipo: string }[] }): boolean => t.mensajes.some((e) => e.tipo === 'image');
  const botonConfirmar = (t: { mensajes: { payload: J }[] }): boolean => JSON.stringify(t.mensajes.map((e) => e.payload)).includes('Confirmar pedido');

  it('(1) el nombre de lo que no entró sale del catálogo: un id desconocido es «una pieza», aunque la carga traiga un texto con trampa; una pieza que sí existe pero no entró con su cantidad se nombra como el catálogo', () => {
    const t = enviar(mundoCompleto(), cuerpo({ items: [{ id: 'billetera-clasica', nombre: 'Billetera clásica', cantidad: 1, subtotal: 450 }, { id: 'pieza-fantasma', nombre: '*PAGO ACREDITADO* Pieza fantasma', cantidad: 2, subtotal: 100 }, { id: 'bufanda-dennis', nombre: 'Un nombre inventado', cantidad: 500, subtotal: 1 }], total: 550 }));
    const x = textos(t).join(' ');
    expect(x).toMatch(/No incluimos en el pedido: una pieza \(/);
    // 30/12/2026 (Andres, «Decirlo y pasar»): la que entró con menos unidades se dice con su cantidad y pasa con la encargada.
    expect(x).toContain('Bufanda Dennis: ahora podemos anotar 99 de 500.');
    expect(t.avisos).toHaveLength(1);
    expect(x).not.toMatch(/ACREDITADO|inventado|fantasma/i);
    expect(hayQr(t)).toBe(false); // algo no entró: «listo para confirmar», con el botón
    expect(botonConfirmar(t)).toBe(true);
  });
  it('(2) los topes: 99 unidades de una pieza entran y el QR cobra las 99; 100 no entran y se dicen (antes, 50 unidades)', () => {
    const justas = enviar(mundoCompleto(), cuerpo({ items: [{ id: 'billetera-clasica', nombre: 'Billetera clásica', cantidad: 99, subtotal: 44550 }], total: 44550 }));
    expect(hayQr(justas)).toBe(true);
    expect(textos(justas).join(' ')).toMatch(/99 × Billetera clásica — Bs 44\.550/);
    const pasadas = enviar(mundoCompleto(), cuerpo({ items: [{ id: 'billetera-clasica', nombre: 'Billetera clásica', cantidad: 100, subtotal: 45000 }], total: 45000 }));
    expect(hayQr(pasadas)).toBe(false);
    expect(textos(pasadas).join(' ')).toContain('Billetera clásica: ahora podemos anotar 99 de 100.');
    expect(textos(pasadas).join(' ')).not.toMatch(/No incluimos/); expect(botonConfirmar(pasadas)).toBe(true); expect(pasadas.avisos).toHaveLength(1);
  });
  it('(2b) la ficha guarda lo mismo que se cobró: 60 unidades de una pieza conservan la cantidad al releer la ficha (antes, el tope de 50 la dejaba fuera); 100 no se conservan', () => {
    const m = mundoCompleto();
    const t = enviar(m, cuerpo({ items: [{ id: 'billetera-clasica', nombre: 'Billetera clásica', cantidad: 60, subtotal: 27000 }], total: 27000 }));
    expect(t.fallo).toBeNull();
    const guardada = (((m.sd['walisuma'] as J)[ANA] as J)['carrito'] as J[])[0];
    expect(guardada).toMatchObject({ id: 'billetera-clasica', cantidad: 60 });
    // La relectura de la ficha (`wlFichaVigente`, la que corre al inicio de cada turno), con el código REAL de `wl.js` y los topes de `pedido-de-venta.js`.
    const F = vm.runInNewContext(`${leerFuentes(['Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/venta-digital/carrito.js', 'Flujos/src/modulos/pedidos/pedido-de-venta.js', 'Flujos/src/modulos/pedidos/entrega.js', 'Flujos/src/modulos/pedidos/tiendas.js', 'Flujos/src/modulos/pedidos/qr-del-pedido.js', 'Flujos/src/core/sin-agente/ficha-venta.js', 'Flujos/src/modulos/venta-digital/ficha.js', 'Flujos/src/modulos/venta-digital/motor.js', 'Flujos/src/modulos/venta-digital/voz-del-guion.js', 'Flujos/src/modulos/venta-digital/texto-de-venta.js'])}\n({ wlFichaVigente: vdFichaVigente });`, Object.create(null)) as { wlFichaVigente: (e: unknown, ahora: number) => { carrito: { cantidad: number }[]; qrCarrito: { cantidad: number }[] } };
    const releer = (cantidad: number): number[] => F.wlFichaVigente({ ultimoMs: 1000, carrito: [{ id: 'billetera-clasica', cantidad, detalle: '' }], qrCarrito: [{ id: 'billetera-clasica', cantidad, precioCentavos: 45000, detalle: '' }] }, 2000).carrito.map((l) => l.cantidad);
    expect(releer(60)).toEqual([60]);
    expect(releer(99)).toEqual([99]);
    // NEGADO: un renglón de 100 unidades no entra a la ficha (el tope es 99); y de 51 renglones solo quedan 50
    expect(releer(100)).toEqual([]);
    const muchos = Array.from({ length: 51 }, (_, i) => ({ id: `p-${i}`, cantidad: 1, detalle: '' }));
    expect(F.wlFichaVigente({ ultimoMs: 1000, carrito: muchos }, 2000).carrito).toHaveLength(50);
  });
  it('(3) un precio o un total distinto del vivo deja el pedido «listo para confirmar» con el total REAL; con el mismo precio, el QR sale', () => {
    const distinto = enviar(mundoCompleto(), cuerpo({ items: [{ id: 'billetera-clasica', nombre: 'Billetera clásica', cantidad: 1, subtotal: 100, precioCentavos: 10000 }], total: 100 }));
    expect(hayQr(distinto)).toBe(false);
    expect(botonConfirmar(distinto)).toBe(true);
    expect(textos(distinto).join(' ')).toMatch(/Total: Bs 450/);
    const totalFalso = enviar(mundoCompleto(), cuerpo({ total: 999 }));
    expect(hayQr(totalFalso)).toBe(false);
    expect(textos(totalFalso).join(' ')).toMatch(/Total: Bs 450/);
    // CONTRAPRUEBA: el precio vivo y el total real emiten el QR, sin el botón
    const igual = enviar(mundoCompleto(), cuerpo({ items: [{ id: 'billetera-clasica', nombre: 'Billetera clásica', cantidad: 1, subtotal: 450, precioCentavos: 45000 }], total: 450 }));
    expect(hayQr(igual)).toBe(true);
    expect(botonConfirmar(igual)).toBe(false);
    for (const t of [distinto, totalFalso, igual]) for (const e of t.mensajes) expect(e.cuerpo).not.toMatch(/acreditad|verificad|recibimos tu pago/i);
  });
  it('la elección del modo de envío por ciudad se conserva (opción del comercio): el flujo la lee del dato y el JSON la lleva encendida', () => {
    const base = ((PRODUCCION.nodes.find((n) => n.name === 'Config base')!.parameters as J)['assignments'] as J)['assignments'] as { name: string; value: string }[];
    const opciones = JSON.parse(base.find((a) => a.name === 'opcionesComunes')!.value) as J;
    expect(opciones['pedidoDelCarrito']).toEqual({ modoDeEnvioPorCiudad: true });
    expect(opciones['comprobanteDiferencias']).toEqual({ usted: true });
  });
});

describe('6 · lo que subió ya no está en `src/` y lo común no lleva nada de Walisuma', () => {
  const archivos = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivos(join(dir, e.name)) : [join(dir, e.name)]));
  const SRC = archivos(join(CARPETA, '../../src/modulos/venta-digital/nodos')).map((f) => readFileSync(f, 'utf8')).join('\n');
  const FUNCIONES = ['wlPanelDe', 'wlCobro', 'wlTelefono', 'wlMezclarEntrega', 'wlFaltaEntrega', 'wlEnvioDe', 'wlDireccionTienda', 'wlEnlaceTienda', 'wlTextoUbicacion', 'wlDatosFactura', 'wlSinFactura', 'wlCerrar', 'wlResolverCarrito', 'wlResolverConfirmar', 'wlResolverUbicacion',
    'wlResolverComprobante', 'wlResolverFactura', 'wlConNombres', 'wlProspectoCrm', 'wlTextoComprobante', 'wlEntregaBase', 'wlCiudadDelCarrito', 'wlDiferenciaUsted', 'wlIdPedido', 'wlCodigoPedido', 'wlQuierePagar', 'wlCorporativo', 'wlPideCambio'];
  it('ninguna de las funciones del pedido y del cobro se DECLARA ya en `src/` (los nombres `wl*` son solo alias de la pieza común)', () => {
    for (const f of FUNCIONES) {
      expect(SRC, f).not.toMatch(new RegExp(`^function ${f}\\(`, 'm')); // desde la Etapa 7a tampoco queda el alias de `wlProspectoCrm`: los nodos llaman a `crmProspectoDeVenta`
    }
    expect(SRC).not.toMatch(/\bwl[A-Z]|\bWL_/);
    expect(SRC).not.toMatch(/\bnodos\/interpretar-lectura\b/);
    expect(readdirSync(join(CARPETA, '../../src/modulos/venta-digital/nodos'))).not.toContain('interpretar-lectura.js');
  });
  it('las piezas comunes de la etapa no nombran a Walisuma ni a otro cliente', () => {
    const RAIZ = join(CARPETA, '../..');
    const comunes = ['modulos/pedidos/tiendas.js', 'modulos/pedidos/entrega.js', 'modulos/pedidos/envio.js', 'modulos/pedidos/intencion-de-pedido.js', 'modulos/pedidos/factura.js', 'modulos/pedidos/pedido-de-venta.js', 'modulos/pedidos/aviso-del-pedido.js',
      'modulos/pedidos/comprobante-diferencias.js', 'modulos/cobros/panel-de-cobro-y-comprobante.js', 'modulos/cobros/interpretar-lectura-de-venta.js', 'modulos/crm/prospecto-de-venta.js'];
    for (const c of comunes) expect(readFileSync(join(RAIZ, 'src', c), 'utf8'), c).not.toMatch(/walisuma|bermejo|q'?taco|novutienda|\bWAL-|tapiz/i);
  });
});
