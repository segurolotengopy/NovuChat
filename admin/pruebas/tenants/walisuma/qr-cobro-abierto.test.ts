/**
 * PR DEL QR de Walisuma (decisión de Andres por botón, 02/12/2026, «Recortar: QR aparte»). Meta cerrada: `docs/arquitectura/modulos/venta-digital.md`, sección «QR con el cobro abierto».
 *
 * Con el cobro REAL abierto: (1) el modelo NUNCA nombra el QR (una instrucción del prompt, dato del comercio); (2) si la entrega cambió en el turno, el CÓDIGO antepone la frase fija del comercio en el MISMO mensaje;
 * (3) el filtro de datos de pago NO se afloja: si el modelo nombra el QR igual, su texto cae y sale la frase más el respaldo; (4) 0 mensajes por conversación agregados o quitados.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Flujo, J } from '../../lib/flujo';
import { RAIZ_REPO } from '../../core/fuente-vm';
import { configBaseDeLosDatos } from './datos-del-comercio';
import { PRODUCCION_GEMINI } from './gemini-de-antes';
import { ANA, ENVIO, PRODUCCION, crear, hablar, modelo, mTexto, panelConQr, panelOk, textos } from './mundo';
import { GUIONES, conLosDatosDeHoy, correrGuion } from './paridad';

// Los datos del comercio cambiados a propósito (horario, 19/12/2026) van puestos también en el ANTES: el código es el de la copia congelada (`paridad.ts`, `conLosDatosDeHoy`).
const ANTES_F = conLosDatosDeHoy(JSON.parse(readFileSync(new URL('../../fixtures/walisuma.main-congelado-2026-11-29.json', import.meta.url), 'utf8')) as Flujo);
const DATOS = JSON.parse(configBaseDeLosDatos()['textos'] as string) as Record<string, string>;
const FRASE = 'Su QR sigue abierto por el mismo monto de las piezas.';
const BIL = [{ id: 'billetera-cuero', cantidad: 1 }];
const guion = GUIONES.find((g) => g.nombre === 'qr-abierto-pide-envio')!;
const turnoDe = (g: ReturnType<typeof correrGuion>, n: number): J => g.turnos[n - 1] as unknown as J;
const prompt = (t: J): string => ((t['modelo'] as J[])[0] as J)['systemInstruction']['parts'][0]['text'] as string;
/** (08/12/2026, negativa sin respaldo) la instrucción del envío fuera del país reemplaza a «No uses quiereHablar por una pregunta de envío.»; aquí se devuelve a su forma de antes. */
const ENVIO_AHORA = 'Si preguntan por el costo de un envío dentro del país, no uses quiereHablar. Si preguntan por un envío FUERA DEL PAÍS, o por cualquier envío que no sabes confirmar, pon quiereHablar en true y nunca digas que no se hace: lo verá nuestra encargada.';
/** El campo `productoBuscado` (reclamo de Silvana, ronda 2) suma al prompt de AHORA dos trozos: el campo del JSON de salida y su regla. Quitados, el prompt es el de siempre. */
const sinProductoBuscado = (t: string): string => t.replace(ENVIO_AHORA, 'No uses quiereHablar por una pregunta de envío.').replace(', "productoBuscado": ""', '').replace(/\n- "productoBuscado" es de uso interno[^\n]*/, '').replace('ofreces con gusto las piezas del catálogo más cercanas y preguntas qué busca, sin decir que no lo tienen', 'lo dices con honestidad y preguntas qué busca')
  // 20/12/2026 (commit 42cf4bcd, bloque de voz de Silvana): la regla de «si algo no figura» remite al bloque nuevo CONSULTAS FUERA DEL CATÁLOGO Y PRECISIÓN; aquí se vuelve a la forma de antes (la frase y el bloque, que es de «Config base»).
  .replace('no digas que no lo tienen ni ofrezcas en su lugar una pieza parecida de otro precio: sigue la regla de CONSULTAS FUERA DEL CATÁLOGO', 'lo dices con honestidad y preguntas qué busca')
  .replace(/CONSULTAS FUERA DEL CATÁLOGO Y PRECISIÓN\.\n(?:- [^\n]*\n)+\n/, '');

