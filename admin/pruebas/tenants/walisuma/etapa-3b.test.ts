/**
 * ETAPA 3b de la migración de Walisuma (01/12/2026): frases con marcadores. Meta cerrada: `docs/arquitectura/modulos/venta-digital.md`, sección «### 3», «3b», puntos 1 a 13.
 *
 * Aquí: el permiso de «Pedido confirmado» sale del dato y vuelve a pasar por la red de pagos (punto 4), cada frase armada con `wlFrase` da el MISMO texto que la función de ANTES (leída de la copia congelada, no escrita de nuevo
 * aquí), cada frase se alcanza en algún guion de la red de paridad, la prueba de motivos cubre las llamadas con motivo variable (punto 11) y `vdOpciones` rechaza claves que no conoce (punto 12).
 * Las pruebas de `wlFrase` y de los trozos literales están en `datos.test.ts`; las de `ctFrase`, en `pruebas/core/frase.test.ts`; los guiones nuevos, en `paridad.ts`. Mensajes por conversación: 0 agregados o quitados.
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { Flujo, J } from '../../lib/flujo';
import { RAIZ_REPO, leerFuentes } from '../../core/fuente-vm';
import { configBaseDeLosDatos } from './datos-del-comercio';
import { PRODUCCION, PRUEBA } from './mundo';
import { PRODUCCION_GEMINI } from './gemini-de-antes';
import { DIFERENCIAS_DECLARADAS, GUIONES, QR_SOLO_PIEZAS_DECLARADAS, comparar, conLosDatosDeHoy, correrTodos } from './paridad';

const CONGELADO = JSON.parse(readFileSync(new URL('../../fixtures/walisuma.main-congelado-2026-11-29.json', import.meta.url), 'utf8')) as Flujo;
const codigoDe = (f: Flujo, nodo: string): string => String((f.nodes.find((n) => n.name === nodo)!.parameters as J)['jsCode']);
/** Todo lo que «Armar mensajes» incluye ANTES de su propio código: las librerías comunes, `wl.js`, `wl-venta.js` y `_comun.js` (solo definiciones). */
const prefijo = (c: string): string => { const i = Math.max(c.indexOf('const c = wlContexto();'), c.indexOf('const c = vdContexto();')); expect(i, 'el nodo termina sus librerías en `const c = vdContexto();` (en la copia congelada, `wlContexto`)').toBeGreaterThan(0); return c.slice(0, i); };
const DATOS = (): Record<string, string> => configBaseDeLosDatos();
// `motor.js` (Etapa 6) es el motor del turno del módulo `venta-digital`: antes era parte de `lib/wl-venta.js`.
// Desde la Etapa 7a (03/12/2026) `texto-de-venta.js` y `piezas-de-venta.js` (antes `lib/wl.js` y `lib/wl-venta.js`) también son del módulo.
const DEL_MODULO = ['motor.js', 'texto-de-venta.js', 'piezas-de-venta.js'];
// Desde la Etapa 7b (05/12/2026) los tres nodos también viven en el módulo (`nodos/`).
const src = (f: string): string => readFileSync(DEL_MODULO.includes(f) ? `${RAIZ_REPO}/Flujos/src/modulos/venta-digital/${f}` : `${RAIZ_REPO}/Flujos/src/modulos/venta-digital/${f}`, 'utf8');
const sinComentarios = (c: string): string => c.split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '$1')).join('\n');

type Fn = (...a: unknown[]) => unknown;
const NOMBRES = ['wlTextoDerivacion', 'wlTextoComprobante', 'wlFraseEnvio', 'wlTextoPoliticaEnvio', 'wlTextoUbicacion', 'wlFaltaEntrega', 'wlFaltanDelCarrito', 'wlEntregaTexto', 'wlSeguro', 'WL_PERMISO_CONFIRMADO'];
/** Carga las librerías de un «Armar mensajes» (el del flujo dado) con «Config base» = `base`. Las de ANTES ignoran «Config base» (los datos eran constantes). */
// Los nombres de ANTES (copia congelada) y el de hoy: la prueba los compara con las llaves de siempre.
const NOMBRE_DE_HOY: Record<string, string> = { wlTextoDerivacion: 'vdTextoDerivacion', wlTextoComprobante: 'VD_COMPROBANTE.textoComprobante', wlFraseEnvio: 'VD_ENVIO.fraseEnvio', wlTextoPoliticaEnvio: 'VD_ENVIO.textoPoliticaEnvio', wlTextoUbicacion: 'VD_TIENDAS.textoUbicacion', wlFaltaEntrega: 'VD_ENTREGA.faltaEntrega', wlFaltanDelCarrito: 'VD_PEDIDO.faltanDelCarrito', wlEntregaTexto: 'VD_ENTREGA.entregaTexto', wlSeguro: 'vdSeguro', WL_PERMISO_CONFIRMADO: 'VD_PERMISO_CONFIRMADO' };
function cargar(f: Flujo, base: Record<string, string> | null = DATOS(), extras: string[] = []): Record<string, Fn> {
  const ctx = Object.assign(Object.create(null) as Record<string, unknown>, { __BASE__: base });
  const preludio = "const $ = (n) => (n === 'Config base' ? { isExecuted: true, first: () => ({ json: __BASE__ }) } : { isExecuted: false });";
  const entradas = NOMBRES.map((n) => (f === CONGELADO ? n : `${n}: ${NOMBRE_DE_HOY[n]}`));
  return vm.runInNewContext(`${preludio}\n${prefijo(codigoDe(f, 'Armar mensajes'))}\n({ ${[...entradas, ...extras].join(', ')} });`, ctx) as Record<string, Fn>;
}
const ANTES = cargar(CONGELADO);
const EXTRAS_AHORA = ['CB_PROHIBIDAS', 'cbCanon', 'vdPlantilla'];
const AHORA = cargar(PRODUCCION, DATOS(), EXTRAS_AHORA);
/**
 * Dos textos del comercio cambiaron A PROPÓSITO el 19/12/2026 (Walisuma, en positivo y con el horario del sábado): `frases.imagenSinCoincidencia` y `textos.fueraDeHorario`. La copia congelada trae los de antes como constantes.
 * La equivalencia se prueba con el código de AHORA leyendo los textos de ANTES (si el código cambiara algo más, se delataría); que los de hoy SON distintos y solo en esos dos puntos lo prueba el bloque «diferencias declaradas».
 * Un tercero cambió A PROPÓSITO el 22/12/2026 (orden de Andres del 22/12/2026 de terminar Walisuma (frase del costo de envío repetida); diferencias a confirmar con el botón de fusión del PR): `frases.qrSoloPiezas` pasa a «El QR es solo por las piezas.», porque en el resumen con envío a cotizar la intro de derivación `envio_a_cotizar` ya dice
 * «El costo del envío se lo indicará y cobrará nuestra encargada.» y la frase salía dos veces seguidas. Se trata igual que los dos de arriba.
 */
