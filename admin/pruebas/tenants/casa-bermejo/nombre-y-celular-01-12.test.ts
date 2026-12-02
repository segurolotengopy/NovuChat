/**
 * PR-1 DE CASA BERMEJO (01/12/2026): corregir la doble pregunta del nombre y pedir también el CELULAR de quien recoge (puntos 4 y 5 del documento de Silvana, «Modelo 4», casos A y B).
 * Decisiones de Andres (01/12/2026): se piden nombre completo, CI (DNI en Argentina) y celular, en el ENVÍO y en el RECOJO; reemplaza a las del 20/11 (CI solo en el envío) y 26/11 («Intermedio», recojo solo con el nombre).
 * Meta cerrada M1.1 a M1.8. Todo se recorre por la CAPTURA REAL: botón de entrega, lista, ciudad y un mensaje de datos; el modelo NO devuelve el celular (lo lee el código por mercado) y, salvo donde se dice, tampoco devuelve el nombre.
 * Regla CI / celular sin rótulo (documentada en `Flujos/src/core/texto/utilidades-de-texto.js`, probada abajo):
 *   · Con rótulo manda el rótulo: «CI 71234567» es CI (aunque tenga forma de celular) y «cel 71234567» es celular.
 *   · Sin rótulo, Bolivia: 8 dígitos que empiezan con 6 o 7 (con o sin +591/591) = celular; otro número de 5 a 13 cifras = CI.
 *   · Sin rótulo, Argentina: de 10 a 13 cifras (con o sin +54, 9 o 15; se guardan solo los dígitos) = celular; de 5 a 9 cifras = DNI.
 *   · Un monto o un número de pedido (con «Bs», «ARS», «$», «pedido», «total», «cuenta»… delante) nunca es un celular.
 * Los celulares argentinos de prueba se arman al correr (el saneo rechaza secuencias de 10 cifras en un archivo).
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';
import { ANA, ARGENTINO, BILLETERA, CATALOGO, COMPROBANTE, COTEJO_VALIDO, catalogoOk, crear, hablar, mImagen, mLista, mTexto, mToque, modelo, modeloSano, panelConQr, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Ficha = { entrega: Record<string, string>; pide: string[]; carrito: unknown[] };
const J = (x: unknown): string => JSON.stringify(x);
const ficha = (m: Mund, tel = ANA): Ficha => (m.sd['casabermejo'] as Record<string, Ficha>)[tel]!;
const cuerpos = (t: Turno): string => t.mensajes.map((x) => x.cuerpo).join(' | ');
const idsDe = (t: Turno): string[] => t.mensajes.flatMap((x) => ((x.payload['interactive'] as { action?: { buttons?: { reply: { id: string } }[] } } | undefined)?.action?.buttons ?? []).map((b) => b.reply.id));
const titulosDe = (t: Turno): string[] => t.mensajes.flatMap((x) => ((x.payload['interactive'] as { action?: { buttons?: { reply: { title: string } }[] } } | undefined)?.action?.buttons ?? []).map((b) => b.reply.title));
const confirmaDe = (t: Turno): string | undefined => idsDe(t).find((i) => i.startsWith('pedido:confirmar:'));
const hayQr = (t: Turno): boolean => t.mensajes.some((x) => x.tipo === 'image' && /qr/i.test(J(x.payload)));
const EMOJI = /\p{Extended_Pictographic}/gu;

const itemAr = { ...CATALOGO[1], moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const catAr = () => catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [itemAr] as never);
/** Los celulares argentinos de prueba, armados al correr: 11 5555 0101 en sus formas. */
const AR = { compacto: ['11', '5555', '0101'].join(''), conPrefijo: ['+54', '9', '11', '5555', '0101'].join(' '), conQuince: ['011', '15', '5555', '0101'].join(' '), conCincuentaYCuatro: ['54', '9', '11', '5555', '0101'].join('') };
const solo = (s: string): string => s.replace(/\D/g, '');

