/**
 * E4 · PIEZA F · EQUIVALENCIA de `detectores-de-venta.js` (prefijo `dv`) contra las `bm*` de `bm-venta.js` de Casa Bermejo (sha 0627c8b9, tras el #1340).
 *
 * `f.golden.json` se grabó UNA SOLA VEZ con el código de ANTES (las `bm*`: líneas 818-828, 873-904, 906-944, 948, 952-960 y la condición de descarte de `vxRedaccion`), con
 * `GRABAR_E4=1 npx vitest run --project emulador pruebas/tenants/casa-bermejo/e4/f-equivalencia.test.ts`. En el CI solo se LEE: la misma rejilla corre contra `dv*` y se exige igualdad exacta;
 * si un solo caso cambia, falla con el caso nombrado. Regrabarlo solo es legítimo si la conducta cambia A PROPÓSITO, en otro PR y diciéndolo.
 * El golden dice «igual que antes», no «correcto»: los VALORES LITERALES de abajo, escritos a mano, dicen qué es lo correcto en los bordes (negados primero).
 * Los textos fijos (`procedimiento*`, `trasDerivar*`) salen de `e4/f.datos.json` (el integrador los une en `config-base.json`); el viejo los lee de `config-base.json` y de su código: tienen que dar el mismo texto.
 * El orden de llamada (crudo -> pulido -> montos) es conducta del flujo y se prueba en `dvRevisar` y en los casos de «orden».
 * Datos ficticios; 0 mensajes por conversación agregados o quitados. Sin red ni reloj (el viejo se carga en un contexto vacío de `node:vm`).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../../core/fuente-vm';
import { cargarFuenteConDatos } from '../datos-del-comercio';

const AQUI = dirname(fileURLToPath(import.meta.url));
const GOLDEN = join(AQUI, 'f.golden.json');
// E4 (integración): las frases de la pieza viven ya en la «Config base» del comercio (`procedimiento*` y `trasDerivar*`), no en un fragmento aparte.
const CONFIG = JSON.parse(readFileSync(join(AQUI, '../../../../scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as { frases: Record<string, string> };
// Orden de Andres del 23/12/2026 («quita el alias de pagos para Bermejo, coloca el mensaje de comunicación con recepción»): el dato de Argentina cambió. Esta suite compara la LÓGICA contra las bm* de antes (que llevan el texto viejo), así que fija aquí el texto de antes; el nuevo lo prueban `argentina-pago-con-recepcion-23-12.test.ts` y `nota-carrito-preguntas.test.ts`.
const DE_ANTES = { procedimientoPagoArgentinaTu: 'al confirmar te indico cómo pagar', procedimientoPagoArgentinaUsted: 'al confirmar le indico cómo pagar' };
const DATOS = { frases: { ...(Object.fromEntries(Object.entries(CONFIG.frases).filter(([k]) => k.startsWith('procedimiento') || k.startsWith('trasDerivar'))) as Record<string, string>), ...DE_ANTES } };
const src = (r: string): string => join(RAIZ_REPO, 'Flujos', r);
// Las MISMAS rutas de `septima-ronda.test.ts` (el viejo se carga con todo lo que `bm-venta.js` necesita).
const RUTAS_VIEJAS = [
  'src/modulos/venta-digital/cobro.js', 'src/modulos/venta-digital/diferencias.js', 'src/modulos/pedidos/comprobante-diferencias.js', 'src/modulos/venta-digital/avisos.js', 'src/modulos/venta-digital/conversacion.js', 'src/modulos/venta-digital/carrito.js', 'src/modulos/venta-digital/catalogo-externo.js',
  'src/core/sin-agente/mensajes.js', 'src/core/texto/filtro-redaccion.js', 'src/core/texto/negativa-sin-respaldo.js', 'src/core/texto/filtro-redaccion-opciones.js', 'src/modulos/venta-digital/texto-del-modelo.js', 'src/core/texto/identidad.js', 'src/modulos/pedidos/confirmar-pedido.js', 'src/modulos/productos/palabra-tolerante.js', 'src/core/texto/utilidades-de-texto.js', 'src/core/texto/celular.js', 'src/modulos/venta-digital/montos-del-texto.js', 'src/modulos/pedidos/pedido-con-qr-abierto.js', 'src/modulos/pedidos/destino-unico.js', 'src/modulos/catalogo-web/moneda-del-carrito.js', 'src/modulos/pedidos/envio.js', 'src/core/conversacion/respuesta-coherente.js', 'src/modulos/pedidos/consultas-del-cliente.js', 'clientes/casa-bermejo/src/lib/externo-base.js', 'clientes/casa-bermejo/src/lib/externo-motor.js', 'clientes/casa-bermejo/src/lib/externo-pedido.js', 'clientes/casa-bermejo/src/lib/externo-resolver.js', 'clientes/casa-bermejo/src/lib/externo-modelo.js', 'src/modulos/venta-digital/nodos/_comun.js',
  'src/core/texto/frase.js', 'src/modulos/venta-digital/datos-del-comercio.js',
].map(src);
const RUTAS_NUEVAS = ['src/core/texto/frase.js', 'src/modulos/venta-digital/carrito.js', 'src/modulos/venta-digital/detectores-de-venta.js'].map(src);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
type Api = {
  afirmaAgregado: Fn; daPorHecho: Fn; mencionaPedidoSinHecho: Fn; niegaCatalogo: Fn; niegaExistencia: Fn; afirmaPrecios: Fn; prometeEnlace: Fn; porcentaje: Fn;
  pideDatoProhibido: Fn; preguntaProcedimiento: Fn; preguntaMedioPago: Fn; descarte: Fn; procedimiento: Fn; trasDerivar: Fn;
};

// Un catálogo de mentira, solo para dar ids a `mencionaPedidoSinHecho`: el nombre ENTERO de una pieza en la oración es su coincidencia.
const VENDIBLES = [
  { id: 'billetera-cuero', nombre: 'Billetera de cuero', area: 'Accesorios · Billeteras', precioCentavos: 12000 },
  { id: 'llavero-llama', nombre: 'Llavero de llama', area: 'Hogar y oficina · Llaveros', precioCentavos: 3500 },
];

/** El código de ANTES: las `bm*` (solo se carga para grabar el golden). */
function apiVieja(): Api {
  const nombres = [
    'vcNorm', 'vxAfirmaAgregado', 'vxDaPorHecho', 'vxMencionaPedidoSinHecho', 'vxNiegaCatalogo', 'vxNiegaExistencia', 'vxPideDatoProhibido', 'vxPreguntaProcedimiento', 'vxPreguntaMedioPago', 'vxTextoProcedimiento', 'vxTextoTrasDerivar',
    'VX_AFIRMA_PRECIOS', 'VX_PROMETE_ENLACE', 'VX_PORCENTAJE',
  ];
  const B = cargarFuenteConDatos<Record<string, Fn>>(RUTAS_VIEJAS, nombres);
  const norm = B['vcNorm']!;
  return {
    afirmaAgregado: (t, p) => B['vxAfirmaAgregado']!(t, p),
    daPorHecho: (t) => B['vxDaPorHecho']!(t),
    mencionaPedidoSinHecho: (t, antes) => B['vxMencionaPedidoSinHecho']!(t, antes, VENDIBLES),
    niegaCatalogo: (t) => B['vxNiegaCatalogo']!(t),
    niegaExistencia: (t) => B['vxNiegaExistencia']!(t),
    afirmaPrecios: (t) => (B['VX_AFIRMA_PRECIOS'] as unknown as RegExp).test(norm(t)),
    prometeEnlace: (t) => (B['VX_PROMETE_ENLACE'] as unknown as RegExp).test(norm(t)),
    porcentaje: (t) => (B['VX_PORCENTAJE'] as unknown as RegExp).test(t),
    pideDatoProhibido: (t) => B['vxPideDatoProhibido']!(t),
    preguntaProcedimiento: (t) => B['vxPreguntaProcedimiento']!(t),
    preguntaMedioPago: (t, c) => B['vxPreguntaMedioPago']!(t, c),
    // La condición de descarte de `vxRedaccion`, en su orden y con su cortocircuito (líneas 988: precios, enlace, porcentaje).
    descarte: (p, conEnlace) => ((B['VX_AFIRMA_PRECIOS'] as unknown as RegExp).test(norm(p)) ? 'precios' : (conEnlace !== true && (B['VX_PROMETE_ENLACE'] as unknown as RegExp).test(norm(p))) ? 'enlace' : (B['VX_PORCENTAJE'] as unknown as RegExp).test(p) ? 'porcentaje' : ''),
    procedimiento: (c) => B['vxTextoProcedimiento']!(c),
    trasDerivar: (c) => B['vxTextoTrasDerivar']!(c),
  };
}