const TEXTO_DE_ANTES = {
  imagenSinCoincidencia: 'Recibimos su imagen (parece ser: {DESCRIPCION}), pero no la encontramos entre las piezas que tenemos disponibles.',
  fueraDeHorario: 'Nuestra encargada atiende de lunes a viernes de 10:00 a 19:00.',
  introImagenSinCoincidencia: 'Recibimos su imagen, pero no la encontramos entre las piezas que tenemos disponibles.',
  qrSoloPiezas: 'El QR es solo por las piezas; el costo del envío se lo indicará y cobrará nuestra encargada.',
};
function datosConLosTextosDeAntes(): Record<string, string> {
  const d = DATOS();
  const frases = JSON.parse(d['frases'] as string) as Record<string, string>; frases['imagenSinCoincidencia'] = TEXTO_DE_ANTES.imagenSinCoincidencia; frases['qrSoloPiezas'] = TEXTO_DE_ANTES.qrSoloPiezas;
  const textos = JSON.parse(d['textos'] as string) as Record<string, string>; textos['fueraDeHorario'] = TEXTO_DE_ANTES.fueraDeHorario;
  const intros = JSON.parse(d['derivacionIntros'] as string) as Record<string, string>; intros['imagen_sin_coincidencia'] = TEXTO_DE_ANTES.introImagenSinCoincidencia;
  return { ...d, frases: JSON.stringify(frases), textos: JSON.stringify(textos), derivacionIntros: JSON.stringify(intros) };
}
const AHORA_CON_LOS_TEXTOS_DE_ANTES = cargar(PRODUCCION, datosConLosTextosDeAntes(), EXTRAS_AHORA);