type Modo = 'envio' | 'retiro';
interface Charla { m: Mund; tel: string; pregunta: Turno }
/** La charla hasta el paso de los tres datos: la billetera, el botón de entrega y, en el envío, la lista y la ciudad. Devuelve el turno que PIDE los datos. */
function hastaLosDatos(o: { modo: Modo; mercado?: 'BO' | 'AR'; usted?: boolean; modeloDice?: Opciones['modeloDice']; base?: Record<string, unknown>; extra?: Opciones }): Charla {
  const ar = o.mercado === 'AR';
  const tel = ar ? ARGENTINO : ANA;
  const m = crear({ ...(o.extra ?? {}), ...(ar ? { catalogo: catAr() } : {}), modeloDice: o.modeloDice ?? (modeloSano(() => ({})) as Opciones['modeloDice']), base: { ...(o.usted ? { tratamiento: 'usted' } : {}), ...(o.base ?? {}) } });
  hablar(m, tel, mTexto('quiero una billetera'));
  let t = hablar(m, tel, o.modo === 'envio' ? mToque('entrega:envio', 'Envío') : mToque('entrega:retiro', 'Recojo en tienda'));
  if (o.modo === 'envio') {
    if (ar) { hablar(m, tel, mLista('reg:centro', 'Centro')); hablar(m, tel, mLista('prov:ar-x', 'Córdoba')); t = hablar(m, tel, mTexto('Córdoba, sucursal Palermo')); } else { hablar(m, tel, mLista('dep:lp', 'La Paz')); t = hablar(m, tel, mTexto('La Paz, oficina Zona Sur')); }
  }
  return { m, tel, pregunta: t };
}
const MODOS: Modo[] = ['envio', 'retiro'];

describe('M1.4: el pedido de datos lista los tres en viñetas, en el envío y en el recojo, en tuteo y en usted; Argentina dice DNI', () => {
  for (const modo of MODOS) {
    for (const usted of [false, true]) {
      it(`${modo}, ${usted ? 'usted' : 'tuteo'} (Bolivia): «Para coordinar la entrega, por favor ${usted ? 'indíqueme' : 'pásame'} estos 3 datos…» con las tres viñetas, en un solo mensaje, hasta 4 emojis`, () => {
        const { pregunta } = hastaLosDatos({ modo, usted });
        expect(pregunta.mensajes).toHaveLength(1);
        expect(cuerpos(pregunta)).toContain('Para coordinar la entrega, por favor ' + (usted ? 'indíqueme' : 'pásame') + ' estos 3 datos de la persona que va a recoger el pedido 📝:\n• Nombre completo\n• Número de CI\n• Número de celular');
        expect((cuerpos(pregunta).match(EMOJI) ?? []).length).toBeLessThanOrEqual(4);
        expect(cuerpos(pregunta)).not.toMatch(/c[eé]dula|DNI/);
      });
    }
    it(`${modo} en Argentina: la segunda viñeta dice «Número de DNI» y la tercera «Número de celular»`, () => {
      const { pregunta } = hastaLosDatos({ modo, mercado: 'AR' });
      expect(cuerpos(pregunta)).toContain('• Nombre completo\n• Número de DNI\n• Número de celular');
      expect(cuerpos(pregunta)).not.toMatch(/\bCI\b/);
    });
  }
});

