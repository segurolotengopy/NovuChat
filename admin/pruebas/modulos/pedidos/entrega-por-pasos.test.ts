/**
 * MÓDULO PEDIDOS · ENTREGA POR PASOS (`Flujos/src/modulos/pedidos/entrega-por-pasos.js`, prefijo `ep`), E4 A1 (16/12/2026). Prueba UNITARIA con datos NEUTROS: ningún texto, nombre ni dato de un cliente.
 * Los textos son los de `a.datos.json` reducidos a su clave (cada frase sale como «clave» más sus marcadores), para demostrar que lo que ve el cliente es dato del tenant y no está en la pieza.
 * Las dependencias (`d`) son dobles simples: lo que importa es la lógica de los pasos. La equivalencia con Casa Bermejo está en `pruebas/tenants/casa-bermejo/e4/a-equivalencia.test.ts`.
 * Cada regla trae su caso NEGADO. Mensajes por conversación: 0 agregados.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { leerFuentes } from '../../core/fuente-vm';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '../../../..');
const PIEZA = 'Flujos/src/modulos/pedidos/entrega-por-pasos.js';
const FUENTES = ['Flujos/src/core/texto/frase.js', 'Flujos/src/core/texto/celular.js', 'Flujos/src/core/texto/utilidades-de-texto.js', 'Flujos/src/modulos/pedidos/destino-unico.js', PIEZA];
// Los datos de ejemplo de la pieza son los de Casa Bermejo (E4: viven ya en su «Config base»: `entregaPorPasos` y las frases `entrega*`).
const CONFIG_BERMEJO = JSON.parse(readFileSync(join(AQUI, '../../../scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as { entregaPorPasos: Record<string, unknown>; frases: Record<string, string> };
const DATOS = { entregaPorPasos: CONFIG_BERMEJO.entregaPorPasos, frases: Object.fromEntries(Object.entries(CONFIG_BERMEJO.frases).filter(([k]) => k.startsWith('entrega'))) as Record<string, string> };

/** Cada frase del dato, reducida a «clave» + sus marcadores: el texto real no entra a esta prueba. */
const FRASES_NEUTRAS = Object.fromEntries(Object.entries(DATOS.frases).map(([k, v]) => [k, '«' + k + '»' + (v.match(/\{[A-Z][A-Z0-9_]*\}/g) ?? []).map((m) => ' ' + m).join('')]));
const PASOS = { retiro: [['nombre', 'documento', 'celular']], envio_BO: [['departamento'], ['ciudad', 'aclaracion'], ['nombre', 'documento', 'celular']], envio_AR: [['provincia', 'ciudad', 'direccion'], ['nombre', 'documento', 'celular']] };
const ETIQUETAS = Object.fromEntries(Object.keys(DATOS.entregaPorPasos['etiquetas'] as object).map((k) => [k, 'ETQ-' + k]));
const BASE = { frases: FRASES_NEUTRAS, pasos: PASOS, etiquetas: ETIQUETAS, modos: ['recoger aqui', 'enviar'], titulos: { retiro: 'T-R', envio: 'T-E', corregir: 'T-C' }, lista: { boton: 'B-L', titulo: 'T-L', filas: [['a1', 'Zona Uno'], ['b2', 'Zona Dos']] } };