// ------------------------------------------------------------------------------------------------ equivalencia con ANTES (punto 2: el texto es exactamente el que armaba el código)
describe('cada frase armada con `wlFrase` da el MISMO texto que la función de ANTES (copia congelada), en un corpus', () => {
  // Los motivos que la copia congelada (29/11/2026) no conocía: `pieza_unica` (fotos de campaña, 03/12/2026) no tiene «antes» con qué compararse; su texto lo prueba `fotos-de-campana.test.ts`. Tampoco `envio_exterior` (tanda 2, P7, 19/12/2026): su texto lo prueba `tanda2-p7-eeuu.test.ts`.
  const intros = Object.keys(JSON.parse(DATOS()['derivacionIntros'] as string) as J).filter((m) => m !== 'pieza_unica' && m !== 'envio_exterior');
  const igual = (nombre: string, args: unknown[]): void => {
    expect(JSON.stringify(AHORA_CON_LOS_TEXTOS_DE_ANTES[nombre]!(...args)), `${nombre}(${JSON.stringify(args)})`).toBe(JSON.stringify(ANTES[nombre]!(...args)));
  };
  it('control: las dos cargas son distintas (ANTES trae los textos como constantes; AHORA los lee de «Config base»)', () => {
    expect(prefijo(codigoDe(CONGELADO, 'Armar mensajes'))).not.toContain('function vdFrase(');
    expect(prefijo(codigoDe(PRODUCCION, 'Armar mensajes'))).toContain('function vdFrase(');
    expect(prefijo(codigoDe(PRODUCCION, 'Armar mensajes'))).toContain('function ctFrase(');
  });
  it('diferencias declaradas (19/12/2026): con los datos de hoy, SOLO cambian la frase de la imagen sin coincidencia y el aviso de fuera de horario; con cualquier otro motivo o resultado, el texto es el de ANTES', () => {
    const hoy = (n: string, a: unknown[]): string => JSON.stringify(AHORA[n]!(...a));
    const antes = (n: string, a: unknown[]): string => JSON.stringify(ANTES[n]!(...a));
    // la imagen sin coincidencia: cambia, y el texto de hoy no trae la negación de antes ni la promesa de «le confirma»
    expect(hoy('wlTextoDerivacion', ['imagen_sin_coincidencia', true, 'un sillón de cuero'])).toContain('Gracias por su imagen (parece ser: un sillón de cuero). Nuestra encargada puede ayudarle a identificar esa pieza con precisión.');
    expect(hoy('wlTextoDerivacion', ['imagen_sin_coincidencia', true, 'un sillón de cuero'])).not.toMatch(/no la encontramos/);
    expect(hoy('wlTextoDerivacion', ['imagen_sin_coincidencia', true, 'un sillón de cuero'])).not.toBe(antes('wlTextoDerivacion', ['imagen_sin_coincidencia', true, 'un sillón de cuero']));
    // la intro sin descripción: cambia, en positivo
    expect(hoy('wlTextoDerivacion', ['imagen_sin_coincidencia', true, ''])).toContain('Gracias por su imagen. Nuestra encargada puede ayudarle a identificar esa pieza con precisión.');
    expect(hoy('wlTextoDerivacion', ['imagen_sin_coincidencia', true, ''])).not.toMatch(/no la encontramos/);
    expect(hoy('wlTextoDerivacion', ['imagen_sin_coincidencia', true, ''])).not.toBe(antes('wlTextoDerivacion', ['imagen_sin_coincidencia', true, '']));
    // el aviso de fuera de horario: cambia, con el sábado de cada tienda
    const fuera = ['cuadra', null, '', true, { codigo: 'WAL-261005-001', fueraDeHorario: true }];
    expect(hoy('wlTextoComprobante', fuera)).toContain('Nuestra encargada atiende de lunes a viernes de 10:00 a 19:00, y los sábados de 10:00 a 17:00 en La Paz y de 10:00 a 15:00 en Santa Cruz.');
    expect(hoy('wlTextoComprobante', fuera)).not.toBe(antes('wlTextoComprobante', fuera));
    // y lo demás NO cambia: un motivo distinto y un comprobante dentro de horario
    expect(hoy('wlTextoDerivacion', ['quiere_hablar', true, 'x'])).toBe(antes('wlTextoDerivacion', ['quiere_hablar', true, 'x']));
    expect(hoy('wlTextoComprobante', ['cuadra', null, '', true, { codigo: 'WAL-261005-001' }])).toBe(antes('wlTextoComprobante', ['cuadra', null, '', true, { codigo: 'WAL-261005-001' }]));
  });
  it('diferencias declaradas (22/12/2026, orden de Andres del 22/12/2026 de terminar Walisuma (frase del costo de envío repetida); diferencias a confirmar con el botón de fusión del PR): con envío a cotizar y QR, la frase del QR queda «El QR es solo por las piezas.» (el costo del envío lo dice una sola vez la intro de derivación); lo demás de `wlFraseEnvio`, igual que ANTES', () => {
    const hoy = (a: unknown[]): string => JSON.stringify(AHORA['wlFraseEnvio']!(...a));
    const antes = (a: unknown[]): string => JSON.stringify(ANTES['wlFraseEnvio']!(...a));
    const conQr = ['cotizar', 500, '', false, '', ''];
    expect(hoy(conQr)).toBe(JSON.stringify('El QR es solo por las piezas.'));
    expect(hoy(conQr)).not.toBe(antes(conQr));
    expect(antes(conQr)).toContain('el costo del envío se lo indicará y cobrará nuestra encargada');
    // y lo demás NO cambia: envío a cotizar sin QR, gratis y recojo
    for (const a of [['cotizar', 500, '', true, '', ''], ['gratis', 500, '', false, '', ''], ['gratis', 0, '', true, '', ''], ['recojo', 0, 'Calle Claudio Aliaga 1231', false, 'Lunes a sábado, 10:00 a 19:00', '']]) expect(hoy(a), JSON.stringify(a)).toBe(antes(a));
  });
  it('wlTextoDerivacion: cada motivo, cada resultado del aviso y descripciones con `$`, llaves y mucho texto', () => {
    let n = 0;
    for (const motivo of [...intros, 'no_existe', 'envio_a_cotizar', 'pedido_sin_cobro', 'factura_datos', 'imagen_sin_coincidencia']) {
      for (const salio of [true, false, 'repetido', undefined]) {
        for (const d of [undefined, '', 'un sillón de cuero', 'texto con $& y $1 y {NOMBRE} y {{X}}', 'x'.repeat(200), 42]) { igual('wlTextoDerivacion', [motivo, salio, d]); n++; }
      }
    }
    expect(n).toBeGreaterThan(300);
  });
  it('wlTextoComprobante: cuadra con y sin total y con y sin código, reintentar con una o varias diferencias, ilegible, ya cotejado y sin cotejo', () => {
    let n = 0;
    for (const r of ['cuadra', 'reintentar', 'ilegible', 'ya_cotejado', 'sin_cotejo', 'otro']) {
      for (const dif of [undefined, null, '', 'su comprobante dice Bs 1 y su pedido es Bs 2', ['una', 'otra'], ['una', 'otra', 'tercera'], ['sola'], []]) {
        for (const total of ['', 'Bs 450', 'Bs 1.234,50']) {
          for (const salio of [true, false, 'repetido']) {
            for (const op of [undefined, {}, { codigo: 'WAL-261005-001' }, { codigo: 'WAL-1' }, { codigo: 'WAL-261005-001', fueraDeHorario: true }, { fueraDeHorario: true }]) { igual('wlTextoComprobante', [r, dif, total, salio, op]); n++; }
          }
        }
      }
    }
    expect(n).toBeGreaterThan(1500);
  });
  it('wlFraseEnvio, wlTextoPoliticaEnvio y wlEntregaTexto', () => {
    for (const envio of ['gratis', 'cotizar', 'recojo']) for (const um of [0, 500]) for (const dir of ['', 'Calle Claudio Aliaga 1231']) for (const sinQr of [true, false]) for (const h of ['', 'Lunes a sábado, 10:00 a 19:00']) for (const e of ['', 'https://www.google.com/maps/search/?api=1&query=-16.54%2C-68.07', 'https://m.test/?a=$&b=$1']) igual('wlFraseEnvio', [envio, um, dir, sinQr, h, e]);
    for (const um of [0, 500, 1234]) igual('wlTextoPoliticaEnvio', [um]);
    for (const e of [{}, { ciudad: 'La Paz' }, { modo: 'Recojo en tienda' }, { ciudad: 'La Paz', modo: 'Envío en La Paz' }, null, undefined]) igual('wlEntregaTexto', [e]);
  });
  it('wlTextoUbicacion: cada ciudad, las dos, sin dato y con un mapa que no es válido', () => {
    const bases = [
      { tiendaLaPaz: 'Calle Claudio Aliaga 1231', tiendaSantaCruz: 'Av. Marcelo Terceros', tiendaLaPazCoordenadas: '-16.542254,-68.0799787', tiendaSantaCruzCoordenadas: '-17.7648323,-63.1992316' },
      { tiendaLaPaz: '', tiendaSantaCruz: '', tiendaLaPazCoordenadas: '-16.542254,-68.0799787', tiendaSantaCruzCoordenadas: '-17.7648323,-63.1992316' },
      { tiendaLaPaz: 'REEMPLAZAR_X', tiendaLaPazCoordenadas: '-91,0', tiendaSantaCruzCoordenadas: 'https://evil.example/x' },
      {},
    ];
    for (const b of bases) for (const t of ['¿dónde queda la tienda de La Paz?', 'santa cruz', 'la paz y santa cruz', '', 'dónde quedan']) for (const c of ['', 'La Paz', 'Santa Cruz']) igual('wlTextoUbicacion', [b, t, c]);
  });
  it('wlFaltaEntrega y wlFaltanDelCarrito: las siete frases de lo que falta, en cada combinación', () => {
    const entregas = [{}, { modo: 'Envío en La Paz' }, { modo: 'Recojo en tienda' }, { modo: 'Recojo en tienda', ciudad: 'La Paz' }, { modo: 'Recojo en tienda', ciudad: 'La Paz', nombre: 'Ana Pérez', telefono: '71234567' },
      { modo: 'Envío en La Paz', ciudad: 'La Paz', nombre: 'Ana Pérez', telefono: '71234567' }, { modo: 'Envío en La Paz', ciudad: 'La Paz', nombre: 'Ana Pérez', telefono: '71234567', direccion: 'Av. Arce 2345, Sopocachi' },
      { modo: 'Envío en La Paz', ciudad: 'La Paz', nombre: 'Ana', telefono: '123', direccion: 'Zona sur' }, { modo: 'Envío', direccion: 'Calle 5 s/n', dirCat: true }, { nombre: 'Ana Pérez' }];
    for (const e of entregas) { igual('wlFaltaEntrega', [e]); for (const car of [{ entrega: 'envio' }, { entrega: 'retiro' }, {}]) igual('wlFaltanDelCarrito', [e, car]); }
  });
});

