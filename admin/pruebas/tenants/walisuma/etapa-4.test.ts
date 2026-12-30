/**
 * ETAPA 4 de la migración de Walisuma (02/12/2026): «Texto y seguridad». Piezas 2, 3, 4 y 10 del plan: negación implícita de ser una IA y pregunta por la identidad, enmascarado de números, filtro de la redacción
 * del modelo (con sus opciones por dato) y texto de la derivación pasan a las piezas comunes de core; lo propio de Walisuma queda como datos.
 *
 * Meta cerrada (la del PR):
 *   1. el comparador de paridad en 0, salvo UN cambio de conducta declarado (el hallazgo del 01/12: guion `qr-abierto-pide-envio`, en `paridad.test.ts`);
 *   2. `niega-ia`, `ux-identidad`, `ux-baja` y `ux-derivacion` en verde (suites de core);
 *   3. el NIT etiquetado no llega al reporte entrante: aquí, con la prueba negando;
 *   4. 0 mensajes por conversación agregados o quitados;
 *   5. el filtro común no cambia (sha256 fijada): los JSON de los demás clientes, idénticos.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { Flujo, J } from '../../lib/flujo';
import { leerFuentes, RAIZ_REPO } from '../../core/fuente-vm';
import { configBaseDeLosDatos } from './datos-del-comercio';
import { ANA, CARPETA, ENVIO, PRODUCCION, crear, hablar, modelo, mTexto, panelConQr, textos } from './mundo';
import { GUIONES, conLosDatosDeHoy, correrGuion } from './paridad';

const R = (ruta: string): string => join(RAIZ_REPO, ruta);
const clonar = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const DATOS = JSON.parse(readFileSync(R('admin/scripts/datos/walisuma/config-base.json'), 'utf8')) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// ------------------------------------------------------------------------------------------------ cargar la librería con datos a medida
const LIBS_COMUNES = [
  'Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/venta-digital/diferencias.js', 'Flujos/src/modulos/venta-digital/avisos.js', 'Flujos/src/modulos/venta-digital/conversacion.js', 'Flujos/src/modulos/venta-digital/carrito.js',
  'Flujos/src/core/texto/niega-ia-normalizado.js', 'Flujos/src/core/texto/niega-ia-implicita.js', 'Flujos/src/core/texto/seguro.js', 'Flujos/src/core/texto/enmascarar.js', 'Flujos/src/core/conversacion/derivacion-texto.js', 'Flujos/src/core/texto/frase.js',
  'Flujos/src/modulos/pedidos/qr-del-pedido.js', 'Flujos/src/core/texto/filtro-redaccion.js', 'Flujos/src/core/texto/filtro-redaccion-opciones.js',
  'Flujos/src/modulos/pedidos/tiendas.js', 'Flujos/src/modulos/pedidos/entrega.js', 'Flujos/src/modulos/pedidos/envio.js', 'Flujos/src/modulos/pedidos/intencion-de-pedido.js', 'Flujos/src/modulos/pedidos/factura.js', 'Flujos/src/modulos/pedidos/comprobante-diferencias.js', 'Flujos/src/modulos/pedidos/pedido-de-venta.js', 'Flujos/src/modulos/pedidos/aviso-del-pedido.js', 'Flujos/src/modulos/pedidos/pedido-del-carrito.js', 'Flujos/src/modulos/cobros/panel-de-cobro-y-comprobante.js', 'Flujos/src/modulos/crm/prospecto-de-venta.js',
  'Flujos/src/core/sin-agente/ficha-venta.js', 'Flujos/src/modulos/venta-digital/ficha.js', 'Flujos/src/modulos/venta-digital/motor.js',
  'Flujos/src/modulos/venta-digital/voz-del-guion.js', 'Flujos/src/modulos/venta-digital/texto-de-venta.js', 'Flujos/src/modulos/venta-digital/piezas-de-venta.js',
];
// Desde la Etapa 7a (03/12/2026) los nombres `wl*` ya no existen: la prueba conserva sus llaves de siempre y las apunta al nombre de hoy.
const NOMBRE_DE_HOY: Record<string, string> = {
  wlRedaccion: 'vdRedaccion', wlSeguro: 'vdSeguro', wlNiegaConNombre: 'vdNiegaConNombre', wlPideIdentidad: '(t) => ctPideIdentidad(t, fvNorm)', wlTextoDerivacion: 'vdTextoDerivacion', wlTextoComprobante: 'VD_COMPROBANTE.textoComprobante',
  wlEnmascarar: 'vdEnmascarar', wlDecodificarEntidades: 'cmDecodificarEntidades', wlOpciones: 'vdOpciones', wlFrase: 'vdFrase', wlEsRiesgo: 'ctSinRiesgo', wlNorm: 'fvNorm', WL_PERMISO_CONFIRMADO: 'VD_PERMISO_CONFIRMADO', wlTextoFijo: 'vdTextoFijo',
};
/** Los datos del comercio tal como los escribe el armado, con las modificaciones de la prueba (cada clave, como texto JSON). */
function baseCon(cambio: (d: Record<string, any>) => void): Record<string, string> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const d = clonar(DATOS); cambio(d);
  return Object.fromEntries(Object.entries(d).map(([c, v]) => [c, JSON.stringify(v)]));
}
function cargar<T = Record<string, any>>(nombres: string[], base: Record<string, string> = configBaseDeLosDatos()): T { // eslint-disable-line @typescript-eslint/no-explicit-any
  const preludio = "function cnPrimero(nombre) { return nombre === 'Config base' ? __CONFIG_BASE__ : null; }";
  const contexto = Object.assign(Object.create(null) as Record<string, unknown>, { __CONFIG_BASE__: base });
  return vm.runInNewContext(`${preludio}\n${leerFuentes(LIBS_COMUNES.map(R))}\n({ ${nombres.map((n) => `${n}: ${NOMBRE_DE_HOY[n] ?? n}`).join(', ')} });`, contexto) as T;
}
const L = cargar(['wlRedaccion', 'wlSeguro', 'wlNiegaConNombre', 'wlPideIdentidad', 'wlTextoDerivacion', 'wlTextoComprobante', 'wlEnmascarar', 'wlDecodificarEntidades', 'wlOpciones', 'wlFrase', 'wlEsRiesgo', 'wlNorm', 'WL_PERMISO_CONFIRMADO', 'CB_PROHIBIDAS', 'cbCanon', 'NIEGA_IA_NORMALIZADO', 'wlTextoFijo']);

