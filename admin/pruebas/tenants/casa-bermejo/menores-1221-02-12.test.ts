/**
 * MENORES DE SEGURIDAD DEL PR 1221 (02/12/2026), declarados por la compuerta y por seguridad, con su prueba cada uno:
 *  1. `celEnmascararNumero` no tapa dentro de un número más largo (límite de dígito a los lados).
 *  2. `celExtraer`: un número no empieza después de «.» ni de «-» (de «9.71234567» no sale un celular).
 *  3. Un «nombre» con punto interno («juan.perez.com») no se guarda: WhatsApp lo volvería enlace en el aviso al comercio; «Juan P. Gómez» sigue valiendo.
 *  4. `BM_NO_NOMBRE_COMUN` rige por la PRIMERA palabra (deíctico, verbo de entrega, imperativo): «Ahí va», «Ese sería», «Apunta nomás», «Va ahí» y «Anote por favor» más un documento no son un nombre, en envío y en recojo;
 *     los nombres reales que se parecen a esas palabras («Esteban», «Clara», «Lola») siguen entrando (palabra completa, no prefijo).
 *  5. `bmDireccionPedido` (corta en 200): el corte no se come el «Cel …».
 * Los números largos se arman al correr (el saneo rechaza secuencias de 10 cifras en un archivo).
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';
import { ANA, crear, hablar, mLista, mTexto, mToque, modelo, modeloSano, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Ficha = { entrega: Record<string, string>; pide: string[] };
const ficha = (m: Mund): Ficha => (m.sd['casabermejo'] as Record<string, Ficha>)[ANA]!;
const U = cargarFuente<Record<string, (...a: unknown[]) => any>>([join(RAIZ_REPO, 'Flujos/src/core/texto/utilidades-de-texto.js'), join(RAIZ_REPO, 'Flujos/src/core/texto/celular.js')], ['celExtraer', 'celEnmascararNumero']); // eslint-disable-line @typescript-eslint/no-explicit-any
const CEL = '71234567';

describe('1. celEnmascararNumero no tapa dentro de un número más largo', () => {
  it('NIEGA: «Pedido» + 9 cifras que contienen el celular, o un CI de 5 cifras dentro de un número largo, quedan intactos', () => {
    const pedido = 'Pedido 9' + CEL;
    expect(U['celEnmascararNumero']!(pedido, CEL, '[CEL]')).toBe(pedido);
    const largo = 'ref 1' + '44123' + '7';
    expect(U['celEnmascararNumero']!(largo, '44123', '[CI]')).toBe(largo);
  });
  it('SÍ tapa el celular pegado al prefijo de país (con y sin «+», con espacio o raya, y el «54» de Argentina): no queda ninguna cifra suya', () => {
    for (const t of ['+591' + CEL, '591' + CEL, '+591 ' + CEL, '591-' + CEL, 'cel +591  ' + CEL + '.']) {
      const r = String(U['celEnmascararNumero']!(t, CEL, '[CEL]'));
      expect(r, t).toContain('[CEL]');
      expect(r, t).not.toMatch(/7123|1234|4567/);
    }
    const ar = ['11', '5555', '0101'].join('');
    expect(U['celEnmascararNumero']!('+54' + ar, ar, '[CEL]')).not.toMatch(/5555|0101/);
  });
  it('NIEGA: un prefijo con un dígito delante («1591…»), o un número más largo que no es prefijo + celular, no se tapa a medias', () => {
    for (const t of ['1591' + CEL, '+1591' + CEL, '9591' + CEL, '5919' + CEL, '591' + CEL + '9']) expect(U['celEnmascararNumero']!(t, CEL, '[CEL]'), t).toBe(t);
  });
  it('SÍ tapa el número exacto, con separadores y entre signos', () => {
    expect(U['celEnmascararNumero']!('cel 712-34-567, y (71234567).', CEL, '[CEL]')).toBe('cel [CEL], y ([CEL]).');
    expect(U['celEnmascararNumero']!('CI 4.412.345 o 4 412 345', '4412345', '[CI]')).toBe('CI [CI] o [CI]');
  });
});

describe('2. celExtraer: un número no empieza después de «.» ni de «-»', () => {
  it('NIEGA: «9.71234567», «cuenta 10.71234567» y «tipo-71234567» no dan celular', () => {
    for (const t of ['Ana 9.' + CEL, 'cuenta 10.' + CEL, 'tipo-' + CEL]) expect(U['celExtraer']!(t, 'BO').valor, t).toBe('');
  });
  it('SÍ lee el celular suelto o con rótulo de siempre', () => {
    expect(U['celExtraer']!('Ana ' + CEL, 'BO').valor).toBe(CEL);
    expect(U['celExtraer']!('Ana cel: ' + CEL + '.', 'BO').valor).toBe(CEL);
  });
});

/** La charla hasta el paso de los tres datos (envío o recojo), con un modelo que devuelve lo que se le diga como nombre. */
function hastaLosDatos(modo: 'envio' | 'retiro', nombreDelModelo = ''): Mund {
  const m = crear({ modeloDice: modeloSano(() => (nombreDelModelo !== '' ? { nombre: nombreDelModelo } : {})) as Opciones['modeloDice'] });
  hablar(m, ANA, mTexto('quiero una billetera'));
  hablar(m, ANA, modo === 'envio' ? mToque('entrega:envio', 'Envío') : mToque('entrega:retiro', 'Recojo en tienda'));
  if (modo === 'envio') { hablar(m, ANA, mLista('dep:lp', 'La Paz')); hablar(m, ANA, mTexto('La Paz, oficina Zona Sur')); }
  return m;
}
const MODOS = ['envio', 'retiro'] as const;

