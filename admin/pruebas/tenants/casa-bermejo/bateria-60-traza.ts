/**
 * LA COLUMNA «SALIDA» DE LA BATERÍA DE 60 (19/12/2026): si salió el texto del modelo, o si el código lo reemplazó o lo recortó, y por qué regla o camino. Módulo compartido (no es una suite).
 *
 * Lo EXACTO viene del turno: el plan con el que respondió el flujo (`resumen.plan` de «Armar mensajes», el mismo que lee «Resumen del turno»), cuántas veces se llamó al modelo y cuántas
 * oraciones del texto del modelo llegaron al cliente. El flujo NO expone la regla que descarta el texto libre: se llama a `vxTextoLibre` DEL CÓDIGO CARGADO (las librerías de
 * `construir.mjs`, la misma fuente que arma el flujo) con un contexto armado como el del flujo (catálogo, datos, teléfono) y se observa qué red descartó (ver «el espía»). No se copia
 * ninguna regla: un cambio del código cambia la columna sin tocar este archivo.
 * La réplica es exacta para el pedido VACÍO de un número de la lista; con pedido en curso, ventana tras derivar o un texto fijo del código, la rama de `externo-modelo.js` es otra y se dice.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { J } from '../../lib/flujo';
import type { ResultadoTurno } from '../../lib/n8n-de-mentira';
import vm from 'node:vm';
import { leerFuentes } from '../../core/fuente-vm';
import { configBaseDeLosDatos } from './datos-del-comercio';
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
// El código CARGADO, en un contexto propio (como `cargarFuenteConDatos`, con los mismos datos del comercio), para poder observar sus llamadas sin copiar ninguna regla.
const CODIGO = `function cnPrimero() { return null; }\n${leerFuentes(RUTAS)}\ncnPrimero = function (nombre) { return nombre === 'Config base' ? __CONFIG_BASE__ : null; };`;
let CTX: Record<string, unknown> | null = null;
const lib = (): J => {
  if (CTX) return CTX as J;
  const contexto = Object.assign(Object.create(null) as Record<string, unknown>, { __CONFIG_BASE__: configBaseDeLosDatos() });
  vm.runInNewContext(CODIGO, contexto);
  CTX = contexto;
  espiar(contexto);
  return contexto as J;
};

/**
 * EL ESPÍA. La regla que descarta el texto libre NO se copia: se llama a `vxTextoLibre` del código cargado (sigue cualquier cambio del código) y se observa qué llamó. Cada función global
 * que `vxTextoLibre` o `vxRedaccionAmpliada` invocan por nombre (se leen de su propio texto) se envuelve en el contexto para anotar quién la llamó. Como el código es una sucesión de
 * `if (condición) return ''`, la ÚLTIMA llamada directa antes de devolver '' es la de la condición que descartó (en `a || !b(...)`, la última evaluada). Si esa llamada es
 * `vxRedaccionAmpliada` y devolvió '', se baja a su última llamada directa. Lo que el código hace sin llamar a una función global (una expresión regular en línea, una constante) no se
 * puede nombrar: se dice «en línea, después de <última función>».
 */
