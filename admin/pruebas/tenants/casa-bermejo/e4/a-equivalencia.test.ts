/**
 * E4 · A1 · ENTREGA POR PASOS: la pieza común `modulos/pedidos/entrega-por-pasos.js` (`ep*`) hace lo MISMO que las funciones `bm*` de Casa Bermejo que reemplaza (15/12/2026, sobre origin/main 8ef54c7ba).
 *
 * El «golden» (`a.golden.json`) se grabó UNA SOLA VEZ con `GRABAR_E4=1`, ejecutando las `bm*` reales (`bm-venta.js:76-146, 158-215, 269-306, 392-496, 603-749, 945` y `bm.js:87-103, 114`) sobre un corpus de Bolivia y Argentina,
 * con trato de tú y de usted, con las RUTAS de `septima-ronda.test.ts`. En el CI solo se LEE: la pieza nueva, con las mismas dependencias reales (`vxEntregaDeFicha`, `vxNombreValido`, `vxCiDelTextoDet`, `vxTextoLibreValido`,
 * `vxEsControl`, `vxPuntuarCoincidencias`, `vxParaMemoria`) y con los textos de `a.datos.json`, tiene que dar la misma salida, caso por caso. Si E3 cambiara la conducta de una `bm*`, se vuelve a grabar con la diferencia declarada.
 * Además, valores LITERALES escritos a mano (no salen de ninguna función) para las preguntas y el resumen. Mensajes por conversación: 0 agregados. Datos ficticios: ninguna dirección, teléfono ni documento es real.
 *
 * Para grabar de nuevo: `GRABAR_E4=1 FIRESTORE_EMULATOR_HOST=127.0.0.1:1 npx vitest run --project emulador pruebas/tenants/casa-bermejo/e4/a-equivalencia.test.ts` (desde `admin/`).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cargarFuenteConDatos } from '../datos-del-comercio';
import { RUTAS_COMUNES_E3 } from '../librerias-comunes-e3';

const AQUI = dirname(fileURLToPath(import.meta.url));
const FLUJOS = join(AQUI, '../../../../../Flujos');
const GOLDEN = join(AQUI, 'a.golden.json');
// E4 (integración): los datos de la pieza viven ya en la «Config base» del comercio (`entregaPorPasos` y las frases `entrega*`), no en un fragmento aparte.
const CONFIG = JSON.parse(readFileSync(join(AQUI, '../../../../scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const DATOS = { entregaPorPasos: CONFIG['entregaPorPasos'] as Record<string, unknown> & { listas: { departamento: Record<string, string> } }, frases: Object.fromEntries(Object.entries(CONFIG['frases'] as Record<string, string>).filter(([k]) => k.startsWith('entrega'))) as Record<string, string> };

function armarRutas(base: string[]): string[] {
  const i = base.findIndex((r) => r.endsWith('/casa-bermejo/src/lib/externo-base.js'));
  const ya = new Set(base);
  return [...base.slice(0, i), ...RUTAS_COMUNES_E3.filter((r) => !ya.has(r)), ...base.slice(i)];
}
const RUTAS_BASE = [
  'src/modulos/venta-digital/cobro.js', 'src/modulos/venta-digital/diferencias.js', 'src/modulos/pedidos/comprobante-diferencias.js', 'src/modulos/venta-digital/avisos.js', 'src/modulos/venta-digital/conversacion.js', 'src/modulos/venta-digital/carrito.js', 'src/modulos/venta-digital/catalogo-externo.js',
  'src/core/sin-agente/mensajes.js', 'src/core/texto/filtro-redaccion.js', 'src/core/texto/negativa-sin-respaldo.js', 'src/core/texto/filtro-redaccion-opciones.js', 'src/modulos/venta-digital/texto-del-modelo.js', 'src/core/texto/identidad.js', 'src/modulos/pedidos/confirmar-pedido.js', 'src/modulos/productos/palabra-tolerante.js', 'src/core/texto/utilidades-de-texto.js', 'src/core/texto/celular.js', 'src/modulos/venta-digital/montos-del-texto.js', 'src/modulos/pedidos/pedido-con-qr-abierto.js', 'src/modulos/pedidos/destino-unico.js', 'src/modulos/catalogo-web/moneda-del-carrito.js', 'src/modulos/pedidos/envio.js', 'src/core/conversacion/respuesta-coherente.js', 'src/modulos/pedidos/consultas-del-cliente.js',
  'src/modulos/pedidos/entrega-por-pasos.js', 'clientes/casa-bermejo/src/lib/externo-base.js', 'clientes/casa-bermejo/src/lib/externo-motor.js', 'clientes/casa-bermejo/src/lib/externo-pedido.js', 'clientes/casa-bermejo/src/lib/externo-resolver.js', 'clientes/casa-bermejo/src/lib/externo-modelo.js', 'src/modulos/venta-digital/nodos/_comun.js',
  'src/core/texto/frase.js', 'src/modulos/venta-digital/datos-del-comercio.js',
].map((r) => join(FLUJOS, r));
// E4: las piezas comunes del manifiesto (E3 y E4) van antes de `bm.js`, sin repetir las que la lista ya trae.
const RUTAS = armarRutas(RUTAS_BASE);

/** La función de A1 → la `bm*` que reemplaza. */
const BM: Record<string, string> = {
  esEnvio: 'vxEsEnvio', esRetiro: 'vxEsRetiro', modos: 'vxModos', mezclar: 'vxMezclarEntrega', modoDeBoton: 'vxModoDeBoton', botones: 'vxBotonesDeEntrega', ofreceBotones: 'vxOfreceBotonesDeEntrega', sinConfirmacion: 'vxSinConfirmacion',
  esConsulta: 'vxEsConsulta', fraseDeModo: 'vxFraseDeModo', modoDicho: 'vxModoDicho', ciudadYAclaracion: 'vxCiudadYAclaracion', provinciaCiudadDireccion: 'vxProvinciaCiudadDireccion', entregaDeTurno: 'vxEntregaDeTurno', pidioDato: 'vxPidioDato',
  pasosDe: 'vxPasosDe', datoFalta: 'vxDatoFalta', etiquetaDeDato: 'vxEtiquetaDeDato', pasoActual: 'vxPasoActual', falta: 'vxEntregaFalta', completa: 'vxEntregaCompleta', pide: 'vxPideDeEntrega', preguntaDeDato: 'vxPreguntaDeDato',
  preguntaDelPaso: 'vxPreguntaDelPaso', interactivoDePide: 'vxInteractivoDePide', lugar: 'vxLugarDeEntrega', direccionPedido: 'vxDireccionPedido', datosResumen: 'vxDatosResumen', enmascararDocumento: 'vxEnmascararDocumento',
  enmascararContacto: 'vxEnmascararContacto', entregaTexto: 'vxEntregaTexto', filasDeLista: 'vxFilasDeLista', idDeLista: 'vxIdDeLista', tituloDeId: 'vxTituloDeId',
};
const FUNCIONES = Object.keys(BM);

