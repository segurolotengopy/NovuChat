/**
 * CAMPOS DEL ASISTENTE — la fuente única de «qué dato de Configuración lee qué
 * asistente». Archivo puro y sin `import`: lo leen la consola
 * (`useCamposDelAsistente`), el script de plataforma que escribe el dato de un
 * comercio y las pruebas, igual que `consola-oculta.ts`.
 *
 * POR QUÉ EXISTE. La consola pintaba los mismos campos para todo comercio, aunque
 * el asistente de ese comercio no leyera la mitad. Un campo que se llena y no
 * tiene efecto es una promesa sin respaldo. Aquí queda declarado, por VARIANTE
 * del asistente, qué campos USA; la consola pinta solo esos.
 *
 * EL DATO POR COMERCIO es `tenants/{id}.variantesAsistente: string[]` (decisión de
 * Andres, 14/12/2026, D1 a): lo escribe NovuChat con un script, nunca el comercio
 * (`firestore.rules` no deja a ningún navegador escribir `tenants/{id}`). SIN EL
 * DATO la consola hace lo de siempre, menos lo que ningún flujo lee
 * (`CAMPOS_SIN_EFECTO`): no hay regresión. Ningún nombre de cliente vive aquí.
 *
 * EL CÓDIGO DE `Flujos/` ES LA VERDAD. Este manifiesto lo ata al código la prueba
 * `pruebas/central/campos-del-asistente-flujos.test.ts`, que lee los
 * `config-del-negocio.js` y las fuentes de cada variante y falla si el manifiesto
 * dice «usa» sin que el código lea el campo, o si el código lo lee y el
 * manifiesto no lo declara. Las rutas y las huellas viven en esa prueba.
 *
 * ES SOLO PRESENTACIÓN. Ocultar no borra nada ni es un límite del servidor.
 */

/** Las variantes cerradas del asistente. Agregar una es un cambio de código, con su prueba. */
export const IDS_VARIANTES = [
  'reservas-con-agente', 'venta-con-agente', 'venta-con-agente-guion-propio', 'agenda-minima', 'venta-minima',
  'venta-digital', 'chat-captacion', 'solo-redireccion',
] as const;
export type IdVariante = (typeof IDS_VARIANTES)[number];

/** Los campos de Configuración que dependen del asistente. */
export const IDS_CAMPOS = [
  'nombreNegocio', 'descripcion', 'direccion', 'direccionMaps', 'numeroRecepcion',
  'calendarioId', 'politicaCancelacion', 'horario', 'nombreAsistente', 'nombreQuienAtiende',
  'tratamiento', 'estiloEmojis', 'instruccionesExtra', 'mensajeSaludo', 'mensajeCierre', 'mensajeErrorTemporal',
  'mensajes', 'mensajeReservaNoConfirmada', 'mensajeComercioSuspendido', 'catalogoWeb', 'sena',
  'costoDelivery', 'recargoFlota', 'catalogo', 'campanaRespuestaDirecta', 'duracionServicio',
] as const;
export type IdCampo = (typeof IDS_CAMPOS)[number];

/**
 * LAS RESPUESTAS FIJAS que el comercio puede escribir en `config/negocio.mensajes.<id>` (28/12/2026). Lista cerrada: el
 * servidor entrega solo estas, y el flujo las traduce (`DC_RESPUESTAS` de `datos-de-consola.js`; una prueba las compara).
 */
export const IDS_RESPUESTAS = [
  'hablarConPersona', 'audioNoEntendido', 'audioLargo', 'archivoNoAbierto', 'archivoPesado', 'imagen', 'documento', 'noReconocido',
] as const;
export type IdRespuesta = (typeof IDS_RESPUESTAS)[number];

/**
 * GUION PROPIO: el armado trae la personalidad del asistente escrita por dentro
 * (`instruccionesExtra` de «Config base»). Ahí estos tres campos no hacen lo que
 * prometen: el trato y los emojis del guion le ganan a los de la consola, y unas
 * Indicaciones escritas en la consola REEMPLAZAN el guion entero (identidad, tono
 * y reglas). La consola no los ofrece (prueba real por WhatsApp del 16/12/2026).
 */
export const CAMPOS_DEL_GUION: readonly IdCampo[] = ['tratamiento', 'estiloEmojis', 'instruccionesExtra'];

const CAMPOS_VENTA_CON_AGENTE: readonly IdCampo[] = [
  'nombreNegocio', 'direccion', 'numeroRecepcion', 'horario', 'nombreAsistente', 'tratamiento',
  'estiloEmojis', 'instruccionesExtra', 'catalogoWeb', 'costoDelivery', 'recargoFlota', 'catalogo',
  'campanaRespuestaDirecta',
];

/** Lo que cada variante USA. */
export const CAMPOS_POR_VARIANTE: Record<IdVariante, readonly IdCampo[]> = {
  'reservas-con-agente': [
    'nombreNegocio', 'descripcion', 'direccion', 'direccionMaps', 'numeroRecepcion', 'calendarioId',
    'politicaCancelacion', 'horario', 'nombreAsistente', 'tratamiento', 'estiloEmojis',
    'instruccionesExtra', 'mensajeCierre', 'mensajeErrorTemporal', 'mensajeReservaNoConfirmada',
    'sena', 'catalogo',
  ],
  'venta-con-agente': CAMPOS_VENTA_CON_AGENTE,
  'venta-con-agente-guion-propio': CAMPOS_VENTA_CON_AGENTE.filter((c) => !CAMPOS_DEL_GUION.includes(c)),
  'agenda-minima': [
    'nombreNegocio', 'descripcion', 'direccion', 'direccionMaps', 'numeroRecepcion', 'calendarioId',
    'politicaCancelacion', 'horario', 'tratamiento', 'estiloEmojis', 'instruccionesExtra',
    'mensajeCierre', 'mensajeErrorTemporal',
  ],
  'venta-minima': [
    'nombreNegocio', 'direccion', 'direccionMaps', 'numeroRecepcion', 'horario', 'nombreAsistente',
    'estiloEmojis', 'catalogoWeb', 'catalogo', 'campanaRespuestaDirecta',
  ],
  'venta-digital': ['nombreNegocio', 'numeroRecepcion', 'catalogoWeb', 'catalogo'],
  'chat-captacion': ['nombreNegocio', 'numeroRecepcion', 'nombreAsistente', 'tratamiento', 'estiloEmojis'],
  'solo-redireccion': [],
};