describe('M1.1: «Paola monje 3826358», «paola monje 3826358» y «Paola Monje 3826358» guardan nombre y CI en un turno; el nombre queda con inicial mayúscula; solo se repregunta el celular (caso B de Silvana)', () => {
  for (const modo of MODOS) {
    for (const usted of [false, true]) {
      for (const texto of ['Paola monje 3826358', 'paola monje 3826358', 'Paola Monje 3826358', 'PAOLA MONJE 3826358', 'Paola monje, 3826358', 'Paola monje CI 3826358', 'Paola monje, CI: 3826358']) {
        it(`${modo}, ${usted ? 'usted' : 'tuteo'}: «${texto}» (el modelo no devuelve nada)`, () => {
          const { m, pregunta } = hastaLosDatos({ modo, usted });
          expect(pregunta.avisos).toHaveLength(0);
          const t = hablar(m, ANA, mTexto(texto));
          expect(ficha(m).entrega).toMatchObject({ nombre: 'Paola Monje', documento: '3826358', celular: '' });
          expect(ficha(m).pide).toEqual(['celular']);
          expect(t.mensajes).toHaveLength(1);
          expect(t.avisos).toHaveLength(0);
          expect(cuerpos(t)).toMatch(/Ya anoté a Paola Monje \(CI: 3826358\) 👍\nSolo me falta un dato para completar el registro: ¿cuál es su número de celular\? 📱/);
          expect(cuerpos(t)).not.toMatch(/nombre completo|a nombre de qui[eé]n/i);   // nunca vuelve a pedir el nombre
          expect(confirmaDe(t)).toBeUndefined();
        });
      }
    }
  }
  it('con el modelo que SÍ devuelve el nombre tal cual («Paola monje») también se guarda con mayúsculas, y no hace falta que el modelo lo devuelva', () => {
    const { m } = hastaLosDatos({ modo: 'envio', modeloDice: modeloSano((t) => ({ nombre: t.replace(/\s*\d+\s*/g, '').trim() })) as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('Paola monje 3826358'));
    expect(ficha(m).entrega).toMatchObject({ nombre: 'Paola Monje', documento: '3826358' });
  });
  it('un nombre con ligas («maria de la cruz») queda «Maria de la Cruz»', () => {
    const { m } = hastaLosDatos({ modo: 'retiro' });
    hablar(m, ANA, mTexto('maria de la cruz 3826358'));
    expect(ficha(m).entrega['nombre']).toBe('Maria de la Cruz');
  });
});

describe('M1.2: «Paola Monje 3826358 cel 71234567» (con o sin comas, saltos de línea, «CI:», «Cel:», «celular») guarda los tres datos en un turno; sale el resumen con «• Celular: …»', () => {
  const TEXTOS = [
    'Paola Monje 3826358 cel 71234567', 'Paola monje 3826358 cel 71234567', 'paola monje 3826358 cel 71234567', 'Paola Monje, 3826358, 71234567', 'Paola Monje\n3826358\n71234567',
    'Paola Monje, CI: 3826358, Cel: 71234567', 'Paola Monje CI:3826358 Cel:71234567', 'paola monje CI 3826358 celular 71234567', 'Paola Monje 3826358 celular: +591 71234567', 'Paola Monje 71234567 3826358',
    '3826358 71234567 Paola Monje', 'Paola Monje 3826358 71234567',
  ];
  for (const modo of MODOS) {
    for (const texto of TEXTOS) {
      it(`${modo}: «${texto.replace(/\n/g, '⏎')}»`, () => {
        const { m } = hastaLosDatos({ modo });
        const t = hablar(m, ANA, mTexto(texto));
        expect(ficha(m).entrega).toMatchObject({ nombre: 'Paola Monje', documento: '3826358', celular: '71234567' });
        expect(t.mensajes).toHaveLength(1);
        expect(t.avisos).toHaveLength(0);
        expect(titulosDe(t)).toEqual(['Confirmar pedido', 'Corregir datos']);
        expect(cuerpos(t)).toContain('• ' + (modo === 'envio' ? 'Recoge el envío' : 'Retira') + ': Paola Monje\n• CI: 3826358\n• Celular: 71234567');
        expect(hayQr(t)).toBe(false);
      });
    }
  }
  it('Argentina: DNI y celular en sus formas (+54 9, 15, 54 pegado, compacto), con y sin rótulo; se guardan solo los dígitos', () => {
    for (const [forma, texto] of [
      ['con prefijo', `Paola Monje DNI 30123456 cel ${AR.conPrefijo}`], ['con 15', `Paola Monje, DNI: 30123456, Cel: ${AR.conQuince}`], ['54 pegado', `Paola Monje 30123456 celular ${AR.conCincuentaYCuatro}`],
      ['compacto', `Paola Monje 30123456 ${AR.compacto}`], ['con prefijo y sin rótulo', `Paola Monje 30123456 ${AR.conPrefijo}`],
    ] as const) {
      const { m, tel } = hastaLosDatos({ modo: 'envio', mercado: 'AR' });
      const t = hablar(m, tel, mTexto(texto));
      const e = ficha(m, tel).entrega;
      expect(e['documento'], forma).toBe('30123456');
      expect(e['nombre'], forma).toBe('Paola Monje');
      expect(e['celular'], forma).toBe(solo(texto.includes(AR.conPrefijo) ? AR.conPrefijo : texto.includes(AR.conQuince) ? AR.conQuince : texto.includes(AR.conCincuentaYCuatro) ? AR.conCincuentaYCuatro : AR.compacto));
      expect(cuerpos(t), forma).toMatch(/• DNI: 30123456\n• Celular: \d{10,13}/);
      expect(titulosDe(t), forma).toEqual(['Confirmar pedido', 'Corregir datos']);
    }
  });
});

describe('M1.3: se repregunta SOLO por el dato que falta; nunca por uno ya dado', () => {
  const CASOS: [string, string, RegExp, RegExp][] = [
    ['nombre y celular, falta el CI', 'Paola Monje 71234567', /¿cuál es su número de CI\?/, /celular|nombre completo/i],
    ['CI y celular, falta el nombre', '3826358 71234567', /¿cuál es su nombre completo\?/, /número de CI|celular/i],
    ['solo el celular', 'cel 71234567', /Solo me faltan estos 2 datos[^\n]*nombre completo y número de CI/, /celular/i],
  ];
  for (const modo of MODOS) {
    for (const [titulo, texto, pide, noPide] of CASOS) {
      it(`${modo}: ${titulo} («${texto}»)`, () => {
        const { m } = hastaLosDatos({ modo });
        const t = hablar(m, ANA, mTexto(texto));
        expect(cuerpos(t)).toMatch(pide);
        expect(cuerpos(t).split('\n').slice(1).join('\n')).not.toMatch(noPide);   // lo que sigue a «Ya anoté…» no pide lo que ya se dio
        expect(confirmaDe(t)).toBeUndefined();
      });
    }
    it(`${modo}: nombre y CI en un turno, el celular solo en el siguiente: sale el resumen y el nombre no se vuelve a pedir en ningún turno`, () => {
      const { m } = hastaLosDatos({ modo });
      const t1 = hablar(m, ANA, mTexto('Paola monje 3826358'));
      const t2 = hablar(m, ANA, mTexto('71234567'));
      expect(cuerpos(t1) + cuerpos(t2)).not.toMatch(/nombre completo|a nombre de qui[eé]n/i);
      expect(ficha(m).entrega).toMatchObject({ nombre: 'Paola Monje', documento: '3826358', celular: '71234567' });
      expect(titulosDe(t2)).toEqual(['Confirmar pedido', 'Corregir datos']);
      expect(cuerpos(t2)).toContain('• Celular: 71234567');
    });
    it(`${modo}: con el modelo que devuelve el nombre, «Paola Monje» sola pide los dos que faltan; después el CI y el celular juntos completan`, () => {
      const { m } = hastaLosDatos({ modo, modeloDice: modeloSano((t) => ({ nombre: /^[A-Za-z ]+$/.test(t) ? t : '' })) as Opciones['modeloDice'] });
      const t1 = hablar(m, ANA, mTexto('Paola Monje'));
      expect(cuerpos(t1)).toMatch(/Ya anoté a Paola Monje 👍\nSolo me faltan estos 2 datos[^\n]*número de CI y número de celular/);
      const t2 = hablar(m, ANA, mTexto('3826358 71234567'));
      expect(titulosDe(t2)).toEqual(['Confirmar pedido', 'Corregir datos']);
    });
  }
  it('Argentina: nombre y DNI en un turno, el celular en el siguiente (en formato argentino)', () => {
    const { m, tel } = hastaLosDatos({ modo: 'envio', mercado: 'AR' });
    const t1 = hablar(m, tel, mTexto('Paola monje 30123456'));
    expect(cuerpos(t1)).toMatch(/Ya anoté a Paola Monje \(DNI: 30123456\) 👍\nSolo me falta un dato[^\n]*número de celular/);
    const t2 = hablar(m, tel, mTexto(AR.conPrefijo));
    expect(ficha(m, tel).entrega['celular']).toBe(solo(AR.conPrefijo));
    expect(titulosDe(t2)).toEqual(['Confirmar pedido', 'Corregir datos']);
  });
});

describe('CI y celular no se confunden (regla por mercado, con rótulo manda el rótulo)', () => {
  it('Bolivia: «CI 71234567» (con rótulo) es el CI aunque tenga forma de celular; el celular sin rótulo de 8 cifras con 6 o 7 es celular y no CI', () => {
    const { m } = hastaLosDatos({ modo: 'envio' });
    hablar(m, ANA, mTexto('Paola Monje CI 71234567 cel 61234567'));
    expect(ficha(m).entrega).toMatchObject({ documento: '71234567', celular: '61234567' });
    const b = hastaLosDatos({ modo: 'retiro' });
    hablar(b.m, ANA, mTexto('Paola Monje 3826358 61234567'));
    expect(ficha(b.m).entrega).toMatchObject({ documento: '3826358', celular: '61234567' });
  });
  it('NEGADO: un CI de 7 cifras NO se toma por celular, ni un celular por CI (sin el celular, el pedido sigue sin completarse)', () => {
    const { m } = hastaLosDatos({ modo: 'envio' });
    const t = hablar(m, ANA, mTexto('Paola Monje 3826358'));
    expect(ficha(m).entrega['celular']).toBe('');
    expect(confirmaDe(t)).toBeUndefined();
    const s = hastaLosDatos({ modo: 'envio' });
    const t2 = hablar(s.m, ANA, mTexto('Paola Monje 71234567'));
    expect(ficha(s.m).entrega['documento']).toBe('');
    expect(confirmaDe(t2)).toBeUndefined();
    expect(cuerpos(t2)).toMatch(/¿cuál es su número de CI\?/);
  });
  it('NEGADO: un número de pedido o un monto NO es un celular (Bs, ARS, $, pedido, total, cuenta delante)', () => {
    for (const texto of ['Paola Monje 3826358 pedido 71234567', 'Paola Monje 3826358 Bs 71234567', 'Paola Monje 3826358 total 71234567', 'Paola Monje 3826358 cuenta 71234567', 'Paola Monje 3826358 $ 71234567', 'Paola Monje 3826358 ARS 71234567']) {
      const { m } = hastaLosDatos({ modo: 'retiro' });
      hablar(m, ANA, mTexto(texto));
      expect(ficha(m).entrega['celular'], texto).toBe('');
    }
  });
  it('NEGADO: números que no tienen forma de celular boliviano no lo son (7 cifras, 9 cifras, empieza con 5 u 8, otro prefijo)', () => {
    for (const num of ['7123456', '612345678', '51234567', '81234567', ['000', '7123', '4567'].join('')]) {
      const { m } = hastaLosDatos({ modo: 'retiro' });
      hablar(m, ANA, mTexto('Paola Monje 3826358 ' + num));
      expect(ficha(m).entrega['celular'], num).toBe('');
    }
  });
  it('«cel» sin número no rompe: el nombre y el CI se guardan y se pide el celular', () => {
    for (const texto of ['Paola Monje 3826358 cel', 'Paola Monje 3826358 celular:', 'Paola Monje, CI: 3826358, Cel:']) {
      const { m } = hastaLosDatos({ modo: 'envio' });
      const t = hablar(m, ANA, mTexto(texto));
      expect(ficha(m).entrega, texto).toMatchObject({ nombre: 'Paola Monje', documento: '3826358', celular: '' });
      expect(cuerpos(t), texto).toMatch(/¿cuál es su número de celular\?/);
    }
  });
  it('el celular de Argentina con 9 o menos cifras no vale; con 14 o más tampoco', () => {
    for (const num of ['155550101', ['1555', '5010', '1012', '34'].join('')]) {
      const { m, tel } = hastaLosDatos({ modo: 'retiro', mercado: 'AR' });
      hablar(m, tel, mTexto('Paola Monje 30123456 cel ' + num));
      expect(ficha(m, tel).entrega['celular'], num).toBe('');
    }
  });
});

describe('M1.7: las pruebas negativas del nombre siguen en pie (una palabra del catálogo, un asentimiento, una intención o una consulta NO son un nombre) aun con el CI y el celular', () => {
  for (const frase of ['Billeteras', 'Cuero', 'Gracias', 'Ok dale', 'Perfecto', 'Otro color', 'Humano', 'Vendedor', 'Efectivo', 'Transferencia']) {
    it(`«${frase} 3826358 71234567»: el nombre NO se guarda, el CI y el celular sí, y se pide solo el nombre`, () => {
      const { m } = hastaLosDatos({ modo: 'retiro' });
      const t = hablar(m, ANA, mTexto(frase + ' 3826358 71234567'));
      expect(ficha(m).entrega['nombre'], frase).toBe('');
      expect(confirmaDe(t), frase).toBeUndefined();
      expect(ficha(m).entrega['documento']).not.toBe('');
    });
  }
  it('una consulta con cifras («¿Cuál es su dirección? 3826358») no captura nada', () => {
    const { m } = hastaLosDatos({ modo: 'envio' });
    hablar(m, ANA, mTexto('Paola Monje, ¿cuál es su dirección? 3826358'));
    expect(ficha(m).entrega).toMatchObject({ nombre: '', documento: '', celular: '' });
  });
  it('el modelo adverso (devuelve quiereHablar) no impide que el código lea los tres datos del mismo mensaje', () => {
    let n = 0;
    const adverso = ((): unknown => { n++; return n === 1 ? modelo('Con gusto, lo anoto.', { lineas: BILLETERA }) : modelo('Una persona del equipo se encargará.', { lineas: [], entrega: {}, quiereHablar: true }); }) as Opciones['modeloDice'];
    const { m } = hastaLosDatos({ modo: 'retiro', modeloDice: adverso });
    const t = hablar(m, ANA, mTexto('Paola Monje 3826358 cel 71234567'));
    expect(t.avisos).toHaveLength(0);
    expect(ficha(m).entrega).toMatchObject({ nombre: 'Paola Monje', documento: '3826358', celular: '71234567' });
    expect(confirmaDe(t)).toBeDefined();
  });
});

describe('M1.5: el celular sale en el resumen, en el pedido de la Consola y en el aviso al comercio; enmascarado en lo que se reporta', () => {
  const COMPLETO = 'Paola Monje 3826358 cel 71234567';
  it('Bolivia, envío: resumen con «• Celular: 71234567»; el pedido de la Consola (qr_enviado) lleva «Cel 71234567»; lo REPORTADO lleva «[CEL]» y «[CI]» y nunca las cifras', () => {
    const { m } = hastaLosDatos({ modo: 'envio' });
    const resumen = hablar(m, ANA, mTexto(COMPLETO));
    expect(cuerpos(resumen)).toContain('• Celular: 71234567');
    const q = hablar(m, ANA, mToque(confirmaDe(resumen)!, 'Confirmar pedido'));
    const ev = q.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado');
    expect(J(ev?.['entrega'])).toContain('Paola Monje, CI 3826358, Cel 71234567');
    // Lo que se reporta del ASISTENTE (el mensaje entrante del cliente lo reporta el nodo común «Reportar mensaje (entrante)», que no se toca y hoy tampoco enmascara el CI).
    const reportados = [...resumen.llamadas.ingesta, ...q.llamadas.ingesta].map((x) => String(x['texto'] ?? '')).filter((x) => x !== '' && x !== COMPLETO);
    expect(reportados.some((x) => /Celular: \[CEL\]/.test(x) && /CI: \[CI\]/.test(x))).toBe(true);
    for (const x of reportados) { expect(x).not.toMatch(/71234567/); expect(x).not.toMatch(/3826358/); }
  });
  it('el mensaje «Ya anoté…» (caso B) tampoco reporta las cifras', () => {
    const { m } = hastaLosDatos({ modo: 'retiro' });
    const t = hablar(m, ANA, mTexto('Paola monje 3826358'));
    const reportados = t.llamadas.ingesta.map((x) => String(x['texto'] ?? '')).filter((x) => /Ya anoté/.test(x));
    expect(reportados).toHaveLength(1);
    expect(reportados[0]).toContain('(CI: [CI])');
    expect(reportados[0]).not.toMatch(/3826358/);
  });
  for (const modo of MODOS) {
    it(`${modo}: el aviso al comercio (con el comprobante que coincide) lleva el celular de quien recoge, y NO el CI`, () => {
      const { m } = hastaLosDatos({ modo, extra: { medio: { clasificacion: COMPROBANTE }, cotejo: COTEJO_VALIDO } });
      const resumen = hablar(m, ANA, mTexto(COMPLETO));
      hablar(m, ANA, mToque(confirmaDe(resumen)!, 'Confirmar pedido'));
      m.dobles['Traer configuración'] = () => panelConQr(450);
      const t = hablar(m, ANA, mImagen({ caption: '' }));
      expect(t.avisos.length).toBeGreaterThanOrEqual(1);
      expect(J(t.avisos)).toContain('cel. 71234567');
      expect(J(t.avisos)).not.toMatch(/3826358/);
    });
  }
  it('LÍMITE conocido (declarado en el PR): en el recojo el pedido de la Consola sigue siendo {tipo: retiro} porque la pieza común `pqrEntrega` descarta la dirección del retiro (tampoco viajaba el nombre); el celular del recojo está en el resumen y en el aviso, no en la Consola', () => {
    const { m } = hastaLosDatos({ modo: 'retiro' });
    const q = hablar(m, ANA, mToque(confirmaDe(hablar(m, ANA, mTexto(COMPLETO)))!, 'Confirmar pedido'));
    expect(q.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado')?.['entrega']).toEqual({ tipo: 'retiro' });
  });
  it('Argentina: el pedido anotado (pedido_sin_cobro) y su aviso llevan el celular en dígitos', () => {
    const { m, tel } = hastaLosDatos({ modo: 'envio', mercado: 'AR' });
    const resumen = hablar(m, tel, mTexto(`Paola Monje DNI 30123456 cel ${AR.conPrefijo}`));
    expect(cuerpos(resumen)).toContain('• Celular: ' + solo(AR.conPrefijo));
    const q = hablar(m, tel, mToque(confirmaDe(resumen)!, 'Confirmar pedido'));
    expect(J(q.llamadas.ingesta.find((x) => x['evento'] === 'pedido_sin_cobro')?.['entrega'])).toContain('DNI 30123456, Cel ' + solo(AR.conPrefijo));
    expect(J(q.avisos)).toContain('cel. ' + solo(AR.conPrefijo));
  });
});

describe('M1.6: «Corregir datos» permite corregir el celular (y el CI y el nombre), y se vuelven a pedir los tres', () => {
  for (const modo of MODOS) {
    it(`${modo}: tocar «Corregir datos» borra nombre, CI y celular, conserva el modo y pide de nuevo; con otro celular el resumen lo muestra`, () => {
      const { m } = hastaLosDatos({ modo });
      const resumen = hablar(m, ANA, mTexto('Paola Monje 3826358 cel 71234567'));
      expect(cuerpos(resumen)).toContain('• Celular: 71234567');
      const c = hablar(m, ANA, mToque('pedido:corregir', 'Corregir datos'));
      expect(ficha(m).entrega).toMatchObject({ nombre: '', documento: '', celular: '' });
      expect(ficha(m).entrega['modo']).not.toBe('');
      if (modo === 'retiro') expect(cuerpos(c)).toContain('• Número de celular');
      else { hablar(m, ANA, mLista('dep:lp', 'La Paz')); hablar(m, ANA, mTexto('La Paz, oficina Zona Sur')); }   // el envío vuelve a pedir desde el primer paso
      const t = hablar(m, ANA, mTexto('Paola Monje 3826358 cel 61234567'));
      expect(cuerpos(t)).toContain('• Celular: 61234567');
      expect(cuerpos(t)).not.toContain('71234567');
    });
  }
  it('un celular ya guardado no se pisa con un número suelto; un celular con rótulo sí lo corrige', () => {
    const { m } = hastaLosDatos({ modo: 'retiro' });
    hablar(m, ANA, mTexto('Paola Monje 3826358 cel 71234567'));
    hablar(m, ANA, mTexto('61234567'));
    expect(ficha(m).entrega['celular']).toBe('71234567');
    hablar(m, ANA, mTexto('mi cel es 61234567'));
    expect(ficha(m).entrega['celular']).toBe('61234567');
  });
});

describe('M1.8: mensajes por conversación: 0 agregados si el cliente manda todo junto; +1 solo si olvida un dato', () => {
  const cuenta = (m: Mund, tel: string, pasos: unknown[]): number[] => pasos.map((p) => hablar(m, tel, p as never).mensajes.length);
  it('recojo con todo junto: 1 (pedido) + 1 (botón de entrega) + 1 (resumen) + 2 (QR al confirmar) = 5, los mismos de antes de la regla', () => {
    const m = crear({ modeloDice: modeloSano(() => ({})) as Opciones['modeloDice'] });
    expect(cuenta(m, ANA, [mTexto('quiero una billetera'), mToque('entrega:retiro', 'Recojo en tienda'), mTexto('Paola Monje 3826358 cel 71234567')])).toEqual([1, 1, 1]);
    const q = hablar(m, ANA, mToque(confirmaDe(hablar(m, ANA, mTexto('hola')))!, 'Confirmar pedido'));
    expect(q.mensajes).toHaveLength(2);
  });
  it('envío de Bolivia con todo junto: 1 + 1 + 1 + 1 + 1 = 5 y 2 al confirmar (7 en total), sin un mensaje más', () => {
    const m = crear({ modeloDice: modeloSano(() => ({})) as Opciones['modeloDice'] });
    expect(cuenta(m, ANA, [mTexto('quiero una billetera'), mToque('entrega:envio', 'Envío'), mLista('dep:lp', 'La Paz'), mTexto('La Paz, oficina Zona Sur'), mTexto('Paola Monje 3826358 cel 71234567')])).toEqual([1, 1, 1, 1, 1]);
  });
  it('si el cliente olvida un dato: +1 mensaje por ese dato y NINGUNO más (no repite el nombre ni el CI)', () => {
    const m = crear({ modeloDice: modeloSano(() => ({})) as Opciones['modeloDice'] });
    expect(cuenta(m, ANA, [mTexto('quiero una billetera'), mToque('entrega:retiro', 'Recojo en tienda'), mTexto('Paola monje 3826358'), mTexto('71234567')])).toEqual([1, 1, 1, 1]);
  });
});

describe('piezas comunes: el extractor de celular por mercado, la capitalización del nombre y el tope de emojis', () => {
  const U = cargarFuente<Record<string, (...a: unknown[]) => any>>([join(RAIZ_REPO, 'Flujos/src/core/texto/utilidades-de-texto.js')], ['utExtraerCelular', 'utCapitalizarNombre', 'utLimitarEmojis', 'utEnmascararNumero', 'utNormalizarCelular']); // eslint-disable-line @typescript-eslint/no-explicit-any
  it('Bolivia: 8 cifras con 6 o 7 (con o sin 591); nada más', () => {
    for (const ok of ['71234567', '61234567', '591 71234567', '+591 712 34567', ['+591', '71234567'].join(''), '591-71234567']) expect(U['utNormalizarCelular']!(ok, 'BO'), ok).toBe(ok.replace(/\D/g, '').slice(-8));
    for (const mal of ['', '5123456', '81234567', '712345678', '7123456', ['591', '7123', '456'].join(''), ['000', '7123', '4567'].join('')]) expect(U['utNormalizarCelular']!(mal, 'BO'), mal).toBe('');
  });
  it('Argentina: de 10 a 13 cifras, solo dígitos', () => {
    for (const ok of [AR.compacto, AR.conPrefijo, AR.conQuince, AR.conCincuentaYCuatro]) expect(U['utNormalizarCelular']!(ok, 'AR'), ok).toBe(solo(ok));
    for (const mal of ['155550101', ['1555', '5010', '1012', '34'].join(''), '', 'abc']) expect(U['utNormalizarCelular']!(mal, 'AR'), mal).toBe('');
  });
  it('utExtraerCelular devuelve el resto sin el celular ni su rótulo y respeta los documentos con rótulo', () => {
    expect(U['utExtraerCelular']!('Paola Monje 3826358 cel 71234567', 'BO')).toEqual({ valor: '71234567', rotulado: true, resto: 'Paola Monje 3826358' });
    expect(U['utExtraerCelular']!('CI 71234567 Paola Monje', 'BO')).toMatchObject({ valor: '' });
    expect(U['utExtraerCelular']!('Paola 3826358 cel', 'BO')).toEqual({ valor: '', rotulado: false, resto: 'Paola 3826358' });
    expect(U['utExtraerCelular']!('pedido 71234567', 'BO').valor).toBe('');
  });
  it('sin ReDoS: un texto hecho para atascar el extractor responde rápido y no inventa un celular', () => {
    for (const t of ['cel '.repeat(1500), '1 '.repeat(2000), 'cel ' + '1 '.repeat(2000), '+1 '.repeat(1500), 'celular:'.repeat(800) + '7', '9'.repeat(4000)]) {
      const ini = process.hrtime.bigint();
      const r = U['utExtraerCelular']!(t, 'BO');
      const ms = Number(process.hrtime.bigint() - ini) / 1e6;
      expect(ms, `${t.slice(0, 12)}: ${ms} ms`).toBeLessThan(250);
      expect(r.valor).toBe('');
    }
  });
  it('utCapitalizarNombre y utEnmascararNumero', () => {
    expect(U['utCapitalizarNombre']!('paola monje')).toBe('Paola Monje');
    expect(U['utCapitalizarNombre']!('JUAN DE LA CRUZ')).toBe('Juan de la Cruz');
    expect(U['utCapitalizarNombre']!("o'brien   mcDonald")).toBe("O'Brien McDonald");
    expect(U['utEnmascararNumero']!('cel 712 34567 y 71234567', '71234567', '[CEL]')).toBe('cel [CEL] y [CEL]');
    expect(U['utEnmascararNumero']!('hola 123', '123', '[CEL]')).toBe('hola 123');
  });
  it('emojis: hasta 4 por mensaje (decisión de Andres, 01/12/2026); los sobrantes se quitan', () => {
    expect((U['utLimitarEmojis']!('a 😀 b 🙂 c 😍 d ✨') as string).match(EMOJI)).toHaveLength(4);
    expect((U['utLimitarEmojis']!('a 😀 b 🙂 c 😍 d ✨ e 🎉 f 🙌') as string).match(EMOJI)).toHaveLength(4);
    expect(U['utLimitarEmojis']!('sin emojis')).toBe('sin emojis');
  });
});
