/**
 * ZONA PLATAFORMA — NÚCLEO COMPARTIDO DEL REINICIO DE UN TELÉFONO.
 *
 * Lo usan DOS consumidores y por eso es UNA sola copia (Andres, 10/12/2026: reiniciar un teléfono desde la consola de Plataforma):
 *   · los scripts `scripts/plataforma/resetear-telefono-prueba.mjs` y `resetear-ficha-flujo.mjs`, que lo importan directo con Node
 *     (por eso este archivo usa SOLO sintaxis de TypeScript borrable y NO importa nada: ni valores ni rutas del paquete);
 *   · la Function `reiniciarTelefono.ts`, que lo compila con el resto de `functions/`.
 *
 * Aquí vive la lógica de limpieza (lectura, clasificación, relectura, escritura con precondiciones, verificación). Los scripts le
 * agregan sus argumentos, su lista cerrada de teléfonos, el respaldo en disco y el formato de salida; la Function, su autorización,
 * la verificación con ficha y el respaldo en Storage. Nada de esto conoce comercios por nombre: lo que es de un comercio llega por
 * parámetro (`soloVentaMinima`, la tabla de nombres de flujo).
 *
 * Qué limpia (solo ese teléfono y ese tenant): sesiones y cupos de turno, `solicitud`, atención, pausa por persona (Tomar) y la
 * ficha del teléfono en el `staticData` del flujo de n8n. Qué NO toca nunca: el contacto bloqueado, los contadores acumulados, los
 * posibles restos. El detalle está en el encabezado de `resetear-telefono-prueba.mjs`.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Cualquiera = any;

export const ESPERA_FINAL_MS = 150_000; // más que la ejecución más larga del flujo
export const ID_TENANT = /^[a-z0-9][a-z0-9-]{2,59}$/;
/** Los demos y la cuenta de NovuChat no se reinician, ni con el script ni desde la consola, salvo `RESERVADO_CON_REINICIO`. */
export const TENANTS_RESERVADOS: readonly string[] = Object.freeze(['novuchat', 'ensayo', 'demo-venta', 'demo-agendamiento']);
/** La única excepción (Andres, 15/12/2026): el chat de captación de NovuChat, la misma en el script y en la consola. */
export const RESERVADO_CON_REINICIO = 'novuchat';
export const ESPACIOS_SESION: readonly string[] = Object.freeze(['venta-minima', 'venta-minima-prueba']);
export const CLAVES_CUPO: readonly string[] = Object.freeze(['transferencias', 'pedidos']);
export const COLECCIONES: readonly string[] = Object.freeze(['sesionesDeTurno', 'cuposDeTurno']);
export const MAX_ESCANEO = 20000;
export const MAX_DOCUMENTOS = 200;
/** Tope entre la última lectura de n8n y el PUT: más que eso, la ventana de carrera es demasiado grande y se aborta. */
export const LIMITE_JUSTO_PUT_MS = 500;
export const MS_VENTANA_ATENCION = 24 * 60 * 60 * 1000; // igual que `core/conteo/atencion.ts` (ventana de facturación de 24 h)

const esObjeto = (v: unknown): boolean => v !== null && typeof v === 'object';
const esObjetoPlano = (v: unknown): boolean => v !== null && typeof v === 'object' && !Array.isArray(v);

// ---------------------------------------------------------------------------
// n8n: dirección, huella y ficha del teléfono en el staticData
// ---------------------------------------------------------------------------