// ------------------------------------------------------------------------------------------------ punto 4: el permiso de «Pedido confirmado»
describe('punto 4 · el permiso de «Pedido confirmado» sale de `frases.pedidoConfirmado` y vuelve a pasar por la red de pagos', () => {
  const conFrase = (plantilla: string, otras: Record<string, string> = {}): Record<string, Fn> => {
    const frases = { ...(JSON.parse(DATOS()['frases'] as string) as J), ...otras, pedidoConfirmado: plantilla };
    return cargar(PRODUCCION, { ...DATOS(), frases: JSON.stringify(frases) }, EXTRAS_AHORA);
  };
  const minimo = (JSON.parse(DATOS()['textos'] as string) as J)['saludoMinimo'] as string;
  /** La expresión que el permiso arma: la probamos por lo que deja pasar, y la fuente de `vdFraseConfirmado` con un contexto aparte. */
  const expresion = (plantilla?: string): RegExp | null => {
    const base = plantilla === undefined ? DATOS() : { ...DATOS(), frases: JSON.stringify({ ...(JSON.parse(DATOS()['frases'] as string) as J), pedidoConfirmado: plantilla }) };
    return vm.runInNewContext(`const $ = (n) => (n === 'Config base' ? { isExecuted: true, first: () => ({ json: __BASE__ }) } : { isExecuted: false });\n${prefijo(codigoDe(PRODUCCION, 'Armar mensajes'))}\nvdFraseConfirmado();`, Object.assign(Object.create(null) as Record<string, unknown>, { __BASE__: base })) as RegExp | null;
  };
  it('con el dato de hoy, la expresión es EXACTAMENTE la de antes (`WL_FRASE_CONFIRMADO`)', () => {
    const antes = /^Pedido confirmado(?: WAL-\d{6}-\d{3})?\./;
    const ahora = expresion();
    expect(ahora?.source).toBe(antes.source);
    expect(ahora?.flags).toBe(antes.flags);
    expect(codigoDe(CONGELADO, 'Armar mensajes')).toContain(`const WL_FRASE_CONFIRMADO = ${String(antes)};`); // y la de antes es esa, no otra
    expect(sinComentarios(src('texto-de-venta.js'))).not.toMatch(/\bWL_FRASE_CONFIRMADO\b/); // y ya no hay una constante aparte
  });
  it('wlSeguro con el permiso da lo mismo que antes en un corpus (con y sin permiso)', () => {
    const textos = ['Pedido confirmado. Su comprobante llegó y los datos coinciden con su pedido de Bs 450. Pasamos su pedido a nuestra encargada.', 'Pedido confirmado WAL-261005-001. Su comprobante llegó.', 'Pedido confirmado WAL-26100-001. Su comprobante llegó.',
      'Pedido confirmado', 'pedido confirmado. Gracias', 'Su Pedido confirmado. Gracias', 'Pedido confirmado. Su pago fue acreditado', 'Pedido confirmado WAL-261005-001. Recibimos tu pago', 'Pedido confirmado. Pedido confirmado.', 'Pedido verificado.',
      'Con gusto le ayudamos.', 'No soy una IA, soy una persona real.', 'Pedido confirmado. Soy Carla, del equipo de ventas.'];
    for (const t of textos) for (const permiso of [true, false]) {
      expect((AHORA['wlSeguro'] as Fn)(t, permiso ? AHORA['WL_PERMISO_CONFIRMADO'] : undefined), `${permiso ? 'con permiso' : 'sin permiso'}: ${t}`).toBe((ANTES['wlSeguro'] as Fn)(t, permiso ? ANTES['WL_PERMISO_CONFIRMADO'] : undefined));
    }
    // control: el permiso SÍ deja pasar la frase y sin permiso cae al saludo mínimo
    expect((AHORA['wlSeguro'] as Fn)('Pedido confirmado WAL-261005-001. Su comprobante llegó.', AHORA['WL_PERMISO_CONFIRMADO'])).toBe('Pedido confirmado WAL-261005-001. Su comprobante llegó.');
    expect((AHORA['wlSeguro'] as Fn)('Pedido confirmado WAL-261005-001. Su comprobante llegó.')).toBe(minimo);
  });
  it('el texto del comprobante lo arma la MISMA plantilla (con el código y sin él) y pasa por el permiso', () => {
    const t = AHORA['wlTextoComprobante'] as Fn; const s = AHORA['wlSeguro'] as Fn;
    const con = t('cuadra', '', 'Bs 450', true, { codigo: 'WAL-261005-001' }) as string;
    const sin = t('cuadra', '', 'Bs 450', true, {}) as string;
    expect(con).toMatch(/^Pedido confirmado WAL-261005-001\. Su comprobante llegó y los datos coinciden con su pedido de Bs 450\. Pasamos su pedido a nuestra encargada/);
    expect(sin).toMatch(/^Pedido confirmado\. Su comprobante llegó/);
    expect(s(con, AHORA['WL_PERMISO_CONFIRMADO'])).toBe(con);
    expect(s(sin, AHORA['WL_PERMISO_CONFIRMADO'])).toBe(sin);
  });
  it('NEGADO: un dato como «Pago acreditado{CODIGO}.» no da permiso: el texto cae al saludo mínimo (prohibición dura del cobro real)', () => {
    for (const plantilla of ['Pago acreditado{CODIGO}.', 'Pago verificado{CODIGO}.', 'Recibimos tu pago{CODIGO}.', 'Pago confirmado{CODIGO}.', 'Pedido confirmado{CODIGO}. Su pago fue recibido.', 'Pedido confirmado y pago acreditado{CODIGO}.']) {
      expect(expresion(plantilla), plantilla).toBeNull();
      const f = conFrase(plantilla);
      const texto = (f['wlTextoComprobante'] as Fn)('cuadra', '', 'Bs 450', true, { codigo: 'WAL-261005-001' }) as string;
      expect(texto.length, plantilla).toBeGreaterThan(20);
      expect((f['wlSeguro'] as Fn)(texto, f['WL_PERMISO_CONFIRMADO']), plantilla).toBe(minimo);
    }
    // LISTA CERRADA: solo la plantilla de hoy da permiso; una plantilla limpia pero distinta no (la red completa decide)
    expect(expresion('Pedido confirmado{CODIGO}. Gracias.')).toBeNull();
    expect(expresion('Su pedido está anotado{CODIGO}.')).toBeNull();
    expect(expresion('Pedido confirmado{CODIGO}.')?.source).toBe('^Pedido confirmado(?: WAL-\\d{6}-\\d{3})?\\.');
  });
  /** El permiso de ANTES (cd75ee66 / 58e3b4f2), reescrito aquí sobre las mismas piezas: prueba la plantilla con un espacio en lugar de {CODIGO} y solo prueba el resto tras la frase eximida. */
  const seguroAnterior = (lib: Record<string, Fn>, texto: string): string => {
    const cb = lib['CB_PROHIBIDAS'] as unknown as RegExp; const canon = lib['cbCanon'] as Fn;
    const plantilla = (lib['vdPlantilla'] as Fn)('pedidoConfirmado') as string;
    const partes = plantilla.split('{CODIGO}');
    const lit = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = cb.test(String(canon(partes.join(' ')).replace(/\bpedido confirmado\b/g, ' '))) ? null : new RegExp(`^${lit(partes[0] as string)}(?: WAL-\\d{6}-\\d{3})?${lit(partes[1] as string)}`);
    const frase = re ? re.exec(texto) : null;
    return cb.test(canon(frase ? texto.slice(frase[0].length) : texto) as string) ? 'MINIMO' : texto;
  };
  it('NEGADO (HIGH 1, seguridad): una plantilla PARTIDA por el marcador («Pago acredi{CODIGO}tado.») no da permiso, con y sin código; el código anterior la dejaba pasar', () => {
    for (const plantilla of ['Pago acredi{CODIGO}tado.', 'Pago verifi{CODIGO}cado.']) {
      expect(expresion(plantilla), plantilla).toBeNull();
      const f = conFrase(plantilla);
      for (const codigo of ['', 'WAL-261005-001']) {
        const texto = (f['wlTextoComprobante'] as Fn)('cuadra', '', 'Bs 450', true, codigo ? { codigo } : {}) as string;
        const salida = (f['wlSeguro'] as Fn)(texto, f['WL_PERMISO_CONFIRMADO']) as string;
        if (!codigo) expect(salida, plantilla).toBe(minimo); // sin código la plantilla arma «Pago acreditado.»: nunca sale
        else expect(salida, `${plantilla} · con código`).not.toMatch(/acreditado|verificado/i); // con código el texto no dice la palabra entera
        if (!codigo) expect(seguroAnterior(f, texto), `el código anterior dejaba pasar: ${texto.slice(0, 30)}`).toBe(texto);
      }
    }
  });
  it('NEGADO (HIGH 2, seguridad): una frase prohibida que cruza el límite entre lo eximido y el resto cae al saludo mínimo; el código anterior la dejaba pasar', () => {
    const pares: [string, string][] = [['Pedido confirmado{CODIGO}. Su pago', 'llegó y coincide con {TOTAL}.'], ['Pedido confirmado{CODIGO}. Recibimos su', 'pago de {TOTAL}.']];
    for (const [plantilla, coincide] of pares) {
      const f = conFrase(plantilla, { comprobanteCoincideConTotal: coincide });
      const texto = (f['wlTextoComprobante'] as Fn)('cuadra', '', 'Bs 450', true, {}) as string;
      expect(texto, plantilla).toMatch(/^Pedido confirmado\. (?:Su pago|Recibimos su) /);
      expect((f['wlSeguro'] as Fn)(texto, f['WL_PERMISO_CONFIRMADO']), plantilla).toBe(minimo);
      expect(seguroAnterior(f, texto), `el código anterior dejaba pasar: ${plantilla}`).toBe(texto);
    }
  });
  it('NEGADO (defensa en profundidad): aun con permiso y la plantilla de hoy, el texto ENTERO se prueba (solo el comienzo se neutraliza, no se recorta)', () => {
    const s = AHORA['wlSeguro'] as Fn; const p = AHORA['WL_PERMISO_CONFIRMADO'];
    expect(s('Pedido confirmado WAL-261005-001. Su pago llegó', p)).toBe(minimo);
    expect(s('Pedido confirmado. Recibimos su pago de Bs 450.', p)).toBe(minimo);
    expect(s('Pedido confirmado WAL-261005-001. Su comprobante llegó.', p)).toContain('Su comprobante llegó');
  });
  it('NEGADO: la plantilla debe traer EXACTAMENTE un {CODIGO} y ningún otro marcador (si no, el flujo lanza en voz alta)', () => {
    for (const plantilla of ['Pedido confirmado.', 'Pedido confirmado{CODIGO}{CODIGO}.', 'Pedido confirmado{CODIGO} {OTRO}.', 'Pedido confirmado{OTRO}.', 'Pedido confirmado{codigo}.']) {
      expect(() => expresion(plantilla), plantilla).toThrow(/exactamente un \{CODIGO\}/);
    }
  });
  it('NEGADO: el permiso solo exime la frase del comienzo; lo que sigue vuelve a pasar por la red', () => {
    const s = AHORA['wlSeguro'] as Fn; const p = AHORA['WL_PERMISO_CONFIRMADO'];
    expect(s('Pedido confirmado WAL-261005-001. Su pago fue acreditado.', p)).toBe(minimo);
    expect(s('Gracias. Pedido confirmado WAL-261005-001. Su comprobante llegó.', p)).toBe(minimo); // la frase no está al comienzo
    expect(s('Pedido confirmado WAL-261005-001. Su comprobante llegó.', { permiso: 'pedido-confirmado' })).toBe(minimo); // un objeto de otro origen no es el permiso
  });
});

