import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Consola honesta · PR-C1 (Dinero). La pantalla de QR no puede prometer lo que
 * el sistema no hace (prohibición 3 de CLAUDE.md): ni avisos que nadie envía,
 * ni «QR de demostración» como si cobrara. Y con el cobro real activo, guardar
 * un QR nuevo lo deja en pausa: no se envía sin la casilla que lo confirma.
 */
const FUENTE = readFileSync(resolve(__dirname, '../../../web/src/modulos/cobros/Cobro.tsx'), 'utf8');

describe('textos honestos de Cobro.tsx', () => {
  for (const prohibido of ['QR de demostración', 'No cobra ni mueve dinero', 'Le vamos a avisar', 'le avisamos']) {
    it(`no aparece «${prohibido}»`, () => {
      expect(FUENTE).not.toContain(prohibido);
    });
  }

  it('nunca dice que el pago está acreditado ni verificado (prohibición 3)', () => {
    expect(FUENTE).not.toMatch(/pago\s+(acreditado|verificado)|recibimos tu pago/i);
  });

  it('existe la casilla de pausa y solo se pinta con el cobro activo', () => {
    expect(FUENTE).toContain('id="campo-confirmaPausa"');
    expect(FUENTE).toMatch(/\{activo && \(\s*<>\s*<label className="field campo-casilla">\s*<input type="checkbox" checked=\{confirmaPausa\}/);
    expect(FUENTE).toContain('Marque la casilla para confirmar que el cobro queda en pausa.');
  });

  it('enviar sale por puedeEnviar antes de llamar a registrarQrDeCobro', () => {
    const guarda = FUENTE.indexOf('puedeEnviar({');
    const llamada = FUENTE.indexOf("'registrarQrDeCobro'");
    expect(guarda).toBeGreaterThan(-1);
    expect(guarda).toBeLessThan(llamada);
  });
});

describe('puedeEnviar', () => {
  // Se evalúa la función extraída de la fuente: Cobro.tsx importa Firebase y no se carga en la suite pura.
  const cuerpo = /export function puedeEnviar\([^)]*\)[^{]*\{([^}]*)\}/.exec(FUENTE)?.[1] ?? '';
  const puedeEnviar = new Function('{ activo, confirmaPausa }', cuerpo) as (a: { activo: boolean; confirmaPausa: boolean }) => boolean;

  it('NEGATIVA: con el cobro activo y la casilla sin marcar, no puede enviar', () => {
    expect(puedeEnviar({ activo: true, confirmaPausa: false })).toBe(false);
  });
  it('con el cobro activo y la casilla marcada, puede enviar', () => {
    expect(puedeEnviar({ activo: true, confirmaPausa: true })).toBe(true);
  });
  it('sin cobro activo no hace falta la casilla', () => {
    expect(puedeEnviar({ activo: false, confirmaPausa: false })).toBe(true);
  });
});