/** Los campos que ninguna variante usa: se ocultan a todos, tenga el dato o no. Derivado. */
export const CAMPOS_SIN_EFECTO: ReadonlySet<IdCampo> = new Set(
  IDS_CAMPOS.filter((c) => !IDS_VARIANTES.some((v) => CAMPOS_POR_VARIANTE[v].includes(c))),
);

export const esIdVariante = (v: unknown): v is IdVariante =>
  typeof v === 'string' && (IDS_VARIANTES as readonly string[]).includes(v);

/**
 * Campos que una variante lee SOLO si el interruptor de la ficha (`datosAsistente.consola`) los enciende
 * (`datosDeConsola.ts`): la consola los muestra únicamente entonces, y no mientras estén solo en prueba.
 */
export const CAMPOS_CON_INTERRUPTOR: Partial<Record<IdVariante, readonly IdCampo[]>> = {
  'venta-digital': ['horario', 'tratamiento', 'estiloEmojis', 'mensajeSaludo', 'mensajeCierre', 'mensajeErrorTemporal', 'mensajes'],
};

/** Los campos encendidos para todos los teléfonos. Misma regla que el servidor: solo `false` o la ausencia de `soloPrueba`. */
function encendidosEnLaFicha(ficha: FichaConVariantes | null | undefined): readonly unknown[] {
  const cfg = ficha?.datosAsistente as { consola?: { campos?: unknown; soloPrueba?: unknown } } | null | undefined;
  const consola = cfg?.consola;
  if (!Array.isArray(consola?.campos)) return [];
  return consola.soloPrueba === undefined || consola.soloPrueba === false ? consola.campos : [];
}

/** ¿Los mensajes fijos de este asistente esperan la aprobación de NovuChat? Solo donde se leen con interruptor. */
export const mensajesConAprobacion = (variantes: readonly IdVariante[] | null): boolean =>
  variantes !== null && variantes.some((v) => CAMPOS_CON_INTERRUPTOR[v] !== undefined);

/** Lo que de una ficha de `tenants/{id}` importa para saber la variante. */
export interface FichaConVariantes {
  readonly variantesAsistente?: unknown;
  readonly datosAsistente?: unknown;
}

/**
 * Las variantes de una ficha, en el orden de `IDS_VARIANTES` y sin repetidos.
 * `null` = sin dato: la clave falta, no es lista, o la lista queda vacía una vez
 * ignorados los ids desconocidos.
 */
export function variantesDeFicha(ficha: FichaConVariantes | null | undefined): IdVariante[] | null {
  if (!ficha || !Object.prototype.hasOwnProperty.call(ficha, 'variantesAsistente')) return null;
  const crudo = ficha.variantesAsistente;
  if (!Array.isArray(crudo)) return null;
  const lista = IDS_VARIANTES.filter((id) => crudo.includes(id));
  return lista.length > 0 ? lista : null;
}

/**
 * Los campos que la consola pinta. Con `null` (sin dato): todo menos
 * `CAMPOS_SIN_EFECTO`. Con variantes: la unión de lo que usa cada una.
 */
export function camposVisibles(
  variantes: readonly IdVariante[] | null, ficha?: FichaConVariantes | null,
): ReadonlySet<IdCampo> {
  if (variantes === null) return new Set(IDS_CAMPOS.filter((c) => !CAMPOS_SIN_EFECTO.has(c)));
  const s = new Set<IdCampo>();
  const encendidos = encendidosEnLaFicha(ficha);
  for (const v of variantes) {
    for (const c of CAMPOS_POR_VARIANTE[v] ?? []) s.add(c);
    for (const c of CAMPOS_CON_INTERRUPTOR[v] ?? []) if (encendidos.includes(c)) s.add(c);
  }
  return s;
}

/**
 * Valida el texto `a,b,c` que recibe el script. `{ ok, lista }` o
 * `{ ok: false, problemas }`. Aquí un id fuera de la lista cerrada se rechaza.
 * Una lista vacía no existe: para volver a lo de siempre se usa `--revertir`.
 */
export function validarListaVariantes(texto: unknown):
  { ok: true; lista: IdVariante[] } | { ok: false; problemas: string[] } {
  if (typeof texto !== 'string' || texto === '') return { ok: false, problemas: ['--variantes vacío'] };
  const problemas: string[] = [];
  const partes = texto.split(',');
  partes.forEach((p, i) => {
    if (p === '') problemas.push('--variantes trae un elemento vacío');
    else if (!esIdVariante(p)) problemas.push(`--variantes: id desconocido (${p.slice(0, 40)}); los ids son ${IDS_VARIANTES.join(', ')}`);
    else if (partes.indexOf(p) !== i) problemas.push(`--variantes: id repetido (${p})`);
  });
  if (problemas.length > 0) return { ok: false, problemas };
  return { ok: true, lista: partes as IdVariante[] };
}
