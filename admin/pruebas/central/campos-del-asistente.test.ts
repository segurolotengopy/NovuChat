/**
 * CAMPOS DEL ASISTENTE — la fuente única `functions/src/central/campos-del-asistente.ts`: lógica pura.
 * (La atadura al código de `Flujos/` es `campos-del-asistente-flujos.test.ts`.)
 */
import { describe, expect, it } from 'vitest';
import {
  CAMPOS_POR_VARIANTE, CAMPOS_SIN_EFECTO, IDS_CAMPOS, IDS_VARIANTES, camposVisibles, mensajesConAprobacion,
  validarListaVariantes, variantesDeFicha,
} from '../../functions/src/central/campos-del-asistente';

describe('variantesDeFicha: sin dato válido = null (comportamiento de siempre)', () => {
  it.each([
    ['ficha nula', null], ['ficha indefinida', undefined], ['sin la clave', {}],
    ['cadena', { variantesAsistente: 'venta-minima' }], ['objeto', { variantesAsistente: {} }],
    ['null', { variantesAsistente: null }], ['lista vacía', { variantesAsistente: [] }],
    ['solo ids desconocidos', { variantesAsistente: ['inventada'] }],
  ])('%s', (_n, ficha) => expect(variantesDeFicha(ficha as never)).toBeNull());

  it('ignora lo desconocido, no repite y respeta el orden cerrado', () => {
    expect(variantesDeFicha({ variantesAsistente: ['venta-minima', 'x', 7, 'agenda-minima', 'venta-minima'] }))
      .toEqual(['agenda-minima', 'venta-minima']);
  });
});

describe('camposVisibles', () => {
  it('sin dato: todo menos los campos sin efecto', () => {
    const v = camposVisibles(null);
    for (const c of IDS_CAMPOS) expect(v.has(c), c).toBe(!CAMPOS_SIN_EFECTO.has(c));
  });
  it('con una variante: exactamente lo que usa', () => {
    expect([...camposVisibles(['venta-digital'])].sort()).toEqual([...CAMPOS_POR_VARIANTE['venta-digital']].sort());
  });
  it('con varias variantes: la unión', () => {
    const v = camposVisibles(['chat-captacion', 'agenda-minima']);
    expect(v.has('calendarioId')).toBe(true);
    expect(v.has('nombreAsistente')).toBe(true);
    expect(v.has('catalogo')).toBe(false);
  });
  it('guion propio: lo mismo que venta-con-agente menos trato, emojis e Indicaciones', () => {
    const con = camposVisibles(['venta-con-agente']);
    const propio = camposVisibles(['venta-con-agente-guion-propio']);
    expect([...con].filter((c) => !propio.has(c)).sort()).toEqual(['estiloEmojis', 'instruccionesExtra', 'tratamiento']);
    expect([...propio].filter((c) => !con.has(c))).toEqual([]);
  });
  it('solo-redireccion: ninguno', () => expect(camposVisibles(['solo-redireccion']).size).toBe(0));
});

describe('CAMPOS_SIN_EFECTO es derivado', () => {
  it('nombra exactamente lo que ninguna variante usa', () => {
    for (const c of IDS_CAMPOS) {
      expect(CAMPOS_SIN_EFECTO.has(c), c).toBe(!IDS_VARIANTES.some((v) => CAMPOS_POR_VARIANTE[v].includes(c)));
    }
    expect([...CAMPOS_SIN_EFECTO].sort()).toEqual(['duracionServicio', 'mensajeComercioSuspendido', 'mensajeSaludo', 'mensajes', 'nombreQuienAtiende']);
  });
  it('todo campo declarado por una variante es un id cerrado', () => {
    for (const v of IDS_VARIANTES) for (const c of CAMPOS_POR_VARIANTE[v]) expect(IDS_CAMPOS).toContain(c);
  });
});

describe('validarListaVariantes (lo que escribe el script)', () => {
  it('acepta una lista válida', () =>
    expect(validarListaVariantes('venta-minima,agenda-minima')).toEqual({ ok: true, lista: ['venta-minima', 'agenda-minima'] }));
  it.each([
    ['vacío', ''], ['no cadena', 5], ['elemento vacío', 'venta-minima,'], ['desconocido', 'inventada'], ['repetido', 'venta-minima,venta-minima'],
  ])('rechaza %s', (_n, t) => expect(validarListaVariantes(t).ok).toBe(false));
});

describe('campos con interruptor (`datosAsistente.consola`)', () => {
  const conInterruptor = ['mensajeSaludo', 'horario', 'tratamiento', 'estiloEmojis', 'mensajeCierre', 'mensajeErrorTemporal'] as const;
  const ficha = (consola: unknown) => ({ datosAsistente: { consola } });
  const extra = (consola: unknown) => [...camposVisibles(['venta-digital'], ficha(consola))]
    .filter((c) => !CAMPOS_POR_VARIANTE['venta-digital'].includes(c)).sort();

  it('encendidos para todos: se muestran, y solo los de la lista', () => {
    expect(extra({ campos: [...conInterruptor], soloPrueba: false })).toEqual([...conInterruptor].sort());
    expect(extra({ campos: ['horario'] })).toEqual(['horario']);
  });
  it.each([
    ['sin interruptor', undefined], ['solo prueba', { campos: [...conInterruptor], soloPrueba: true }],
    ['soloPrueba ilegible', { campos: [...conInterruptor], soloPrueba: 'no' }], ['campos que no son lista', { campos: 'horario' }],
    ['un campo ajeno', { campos: ['calendarioId'] }],
  ])('NEGADO: %s no agrega nada', (_n, consola) => expect(extra(consola)).toEqual([]));
  it('los mensajes fijos esperan aprobación solo donde hay interruptor', () => {
    expect(mensajesConAprobacion(['venta-digital'])).toBe(true);
    for (const v of [null, [], ['reservas-con-agente'], ['agenda-minima']] as const) expect(mensajesConAprobacion(v)).toBe(false);
  });
  it('NEGADO: otra variante no gana campos con el interruptor', () => {
    expect([...camposVisibles(['solo-redireccion'], ficha({ campos: [...conInterruptor] }))]).toEqual([]);
  });
});