const lit = (x: unknown): string => JSON.stringify(x);
// La fábrica de dependencias, con las `bm*` REALES como dependencias y los textos de `a.datos.json` (los datos entran como literales JSON: son datos de la prueba, no del cliente).
const EXPR_EP = `EP=(function (F, T, LISTA) {
  return epCrear({
    norm: vcNorm, linea: cbLinea, frase: (c, v) => ctFrase(ctPlantilla(F, c), v === undefined ? {} : v), usted: () => true,
    pasos: () => T.pasos, listas: () => ({ departamento: Object.assign({}, LISTA, { filas: vdDato('departamentos') }) }), modosPorOmision: () => T.modosPorOmision, titulos: () => T.titulos, etiquetas: () => T.etiquetas,
    leyendaSitio: NS_LEYENDA_SITIO, fuerte: vxNd.fuerte, entregaDeFichaBase: vxEntregaDeFicha, paraMemoria: vxParaMemoria,
    nombreValido: vxNombreValido, documentoDelTexto: vxCiDelTextoDet, textoLibreValido: vxTextoLibreValido, esControl: vxEsControl, puntuarCoincidencias: (t, v, s) => vxCz.puntuar(t, v, s),
  });
})(${lit(DATOS.frases)}, ${lit(DATOS.entregaPorPasos)}, ${lit(DATOS.entregaPorPasos.listas.departamento)})`;
const EXPR_CONST_EP = 'EPC=({ ID_RETIRO: EP_ID_RETIRO, ID_ENVIO: EP_ID_ENVIO, ID_CORREGIR: EP_ID_CORREGIR, RE_VERBO_PEDIR: EP_RE_VERBO_PEDIR.source })';
const EXPR_CONST_BM_HISTORICO = 'BMC=({ ID_RETIRO: VX_ID_ENTREGA_RETIRO, ID_ENVIO: VX_ID_ENTREGA_ENVIO, ID_CORREGIR: VX_ID_CORREGIR, RE_VERBO_PEDIR: VX_RE_VERBO_PEDIR.source, TITULO_CORREGIR: VX_TITULO_CORREGIR, MODOS_DEFECTO: VX_MODOS_DEFECTO, PASOS: VX_PASOS_ENTREGA })';
type Fn = (...a: unknown[]) => unknown;
const M = cargarFuenteConDatos<Record<string, any>>(RUTAS, [EXPR_EP, EXPR_CONST_EP]); // eslint-disable-line @typescript-eslint/no-explicit-any
const EP = M['EP'] as Record<string, Fn>;