interface Llamada { nombre: string; padre: string; resultado: unknown }
let registro: Llamada[] | null = null;
const pila: string[] = [];
const OBSERVADAS = ['vxTextoLibre', 'vxRedaccionAmpliada'];
function espiar(ctx: Record<string, unknown>): void {
  const nombres = new Set<string>();
  for (const f of OBSERVADAS) {
    const fn = ctx[f];
    if (typeof fn !== 'function') throw new Error(`bateria-60-traza: el código cargado no tiene ${f}`);
    for (const m of String(fn).matchAll(/(?<![\w.$])([A-Za-z_$][\w$]*)\s*\(/g)) if (typeof ctx[m[1]!] === 'function') nombres.add(m[1]!);
  }
  for (const n of [...nombres, ...OBSERVADAS]) {
    const original = ctx[n] as (...a: unknown[]) => unknown;
    if ((original as { espia?: boolean }).espia) continue;
    const envuelta = function (this: unknown, ...a: unknown[]): unknown {
      const padre = pila[pila.length - 1] ?? '';
      pila.push(n);
      try {
        const resultado = original.apply(this, a);
        if (registro && OBSERVADAS.includes(padre)) registro.push({ nombre: n, padre, resultado });
        return resultado;
      } finally { pila.pop(); }
    };
    (envuelta as { espia?: boolean }).espia = true;
    ctx[n] = envuelta;
  }
}

/** Nombres legibles de las redes conocidas; una red nueva del código sale con su nombre de función. */
const LEGIBLE: Record<string, string> = {
  vxTextoLibreHabilitado: 'compuerta: número fuera de la lista de prueba', vxPideDatoProhibido: 'pide un dato prohibido', rxSoloInforma: 'nada informa', cmRedaccionConOpciones: 'filtro de redacción común',
  rxLineas: 'más líneas que el tope', dvRevisar: 'detectores de venta', vxNiegaIaImplicita: 'niega IA implícita', rxMontosValidos: 'monto sin respaldo en el catálogo', rxSinPreguntas: 'solo preguntas',
  vxAfirmaAgregado: 'afirma haber agregado', vxDaPorHecho: 'da por hecha una acción', vxMencionaPedidoSinHecho: 'menciona el pedido sin hecho', vxNiegaCatalogo: 'niega el catálogo',
  vxModeloNoSabe: 'el modelo dice que no sabe', rxNumerosSinRespaldo: 'cifra sin respaldo en el catálogo', vxNiegaLoQueHay: 'niega algo que el catálogo tiene', rxAfirmaAccion: 'afirma una acción',
  rxAnclado: 'no anclado a lo que preguntó el cliente', rxPreciosCruzados: 'precio pegado a otra pieza', rxNombraAlguna: 'no nombra ninguna pieza que coincide', rxNombraOtras: 'nombra otras piezas que no coinciden',
  rxAgregaInformacion: 'solo nombres y precios', cbCanon: 'NIEGA_IA o palabra de cobro prohibida', vcNorm: 'expresión en línea (NIEGA_IA, pregunta o similar)',
};
const nombrar = (l: Llamada | undefined): string => (l ? `${LEGIBLE[l.nombre] ? `${LEGIBLE[l.nombre]} ` : ''}(${l.nombre})` : 'sin llamadas: lo descartó una condición en línea al comienzo');

/** La red que descarta el texto libre, según el código CARGADO (`vxTextoLibre`), o '' si el texto sale. `propuestas`: las líneas que devolvió el modelo. Antes, la gestión, que decide `externo-modelo.js` (llamando al código cargado). */
export function reglaQueDescarta(texto: string, textoCliente: string, c: J, propuestas: unknown[]): string {
  const L = lib();
  if ((L['vxTextoLibreHabilitado'] as (x: J) => boolean)(c) && (L['vxPrometeGestion'] as (t: string) => boolean)(texto)) return 'gestión (vxPrometeGestion): pasa con recepción';
  registro = [];
  let sale = '';
  try { sale = String((L['vxTextoLibre'] as (...a: unknown[]) => unknown)(texto, textoCliente, c, propuestas)); } finally { pila.length = 0; }
  const reg = registro; registro = null;
  if (sale !== '') return '';
  const directas = reg.filter((x) => x.padre === 'vxTextoLibre');
  let ultima = directas[directas.length - 1];
  if (ultima && ultima.nombre === 'vxRedaccionAmpliada' && ultima.resultado === '') {
    const internas = reg.filter((x) => x.padre === 'vxRedaccionAmpliada');
    return `${nombrar(internas[internas.length - 1])}, dentro de vxRedaccionAmpliada`;
  }
  return nombrar(ultima);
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
    const control0 = modo === 'lista' && !enCurso ? reglaQueDescarta(r.texto, r.textoCliente, contextoDeReplica(c, tel, lista), r.lineas) : '';
    // Método del texto libre (PR #1379, regla 5): la promesa de recepción ya no descarta el texto; sale ENTERO con el pase. Esa «discrepancia» de la réplica vieja es lo esperado.
    const control = control0.startsWith('gestión') ? '' : control0;
    return `MODELO íntegro (${base})${control !== '' ? ` RÉPLICA DISCREPA: ${control}` : ''}`;
  }
  const como = o.salen > 0 ? `MODELO recortado: salen ${o.salen} de ${o.total} oraciones` : 'CÓDIGO reemplazó el texto del modelo';
  if (modo === 'fuera') return `${como} (${base}; número fuera de la lista de prueba: ${enCurso ? 'con pedido en curso rige la redacción de main (vxRedaccion)' : 'con el pedido vacío responde el código (compuerta)'})`;
  const regla = reglaQueDescarta(r.texto, r.textoCliente, contextoDeReplica(c, tel, lista), r.lineas);
  const exacta = enCurso ? 'réplica NO exacta (pedido en curso: la rama de externo-modelo.js es otra)' : 'réplica de vxTextoLibre';
  return `${como} (${base}; ${regla !== '' ? `${exacta}: ${regla}` : `${exacta} lo deja pasar: lo reemplazó o recortó otra rama del flujo (texto fijo, procedimiento, ventana tras derivar, pase a recepción, salida limpia); no se puede saber con exactitud cuál`})`;
}
