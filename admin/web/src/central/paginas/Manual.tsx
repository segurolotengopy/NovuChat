import { useEffect } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { useSesion } from '../../core/lib/contexto';
import { rolEn } from '../../core/lib/sesion';
import { esVisible } from '../../../../functions/src/central/consola-oculta';
import { ContenidoDeAyuda } from '../componentes/Ayuda';
import { useConsolaOculta } from '../componentes/ConsolaOculta';
import { filtrarPorCampos, seccionesPara } from '../lib/ayuda';
import { useCamposDelAsistente } from '../lib/camposDelAsistente';
import { pestanasVisibles, useModulos } from '../lib/flujos';

/**
 * MANUAL DE LA CONSOLA, dentro de la consola (pedido de Andres, 13/12/2026).
 *
 * Es la misma ayuda del botón «Ayuda», toda junta y con índice (`lib/ayuda.ts`). Muestra las secciones de las
 * pantallas que quien lee tiene en su menú: su rol y las funciones de su negocio. Es cortesía, como el menú: no hay
 * nada que proteger en un texto de ayuda.
 *
 * `#<id>` en la dirección lleva a la sección y le pone el foco: es el enlace «Abrir el manual completo» del botón.
 */
export function Manual() {
  const { tenantId } = useParams();
  const { hash } = useLocation();
  const { permisos } = useSesion();
  const modulos = useModulos(tenantId);
  const rol = tenantId ? rolEn(permisos, tenantId) : null;
  // «Pagar» no se explica si la consola no se lo ofrece a este negocio (mismo criterio que el menú).
  const ocultos = useConsolaOculta(tenantId);
  // Los datos que el asistente de este negocio no usa no se explican (sin ficha leída, ninguno condicionado).
  const { visibles } = useCamposDelAsistente(tenantId);
  const secciones = seccionesPara({
    rol: rol === 'admin' || rol === 'oper' ? rol : null,
    propietario: permisos.propietario,
    rutasDeModulo: pestanasVisibles(modulos ?? [], { rol, propietario: permisos.propietario }).map((p) => p.ruta),
  }).filter((s) => s.id !== 'pagar' || !tenantId || esVisible(ocultos, 'pagar'))
    .map((s) => filtrarPorCampos(s, visibles));
  const cantidad = secciones.length;
  useEffect(() => {
    // Un `#` mal formado (p. ej. `#%E0`) hace lanzar a `decodeURIComponent`: se ignora, el manual se ve igual.
    let id = '';
    try { id = decodeURIComponent(hash.replace(/^#/, '')); } catch { return; }
    if (!id) return;
    // El `#` es el id del título de la sección (`manual-<id>`): el navegador ya desplaza solo; aquí se repite para
    // cuando la sección aparece después (módulos cargando) y se le da el foco.
    if (!id.startsWith('manual-')) return;
    const destino = document.getElementById(id);
    if (!destino) return;
    destino.scrollIntoView();
    destino.focus();
    // `cantidad`: las secciones de módulo aparecen cuando terminan de cargar los módulos del negocio.
  }, [hash, cantidad]);

  return (
    <section className="manual">
      <h2>Manual</h2>
      <p className="text-muted">
        La guía de su consola, pantalla por pantalla. En cada pantalla, el botón «Ayuda» de arriba abre su sección.
        <span className="ayuda-proximamente">Próximamente</span> marca las funciones que se están habilitando.
      </p>
      <nav aria-label="Contenido del manual" className="manual-indice">
        <h3 id="manual-contenido" tabIndex={-1}>Contenido</h3>
        <ol>
          {secciones.map((s) => <li key={s.id}><a href={`#manual-${s.id}`}>{s.titulo}</a></li>)}
        </ol>
      </nav>
      {secciones.map((s, i) => (
        <article key={s.id} className="manual-seccion">
          <h3 id={`manual-${s.id}`} tabIndex={-1}>{i + 1}. {s.titulo}</h3>
          <ContenidoDeAyuda seccion={s} />
          <p className="manual-volver"><a href="#manual-contenido">Volver al contenido</a></p>
        </article>
      ))}
    </section>
  );
}
