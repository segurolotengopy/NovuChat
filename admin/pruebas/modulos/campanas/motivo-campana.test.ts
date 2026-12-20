/** MOTIVO DEL BOTÓN DE CAMPAÑAS (relevo de la consola §2, 20/12/2026). Pura. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { motivoEsAlerta, type Campana } from '../../../web/src/modulos/campanas/campanas';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'web', 'src');
const PANTALLA = readFileSync(join(WEB, 'modulos', 'campanas', 'Campanas.tsx'), 'utf8');
const vacia: Campana = { id: '', texto: '', inicio: '2026-12-20', fin: '2027-01-19' };

describe('motivoEsAlerta', () => {
  it('formulario recién abierto con el campo «titulares»: ayuda, no alerta', () => {
    expect(motivoEsAlerta(vacia, 'titulares')).toBe(false);
  });
  it('con texto, un titular, un Ad ID u otro campo: alerta', () => {
    expect(motivoEsAlerta({ ...vacia, texto: 'hola' }, 'titulares')).toBe(true);
    expect(motivoEsAlerta({ ...vacia, titulares: ['Titular uno'] }, 'titulares')).toBe(true);
    expect(motivoEsAlerta({ ...vacia, adIds: ['12345678'] }, 'titulares')).toBe(true);
    expect(motivoEsAlerta(vacia, 'fin')).toBe(true);
  });
});

describe('Campanas.tsx: guarda de fuente', () => {
  it('el botón apunta al motivo', () => {
    expect(PANTALLA).toContain('id="campana-motivo"');
    expect(PANTALLA).toContain("aria-describedby={problema ? 'campana-motivo' : undefined}");
    expect(PANTALLA).toContain("key={motivoEsAlerta(edicion, problema.campo) ? 'alerta' : 'ayuda'}");
  });
  it('NIEGA: el motivo ya no se oculta con la condición vieja', () => {
    expect(PANTALLA).not.toContain('{problema && (edicion.texto.trim() !== \'\'');
  });
});
