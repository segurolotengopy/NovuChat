import type { IdCampo } from '../../../../functions/src/central/campos-del-asistente';

/**
 * Lo que Catálogo avisa según el asistente del comercio (PR-C2, 14/12/2026). Funciones PURAS.
 *
 * `catalogoExternoActivo` repite la decisión del servidor (`configExternaDe` en Pedidos y
 * `catalogoWeb.ts`): `config/pedidos.catalogoExterno.activo === true` con al menos una moneda
 * válida, Y el catálogo web en uso (`conCatalogoWeb` = el módulo y la bandera
 * `config/negocio.catalogoWebActivo`). Sin todo eso, no hay tienda externa.
 */
export function catalogoExternoActivo(configPedidos: unknown, conCatalogoWeb: boolean): boolean {
  if (!conCatalogoWeb) return false;
  if (typeof configPedidos !== 'object' || configPedidos === null) return false;
  const ce = (configPedidos as Record<string, unknown>)['catalogoExterno'];
  if (typeof ce !== 'object' || ce === null) return false;
  const o = ce as Record<string, unknown>;
  return o['activo'] === true && Array.isArray(o['monedas'])
    && o['monedas'].some((m) => m === 'BOB' || m === 'ARS');
}

export interface AvisosDeCatalogo {
  /** El asistente no ofrece desde esta lista (el propietario ve todos los campos: nunca). */
  sinUso: boolean;
  /** El asistente ofrece el catálogo de la tienda en línea. */
  tiendaEnLinea: boolean;
  /** Se muestra la duración del servicio (ningún asistente la usa: solo el propietario la ve). */
  duracion: boolean;
}

/** `visibles === null` (carga): ningún aviso ni campo condicionado, nada que induzca a error. */
export function avisosDeCatalogo(
  visibles: ReadonlySet<IdCampo> | null, externo: boolean, conAgenda: boolean,
): AvisosDeCatalogo {
  if (visibles === null) return { sinUso: false, tiendaEnLinea: externo, duracion: false };
  return {
    sinUso: !visibles.has('catalogo'),
    tiendaEnLinea: externo,
    duracion: conAgenda && visibles.has('duracionServicio'),
  };
}

export const AVISO_SIN_USO = 'Su asistente todavía no ofrece desde esta lista: lo que cargue aquí queda guardado '
  + 'y se usa en su catálogo web si lo tiene encendido.';
export const AVISO_TIENDA_EN_LINEA = 'Su asistente ofrece el catálogo de su tienda en línea, no esta lista. '
  + 'Los cambios de productos, precios y existencias se hacen en su tienda.';
export const TEXTO_FOTO = 'La dirección de una foto que ya tenga publicada (su web, su Drive con enlace público, '
  + 'su Instagram). Se muestra en su catálogo web desde donde está; si la borra de allá, deja de verse. '
  + 'Tiene que empezar con https://.';
export const TEXTO_FOTO_SUBIDA = 'O suba la foto desde su equipo: se achica para que cargue rápido y se ve entera, sin recortes.';

/** El texto del precio vacío. Solo afirma lo que hace el asistente cuando este usa la lista. */
export function textoPrecioVacio(o: { conAgenda: boolean; usaLista: boolean; conCatalogoWeb: boolean }): string {
  const cero = 'No ponga cero: cero significa gratis.';
  if (!o.usaLista) return cero;
  if (o.conAgenda) return `Si lo deja vacío, el asistente dice que el precio se da en consulta. ${cero}`;
  return 'Si lo deja vacío, el asistente no ofrece este producto'
    + `${o.conCatalogoWeb ? ' y no aparece en su catálogo web' : ''}. `
    + `Para que se ofrezca, cargue su precio. ${cero}`;
}