// ------------------------------------------------------------------------------------------------ cada frase se alcanza en la red de paridad
describe('cada frase se alcanza en algún guion de la red de paridad (si no, la paridad no la vigila)', () => {
  const FRASES = JSON.parse(DATOS()['frases'] as string) as Record<string, string>;
  /** Frases que NINGÚN guion alcanza, y por qué (no se inventa un guion imposible). Cada una debe seguir sin alcanzarse: si un guion la alcanza, sobra. */
  const SIN_GUION: Record<string, string> = {
    faltaConfirmarNombre: 'Frase nueva del 01/01/2027 (el nombre se confirma en el segundo pedido): la prueba `nombre-sin-repetir.test.ts`.',
    confirmaNombre: 'Frase nueva del 01/01/2027 (el nombre se confirma en el segundo pedido): la prueba `nombre-sin-repetir.test.ts`.',
    cantidadAnotada: 'Frase nueva del 30/12/2026 (cantidad recortada), posterior al flujo de antes: la prueba `cantidad-recortada.test.ts`.',
    cantidadMas: 'Frase nueva del 30/12/2026 (cantidad recortada), posterior al flujo de antes: la prueba `cantidad-recortada.test.ts`.',
    cantidadPorConfirmar: 'Frase nueva del 30/12/2026 (cantidad recortada), posterior al flujo de antes: la prueba `cantidad-recortada.test.ts`.',
    cantidadEnAviso: 'Frase nueva del 30/12/2026 (cantidad recortada), posterior al flujo de antes: la prueba `cantidad-recortada.test.ts`.',
    cantidadTopeEnAviso: 'Frase nueva del 30/12/2026 (cantidad recortada), posterior al flujo de antes: la prueba `cantidad-recortada.test.ts`.',
    cantidadMasEnAviso: 'Frase nueva del 30/12/2026 (cantidad recortada), posterior al flujo de antes: la prueba `cantidad-recortada.test.ts`.',
    avisoTiendaAConfirmar: 'el aviso del recojo exige la ciudad de la tienda para completar la entrega: la rama «sin dirección de tienda ni ciudad» no se alcanza',
    imagenSinCoincidencia: 'texto CAMBIADO a propósito el 19/12/2026 (en positivo): el flujo de ANTES dice el de antes; su equivalencia con los datos de ANTES la prueba `igual` de arriba y el bloque «diferencias declaradas»; su conducta, leer-imagen.test.ts',
    qrSoloPiezas: 'texto CAMBIADO a propósito el 22/12/2026 (orden de Andres del 22/12/2026 de terminar Walisuma (frase del costo de envío repetida); diferencias a confirmar con el botón de fusión del PR): el flujo de ANTES dice el de antes; su equivalencia con los datos de ANTES la prueba `igual` de arriba y el bloque «diferencias declaradas»; su conducta, entrega.test.ts',
    preciosAntesDelCatalogo: 'frase NUEVA (31/12/2026, precios en el mensaje del catálogo): el flujo de ANTES no la dice; la prueba es precio-y-catalogo.test.ts',
    fueraDeCatalogo: 'frase NUEVA del reclamo de Silvana (04/12/2026): el flujo de ANTES no la dice; la prueba es reclamo-silvana.test.ts',
    consultaSinDato: 'frase NUEVA de la negativa sin respaldo (08/12/2026): el flujo de ANTES no la dice; la prueba es reclamo-envio-exterior.test.ts',
    fotoExactaUnaPieza: 'frase NUEVA de la foto exacta (07/12/2026): el flujo de ANTES no la dice; la prueba es foto-exacta.test.ts',
    fotoExactaVarias: 'frase NUEVA de la foto exacta (07/12/2026): el flujo de ANTES no la dice; la prueba es foto-exacta.test.ts',
    fotoExactaSugerencia: 'frase NUEVA de la foto exacta (07/12/2026): el flujo de ANTES no la dice; la prueba es foto-exacta.test.ts',
  };
  const enJson = (p: string): RegExp => new RegExp(JSON.stringify(p).slice(1, -1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{[A-Z][A-Z0-9_]*\\\}/g, '[^]{0,600}?'));
  const cuerpo = (() => {
    const antes = correrTodos(conLosDatosDeHoy(CONGELADO));
    return antes.map((g) => g.turnos.map((t) => JSON.stringify({ m: t.mensajes, a: t.avisos, q: t.modelo })).join('\n')).join('\n');
  })();
  it('cada plantilla aparece, con sus valores, en lo que el flujo de ANTES manda al cliente, al comercio o al modelo en algún guion', () => {
    expect(GUIONES.length).toBeGreaterThanOrEqual(18);
    const sinAlcanzar = Object.entries(FRASES).filter(([, p]) => !enJson(p).test(cuerpo)).map(([k]) => k).sort();
    expect(sinAlcanzar).toEqual(Object.keys(SIN_GUION).sort());
  });
  it('NEGADO: la prueba tiene dientes (una plantilla que ningún guion dice no se alcanza; una que sí dice, sí)', () => {
    expect(enJson('Una frase que ningún guion dice {X}.').test(cuerpo)).toBe(false);
    expect(enJson(FRASES['yMas'] as string).test(cuerpo)).toBe(true);
    expect(enJson(FRASES['entregaDelPedido'] as string).test('{"x":"Entrega: La Paz"}')).toBe(true);
  });
  it('las frases que ningún guion alcanza están declaradas con su porqué (y no son más de las que hay)', () => {
    for (const [k, porque] of Object.entries(SIN_GUION)) { expect(Object.keys(FRASES), k).toContain(k); expect(porque.length, k).toBeGreaterThan(30); }
  });
});