/** Los dobles de `d`: un normalizador, una ficha y validadores mínimos (letras y espacios para el nombre; cinco o más cifras para el documento). */
const DOBLES = String.raw`
const ND_NO_NOMBRE_COMUN = new Set(['ya', 'gracias']);
const ND_NO_NOMBRE_FUERTE = new Set(['pagar', 'efectivo']);
function nNorm(t) { return String(t === undefined || t === null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
function nLinea(t, max) { const s = String(t === undefined || t === null ? '' : t).replace(/[<>&]/g, '').replace(/\s+/g, ' ').trim(); return s.length > max ? s.slice(0, max) : s; }
function nFicha(v) {
  const e = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const s = (x) => (typeof x === 'string' ? x.trim().slice(0, 120) : '');
  const modo = s(e.modo); const ret = /\b(recoger|recojo|retiro)\b/.test(nNorm(modo));
  return { modo: modo, departamento: ret ? '' : (['a1', 'b2'].includes(e.departamento) ? e.departamento : ''), provincia: ret ? '' : s(e.provincia), ciudad: ret ? '' : s(e.ciudad), direccion: ret ? '' : s(e.direccion), aclaracion: ret ? '' : s(e.aclaracion), nombre: s(e.nombre), documento: s(e.documento), celular: s(e.celular) };
}
function nDoc(t, acepta) { const m = /\b(\d{5,13})\b/.exec(String(t)); const rot = /\b(ci|dni)\b/i.test(String(t)); return m && (acepta === true || rot) ? { valor: m[1], rotulado: rot } : { valor: '', rotulado: false }; }
function nNombre(v) { return typeof v === 'string' && /^[\p{L} ]{2,60}$/u.test(v.trim()) && !ND_NO_NOMBRE_FUERTE.has(nNorm(v)) ? v.trim() : ''; }
function nLibre(t, max) { const s = String(t).trim(); return s.length >= 2 && s.length <= max && !/\d{5,}/.test(s) && /\p{L}/u.test(s) ? s : ''; }
function nCrear(o) {
  return epCrear({
    norm: nNorm, linea: nLinea, frase: (c, v) => ctFrase(ctPlantilla(o.frases, c), v === undefined ? {} : v), usted: () => o.usted !== false,
    pasos: () => o.pasos, listas: () => ({ departamento: o.lista }), modosPorOmision: () => o.modos, titulos: () => o.titulos, etiquetas: () => o.etiquetas,
    leyendaSitio: o.leyenda || /precio final y el envio se confirman/gi, entregaDeFichaBase: nFicha, paraMemoria: (t) => String(t).replace(/\d{5,}/g, '#'),
    nombreValido: nNombre, documentoDelTexto: nDoc, textoLibreValido: nLibre, esControl: (t) => ['gracias', 'pagar'].includes(nNorm(t)),
    puntuarCoincidencias: (t, v) => v.filter((p) => nNorm(t).includes(nNorm(p.nombre))), fuerte: o.fuerte,
  });
}
`;
const cargar = (extra = ''): { crear: (o: Record<string, unknown>) => Record<string, (...a: unknown[]) => any>; EPC: Record<string, unknown>; raw: Record<string, any> } => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = vm.runInNewContext(`${leerFuentes(FUENTES.map((f) => join(RAIZ, f)))}\n${DOBLES}\n${extra}\n({ crear: nCrear, EPC: ({ EP_ID_RETIRO, EP_ID_ENVIO, EP_ID_CORREGIR, EP_RE_VERBO_PEDIR }), raw: ({ epCrear }) });`, Object.create(null)) as { crear: (o: unknown) => unknown; EPC: Record<string, unknown>; raw: Record<string, unknown> };
  return r as never;
};
const V = cargar();
const nuevo = (o: Record<string, unknown> = {}) => V.crear({ ...BASE, ...o });
const ep = nuevo();
const E = (x: Record<string, string>) => ({ modo: '', departamento: '', provincia: '', ciudad: '', direccion: '', aclaracion: '', nombre: '', documento: '', celular: '', ...x });
const ret = 'recoger aqui';
const env = 'enviar';

