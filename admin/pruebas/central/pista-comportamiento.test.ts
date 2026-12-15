// @vitest-environment jsdom
/**
 * EL «?» FUNCIONANDO (15/12/2026): monta la `Pista` real con `react-dom/client` y la usa con mouse, toque y teclado.
 * Complementa a `pistas.test.ts`, que lee el código: aquí falla si el COMPORTAMIENTO cambia (compuerta previa del PR 1332).
 * Los tipos DOM se declaran mínimos porque `admin/tsconfig.json` no trae `lib: dom`.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pista } from '../../web/src/central/componentes/Pista';

interface El {
  innerHTML: string; hidden: boolean; focus(): void; click(): void; dispatchEvent(e: unknown): boolean;
  getAttribute(n: string): string | null; querySelector(s: string): El | null; querySelectorAll(s: string): ArrayLike<El>;
}
interface Doc { body: El; activeElement: unknown; getElementById(id: string): El | null; dispatchEvent(e: unknown): boolean }
const g = globalThis as unknown as {
  document: Doc; IS_REACT_ACT_ENVIRONMENT?: boolean;
  MouseEvent: new (t: string, o: object) => object; KeyboardEvent: new (t: string, o: object) => object;
};
const desdeWeb = createRequire(join(dirname(fileURLToPath(import.meta.url)), '../../web/package.json'));
const { createElement, act } = desdeWeb('react') as {
  createElement: (c: unknown, p?: unknown, ...h: unknown[]) => unknown; act: (f: () => unknown) => Promise<void>;
};
const { createRoot } = desdeWeb('react-dom/client') as { createRoot: (el: unknown) => { render(e: unknown): void; unmount(): void } };

let raiz: { render(e: unknown): void; unmount(): void };
const el = (id: string) => g.document.getElementById(id)!;
const boton = (n: number) => g.document.body.querySelectorAll('.pista-boton')[n]!;
const abierta = (n: number) => {
  const globo = g.document.body.querySelectorAll('.pista-globo')[n]!;
  // El atributo y el globo dicen siempre lo mismo.
  expect(boton(n).getAttribute('aria-expanded')).toBe(String(!globo.hidden));
  return !globo.hidden;
};
/** React arma `pointerenter`/`pointerleave` a partir de `pointerover`/`pointerout`. jsdom no trae `PointerEvent`. */
const puntero = (n: number, tipo: 'pointerover' | 'pointerout', pointerType: string) => act(async () => {
  const e = Object.assign(new g.MouseEvent(tipo, { bubbles: true, relatedTarget: null }), { pointerType });
  boton(n).dispatchEvent(e);
});
const clic = (n: number) => act(async () => { boton(n).focus(); boton(n).click(); });
const escape = () => act(async () => { g.document.dispatchEvent(new g.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });

beforeEach(async () => {
  vi.useFakeTimers();
  g.IS_REACT_ACT_ENVIRONMENT = true;
  g.document.body.innerHTML = '<div id="raiz"></div>';
  raiz = createRoot(el('raiz'));
  await act(async () => {
    raiz.render(createElement('div', null,
      createElement(Pista, { de: 'Uno' }, 'texto uno'), createElement(Pista, { de: 'Dos' }, 'texto dos'),
      createElement('input', { id: 'otro' })));
  });
});
afterEach(async () => { await act(async () => { raiz.unmount(); }); vi.useRealTimers(); });

describe('Pista: con mouse', () => {
  it('se abre al pasar y el clic siguiente NO la cierra: la fija; otro clic la cierra', async () => {
    await puntero(0, 'pointerover', 'mouse');
    expect(abierta(0)).toBe(true);
    await clic(0);
    expect(abierta(0)).toBe(true);
    await puntero(0, 'pointerout', 'mouse');
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(abierta(0)).toBe(true);
    await clic(0);
    expect(abierta(0)).toBe(false);
  });
  it('si solo se pasó el mouse, se cierra al salir', async () => {
    await puntero(0, 'pointerover', 'mouse');
    await puntero(0, 'pointerout', 'mouse');
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(abierta(0)).toBe(false);
  });
});

describe('Pista: con toque y teclado', () => {
  it('un toque abre (el paso del dedo no cuenta) y otro cierra', async () => {
    await puntero(0, 'pointerover', 'touch');
    expect(abierta(0)).toBe(false);
    await clic(0);
    expect(abierta(0)).toBe(true);
    await clic(0);
    expect(abierta(0)).toBe(false);
  });
  it('solo hay una abierta a la vez', async () => {
    await clic(0);
    await clic(1);
    expect([abierta(0), abierta(1)]).toEqual([false, true]);
  });
  it('Escape cierra y devuelve el foco al botón', async () => {
    await clic(0);
    await escape();
    expect(abierta(0)).toBe(false);
    expect(g.document.activeElement).toBe(boton(0));
  });
  it('NEGATIVA: si el foco se va a un campo, se cierra y Escape no se lleva el foco', async () => {
    await clic(0);
    await act(async () => { el('otro').focus(); });
    expect(abierta(0)).toBe(false);
    await escape();
    expect(g.document.activeElement).toBe(el('otro'));
  });
  it('NEGATIVA: abierta por el mouse mientras se escribe en un campo, Escape la cierra sin mover el foco', async () => {
    await act(async () => { el('otro').focus(); });
    await puntero(0, 'pointerover', 'mouse');
    expect(abierta(0)).toBe(true);
    await escape();
    expect(abierta(0)).toBe(false);
    expect(g.document.activeElement).toBe(el('otro'));
  });
});