/** Un segmento del camino puede traer un teléfono (también en claves mixtas, p. ej. «tel_…»): toda secuencia de 6+ dígitos sale como #. */
const segmento = (k: string): string => k.replace(/\d{6,}/g, '#').slice(0, 40);
/** Una clave de teléfono completo (solo dígitos): la ficha de ALGUIEN; si no es la del teléfono pedido, no se entra ni se toca. */
const esClaveDeTelefono = (k: string): boolean => /^\d{8,}$/.test(k);
export const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (esObjeto(x) && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

/** Valida la dirección de n8n: https (o http solo en esta misma máquina), sin credenciales, ruta, consulta ni fragmento. Pura. */
export function validarBaseUrl(valor: unknown): { ok: true; origen: string } | { ok: false; codigo: string } {
  let u: URL;
  try { u = new URL(typeof valor === 'string' ? valor : ''); } catch { return { ok: false, codigo: 'n8n-url-invalida' }; }
  const local = u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if ((u.protocol !== 'https:' && !local) || u.username || u.password) return { ok: false, codigo: 'n8n-sin-https' };
  if ((u.pathname !== '/' && u.pathname !== '') || u.search || u.hash) return { ok: false, codigo: 'n8n-url-con-ruta' };
  return { ok: true, origen: u.origin };
}

/**
 * Puro: del staticData a (nuevo staticData, cuántas entradas se borran y en qué contenedor). No muta la entrada.
 * Qué forma de clave espera: el teléfono COMPLETO en dígitos, tal cual lo guarda el flujo (`messages[0].from`, sin «+» ni prefijo), ya sea como
 * clave de un mapa de fichas o como `from` de un objeto. Otras formas (+591…, c_591…, solo los 8 últimos dígitos, el teléfono suelto en una
 * lista) NO se borran: se informan como «posibles restos» (`restos`) para que el operador las revise.
 * Reglas de seguridad: (1) se borra por clave solo dentro de un contenedor (nunca una clave de la raíz del staticData); (2) se borra por
 * `from` solo un VALOR de un mapa o un ELEMENTO de una lista a profundidad 2 o más (nunca `global` ni `node:*`) y nunca un objeto que
 * guarde fichas de otros (con claves de teléfono): borraría un contenedor entero; (3) no se entra en la ficha de OTRO teléfono (clave de
 * teléfono distinta, o `from` distinto), porque lo que haya adentro es de ese otro.
 */
export function sinFicha(staticData: Cualquiera, tel: string, recoger?: unknown[]): { nuevo: Cualquiera; total: number; porContenedor: Record<string, number>; restos: number } {
  const nuevo = JSON.parse(JSON.stringify(staticData ?? {}));
  const porContenedor: Record<string, number> = {};
  // `recoger` (opcional): recibe `[ruta, valor]` de cada entrada que se borraría, para huellar SOLO lo que es de ese teléfono.
  const anotar = (ruta: string[], valor?: unknown): void => { const n = ruta.join('.') || '(raíz)'; porContenedor[n] = (porContenedor[n] ?? 0) + 1; recoger?.push([n, valor]); };
  const guardaFichas = (o: Cualquiera): boolean => esObjetoPlano(o) && Object.keys(o).some(esClaveDeTelefono);
  const deTelefono = (v: Cualquiera): boolean => esObjetoPlano(v) && 'from' in v && String(v.from) === tel && !guardaFichas(v);
  const deOtro = (k: string, v: Cualquiera): boolean => (esClaveDeTelefono(k) && k !== tel) || (esObjetoPlano(v) && 'from' in v && String(v.from) !== tel);
  // `prof` es la profundidad del contenedor `o` (la raíz es 0; `global` es 1).
  const recorrer = (o: Cualquiera, ruta: string[], prof: number): void => {
    if (Array.isArray(o)) {
      for (let i = o.length - 1; i >= 0; i--) {
        if (prof >= 1 && deTelefono(o[i])) { anotar(ruta.concat('[]'), o[i]); o.splice(i, 1); } else if (esObjeto(o[i]) && !deOtro('', o[i])) recorrer(o[i], ruta.concat('[]'), prof + 1);
      }
      return;
    }
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (prof >= 1 && k === tel) { anotar(ruta, v); delete o[k]; } else if (prof >= 1 && prof + 1 >= 2 && deTelefono(v)) { anotar(ruta, v); delete o[k]; } else if (esObjeto(v) && !deOtro(k, v)) recorrer(v, ruta.concat(segmento(k)), prof + 1);
    }
  };
  if (esObjeto(nuevo)) recorrer(nuevo, [], 0);
  const total = Object.values(porContenedor).reduce((a, b) => a + b, 0);
  const sufijo = tel.slice(-8);
  let restos = 0;
  const buscar = (o: Cualquiera): void => {
    for (const k of Array.isArray(o) ? o.keys() : Object.keys(o)) {
      const v = o[k];
      if (String(k).includes(sufijo) && !Array.isArray(o)) restos += 1;
      if (esObjeto(v)) buscar(v); else if (typeof v === 'string' || typeof v === 'number') { if (String(v).includes(sufijo)) restos += 1; }
    }
  };
  if (esObjeto(nuevo)) buscar(nuevo);
  return { nuevo, total, porContenedor, restos };
}

/** Cuántas entradas del teléfono quedan (mismo criterio exacto que el borrado; no es una búsqueda de subcadena). */
export const quedan = (staticData: Cualquiera, tel: string): number => sinFicha(staticData, tel).total;

/**
 * La única excepción al WhatsApp Trigger (Andres, botón del 15/12/2026): el chat de captación de NovuChat (tenant `novuchat`) recibe por
 * un trigger con la credencial de SU app, no de AAB1-WA-Prod (la prohibición 7 es sobre AAB1). Vale solo para ese tenant y solo si TODO
 * trigger del flujo lleva esa credencial; una llamada a `/subscriptions` o `subscribed_apps` sigue prohibida siempre.
 */
export const TRIGGER_PROPIO = { tenant: 'novuchat', credencial: 'WhatsApp Trigger NovuChat' } as const;

/** Prohibiciones 5 y 7 de CLAUDE.md: nunca un WhatsApp Trigger ni una llamada a `/subscriptions` / `subscribed_apps` en el flujo que se reescribe. */
export function nodosProhibidos(nodes: unknown, tenant?: string): boolean {
  if (!Array.isArray(nodes)) return true;
  const triggerPermitido = (n: Cualquiera): boolean => tenant === TRIGGER_PROPIO.tenant
    && Object.keys(n?.credentials ?? {}).length === 1 && n?.credentials?.whatsAppTriggerApi?.name === TRIGGER_PROPIO.credencial;
  return nodes.some((n: Cualquiera) => (n?.type === 'n8n-nodes-base.whatsAppTrigger' && !triggerPermitido(n)) || /\/subscriptions|subscribed_apps/i.test(JSON.stringify(n ?? {})));
}

export const huellaN8n = (f: Cualquiera): string => JSON.stringify([f.staticData, f.nodes, f.connections, f.settings, f.active]);

// ---------------------------------------------------------------------------
// Tenant y flujo
// ---------------------------------------------------------------------------

