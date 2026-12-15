/**
 * GRUPOS DEL MENÚ LATERAL (decisión de Andres, 15/12/2026; sistema de diseño
 * «Panel NovuChat»): en qué grupo se ve cada opción, y en qué orden.
 *
 * Es solo presentación. QUÉ opciones tiene cada persona lo decide `App.tsx` con
 * su rol y sus módulos, y quien autoriza es `firestore.rules`: aquí no se
 * muestra ni se oculta nada. Una ruta sin grupo no se pierde: queda suelta al
 * final (`menu-grupos.test.ts` exige además que toda pestaña del registro tenga
 * el suyo).
 */
export type IdGrupo = 'plataforma' | 'atencion' | 'oferta' | 'cobros' | 'negocio' | 'cuenta' | 'soporte';
export interface GrupoDelMenu { id: IdGrupo; titulo: string; rutas: readonly string[] }

/** Sin grupo, siempre a la vista y primero. */
export const RUTA_SUELTA = 'inicio';

export const GRUPOS: readonly GrupoDelMenu[] = [
  { id: 'plataforma', titulo: 'Plataforma', rutas: ['/negocios', '/bitacora'] },
  { id: 'atencion', titulo: 'Atención', rutas: ['conversaciones', 'pedidos', 'agenda', 'captacion', 'bloqueados'] },
  { id: 'oferta', titulo: 'Oferta', rutas: ['catalogo', 'campanas', 'inventario'] },
  { id: 'cobros', titulo: 'Cobros', rutas: ['cobros', 'cobro'] },
  { id: 'negocio', titulo: 'Negocio', rutas: ['configuracion', 'usuarios', 'contactos'] },
  { id: 'cuenta', titulo: 'Cuenta', rutas: ['consumo', 'cuenta', 'pagar'] },
  { id: 'soporte', titulo: 'Soporte', rutas: ['reclamos', 'bitacora'] },
];

/** `/negocio/x/pedidos` → `pedidos`; `/negocios/x/administrar` (plataforma) → `/negocios`. */
export function claveDeRuta(a: string): string {
  return /^\/negocio\/[^/]+\/([^/?#]+)/.exec(a)?.[1] ?? (/^\/negocios(?=\/)/.exec(a)?.[0] ?? a);
}

export interface MenuAgrupado<T> { sueltas: T[]; grupos: { grupo: GrupoDelMenu; opciones: T[] }[]; resto: T[] }

/** Reparte las opciones sin perder ninguna: cada una sale exactamente una vez. */
export function agrupar<T>(opciones: readonly T[], rutaDe: (o: T) => string): MenuAgrupado<T> {
  const pendientes = new Set(opciones);
  const tomar = (clave: string): T[] => {
    const tomadas = [...pendientes].filter((o) => claveDeRuta(rutaDe(o)) === clave);
    tomadas.forEach((o) => pendientes.delete(o));
    return tomadas;
  };
  const sueltas = tomar(RUTA_SUELTA);
  const grupos = GRUPOS.map((grupo) => ({ grupo, opciones: grupo.rutas.flatMap(tomar) })).filter((g) => g.opciones.length > 0);
  return { sueltas, grupos, resto: [...pendientes] };
}

export const CLAVE_GRUPOS_CERRADOS = 'novuchat.menuGruposCerrados';

/** Pura: los grupos que la persona cerró. Lo que no sea una lista de grupos conocidos se ignora: todos abiertos. */
export function leerCerrados(guardado: string | null): IdGrupo[] {
  try {
    const v: unknown = JSON.parse(guardado ?? '[]');
    return Array.isArray(v) ? GRUPOS.map((g) => g.id).filter((id) => v.includes(id)) : [];
  } catch { return []; }
}