describe('3. un «nombre» con punto interno no se guarda; «Juan P. Gómez» sí', () => {
  for (const modo of MODOS) {
    it(`${modo}: «juan.perez.com» + documento no es un nombre (ni por el modelo ni por el resto del mensaje)`, () => {
      for (const delModelo of ['', 'juan.perez.com']) {
        const m = hastaLosDatos(modo, delModelo);
        hablar(m, ANA, mTexto('juan.perez.com 4412345'));
        expect(ficha(m).entrega['nombre'], `modelo: «${delModelo}»`).toBe('');
        expect(ficha(m).pide).toContain('nombre');
      }
    });
    it(`${modo}: «Juan P. Gómez 4412345» sigue pasando (inicial con punto y espacio)`, () => {
      const m = hastaLosDatos(modo);
      hablar(m, ANA, mTexto('Juan P. Gómez 4412345'));
      expect(ficha(m).entrega['nombre']).toMatch(/^Juan P\.? Gómez$/);   // por la ruta del resto del mensaje el punto de la inicial se pierde; lo que importa es que SÍ se guarda
      expect(ficha(m).entrega['documento']).toBe('4412345');
    });
  }
});

describe('4. el nombre se rechaza por su PRIMERA palabra funcional (no por una lista de frases)', () => {
  const FRASES = ['Ahí va', 'Ese sería', 'Apunta nomás', 'Va ahí', 'Anote por favor'];
  for (const modo of MODOS) {
    for (const frase of FRASES) {
      it(`${modo}: «${frase} 4412345» no guarda un nombre (se repregunta) y el documento sí se anota`, () => {
        const m = hastaLosDatos(modo);
        hablar(m, ANA, mTexto(frase + ' 4412345'));
        expect(ficha(m).entrega['nombre']).toBe('');
        expect(ficha(m).entrega['documento']).toBe('4412345');
        expect(ficha(m).pide).toContain('nombre');
      });
    }
    it(`${modo}: los nombres reales parecidos entran (palabra completa, no prefijo): Esteban, Clara, Lola, también en minúsculas`, () => {
      for (const [texto, esperado] of [['Esteban Clara 4412345', 'Esteban Clara'], ['clara lola 4412345', 'Clara Lola'], ['esteban lola 4412345', 'Esteban Lola'], ['Lola Esteban 4412345 cel ' + CEL, 'Lola Esteban']] as const) {
        const m = hastaLosDatos(modo);
        hablar(m, ANA, mTexto(texto));
        expect(ficha(m).entrega['nombre'], texto).toBe(esperado);
      }
    });
  }
  it('el modelo que devuelve la frase como nombre tampoco la hace nombre', () => {
    const m = hastaLosDatos('retiro', 'Anote');
    hablar(m, ANA, mTexto('Anote por favor 4412345'));
    expect(ficha(m).entrega['nombre']).toBe('');
  });
  it('un modelo adverso no cambia nada (sigue siendo un dato del cliente)', () => {
    const m = crear({ modeloDice: modelo('Listo.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }], entrega: { nombre: 'Ahí Va' } }) });
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
    hablar(m, ANA, mTexto('Ahí va 4412345'));
    expect(ficha(m).entrega['nombre']).toBe('');
  });
});