/**
 * El flujo vivo de un tenant: por el nombre exacto de la `tabla` (nombres de flujo por tenant, que pasa quien llama) o, si el tenant no
 * está en ella, el que lleva «(<tenant>)» en su nombre (convención «NovuChat — <Cliente> (<tenant>)»). Siempre con el prefijo «NovuChat».
 */
export const esFlujoDelTenant = (nombre: unknown, tenant: string, tabla: Record<string, string> = {}): boolean =>
  typeof nombre === 'string' && (Object.hasOwn(tabla, tenant) ? nombre === tabla[tenant] : (nombre.startsWith('NovuChat') && nombre.includes(`(${tenant})`)));

/** ¿La ficha tiene un flujo y no está dada de baja? Puro: `ficha` es el documento `tenants/{id}`. */
export const fichaConFlujo = (ficha: Cualquiera): boolean => Boolean(ficha) && typeof ficha === 'object' && ficha.estado !== 'dado_de_baja'
  && ((Array.isArray(ficha.flujos) && ficha.flujos.length > 0) || (Array.isArray(ficha.modulos) && ficha.modulos.length > 0));

// ---------------------------------------------------------------------------
// Firestore: documentos del teléfono
// ---------------------------------------------------------------------------

/**
 * Puro: ¿qué hacer con un documento? `coleccion` ∈ COLECCIONES; `id`; `phoneNumberId` (campo del documento).
 * Devuelve 'borrar' (forma exacta, de este teléfono y —si `soloVentaMinima`— de venta-minima), 'otro' (de este teléfono pero de otro espacio o
 * clave: no se toca), 'resto' (posible resto: otra forma de clave del mismo teléfono, o su `phoneNumberId` no coincide: no se toca) o 'ajeno'.
 * `soloVentaMinima`: un comercio que conserva sus espacios y claves de cupo; en los demás, cualquier espacio o clave de ESE teléfono es estado de prueba.
 */
export function clasificar(coleccion: string, id: string, phoneNumberId: unknown, tel: string, soloVentaMinima: boolean): 'borrar' | 'otro' | 'resto' | 'ajeno' {
  const partes = String(id).split('~');
  const exacto = `wa_${tel}`;
  const esperadas = coleccion === 'sesionesDeTurno' ? 3 : 4;
  if (partes.length === esperadas && partes[2] === exacto) {
    if (typeof phoneNumberId !== 'string' || phoneNumberId !== partes[0]) return 'resto';
    if (!soloVentaMinima) return partes[1] ? 'borrar' : 'otro';
    if (coleccion === 'sesionesDeTurno') return ESPACIOS_SESION.includes(partes[1] ?? '') ? 'borrar' : 'otro';
    return CLAVES_CUPO.includes(partes[1] ?? '') ? 'borrar' : 'otro';
  }
  // Posibles restos = OTRA FORMA DE CLAVE del mismo teléfono: la forma exacta en un id mal formado, con «+» o con otro agregado, o el teléfono
  // sin el código de país (los 8 o más últimos dígitos, más corto que el completo). Un teléfono distinto —aunque comparta prefijo o sufijo— es ajeno.
  for (const seg of partes.slice(1)) {
    if (seg === exacto) return 'resto';
    const d = seg.replace(/\D/g, '');
    if (d !== '' && (d === tel || (d.length >= 8 && d.length < tel.length && tel.endsWith(d)))) return 'resto';
  }
  return 'ajeno';
}

const rutaColeccion = (tenant: string, c: string): string => `tenants/${tenant}/${c}`;
export const sello = (t: Cualquiera): string => (t && typeof t.toDate === 'function' ? t.toDate().toISOString() : String(t ?? ''));

/** Una lectura barata de cada colección (solo `phoneNumberId`) y su clasificación. No devuelve contenido. */
export async function escanear(db: Db, tenant: string, tel: string, soloVentaMinima: boolean): Promise<{ borrar: Cualquiera[]; otro: number; resto: number; porColeccion: Record<string, number> }> {
  const r: { borrar: Cualquiera[]; otro: number; resto: number; porColeccion: Record<string, number> } = { borrar: [], otro: 0, resto: 0, porColeccion: {} };
  for (const c of COLECCIONES) {
    const s = await db.collection(rutaColeccion(tenant, c)).select('phoneNumberId').limit(MAX_ESCANEO + 1).get();
    if (s.docs.length > MAX_ESCANEO) throw Object.assign(new Error('escaneo'), { code: 'escaneo-demasiado-grande' });
    r.porColeccion[c] = 0;
    for (const d of s.docs) {
      const k = clasificar(c, d.id, d.get ? d.get('phoneNumberId') : d.data?.()?.phoneNumberId, tel, soloVentaMinima);
      if (k === 'borrar') { r.borrar.push({ coleccion: c, id: d.id, ref: d.ref, sello: sello(d.updateTime), updateTime: d.updateTime }); r.porColeccion[c] = (r.porColeccion[c] ?? 0) + 1; }
      else if (k === 'otro') r.otro += 1;
      else if (k === 'resto') r.resto += 1;
    }
  }
  return r;
}

export const msDe = (v: Cualquiera): number | null => {
  if (v && typeof v.toMillis === 'function') return v.toMillis();
  if (v && typeof v.toDate === 'function') return v.toDate().getTime();
  if (v && typeof v.seconds === 'number') return v.seconds * 1000;
  return null;
};