describe('la pieza no sabe de ningún cliente ni de ninguna `bm*` (cabecera y código)', () => {
  const fuente = readFileSync(join(RAIZ, PIEZA), 'utf8');
  it('NEGADO: no llama a una función `bm*`, no nombra a un cliente, no usa red, reloj ni `require`', () => {
    expect(/\bbm[A-Z_]/.test(fuente.replace(/\/\/.*$/gm, ''))).toBe(false);
    for (const prohibido of [/\brequire\s*\(/, /\bfetch\s*\(/, /\bnew Date\b|\bDate\.now\b/, /\bMath\.random\b/, /\bBuffer\b/, /\bprocess\./, /\bsetTimeout\b/]) expect(prohibido.test(fuente.replace(/\/\/.*$/gm, '')), String(prohibido)).toBe(false);
    expect(/bermejo/i.test(fuente)).toBe(false);
  });
  it('la cabecera declara zona, dependencias, datos, «mensajes por conversación: 0» y «sin texto ni nombre de cliente»', () => {
    const cab = fuente.split('const EP_ID_RETIRO')[0]!;
    for (const f of [/Zona: MÓDULO/, /Se pega DESPUÉS de/, /Datos que lee/, /Mensajes por conversación: 0 agregados/, /Sin texto ni nombre de cliente/]) expect(f.test(cab), String(f)).toBe(true);
  });
  it('NEGADO: ningún texto de pregunta o de resumen está escrito en la pieza (todo sale de las frases del tenant)', () => {
    const codigo = fuente.replace(/\/\/.*$/gm, '');
    for (const t of ['Indíqueme', 'Indícame', 'Datos de entrega', '¿A qué departamento', 'Solo me falta', 'Recojo en tienda', 'Elegir departamento', 'Retira en', 'a coordinar']) expect(codigo.includes(t), t).toBe(false);
  });
  it('los ids de los botones y el léxico del verbo de pedir son constantes de la pieza', () => {
    expect(V.EPC['EP_ID_RETIRO']).toBe('entrega:retiro');
    expect(V.EPC['EP_ID_ENVIO']).toBe('entrega:envio');
    expect(V.EPC['EP_ID_CORREGIR']).toBe('pedido:corregir');
    expect((V.EPC['EP_RE_VERBO_PEDIR'] as RegExp).test('indiqueme su nombre')).toBe(true);
  });
});

describe('errores en voz alta: nada se completa en silencio', () => {
  it('NEGADO: sin `d`, o sin una de sus funciones, no se crea', () => {
    expect(() => V.raw['epCrear'](undefined)).toThrow(/falta la fábrica/);
    expect(() => V.raw['epCrear']({ leyendaSitio: /x/g })).toThrow(/falta d\.norm/);
    expect(() => V.raw['epCrear']({ norm: () => '' })).toThrow(/falta d\.linea/);
  });
  it('NEGADO: `d.fuerte`, si viene, debe ser un Set; un arreglo o un texto no se acepta', () => {
    expect(() => nuevo({ fuerte: ['pagar'] })).toThrow(/d\.fuerte/);
    expect(() => nuevo({ fuerte: 'pagar' })).toThrow(/d\.fuerte/);
    expect(() => nuevo({ fuerte: new Set(['pagar']) })).not.toThrow();
  });
  it('`d.fuerte` suma las palabras del comercio: un rótulo fuerte rechaza la ciudad; sin él, la acepta', () => {
    const con = nuevo({ fuerte: new Set(['rotulo']) });
    const sin = nuevo();
    expect(con.ciudadYAclaracion('rotulo', [])).toEqual({ ciudad: '', aclaracion: '' });
    expect(sin.ciudadYAclaracion('rotulo', [])).toEqual({ ciudad: 'rotulo', aclaracion: '' });
  });
  it('NEGADO: la leyenda del sitio sin la marca «g» (reemplazaría solo la primera) no se acepta', () => {
    expect(() => nuevo({ leyenda: /x/i })).toThrow(/marca «g»/);
  });
  it('NEGADO: una frase, una etiqueta o un título que falta lanza, con su nombre', () => {
    const { entregaPregunta_ciudadUsted: _quitada, ...sin } = FRASES_NEUTRAS as Record<string, string>;
    expect(() => nuevo({ frases: sin }).preguntaDeDato('ciudad', E({ modo: env }), 'BO', true)).toThrow(/entregaPregunta_ciudadUsted/);
    expect(() => nuevo({ etiquetas: {} }).falta(E({ modo: env }), 'BO')).toThrow(/Falta la etiqueta/);
    expect(() => nuevo({ titulos: {} }).botones([ret, env])).toThrow(/Falta el título/);
  });
  it('NEGADO: una tabla de pasos incompleta, una lista mal formada o modos vacíos lanzan', () => {
    expect(() => nuevo({ pasos: { retiro: [['nombre']] } }).pasoActual(E({ modo: ret }), 'BO')).toThrow(/entregaPorPasos\.pasos\.envio_BO/);
    expect(() => nuevo({ lista: { boton: 'x', titulo: 'y', filas: [['Mayúscula', 'Zona']] } }).filasDeLista('departamento')).toThrow(/Falta la lista «departamento»/);
    expect(() => nuevo({ lista: { boton: '', titulo: 'y', filas: [['a1', 'Zona']] } }).interactivoDePide(['departamento'])).toThrow(/Falta la lista/);
    expect(() => nuevo({ modos: [] }).modos({})).toThrow(/modosPorOmision/);
  });
});

describe('el modo de entrega: solo por botón o por frase inequívoca, y siempre uno de la lista', () => {
  it('un botón escribe el modo de la lista; un id inventado, o un modo que el comercio no ofrece, no escribe nada', () => {
    expect(ep.modoDeBoton('entrega:retiro', [ret, env])).toBe(ret);
    expect(ep.modoDeBoton('entrega:envio', [ret, env])).toBe(env);
    expect(ep.modoDeBoton('entrega:inventado', [ret, env])).toBe('');
    expect(ep.modoDeBoton('entrega:envio', [ret])).toBe('');
    expect(ep.modoDeBoton('entrega:envio', undefined)).toBe(env);   // sin lista, los modos por omisión
  });
  it('los botones son solo los que el comercio puede cumplir, con el título del dato', () => {
    expect(ep.botones([ret, env])).toEqual([{ id: 'entrega:retiro', title: 'T-R' }, { id: 'entrega:envio', title: 'T-E' }]);
    expect(ep.botones([env])).toEqual([{ id: 'entrega:envio', title: 'T-E' }]);
    expect(ep.botones(['otra cosa'])).toEqual([]);
  });
  it('ofrece los botones solo si falta únicamente el modo, hay piezas y no hay un QR abierto', () => {
    expect(ep.ofreceBotones(1, E({}), 'BO', [ret, env], false)).toBe(true);
    expect(ep.ofreceBotones(0, E({}), 'BO', [ret, env], false)).toBe(false);
    expect(ep.ofreceBotones(1, E({}), 'BO', [ret, env], true)).toBe(false);
    expect(ep.ofreceBotones(1, E({ modo: env }), 'BO', [ret, env], false)).toBe(false);
    expect(ep.ofreceBotones(1, E({}), 'BO', ['otra cosa'], false)).toBe(false);
  });
  it('la frase inequívoca es el mensaje ENTERO: una frase que solo CONTIENE «envío» no cambia el modo, y una con «?» o con cifras tampoco', () => {
    expect(ep.fraseDeModo('recojo')).toBe('retiro');
    expect(ep.fraseDeModo('quiero el envio por favor')).toBe('envio');
    expect(ep.fraseDeModo('el envio cuesta mucho para mi')).toBe('');
    expect(ep.fraseDeModo('envio?')).toBe('');
    expect(ep.fraseDeModo('envio 3')).toBe('');
    expect(ep.modoDicho('lo recojo yo mismo el martes', [ret, env], false)).toBe('');
    expect(ep.modoDicho('envio', [ret, env], false)).toBe(env);
  });
  it('dentro de un mensaje de datos, un tramo que es la frase fija el modo; dos modos distintos no fijan ninguno', () => {
    expect(ep.modoDicho('recojo, Ana Pérez', [ret, env], true)).toBe(ret);
    expect(ep.modoDicho('recojo, Ana Pérez', [ret, env], false)).toBe('');
    expect(ep.modoDicho('recojo, envio', [ret, env], true)).toBe('');
  });
  it('«modos» lee la lista del comercio, y sin lista o con el marcador usa los de por omisión', () => {
    expect(ep.modos({ modosDeEntrega: 'Uno, Dos' })).toEqual(['Uno', 'Dos']);
    expect(ep.modos({ modosDeEntrega: 'REEMPLAZAR_modos' })).toEqual([ret, env]);
    expect(ep.modos(null)).toEqual([ret, env]);
    expect(ep.modos({ modosDeEntrega: 7 })).toEqual([ret, env]);
  });
  it('mezclar: el texto libre del cliente nunca es el modo; un número largo no entra a un texto libre; lo vacío no pisa lo sabido', () => {
    expect(ep.mezclar({}, { modo: 'pasen por mi casa' }, [ret, env]).modo).toBe('');
    expect(ep.mezclar({}, { modo: 'domicilio' }, [ret, env]).modo).toBe(env);
    expect(ep.mezclar(E({ modo: env }), { ciudad: '4412\x3345678' }, [ret, env]).ciudad).toBe('');
    expect(ep.mezclar(E({ modo: env, ciudad: 'Villa Uno' }), { ciudad: '' }, [ret, env]).ciudad).toBe('Villa Uno');
    expect(ep.mezclar({}, { nombre: 'Ana 441234567' }, [ret, env]).nombre).toBe('Ana #');
    expect(ep.mezclar({}, { departamento: 'zz' }, [ret, env]).departamento).toBe('');
  });
});

describe('qué se pide, en qué orden y con qué pregunta (Bolivia y Argentina, tú y usted)', () => {
  it('sin modo no hay pasos; el retiro pide los tres datos juntos; el envío de Bolivia, de a un paso', () => {
    expect(ep.pasoActual(E({}), 'BO')).toBe(null);
    expect(ep.falta(E({}), 'BO')).toEqual(['ETQ-modo']);
    expect(ep.pide(E({ modo: ret }), 'BO')).toEqual(['nombre', 'documento', 'celular']);
    expect(ep.pide(E({ modo: env }), 'BO')).toEqual(['departamento']);
    expect(ep.pide(E({ modo: env, departamento: 'a1' }), 'BO')).toEqual(['ciudad']);   // la aclaración es opcional: nunca bloquea
    expect(ep.pide(E({ modo: env, departamento: 'a1', ciudad: 'Villa Uno' }), 'BO')).toEqual(['nombre', 'documento', 'celular']);
  });
  it('Argentina pide provincia, ciudad y dirección juntas, y el documento lleva su etiqueta', () => {
    expect(ep.pide(E({ modo: env }), 'AR')).toEqual(['provincia', 'ciudad', 'direccion']);
    expect(ep.etiquetaDeDato('documento', E({}), 'AR')).toBe('ETQ-documentoAR');
    expect(ep.etiquetaDeDato('documento', E({}), 'BO')).toBe('ETQ-documentoBO');
    expect(ep.etiquetaDeDato('nombre', E({ modo: ret }), 'BO')).toBe('ETQ-nombreRetiro');
    expect(ep.etiquetaDeDato('nombre', E({ modo: env }), 'BO')).toBe('ETQ-nombreEnvio');
  });
  it('NEGADO: en el envío un nombre de una sola palabra sigue faltando; en el retiro basta', () => {
    expect(ep.datoFalta('nombre', E({ modo: env, nombre: 'Ana' }), 'BO')).toBe(true);
    expect(ep.datoFalta('nombre', E({ modo: env, nombre: 'Ana Pérez' }), 'BO')).toBe(false);
    expect(ep.datoFalta('nombre', E({ modo: ret, nombre: 'Ana' }), 'BO')).toBe(false);
  });
  it('la entrega está completa solo con todos los datos de todos los pasos', () => {
    const completa = E({ modo: env, departamento: 'a1', ciudad: 'Villa Uno', nombre: 'Ana Pérez', documento: '4412345', celular: '71234567' });
    expect(ep.completa(completa, 'BO')).toBe(true);
    expect(ep.completa({ ...completa, celular: '' }, 'BO')).toBe(false);
    expect(ep.completa(undefined, 'BO')).toBe(false);
  });
  it('una tabla de pasos distinta cambia los pasos y la lógica sigue igual (la tabla es dato)', () => {
    const tabla = { retiro: [['nombre']], envio_BO: [['ciudad']], envio_AR: [['provincia']] };
    expect(ep.pide(E({ modo: ret }), 'BO', tabla)).toEqual(['nombre']);
    expect(ep.pide(E({ modo: env }), 'AR', tabla)).toEqual(['provincia']);
  });
  it('las preguntas salen de las frases del tenant, en tú o en usted, sin mezclar; `usted` omitido es el trato del comercio', () => {
    const x = E({ modo: env });
    expect(ep.preguntaDeDato('departamento', x, 'BO', true)).toBe('«entregaPregunta_departamentoUsted»');
    expect(ep.preguntaDeDato('departamento', x, 'BO', false)).toBe('«entregaPregunta_departamentoTu»');
    expect(ep.preguntaDeDato('documento', x, 'AR', true)).toBe('«entregaPregunta_documentoARUsted»');
    expect(ep.preguntaDeDato('documento', x, 'BO', false)).toBe('«entregaPregunta_documentoBOTu»');
    expect(ep.preguntaDeDato('nombre', E({ modo: ret }), 'BO', true)).toBe('«entregaPregunta_nombreRetiroUsted»');
    expect(ep.preguntaDeDato('nombre', x, 'BO', false)).toBe('«entregaPregunta_nombreEnvioTu»');
    expect(ep.preguntaDeDato('departamento', x, 'BO')).toBe('«entregaPregunta_departamentoUsted»');
    expect(nuevo({ usted: false }).preguntaDeDato('departamento', x, 'BO')).toBe('«entregaPregunta_departamentoTu»');
    expect(ep.preguntaDeDato('celular', x, 'BO', true)).toBe('');   // el celular no tiene pregunta propia: va en la de los tres datos
    expect(ep.preguntaDeDato('inventado', x, 'BO', true)).toBe('');
  });
  it('la pregunta del paso: la de los tres datos, la de Argentina, y «ya anoté» con solo lo que falta', () => {
    expect(ep.preguntaDelPaso(E({ modo: ret }), 'BO', null, true)).toBe('«entregaPreguntaTresDatosUsted» ETQ-documentoCortoBO');
    expect(ep.preguntaDelPaso(E({ modo: ret }), 'AR', null, false)).toBe('«entregaPreguntaTresDatosTu» ETQ-documentoCortoAR');
    expect(ep.preguntaDelPaso(E({ modo: env }), 'AR', null, true)).toBe('«entregaPreguntaProvCiudadDirUsted»');
    expect(ep.preguntaDelPaso(E({ modo: env }), 'BO', null, true)).toBe('«entregaPregunta_departamentoUsted»');
    expect(ep.preguntaDelPaso(E({ modo: env, departamento: 'a1' }), 'BO', null, true)).toBe('«entregaPregunta_ciudadUsted» «entregaPregunta_aclaracionUsted»');
    const parcial = ep.preguntaDelPaso(E({ modo: ret, nombre: 'Ana Pérez', documento: '4412345' }), 'BO', null, true) as string;
    expect(parcial).toContain('«entregaYaAnote» «entregaAnotoNombre» Ana Pérez');
    expect(parcial).toContain('«entregaAnotoDocumento» ETQ-documentoCortoBO 4412345');
    expect(parcial).toContain('«entregaFaltaUnoCelular» «entregaDatoCelular»');
    expect(ep.preguntaDelPaso(E({ modo: ret, nombre: 'Ana Pérez', documento: '4412345', celular: '71234567' }), 'BO', null, true)).toBe('');
  });
  it('la lista del departamento (Bolivia) solo se ofrece cuando ese es el ÚNICO dato por pedir', () => {
    expect(ep.interactivoDePide(['departamento'])).toEqual({ tipo: 'lista', dato: 'departamento', boton: 'B-L', titulo: 'T-L', filas: [{ id: 'a1', title: 'Zona Uno' }, { id: 'b2', title: 'Zona Dos' }] });
    expect(ep.interactivoDePide(['departamento', 'ciudad'])).toBe(null);
    expect(ep.interactivoDePide(['ciudad'])).toBe(null);
    expect(ep.interactivoDePide([])).toBe(null);
    expect(ep.interactivoDePide(undefined)).toBe(null);
    expect(ep.idDeLista('departamento', 'a1')).toBe('a1');
    expect(ep.idDeLista('departamento', 'zz')).toBe('');
    expect(ep.idDeLista('provincia', 'a1')).toBe('');
    expect(ep.tituloDeId('b2')).toBe('Zona Dos');
    expect(ep.tituloDeId('zz')).toBe('');
  });
});

describe('lo que este turno agrega a la entrega: un dato por paso, solo lo que el código pidió', () => {
  const st = { modoPedido: false, mercado: 'BO', vendibles: [{ id: 'p1', nombre: 'Pieza Uno' }] };
  const T = (nueva: unknown, antes: unknown, texto: string, estado: Record<string, unknown>) => ep.entregaDeTurno(nueva, antes, texto, [ret, env], { ...st, ...estado });
  it('el retiro: nombre, documento y celular en un solo mensaje, y el turno queda resuelto por el código', () => {
    const r = T({ nombre: 'Ana Pérez' }, E({ modo: ret }), 'Ana Pérez 4412345 cel 71234567', { esperaNombre: true, esperaDocumento: true });
    expect(r.entrega).toEqual({ nombre: 'Ana Pérez', documento: '4412345', celular: '71234567' });
    expect(r.reconocido).toBe(true);
    expect(r.consulta).toBe(false);
  });
  it('NEGADO: una consulta nunca es un dato, ni siquiera cuando el código pidió el nombre', () => {
    const r = T({ nombre: 'Ana Pérez' }, E({ modo: ret }), '¿a qué hora abren?', { esperaNombre: true });
    expect(r.consulta).toBe(true);
    expect(r.entrega).toEqual({});
  });
  it('NEGADO: lo que el cliente adelanta sin que el código lo pida no se guarda (el nombre sin que se pidiera)', () => {
    const r = T({ nombre: 'Ana Pérez' }, E({ modo: ret }), 'Ana Pérez', {});
    expect(r.entrega.nombre).toBe(undefined);
  });
  it('NEGADO: un texto que solo CONTIENE el nombre de una zona no fija el departamento; el nombre exacto de la opción sí, y solo si el código pidió la lista', () => {
    const antes = E({ modo: env });
    expect(T({}, antes, 'vivo cerca de Zona Uno', { esperaDepartamento: true }).entrega).toEqual({});
    expect(T({}, antes, 'zona uno', { esperaDepartamento: true }).entrega).toEqual({ departamento: 'a1' });
    expect(T({}, antes, 'zona uno', {}).entrega).toEqual({});
  });
  it('el modo por frase inequívoca solo cuando el asistente acababa de pedir la entrega; el modo del modelo se ignora', () => {
    expect(T({}, E({}), 'recojo', { modoPedido: true }).entrega).toEqual({ modo: ret });
    const r = T({ modo: 'envio' }, E({}), 'hola', { modoPedido: true });
    expect(r.entrega).toEqual({});
    expect(r.modoRechazado).toBe(true);
  });
  it('Argentina: provincia, ciudad y dirección en un mensaje, en ese orden', () => {
    const r = T({}, E({ modo: env }), 'Norte, Villa Uno, Calle Larga 10', { mercado: 'AR', esperaProvincia: true, esperaCiudad: true, esperaDireccion: true });
    expect(r.entrega).toEqual({ provincia: 'Norte', ciudad: 'Villa Uno', direccion: 'Calle Larga 10' });
    expect(ep.provinciaCiudadDireccion('Norte, Villa Uno', ['provincia', 'ciudad', 'direccion'], [])).toEqual({ provincia: 'Norte', ciudad: 'Villa Uno' });
    expect(ep.provinciaCiudadDireccion('gracias', ['direccion'], [])).toEqual({ direccion: 'gracias' });   // la validación de la dirección es la del texto libre inyectado
  });
  it('la ciudad y la aclaración opcional: separadas por coma; sin ciudad válida antes, no se guarda nada; una pieza del catálogo o una palabra de pago no es una ciudad', () => {
    expect(ep.ciudadYAclaracion('Villa Uno, oficina Norte', [])).toEqual({ ciudad: 'Villa Uno', aclaracion: 'oficina Norte' });
    expect(ep.ciudadYAclaracion('Villa Uno', [])).toEqual({ ciudad: 'Villa Uno', aclaracion: '' });
    expect(ep.ciudadYAclaracion('oficina Norte', [])).toEqual({ ciudad: '', aclaracion: '' });
    expect(ep.ciudadYAclaracion('Pieza Uno', [{ id: 'p1', nombre: 'Pieza Uno' }])).toEqual({ ciudad: '', aclaracion: '' });
    expect(ep.ciudadYAclaracion('efectivo', [])).toEqual({ ciudad: '', aclaracion: '' });
    expect(ep.ciudadYAclaracion('Provincia', [])).toEqual({ ciudad: '', aclaracion: '' });
    expect(ep.ciudadYAclaracion('Villa Uno 55', [])).toEqual({ ciudad: '', aclaracion: '' });
  });
  it('el RÓTULO antepuesto a la ciudad se quita («la ciudad es La Paz» → «La Paz»), sin tocar la escritura de la ciudad ni los nombres reales; sin ciudad tras el rótulo, se repregunta', () => {
    const c = (t: string): string => ep.ciudadYAclaracion(t, []).ciudad;
    const CON_ROTULO: [string, string][] = [
      ['La ciudad es La Paz', 'La Paz'], ['mi ciudad es Oruro', 'Oruro'], ['La ciudad de destino es La Paz', 'La Paz'], ['ciudad: La Paz', 'La Paz'], ['Ciudad de destino: Tarija', 'Tarija'],
      ['es La Paz', 'La Paz'], ['Es en El Alto', 'El Alto'], ['sería Sucre', 'Sucre'], ['seria Sucre', 'Sucre'], ['a La Paz', 'La Paz'], ['En Santa Cruz de la Sierra', 'Santa Cruz de la Sierra'],
      ['para Villa Montes', 'Villa Montes'], ['hasta Puerto Suárez', 'Puerto Suárez'], ['a la ciudad de Cochabamba', 'Cochabamba'], ['Envíalo a La Paz', 'La Paz'], ['mándalo a El Alto', 'El Alto'], ['LA CIUDAD ES la paz', 'la paz'],
    ];
    for (const [entra, sale] of CON_ROTULO) expect(c(entra), entra).toBe(sale);
    // NEGADO: los nombres reales quedan intactos.
    for (const real of ['La Paz', 'El Alto', 'Ciudad del Este', 'Ciudad de México', 'Santa Cruz de la Sierra', 'Villa Montes', 'Puerto Suárez', 'San Ignacio de Velasco', 'Las Lomas', 'Esquel', 'Entre Ríos']) expect(c(real), real).toBe(real);
    // El rótulo sin ciudad no deja nada (se repregunta), como el texto vacío.
    for (const vacio of ['la ciudad es', 'Ciudad:', 'es', 'a', 'en']) expect(ep.ciudadYAclaracion(vacio, []), vacio).toEqual({ ciudad: '', aclaracion: '' });
    // La aclaración sigue funcionando junto al rótulo.
    expect(ep.ciudadYAclaracion('La ciudad es La Paz, oficina Zona Sur', [])).toEqual({ ciudad: 'La Paz', aclaracion: 'oficina Zona Sur' });
    expect(ep.ciudadYAclaracion('en Oruro oficina Centro', [])).toEqual({ ciudad: 'Oruro', aclaracion: 'oficina Centro' });
  });
  it('la leyenda del sitio no es una elección: «envío» dentro de ella no cambia nada', () => {
    const r = T({}, E({}), 'El precio final y el envio se confirman por WhatsApp', { modoPedido: true });
    expect(r.entrega).toEqual({});
    expect(ep.esConsulta('El precio final y el envio se confirman por WhatsApp')).toBe(false);
  });
  it('el asistente PIDIÓ un dato solo si la oración lo nombra Y lo pide; nombrarlo no basta', () => {
    expect(ep.pidioDato('¿Cuál es la ciudad de destino?', 'ciudad')).toBe(true);
    expect(ep.pidioDato('Por favor indíqueme la ciudad', 'ciudad')).toBe(true);
    expect(ep.pidioDato('Ciudad: Villa Uno', 'ciudad')).toBe(false);
    expect(ep.pidioDato('Pedido a nombre de Ana', 'nombre')).toBe(false);
    expect(ep.pidioDato('¿Cuál es el nombre completo?', 'celular')).toBe(false);
    expect(ep.pidioDato('', 'ciudad')).toBe(false);
  });
});

describe('lo que ve el cliente y lo que se reporta', () => {
  it('el resumen sale del dato, con el documento de cada país, y vacío si no hay nada capturado', () => {
    expect(ep.datosResumen(E({}), 'BO')).toBe('');
    const r = ep.datosResumen(E({ modo: env, departamento: 'b2', ciudad: 'Villa Uno', nombre: 'Ana Pérez', documento: '4412345' }), 'BO') as string;
    expect(r.split('\n')).toEqual(['«entregaResumenTitulo»', '«entregaResumenModo» enviar', '«entregaResumenRecoge» Ana Pérez', '«entregaResumenDocumento» ETQ-documentoCortoBO 4412345', '«entregaResumenDepartamento» Zona Dos', '«entregaResumenCiudad» Villa Uno']);
    expect(r).not.toContain('entregaResumenRetira»');
  });
  it('NEGADO: la dirección de la tienda y su mapa solo van con el retiro y con dato; sin dato, nada inventado', () => {
    const e = E({ modo: ret, nombre: 'Ana Pérez' });
    expect(ep.datosResumen(e, 'BO', 'Calle Uno 5', 'https://mapa.test/x')).toContain('«entregaResumenRetiraEn»');
    expect(ep.datosResumen(e, 'BO', 'Calle Uno 5', 'https://mapa.test/x')).toContain('«entregaResumenUbicacion»');
    expect(ep.datosResumen(e, 'BO', '   ', '')).not.toContain('RetiraEn');
    expect(ep.datosResumen(E({ modo: env, nombre: 'Ana Pérez' }), 'BO', 'Calle Uno 5', 'https://mapa.test/x')).not.toContain('RetiraEn');
  });
  it('la dirección del pedido para el servidor se corta a 200 y no lleva datos vacíos', () => {
    const largo = 'x'.repeat(150);
    const dir = ep.direccionPedido(E({ modo: env, departamento: 'a1', nombre: 'Ana Pérez', documento: '4412345', ciudad: largo, aclaracion: largo }), 'BO') as string;
    expect(dir.length).toBe(200);
    expect(ep.direccionPedido(E({ modo: ret, nombre: 'Ana' }), 'BO')).toBe('«entregaPedidoRetira» Ana');   // sin documento ni celular, ninguno de los dos se anota
    expect(ep.direccionPedido(E({ modo: ret, nombre: 'Ana', documento: '4412345', celular: '71234567' }), 'AR')).toBe('«entregaPedidoRetira» Ana, «entregaPedidoDocumento» ETQ-documentoCortoAR 4412345, «entregaPedidoCelular» 71234567');
  });
  it('el texto de la entrega: «a coordinar» (del dato) si no hay nada; el celular solo con `conCelular`', () => {
    expect(ep.entregaTexto(E({}), false)).toBe('«entregaTextoACoordinar»');
    expect(ep.entregaTexto(E({ modo: ret, nombre: 'Ana', celular: '71234567' }), false)).toBe('recoger aqui · Ana');
    expect(ep.entregaTexto(E({ modo: ret, nombre: 'Ana', celular: '71234567' }), true)).toBe('recoger aqui · Ana · «entregaTextoCelular» 71234567');
  });
  it('NEGADO: el documento y el celular no salen en lo que se reporta, ni con separadores; solo la marca del dato', () => {
    expect(ep.enmascararDocumento('Su CI es 4.412.345 gracias', '4412345')).toBe('Su CI es «entregaMascaraDocumento» gracias');
    expect(ep.enmascararDocumento('sin cifras', '4412345')).toBe('sin cifras');
    const t = ep.enmascararContacto('CI 4412345 y cel 712 34567', E({ documento: '4412345', celular: '71234567' }), E({})) as string;
    expect(t).not.toMatch(/4412345|712 ?34567/);
    expect(t).toContain('«entregaMascaraDocumento»');
    expect(t).toContain('«entregaMascaraCelular»');
    expect(ep.enmascararContacto('sin datos', undefined, undefined)).toBe('sin datos');
  });
});
