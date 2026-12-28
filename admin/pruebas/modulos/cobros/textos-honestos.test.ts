import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Consola honesta · PR-C1 (Dinero). La pantalla de QR no puede prometer lo que
 * el sistema no hace (prohibición 3 de CLAUDE.md): ni avisos que nadie envía,
 * ni «QR de demostración» como si cobrara. Desde el 22/12/2026 el QR cobra al
 * guardar si pasa las comprobaciones del servidor, y ya no hay casilla de pausa.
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

  it('ya no hay casilla de pausa ni texto de pausa fija: el QR cobra al guardar si pasa las comprobaciones (22/12/2026)', () => {
    expect(FUENTE).not.toContain('confirmaPausa');
    expect(FUENTE).not.toContain('puedeEnviar');
    expect(FUENTE).not.toContain('Queda en pausa hasta que NovuChat active');
    expect(FUENTE).not.toContain('QR guardado y verificado');
  });

  it('tras guardar dice lo que devolvió el servidor, sin afirmar un pago', () => {
    expect(FUENTE).toContain('QR guardado. Su asistente ya cobra con este QR.');
    expect(FUENTE).toContain('QR guardado, en pausa: ');
    expect(FUENTE).toContain('data.activo === true');
  });
});