const UID_DE_PERSONA = /^[A-Za-z0-9_-]{1,128}$/;
const INACTIVIDAD_MS = 30 * 60_000; // `turno.ts`: la persona se queda 30 min sin actividad
const MARGEN_RELOJ_MS = 5 * 60_000;
/**
 * ¿La pausa por persona está VIGENTE? Mismo criterio que `leerTurno` + `turnoVigente` (turno.ts): `responde: 'persona'`, `tomadoPor` con forma de uid,
 * `tomadoEn` y `actividadPersonaEn` legibles (y no del futuro lejano), y sin vencer ni por inactividad (30 min) ni por la ventana de 24 h del último
 * entrante (sin dato = cerrada). Un turno ilegible o vencido NO pausa al asistente y no se reescribe.
 */
export function pausaVigente(turno: Cualquiera, ultimoEntranteEn: unknown, ahoraMs: number): boolean {
  if (!esObjetoPlano(turno) || turno.responde !== 'persona') return false;
  if (typeof turno.tomadoPor !== 'string' || !UID_DE_PERSONA.test(turno.tomadoPor)) return false;
  const tomado = msDe(turno.tomadoEn); const actividad = msDe(turno.actividadPersonaEn);
  if (tomado === null || actividad === null) return false;
  if (turno.devueltoEn !== undefined && msDe(turno.devueltoEn) === null) return false;
  if (turno.motivoDevolucion !== undefined && !['manual', 'inactividad', 'ventana'].includes(turno.motivoDevolucion)) return false;
  if (actividad > ahoraMs + MARGEN_RELOJ_MS || tomado > ahoraMs + MARGEN_RELOJ_MS) return false;
  const ultimo = msDe(ultimoEntranteEn);
  if (ultimo === null || ultimo > ahoraMs + MARGEN_RELOJ_MS) return false;
  return ahoraMs < ultimo + MS_VENTANA_ATENCION && ahoraMs < actividad + INACTIVIDAD_MS;
}

/**
 * Lee SOLO unos campos de la conversación del teléfono (ruta derivada del teléfono y del tenant; nunca de un dato leído):
 *   · `solicitud` (cobro pendiente);
 *   · la ATENCIÓN (`core/conteo/atencion.ts`, `ingesta.ts`): `atencionDesde` (ancla de la ventana de 24 h), `mensajesVentana` (respuestas del
 *     asistente en la ventana vigente) y `atencionEstado` (`normal`/`operador`/`bloqueado`, anotado por la ingesta). Con la ventana vigente y 50 o
 *     más respuestas el asistente pasa al aviso fijo de «operador»; con 100, calla. Se calcula como el servidor: sin ancla o con la ventana vencida
 *     las respuestas valen 0;
 *   · la PAUSA POR PERSONA (`turno.responde === 'persona'`, Tomar): hace callar al asistente (`decidirPausa`, `pausa.ts`);
 *   · `bloqueada` (contacto bloqueado en la Consola): solo informativa, nunca se toca.
 */
export async function leerSolicitud(db: Db, tenant: string, tel: string, ahoraMs: number = Date.now()): Promise<Cualquiera> {
  const ref = db.doc(`${rutaColeccion(tenant, 'conversaciones')}/wa_${tel}`);
  const [snap] = await db.getAll(ref, { fieldMask: ['solicitud', 'turno', 'bloqueada', 'atencionDesde', 'mensajesVentana', 'atencionEstado', 'ultimoEntranteEn'] });
  const g = (c: string): Cualquiera => (snap.exists ? snap.get(c) : undefined);
  const valor = g('solicitud');
  const hay = esObjetoPlano(valor);
  const ancla = msDe(g('atencionDesde'));
  const vigente = ancla !== null && ahoraMs - ancla < MS_VENTANA_ATENCION;
  const crudoN = g('mensajesVentana');
  const respuestas = vigente && typeof crudoN === 'number' && Number.isFinite(crudoN) ? Math.max(0, Math.trunc(crudoN)) : 0;
  const crudoE = g('atencionEstado');
  const estado = crudoE === 'operador' || crudoE === 'bloqueado' ? crudoE : 'normal';
  const at = { estado, respuestas, vigente, sucia: respuestas > 0 || estado !== 'normal', previo: {
    ...(g('atencionDesde') !== undefined ? { atencionDesde: g('atencionDesde') } : {}),
    ...(crudoN !== undefined ? { mensajesVentana: crudoN } : {}),
    ...(crudoE !== undefined ? { atencionEstado: crudoE } : {}),
  } };
  const turno = g('turno');
  const turnoPersona = pausaVigente(turno, g('ultimoEntranteEn'), ahoraMs);
  // Solo `true` exacto bloquea (como `estaBloqueada`, pausa.ts); cualquier otro valor raro se informa aparte y NO cuenta como bloqueo.
  const bloqueada = g('bloqueada') === true;
  const bloqueadaRara = g('bloqueada') !== undefined && g('bloqueada') !== null && g('bloqueada') !== false && g('bloqueada') !== true;
  const sucia = hay || at.sucia || turnoPersona;
  return {
    ref, hay, valor: hay ? valor : null, at, turnoPersona, turno: turnoPersona ? turno : null, turnoCrudo: turno, bloqueada, bloqueadaRara, sucia,
    anclaMs: ancla,
    sello: sello(snap.updateTime), updateTime: snap.updateTime, existe: snap.exists,
  };
}

