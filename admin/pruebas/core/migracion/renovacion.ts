/**
 * LA RENOVACIÓN ÚNICA DE LAS EXCEPCIONES QUE VENCÍAN EL 31/01/2027 (preparada el 28/12/2026; rige con la fusión autorizada por Andres).
 *
 * Las 84 que quedan de `migracion/excepciones.ts`, `ux/baja.ts`, `ux/identidad.ts`, `ux/piezas-de-catalogo.ts`, `ux/estandar-venta.ts`,
 * `ux-catalogo.test.ts` y `nombres-unicos.test.ts` vencían el mismo día y habrían dejado en rojo el CI de main sin ningún cambio. Cada una se
 * renueva UNA vez, en la TANDA de lo que la cierra (un flujo que se retira o se muda cierra todas las suyas), con fechas escalonadas y a no más de
 * 90 días de `RENOVACION`. Las `ALTA` y los límites de cada registro NO se mueven: una excepción sin `renovada` sigue contando desde su alta.
 * Cómo se avisa antes de cada fecha y cómo se cierra: `docs/arquitectura/excepciones-con-fecha.md`.
 *
 * ATENCIÓN: cambiar `RENOVACION`, una fecha de `TANDAS`, `TANDA_DE_FLUJO` o subir `TOPE_DE_RENOVADAS` EXIGE pasar por el agente `seguridad` y una
 * decisión escrita de Andres. `RENOVACION`, las fechas de `TANDAS` y `TOPE_DE_RENOVADAS` están fijadas además
 * en `tope-fijado.ts`: moverlas obliga a tocar dos archivos. No hay segunda renovación.
 */
export const RENOVACION = '2026-12-28';
/** 90 días desde la renovación: ninguna tanda pasa de aquí. */
export const LIMITE_DE_RENOVACION = '2027-03-28';

/** Cada tanda: hasta cuándo vale y por qué no se cierra hoy (qué la cierra). */
export const TANDAS = {
  'bellido-a-y-onboarding': { vence: '2027-02-16', motivo: 'Dos JSON históricos de la raíz que no corren (Bellido A, descartado el 01/10; onboarding, reemplazado el 10/10): se cierran al retirarlos del repositorio.' },
  'captacion-minima': { vence: '2027-02-23', motivo: 'Captación mínima, congelada y nunca publicada: se cierra al retirarla (decisión de Andres del 13/11/2026, «congelar y retirar al final»).' },
  'demo-a': { vence: '2027-03-02', motivo: 'Demo A, apagado desde el 01/12/2026: se cierra con su mudanza a la línea nueva, que regenera su JSON.' },
  'demo-b-y-ceami': { vence: '2027-03-05', motivo: 'Demo B y CEAMI comparten lienzo y CEAMI no se toca hasta su reformulación (26/12/2026): se cierran juntas, con la baja y la identidad comunes y el adaptador del Demo B.' },
  qtaco: { vence: '2027-03-09', motivo: 'La rama de medios de venta mínima solo tiene audio, y el punto 3.2 no sabe medir un flujo sin texto libre del modelo: se cierran con la rama completa y con un 3.2 que lo mida.' },
  'chat-novuchat': { vence: '2027-03-11', motivo: 'Al chat le faltan tres nodos de la rama de medios y la pieza común de captación: exige regenerar y publicar su flujo.' },
  'bellido-b': { vence: '2027-03-12', motivo: 'Bellido B está en vivo: recibe la pieza de identidad con su mudanza, en una sola republicación.' },
  'venta-digital-flujos': { vence: '2027-03-16', motivo: 'Casa Bermejo y Walisuma: alerta de envío incierto, contrato de la rama de medios y piezas del catálogo; exigen regenerar y publicar los dos.' },
  'venta-digital-avisos': { vence: '2027-03-18', motivo: 'El renombre de los avisos de venta digital cambia el código pegado en Casa Bermejo y Walisuma: va en la Etapa 5 de su migración.' },
  'venta-digital-datos': { vence: '2027-03-23', motivo: 'La copia de los accesores se borra cuando Casa Bermejo use la ficha común, que cambia su flujo.' },
  'utilidades-de-nodo': { vence: '2027-03-24', motivo: 'Unificar las utilidades de los esqueletos cambia el código pegado en flujos en vivo: se hace al regenerar los de venta digital.' },
} as const satisfies Record<string, { vence: string; motivo: string }>;
export type Tanda = keyof typeof TANDAS;