describe('1 · los datos del comercio: la frase y la instrucción son DATO, no código común', () => {
  it('la frase fija y la instrucción del prompt viven en «textos» de `config-base.json`', () => {
    expect(DATOS['cobroSigueAbierto']).toBe(FRASE);
    expect(DATOS['promptCobroAbierto']).toMatch(/NUNCA menciones el QR/);
  });
  it('NEGADO: ningún archivo común (`Flujos/src`) lleva la frase, ni la instrucción, ni el nombre de un cliente', () => {
    for (const f of ['modulos/venta-digital/motor.js', 'core/texto/filtro-redaccion.js', 'core/texto/filtro-redaccion-opciones.js']) {
      const fuente = readFileSync(join(RAIZ_REPO, 'Flujos/src', f), 'utf8');
      expect(fuente, f).not.toContain('Su QR sigue abierto');
      expect(fuente, f).not.toContain('NUNCA menciones el QR');
      expect(fuente, f).not.toMatch(/walisuma/i);
    }
  });
  it('sin la frase, el turno con el cobro abierto y la entrega cambiada FALLA en voz alta (nunca «undefined» hacia el cliente)', () => {
    const sin = { ...DATOS }; delete sin['cobroSigueAbierto'];
    const m = crear({
      base: { textos: JSON.stringify(sin) },
      modeloDice: (ll) => {
        const t = (((ll.cuerpo?.['contents'] ?? []) as { parts: { text: string }[] }[]).at(-1)?.parts[0]?.text) ?? '';
        if (/cambiar a envío/i.test(t)) return modelo('Con gusto lo pasamos a envío.', { lineas: BIL, entrega: { ...ENVIO, direccion: '' } });
        if (/recojo|pagar/i.test(t)) return modelo('Con gusto.', { lineas: BIL, entrega: { modo: 'Recojo en tienda', ciudad: 'La Paz', direccion: '', nombre: 'Ana Pérez', telefono: '71234567' } });
        return modelo('Con gusto.', { lineas: BIL });
      },
    });
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mTexto('quiero pagar, recojo en tienda'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
    let error = '';
    try { const t = hablar(m, ANA, mTexto('quiero cambiar a envío'), { toleraFallo: true }); error = JSON.stringify(t.fallo ?? t); } catch (e) { error = String(e); }
    expect(error).toMatch(/cobroSigueAbierto|Falta el texto/);
    expect(error).not.toContain('undefined');
  });
});

// 26/12/2026: el guion llena TODOS sus «{NEGOCIO}»; el ANTES llenaba solo el primero. El nombre sale de la primera línea del propio prompt.
const conTodoElNombre = (t: string): string => t.split('{NEGOCIO}').join(/atención y ventas de (.+?), casa/.exec(t)![1]!);

describe('2 · el guion `qr-abierto-pide-envio`: ANTES y AHORA difieren SOLO en la frase fija y en la instrucción del prompt', () => {
  const antes = correrGuion(ANTES_F, guion);
  const ahora = correrGuion(PRODUCCION_GEMINI, guion);
  const cuerpos = (g: ReturnType<typeof correrGuion>, n: number): string[] => (turnoDe(g, n)['mensajes'] as J[]).map((m) => String(((m['payload'] as J)['text'] as J)['body']));
  it('turnos 3, 4 y 5: el texto de AHORA es el de ANTES con la frase delante, en el MISMO mensaje', () => {
    for (const n of [3, 4, 5]) {
      const a = cuerpos(antes, n); const b = cuerpos(ahora, n);
      expect(b, `turno ${n}`).toHaveLength(1);
      // El ANTES agregaba «Sobre el envío…» aunque el cliente solo elegía el modo de entrega: cambio DECLARADO del reclamo de Silvana (04/12/2026), que el AHORA ya no agrega.
      expect(b[0], `turno ${n}`).toBe(`${FRASE} ${String(a[0]).replace(/\n\nSobre el envío:[^]*$/, '')}`);
    }
  });
  it('la frase NO sale en los turnos sin cobro abierto (1 y 2)', () => {
    for (const n of [1, 2]) expect(JSON.stringify(turnoDe(ahora, n)['mensajes'])).not.toContain(FRASE);
  });
  it('el prompt de AHORA es el de ANTES más la instrucción, solo con el cobro abierto', () => {
    for (const n of [3, 4, 5]) expect(sinProductoBuscado(prompt(turnoDe(ahora, n))).replace(`${DATOS['promptCobroAbierto']}\n\n`, ''), `turno ${n}`).toBe(conTodoElNombre(prompt(turnoDe(antes, n))));
    for (const n of [3, 4, 5]) expect(prompt(turnoDe(ahora, n)), `turno ${n}`).toContain(`\n\n${DATOS['promptCobroAbierto']}\n\n`);
    for (const n of [1, 2]) expect(sinProductoBuscado(prompt(turnoDe(ahora, n))), `turno ${n}`).toBe(conTodoElNombre(prompt(turnoDe(antes, n))));
  });
  it('con nombre y teléfono se TOMAN los datos (sin el respaldo): el turno 4 pide solo la dirección', () => {
    expect(cuerpos(ahora, 4)[0]).toBe(`${FRASE} Gracias, Juan. ¿me indica la dirección exacta?`);
    expect(cuerpos(ahora, 4)[0]).not.toMatch(/Cuéntenos un poco más/);
    const ficha = ((ahora.estado as J)['sd'] as J)['walisuma'] as J;
    const entrega = (ficha[ANA] as J)['entrega'] as J;
    expect(entrega['nombre']).toBe('Juan Perez Mamani');
    expect(entrega['telefono']).toBe('71234567');
  });
  it('0 mensajes por conversación agregados o quitados: los mismos mensajes y los mismos avisos por turno', () => {
    expect(ahora.turnos.map((t) => t.mensajes.length)).toEqual(antes.turnos.map((t) => t.mensajes.length));
    expect(ahora.turnos.map((t) => t.avisos.length)).toEqual(antes.turnos.map((t) => t.avisos.length));
  });
  it('el turno 5 (el modelo nombra el QR igual) cae en el respaldo: el texto del modelo no sale', () => {
    expect(cuerpos(ahora, 5)[0]).toMatch(/^Su QR sigue abierto por el mismo monto de las piezas\. Cuéntenos un poco más de lo que busca/);
    expect(cuerpos(ahora, 5)[0]).not.toMatch(/mismo monto de las piezas\. Con gusto\. Su QR/);
  });
});

describe('3 · NEGADO: el modelo nombrando el QR NO pasa, en ninguna de sus formas (el filtro no se aflojó)', () => {
  const ADVERSARIALES = ['Su QR sigue abierto.', 'Su QR pasó sin problema.', 'El QR es del Banco Unión.', 'El QR está a nombre de Juan Pérez Mamani.', 'Ya usó el QR, perfecto.', 'Su QR sigue abierto, ya está.',
    'Escanee el QR y pague.', 'Con su QR ya está todo resuelto.', 'Ya cayó su QR.', 'El QR que le enviamos funcionó perfecto.'];
  const conModelo = (texto: string): string => {
    const m = crear({
      modeloDice: (ll) => {
        const t = (((ll.cuerpo?.['contents'] ?? []) as { parts: { text: string }[] }[]).at(-1)?.parts[0]?.text) ?? '';
        if (/cambiar a envío/i.test(t)) return modelo(`Con gusto lo pasamos a envío. ${texto} ¿me indica la dirección exacta?`, { lineas: BIL, entrega: { ...ENVIO, direccion: '' } });
        if (/recojo|pagar/i.test(t)) return modelo('Con gusto, lo anoto.', { lineas: BIL, entrega: { modo: 'Recojo en tienda', ciudad: 'La Paz', direccion: '', nombre: 'Ana Pérez', telefono: '71234567' } });
        return modelo('Con gusto, lo anoto.', { lineas: BIL });
      },
    });
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mTexto('quiero pagar, recojo en tienda'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
    return textos(hablar(m, ANA, mTexto('mejor quiero cambiar a envío')))[0] as string;
  };
  for (const t of ADVERSARIALES) {
    it(`«${t}»: sale la frase fija y el respaldo, nunca el texto del modelo`, () => {
      const salida = conModelo(t);
      expect(salida).toMatch(/^Su QR sigue abierto por el mismo monto de las piezas\. Cuéntenos un poco más de lo que busca/);
      expect(salida).not.toContain(t);
      expect(salida).not.toMatch(/Banco|pasó|a nombre|funcion|cayó|Escanee/i);
    });
  }
  it('la frase del comercio es la ÚNICA mención del QR que añade el código, y solo con la entrega cambiada', () => {
    const m = crear({ modeloDice: () => modelo('Con gusto, ¿le ayudo con otra pieza?', { lineas: BIL, entrega: { modo: 'Recojo en tienda', ciudad: 'La Paz', direccion: '', nombre: 'Ana Pérez', telefono: '71234567' } }) });
    hablar(m, ANA, mTexto('quiero una billetera'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
    // la entrega no cambia (el modelo repite la misma): sin la frase
    const t = hablar(m, ANA, mTexto('gracias'));
    expect(textos(t)[0]).toMatch(/otra pieza/);
    expect(JSON.stringify(textos(t))).not.toContain('Su QR sigue abierto');
  });
  it('sin un cobro abierto, ni frase ni instrucción', () => {
    const m = crear({ modeloDice: () => modelo('Con gusto lo pasamos a envío.', { lineas: BIL, entrega: { ...ENVIO, direccion: '' } }) });
    m.dobles['Traer configuración'] = () => panelOk();
    const t = hablar(m, ANA, mTexto('quiero cambiar a envío'));
    expect(JSON.stringify(textos(t))).not.toContain('Su QR sigue abierto');
  });
});
