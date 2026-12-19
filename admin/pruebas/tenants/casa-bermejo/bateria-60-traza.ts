/**
 * LA COLUMNA «SALIDA» DE LA BATERÍA DE 60 (19/12/2026): si salió el texto del modelo, o si el código lo reemplazó o lo recortó, y por qué regla o camino. Módulo compartido (no es una suite).
 *
 * Lo EXACTO viene del turno: el plan con el que respondió el flujo (`resumen.plan` de «Armar mensajes», el mismo que lee «Resumen del turno»), cuántas veces se llamó al modelo y cuántas
 * oraciones del texto del modelo llegaron al cliente. El flujo NO expone la regla que descarta el texto libre; esa parte es una RÉPLICA: se corren, en el mismo orden, las redes de
 * `vxTextoLibre` y `vxRedaccionAmpliada` (pieza común `venta-digital/texto-libre-del-modelo.js`) con el código versionado y un contexto armado como el del flujo (catálogo, datos, teléfono).
 * La réplica es exacta para el pedido VACÍO de un número de la lista; con pedido en curso, ventana tras derivar o un texto fijo del código, la rama de `externo-modelo.js` es otra y se dice.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { J } from '../../lib/flujo';
import type { ResultadoTurno } from '../../lib/n8n-de-mentira';
import { cargarFuenteConDatos } from './datos-del-comercio';
import { RUTAS_RELATIVAS_E3 } from './librerias-comunes-e3';
import { AHORA } from './mundo';
import { BASE, catalogoDe, type Caso, type Modo } from './bateria-60-comun';

// Las librerías del flujo armado: las de `construir.mjs` (en su orden), con las comunes de la prueba de Haiku delante; sin repetir.
const CB = join(__dirname, '../../../../Flujos/clientes/casa-bermejo');
const EXP = join(__dirname, '../../../../Flujos/experimental');
const LIBS = /librerias: \[([^\]]+)\]/.exec(readFileSync(join(CB, 'construir.mjs'), 'utf8'));
if (!LIBS) throw new Error('bateria-60-traza: no se encontró la lista de librerías de construir.mjs');
const DE_CONSTRUIR = [...LIBS[1]!.matchAll(/'([^']+)'/g)].map((x) => join(CB, x[1]!));
const COMUNES = ['../src/core/texto/frase.js', '../src/modulos/venta-digital/datos-del-comercio.js', '../src/core/sin-agente/mensajes.js', '../src/core/texto/filtro-redaccion.js', '../src/core/texto/negativa-sin-respaldo.js', '../src/core/texto/filtro-redaccion-opciones.js', '../src/modulos/venta-digital/texto-del-modelo.js', '../src/core/texto/identidad.js', ...RUTAS_RELATIVAS_E3].map((r) => join(EXP, r));
const propio = (x: string) => /externo-|pase-a-recepcion/.test(x);
const RUTAS = [...new Set([...COMUNES, ...DE_CONSTRUIR.filter((x) => !propio(x)), ...DE_CONSTRUIR.filter(propio), join(EXP, '../src/modulos/venta-digital/nodos/_comun.js')])];
const NOMBRES = ['vxCatalogo', 'vxTextoLibre', 'vxTextoLibreHabilitado', 'vxRedaccionDelComercio', 'vxTopesAmpliados', 'tmLimpiar', 'mtNombrarIds', 'vxPideDatoProhibido', 'rxSoloInforma', 'vdDato', 'vxEnlacesDelTurno', 'cmRedaccionConOpciones', 'rxLineas', 'dvRevisar', 'vcNorm', 'vxNiegaIaImplicita', 'rxMontosValidos', 'vxPreciosPorMoneda', 'rxSinPreguntas', 'vxAfirmaAgregado', 'vxDaPorHecho', 'vxMencionaPedidoSinHecho', 'vxNiegaCatalogo', 'vxModeloNoSabe', 'rxNumerosSinRespaldo', 'vxSinDatosDelComercio', 'vxNiegaExistencia', 'vxNiegaLoQueHay', 'rxAfirmaAccion', 'rxAnclado', 'rxPreciosCruzados', 'vxPiezasConPrecios', 'vxCz', 'rxNombraAlguna', 'rxNombraOtras', 'rxAgregaInformacion', 'VX_PROHIBIDOS_VOZ', 'vxPrometeGestion', 'NIEGA_IA_NORMALIZADO', 'CB_PROHIBIDAS', 'cbCanon', 'utAUsted', 'RX_RE_BS', 'RX_RE_ARS', 'rxCifrasDeLasPiezas', 'rxSinMiles', 'rxSinHoras', 'RX_RE_CORTE_CLAUSULA', 'rxEsTecnica', 'rxPalabraTras'];
let V: J | null = null;
const lib = (): J => (V ??= cargarFuenteConDatos<J>(RUTAS, NOMBRES));

/** La primera red de `vxTextoLibre` que descarta el texto (réplica, en el orden del código), o '' si el texto sale. `propuestas`: las líneas que devolvió el modelo. */
export function reglaQueDescarta(texto: string, textoCliente: string, c: J, propuestas: unknown[]): string {
  const L = lib(), f = (n: string) => L[n] as (...a: unknown[]) => unknown, norm = f('vcNorm') as (s: string) => string;
  if (!f('vxTextoLibreHabilitado')(c)) return 'compuerta: número fuera de la lista de prueba';
  if (propuestas.some((l) => !(c['vendibles'] as J[]).some((v) => v['id'] === (l as J)['id']))) return 'línea propuesta que no es una pieza vendible';
  if (f('vxPrometeGestion')(texto)) return 'gestión (vxPrometeGestion): pasa con recepción';
  const a = f('vxTopesAmpliados')() as J, r = f('vxRedaccionDelComercio')() as J;
  const crudo = f('mtNombrarIds')(String(f('tmLimpiar')(texto)).trim(), c['vendibles']) as string;
  if (crudo === '' || f('vxPideDatoProhibido')(crudo)) return 'pide un dato prohibido (vxPideDatoProhibido)';
  const informa = f('rxSoloInforma')(crudo, f('vdDato')('palabrasNoNombre')) as string;
  if (informa === '') return 'nada informa (rxSoloInforma)';
  const enlaces = f('vxEnlacesDelTurno')(c, a) as string[];
  const lista = r['lista'] as string[];
  const pulido = f('cmRedaccionConOpciones')(informa, { maximo: a['maximo'], permitirMontos: true, sinDatosDePago: true, sinAfirmarCompra: true, sinPromesasDeAviso: true, avisoRespaldado: false, quienPromete: ['recepcion', 'el equipo', 'una persona', 'la tienda'], textoDelCliente: textoCliente, prohibidos: [L['VX_PROHIBIDOS_VOZ']], maxOraciones: a['maxOraciones'], enlacesPermitidos: enlaces },
    { prepararRevision: (x: string) => x.replace(lista.length === 0 ? /(?!)/g : new RegExp('(?:' + lista.join('|') + ')s?(?! (?:digital|digitales|movil|moviles|electronica|electronicas|virtual|virtuales)\\b)', 'gi'), 'pieza') }) as string;
  if (pulido === '') return 'filtro de redacción común (cmRedaccionConOpciones)';
  if ((f('rxLineas')(pulido) as number) > (a['maxLineas'] as number)) return 'más líneas que el tope';
  const conEnlace = (typeof c['enlace'] === 'string' && c['enlace'] !== '') || enlaces.some((e) => pulido.indexOf(e) >= 0);
  const dv = f('dvRevisar')(pulido, { conEnlace, norm }) as string;
  if (dv !== '') return `detectores de venta (dvRevisar: ${dv})`;
  if ((L['VX_PROHIBIDOS_VOZ'] as RegExp).test(norm(pulido))) return 'palabra prohibida de la voz';
  if (f('vxNiegaIaImplicita')(pulido)) return 'niega IA implícita';
  if (!f('rxMontosValidos')(pulido, f('vxPreciosPorMoneda')(c), norm, a)) return 'monto sin respaldo en el catálogo (rxMontosValidos)';
  const t = f('rxSinPreguntas')(pulido, norm) as string;
  if (t === '') return 'solo preguntas (rxSinPreguntas)';
  if ((L['NIEGA_IA_NORMALIZADO'] as RegExp).test(norm(t)) || (L['CB_PROHIBIDAS'] as RegExp).test(f('cbCanon')(t) as string)) return 'NIEGA_IA o palabra de cobro prohibida';
  if (f('vxAfirmaAgregado')(t, false)) return 'afirma haber agregado';
  if (f('vxDaPorHecho')(t)) return 'da por hecha una acción';
  if (f('vxMencionaPedidoSinHecho')(t, [], c['vendibles'])) return 'menciona el pedido sin hecho';
  if (f('vxNiegaCatalogo')(t)) return 'niega el catálogo';
  if (f('vxModeloNoSabe')(t, textoCliente)) return 'el modelo dice que no sabe';
  if (f('rxNumerosSinRespaldo')(f('vxSinDatosDelComercio')(t, c), c['vendibles'], norm, a, (n: string) => f('vxNiegaExistencia')(n))) return `cifra sin respaldo en el catálogo (rxNumerosSinRespaldo: «${cifraSinRespaldo(f('vxSinDatosDelComercio')(t, c) as string, c, a)}»)`;
  if (f('vxNiegaExistencia')(t) && f('vxNiegaLoQueHay')(t, c)) return 'niega algo que el catálogo tiene';
  if (/[¿?]/.test(t)) return 'queda una pregunta';
  if (f('rxAfirmaAccion')(t, norm)) return 'afirma una acción (rxAfirmaAccion)';
  if (!f('rxAnclado')(t, textoCliente, c['vendibles'], norm)) return 'no anclado a lo que preguntó el cliente (rxAnclado)';
  if (f('rxPreciosCruzados')(f('mtNombrarIds')(f('tmLimpiar')(texto), c['vendibles']), f('vxPiezasConPrecios')(c))) return 'precio pegado a otra pieza (rxPreciosCruzados)';
  const sel = (L['vxCz'] as J)['seleccion'](textoCliente, c['vendibles']) as J | null;
  const co = sel && Array.isArray(sel['todas']) ? (sel['todas'] as J[]).map((x) => x['v']) : [];
  if (co.length > 0 && !f('rxNombraAlguna')(t, co, norm)) return 'no nombra ninguna pieza que coincide con el nombre COMPLETO del catálogo ni su área (rxNombraAlguna)';
  if (co.length > 0 && !f('vxNiegaExistencia')(t) && f('rxNombraOtras')(t, co, c['vendibles'], norm)) return 'nombra otras piezas que no coinciden (rxNombraOtras)';
  if (co.length > 0 && !f('rxAgregaInformacion')(t, co, norm)) return 'solo nombres y precios (rxAgregaInformacion)';
  return '';
}

