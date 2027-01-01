/**
 * Etapa E2 de la migración de Casa Bermejo (15/12/2026; modelo: `../walisuma/datos.test.ts`): los datos del comercio viven en `admin/scripts/datos/casa-bermejo/config-base.json`, los lee el lector común B0 y el código
 * propio los toma de «Config base» al correr con los accesores comunes (`vdTextoFijo`, `vdIntro`, `vdCampo`, `vdDato`, `vdFrase`); ningún texto movido queda como constante en `Flujos/clientes/casa-bermejo/src/`.
 * Que el cliente reciba LO MISMO que antes lo prueba la red de paridad (`paridad.test.ts`, 0 diferencias); esta suite prueba DE DÓNDE sale cada valor y que un dato que falta no llega al cliente.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { Flujo, J } from '../../lib/flujo';
import { leerDatosDelTenant } from '../../../../Flujos/src/core/datos/datos-del-tenant.mjs';
import { verificarIdentidad } from '../../../../Flujos/src/modulos/venta-digital/construir-venta.mjs';
import { leerFuentes } from '../../core/fuente-vm';
import { ANA, CARPETA, PRODUCCION, PRUEBA, crear, hablar, mSticker, mTexto } from './mundo';

const RAIZ_DATOS = join(CARPETA, '../../../admin/scripts/datos');
const FUENTE_MANIFIESTO = readFileSync(join(CARPETA, 'construir.mjs'), 'utf8');
const CLAVES = (/datosDelTenant: \[([^\]]*)\]/.exec(FUENTE_MANIFIESTO)?.[1] ?? '').split(',').map((c) => c.trim().replace(/^'|'$/g, '')).filter(Boolean);
const DATOS = leerDatosDelTenant({ tenant: 'casa-bermejo', claves: CLAVES, raizDatos: RAIZ_DATOS }) as Record<string, unknown>;

/** El código propio de Casa Bermejo (`src/`), sin los comentarios: lo que se ejecuta. Un `//` dentro de una cadena (`https://`) no cuenta: va pegado a un `:`. */
const sinComentarios = (c: string): string => c.split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '$1')).join('\n');
const ARCHIVOS_SRC = [...['externo-base.js', 'externo-motor.js', 'externo-pedido.js', 'externo-resolver.js', 'externo-modelo.js'].map((f) => join(CARPETA, 'src/lib', f)), ...readdirSync(join(CARPETA, 'src/nodos')).filter((f) => f.endsWith('.js')).map((f) => join(CARPETA, 'src/nodos', f))];
const SRC = sinComentarios(ARCHIVOS_SRC.map((f) => readFileSync(f, 'utf8')).join('\n'));
const CONGELADO = JSON.parse(readFileSync(new URL('../../fixtures/casa-bermejo.main-congelado-2026-12-14.json', import.meta.url), 'utf8')) as Flujo;
const CODIGO_CONGELADO = CONGELADO.nodes.map((n) => String((n.parameters as J)['jsCode'] ?? '')).join('\n');

const MARCADOR = /\{[A-Z][A-Z0-9_]*\}/g;
/** Cómo se ve un texto dentro de un literal de comillas simples del código: barra, comilla y salto de línea, escapados. Solo se usa para BUSCAR. */
const comoLiteral = (t: string): string => t.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n');
/**
 * Los trozos de un texto del dato (cortado en sus marcadores `{X}` y en sus saltos de línea) de al menos 30 caracteres: lo que el código de ANTES escribía literalmente. El código de ANTES armaba cuatro frases cortadas ANTES del punto, de « de » o de «: »
 * (`... con tu pedido` + ` de ` + total + `.`): el trozo se busca sin ese cierre. Con 30 y no menos, «Soy el asistente virtual de » (27) no cuenta: es también el comienzo de otro saludo que sigue en el código y no se mueve en esta etapa.
 */