/** El código de AHORA: `dv*`, con las dependencias por parámetro (ninguna `bm*`). */
function apiNueva(): Api {
  const N = cargarFuente<Record<string, Fn>>(RUTAS_NUEVAS, [
    'vcNorm', 'ctFrase', 'ctPlantilla', 'dvAfirmaAgregado', 'dvDaPorHecho', 'dvMencionaPedidoSinHecho', 'dvNiegaCatalogo', 'dvNiegaExistencia', 'dvAfirmaPrecios', 'dvPrometeEnlace', 'dvPorcentaje', 'dvPideDatoProhibido', 'dvPreguntaProcedimiento', 'dvPreguntaMedioPago', 'dvRevisar', 'dvCrear',
  ]);
  const norm = N['vcNorm']!;
  const frase = (clave: string, valores: Record<string, unknown>): string => N['ctFrase']!(N['ctPlantilla']!(DATOS.frases, clave), valores);
  // Lo que en el flujo da la pieza de entrega: aquí, las mismas funciones del código de antes copiadas a mano como datos de la prueba (clasificación de un modo).
  const esEnvio = (m: string): boolean => /\b(envio|envios|enviar|enviarlo|envienlo|enviemelo|enviamelo|mandenlo|mandarlo|domicilio|delivery|courier|encomienda|flota|terminal)\b/.test(norm(m));
  const esRetiro = (m: string): boolean => /\b(retiro|retirar|recojo|recoger|recoge|tienda)\b/.test(norm(m)) && !esEnvio(m);
  const dv = N['dvCrear']!({ frase, esRetiro, esEnvio, modosPorOmision: () => ['retiro en tienda', 'envío por flota o terminal'] });
  const ids = (o: string): string[] => VENDIBLES.filter((v) => norm(o).includes(norm(v.nombre))).map((v) => v.id);
  return {
    afirmaAgregado: (t, p) => N['dvAfirmaAgregado']!(t, p),
    daPorHecho: (t) => N['dvDaPorHecho']!(t, norm),
    mencionaPedidoSinHecho: (t, antes) => N['dvMencionaPedidoSinHecho']!(t, antes, ids, norm),
    niegaCatalogo: (t) => N['dvNiegaCatalogo']!(t, norm),
    niegaExistencia: (t) => N['dvNiegaExistencia']!(t, norm),
    afirmaPrecios: (t) => N['dvAfirmaPrecios']!(t, norm),
    prometeEnlace: (t) => N['dvPrometeEnlace']!(t, norm),
    porcentaje: (t) => N['dvPorcentaje']!(t),
    pideDatoProhibido: (t) => N['dvPideDatoProhibido']!(t, norm),
    preguntaProcedimiento: (t) => N['dvPreguntaProcedimiento']!(t, norm),
    preguntaMedioPago: (t, c) => N['dvPreguntaMedioPago']!(t, c, norm),
    descarte: (p, conEnlace) => N['dvRevisar']!(p, { conEnlace, norm }),
    procedimiento: (c) => dv.textoProcedimiento(c),
    trasDerivar: (c) => dv.textoTrasDerivar(c),
  };
}