/** La primera cifra que `rxNumerosSinRespaldo` no encuentra respaldada (réplica de su bucle, solo para nombrarla en la columna). */
function cifraSinRespaldo(texto: string, c: J, topes: J): string {
  const L = lib(), f = (n: string) => L[n] as (...a: unknown[]) => unknown, norm = f('vcNorm') as (s: string) => string;
  const sin = texto.replace(L['RX_RE_BS'] as RegExp, ' ').replace(L['RX_RE_ARS'] as RegExp, ' ').split('\n').map((l) => l.replace(/^\s*\d{1,2}[.)]\s/, ' ')).join('\n');
  const cifras = f('rxCifrasDeLasPiezas')(c['vendibles'], norm) as Set<string>;
  for (const cl of String(f('rxSinMiles')(f('rxSinHoras')(sin))).split(L['RX_RE_CORTE_CLAUSULA'] as RegExp)) {
    const n = norm(cl || '');
    if (n === '' || f('vxNiegaExistencia')(n)) continue;
    const tk = n.split(' ').filter((x) => x !== '');
    for (let i = 0; i < tk.length; i++) if (/^\d+$/.test(tk[i]!) && !cifras.has(tk[i]!) && !f('rxEsTecnica')(tk, i, topes['unidades']) && !(topes['cantidades'] as Set<string>).has(f('rxPalabraTras')(tk, i) as string)) return `${tk[i]} en «${n.slice(0, 80)}»`;
  }
  return '?';
}

