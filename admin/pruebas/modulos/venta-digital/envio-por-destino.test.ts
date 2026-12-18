/**
 * `Flujos/src/modulos/venta-digital/envio-por-destino.js` (prefijo `ev`, ajuste n.º 5 de Silvana, botón de Andres 17/12/2026): fuera «solo un país». El texto de envío sale según el destino que el cliente nombra y la lista de exclusión
 * impide que un destino o una palabra suelta dispare la búsqueda de una pieza. Listas y textos ficticios de la prueba (en el flujo son dato del comercio). Se prueba NEGANDO. 0 mensajes por conversación.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';
import { join } from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos', r);
const D = cargarFuente<Record<string, Fn>>([f('src/modulos/venta-digital/carrito.js'), f('src/modulos/venta-digital/entrega-deducida.js'), f('src/modulos/venta-digital/envio-por-destino.js')], ['vcNorm', 'evDestino', 'evTextoDeEnvio', 'evQuitarExclusiones', 'evSoloExclusion']);
const norm = D['vcNorm']!;
const LUGARES = { AR: ['norteña', 'villa alta', 'ciudad grande'].map(norm), BO: ['sureña', 'puerto bajo', 'ciudad grande'.replace('grande', 'chica')].map(norm) };
const dest = (t: string): string => D['evDestino']!(norm(t), LUGARES);

describe('evDestino', () => {
  it('el destino que el cliente nombra decide el mercado, con plural y error de tipeo de una letra final', () => {
    expect(dest('envio a Norteña')).toBe('AR');
    expect(dest('Asén envío a villa alta')).toBe('AR');
    expect(dest('mandenlo a Puerto Bajo')).toBe('BO');
    expect(dest('envio a villas altas')).toBe('AR');
  });
  it('NEGADO: sin destino, o con destinos de dos mercados a la vez, no decide (sale el texto general)', () => {
    expect(dest('cuanto cuesta el envio')).toBe('');
    expect(dest('envio a Norteña o a Sureña')).toBe('');
    expect(dest('')).toBe('');
  });
  it('sin la lista de lugares falla en voz alta', () => {
    expect(() => D['evDestino']!('hola', null)).toThrow(/lugares/);
    expect(() => D['evDestino']!('hola', [])).toThrow(/lugares/);
  });
});

describe('evTextoDeEnvio', () => {
  const TEXTOS: Record<string, string> = { 'd.envioArgentinaTu': 'Texto del país A en tuteo.', 'd.envioArgentinaUsted': 'Texto del país A de usted.', 'd.envioBoliviaTu': 'Texto del país B en tuteo.' };
  const frase = (k: string): string => { if (!(k in TEXTOS)) throw new Error('falta ' + k); return TEXTOS[k]!; };
  const CLAVES = { AR: 'Argentina', BO: 'Bolivia' };
  it('elige el texto del destino y el trato del comercio', () => {
    expect(D['evTextoDeEnvio']!('AR', CLAVES, false, frase)).toBe('Texto del país A en tuteo.');
    expect(D['evTextoDeEnvio']!('AR', CLAVES, true, frase)).toBe('Texto del país A de usted.');
    expect(D['evTextoDeEnvio']!('BO', CLAVES, false, frase)).toBe('Texto del país B en tuteo.');
  });
  it('NEGADO: sin destino, o con un mercado sin clave, devuelve vacío (el texto general lo pone quien llama)', () => {
    expect(D['evTextoDeEnvio']!('', CLAVES, false, frase)).toBe('');
    expect(D['evTextoDeEnvio']!('CL', CLAVES, false, frase)).toBe('');
  });
  it('un mercado con clave pero sin frase en los datos falla en voz alta (nunca un texto inventado)', () => {
    expect(() => D['evTextoDeEnvio']!('BO', CLAVES, true, frase)).toThrow(/falta d\.envioBoliviaUsted/);
    expect(() => D['evTextoDeEnvio']!('AR', CLAVES, false)).toThrow(/frase/);
  });
});

describe('la lista de exclusión del buscador de piezas', () => {
  const EX = ['buenos aires', 'pasero', 'grupo', 'link', 'live', 'antes pedido', 'pedido'];
  it('quita las palabras excluidas (palabras completas, la más larga primero) y deja lo demás', () => {
    expect(D['evQuitarExclusiones']!(norm('aires de 12 btu para buenos aires'), EX)).toBe('aires de 12 btu para');
    expect(D['evQuitarExclusiones']!(norm('antes pedido'), EX)).toBe('');
    expect(D['evQuitarExclusiones']!(norm('el link del grupo'), EX)).toBe('el del');
  });
  it('NEGADO: una palabra que solo CONTIENE una excluida no se toca («linker», «paseros»)', () => {
    expect(D['evQuitarExclusiones']!(norm('linker paseros'), EX)).toBe('linker paseros');
  });
  it('evSoloExclusion: solo excluidas = nada que buscar; una pieza real a su lado = sí hay qué buscar', () => {
    expect(D['evSoloExclusion']!(norm('pasero'), EX)).toBe(true);
    expect(D['evSoloExclusion']!(norm('live link'), EX)).toBe(true);
    expect(D['evSoloExclusion']!(norm('parlante pasero'), EX)).toBe(false);
    expect(D['evSoloExclusion']!('', EX)).toBe(false);
  });
  it('sin lista, nada se quita', () => {
    expect(D['evQuitarExclusiones']!(norm('hola grupo'), undefined)).toBe('hola grupo');
  });
});