// Textos del MODELO (neutros): hechos en pasado, pedidos en subjuntivo, negativas, cortesías, precios, enlaces, porcentajes, datos que se piden y que solo se describen.
const TEXTOS_MODELO = [
  '', 'Hola', 'Te agregué la billetera de cuero a tu pedido.', '¿Desea que agregue la billetera de cuero?', 'Quiero que agregue el llavero.', 'Que te agregué dos, mira.', 'Agregamos el llavero de llama.', 'La agrego a tu pedido.', 'Sumo el llavero de llama a tu pedido.',
  'Anoté tu pedido.', 'Dejé la billetera reservada.', 'Voy a anotar tu pedido.', 'Listo, va la billetera de cuero.', 'Ok listo.', 'Hecho.', 'Ya cuentas con el llavero de llama.', 'A tu orden.', 'Quedo a su orden.', 'Siempre a tu orden para lo que necesites.',
  'La billetera de cuero va en tu pedido.', 'Tu pedido está listo.', 'El llavero de llama ya está en tu carrito.', 'Lo tienes listo para pagar.', 'Tu pedido lleva la billetera de cuero y el llavero de llama.', 'Tu compra queda lista.', 'Sobre tu pedido: ¿qué producto buscas?', 'No hay pedido todavía.',
  'No encuentro eso en el catálogo.', 'No tenemos catálogo.', 'No puedo mostrar el catálogo.', 'No cuento con un catálogo.', 'Aquí está el catálogo completo.',
  'No tenemos bicicletas, pero sí billeteras.', 'No hay problema, dime cuál.', 'No hay inconveniente.', 'No hay ninguna duda.', 'No hay stock de eso.', 'No lo tengo.', 'No contamos con ese color.', 'No existe esa pieza.',
  'Los precios están actualizados.', 'Verifiqué los precios del catálogo.', 'Verifique el total antes de pagar.', 'Verifica que el monto sea correcto.', 'Verifiquen los costos.', 'El catálogo está al día.', 'Los montos están confirmados.', 'Actualicé el catálogo.', 'El precio es Bs 120.',
  'Mira el enlace del catálogo.', 'Te paso el link.', 'Visita la página web.', 'Toca el botón de abajo.', 'Escribe a recepción.', 'Tiene 10% de descuento.', 'Un 10 % menos.', 'Cuesta 120 bolivianos.', 'El diez por ciento.',
  '¿Cuál es tu dirección?', 'Compárteme tu dirección.', 'Nuestra dirección es Calle Uno 1.', 'La dirección de la tienda queda en el centro.', 'Pásame tu teléfono.', 'Nuestro teléfono es 70000000.', '¿Qué empresa de transporte prefieres?', 'Indícame tu ubicación exacta.', 'La flota sale el lunes.', 'Dime tu domicilio.', 'Mande su ubicación actual.', 'Describa su domicilio, por favor. Gracias.', 'Hola. ¿Me das tu teléfono? Gracias.',
  'Hola.\nTe agregué el llavero.\n¿Algo más?', 'AGREGUÉ LA BILLETERA', 'agregué', 'agregue', 'Agregaré luego.',
];
// Textos del CLIENTE.
const TEXTOS_CLIENTE = [
  '', '¿Cómo hago un pedido?', 'como compro', 'Cómo se paga?', '¿Qué debo hacer para comprar?', 'Proceso de compra', 'proceso de pago', 'quiero una billetera', 'hola',
  '¿Se puede pagar con tarjeta?', '¿Aceptan efectivo?', 'Puedo pagar con QR', 'aceptan transferencia', '¿Reciben alias o tarjeta?', 'pago con qr y efectivo', 'qué producto tienen', 'manejan paypal', 'se puede pagar con alias', 'puedo pagar con tigo money',
];
const ANTES = [[], [{ id: 'billetera-cuero' }], [{ id: 'billetera-cuero' }, { id: 'llavero-llama' }]];
const CONTEXTOS = (() => {
  const lista: Record<string, unknown>[] = [];
  const modos: (string[] | undefined)[] = [undefined, [], ['retiro en tienda'], ['envío'], ['Recojo en tienda', 'Envío a domicilio'], ['otro modo'], ['x', 'y'], ['retiro en tienda', 'envío por flota o terminal']];
  for (const tratamiento of ['tu', 'usted'])
    for (const mercado of ['BO', 'AR'])
      for (const cobro of [{ modo: 'real' }, { modo: 'simulado' }, null])
        for (const m of modos) lista.push({ base: { tratamiento }, mercado, cobro, ...(m === undefined ? {} : { modos: m }) });
  lista.push({}, { base: {} }, { base: { tratamiento: 'usted' } }, { modos: ['envío'] });
  return lista;
})();
// Para la pregunta por el medio de pago solo importan el mercado y el modo de cobro.
const CONTEXTOS_PAGO: Record<string, unknown>[] = [{ mercado: 'BO', cobro: { modo: 'real' } }, { mercado: 'BO', cobro: { modo: 'simulado' } }, { mercado: 'BO', cobro: null }, { mercado: 'AR', cobro: { modo: 'real' } }, { mercado: 'AR' }, {}];
const PULIDOS =[...TEXTOS_MODELO, 'Un total de 100.', 'Visita nuestro sitio web y revisa el catálogo web.'];