/** El contexto de la réplica: el que arma el flujo para el turno (catálogo de la corrida, datos del comercio, teléfono, lista de prueba). */
export function contextoDeReplica(c: Caso, tel: string, lista: string): J {
  const L = lib(), resp = catalogoDe(c.pais), base = { ...BASE, telefonosDePrueba: lista };
  const cat = (L['vxCatalogo'] as (...a: unknown[]) => J)(resp, AHORA, base, c.pais);
  return { cfg: {}, base, t: {}, from: tel, ahora: AHORA, catalogo: cat, mercado: c.pais, respCatalogo: resp, vendibles: cat['vendibles'], vendiblesOtroMercado: [], enlace: 'https://www.casasmartbermejo.com', panel: { ok: true, cuerpo: {} } };
}

const sinSignos = (s: string): string => String(lib()['vcNorm'] ? (lib()['vcNorm'] as (x: string) => string)(s) : s.toLowerCase()).replace(/[^a-z0-9]+/g, ' ').trim();
/** Las oraciones del texto del modelo (de 20 caracteres o más) y cuántas llegaron al cliente. */
export function oracionesQueSalieron(textoModelo: string, salida: string): { total: number; salen: number } {
  const ors = textoModelo.split(/(?<=[.!?:;])\s+/).map(sinSignos).filter((x) => x.length >= 20);
  const s = ' ' + sinSignos(salida) + ' ';
  return { total: ors.length, salen: ors.filter((o) => s.includes(' ' + o + ' ')).length };
}