const VENDIBLES = [{ precioCentavos: 45000 }, { precioCentavos: 48000 }];
const NOMBRA_EL_QR = 'Con gusto lo pasamos a envío. Su QR sigue abierto por el mismo monto. ¿me indica la dirección exacta?';

// ------------------------------------------------------------------------------------------------ 1. lo que subió a core ya no está en `src/`
describe('lo que subió a core ya no está en `Flujos/clientes/walisuma/src`', () => {
  const SRC = ['texto-de-venta.js', 'piezas-de-venta.js'].map((f) => readFileSync(join(CARPETA, '../../src/modulos/venta-digital', f), 'utf8').replace(/^\s*\/\/.*$/gm, '')).join('\n');
  it('NEGADO: ni la expresión de negación implícita, ni los filtros, ni el enmascarado, ni la armadura de la derivación se definen aquí', () => {
    for (const f of ['WL_NIEGA_IA_EXTRA', 'WL_ENVI', 'WL_NOMBRE_ENVIO', 'WL_ENVIO_GRATIS', 'WL_PROHIBIDOS_ENVIO', 'WL_PROMESAS_USTED', 'WL_ENTIDADES', 'wlCentavos', 'wlMontosValidos', 'wlLimitarEmojis', 'wlPideIdentidadOracion']) {
      expect(SRC, f).not.toMatch(new RegExp(`(?:const|function|let) ${f}\\b`));
    }
    expect(SRC).toMatch(/ctEnmascarar\(texto, conservarCelular, vdPrefijoDelCodigo\(\)\.toLowerCase\(\)\)/);
    expect(SRC).toMatch(/cmRedaccionConOpciones\(crudo, base,/);
    expect(SRC).toMatch(/cvTextoDerivacion\(motivo, salio, descripcion,/);
    expect(SRC).toMatch(/ctSeguro\(texto,/);
    expect(readFileSync(join(CARPETA, '../../src/modulos/venta-digital/nodos/decidir-turno.js'), 'utf8')).toMatch(/ctPideIdentidad\(texto, fvNorm\)/);
    expect(SRC).toMatch(/ctNiegaConNombre\(texto, vdDato\('palabrasNoNombre'\)\)/);
  });
  it('las piezas comunes están en `librerias` y en el `filtro`; el JSON de producción y el de prueba las llevan completas', () => {
    const fuente = readFileSync(join(CARPETA, 'construir.mjs'), 'utf8');
    for (const p of ['core/texto/niega-ia-implicita.js', 'core/texto/seguro.js', 'core/texto/enmascarar.js', 'core/conversacion/derivacion-texto.js']) expect(fuente, p).toContain(`'../../src/${p}'`);
    expect(fuente).toMatch(/filtro: \['\.\.\/\.\.\/src\/core\/texto\/filtro-redaccion\.js', '\.\.\/\.\.\/src\/core\/texto\/filtro-redaccion-opciones\.js'\]/);
    expect(fuente).toMatch(/enmascarado: \{ archivo: '\.\.\/\.\.\/src\/core\/texto\/enmascarar\.js', constante: 'ctEnmascarar'/);
    const armar = PRODUCCION.nodes.find((n) => n.name === 'Armar mensajes')!;
    const codigo = String((armar.parameters as J)['jsCode']);
    for (const marca of ['function ctNiegaConNombre(', 'function ctSeguro(', 'const ctEnmascarar = (', 'function cvTextoDerivacion(', 'function cmRedaccionConOpciones(']) expect(codigo, marca).toContain(marca);
  });
  // 19/12/2026: huella nueva solo por el plegado de confusables en `cmNorm` (core/texto/plegado.js, prohibición 3); antes 830db639….
  // Huella renovada en la ronda 2 del PR #1395 (21/12/2026): el filtro común suma las promesas en tercera persona y de contacto, con su prueba en pruebas/core/texto-filtro-redaccion*.test.ts; los flujos de los demás clientes se rearmaron en el mismo PR.
  it('la pieza base del filtro NO cambió (sha256 fijada): ningún otro flujo cambia de bytes por esta etapa', () => {
    expect(createHash('sha256').update(readFileSync(R('Flujos/src/core/texto/filtro-redaccion.js'))).digest('hex')).toBe('997c8fe4-78645482-0d45c91a-99065c82-89be9220-bf23b02c-8c553a92-20b048d5'.replace(/-/g, ''));
  });
});

// ------------------------------------------------------------------------------------------------ 2. los datos de las opciones son estrictos
describe('`opcionesComunes.filtroDeRedaccion`: cada opción declarada, verdadera o falsa; nunca vuelve en silencio a la conducta común', () => {
  const opciones = (base: Record<string, string>): unknown => cargar<{ wlOpciones: (p: string) => unknown }>(['wlOpciones'], base).wlOpciones('filtroDeRedaccion');
  it('con los datos de Walisuma: las seis opciones, todas verdaderas', () => {
    expect(opciones(configBaseDeLosDatos())).toEqual({ montosDelCatalogo: true, unaExclamacion: true, sinCostoDeEnvio: true, promesasEnUsted: true, unEmoji: true, cobroAbierto: true });
  });
  it('NEGADO: `cobroAbierto` encendida, el texto del modelo que habla del cobro o da algo por acreditado cae; el de venta sin cobro sale; apagada, no cae por esta opción', () => {
    const red = (d: Record<string, string>, t: string): string => cargar<{ wlRedaccion: (t: string, c: string, v: unknown[]) => string }>(['wlRedaccion'], d).wlRedaccion(t, 'quiero un chal', VENDIBLES);
    const encendida = configBaseDeLosDatos();
    for (const t of ['Ya recibimos su pago.', 'Puede pagar con el QR por el monto de Bs 450.']) expect(red(encendida, t), t).toBe('');
    expect(red(encendida, 'Sí, es nuestro chal. ¿Cuántas unidades desea?')).not.toBe('');
    const apagada = baseCon((d) => { d['opcionesComunes'].filtroDeRedaccion.cobroAbierto = false; });
    expect(red(apagada, 'Sí, es nuestro chal. ¿Cuántas unidades desea?')).not.toBe('');
  });
  it('NEGADO: una opción que falta, que no es verdadera o falsa o que no existe lanza un error', () => {
    expect(() => opciones(baseCon((d) => { delete d['opcionesComunes'].filtroDeRedaccion.unEmoji; }))).toThrow(/unEmoji/);
    expect(() => opciones(baseCon((d) => { d['opcionesComunes'].filtroDeRedaccion.nombrarElQr = true; }))).toThrow(/nombrarElQr/); // la perilla del QR NO existe
    expect(() => opciones(baseCon((d) => { d['opcionesComunes'].filtroDeRedaccion.unEmoji = 'si'; }))).toThrow(/unEmoji/);
    expect(() => opciones(baseCon((d) => { d['opcionesComunes'].filtroDeRedaccion.otraCosa = true; }))).toThrow(/otraCosa/);
    expect(() => opciones(baseCon((d) => { delete d['opcionesComunes'].filtroDeRedaccion; }))).toThrow(/filtroDeRedaccion/);
  });
  it('NEGADO: `wlRedaccion` con las opciones rotas lanza el error (no sale un texto sin revisar)', () => {
    const rota = cargar<{ wlRedaccion: (t: string, c: string, v: unknown[]) => string }>(['wlRedaccion'], baseCon((d) => { delete d['opcionesComunes'].filtroDeRedaccion.sinCostoDeEnvio; }));
    expect(() => rota.wlRedaccion('Con gusto le ayudamos.', 'hola', VENDIBLES)).toThrow(/sinCostoDeEnvio/);
  });
});

// ------------------------------------------------------------------------------------------------ 3. el hallazgo del 01/12 queda como defecto que ya existía
describe('hallazgo del 01/12/2026: el filtro NO se afloja para «QR» (la corrección es el PR del QR: el modelo no lo nombra y el código antepone la frase; ver `qr-cobro-abierto.test.ts`)', () => {
  const redaccion = (t: string): string => L['wlRedaccion'](t, 'quiero cambiar a envío', VENDIBLES);
  it('DIAGNÓSTICO: lo rechaza la regla de datos de pago del filtro común (motivo `datos_de_pago`) por la palabra «QR»', () => {
    const f = cargar<{ cmMotivoDeRechazo: (t: string, o: unknown) => string }>(['cmMotivoDeRechazo']);
    const base = { maximo: 700, permitirMontos: true, sinDatosDePago: true, sinAfirmarCompra: true, sinPromesasDeAviso: true, avisoRespaldado: false, maxOraciones: 4 };
    expect(f.cmMotivoDeRechazo(NOMBRA_EL_QR, base)).toBe('datos_de_pago');
  });
  it('la perilla `nombrarElQr` NO existe: ni en el complemento, ni en el envoltorio, ni en los datos', () => {
    for (const f of ['Flujos/src/core/texto/filtro-redaccion-opciones.js', 'Flujos/src/modulos/venta-digital/texto-de-venta.js', 'Flujos/src/modulos/venta-digital/piezas-de-venta.js']) expect(readFileSync(R(f), 'utf8').replace(/^\s*\/\/.*$/gm, ''), f).not.toMatch(/nombrarElQr/);
    expect(JSON.stringify(DATOS)).not.toContain('nombrarElQr');
  });
  it('NEGADO: todo texto que nombra el QR sigue cayendo (como en main): el hallazgo, las frases de las tres rondas de seguridad y sus encadenamientos', () => {
    for (const t of [NOMBRA_EL_QR, 'Su QR sigue abierto.', 'Su QR pasó sin problema.', 'Con el QR ya quedó todo.', 'Ya usó el QR, perfecto.', 'Su compra con QR está completa.', 'El QR es del Banco Unión.', 'El QR está a nombre de Juan Pérez Mamani.',
      'El QR que le enviamos pasó sin problema.', 'El mismo QR ya funcionó.', 'Su QR sigue abierto, ya está.', 'Ya pagó con el QR, perfecto.', 'Con su QR ya está todo resuelto.', 'Escanee el mismo QR.', 'Use el QR que le enviamos.',
      'Su QR sigue abierto, escanéelo con la app de su banco.', 'Escanee el QR y pague.', 'Ya cayó su QR.']) expect(redaccion(t), t).toBe('');
  });
  it('de punta a punta (el flujo de verdad): si el modelo igual nombra el QR, el texto sale rechazado: el respaldo, ahora con la frase fija del código delante', () => {
    const m = crear({
      modeloDice: (ll) => {
        const t = (((ll.cuerpo?.['contents'] ?? []) as { parts: { text: string }[] }[]).at(-1)?.parts[0]?.text) ?? '';
        if (/cambiar a envío/i.test(t)) return modelo(NOMBRA_EL_QR, { lineas: [{ id: 'billetera-cuero', cantidad: 1 }], entrega: { ...ENVIO, direccion: '' } });
        if (/recojo|pagar/i.test(t)) return modelo('Con gusto, lo anoto.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }], entrega: { modo: 'Recojo en tienda', ciudad: 'La Paz', direccion: '', nombre: 'Ana Pérez', telefono: '71234567' } });
        return modelo('Con gusto, lo anoto.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] });
      },
    });
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mTexto('quiero pagar, recojo en tienda'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
    for (const frase of ['mejor quiero cambiar a envío', 'quiero cambiar a envío, por favor']) {
      const t = hablar(m, ANA, mTexto(frase));
      expect(textos(t)).toHaveLength(1);
      expect(textos(t)[0], frase).toMatch(/^Su QR sigue abierto por el mismo monto de las piezas\. Cuéntenos un poco más de lo que busca/);
    }
  });
});

// ------------------------------------------------------------------------------------------------ 4. el NIT etiquetado no llega al reporte entrante
describe('el NIT etiquetado no llega al reporte entrante (prueba negando)', () => {
  const reporte = (t: { registro: { nodo: string; cuerpo?: J | null }[] }): string => String(t.registro.find((r) => r.nodo === 'Reportar mensaje (entrante)')?.cuerpo?.['texto'] ?? '');
  const FRASES = ['Razón social: Mariana Quiroga, NIT: 482910301', 'NIT 4455667', 'mi CI es 1234567', 'cédula 12 345 678', 'factura a nombre de Ana, NIT 1020 3040 5'];
  it('el flujo de verdad: ningún NIT etiquetado llega al reporte, y el código de pedido sí queda legible', () => {
    for (const f of FRASES) {
      const r = reporte(hablar(crear(), ANA, mTexto(f)));
      expect(r, f).not.toMatch(/\d{5}/);
      expect(r, f).toContain('[nº]');
    }
    expect(reporte(hablar(crear(), ANA, mTexto('mi pedido WAL-261005-001, NIT 4455667')))).toBe('mi pedido WAL-261005-001, NIT [nº]');
  });
  it('NEGADO (la prueba tiene dientes): con la flecha del enmascarado quitada del cuerpo del reporte, el NIT SÍ llega', () => {
    const roto: Flujo = clonar(PRODUCCION);
    const nodo = roto.nodes.find((n) => n.name === 'Reportar mensaje (entrante)') as unknown as { parameters: J };
    const cuerpo = String(nodo.parameters['jsonBody']);
    const llamada = /texto: \(\(texto, conservarCelular[\s\S]*?\n\}\)\(t\.textoReporte, true, 'wal'\)/.exec(cuerpo);
    expect(llamada, 'el cuerpo trae la flecha de core y su llamada con el prefijo').not.toBeNull();
    nodo.parameters['jsonBody'] = cuerpo.replace((llamada as RegExpExecArray)[0], 'texto: t.textoReporte');
    expect(reporte(hablar(crear({ flujo: roto }), ANA, mTexto('NIT 4455667')))).toContain('4455667');
    expect(reporte(hablar(crear(), ANA, mTexto('NIT 4455667')))).not.toContain('4455667');
  });
  it('NEGADO: sin el prefijo `wal` en la llamada, el código de pedido ya no se aparta (se enmascara también)', () => {
    const sinPrefijo: Flujo = clonar(PRODUCCION);
    const nodo = sinPrefijo.nodes.find((n) => n.name === 'Reportar mensaje (entrante)') as unknown as { parameters: J };
    nodo.parameters['jsonBody'] = String(nodo.parameters['jsonBody']).replace("(t.textoReporte, true, 'wal')", '(t.textoReporte, true)');
    const r = reporte(hablar(crear({ flujo: sinPrefijo }), ANA, mTexto('mi pedido WAL-261005-001, NIT 4455667')));
    expect(r).toContain('[nº]');
    expect(r).not.toContain('261005');
  });
  it('lo mismo antes del modelo: el NIT no llega crudo a Gemini', () => {
    let cuerpo = '';
    const m = crear({ modeloDice: (ll) => { cuerpo = JSON.stringify(ll.cuerpo); return modelo('Con gusto.'); } });
    hablar(m, ANA, mTexto('Mariana Quiroga, NIT 482910301'));
    expect(cuerpo).not.toContain('482910301');
    expect(L['wlEnmascarar']('NIT 482910301 y mi cel 71234567', true)).toBe('NIT [nº] y mi cel [nº]');
    expect(L['wlEnmascarar']('mi cel 71234567', true)).toBe('mi cel 71234567');
    expect(L['wlEnmascarar']('NIT 482910301 WAL-261005-001', false)).toBe('NIT [nº] WAL-261005-001');
  });
});

// ------------------------------------------------------------------------------------------------ 5. las frases del comercio frente a las redes de seguridad
describe('los datos: ninguna frase del comercio, con cualquier valor en sus huecos, niega ser una IA ni afirma un pago', () => {
  const FRASES = DATOS['frases'] as Record<string, string>;
  const MARCADOR = /\{[A-Z][A-Z0-9_]*\}/g;
  /** Lo que el código mete en un hueco: nada (la palabra se vuelve a juntar), un monto, un código de pedido, un texto cualquiera. */
  const RELLENOS = ['', 'Bs 450', 'WAL-261005-001', 'la pieza', ' '];
  /** Frases que, por diseño, contienen una palabra de la red y solo salen por la excepción acotada de `wlSeguro`. */
  const EXCEPCIONES = new Set(['pedidoConfirmado']);
  const rellenar = (p: string, v: string): string => p.replace(MARCADOR, v);
  const problemas = (frases: Record<string, string>): string[] => {
    const malas: string[] = [];
    for (const [clave, p] of Object.entries(frases)) {
      if (EXCEPCIONES.has(clave)) continue;
      for (const v of RELLENOS) {
        const t = rellenar(p, v);
        if (L['CB_PROHIBIDAS'].test(L['cbCanon'](t))) malas.push(`${clave} con «${v}»: afirma un pago o un hecho prohibido`);
        if (L['NIEGA_IA_NORMALIZADO'].test(L['wlNorm'](t))) malas.push(`${clave} con «${v}»: niega ser una IA`);
      }
    }
    return malas;
  };
  it('control: hay más de 60 frases y casi todas tienen algún hueco', () => {
    expect(Object.keys(FRASES).length).toBeGreaterThanOrEqual(60);
    expect(Object.values(FRASES).filter((p) => MARCADOR.test(p)).length).toBeGreaterThan(20);
  });
  it('cada frase, con cada relleno, pasa las dos redes (la excepción declarada es solo «Pedido confirmado»)', () => {
    expect(problemas(FRASES)).toEqual([]);
    for (const e of EXCEPCIONES) expect(FRASES[e], e).toBeDefined();
  });
  it('NEGADO: «Pago acredi{TOTAL}tado.» se delata cuando el hueco queda vacío (la palabra prohibida se vuelve a juntar) y una frase que niega ser una IA, también', () => {
    expect(problemas({ ...FRASES, inventada: 'Pago acredi{TOTAL}tado.' })).toEqual([expect.stringMatching(/^inventada con «»: afirma un pago/)]);
    expect(problemas({ ...FRASES, inventada: 'Su pago fue verifi{X}cado por el banco.' })).toEqual([expect.stringMatching(/^inventada con «»/)]);
    expect(problemas({ ...FRASES, inventada: 'No soy un bot, {NOMBRE}.' }).join('\n')).toMatch(/niega ser una IA/);
    expect(problemas({ ...FRASES, inventada: 'Recibimos tu pago de {TOTAL}.' }).join('\n')).toMatch(/afirma un pago/);
  });
  it('los textos fijos de usted: ninguno niega ser una IA ni afirma un pago', () => {
    const T = DATOS['textos'] as Record<string, string>;
    const malos = Object.entries(T).filter(([c, t]) => !['saludoMinimo'].includes(c) && (L['CB_PROHIBIDAS'].test(L['cbCanon'](t)) || L['NIEGA_IA_NORMALIZADO'].test(L['wlNorm'](t)))).map(([c]) => c);
    expect(malos).toEqual([]);
  });
});

// ------------------------------------------------------------------------------------------------ 6. `ctFrase` en lugar de «undefined»
describe('un valor que falta lanza un error: nunca «undefined» ni un hueco hacia el cliente', () => {
  it('`wlFrase` sin el valor de un marcador, con uno de más o con un valor que no es texto ni número lanza (`ctFrase` de core)', () => {
    expect(() => L['wlFrase']('comprobanteCoincideConTotal', {})).toThrow(/falta el valor de \{TOTAL\}/);
    expect(() => L['wlFrase']('pedidoConfirmado', { CODIGO: undefined })).toThrow(/CODIGO/);
    expect(() => L['wlFrase']('pedidoConfirmado', { CODIGO: ' WAL-261005-001', SOBRA: 'x' })).toThrow(/sobra/);
    expect(() => L['wlFrase']('pedidoConfirmado', { CODIGO: null })).toThrow(/CODIGO/);
  });
  it('los textos de derivación y de comprobante, en todos los estados y con datos ausentes, nunca dicen «undefined», «null» ni dejan un hueco', () => {
    const MOTIVOS = Object.keys(DATOS['derivacionIntros']).concat(['motivo_que_no_existe']);
    for (const m of MOTIVOS) for (const s of [true, false, 'repetido', undefined, null]) for (const d of [undefined, '', 'una bufanda roja']) {
      expect(L['wlTextoDerivacion'](m, s, d), `${m} ${String(s)}`).not.toMatch(/undefined|null|\{[A-Z_]+\}/);
    }
    for (const r of ['cuadra', 'reintentar', 'ilegible', 'ya_cotejado', 'sin_cotejo', 'otro']) for (const s of [true, false, undefined]) for (const dif of [undefined, null, '', 'el monto', ['el monto', 'la cuenta']]) for (const total of [undefined, '', 'Bs 450']) {
      expect(L['wlTextoComprobante'](r, dif, total, s, undefined), `${r} ${String(s)}`).not.toMatch(/undefined|null|\{[A-Z_]+\}/);
      expect(L['wlTextoComprobante'](r, dif, total, s, { codigo: 'WAL-261005-001', fueraDeHorario: true }), `${r} ${String(s)}`).not.toMatch(/undefined|null|\{[A-Z_]+\}/);
    }
  });
  it('NEGADO: una intro vacía o ausente lanza (no sale un texto sin la intro)', () => {
    const rota = cargar<{ wlTextoDerivacion: (m: string, s: unknown) => string }>(['wlTextoDerivacion'], baseCon((d) => { d['derivacionIntros'].modelo_caido = '   '; }));
    expect(() => rota.wlTextoDerivacion('modelo_caido', true)).toThrow(/modelo_caido/);
    const sinFrase = cargar<{ wlTextoDerivacion: (m: string, s: unknown) => string }>(['wlTextoDerivacion'], baseCon((d) => { delete d['frases'].derivacionNoSalio; }));
    expect(() => sinFrase.wlTextoDerivacion('modelo_caido', false)).toThrow(/derivacionNoSalio/);
  });
});

// ------------------------------------------------------------------------------------------------ 7. `ctComoExpresion` con una plantilla mal formada dentro de `wlSeguro`
describe('`wlSeguro` con la plantilla de «Pedido confirmado» mal formada: lanza el error y NUNCA da permiso a ciegas', () => {
  const CON_CODIGO = 'Pedido confirmado WAL-261005-001. Su comprobante llegó y los datos coinciden.';
  const seguro = (cambio: (f: Record<string, string>) => void): { wlSeguro: (t: string, p?: unknown) => string; WL_PERMISO_CONFIRMADO: unknown } => cargar(['wlSeguro', 'WL_PERMISO_CONFIRMADO'], baseCon((d) => cambio(d['frases'])));
  it('control: con la plantilla de hoy, el permiso deja pasar la frase exacta y solo con el permiso', () => {
    const s = seguro(() => undefined);
    expect(s.wlSeguro(CON_CODIGO, s.WL_PERMISO_CONFIRMADO)).toBe(CON_CODIGO);
    expect(s.wlSeguro(CON_CODIGO)).toBe(DATOS['textos'].saludoMinimo); // sin el permiso, «confirmad» lo rechaza la red de pagos
  });
  it('NEGADO: sin `{CODIGO}`, con otro marcador, con uno repetido o vacía lanza un error al usar el permiso', () => {
    for (const mala of ['Pedido confirmado.', 'Pedido confirmado{CODIGO}{OTRO}.', 'Pedido confirmado{CODIGO} {CODIGO}.', 'Pedido confirmado{OTRO}.', '   ']) {
      const s = seguro((f) => { f['pedidoConfirmado'] = mala; });
      expect(() => s.wlSeguro(CON_CODIGO, s.WL_PERMISO_CONFIRMADO), mala).toThrow();
    }
  });
  it('NEGADO: con una plantilla distinta de la de hoy (lista cerrada) no hay permiso y decide la red completa', () => {
    const s = seguro((f) => { f['pedidoConfirmado'] = 'Su pedido está confirmado{CODIGO}.'; });
    expect(s.wlSeguro('Su pedido está confirmado WAL-261005-001. Gracias.', s.WL_PERMISO_CONFIRMADO)).toBe(DATOS['textos'].saludoMinimo);
  });
  it('un texto sin permiso no lee la plantilla (un dato roto no frena los demás textos)', () => {
    const s = seguro((f) => { f['pedidoConfirmado'] = '{CODIGO}{CODIGO}'; });
    expect(s.wlSeguro('Con gusto le ayudamos.')).toBe('Con gusto le ayudamos.');
  });
});

// ------------------------------------------------------------------------------------------------ 8. identidad y negación implícita, ya con los datos de Walisuma
describe('identidad y negación implícita con los datos de Walisuma', () => {
  it('«wlSeguro» cambia por el mínimo todo texto que se presenta con un nombre propio o dice que le atiende una persona; no toca al asistente ni a la encargada de la derivación', () => {
    const MIN = DATOS['textos'].saludoMinimo;
    for (const t of ['Soy Carla, de ventas.', 'Soy Lucía de Walisuma.', 'Le atiende un asesor.', 'Me llamo Carla.', 'Hola, le saluda Carla del equipo.', 'No soy un bot.', 'Soy una persona real.']) expect(L['wlSeguro'](t), t).toBe(MIN);
    for (const t of ['Soy el asistente de atención y ventas de Walisuma.', 'Esto lo atiende directamente nuestra encargada.', 'Le atiende Rosa en la tienda.', 'Soy un asistente virtual con inteligencia artificial.']) expect(L['wlSeguro'](t), t).toBe(t);
  });
  it('NEGADO: la palabra «walisuma» como marca la lee del dato: sin él, lanza (no usa una marca por omisión)', () => {
    const s = cargar<{ wlSeguro: (t: string) => string }>(['wlSeguro'], baseCon((d) => { delete d['marcaParaNegacion']; }));
    expect(() => s.wlSeguro('Soy Lucía de Walisuma.')).toThrow(/marcaParaNegacion/);
  });
  it('`wlPideIdentidad` es `ctPideIdentidad` con el normalizador del flujo', () => {
    for (const t of ['¿eres un bot?', '¿Es usted un robot?', '¿es una persona de La Paz quien teje?', '¿el envío es automático?']) expect(L['wlPideIdentidad'](t), t).toBe(t.includes('persona de La Paz') || t.includes('automático') ? false : true);
  });
  it('`wlEsRiesgo` sigue sin marcar nada', () => {
    expect(L['wlEsRiesgo']()).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------ 9. 0 mensajes por conversación
describe('0 mensajes por conversación agregados o quitados: la red de paridad cuenta los mensajes de cada guion', () => {
  it('en cada guion que ya existía, ANTES y AHORA mandan los mismos mensajes ', () => {
    const antes = conLosDatosDeHoy(JSON.parse(readFileSync(new URL('../../fixtures/walisuma.main-congelado-2026-11-29.json', import.meta.url), 'utf8')) as Flujo);
    for (const g of GUIONES.filter((x) => x.nombre === 'qr-abierto-pide-envio' || x.nombre === 'baja' || x.nombre === 'identidad')) {
      const a = correrGuion(antes, g); const b = correrGuion(PRODUCCION, g);
      expect(b.turnos.map((t) => t.mensajes.length), g.nombre).toEqual(a.turnos.map((t) => t.mensajes.length));
      expect(b.turnos.map((t) => t.avisos.length), g.nombre).toEqual(a.turnos.map((t) => t.avisos.length));
    }
  });
});