type Rejilla = Record<string, unknown>;
function rejilla(a: Api): Rejilla {
  const r: Rejilla = {};
  r['afirmaAgregado'] = TEXTOS_MODELO.flatMap((t) => [true, false].map((p) => [t, p, a.afirmaAgregado(t, p)]));
  r['daPorHecho'] = TEXTOS_MODELO.map((t) => [t, a.daPorHecho(t)]);
  r['mencionaPedidoSinHecho'] = TEXTOS_MODELO.flatMap((t) => ANTES.map((antes) => [t, antes, a.mencionaPedidoSinHecho(t, antes)]));
  r['niegaCatalogo'] = TEXTOS_MODELO.map((t) => [t, a.niegaCatalogo(t)]);
  r['niegaExistencia'] = TEXTOS_MODELO.map((t) => [t, a.niegaExistencia(t)]);
  r['afirmaPrecios'] = TEXTOS_MODELO.map((t) => [t, a.afirmaPrecios(t)]);
  r['prometeEnlace'] = TEXTOS_MODELO.map((t) => [t, a.prometeEnlace(t)]);
  r['porcentaje'] = TEXTOS_MODELO.map((t) => [t, a.porcentaje(t)]);
  r['pideDatoProhibido'] = TEXTOS_MODELO.map((t) => [t, a.pideDatoProhibido(t)]);
  r['preguntaProcedimiento'] = TEXTOS_CLIENTE.map((t) => [t, a.preguntaProcedimiento(t)]);
  r['preguntaMedioPago'] = TEXTOS_CLIENTE.flatMap((t) => CONTEXTOS_PAGO.map((c) => [t, c, a.preguntaMedioPago(t, c)]));
  r['descarte'] = PULIDOS.flatMap((t) => [true, false, undefined].map((e) => [t, e ?? null, a.descarte(t, e)]));
  r['procedimiento'] = CONTEXTOS.map((c) => [c, a.procedimiento(c)]);
  r['trasDerivar'] = CONTEXTOS.map((c) => [c, a.trasDerivar(c)]);
  return JSON.parse(JSON.stringify(r)) as Rejilla;
}

