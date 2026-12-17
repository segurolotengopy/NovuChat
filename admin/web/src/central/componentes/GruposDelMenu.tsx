import { Children, isValidElement, useEffect, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { CLAVE_GRUPOS_CERRADOS, agrupar, claveDeRuta, leerCerrados } from '../lib/menuGrupos';
import type { IdGrupo } from '../lib/menuGrupos';

/** Trazos de 16×16 del sistema de diseño. Adorno: el nombre del grupo va siempre escrito al lado. */
const TRAZOS: Record<IdGrupo | 'inicio' | 'flecha', string> = {
  inicio: 'M2.5 7.5L8 3l5.5 4.5V13h-4V9.5h-3V13h-4z',
  plataforma: 'M3 13.5v-10h6v10M9 6.5h4v7M2 13.5h12M5 5.5h2M5 8h2M5 10.5h2',
  atencion: 'M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z',
  oferta: 'M2.5 5L8 2.5 13.5 5v6L8 13.5 2.5 11zM2.5 5L8 7.5 13.5 5M8 7.5v6',
  cobros: 'M8 2.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM8 4.8v6.4M9.7 6.3c-.4-.5-1-.7-1.7-.7-1 0-1.7.4-1.7 1.1 0 1.7 3.5.8 3.5 2.5 0 .7-.8 1.2-1.8 1.2-.9 0-1.5-.3-1.9-.8',
  negocio: 'M8 5.8a2.2 2.2 0 100 4.4 2.2 2.2 0 000-4.4zM8 2v1.6M8 12.4V14M2 8h1.6M12.4 8H14M3.8 3.8l1.1 1.1M11.1 11.1l1.1 1.1M3.8 12.2l1.1-1.1M11.1 4.9l1.1-1.1',
  cuenta: 'M2 4h12v8H2zM2 6.5h12M4 10h3',
  soporte: 'M8 2.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM6.5 6.4c0-.9.7-1.5 1.5-1.5s1.5.6 1.5 1.4c0 1.1-1.5 1.2-1.5 2.4M8 10.9v.3',
  flecha: 'M6 4l4 4-4 4',
};

function Trazo({ de, clase }: { de: keyof typeof TRAZOS; clase: string }) {
  return <svg className={clase} viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d={TRAZOS[de]} /></svg>;
}

type Enlace = ReactElement<{ to: string }>;

/**
 * Reparte en grupos los enlaces que recibe, SIN decidir cuáles: los condiciona
 * `App.tsx` por rol y módulo, y lo que no llega no se pinta. Los grupos nacen
 * abiertos, para que ninguna opción quede escondida; el que la persona cierra
 * se recuerda en ese navegador y se reabre al entrar a una de sus pantallas.
 */
export function GruposDelMenu({ pathname, children }: { pathname: string; children: ReactNode }) {
  const enlaces = Children.toArray(children).filter((n): n is Enlace => isValidElement<{ to?: unknown }>(n) && typeof n.props.to === 'string');
  const { sueltas, grupos, resto } = agrupar(enlaces, (e) => e.props.to);
  const [cerrados, setCerrados] = useState<IdGrupo[]>(() => {
    try { return leerCerrados(window.localStorage.getItem(CLAVE_GRUPOS_CERRADOS)); } catch { return []; }
  });
  const actual = claveDeRuta(pathname);
  const idActual = grupos.find(({ opciones }) => opciones.some((o) => claveDeRuta(o.props.to) === actual))?.grupo.id;
  useEffect(() => {
    if (idActual) setCerrados((c) => (c.includes(idActual) ? c.filter((id) => id !== idActual) : c));
  }, [idActual, actual]);
  const alternar = (id: IdGrupo) => {
    const nuevos = cerrados.includes(id) ? cerrados.filter((x) => x !== id) : [...cerrados, id];
    setCerrados(nuevos);
    try { window.localStorage.setItem(CLAVE_GRUPOS_CERRADOS, JSON.stringify(nuevos)); } catch { /* sin almacenamiento: no se recuerda */ }
  };

  return (
    <>
      {sueltas.length > 0 && <div className="menu-suelta"><Trazo de="inicio" clase="menu-icono" />{sueltas}</div>}
      {grupos.map(({ grupo, opciones }) => {
        const abierto = !cerrados.includes(grupo.id);
        return (
          <div key={grupo.id} className="menu-grupo">
            <button type="button" className={`menu-grupo-titulo${grupo.id === idActual ? ' es-actual' : ''}`}
              aria-expanded={abierto} aria-controls={`menu-grupo-${grupo.id}`} onClick={() => alternar(grupo.id)}>
              <Trazo de={grupo.id} clase="menu-icono" />{grupo.titulo}<Trazo de="flecha" clase="menu-flecha" />
            </button>
            <div id={`menu-grupo-${grupo.id}`} className="menu-grupo-opciones" role="group" aria-label={grupo.titulo} hidden={!abierto}>
              {opciones}
            </div>
          </div>
        );
      })}
      {resto}
    </>
  );
}
