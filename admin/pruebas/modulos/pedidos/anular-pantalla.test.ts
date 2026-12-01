/**
 * LA PANTALLA DE «ANULAR PEDIDO» (A10) Y EL AVISO DE RECHAZO (A3). Pura: lo que la pantalla decide, sin React.
 * El servidor vuelve a negar todo (`anular-externo.test.ts`); esto solo evita mostrar de más y perder el aviso.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  estaAnulado, estaAnulando, leerErrorDeAnular, puedeAnularse, QUE_HACER_SIN_STOCK, rechazoDelPedido, TEXTO_CONFIRMAR_ANULACION, TEXTO_SIN_STOCK,
} from '../../../web/src/modulos/pedidos/confirmar.ts';

const aqui = dirname(fileURLToPath(import.meta.url));
const PANTALLA = readFileSync(join(aqui, '..', '..', '..', 'web', 'src', 'modulos', 'pedidos', 'Pedidos.tsx'), 'utf8');
const CODIGO = PANTALLA.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');

describe('A10: el botón «Anular pedido»', () => {
  it('aparece solo en un pedido externo `confirmado` y para el administrador', () => {
    expect(puedeAnularse({ catalogo: 'externo', estado: 'confirmado' }, 'admin')).toBe(true);
  });
  it('NIEGA: no hay botón en otros estados, en pedidos no externos ni sin datos', () => {
    for (const p of [
      { catalogo: 'externo', estado: 'recibido' }, { catalogo: 'externo', estado: 'confirmando' }, { catalogo: 'externo', estado: 'anulando' },
      { catalogo: 'externo', estado: 'anulado' }, { catalogo: 'externo', estado: 'cancelado' }, { catalogo: 'externo', estado: 'reemplazado' },
      { catalogo: 'propio', estado: 'confirmado' }, { catalogo: undefined, estado: 'confirmado' }, { catalogo: 'externo' }, {},
    ]) expect(puedeAnularse(p, 'admin')).toBe(false);
  });
  it('NIEGA: tampoco para el operador (D5), ingesta, sin rol o un rol inventado', () => {
    for (const rol of ['oper', 'ingesta', null, undefined, '', 'propietario', 'ADMIN']) {
      expect(puedeAnularse({ catalogo: 'externo', estado: 'confirmado' }, rol)).toBe(false);
    }
  });
  it('rótulos «Anulando…» y «Anulado» solo para su estado y su catálogo', () => {
    expect(estaAnulando({ catalogo: 'externo', estado: 'anulando' })).toBe(true);
    expect(estaAnulado({ catalogo: 'externo', estado: 'anulado' })).toBe(true);
    for (const p of [{ catalogo: 'propio', estado: 'anulando' }, { catalogo: 'externo', estado: 'confirmado' }, {}]) {
      expect(estaAnulando(p)).toBe(false); expect(estaAnulado(p)).toBe(false);
    }
    expect(PANTALLA).toContain('Anulando…'); expect(PANTALLA).toContain('Anulado');
  });
  it('la confirmación dice lo irreversible, con el texto del plan', () => {
    expect(TEXTO_CONFIRMAR_ANULACION).toBe('¿Anular este pedido? NovuTienda devolverá el stock a la tienda. No se puede deshacer: el pedido no se podrá volver a confirmar.');
    expect(PANTALLA).toContain('window.confirm(TEXTO_CONFIRMAR_ANULACION)');
  });
  it('la pantalla llama a la callable con {tenantId, pedidoId} y el rol sale de la sesión; el error va al padre', () => {
    expect(PANTALLA).toContain("httpsCallable(funciones, 'anularPedidoExterno')({ tenantId, pedidoId })");
    expect(PANTALLA).toContain('puedeAnularse(p, rol)');
    expect(PANTALLA).toContain('rolEn(permisos, tenantId)');
    expect(PANTALLA).toContain('alCambiarError(pedidoId, leerErrorDeAnular(e))');
  });
  it('un error sin forma da un mensaje general; uno con mensaje lo muestra, nunca una lista', () => {
    for (const e of [undefined, null, 'x', 5, {}]) expect(leerErrorDeAnular(e).mensaje).toMatch(/No se pudo anular/);
    expect(leerErrorDeAnular({ code: 'x', message: 'Hola', details: { faltantes: [{ productoId: 'a' }] } })).toEqual({ mensaje: 'Hola', faltantes: [] });
  });
});

describe('A3: el aviso de rechazo se lee del documento, no de un estado del botón', () => {
  const rechazoStock = (extra: Record<string, unknown> = {}) => ({
    estado: 'recibido', ultimoRechazo: { motivo: 'stock_insuficiente', faltantes: [{ productoId: 'a', nombre: 'Mesa', solicitado: 2, disponible: 1 }], ...extra },
  });
  it('textos literales: el mensaje, la línea de faltantes y «Qué hacer» CON «o avise al cliente» (PR-B: el botón existe)', () => {
    const a = rechazoDelPedido(rechazoStock())!;
    expect(a.mensaje).toBe('NovuTienda no tiene stock suficiente para este pedido.');
    expect(TEXTO_SIN_STOCK).toBe(a.mensaje);
    expect(a.faltantes).toEqual([{ productoId: 'a', nombre: 'Mesa', solicitado: 2, disponible: 1 }]);
    expect(a.queHacer).toBe('Qué hacer: reponga el stock en NovuTienda y vuelva a pulsar «Confirmar», o avise al cliente.');
    expect(QUE_HACER_SIN_STOCK).toBe(a.queHacer);
    // Solo se ofrece lo que se cumple: «avise al cliente» existe porque la pantalla trae el botón «Avisar al cliente».
    expect(PANTALLA).toContain('Avisar al cliente');
    expect(PANTALLA).toContain('pedido: {f.solicitado}'); expect(PANTALLA).toContain('disponible: {f.disponible}');
  });
  it('un faltante sin nombre usa el id; los números no válidos se omiten', () => {
    const a = rechazoDelPedido(rechazoStock({ faltantes: [{ productoId: 'b' }, { productoId: 'c', solicitado: 'dos', disponible: NaN }] }))!;
    expect(a.faltantes).toEqual([{ productoId: 'b', nombre: 'b' }, { productoId: 'c', nombre: 'c' }]);
  });
  it('NIEGA: formas raras no producen lista (ni revientan)', () => {
    for (const faltantes of [undefined, null, 'x', 7, {}, [7, null, 'a', { productoId: 3 }, {}], [[]]]) {
      const a = rechazoDelPedido(rechazoStock({ faltantes }));
      expect(a?.faltantes ?? []).toEqual([]);
    }
    for (const u of [undefined, null, 'x', 7, [], {}, { motivo: 'stock_insuficiente' }]) {
      const a = rechazoDelPedido({ estado: 'recibido', ultimoRechazo: u });
      expect(a?.faltantes ?? []).toEqual([]);
    }
  });
  it('NIEGA: un `ultimoRechazo` con otro motivo no muestra faltantes ni «Qué hacer» de stock; uno desconocido no muestra nada', () => {
    const otros = rechazoDelPedido({ estado: 'recibido', ultimoRechazo: { motivo: 'inventario_rechazo', faltantes: [{ productoId: 'a' }] } })!;
    expect(otros.faltantes).toEqual([]); expect(otros).not.toHaveProperty('queHacer');
    const anulado = rechazoDelPedido({ estado: 'recibido', ultimoRechazo: { motivo: 'pedido_anulado', faltantes: [{ productoId: 'a' }] } })!;
    expect(anulado.faltantes).toEqual([]); expect(anulado).not.toHaveProperty('queHacer');
    for (const motivo of ['otro', '', null, 3, undefined]) expect(rechazoDelPedido({ estado: 'recibido', ultimoRechazo: { motivo, faltantes: [{ productoId: 'a' }] } })).toBeNull();
  });
  it('NIEGA: solo se muestra mientras el pedido sigue `recibido` (uno confirmado, anulado o sin estado no lo conserva)', () => {
    for (const estado of ['confirmado', 'confirmando', 'anulando', 'anulado', 'cancelado', undefined]) {
      expect(rechazoDelPedido({ ...rechazoStock(), estado })).toBeNull();
    }
    expect(rechazoDelPedido({})).toBeNull();
  });
  it('NIEGA: a lo sumo 30 faltantes', () => {
    const muchos = Array.from({ length: 80 }, (_, i) => ({ productoId: `p${i}` }));
    expect(rechazoDelPedido(rechazoStock({ faltantes: muchos }))!.faltantes).toHaveLength(30);
  });
  it('NIEGA: el error ya NO vive en `BotonConfirmar` (lectura del código): sube al padre como Map<pedidoId, ResultadoDeError>', () => {
    const boton = CODIGO.slice(CODIGO.indexOf('function BotonConfirmar'), CODIGO.indexOf('function BotonAnular'));
    expect(boton.length).toBeGreaterThan(100);
    expect(boton).not.toMatch(/useState<ResultadoDeError/);
    expect(boton).not.toContain('setFallo');
    expect(boton).toContain('alCambiarError(pedidoId, leerErrorDeConfirmar(e))');
    expect(sinComentarios(PANTALLA)).toContain('useState<ErroresPorPedido>(new Map())');
    expect(PANTALLA).toContain('ReadonlyMap<string, ResultadoDeError>');
    expect(PANTALLA).toContain('rechazoDelPedido(p)');
  });
});