type Caso = { fn: string; args: unknown[]; out?: unknown };
/** Lo que una función devuelve, como JSON (un error se anota con su mensaje: el error en voz alta también es conducta). */
const salidaDe = (f: Fn, args: unknown[]): unknown => {
  try { const v = f(...args); return v === undefined ? { __indefinido: true } : JSON.parse(JSON.stringify(v)); } catch (e) { return { __error: (e as Error).message }; }
};

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
// EL CORPUS (solo se usa para GRABAR; en el CI se lee el golden)
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
const VENDIBLES = [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', area: 'Accesorios · Billeteras' }, { id: 'llavero-llama', nombre: 'Llavero de llama', area: 'Hogar y oficina · Llaveros' }];
const MODOS = ['recojo en tienda', 'envío'];
const R0 = { modo: 'recojo en tienda' };
const R1 = { ...R0, nombre: 'Ana Pérez' };
const R2 = { ...R1, documento: '4412345' };
const R3 = { ...R2, celular: '71234567' };
const E0 = { modo: 'envío' };
const E1 = { ...E0, departamento: 'dep:cb' };
const E2 = { ...E1, ciudad: 'Quillacollo' };
const E2B = { ...E2, aclaracion: 'oficina Zona Sur' };
const E3 = { ...E2, nombre: 'Ana' };
const E4 = { ...E2, nombre: 'Ana Pérez' };
const E5 = { ...E4, documento: '4412345' };
const E6 = { ...E5, celular: '71234567' };
const A1 = { modo: 'envío', provincia: 'Córdoba' };
const A2 = { ...A1, ciudad: 'Río Cuarto' };
const A3 = { ...A2, direccion: 'Av. Sabattini 1200' };
const A4 = { ...A3, nombre: 'Ana Pérez', documento: '30123456' };
const A5 = { ...A4, celular: '1155\x3551234' };
const MALA = { modo: 'otro', departamento: 'dep:xx', provincia: 'prov:5', ciudad: 'x', nombre: 'Z' };
const ENTREGAS: unknown[] = [undefined, null, {}, 'texto', [], R0, R1, R2, R3, E0, E1, E2, E2B, E3, E4, E5, E6, A1, A2, A3, A4, A5, MALA];
const MERCADOS = ['BO', 'AR'];

function corpus(): Caso[] {
  const casos: Caso[] = [];
  const c = (fn: string, ...args: unknown[]): void => { casos.push({ fn, args }); };

  // El modo
  for (const t of ['envío', 'Envío por flota o terminal', 'retiro en tienda', 'Recojo en tienda', 'domicilio', 'delivery', 'courier', 'encomienda', 'terminal', 'recoger', 'tienda', 'mandarlo', 'tienda con envío', 'otro', '', 'enviar a casa', 'retirar', 'ENVÍO', 'retiro en la terminal']) { c('esEnvio', t); c('esRetiro', t); }
  c('esEnvio', undefined); c('esRetiro', null);
  for (const b of [{ modosDeEntrega: 'Recojo en tienda, Envío' }, { modosDeEntrega: 'REEMPLAZAR_modos' }, {}, null, undefined, { modosDeEntrega: 'a;b; ;c' }, { modosDeEntrega: 'uno,dos,tres,cuatro,cinco,seis,siete,ocho,nueve,diez,once,doce' }, { modosDeEntrega: '   ' }, { modosDeEntrega: 42 }, { modosDeEntrega: 'Retiro <b>en</b> tienda & Envío' }]) c('modos', b);
  const NUEVAS_MODO = [{ modo: 'retiro' }, { modo: 'Envío por flota' }, { modo: 'domicilio' }, { modo: 'recoger en tienda' }, { modo: 'otra cosa' }, { modo: '' }, { nombre: 'Ana Pérez 4412\x3345678' }, { nombre: '  Juan   <b>Pérez</b>  ' }, { documento: 'LP-4412345-1A' }, { documento: '123' },
    { celular: '+591 71234567' }, { celular: '1234' }, { ciudad: 'Cochabamba' }, { ciudad: '4412\x3345678' }, { aclaracion: 'oficina Zona Sur' }, { departamento: 'dep:lp' }, { departamento: '' }, { provincia: 'Córdoba' }, { provincia: 'prov:5' }, { direccion: 'Av. Sabattini 1200' }, { direccion: 'Av 12345678' }, null, undefined, 'x', []];
  for (const a of [{}, R1, E2B, A3]) for (const n of NUEVAS_MODO) c('mezclar', a, n, MODOS);
  c('mezclar', E6, { modo: 'retiro' }, []); c('mezclar', {}, { modo: 'envío' }, ['Flota']);
  const LISTAS_MODOS: unknown[] = [MODOS, [], undefined, null, ['Flota'], ['recojo', 'Envío'], ['Delivery'], ['Tienda'], ['Domicilio', 'Retiro']];
  for (const l of LISTAS_MODOS) { for (const id of ['entrega:retiro', 'entrega:envio', 'entrega:otro', '', undefined, 'pedido:corregir']) c('modoDeBoton', id, l); c('botones', l); }
  for (const l of [MODOS, ['Flota'], []]) for (const e of [undefined, E0, E6]) for (const q of [false, true]) for (const n of [0, 2]) c('ofreceBotones', n, e, 'BO', l, q);

  // Lo que el cliente dice
  const TEXTOS = ['hola', '¿Cuál es el horario?', 'cuanto cuesta el envio', 'donde queda la tienda', 'dónde están', 'mi dirección es Av Corrientes 1234', 'dirección: Calle Sucre 12', 'cuál es su dirección', 'la dirección de la tienda', 'Dirección Av Corrientes 1234',
    'Juan Pérez, CI 4412345, Cochabamba ¿está bien?', 'Juan Pérez, CI 4412345, Cochabamba, ¿correcto?', 'El precio final y el envío se confirman por WhatsApp', 'Hola, quiero consultar por estos productos: total referencial', 'Mi nombre es Hacen Torrez', 'me llamo Ana Pérez',
    'oficina Zona Sur, donde sale a Tarija', 'envío', 'recojo', 'quiero recoger', 'lo recojo en tienda', 'quisiera el envío por favor', 'envíenlo a Cochabamba', 'quiero que me lo envíen a Sucre', 'por la flota', 'ya envio', 'Envío a La Paz, Ana Pérez', 'recojo, Ana Pérez',
    'envio, recojo', 'recojo en la tienda, gracias', 'ok recojo', 'no mejor envío', 'cambio a recojo', 'envío 3', 'envío?', '¿envío?', '', '   ', 'tienen billeteras', 'hay stock', 'puedo pagar con tarjeta', 'cuanto tarda', 'garantía', 'Cochabamba', 'Ana Pérez', 'domicilio en Sucre',
    'quiero un envio por favor y que llegue rapido a mi casa', 'ahora mejor retiro', 'retirarlo', 'lo voy a recoger yo', 'terminal', 'a nombre de Ana', 'uno, dos', 'recojo; envío', 'Envío a Cochabamba, Oruro'];
  for (const t of TEXTOS) {
    c('sinConfirmacion', t); c('esConsulta', t); c('fraseDeModo', t); c('fraseDeModo', t, false); c('fraseDeModo', t, true);
    for (const l of [MODOS, ['Flota', 'Tienda']]) for (const e of [false, true, undefined]) c('modoDicho', t, l, e);
  }
  for (const t of [undefined, null, 5]) { c('sinConfirmacion', t); c('esConsulta', t); c('fraseDeModo', t); }

  // Ciudad, aclaración, provincia
  const CIUDADES = ['Cochabamba', 'Cochabamba, oficina Zona Sur', 'oficina Zona Sur', ', agencia Centro', 'Departamento', 'Provincia:', 'Santa Cruz 123', 'Efectivo', 'Gracias', 'Cuero', 'Billeteras', 'envío', 'flota', 'La Paz\nagencia Centro', 'Tarija, 4412345', 'Tarija; terminal de buses',
    'quiero pagar', 'una persona', 'Quillacollo', 'Río Cuarto', 'Cochabamba, envío por flota', 'Sucre, retiro', 'Oruro,', '', ' ', 'x', 'Cochabamba, ¿está bien?', 'Cochabamba sucursal Norte', 'Ciudad', 'Potosí, ci 4412345', 'Santa Cruz de la Sierra, Av. Banzer km 5', 'tarjeta', 'Montero, gracias'];
  for (const t of CIUDADES) { c('ciudadYAclaracion', t, VENDIBLES); c('ciudadYAclaracion', t); }
  const TRAMOS = ['Córdoba, Río Cuarto, Av. Sabattini 1200', 'Córdoba, Río Cuarto, Av. Sabattini 1200, piso 2', 'Córdoba', 'Córdoba, Río Cuarto', 'Córdoba;Río Cuarto;Av. Sabattini 1200', 'Córdoba\nRío Cuarto\nAv. Sabattini 1200', 'Av. Sabattini 1200', 'Río Cuarto', 'gracias', 'Córdoba, Río Cuarto, 12345678', '', ',,', 'Córdoba, Efectivo, Av. Sabattini 1200', 'Salta, Salta capital, calle Mitre 55, 3 piso'];
  for (const t of TRAMOS) for (const p of [['provincia', 'ciudad', 'direccion'], ['ciudad', 'direccion'], ['direccion'], ['provincia'], ['ciudad'], ['provincia', 'direccion'], []]) c('provinciaCiudadDireccion', t, p, VENDIBLES);

  // La entrega de este turno
  const CTX: { antes: unknown; st: Record<string, unknown> }[] = [
    { antes: {}, st: { modoPedido: true, mercado: 'BO' } },
    { antes: R0, st: { esperaNombre: true, esperaDocumento: true, mercado: 'BO' } },
    { antes: R1, st: { esperaDocumento: true, mercado: 'BO' } },
    { antes: R2, st: { esperaCelular: true, mercado: 'BO' } },
    { antes: E0, st: { esperaDepartamento: true, mercado: 'BO' } },
    { antes: E1, st: { esperaCiudad: true, mercado: 'BO' } },
    { antes: E2, st: { esperaNombre: true, esperaDocumento: true, esperaCelular: true, mercado: 'BO' } },
    { antes: E0, st: { esperaProvincia: true, esperaCiudad: true, esperaDireccion: true, mercado: 'AR' } },
    { antes: A2, st: { esperaDireccion: true, mercado: 'AR' } },
    { antes: A3, st: { esperaNombre: true, esperaDocumento: true, esperaCelular: true, mercado: 'AR' } },
    { antes: { ...R0, celular: '71234567' }, st: { esperaDocumento: true, esperaNombre: true, mercado: 'BO' } },
    { antes: {}, st: { mercado: 'BO' } },
  ].map((x) => ({ antes: x.antes, st: { ...x.st, vendibles: VENDIBLES } }));
  const TURNO = ['Ana Pérez', 'Ana Pérez 4412345', 'Ana Pérez, CI 4412345', 'CI 4412345', '4412345', 'Ana Pérez 4412345 cel 71234567', 'cel 71234567', '71234567', 'Cochabamba', 'Cochabamba, oficina Zona Sur', 'La Paz', 'recojo', 'envío', 'Envío a Cochabamba',
    'Recojo, Ana Pérez', '¿Cuál es el horario?', 'Gracias', 'Córdoba, Río Cuarto, Av. Sabattini 1200', 'Av. Sabattini 1200', 'Ana pérez', 'ya te paso', 'mi carnet es 1234567', 'El precio final y el envío se confirman por WhatsApp', 'Cuero', 'Ana Pérez DNI 30123456',
    'Juan Pérez, CI 4412345, Cochabamba ¿está bien?', 'Ana Pérez, 71234567, 4412345', 'Cochabamba, Oruro', 'Santa Cruz, Potosí', 'juan.perez.com 4412345', 'recojo, Ana Pérez, cel 71234567, CI 4412345'];
  const NUEVAS = [{}, { nombre: 'Ana Pérez' }, { nombre: 'Ana Pérez', documento: '4412345' }, { modo: 'envío', nombre: 'Juan' }, { nombre: 'Ana pérez', documento: '4412345' }, { nombre: 'Otra Persona', documento: '9999999' }, 'x', null];
  // El catálogo (`vendibles`) solo viaja en la mitad de los casos (el golden pesa menos): sin él, el nombre no se compara con piezas.
  CTX.forEach((cx, i) => TURNO.forEach((t, j) => c('entregaDeTurno', NUEVAS[(i + j) % NUEVAS.length], cx.antes, t, j % 7 === 0 ? [] : MODOS, j % 2 === 0 ? cx.st : { ...cx.st, vendibles: undefined })));
  c('entregaDeTurno', {}, {}, 'hola', MODOS, null); c('entregaDeTurno', {}, {}, 'envío', ['Flota'], { modoPedido: true });

  const ASISTENTE = ['¿A nombre de quién retira el pedido?', 'Indíqueme el número de cédula de identidad (CI) de esa persona.', 'a nombre de Ana', 'Nombre: Ana', 'Por favor indíqueme la ciudad', 'Ciudad: La Paz', '¿A qué departamento va su envío? Elíjalo de la lista.',
    'Dirección de entrega: Calle 1', 'Indíqueme su número de celular 📱', 'Para el envío, indíqueme en un mensaje la provincia, la ciudad y la dirección de entrega, separadas por comas.', 'Si quiere, agregue una aclaración (por ejemplo «oficina Zona Sur»), separada con una coma.', '', undefined,
    'Su pedido: documento 4412345. Gracias.', 'Pásame tu nombre completo', 'Escríbala, por favor. Provincia?'];
  for (const t of ASISTENTE) for (const k of ['nombre', 'ciudad', 'departamento', 'provincia', 'direccion', 'aclaracion', 'documento', 'celular', 'otro']) c('pidioDato', t, k);

  // Los pasos y las preguntas
  const TABLA = { retiro: [['nombre']], envio_BO: [['ciudad'], ['nombre', 'documento']], envio_AR: [['provincia'], ['ciudad', 'direccion']] };
  for (const e of ENTREGAS) for (const m of MERCADOS) {
    c('pasoActual', e, m); c('falta', e, m); c('completa', e, m); c('pide', e, m); c('pasoActual', e, m, TABLA); c('falta', e, m, TABLA); c('completa', e, m, TABLA); c('pide', e, m, TABLA);
    for (const u of [true, false, null]) c('preguntaDelPaso', e, m, null, u);
    c('preguntaDelPaso', e, m);   // sin trato dicho: el del comercio (usted)
    c('preguntaDelPaso', e, m, TABLA, true); c('preguntaDelPaso', e, m, TABLA, false);
    c('lugar', e, m); c('direccionPedido', e, m);
    c('datosResumen', e, m); c('datosResumen', e, m, 'Calle Sucre 12', 'https://maps.example.test/abc');
  }
  for (const e of ENTREGAS) { c('entregaTexto', e); c('entregaTexto', e, true); }
  for (const m of MERCADOS) for (const modo of ['recojo en tienda', 'envío', '', 'otro']) { c('pasosDe', modo, m); c('pasosDe', modo, m, TABLA); }
  c('datosResumen', E6, 'BO', '   ', ''); c('datosResumen', R3, 'AR', 'Calle Sucre 12');
  for (const e of [R0, R3, E2, E4, A2, MALA]) for (const m of MERCADOS) {
    for (const dato of ['nombre', 'documento', 'celular', 'departamento', 'provincia', 'ciudad', 'direccion', 'aclaracion', 'modo', 'otro']) {
      const completa = { modo: '', departamento: '', provincia: '', ciudad: '', direccion: '', aclaracion: '', nombre: '', documento: '', celular: '', ...e };
      c('datoFalta', dato, completa, m); c('etiquetaDeDato', dato, completa, m);
      for (const u of [true, false, null]) c('preguntaDeDato', dato, completa, m, u);
      c('preguntaDeDato', dato, completa, m);
    }
  }
  c('pasoActual', E3, 'AR'); c('pasoActual', { modo: 'envío', nombre: 'Ana Pérez' }, 'BO');
  for (const p of [['departamento'], ['ciudad'], [], ['departamento', 'ciudad'], null, undefined, 'departamento', ['nombre']]) c('interactivoDePide', p);
  for (const dato of ['departamento', 'provincia', '', undefined]) c('filasDeLista', dato);
  for (const id of ['dep:lp', 'dep:cb', 'dep:xx', '', undefined, 5]) { c('idDeLista', 'departamento', id); c('idDeLista', 'provincia', id); c('tituloDeId', id); }
  for (const t of ['Su CI es 4.412.345 y su celular 712 34567', 'documento 4412345, cel 71234567', 'sin datos', '', undefined, 'LP4412345-1A y 4412345']) {
    for (const doc of ['4412345', 'LP4412345-1A', '123', '', undefined, '4.412.345']) c('enmascararDocumento', t, doc);
    c('enmascararContacto', t, R3, E6); c('enmascararContacto', t, {}, A5); c('enmascararContacto', t, undefined, undefined); c('enmascararContacto', t, E6, A5);
  }
  return casos;
}

const roundtrip = (x: unknown): unknown[] => JSON.parse(JSON.stringify(x, (_k, v) => (v === undefined ? null : v))) as unknown[];

type Golden = { base: string; constantes: unknown; casos: { fn: string; args: unknown[]; out: unknown }[] };
function grabar(): void {
  throw new Error('El golden de A1 ya no se puede regrabar: las bm* originales fueron reemplazadas por envolturas de la pieza (se grabó con origin/main 8ef54c7ba).');
  // eslint-disable-next-line no-unreachable
  const casos = corpus().map((cs) => {
    const args = roundtrip(cs.args);   // lo que se graba es lo que se reproduce: un `undefined` suelto queda `null`
    // Un `usted` omitido se graba como argumento que falta (no como `null`): así la prueba reproduce «sin trato» tal cual.
    return { fn: cs.fn, args, out: salidaDe(M[BM[cs.fn]!] as Fn, args) };
  });
  const lineas = casos.map((x) => '    ' + JSON.stringify(x));
  writeFileSync(GOLDEN, '{\n  "base": "origin/main 8ef54c7ba (bm-venta.js 2291 líneas, bm.js 311)",\n  "constantes": ' + 'null' + ',\n  "casos": [\n' + lineas.join(',\n') + '\n  ]\n}\n');
}
if (process.env['GRABAR_E4'] === '1') grabar();
const G = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Golden;

describe('E4 A1. el golden tiene con qué comparar', () => {
  it('cada función de la API tiene casos, de Bolivia y de Argentina, con tú y con usted', () => {
    for (const fn of FUNCIONES) expect(G.casos.filter((x) => x.fn === fn).length, fn).toBeGreaterThan(2);
    const pp = G.casos.filter((x) => x.fn === 'preguntaDelPaso');
    for (const m of MERCADOS) for (const u of [true, false]) expect(pp.some((x) => x.args[1] === m && x.args[3] === u), `${m} usted=${u}`).toBe(true);
    expect(G.casos.length).toBeGreaterThan(1500);
  });
  it('NEGADO: el golden no está vacío ni lleno de errores: la mayoría de las salidas son valores', () => {
    const errores = G.casos.filter((x) => typeof x.out === 'object' && x.out !== null && '__error' in (x.out as object));
    expect(errores.length).toBeLessThan(G.casos.length / 10);
  });
});

describe('E4 A1. la pieza `ep*` da EXACTAMENTE lo que daban las `bm*` de Casa Bermejo (golden)', () => {
  for (const fn of FUNCIONES) {
    it(`${fn}: ${G.casos.filter((x) => x.fn === fn).length} casos`, () => {
      for (const cs of G.casos.filter((x) => x.fn === fn)) {
      // DIFERENCIA DECLARADA (batería de Silvana, CB-34, 19/12/2026): en Argentina el resumen del envío dice «• Recibe: <nombre>» (dato `entregaResumenRecibeAR`) en vez de «• Recoge el envío: <nombre>»; Bolivia y el retiro no cambian.
      const esperado = fn === 'datosResumen' && cs.args[1] === 'AR' && typeof cs.out === 'string' ? cs.out.replace('• Recoge el envío: ', '• Recibe: ') : cs.out;
      expect(salidaDe(EP[fn] as Fn, cs.args), `${fn}(${JSON.stringify(cs.args)})`).toEqual(esperado);
      }
    });
  }
  it('las constantes y los datos son los mismos: ids de los botones, título «Corregir», modos por omisión, tabla de pasos, léxico del verbo de pedir', () => {
    const k = G.constantes as Record<string, unknown>;
    const e = M['EPC'] as Record<string, unknown>;
    for (const n of ['ID_RETIRO', 'ID_ENVIO', 'ID_CORREGIR', 'RE_VERBO_PEDIR']) expect(e[n], n).toBe(k[n]);
    expect(DATOS.entregaPorPasos['titulos']).toMatchObject({ corregir: k['TITULO_CORREGIR'] });
    expect(DATOS.entregaPorPasos['modosPorOmision']).toEqual(k['MODOS_DEFECTO']);
    expect(DATOS.entregaPorPasos['pasos']).toEqual(k['PASOS']);
  });
});

describe('E4 A1. valores LITERALES escritos a mano (no salen de ninguna función)', () => {
  const E = (x: Record<string, string>) => ({ modo: '', departamento: '', provincia: '', ciudad: '', direccion: '', aclaracion: '', nombre: '', documento: '', celular: '', ...x });
  it('Bolivia, trato de usted: las preguntas del envío, de a un paso', () => {
    expect(EP['preguntaDelPaso']!(E({ modo: 'envío' }), 'BO', null, true)).toBe('¿A qué departamento va su envío? Elíjalo de la lista.');
    expect(EP['preguntaDelPaso']!(E({ modo: 'envío', departamento: 'dep:cb' }), 'BO', null, true)).toBe('¿Cuál es la ciudad de destino? Escríbala, por favor. Si quiere, agregue una aclaración (por ejemplo «oficina Zona Sur»), separada con una coma.');
    expect(EP['preguntaDelPaso']!(E({ modo: 'envío', departamento: 'dep:cb', ciudad: 'Quillacollo' }), 'BO', null, true)).toBe('Para coordinar la entrega, por favor indíqueme estos 3 datos de la persona que va a recoger el pedido 📝:\n• Nombre completo\n• Número de CI\n• Número de celular');
  });
  it('Bolivia, trato de tú: las mismas preguntas, en tú', () => {
    expect(EP['preguntaDelPaso']!(E({ modo: 'envío' }), 'BO', null, false)).toBe('¿A qué departamento va tu envío? Elígelo de la lista.');
    expect(EP['preguntaDelPaso']!(E({ modo: 'recojo en tienda' }), 'BO', null, false)).toBe('Para coordinar la entrega, por favor pásame estos 3 datos de la persona que va a recoger el pedido 📝:\n• Nombre completo\n• Número de CI\n• Número de celular');
  });
  it('Argentina: una sola pregunta con la provincia, la ciudad y la dirección; después, el DNI', () => {
    expect(EP['preguntaDelPaso']!(E({ modo: 'envío' }), 'AR', null, true)).toBe('Para el envío, indíqueme en un mensaje la provincia, la ciudad y la dirección de entrega, separadas por comas.');
    expect(EP['preguntaDelPaso']!(E({ modo: 'envío', provincia: 'Córdoba', ciudad: 'Río Cuarto', direccion: 'Av. Sabattini 1200', nombre: 'Ana Pérez' }), 'AR', null, false)).toBe('Ya anoté a Ana Pérez 👍\nSolo me faltan estos 2 datos para completar el registro: número de DNI y número de celular.');
  });
  it('el resumen y la dirección del pedido, con el documento de cada país', () => {
    expect(EP['datosResumen']!(E({ modo: 'envío', departamento: 'dep:cb', ciudad: 'Quillacollo', nombre: 'Ana Pérez', documento: '4412345' }), 'BO')).toBe('Datos de entrega:\n• Entrega: envío\n• Recoge el envío: Ana Pérez\n• CI: 4412345\n• Departamento: Cochabamba\n• Ciudad: Quillacollo');
    expect(EP['datosResumen']!(E({ modo: 'recojo en tienda', nombre: 'Ana Pérez', documento: '30123456', celular: '1155\x3551234' }), 'AR', ' Calle Sucre 12 ', '')).toBe('Datos de entrega:\n• Entrega: recojo en tienda\n• Retira: Ana Pérez\n• DNI: 30123456\n• Celular: 1155\x3551234\n• Retira en: Calle Sucre 12');
    expect(EP['direccionPedido']!(E({ modo: 'recojo en tienda', nombre: 'Ana Pérez', documento: '4412345' }), 'BO')).toBe('Retira Ana Pérez, CI 4412345');
    expect(EP['entregaTexto']!(E({}), false)).toBe('a coordinar');
    expect(EP['enmascararDocumento']!('Su CI es 4.412.345', '4412345')).toBe('Su CI es [CI]');
  });
  it('NEGADO: un botón con un id inventado no escribe ningún modo, y una consulta nunca es un dato', () => {
    expect(EP['modoDeBoton']!('entrega:inventado', ['recojo en tienda', 'envío'])).toBe('');
    expect(EP['esConsulta']!('¿Cuál es el horario?')).toBe(true);
    expect((EP['entregaDeTurno']!({}, {}, 'cuanto cuesta el envio', ['recojo en tienda', 'envío'], { modoPedido: true, mercado: 'BO' }) as { entrega: unknown; consulta: boolean }).consulta).toBe(true);
  });
});