/** La tanda de cada flujo, por el nombre de su JSON (que sobrevive a una mudanza). Lista CERRADA: un flujo que no está aquí no puede renovar nada. */
export const TANDA_DE_FLUJO: Readonly<Record<string, Tanda>> = {
  'bellido-agendamiento.json': 'bellido-a-y-onboarding',
  'novuchat-onboarding.json': 'bellido-a-y-onboarding',
  'captacion-minima.novuchat.json': 'captacion-minima',
  'demo-a-agendamiento.json': 'demo-a',
  'demo-b-venta-cobro.json': 'demo-b-y-ceami',
  'ceami-demo.json': 'demo-b-y-ceami',
  'venta-minima.qtaco.json': 'qtaco',
  'venta-minima.qtaco-3727.json': 'qtaco',
  'chat-novuchat.novuchat.json': 'chat-novuchat',
  'agenda-minima.v0.json': 'bellido-b',
  'casa-bermejo.json': 'venta-digital-flujos',
  'walisuma.json': 'venta-digital-flujos',
};

/** Cuántas excepciones renovadas admite cada registro. SOLO BAJA. */
export const TOPE_DE_RENOVADAS = { migracion: 21, baja: 6, identidad: 7, catalogo: 8, nombres: 42 } as const;

export interface Renovable { vence?: string | undefined; renovada?: Tanda | undefined }

/** Los campos de una excepción renovada: `vence` sale de su tanda, nunca se escribe a mano. */
export const renovar = (tanda: Tanda): { vence: string; renovada: Tanda } => ({ vence: TANDAS[tanda].vence, renovada: tanda });
/** Lo mismo, por el JSON del flujo (con o sin carpeta). Un flujo fuera de `TANDA_DE_FLUJO` lanza: no se renueva nada por omisión. */
export function renovarFlujo(ruta: string): { vence: string; renovada: Tanda } {
  const json = ruta.split('/').pop() ?? ruta;
  const tanda = Object.hasOwn(TANDA_DE_FLUJO, json) ? TANDA_DE_FLUJO[json] : undefined;
  if (!tanda) throw new Error(`${json}: no tiene tanda de renovación`);
  return renovar(tanda);
}

/** Hasta dónde puede llegar `vence`: el límite del registro, o el de la renovación si la excepción está renovada. */
export const limiteDe = (e: Renovable, limiteDelRegistro: string): string => (e.renovada === undefined ? limiteDelRegistro : LIMITE_DE_RENOVACION);

/** La tanda que le toca a una clave que nombra el JSON de su flujo (`clientes/x/a.json`, `a.json#regla#x`, `a.json|2.2`). Sin flujo conocido, undefined. */
export function tandaDeClave(clave: string): Tanda | undefined {
  const json = /[\w.-]+\.json/.exec(clave)?.[0];
  return json !== undefined && Object.hasOwn(TANDA_DE_FLUJO, json) ? TANDA_DE_FLUJO[json] : undefined;
}

/** La tanda que le toca a un nombre repetido de `nombres-unicos.test.ts`, que no es de un flujo: por su pieza. Cualquier otro nombre, undefined. */
export function tandaDeNombre(nombre: string): Tanda | undefined {
  if (nombre === 'limpiarRubro') return 'chat-novuchat';
  if (nombre === 'limpiarOferta') return 'captacion-minima';
  if (nombre === 'apPlantillaAviso' || /^av[A-Z]/.test(nombre)) return 'venta-digital-avisos';
  if (/^vd[A-Z]/.test(nombre)) return 'venta-digital-datos';
  if (nombre === 'cbQrVencido' || /^cn[A-Z]/.test(nombre)) return 'utilidades-de-nodo';
  return undefined;
}

/** Lo que está mal en la renovación de un mapa: tanda desconocida o que no es la de esa excepción, fecha distinta de la de su tanda, o más renovadas que el tope. */
export function problemasDeRenovacion(excepciones: Record<string, Renovable>, tope: number, tandaQueToca: (clave: string) => Tanda | undefined = tandaDeClave): string[] {
  const p: string[] = [];
  const renovadas = Object.entries(excepciones).filter(([, e]) => e.renovada !== undefined);
  if (renovadas.length > tope) p.push(`hay ${renovadas.length} excepciones renovadas y el tope es ${tope}: el tope solo baja`);
  for (const [k, e] of renovadas) {
    const tanda = Object.hasOwn(TANDAS, String(e.renovada)) ? TANDAS[e.renovada as Tanda] : undefined;
    if (!tanda) p.push(`${k}: la tanda de renovación «${String(e.renovada)}» no existe`);
    else if (tandaQueToca(k) !== e.renovada) p.push(`${k}: está en la tanda «${String(e.renovada)}» y le toca ${tandaQueToca(k) ?? 'ninguna: no se puede renovar'}`);
    else if (e.vence !== tanda.vence) p.push(`${k}: vence ${String(e.vence)} y su tanda «${String(e.renovada)}» vence ${tanda.vence}`);
  }
  return p;
}