export const clave = (b: Cualquiera[]): string => b.map((x) => `${x.coleccion}/${x.id}@${x.sello}`).sort().join('|');

/** Los documentos de `borrar` se codifican para el respaldo: las fechas de Firestore pasan a `{ __ts: ISO }` y vuelven al revertir. */
export const codificar = (v: Cualquiera): Cualquiera => {
  if (v && typeof v.toDate === 'function') return { __ts: v.toDate().toISOString() };
  if (v instanceof Date) return { __ts: v.toISOString() };
  if (Array.isArray(v)) return v.map(codificar);
  if (esObjetoPlano(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, codificar(x)]));
  return v;
};
export const decodificar = (v: Cualquiera): Cualquiera => {
  if (Array.isArray(v)) return v.map(decodificar);
  if (esObjetoPlano(v)) {
    const k = Object.keys(v);
    if (k.length === 1 && k[0] === '__ts' && typeof v.__ts === 'string' && !Number.isNaN(Date.parse(v.__ts))) return new Date(v.__ts);
    return Object.fromEntries(Object.entries(v).map(([n, x]) => [n, decodificar(x)]));
  }
  return v;
};

export const esPrecondicion = (e: Cualquiera): boolean => e?.code === 9 || e?.code === 'failed-precondition' || e?.code === 'FAILED_PRECONDITION';

// ---------------------------------------------------------------------------
// Lectura de todo lo del teléfono, resumen y veredicto
// ---------------------------------------------------------------------------

/** Lo que el núcleo necesita de la configuración: tenant, teléfono, flujo de n8n (id o null) y si el tenant conserva sus espacios. */
export interface CfgNucleo { tenant: string; tel: string; workflow: string | null; soloVentaMinima: boolean; aplicar: boolean; entorno?: string }

/** Lo que pasa a n8n quien llama: leer el flujo, reescribir su staticData y (opcional) esperar. */
export interface N8nNucleo { leer(): Promise<Cualquiera>; escribir(vivo: Cualquiera, staticData: Cualquiera): Promise<number>; esperar?(ms: number): Promise<void> }

/** UNA lectura de todo lo del teléfono: Firestore (turno, cupos, solicitud) y, si está configurado, el staticData de n8n. */
export async function leerTodo(cfg: CfgNucleo, db: Db, n8n: N8nNucleo | null): Promise<Cualquiera> {
  const e = await escanear(db, cfg.tenant, cfg.tel, cfg.soloVentaMinima);
  const s = await leerSolicitud(db, cfg.tenant, cfg.tel);
  let n: Cualquiera = null;
  if (n8n) {
    const vivo = await n8n.leer();
    const recogidas: unknown[] = [];
    const r = sinFicha(vivo.staticData, cfg.tel, recogidas);
    // `entradas`: solo lo que es de ESE teléfono (lo que se borraría), canonizado. Es lo que ata la confirmación a la verificación (el tráfico de otros no la rompe).
    n = { vivo, r, huella: huellaN8n(vivo), recogidas, entradas: canon({ recogidas, restos: r.restos }), prohibido: nodosProhibidos(vivo.nodes, cfg.tenant) };
  }
  return { e, s, n };
}
export const sucio = (t: Cualquiera): number => t.e.borrar.length + (t.s.hay ? 1 : 0) + (t.s.at.sucia ? 1 : 0) + (t.s.turnoPersona ? 1 : 0) + (t.n ? t.n.r.total : 0);
const textoAtencion = (a: Cualquiera): string => (a.respuestas > 0 || a.estado !== 'normal' ? `${a.estado} (${a.respuestas} respuestas en la ventana)` : 'normal (0 respuestas)');
export const restosDe = (t: Cualquiera): number => t.e.resto + (t.n ? t.n.r.restos : 0);

export interface ResumenTelefono {
  sesiones: number; cupos: number; cobroPendiente: boolean; atencion: { estado: string; respuestas: number };
  pausaTomar: boolean; n8n: number | 'omitido'; bloqueada: boolean; otros: number; posiblesRestos: number;
}
export type VeredictoReinicio = 'limpio' | 'aviso' | 'sucio' | 'bloqueada' | 'cambio' | 'ambiguo';
export interface ResultadoLimpieza { codigo: number; veredicto: VeredictoReinicio; antes: ResumenTelefono; despues: ResumenTelefono; avisos: string[] }

/** Solo conteos y banderas: nunca ids, contenido ni el teléfono. */
export const resumen = (t: Cualquiera): ResumenTelefono => ({
  sesiones: t.e.porColeccion['sesionesDeTurno'] ?? 0,
  cupos: t.e.porColeccion['cuposDeTurno'] ?? 0,
  cobroPendiente: Boolean(t.s.hay),
  atencion: { estado: t.s.at.estado, respuestas: t.s.at.respuestas },
  pausaTomar: Boolean(t.s.turnoPersona),
  n8n: t.n ? t.n.r.total : 'omitido',
  bloqueada: Boolean(t.s.bloqueada),
  otros: t.e.otro,
  posiblesRestos: restosDe(t),
});