function trozosDe(v: unknown, sinCierre = false): string[] {
  if (typeof v === 'string') return v.split(MARCADOR).flatMap((p) => p.split('\n')).map((p) => (sinCierre ? p.replace(/[\s.:(]+$/, '').replace(/ de$/, '') : p)).filter((p) => p.length >= 30);
  if (Array.isArray(v)) return v.flatMap((x) => trozosDe(x, sinCierre));
  if (v !== null && typeof v === 'object') return Object.values(v as J).flatMap((x) => trozosDe(x, sinCierre));
  return [];
}
/** Los datos que son TEXTO del comercio (la voz, los textos, las intros, los motivos, las alertas y las frases). */
const CLAVES_DE_TEXTO = ['promptVoz', 'promptVozB', 'textos', 'derivacionIntros', 'motivosAviso', 'alertasCatalogo'];
const TROZOS = [...new Set([...trozosDe(Object.fromEntries(CLAVES_DE_TEXTO.map((k) => [k, DATOS[k]]))), ...trozosDe(DATOS['frases'], true), ...trozosDe(DATOS['frasesSalida'], true)])];   // `frasesSalida`: las frases `g.*` de «Armar mensajes» (el integrador las separó de `frases` por el tope de 20000 caracteres por clave)
const enElCodigo = (codigo: string, t: string): boolean => codigo.includes(comoLiteral(t)) || codigo.includes(t);

describe('E2 · los datos del comercio de Casa Bermejo', () => {
  it('el manifiesto declara las claves y el archivo trae exactamente esas (el lector común las valida: sin teléfonos, sin marcadores, sin claves reservadas)', () => {
    expect(CLAVES).toEqual(['promptVoz', 'promptVozB', 'textos', 'derivacionIntros', 'motivosAviso', 'alertasCatalogo', 'departamentos', 'frases', 'frasesSalida', 'ficha', 'codigosDelPedido', 'redaccion', 'identidad', 'catalogoExterno', 'nombreYDocumento', 'entregaPorPasos', 'marcaParaNegacion', 'palabrasNoNombre', 'cobroPorAliasAr', 'fichaDelAnuncio', 'vozDeConsola']);   // `fichaDelAnuncio` (24/12/2026): el interruptor de la ficha del anuncio; `cobroPorAliasAr`: Orden de Andres del 23/12/2026 («quita el alias de pagos para Bermejo, coloca el mensaje de comunicación con recepción»)
    expect([...Object.keys(DATOS)].sort()).toEqual([...CLAVES].sort());
    expect(DATOS['cobroPorAliasAr']).toBe(false);
  });
  it('«Config base» de los dos flujos lleva cada clave, como texto JSON del dato', () => {
    for (const flujo of [PRODUCCION, PRUEBA]) {
      for (const c of CLAVES) {
        const a = (((flujo.nodes.find((n) => n.name === 'Config base')!.parameters as J)['assignments'] as J)['assignments'] as { id: string; name: string; value: string }[]).find((x) => x.name === c);
        expect(a?.value, c).toBe(typeof DATOS[c] === 'boolean' ? DATOS[c] : JSON.stringify(DATOS[c]));
        expect(a?.id, c).toBe(`dt-${c}`);
      }
    }
  });
  it('control: el método de búsqueda encuentra esos textos en el código de ANTES (si no los hallara, la prueba de abajo pasaría en vacío)', () => {
    expect(TROZOS.length).toBeGreaterThan(60);
    // B9 y B15 (decisión 4 de Andres del 15/12/2026): `textoEnvios` y `textoConfianza` son textos NUEVOS del comercio, que nunca estuvieron en el código: no se buscan en el ANTES (la prueba NEGADA de abajo sí los incluye).
    const nuevos = trozosDe([(DATOS['textos'] as J)['textoEnvios'], (DATOS['textos'] as J)['textoConfianza']]);
    expect(nuevos.length).toBe(2);
    // E4 (pieza B2): los avisos del sitio («avisoSitio*») y las preguntas de la entrega («entregaPregunta*») se armaban en el código de E3 por partes y con el nombre de la pieza en medio; el texto entero no estaba como literal en el código congelado de E2. Se declaran aquí, por clave, y la prueba NEGADA de abajo exige igual que no queden en `src/`.
    const frasesE4 = DATOS['frases'] as Record<string, string>;
    // E5 (agente B, 18/12/2026): `b.promptGuia` es el texto de la guía de la campaña (B11, 03/12), posterior al código congelado de E2; y las demás son textos NUEVOS de los ajustes de Silvana n.º 6 y n.º 2 (contexto del turno, nota del carrito, catálogo vivo compacto).
    const DE_E5_B = ['b.promptPaseAtendido', 'b.promptTrasElPase', 'b.promptGuia', 'b.contextoTitulo', 'b.promptNotaCarrito', 'b.promptCatalogoVivo', 'b.promptCatalogoVivoOtra', 'b.promptOtraMonedaPedida', 'b.catalogoSinStock', 'b.catalogoSinCategoria'];
    const deE4 = trozosDe(Object.keys(frasesE4).filter((k) => k.startsWith('avisoSitio') || k.startsWith('entregaPregunta') || DE_E5_B.includes(k)).map((k) => frasesE4[k]), true);
    // E5 (agente C, ajuste n.º 11 de Silvana, 18/12/2026): el texto de «comprobante en revisión» (`c.enRevision*`) es NUEVO: nunca estuvo en el código de ANTES. La prueba NEGADA de abajo exige igual que no quede en `src/`.
    const deC = trozosDe(['c.enRevisionTu', 'c.enRevisionUsted'].map((k) => frasesE4[k]), true);
    // Prompt nuevo de Silvana (botón de Andres del 17/12/2026, agente H de E5/E6): todo lo que va entre la línea de identidad y el bloque técnico («#### 8.») es texto NUEVO del comercio, más la línea
    // nueva del bloque técnico que dice cuándo poner `quiereHablar`. La identidad y el resto del bloque técnico (los DATOS entre <<< >>>, el «NUNCA…» de `quiereHablar` y la SALIDA) siguen siendo los de ANTES.
    const prompt = [...(DATOS['promptVoz'] as string[]), ...(DATOS['promptVozB'] as string[])];   // el prompt se parte en dos claves por el tope de 20000 caracteres (19/12/2026)
    const iTecnico = prompt.indexOf('#### 8. Formato técnico (lo lee el sistema)');
    expect(iTecnico).toBeGreaterThan(1);
    const delPrompt = trozosDe([...prompt.slice(1, iTecnico + 1), ...prompt.filter((l) => l.startsWith('- Para pasar con recepción'))]);
    expect(delPrompt.length).toBeGreaterThan(50);
    expect(trozosDe(prompt.slice(iTecnico + 1)).filter((t) => !delPrompt.includes(t)).length).toBeGreaterThan(4);
    // Los textos NUEVOS de los ajustes de Silvana (commits 2 de E5/E6, botón de Andres 17/12/2026; integrador, 18/12/2026): nunca estuvieron en el código de ANTES. La prueba NEGADA de abajo exige igual que no queden en `src/`.
    const DE_SILVANA_FRASES = ['b.promptGrupoSinEnlace', 'd.envioArgentinaTu', 'd.envioArgentinaUsted', 'd.envioBoliviaTu', 'd.envioBoliviaUsted', 'd.qrAnuladoTu', 'd.qrAnuladoUsted', 'd.qrRecordatorioTu', 'd.qrRecordatorioUsted', 'd.datosRetomarTu', 'd.datosRetomarUsted', 'd.preguntaNombreEnvioTu', 'd.preguntaNombreEnvioUsted', 'f.grupoDisparadores', 'f.catalogoExcluir', 'f.notaDelCarritoAlModelo', 'd.envioCotizarTu', 'd.envioCotizarUsted', 'entregaContradiceDepartamentoTu', 'entregaContradiceDepartamentoUsted'];   // + CB-31 y CB-58 de la tanda «29 casos» (20/12/2026)
    const deSilvana = [...trozosDe(DE_SILVANA_FRASES.map((k) => frasesE4[k]), true), ...trozosDe([(DATOS['textos'] as J)['identidad'], (DATOS['derivacionIntros'] as J)['pago_especial'], (DATOS['derivacionIntros'] as J)['no_cancelo_anular'], (DATOS['motivosAviso'] as J)['pago_especial'], (DATOS['motivosAviso'] as J)['comprobante_en_revision']])];
    // Batería de 60 casos de Silvana, carril código (19/12/2026): textos NUEVOS de Silvana (pago de Argentina, grupo del Live, pasero propio, provincia, despedida, costo del pedido y retomar). Nunca estuvieron en el código de ANTES.
    const frasesSalida = DATOS['frasesSalida'] as Record<string, string>;
    const deSilvanaSalida = trozosDe(['g.plazoDespacho', 'g.pagoArTu', 'g.pagoArUsted', 'g.grupoLiveTu', 'g.grupoLiveUsted', 'g.envioProvinciaTu', 'g.envioProvinciaUsted', 'g.despedidaTu', 'g.despedidaUsted', 'g.costoPedidoTu', 'g.costoPedidoUsted', 'g.retomarTu', 'g.retomarUsted', 'g.saludoLugarTu', 'g.saludoLugarUsted', 'g.saludoLugarLiveTu', 'g.saludoLugarLiveUsted'].map((k) => frasesSalida[k]), true);
    // Auditoría de la comercial (23/12/2026): textos NUEVOS (pedido anotado y costo exacto del envío con el pedido confirmado). Nunca estuvieron en el código de ANTES.
    // Orden de Andres del 23/12/2026 («quita el alias de pagos para Bermejo, coloca el mensaje de comunicación con recepción»): textos nuevos de Argentina, posteriores al código congelado.
    const del2312 = [...trozosDe(['procedimientoPagoArgentinaTu', 'procedimientoPagoArgentinaUsted'].map((k) => frasesE4[k]), true), ...trozosDe(['comprobante_sin_alias', 'alias_vencido', 'alias_en_revision', 'alias_problema'].map((k) => (DATOS['derivacionIntros'] as J)[k])), ...trozosDe([(DATOS['textos'] as J)['pedidoAnotado'], (DATOS['derivacionIntros'] as J)['envio_a_cotizar'], (DATOS['motivosAviso'] as J)['envio_a_cotizar'], (DATOS['textos'] as J)['promptPedidoAnotado'], (DATOS['textos'] as J)['promptSeHablaDe']])];
    // Lista cerrada del 24/12/2026 (preguntas repetidas, envío aparte, domicilio, pago con el pedido confirmado, anular y línea del pendiente): textos NUEVOS, posteriores al código congelado.
    const del2412 = [...trozosDe(['pendiente', 'dudaCancelar', 'd.envioAparte', 'a.causa.http', 'a.causa.max_tokens', 'a.causa.refusal', 'a.causa.vacio', 'd.pendiente', 'd.dudaCancelar', 'd.dudaCancelarAr', 'd.anularSi', 'd.anularNo', 'd.domicilioAr'].map((k) => (DATOS['textos'] as J)[k])), ...trozosDe(['domicilio', 'pago_confirmado', 'anular_anotado'].flatMap((k) => [(DATOS['derivacionIntros'] as J)[k], (DATOS['motivosAviso'] as J)[k]])), ...trozosDe(['g.pagoQrEnviadoTu', 'g.pagoQrEnviadoUsted'].map((k) => frasesSalida[k]), true)];
    // 30/12/2026 (Andres, «Decirlo y pasar»): la cantidad recortada; textos NUEVOS, posteriores al código congelado.
    const deCantidad = [...trozosDe(['g.cantidadMas', 'g.cantidadPorConfirmar', 'g.cantidadEnAviso', 'g.cantidadTopeEnAviso', 'g.cantidadMasEnAviso', 'g.botonRecepcion'].map((k) => frasesSalida[k]), true), ...trozosDe([frasesE4['d.cantidadAnotada']], true), ...trozosDe([(DATOS['motivosAviso'] as J)['cantidad']])];
    // 01/01/2027: el saludo suelto tras una pausa larga; textos NUEVOS, posteriores al código congelado.
    const delSaludo = trozosDe(['g.saludoTrasPausaTu', 'g.saludoTrasPausaUsted'].map((k) => frasesSalida[k]), true);
    const hallados = TROZOS.filter((t) => enElCodigo(CODIGO_CONGELADO, t));
    expect(TROZOS.filter((t) => !hallados.includes(t) && !nuevos.includes(t) && !deE4.includes(t) && !deC.includes(t) && !delPrompt.includes(t) && !deSilvana.includes(t) && !deSilvanaSalida.includes(t) && !del2312.includes(t) && !del2412.includes(t) && !deCantidad.includes(t) && !delSaludo.includes(t))).toEqual([]);
  });
  it('NEGADO: ningún texto movido queda en el código propio de `src/`', () => {
    expect(TROZOS.filter((t) => enElCodigo(SRC, t))).toEqual([]);
  });
  it('NEGADO: los departamentos, la clave de la ficha, el prefijo de la referencia y los topes de la redacción ya no son literales de `src/`', () => {
    for (const [id, titulo] of DATOS['departamentos'] as string[][]) { expect(SRC, id).not.toContain(`'${id}'`); expect(SRC, titulo).not.toContain(`'${titulo}'`); }
    expect(SRC).not.toMatch(/'casabermejo'|'casabermejoAlertas'/);
    expect(SRC).not.toMatch(/return 'BM' \+/);
    expect(SRC).not.toMatch(/maximo: 900|maxOraciones: 8/);
    expect(SRC).not.toMatch(/\bBM_(?:TEXTO_\w+|SALUDO_MINIMO|INTROS|MOTIVOS_AVISO|PROMPT_VOZ|ALERTAS_CATALOGO|DEPARTAMENTOS|CLAVE_ALERTAS)\b/);
  });
  it('los valores sueltos que se mudaron están en el archivo de datos', () => {
    expect(DATOS['ficha']).toEqual({ claveFicha: 'casabermejo', aceptaUbicacion: false, topesCarrito: { maxLineas: 30, maxCantidad: 50 } });   // E5 (agente D): los topes del carrito 30/50 pasan a dato
    expect(DATOS['codigosDelPedido']).toEqual({ referencia: 'BM' });
    { const { 'e.ampliada': ampliada, ...redaccion } = DATOS['redaccion'] as Record<string, unknown>; expect(redaccion).toEqual({ maximo: 900, maxOraciones: 8, piezasQueParecenPago: ['billetera'] }); expect(ampliada).toMatchObject({ maximo: 1200, maxLineas: 14 }); }   // E5 (agente E, ajuste n.º 8 de Silvana): los topes ampliados del texto libre del modelo, `e.ampliada`
  });
  it('el código falla en voz alta sin el dato (nunca un texto vacío al cliente)', () => {
    expect(SRC).toMatch(/Falta el dato «/);
  });
});

// ------------------------------------------------------------------------------------------------ un dato que falta nunca llega al cliente como «undefined»
/** Cada lectura de un dato del comercio que hace `src/`: `vdTextoFijo('x')`, `vdIntro('x')`, `vdCampo('clave', 'sub')`, `vdFrase('x')` y `vdDato('clave')`. */
function lecturasDe(codigo: string): { tipo: string; clave: string; sub?: string }[] {
  const salida: { tipo: string; clave: string; sub?: string }[] = [];
  for (const m of codigo.matchAll(/\bvdTextoFijo\('(\w+)'\)/g)) salida.push({ tipo: 'texto', clave: m[1] as string });
  for (const m of codigo.matchAll(/\bvdIntro\('(\w+)'\)/g)) salida.push({ tipo: 'intro', clave: m[1] as string });
  for (const m of codigo.matchAll(/\bvdFrase\('(\w+)'/g)) salida.push({ tipo: 'frase', clave: m[1] as string });
  for (const m of codigo.matchAll(/\bvdDato\('(\w+)'\)/g)) salida.push({ tipo: 'dato', clave: m[1] as string });
  return salida;
}
function lecturasSinDato(lecturas: ReturnType<typeof lecturasDe>, datos: Record<string, unknown>): string[] {
  const lleno = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';
  return lecturas.filter((l) => {
    if (l.tipo === 'texto') return !lleno(((datos['textos'] ?? {}) as J)[l.clave]);
    if (l.tipo === 'intro') return !lleno(((datos['derivacionIntros'] ?? {}) as J)[l.clave]);
    if (l.tipo === 'frase') return !lleno(((datos['frases'] ?? {}) as J)[l.clave]);
    return datos[l.clave] === undefined;
  }).map((l) => `${l.tipo}:${l.clave}`);
}
describe('E2 · un dato que falte no produce «undefined» hacia el cliente', () => {
  const LECTURAS = lecturasDe(SRC);
  it('cada lectura de `src/` tiene su dato en config-base.json y no está vacío', () => {
    expect(LECTURAS.length).toBeGreaterThan(30);
    expect(new Set(LECTURAS.map((l) => l.tipo))).toEqual(new Set(['texto', 'intro', 'frase', 'dato']));
    expect(lecturasSinDato(LECTURAS, DATOS)).toEqual([]);
  });
  it('NEGADO: quitar un dato, vaciarlo o dejarlo en espacios lo delata', () => {
    const copia = (): Record<string, any> => JSON.parse(JSON.stringify(DATOS)) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const a = copia(); delete a['textos'].cortes;
    expect(lecturasSinDato(LECTURAS, a)).toContain('texto:cortes');
    const b = copia(); b['derivacionIntros'].monto_invalido = '   ';
    expect(lecturasSinDato(LECTURAS, b)).toContain('intro:monto_invalido');
    const c = copia(); c['frases'].derivacionSalio = '';
    expect(lecturasSinDato(LECTURAS, c)).toContain('frase:derivacionSalio');
    const d = copia(); delete d['departamentos'];
    expect(lecturasSinDato(LECTURAS, d)).toContain('dato:departamentos');
  });
  /** Los accesores comunes en un contexto vacío, con `cnPrimero('Config base')` que devuelve lo dado. */
  const cargar = (base: Record<string, string> | null): Record<string, (...a: unknown[]) => unknown> =>
    vm.runInNewContext(`function cnPrimero(n) { return n === 'Config base' ? __CONFIG_BASE__ : null; }\n${leerFuentes([join(CARPETA, '../../src/core/texto/frase.js'), join(CARPETA, '../../src/modulos/venta-digital/datos-del-comercio.js')])}\n({ vdTextoFijo, vdIntro, vdCampo, vdFrase });`,
      Object.assign(Object.create(null) as Record<string, unknown>, { __CONFIG_BASE__: base })) as Record<string, (...a: unknown[]) => unknown>;
  const configBase = (): Record<string, string> => Object.fromEntries(CLAVES.map((c) => [c, JSON.stringify(DATOS[c])]));
  it('en ejecución: con los datos, los accesores devuelven el dato; sin «Config base» o con una clave vacía, lanzan error', () => {
    const ok = cargar(configBase());
    expect(ok['vdTextoFijo']!('cortes')).toBe((DATOS['textos'] as J)['cortes']);
    expect(ok['vdIntro']!('quiere_hablar')).toBe((DATOS['derivacionIntros'] as J)['quiere_hablar']);
    expect(ok['vdCampo']!('ficha', 'claveFicha')).toBe('casabermejo');
    expect(ok['vdFrase']!('derivacionSalio', { INTRO: 'X.' })).toBe('X. Ya avisé a recepción; también puedes escribirle directo con el botón.');
    const sin = cargar(null);
    expect(() => sin['vdTextoFijo']!('cortes')).toThrow(/Falta el dato «textos»/);
    expect(() => sin['vdFrase']!('derivacionSalio', { INTRO: 'X.' })).toThrow(/Falta el dato/);
    const textos = { ...(DATOS['textos'] as J), cortes: '   ' };
    expect(() => cargar({ ...configBase(), textos: JSON.stringify(textos) })['vdTextoFijo']!('cortes')).toThrow(/vacío/);
    expect(() => cargar({ ...configBase(), textos: '' })['vdTextoFijo']!('cortes')).toThrow(/Falta el dato «textos»/);
    expect(() => cargar({ ...configBase(), frases: JSON.stringify({}) })['vdFrase']!('derivacionSalio', { INTRO: 'X.' })).toThrow(/Falta la frase/);
  });
  it('en el flujo: un texto fijo sin su dato hace fallar el turno en voz alta; con el dato, sale (un sticker recibe el texto cortés)', () => {
    const bien = hablar(crear(), ANA, mSticker());
    expect(bien.fallo).toBeNull();
    expect(bien.mensajes.map((m) => m.cuerpo).join('\n')).toContain((DATOS['textos'] as J)['cortes'] as string);
    const mal = hablar(crear({ base: { textos: '' } }), ANA, mSticker(), { toleraFallo: true });
    expect(mal.fallo?.mensaje ?? '').toMatch(/Falta el dato «textos»/);
    expect(mal.mensajes).toHaveLength(0);
  });
  it('en el flujo: sin los departamentos el turno que arma la ficha falla en voz alta (no se inventa una lista)', () => {
    const mal = hablar(crear({ base: { departamentos: '' } }), ANA, mTexto('hola'), { toleraFallo: true });
    expect(mal.fallo?.mensaje ?? '').toMatch(/Falta el dato «departamentos»/);
  });
});

// ------------------------------------------------------------------------------------------------ la identidad es obligatoria y coincide con lo que el flujo hace hoy
describe('E2 · la guardia de identidad ya no es transitoria', () => {
  const configBase = (valor: string | null): Flujo => ({ nodes: [{ name: 'Config base', parameters: { assignments: { assignments: valor === null ? [] : [{ name: 'identidad', value: valor }] } } }], connections: {} }) as unknown as Flujo;
  it('el armado de Casa Bermejo declara `identidad` con `saludoConIA: false` y los dos flujos la traen', () => {
    expect(DATOS['identidad']).toEqual({ saludoConIA: false });
    for (const f of [PRODUCCION, PRUEBA]) expect(() => verificarIdentidad(CLAVES, f, 'casa-bermejo')).not.toThrow();
  });
  it('NEGADO: sin `datosDelTenant` (la condición vieja lo dejaba pasar), sin la clave, sin el dato en «Config base» o con `saludoConIA: true`, falla en voz alta', () => {
    expect(() => verificarIdentidad(undefined, PRODUCCION, 'x')).toThrow(/falta el dato obligatorio «identidad»/);
    expect(() => verificarIdentidad(CLAVES.filter((c) => c !== 'identidad'), PRODUCCION, 'x')).toThrow(/falta el dato obligatorio «identidad»/);
    expect(() => verificarIdentidad(CLAVES, configBase(null), 'x')).toThrow(/saludoConIA/);
    expect(() => verificarIdentidad(CLAVES, configBase(JSON.stringify({ saludoConIA: true })), 'x')).toThrow(/saludoConIA/);
  });
  it('coincide con lo que hace hoy: el dato de la presentación `saludoConIA` de «Config base» (el que lee el código) también es `false`', () => {
    const datos = JSON.parse(readFileSync(join(RAIZ_DATOS, 'casa-bermejo/casa-bermejo.json'), 'utf8')) as { configBase: J };
    expect(datos.configBase['saludoConIA']).toBe(false);
  });
});
