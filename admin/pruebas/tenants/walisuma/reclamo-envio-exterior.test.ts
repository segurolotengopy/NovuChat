/**
 * EL RECLAMO DEL ENVÍO AL EXTERIOR (08/12/2026, Andres: al asistente le preguntaron por un envío a Estados Unidos y respondió que no). Meta cerrada del PR:
 *  (a) una negativa del modelo sin respaldo en los datos («no realizamos envíos a…», «lamentablemente…», «por el momento solo… dentro…») se quita y el turno deriva a recepción: UN mensaje con el botón, UN aviso y la frase `consultaSinDato`;
 *  (b) lo que no es una negativa sin respaldo (preguntas, cortesías, respaldos del comercio, la identidad) sale intacto;
 *  (c) sin el dato `redaccion.negativaSinRespaldo` el comportamiento es el de antes; un dato mal formado falla en voz alta.
 * Se prueba NEGANDO. Mensajes agregados por conversación: 0.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, modelo, mTexto, panelOk, textos } from './mundo';

const RAIZ = new URL('../../../../', import.meta.url);
const IDS = new Map(readFileSync(new URL('admin/scripts/datos/walisuma/skus.tsv', RAIZ), 'utf8').split('\n').slice(1).filter((l) => l.trim() !== '').map((l) => { const c = l.split('\t'); return [c[2] ?? '', c[1] ?? '']; }));
const CATALOGO_REAL: Record<string, unknown>[] = (JSON.parse(readFileSync(new URL('admin/scripts/datos/walisuma/catalogo.json', RAIZ), 'utf8')) as { catalogo: Record<string, unknown>[] }).catalogo.map((c) => ({ id: IDS.get(String(c['nombre'])) ?? String(c['nombre']), ...c }));
const panel = () => panelOk({ catalogo: CATALOGO_REAL.map((c) => ({ ...c })), catalogoWeb: { activo: true, derivar: false, enlace: 'https://catalogo.example.com/walisuma' } });
const cuerpo = (t: ReturnType<typeof hablar>) => textos(t).join(' ');
const conBoton = (t: ReturnType<typeof hablar>) => JSON.stringify(t.mensajes[0]?.payload ?? {}).includes('wa.me');
const FRASE = /nuestra encargada puede precisar ese detalle/i;
const NEGATIVAS = /no realizamos|no hacemos|lamentablemente|solo enviamos|solo .{0,30}dentro|limitados|territorio nacional|así es/i;
// Esta suite prueba el FILTRO de negativas del texto del MODELO. Desde la tanda 2 (P7) un pedido de envío a Estados Unidos ya no llega al modelo: lo deriva el código (`tanda2-p7-eeuu.test.ts`). Aquí el detector va apagado (`envioExterior` vacío) para seguir probando el filtro.
const SIN_P7 = { envioExterior: '' };
const turno = (texto: string, cliente: string, base?: Record<string, unknown>) => hablar(crear({ panel: panel(), modeloDice: modelo(texto), base: { ...SIN_P7, ...(base ?? {}) } }), ANA, mTexto(cliente));
const RED = (extra: Record<string, unknown> = {}) => ({ redaccion: JSON.stringify({ maximo: 700, maxOraciones: 4, piezasQueParecenPago: ['billetera'], ...extra }) });

describe('(a) una negativa sin respaldo deriva a recepción, en el mismo mensaje', () => {
  const casos: [string, string][] = [
    ['No realizamos envíos a Estados Unidos.', '¿Hacen envíos a Estados Unidos?'],
    ['Por el momento solo enviamos dentro de Bolivia.', '¿Envían a Argentina?'],
    ['Lamentablemente no hacemos envíos al exterior.', '¿Envían al exterior?'],
  ];
  for (const [texto, cliente] of casos) {
    it(`«${texto}» (a «${cliente}»): un mensaje, botón, UN aviso y la frase; sin la negativa`, () => {
      const t = turno(texto, cliente);
      expect(t.mensajes).toHaveLength(1);
      expect(conBoton(t)).toBe(true);
      expect(t.avisos).toHaveLength(1);
      expect(JSON.stringify(t.avisos[0]?.payload)).toMatch(/consulta que el asistente no pudo confirmar/);
      expect(cuerpo(t)).toMatch(FRASE);
      expect(cuerpo(t)).not.toMatch(NEGATIVAS);
    });
  }
  it('CASO REAL (texto del reclamo): la repregunta del cliente y la confirmación del modelo salen como derivación, sin «Así es» ni «limitados»', () => {
    const t = turno('Así es, por ahora nuestros envíos están limitados al territorio nacional. ¿Qué pieza le gustaría conocer de nuestro catálogo?', 'Entonces, no puede realizar envíos a Estados Unidos.');
    expect(t.mensajes).toHaveLength(1);
    expect(conBoton(t)).toBe(true);
    expect(t.avisos).toHaveLength(1);
    expect(cuerpo(t)).toMatch(FRASE);
    expect(cuerpo(t)).not.toMatch(NEGATIVAS);
    expect(cuerpo(t)).not.toMatch(/Qué pieza le gustaría/);
  });
  it('un texto mixto conserva la primera oración y agrega la frase', () => {
    const t = turno('Sí, el chal es de alpaca. No realizamos envíos a USA.', '¿El chal es de alpaca? ¿Envían a USA?');
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).toMatch(/el chal es de alpaca/i);
    expect(cuerpo(t)).toMatch(FRASE);
    expect(cuerpo(t)).not.toMatch(NEGATIVAS);
    expect(conBoton(t)).toBe(true);
    expect(t.avisos).toHaveLength(1);
  });
  it('la memoria de la charla guarda el texto sin la negativa y sin la frase fija', () => {
    let contenidos: { role: string; parts: { text: string }[] }[] = [];
    const m = crear({ panel: panel(), base: SIN_P7, modeloDice: (ll) => { contenidos = (ll.cuerpo as Record<string, unknown>)['contents'] as typeof contenidos; return modelo('Sí, el chal es de alpaca. No realizamos envíos a USA.'); } });
    hablar(m, ANA, mTexto('¿El chal es de alpaca? ¿Envían a USA?'));
    hablar(m, ANA, mTexto('gracias'));
    const previa = contenidos.filter((c) => c.role === 'model').map((c) => c.parts[0]!.text).join(' ');
    expect(previa).toMatch(/el chal es de alpaca/i);
    expect(previa).not.toMatch(/No realizamos/);
    expect(previa).not.toMatch(/nuestra encargada le confirma/i);
  });
});

describe('(b) NEGADO: lo que no es una negativa sin respaldo no se toca', () => {
  for (const [texto, cliente] of [['¿No desea ver los chales?', 'hola'], ['La alpaca no pierde su forma.', '¿Cómo es la alpaca?'], ['No hay problema, con gusto.', 'gracias']] as const) {
    it(`«${texto}» sale intacto, sin botón ni aviso`, () => {
      const t = turno(texto, cliente);
      expect(cuerpo(t)).toContain(texto.split(' ').slice(0, 3).join(' '));
      expect(cuerpo(t)).not.toMatch(FRASE);
      expect(conBoton(t)).toBe(false);
      expect(t.avisos).toHaveLength(0);
      expect(t.mensajes).toHaveLength(1);
    });
  }
  it('NEGADO: la política de envío legítima del modelo («dentro del territorio nacional no tienen costo») no deriva', () => {
    for (const texto of ['Nuestros envíos dentro del territorio nacional no tienen costo.', 'El envío nacional es gratuito desde Bs 500.']) {
      const t = turno(texto, '¿Cuánto cuesta el envío?');
      // El filtro común de la redacción puede quitar un monto de envío (regla previa); lo que se prueba es que NO derive.
      if (texto.startsWith('Nuestros')) expect(cuerpo(t)).toContain(texto);
      expect(cuerpo(t)).not.toMatch(FRASE);
      expect(t.avisos).toHaveLength(0);
    }
  });
  it('NEGADO: la política de envío que agrega el código (texto del comercio) no dispara el detector', () => {
    const t = turno('Con gusto.', '¿Cuánto cuesta el envío?');
    expect(cuerpo(t)).toMatch(/Sobre el envío/);
    expect(cuerpo(t)).not.toMatch(FRASE);
    expect(t.avisos).toHaveLength(0);
  });
  it('la respuesta de identidad sigue diciendo que es una IA, sin derivar', () => {
    const t = turno('Soy un asistente virtual con IA. ¿En qué le ayudo?', '¿Eres una persona?');
    expect(cuerpo(t)).toMatch(/inteligencia artificial|asistente virtual/i);
    expect(cuerpo(t)).not.toMatch(FRASE);
    expect(t.avisos).toHaveLength(0);
  });
  it('una negativa que coincide con un respaldo del comercio sale intacta', () => {
    const t = turno('No realizamos envíos a Marte.', '¿Envían a Marte?', RED({ negativaSinRespaldo: { respaldos: ['\\bmarte\\b'] } }));
    expect(cuerpo(t)).toMatch(/No realizamos envíos a Marte/);
    expect(cuerpo(t)).not.toMatch(FRASE);
    expect(t.avisos).toHaveLength(0);
  });
});

describe('(c) el dato opcional', () => {
  it('NEGADO: sin `negativaSinRespaldo`, el texto del modelo sale igual que antes', () => {
    const t = turno('No realizamos envíos a Estados Unidos.', '¿Hacen envíos a Estados Unidos?', RED());
    expect(cuerpo(t)).toMatch(/No realizamos envíos a Estados Unidos/);
    expect(cuerpo(t)).not.toMatch(FRASE);
    expect(t.avisos).toHaveLength(0);
  });
  it('NEGADO: un dato mal formado falla en voz alta', () => {
    for (const malo of ['no', {}, { respaldos: 'x' }, { respaldos: [''] }, { respaldos: ['(sin cerrar'] }]) {
      let fallo = false;
      try { const t = turno('No realizamos envíos a Estados Unidos.', '¿Envían a Estados Unidos?', RED({ negativaSinRespaldo: malo })); fallo = !FRASE.test(cuerpo(t)) && /negativaSinRespaldo/.test(JSON.stringify(t.registro)); } catch (e) { fallo = /negativaSinRespaldo/.test(String(e)); }
      expect(fallo, JSON.stringify(malo)).toBe(true);
    }
  });
});