function mostrar(log: (t: string) => void, t: Cualquiera, rotulo: string): void {
  log(`\n  ${rotulo}`);
  for (const c of COLECCIONES) log(`    ${c}: ${t.e.porColeccion[c]} documento(s) del teléfono`);
  log(`    solicitud de cobro pendiente: ${t.s.hay ? 'sí' : 'no'}`);
  log(`    atención: ${textoAtencion(t.s.at)}`);
  log(`    pausa por persona (Tomar) que hace callar al asistente: ${t.s.turnoPersona ? 'sí' : 'no'}`);
  log(`    n8n (staticData del flujo): ${t.n ? `${t.n.r.total} entrada(s) del teléfono` : 'OMITIDO (sin --workflow o sin N8N_BASE_URL/N8N_API_KEY)'}`);
  log(`  de otros espacios o claves del mismo teléfono (no se tocan): ${t.e.otro}`);
  log(`  posibles restos (otra forma de clave, no se borran): ${restosDe(t)}`);
  log(`  marca de la conversación que NO se toca nunca: contacto bloqueado en la Consola=${t.s.bloqueada ? 'SÍ (el asistente calla del todo)' : 'no'}`);
  if (t.s.bloqueadaRara) log('  nota: la conversación trae un valor inesperado en `bloqueada` (no es `true`): no se interpreta como bloqueo y no se toca');
  log('  vistosDeTurno: no se puede atar a un teléfono (id con hash); vencen a las 24 h y no impiden probar de nuevo');
}

/** Puro: el veredicto de «estado limpio». Bloqueada y sucia salen con código 3; limpio y aviso, con 0. */
export function evaluar(t: Cualquiera): { codigo: number; veredicto: VeredictoReinicio; avisos: string[] } {
  if (t.s.bloqueada) return { codigo: 3, veredicto: 'bloqueada', avisos: ['contacto bloqueado en la Consola'] };
  if (sucio(t) > 0) return { codigo: 3, veredicto: 'sucio', avisos: ['quedan restos del teléfono'] };
  const avisos: string[] = [];
  if (!t.n) avisos.push('el paso de n8n se OMITIÓ: no se puede afirmar que el flujo no recuerde al teléfono');
  if (restosDe(t) > 0) avisos.push(`hay ${restosDe(t)} posibles restos (otra forma de clave): revíselos`);
  return { codigo: 0, veredicto: avisos.length ? 'aviso' : 'limpio', avisos };
}

/** La verificación de «estado limpio»: una línea con los números y un veredicto. Devuelve el resultado de `evaluar`. */
function veredicto(log: (t: string) => void, t: Cualquiera, previo: string): { codigo: number; veredicto: VeredictoReinicio; avisos: string[] } {
  const ses = t.e.porColeccion['sesionesDeTurno']; const cup = t.e.porColeccion['cuposDeTurno'];
  log(`\n  ESTADO: cobro pendiente=${t.s.hay ? 'SÍ' : 'no'} · sesiones=${ses} · cupos=${cup} · entradas en n8n=${t.n ? t.n.r.total : 'omitido'} · solicitud=${t.s.hay ? 'SÍ' : 'no'} · atención=${textoAtencion(t.s.at)} · pausa por persona=${t.s.turnoPersona ? 'SÍ' : 'no'}`);
  const e = evaluar(t);
  if (e.veredicto === 'bloqueada') { log('\n  ✗ NO ES UN TELÉFONO LIMPIO: el contacto está BLOQUEADO en la Consola (el asistente calla del todo). Este script no lo toca: desbloquéelo allí.\n'); return e; }
  if (e.veredicto === 'sucio') { log('\n  ✗ NO QUEDÓ LIMPIO: lo de arriba con valor distinto de «no»/0 sigue ahí. Revise; el respaldo permite reponer.\n'); return e; }
  log(e.avisos.length ? `\n  ⚠ ${previo}Sin entradas del teléfono en lo que este script limpia, pero: ${e.avisos.join('; ')}.\n` : `\n  ✓ ${previo}ESTADO LIMPIO (releído).\n`);
  return e;
}

/** Los datos que se respaldan antes de escribir (el consumidor los guarda donde corresponda: disco o Storage). */
export interface DatosRespaldo {
  docs: Array<{ coleccion: string; id: string; data: Cualquiera }>;
  solicitud?: Cualquiera; atencion?: Cualquiera; turno?: Cualquiera;
  n8n?: { workflow: string | null; staticData: Cualquiera; huellaDespues: string };
}
/** Quien llama guarda el respaldo. Si no se pudo, `ok: false` con el código de salida y el texto (el núcleo no escribe nada más). */
/** `extra.entradas`: solo las entradas de ESE teléfono en el staticData (para un respaldo que no deba guardar el flujo entero). El respaldo local lo ignora. */
export type Respaldar = (datos: DatosRespaldo, extra: { entradas: unknown[] }) => Promise<{ ok: true } | { ok: false; codigo: number; texto: string }>;

/**
 * Limpia el teléfono: lee, relee justo antes de escribir (si algo cambió, no escribe), respalda, escribe con precondiciones (n8n primero,
 * luego la conversación y por último sesiones y cupos) y RELEE todo para dar el veredicto. Devuelve un resultado estructurado; `log` solo
 * da el formato de texto que usan los scripts (la Function pasa uno que no hace nada).
 */