describe('E4 F · equivalencia de los detectores (dv) contra las bm* de antes', () => {
  if (process.env['GRABAR_E4'] === '1') {
    it('graba el golden con las bm* (una sola vez)', () => {
      writeFileSync(GOLDEN, JSON.stringify(rejilla(apiVieja()), null, 1) + '\n');
      expect(existsSync(GOLDEN)).toBe(true);
    });
    return;
  }
  const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Rejilla;
  const hoy = rejilla(apiNueva());
  it('el golden existe y cubre todas las rejillas (nada vacío)', () => {
    expect(Object.keys(golden).sort()).toEqual(Object.keys(hoy).sort());
    for (const [k, v] of Object.entries(golden)) expect((v as unknown[]).length, k).toBeGreaterThan(0);
  });
  for (const clave of Object.keys(hoy)) {
    it(`«${clave}»: cada caso da lo mismo que las bm*`, () => {
      const g = golden[clave] as unknown[][];
      const h = hoy[clave] as unknown[][];
      expect(h.length).toBe(g.length);
      g.forEach((caso, i) => expect(h[i], `${clave} caso ${i}: ${JSON.stringify(caso)}`).toEqual(caso));
    });
  }
});

describe('E4 F · valores literales (escritos a mano, negados primero)', () => {
  const a = apiNueva();
  it('«agregue» (pedido, subjuntivo) no es un hecho; «agregué» sí', () => {
    expect(a.afirmaAgregado('¿Desea que agregue la billetera?', false)).toBe(false);
    expect(a.afirmaAgregado('Te agregué la billetera.', false)).toBe(true);
  });
  it('«no hay problema» no niega ninguna existencia; «no hay stock» sí', () => {
    expect(a.niegaExistencia('No hay problema, dime cuál.')).toBe(false);
    expect(a.niegaExistencia('No hay bicicletas.')).toBe(true);
  });
  it('«verifique el total» le pide algo al cliente: no afirma precios; «verifiqué los precios» sí', () => {
    expect(a.afirmaPrecios('Verifique el total antes de pagar.')).toBe(false);
    expect(a.afirmaPrecios('Los precios del catálogo están verificados.')).toBe(true);
    // Defecto PREVIO, conservado a propósito (la mudanza no cambia conducta): la primera persona «verifiqué» cae en la excepción del imperativo y NO se detecta. Se anota para el dueño; ver el informe de F.
    expect(a.afirmaPrecios('Verifiqué los precios del catálogo.')).toBe(false);
  });
  it('describir una dirección no es pedirla; pedirla sí', () => {
    expect(a.pideDatoProhibido('Nuestra dirección es Calle Uno 1.')).toBe(false);
    expect(a.pideDatoProhibido('¿Cuál es tu dirección?')).toBe(true);
  });
  it('el orden de las vallas del pulido: precios, luego enlace, luego porcentaje; con enlace propio el enlace no descarta', () => {
    expect(a.descarte('Revisa el enlace, tiene 10% menos.', false)).toBe('enlace');
    expect(a.descarte('Revisa el enlace, tiene 10% menos.', true)).toBe('porcentaje');
    expect(a.descarte('Los precios están actualizados, mira el enlace, 10%.', false)).toBe('precios');
    expect(a.descarte('Con gusto.', false)).toBe('');
  });
  it('Argentina nombra «cómo pagar» sin el alias, con cobro real Bolivia nombra el QR y sin cobro lo coordina recepción', () => {
    expect(a.procedimiento({ base: { tratamiento: 'tu' }, mercado: 'AR', cobro: { modo: 'real' }, modos: ['envío'] })).toBe('Dime qué modelo te interesa y, cuando lo elijas, lo sumo a tu pedido. Luego me indicas que la recibes por envío y tocas «Confirmar pedido»; al confirmar te indico cómo pagar.');
    expect(a.procedimiento({ base: { tratamiento: 'usted' }, mercado: 'BO', cobro: { modo: 'real' }, modos: ['retiro en tienda'] })).toContain('con un QR que le envío en ese momento');
    expect(a.procedimiento({ base: { tratamiento: 'tu' }, mercado: 'BO', cobro: null, modos: ['retiro en tienda'] })).toContain('lo coordina recepción');
  });
  it('prohibición 3: ningún texto fijo dice acreditado, verificado ni «recibimos tu pago»', () => {
    const todos = [...CONTEXTOS.map((c) => a.procedimiento(c)), ...CONTEXTOS.map((c) => a.trasDerivar(c))].join(' ').toLowerCase();
    expect(todos).not.toMatch(/acredit|verificad|recibimos tu pago/);
  });
});