/** Lo que devolvió el modelo en el último turno que lo llamó (texto y líneas propuestas), leído de la salida de «Conversar con el modelo». */
export function respuestaDelModelo(turnos: ResultadoTurno[]): { texto: string; lineas: unknown[]; textoCliente: string } | null {
  for (const t of [...turnos].reverse()) {
    const cm = (t.porNodo['Conversar con el modelo'] ?? [])[0] as J | undefined;
    if (!cm) continue;
    // Lo CRUDO: la respuesta de Anthropic (la herramienta `responder`) si la hubo; si no, lo que entregó «Conversar con el modelo» (el doble: `content.parts`; el Code real: `candidates[0].content.parts`).
    const an = (t.porNodo['Conversar con el modelo (Anthropic)'] ?? [])[0] as J | undefined;
    const herramienta = Array.isArray(an?.['content']) ? (an!['content'] as J[]).find((x) => x['type'] === 'tool_use') : undefined;
    const partes = ((cm['content'] as J | undefined)?.['parts'] ?? ((((cm['candidates'] as J[] | undefined) ?? [])[0]?.['content'] as J | undefined)?.['parts'])) as J[] | undefined;
    let j: J = {};
    if (herramienta && typeof herramienta['input'] === 'object') j = herramienta['input'] as J;
    else try { j = JSON.parse(String((partes ?? [])[0]?.['text'] ?? '{}')) as J; } catch { j = {}; }
    const dt = (t.porNodo['Decidir turno'] ?? [])[0] as J | undefined;
    return { texto: String(j['texto'] ?? ''), lineas: Array.isArray(j['lineas']) ? (j['lineas'] as unknown[]) : [], textoCliente: String(dt?.['textoCliente'] ?? '') };
  }
  return null;
}

/** La columna «salida» de un caso: exacto (plan, llamadas al modelo, oraciones que salieron) + la regla (réplica) cuando el texto del modelo no salió entero. */
export function salidaDe(c: Caso, modo: Modo, tel: string, lista: string, turnos: ResultadoTurno[], pedidoEnCurso: boolean): string {
  const planes = [...new Set(turnos.map((t) => String((((t.porNodo['Armar mensajes'] ?? [])[0] as J | undefined)?.['plan']) ?? 'sin mensajes')))];
  const llamadas = turnos.reduce((s, t) => s + (t.porNodo['Conversar con el modelo'] ?? []).length, 0);
  const salida = turnos.flatMap((t) => t.mensajes.map((x) => x.cuerpo)).join('\n');
  const r = respuestaDelModelo(turnos);
  const base = `plan ${planes.join('+')}; modelo llamado ${llamadas} vez/veces`;
  if (llamadas === 0 || r === null) return `CÓDIGO sin modelo (${base})`;
  const o = oracionesQueSalieron(r.texto, salida);
  const enCurso = pedidoEnCurso || r.lineas.length > 0;
  if (o.total > 0 && o.salen === o.total) {
    // Control de la réplica: si el flujo dejó salir el texto entero con el pedido vacío de un número de la lista, la réplica tiene que dejarlo pasar también.
    const control = modo === 'lista' && !enCurso ? reglaQueDescarta(r.texto, r.textoCliente, contextoDeReplica(c, tel, lista), r.lineas) : '';
    return `MODELO íntegro (${base})${control !== '' ? ` RÉPLICA DISCREPA: ${control}` : ''}`;
  }
  const como = o.salen > 0 ? `MODELO recortado: salen ${o.salen} de ${o.total} oraciones` : 'CÓDIGO reemplazó el texto del modelo';
  if (modo === 'fuera') return `${como} (${base}; número fuera de la lista de prueba: ${enCurso ? 'con pedido en curso rige la redacción de main (vxRedaccion)' : 'con el pedido vacío responde el código (compuerta)'})`;
  const regla = reglaQueDescarta(r.texto, r.textoCliente, contextoDeReplica(c, tel, lista), r.lineas);
  const exacta = enCurso ? 'réplica NO exacta (pedido en curso: la rama de externo-modelo.js es otra)' : 'réplica de vxTextoLibre';
  return `${como} (${base}; ${regla !== '' ? `${exacta}: ${regla}` : `${exacta} lo deja pasar: lo reemplazó o recortó otra rama del flujo (texto fijo, procedimiento, ventana tras derivar, pase a recepción, salida limpia); no se puede saber con exactitud cuál`})`;
}