export async function limpiar(
  cfg: CfgNucleo, db: Db, FieldValue: Cualquiera, n8n: N8nNucleo | null,
  log: (t: string) => void, marcar: (e: string) => void, ahora: () => number, respaldar: Respaldar,
): Promise<ResultadoLimpieza> {
  const t1 = await leerTodo(cfg, db, n8n);
  const antes = resumen(t1);
  const salir = (codigo: number, ver: VeredictoReinicio, despues: ResumenTelefono = antes, avisos: string[] = []): ResultadoLimpieza => ({ codigo, veredicto: ver, antes, despues, avisos });
  mostrar(log, t1, `${cfg.aplicar ? 'APLICAR' : 'SECO (solo lecturas)'} · ${cfg.entorno ?? 'servidor'} · tenant ${cfg.tenant}`);
  if (t1.n?.prohibido) { log('\n  ✗ El flujo de n8n tiene un WhatsApp Trigger o una llamada a /subscriptions o subscribed_apps (prohibiciones 5 y 7): este script no lo reescribe. No se escribió nada.\n'); return salir(3, 'sucio', antes, ['flujo de n8n prohibido: no se reescribe']); }
  if (sucio(t1) === 0) { const e = veredicto(log, t1, 'Nada que borrar. '); return salir(e.codigo, e.veredicto, antes, e.avisos); }
  if (!cfg.aplicar) { log('\n  Seco: no se escribió nada. Agregue --aplicar --respaldo <ruta> (y --confirmo-produccion <tenant> contra producción).\n'); return salir(1, 'sucio'); }
  if (t1.e.borrar.length > MAX_DOCUMENTOS) { log(`\n  ✗ Hay más de ${MAX_DOCUMENTOS} documentos del teléfono: no es un reseteo de prueba. No se escribió nada.\n`); return salir(3, 'sucio', antes, [`más de ${MAX_DOCUMENTOS} documentos del teléfono`]); }

  // Relectura justo antes de escribir: mismos documentos, misma hora y misma huella de n8n, o no se escribe nada.
  const t2 = await leerTodo(cfg, db, n8n);
  if (clave(t1.e.borrar) !== clave(t2.e.borrar) || t1.s.sucia !== t2.s.sucia || (t2.s.sucia && t1.s.sello !== t2.s.sello) || (t2.n && t1.n.huella !== t2.n.huella)) {
    log('\n  ✗ El estado cambió entre la lectura y la escritura (hay tráfico de ese teléfono): no se escribió nada. Vuelva a correrlo.\n'); return salir(3, 'cambio');
  }
  const completos = t2.e.borrar.length ? await db.getAll(...t2.e.borrar.map((b: Cualquiera) => b.ref)) : [];
  const docs: DatosRespaldo['docs'] = [];
  for (let i = 0; i < completos.length; i++) {
    const s = completos[i]; const b = t2.e.borrar[i];
    if (!s.exists || sello(s.updateTime) !== b.sello) { log('\n  ✗ Un documento cambió o desapareció al leerlo completo: no se escribió nada. Vuelva a correrlo.\n'); return salir(3, 'cambio'); }
    docs.push({ coleccion: b.coleccion, id: b.id, data: codificar(s.data()) });
  }
  const tocaN8n = t2.n !== null && t2.n.r.total > 0;
  const rr = await respaldar({
    docs,
    ...(t2.s.hay ? { solicitud: codificar(t2.s.valor) } : {}),
    // Valores anteriores de la atención (solo los campos que existían) y del turno de persona, para la reversa.
    ...(t2.s.at.sucia ? { atencion: codificar(t2.s.at.previo) } : {}),
    ...(t2.s.turnoPersona ? { turno: codificar(t2.s.turno) } : {}),
    ...(tocaN8n ? { n8n: { workflow: cfg.workflow, staticData: t2.n.vivo.staticData ?? {}, huellaDespues: canon(t2.n.r.nuevo) } } : {}),
  }, { entradas: tocaN8n ? t2.n.recogidas : [] });
  if (!rr.ok) { log(rr.texto); return salir(rr.codigo, 'sucio', antes, ['no se pudo guardar el respaldo: no se escribió nada']); }

  let hechas = 0;
  const total = t2.e.borrar.length + (t2.s.sucia ? 1 : 0) + (tocaN8n ? 1 : 0);
  const falla = (err: Cualquiera, que: string): ResultadoLimpieza => {
    marcar(hechas === 0 ? 'antes' : 'escrito');
    const causa = esPrecondicion(err) ? `${que} cambió entre la lectura y la escritura` : `error de escritura (${err?.code ?? err?.name ?? 'desconocido'})`;
    log(hechas === 0 ? `\n  ✗ ${causa}: no se escribió nada.\n` : `\n  ✗ ${causa}: SÍ se hicieron ${hechas} de ${total}. Corra el seco; para deshacer, --revertir con el mismo respaldo.\n`);
    return salir(3, esPrecondicion(err) && hechas === 0 ? 'cambio' : 'sucio');
  };
  // 1) n8n primero (lo más lento y lo único sin precondición atómica): si cambió o falla, Firestore queda intacto.
  if (tocaN8n && n8n) {
    marcar('escribiendo');
    let enviado = false;
    try {
      const justo = await n8n.leer();
      const tJusto = ahora();
      if (huellaN8n(justo) !== t2.n.huella) { marcar('antes'); log('\n  ✗ El flujo de n8n cambió justo antes de escribir (la huella cambia con cada mensaje de cualquier cliente): no se escribió nada. Vuelva a correrlo en baja actividad.\n'); return salir(3, 'cambio'); }
      if (ahora() - tJusto > LIMITE_JUSTO_PUT_MS) { marcar('antes'); log(`\n  ✗ Pasaron más de ${LIMITE_JUSTO_PUT_MS} ms entre la última lectura de n8n y el PUT: la ventana de carrera es demasiado grande. No se escribió nada.\n`); return salir(3, 'cambio'); }
      enviado = true; // desde acá el PUT cuenta como hecho: cualquier fallo posterior es AMBIGUO
      const http = await n8n.escribir(t2.n.vivo, t2.n.r.nuevo);
      const despues = await n8n.leer();
      // El PUT manda `settings ?? {}`: la verificación compara con el MISMO valor.
      const iguales = JSON.stringify(despues.nodes) === JSON.stringify(t2.n.vivo.nodes) && JSON.stringify(despues.connections) === JSON.stringify(t2.n.vivo.connections)
        && JSON.stringify(despues.settings ?? {}) === JSON.stringify(t2.n.vivo.settings ?? {});
      hechas += 1; marcar('escrito');
      log(`  n8n: PUT HTTP ${http} · nodos, conexiones y ajustes iguales=${iguales} · activo=${despues.active}`);
      if (despues.active !== t2.n.vivo.active || !iguales || canon(despues.staticData ?? {}) !== canon(t2.n.r.nuevo)) {
        log('\n  ✗ La verificación de n8n no coincide (o el flujo cambió de estado de activación): revíselo; el respaldo permite reponer. Firestore NO se tocó.\n'); return salir(3, 'ambiguo', antes, ['la verificación de n8n no coincide tras el PUT']);
      }
    } catch (err: Cualquiera) {
      if (enviado) {
        marcar('escribiendo');
        log(`\n  ✗ Falló algo DESPUÉS de enviar el PUT a n8n (${err?.code ?? err?.name ?? 'desconocido'}): el PUT PUEDE haberse aplicado. Corra el seco para ver el estado real del flujo; el respaldo permite reponer. Firestore NO se tocó.\n`);
        return salir(3, 'ambiguo', antes, ['falló algo después de enviar el PUT a n8n: pudo aplicarse']);
      }
      return falla(err, 'el flujo de n8n');
    }
  }
  // 2) la conversación, UNA sola escritura con la precondición de la hora leída (si llegó un mensaje, no se escribe nada). Solo estos campos:
  //    `solicitud` (cobro pendiente); la atención (`atencionEstado`=normal, `mensajesVentana`=0 y, si la ventana está vigente, sin `atencionDesde`);
  //    y, si una persona tomó la conversación, `turno` devuelto al asistente (los tres subcampos de una devolución manual). Nada más.
  if (t2.s.sucia) {
    marcar('escribiendo');
    try {
      const campos: Record<string, unknown> = {};
      if (t2.s.hay) campos['solicitud'] = FieldValue.delete();
      if (t2.s.at.sucia) {
        campos['atencionEstado'] = 'normal'; campos['mensajesVentana'] = 0;
        if (t2.s.at.vigente) campos['atencionDesde'] = FieldValue.delete();
      }
      if (t2.s.turnoPersona) { campos['turno.responde'] = 'asistente'; campos['turno.devueltoEn'] = new Date(); campos['turno.motivoDevolucion'] = 'manual'; }
      await t2.s.ref.update(campos, { lastUpdateTime: t2.s.updateTime });
      hechas += 1; marcar('escrito');
    } catch (err) { return falla(err, 'la conversación'); }
  }
  // 3) las sesiones y los cupos.
  for (const b of t2.e.borrar) {
    marcar('escribiendo');
    try {
      await b.ref.delete({ lastUpdateTime: b.updateTime });
      hechas += 1; marcar('escrito');
    } catch (err) { return falla(err, 'un documento'); }
  }
  // Relectura de TODO. n8n se vuelve a leer tras la espera: una ejecución que empezó antes del PUT puede reponer la ficha al terminar.
  let t3 = await leerTodo(cfg, db, n8n);
  // Solo los restos y la existencia de la conversación: las sesiones de otros espacios y las efímeras `vmc-…`/`vmcp-…` se mueven solas con el tráfico.
  const intactos = t3.e.resto === t2.e.resto && t3.s.existe === t2.s.existe;
  log(`  Hecho: ${hechas} de ${total} · el resto de la conversación y de los documentos igual=${intactos}`);
  if (n8n?.esperar && tocaN8n) { await n8n.esperar(ESPERA_FINAL_MS); t3 = await leerTodo(cfg, db, n8n); }
  if (!intactos) { log('\n  ✗ La verificación no coincide (¿una conversación de ese teléfono escribió justo en medio?): revise; el respaldo permite reponer.'); const e = veredicto(log, t3, ''); return salir(3, 'sucio', resumen(t3), e.avisos); }
  const e = veredicto(log, t3, '');
  return salir(e.codigo, e.veredicto, resumen(t3), e.avisos);
}