// ------------------------------------------------------------------------------------------------ punto 11: la prueba de motivos cubre las llamadas con motivo variable
describe('punto 11 · los motivos del aviso: también el camino de `vdDerivar(c, variable)`', () => {
  const motivos = Object.keys(JSON.parse(DATOS()['motivosAviso'] as string) as J);
  /** El único camino con motivo variable que el código declara: `wlResolver` pasa el motivo del plan que decidió «Decidir turno», que solo trae motivos literales. */
  const VARIABLES_DECLARADAS = [
    { archivo: 'motor.js', expresion: 'p.motivo', origen: 'nodos/decidir-turno.js (cada `tipo: \'derivar\'` trae un motivo literal)' },
    { archivo: 'motor.js', expresion: 'motivo', origen: 'el parámetro de `vdDerivar`: cada llamada a `vdDerivar` y a su nombre de transición `vdDerivar` se revisa aparte (literal, o `p.motivo`)' },
  ];
  const ARCHIVOS = ['motor.js', 'texto-de-venta.js', 'piezas-de-venta.js', 'nodos/decidir-turno.js', 'nodos/armar-avisos.js', 'nodos/armar-mensajes.js'];
  /** Lo que está mal en el código dado: un motivo literal sin dato, una llamada con motivo variable no declarada, o un plan `derivar` sin motivo literal. */
  function problemas(fuentes: Record<string, string>, datos: string[]): string[] {
    const malos: string[] = [];
    const codigo = Object.fromEntries(Object.entries(fuentes).map(([k, v]) => [k, sinComentarios(v)]));
    for (const [archivo, c] of Object.entries(codigo)) {
      for (const m of c.matchAll(/(?<!function )\b(?:vdDerivar|vdDerivar|vdAvisoConsulta)\(c, '(\w+)'\)/g)) if (!datos.includes(m[1] as string)) malos.push(`${archivo}: motivo «${m[1]}» sin dato en motivosAviso`);
      for (const m of c.matchAll(/(?<!function )\b(vdDerivar|vdDerivar|vdAvisoConsulta)\(c, ([^'][^)]*)\)/g)) {
        if (!VARIABLES_DECLARADAS.some((v) => v.archivo === archivo && v.expresion === m[2])) malos.push(`${archivo}: ${m[1]}(c, ${m[2]}) pasa un motivo variable que no está declarado`);
      }
      for (const m of c.matchAll(/tipo: 'derivar', motivo: ('(\w+)'|[^,}]+)([^}]*)\}/g)) {
        const literal = m[2];
        if (archivo === 'motor.js' && m[1] === 'motivo' && /aviso: vdAvisoConsulta\(c, motivo\)/.test(m[3] as string)) continue; // la definición de `vdDerivar`
        if (!literal) { malos.push(`${archivo}: un plan «derivar» con motivo variable (${m[1]})`); continue; }
        if (literal !== 'no_cancelo' && !datos.includes(literal)) malos.push(`${archivo}: plan «derivar» con motivo «${literal}» sin dato en motivosAviso`);
        if (literal === 'no_cancelo' && !/aviso: null/.test(m[3] as string)) malos.push(`${archivo}: «no_cancelo» sin \`aviso: null\``);
      }
    }
    return malos;
  }
  /** Etapa 5: los planes de `derivar` y las consultas de las piezas del pedido y del cobro viven ahora en los módulos; reciben `derivar` y `avisoConsulta` por parámetro y se revisan como si dijeran `vdDerivar` y `vdAvisoConsulta`. */
  const MODULOS_CON_MOTIVOS = ['pedidos/pedido-de-venta.js', 'cobros/panel-de-cobro-y-comprobante.js'];
  const deModulo = (m: string): string => readFileSync(`${RAIZ_REPO}/Flujos/src/modulos/${m}`, 'utf8').replace(/\bd\.derivar\(/g, 'vdDerivar(').replace(/\bd\.avisoConsulta\(/g, 'vdAvisoConsulta(');
  const fuentes = (): Record<string, string> => ({ ...Object.fromEntries(ARCHIVOS.map((f) => [f, src(f)])), ...Object.fromEntries(MODULOS_CON_MOTIVOS.map((m) => [`modulos/${m}`, deModulo(m)])) });
  /** Los valores que `wlResolver` puede pasar: todo motivo literal de un plan `derivar` de «Decidir turno». */
  const posibles = (c: string): string[] => [...new Set([...sinComentarios(c).matchAll(/tipo: 'derivar', motivo: '(\w+)'/g)].map((m) => m[1] as string))].sort();

  it('control: el código de hoy usa la llamada variable declarada y el método encuentra los motivos del plan', () => {
    expect(sinComentarios(src('motor.js'))).toContain('vdDerivar(c, p.motivo)');
    expect(posibles(src('nodos/decidir-turno.js')).length).toBeGreaterThanOrEqual(10);
  });
  it('cada valor posible del motivo variable (los de los planes de «Decidir turno») está en `motivosAviso`', () => {
    for (const v of posibles(src('nodos/decidir-turno.js'))) expect(motivos, v).toContain(v);
  });
  it('todo el código de hoy cumple: motivos literales con su dato, una sola llamada variable (declarada) y planes «derivar» con motivo literal', () => {
    expect(problemas(fuentes(), motivos)).toEqual([]);
  });
  it('NEGADO: un motivo literal nuevo sin dato, una llamada variable nueva y un plan «derivar» con motivo variable se delatan', () => {
    const f = fuentes();
    expect(problemas({ ...f, 'nodos/decidir-turno.js': `${f['nodos/decidir-turno.js']}\nreturn salir({ tipo: 'derivar', motivo: 'motivo_nuevo' });` }, motivos)).toEqual([expect.stringMatching(/motivo_nuevo/)]);
    expect(problemas({ ...f, 'piezas-de-venta.js': `${f['piezas-de-venta.js']}\nfunction otra(c, q) { return vdDerivar(c, q.otro); }` }, motivos)).toEqual([expect.stringMatching(/vdDerivar\(c, q\.otro\) pasa un motivo variable/)]);
    expect(problemas({ ...f, 'nodos/armar-avisos.js': `${f['nodos/armar-avisos.js']}\nconst x = vdAvisoConsulta(c, d.motivo);` }, motivos)).toEqual([expect.stringMatching(/vdAvisoConsulta\(c, d\.motivo\) pasa un motivo variable/)]);
    expect(problemas({ ...f, 'nodos/decidir-turno.js': `${f['nodos/decidir-turno.js']}\nreturn salir({ tipo: 'derivar', motivo: algo.motivo });` }, motivos)).toEqual([expect.stringMatching(/plan «derivar» con motivo variable/)]);
    expect(problemas({ ...f, 'piezas-de-venta.js': `${f['piezas-de-venta.js']}\nconst y = vdDerivar(c, 'otro_inventado');` }, motivos)).toEqual([expect.stringMatching(/otro_inventado/)]);
    // y la misma fuente, con un motivo menos en los datos, también se delata
    expect(problemas(f, motivos.filter((m) => m !== 'quiere_hablar')).length).toBeGreaterThan(0);
  });
  it('en ejecución: cada motivo que «Decidir turno» puede producir arma su aviso, y uno que no está en los datos lanza (nunca cae en «consulta»)', () => {
    const lib = vm.runInNewContext(`const $ = (n) => (n === 'Config base' ? { isExecuted: true, first: () => ({ json: __BASE__ }) } : { isExecuted: false });\n${prefijo(codigoDe(PRODUCCION, 'Armar mensajes'))}\n({ vdDerivar });`,
      Object.assign(Object.create(null) as Record<string, unknown>, { __BASE__: DATOS() })) as { vdDerivar: (c: unknown, m: string) => J };
    const ctx = { ficha: { avisoConsultaMs: 0 }, ahora: 1_000_000, plan: { textoCliente: 'hola' } };
    for (const v of posibles(src('nodos/decidir-turno.js'))) expect(((lib.vdDerivar(ctx, v)['aviso'] as J)['motivo'] as string).length, v).toBeGreaterThan(5);
    expect(() => lib.vdDerivar(ctx, 'motivo_que_no_existe')).toThrow(/Falta «motivosAviso\.motivo_que_no_existe»/);
  });
});

// ------------------------------------------------------------------------------------------------ punto 12: vdOpciones
describe('punto 12 · `vdOpciones` rechaza claves de opciones que no están en `WL_OPCIONES_DE`', () => {
  const leer = (b: Record<string, string>, pieza: string): unknown => {
    const lib = vm.runInNewContext(`${leerFuentes(['Flujos/src/core/sin-agente/ficha-venta.js', 'Flujos/src/modulos/venta-digital/ficha.js', 'Flujos/src/modulos/venta-digital/motor.js', 'Flujos/src/modulos/venta-digital/texto-de-venta.js'])}\n({ vdOpciones });`, Object.assign(Object.create(null) as Record<string, unknown>, {
      cnPrimero: (n: string) => (n === 'Config base' ? b : null), cbCanon: (t: string) => t, CB_PROHIBIDAS: /x^/, NIEGA_IA_NORMALIZADO: /x^/, ctFrase: () => '',
    })) as { vdOpciones: (p: string) => unknown };
    return lib.vdOpciones(pieza);
  };
  const conCambio = (cambio: (d: J) => void): Record<string, string> => { const d = JSON.parse(DATOS()['opcionesComunes'] as string) as J; cambio(d); return { ...DATOS(), opcionesComunes: JSON.stringify(d) }; };
  it('con los datos de hoy las opciones son las declaradas', () => {
    expect(leer(DATOS(), 'botonDelCatalogo')).toEqual({ soloTexto: true, sinAcortar: true });
    expect(leer(DATOS(), 'intencionDeCatalogo')).toEqual({ estrecha: true });
  });
  it('NEGADO: una clave de opción que la pieza no conoce lanza (con un valor booleano o no), también en la otra pieza', () => {
    expect(() => leer(conCambio((d) => { (d['botonDelCatalogo'] as J)['sinAcotar'] = true; }), 'botonDelCatalogo')).toThrow(/La opción «botonDelCatalogo\.sinAcotar» no existe/);
    expect(() => leer(conCambio((d) => { (d['botonDelCatalogo'] as J)['otra'] = 'x'; }), 'botonDelCatalogo')).toThrow(/La opción «botonDelCatalogo\.otra» no existe/);
    expect(() => leer(conCambio((d) => { (d['intencionDeCatalogo'] as J)['ancha'] = false; }), 'intencionDeCatalogo')).toThrow(/La opción «intencionDeCatalogo\.ancha» no existe/);
    expect(() => leer(conCambio((d) => { (d['intencionDeCatalogo'] as J)['soloTexto'] = true; }), 'intencionDeCatalogo')).toThrow(/no existe/); // una opción de OTRA pieza tampoco vale aquí
  });
  it('el mensaje dice qué opciones sí existen', () => {
    expect(() => leer(conCambio((d) => { (d['botonDelCatalogo'] as J)['x'] = true; }), 'botonDelCatalogo')).toThrow(/soloTexto, sinAcortar/);
  });
});

// ------------------------------------------------------------------------------------------------ puntos 5 y 6
describe('puntos 5 y 6 · el recorte de «carrito_listo» ubica la entrega por la plantilla, y `wlEntregaAviso` ya no existe', () => {
  it('«Armar mensajes» busca la entrega con el prefijo de `entregaDelPedido`, sin el texto «Entrega: » escrito a mano', () => {
    const c = sinComentarios(src('nodos/armar-mensajes.js'));
    expect(c).toContain("cuerpoCarrito.indexOf('\\n\\n' + vdPrefijoDeFrase('entregaDelPedido'))");
    expect(c).not.toMatch(/Entrega: /);
  });
  it('`wlEntregaAviso` (código muerto) no está en `src/` ni en los dos JSON, y nadie la llama', () => {
    expect(['texto-de-venta.js', 'piezas-de-venta.js', 'nodos/armar-avisos.js', 'nodos/armar-mensajes.js', 'nodos/decidir-turno.js'].map(src).join('\n')).not.toMatch(/wlEntregaAviso/);
    for (const f of [PRODUCCION, PRUEBA]) expect(f.nodes.map((n) => String((n.parameters as J)['jsCode'] ?? '')).join('\n')).not.toMatch(/wlEntregaAviso/);
    expect(CONGELADO.nodes.map((n) => String((n.parameters as J)['jsCode'] ?? '')).join('\n')).toMatch(/function wlEntregaAviso\(/); // existía en ANTES
  });
});

// ------------------------------------------------------------------------------------------------ los guiones nuevos tienen dientes
describe('los tres guiones nuevos de la red de paridad tienen dientes: cambiar una frase del dato los hace fallar', () => {
  const nombres = ['textos-del-pedido', 'qr-y-pedido', 'carrito-listo-largo'];
  const correr = (f: Flujo): ReturnType<typeof correrTodos> => correrTodos(f, GUIONES.filter((g) => nombres.includes(g.nombre)));
  // 22/12/2026: `qrSoloPiezas` cambió a propósito (orden de Andres del 22/12/2026 de terminar Walisuma (frase del costo de envío repetida); diferencias a confirmar con el botón de fusión del PR) y su diferencia está declarada sobre el
  // cuerpo entero del resumen de `qr-y-pedido` (turnos 6, 7 y 9). Esa declaración taparía otro cambio en el mismo resumen (el «… y {N} más» del turno 9), así que aquí AHORA corre con el texto de ANTES de esa frase y se compara SIN esas filas:
  // la red conserva los dientes sobre todo lo demás del resumen.
  const DECLARADAS = DIFERENCIAS_DECLARADAS.filter((d) => !QR_SOLO_PIEZAS_DECLARADAS.includes(d));
  const mutado = (cambio: (frases: Record<string, string>) => void): Flujo => {
    const x = JSON.parse(JSON.stringify(PRODUCCION_GEMINI)) as Flujo; // código contra código: sin la cadena de Claude (20/12/2026, ver gemini-de-antes.ts)
    const a = (((x.nodes.find((n) => n.name === 'Config base')!.parameters as J)['assignments'] as J)['assignments'] as { name: string; value: string }[]).find((y) => y.name === 'frases')!;
    const frases = JSON.parse(a.value) as Record<string, string>; frases['qrSoloPiezas'] = TEXTO_DE_ANTES.qrSoloPiezas; cambio(frases); a.value = JSON.stringify(frases);
    return x;
  };
  const antes = correr(conLosDatosDeHoy(CONGELADO));
  const dif = (ahora: ReturnType<typeof correrTodos>): string[] => [...new Set(comparar(antes, ahora, DECLARADAS).map((d) => d.guion))].sort();
  it('control: sin cambio, 0 diferencias en los tres guiones', () => {
    expect(comparar(antes, correr(mutado(() => undefined)), DECLARADAS)).toEqual([]);
    // y con el texto de hoy de `qrSoloPiezas`, las únicas diferencias son las declaradas de esa frase (que siguen ocurriendo)
    expect(comparar(antes, correr(PRODUCCION_GEMINI))).toEqual([]);
    expect(QR_SOLO_PIEZAS_DECLARADAS.filter((d) => nombres.includes(d.guion)).length).toBeGreaterThan(0);
    expect(comparar(antes, correr(PRODUCCION_GEMINI), DECLARADAS).map((d) => `${d.guion}·${d.turno}·${d.campo}`).sort()).toEqual(QR_SOLO_PIEZAS_DECLARADAS.filter((d) => nombres.includes(d.guion)).map((d) => `${d.guion}·${d.turno}·${d.campo}`).sort());
  });
  it('NEGADO: una frase del QR, una del recorte del carrito y una del pedido sin cobro hacen fallar su guion', () => {
    expect(dif(correr(mutado((f) => { f['pieDelQr'] = `${f['pieDelQr']} (cambiada)`; })))).toEqual(['carrito-listo-largo', 'qr-y-pedido', 'textos-del-pedido']);
    expect(dif(correr(mutado((f) => { f['esteEsSuPedido'] = 'Este es el pedido:'; })))).toEqual(['carrito-listo-largo']);
    expect(dif(correr(mutado((f) => { f['anotamosSuPedido'] = 'Anotamos el pedido:'; })))).toEqual(['textos-del-pedido']);
    expect(dif(correr(mutado((f) => { f['yMas'] = '… y {N} piezas más'; })))).toEqual(['qr-y-pedido']);
  });
  it('NEGADO (LOW, seguridad): `respaldoDelQr` pasa por `wlSeguro`: con «Pago acreditado.» no sale; sin esa llamada (el código anterior) sí salía', () => {
    const turnoDelRespaldo = (f: Flujo): string => JSON.stringify(correr(f).find((r) => r.guion === 'qr-y-pedido')!.turnos[9]!.mensajes);
    const malo = mutado((fr) => { fr['respaldoDelQr'] = 'Pago acreditado.'; });
    expect(turnoDelRespaldo(malo)).not.toMatch(/acreditado/i);
    expect(turnoDelRespaldo(malo)).toContain(((JSON.parse(DATOS()['textos'] as string) as J)['saludoMinimo'] as string).slice(0, 30));
    const anterior = JSON.parse(JSON.stringify(malo)) as Flujo;
    const nodo = anterior.nodes.find((n) => n.name === 'Armar mensajes')!;
    const codigo = String((nodo.parameters as J)['jsCode']);
    expect(codigo).toContain("const respaldo = vdSeguro(vdFrase('respaldoDelQr'));");
    (nodo.parameters as J)['jsCode'] = codigo.replace("vdSeguro(vdFrase('respaldoDelQr'))", "vdFrase('respaldoDelQr')");
    expect(turnoDelRespaldo(anterior)).toMatch(/Pago acreditado\./);
  });
  it('NEGADO: el recorte de «carrito_listo» sigue ubicando la entrega si la plantilla cambia de texto (el prefijo viene del dato), y falla en voz alta si la plantilla pierde su prefijo', () => {
    const g = correr(mutado((f) => { f['entregaDelPedido'] = 'Se entrega en: {ENTREGA}'; })).find((r) => r.guion === 'carrito-listo-largo')!;
    expect(JSON.stringify(g.turnos[1]!.mensajes)).toContain('Se entrega en: La Paz · Envío en La Paz');
    expect(JSON.stringify(g.turnos[1]!.mensajes)).toContain('…\\n\\nSe entrega en:'); // el corte quedó justo antes de la entrega, no en otro lado
    const y = correr(mutado((f) => { f['entregaDelPedido'] = '{ENTREGA}'; })).find((r) => r.guion === 'carrito-listo-largo')!;
    expect(y.turnos[1]!.fallo).not.toBeNull();
  });
});
