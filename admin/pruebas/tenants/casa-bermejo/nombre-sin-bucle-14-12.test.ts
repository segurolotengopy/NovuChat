/**
 * RECLAMO DE ANDRES (14/12/2026): el bucle del nombre completo. Punto 4 de los ajustes de Silvana y ajuste 2 de la auditoría del 14/12
 * (chats 3, 5 y 7: «Nicolas abel», «Nicolas Abel pintos», «Paola monje» rechazados una y otra vez con el CI y el celular ya guardados).
 * Antes: un nombre con mayúsculas mezcladas («Ana pérez») solo valía si el MISMO mensaje traía el CI o el celular; si el asistente pedía solo el nombre, se rechazaba sin fin.
 * Ahora: cuando el asistente PIDIÓ el nombre y el MODELO lo devuelve, vale con mayúsculas mezcladas y sin el dato en el mismo mensaje.
 * Sigue el diseño del 25/11: el nombre sale del modelo; si el modelo no lo devuelve, no se lee del texto (se vuelve a pedir).
 * Siguen las mismas barreras: cortesías, intenciones, piezas del catálogo, palabras de frase (`BM_NO_NOMBRE_COMUN`) y un nombre de UNA palabra con mayúscula inicial.
 * Mensajes por conversación: 0 agregados, 0 quitados.
 */
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, mLista, mTexto, mToque, modeloSano, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Ficha = { entrega: Record<string, string>; pide: string[] };
const ficha = (m: Mund): Ficha => (m.sd['casabermejo'] as Record<string, Ficha>)[ANA]!;
type Modo = 'envio' | 'retiro';

/** Hasta que el asistente pide SOLO el nombre: el CI y el celular ya llegaron en un mensaje sin nombre. */
// El modelo devuelve como nombre lo que el cliente escribió (sin «soy»), solo desde que se lo activa: así la preparación no depende de él.
let devuelveNombre = false;
const modeloQueDevuelve = (): Opciones['modeloDice'] => modeloSano((t) => (devuelveNombre ? { nombre: t.replace(/^soy\s+/i, '') } : {})) as Opciones['modeloDice'];
function soloFaltaElNombre(modo: Modo, modeloDice?: Opciones['modeloDice']): Mund {
  devuelveNombre = false;
  const m = crear({ modeloDice: modeloDice ?? modeloQueDevuelve() });
  hablar(m, ANA, mTexto('quiero una billetera'));
  hablar(m, ANA, modo === 'envio' ? mToque('entrega:envio', 'Envío') : mToque('entrega:retiro', 'Recojo en tienda'));
  if (modo === 'envio') { hablar(m, ANA, mLista('dep:lp', 'La Paz')); hablar(m, ANA, mTexto('La Paz, oficina Zona Sur')); }
  hablar(m, ANA, mTexto('4412345 71234567'));
  expect(ficha(m).entrega).toMatchObject({ documento: '4412345', celular: '71234567', nombre: '' });
  expect(ficha(m).pide).toEqual(['nombre']);
  devuelveNombre = true;
  return m;
}

describe('con el CI y el celular ya guardados, el nombre en minúsculas o con mayúsculas mezcladas se acepta a la primera', () => {
  for (const modo of ['envio', 'retiro'] as Modo[]) {
    for (const [texto, esperado] of [
      ['Nicolas abel pintos', 'Nicolas Abel Pintos'], ['Nicolas abel', 'Nicolas Abel'], ['Paola monje', 'Paola Monje'], ['paola monje', 'Paola Monje'],
      ['Silvana sasaki', 'Silvana Sasaki'], ['maria de la cruz', 'Maria de la Cruz'], ['Soy Paola monje', 'Paola Monje'],
    ] as const) {
      it(`${modo}: «${texto}» (el modelo lo devuelve) → ${esperado}, sin volver a pedir el nombre`, () => {
        const m = soloFaltaElNombre(modo);
        const t = hablar(m, ANA, mTexto(texto));
        expect(ficha(m).entrega['nombre']).toBe(esperado);
        expect(ficha(m).pide).toEqual([]);
        expect(t.mensajes.map((x) => x.cuerpo).join(' | ')).not.toMatch(/nombre completo|a nombre de qui[eé]n/i);
      });
    }
  }
  it('NEGADO: si el modelo NO devuelve el nombre, no se lee del texto y se vuelve a pedir (diseño del 25/11)', () => {
    const m = soloFaltaElNombre('envio');
    devuelveNombre = false;
    hablar(m, ANA, mTexto('Nicolas abel pintos'));
    expect(ficha(m).entrega['nombre']).toBe('');
    expect(ficha(m).pide).toEqual(['nombre']);
  });
});

describe('las barreras siguen: una frase, una cortesía o una intención no son un nombre, aunque el asistente lo haya pedido', () => {
  // El peor caso: el modelo devuelve el texto entero como nombre; el código lo rechaza igual.
  for (const texto of ['Vale perfecto', 'Lo recoge mi hermano', 'ya te paso', 'Está bien', 'listo gracias', 'quiero pagar', 'una billetera', 'ok', 'donde queda la tienda', 'Cuanto cuesta el envio', 'hacen envios a potosi']) {
    it(`«${texto}» no se guarda como nombre y se sigue pidiendo`, () => {
      const m = soloFaltaElNombre('envio');
      hablar(m, ANA, mTexto(texto));
      expect(ficha(m).entrega['nombre']).toBe('');
    });
  }
  it('en el envío, una sola palabra no completa el nombre; con el apellido después, sí', () => {
    const m = soloFaltaElNombre('envio');
    hablar(m, ANA, mTexto('Nicolas'));
    expect(ficha(m).pide).toEqual(['nombre']);
    hablar(m, ANA, mTexto('Nicolas abel'));
    expect(ficha(m).entrega['nombre']).toBe('Nicolas Abel');
    expect(ficha(m).pide).toEqual([]);
  });
});
