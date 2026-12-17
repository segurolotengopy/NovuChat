import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { tramoDeTitulo } from '../../core/lib/tramoDeTitulo';
import { ayudaDe, filtrarPorCampos } from '../lib/ayuda';
import { useCamposDelAsistente } from '../lib/camposDelAsistente';
import type { SeccionDeAyuda } from '../lib/ayuda';

/**
 * EL CUERPO DE UNA SECCIÓN DE AYUDA. Lo pintan igual el panel del botón «Ayuda» y la página «Manual»: una sola forma
 * de mostrar el mismo texto. Todo es texto plano de `lib/ayuda.ts`; no se interpreta HTML.
 */
export function ContenidoDeAyuda({ seccion }: { seccion: SeccionDeAyuda }) {
  return (
    <div className="ayuda-cuerpo">
      {seccion.resumen.map((p) => <p key={p}>{p}</p>)}
      {seccion.pasos && (
        <>
          <h4>Paso a paso</h4>
          <ol>{seccion.pasos.map((p) => <li key={p}>{p}</li>)}</ol>
        </>
      )}
      {seccion.elementos && (
        <>
          <h4>Qué hay en la pantalla</h4>
          <dl>
            {seccion.elementos.map((e) => (
              <div key={e.nombre} className="ayuda-elemento">
                <dt>
                  {e.nombre}
                  {e.proximamente && <span className="ayuda-proximamente">Próximamente</span>}
                </dt>
                <dd>{e.que}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {seccion.consejos && (
        <>
          <h4>Consejos</h4>
          <ul>{seccion.consejos.map((c) => <li key={c}>{c}</li>)}</ul>
        </>
      )}
      {seccion.siFalla && (
        <>
          <h4>Si algo no sale como espera</h4>
          <ul>{seccion.siFalla.map((c) => <li key={c}>{c}</li>)}</ul>
        </>
      )}
    </div>
  );
}

/** Dónde vive el manual para quien está mirando: dentro de su negocio si la ruta lo dice, si no el general. */
export function rutaDelManual(tenantId: string | undefined): string {
  return tenantId ? `/negocio/${tenantId}/manual` : '/manual';
}

/**
 * BOTÓN «AYUDA», en la cabecera de TODAS las pantallas (pedido de Andres, 13/12/2026).
 *
 * Vive en `Cabecera`, que todas las rutas pintan: una pantalla nueva ya nace con su botón. Abre un `<dialog>` nativo
 * (`showModal`): el navegador encierra el foco, cierra con Escape y devuelve el foco al botón. Muestra la sección de
 * la pantalla actual, por el tramo de la ruta, y enlaza a esa misma sección del manual. El negocio lo pasa la cabecera
 * (el de la ruta o el único que la persona administra): en el inicio sin negocio en la ruta, el enlace igual lleva al
 * manual de SU negocio, que es el que trae la sección.
 * En la propia página del manual no se pinta: ahí la ayuda ya está a la vista.
 */
export function BotonAyuda({ sinManual = false, tenantId, seccionDeInicio }: {
  sinManual?: boolean; tenantId?: string | undefined;
  /** Id de la sección para «/», que pinta pantallas distintas según quién entra (`seccionDelInicio`). */
  seccionDeInicio?: string;
}) {
  const { pathname } = useLocation();
  const dialogo = useRef<HTMLDialogElement>(null);
  const tramo = tramoDeTitulo(pathname);
  const original = ayudaDe(tramo === '' && seccionDeInicio ? seccionDeInicio : tramo);
  // La ayuda solo nombra los datos que el asistente de ESTE comercio usa; mientras se lee la ficha, ninguno condicionado.
  const { visibles } = useCamposDelAsistente(tenantId);
  const seccion = original ? filtrarPorCampos(original, visibles) : null;
  // Al cambiar de pantalla el panel se cierra: la ayuda abierta era de la pantalla anterior.
  // Solo si está abierto: no se llama a `close()` en vano (y hay motores de prueba sin `<dialog>` completo).
  useEffect(() => { if (dialogo.current?.open) dialogo.current.close(); }, [pathname]);
  if (!seccion || seccion.id === 'manual') return null;
  const cerrar = () => dialogo.current?.close();
  return (
    <>
      <button type="button" className="boton-ayuda" aria-haspopup="dialog"
        onClick={() => dialogo.current?.showModal()}>
        <span className="boton-ayuda-signo" aria-hidden="true">?</span><span className="boton-ayuda-texto">Ayuda</span>
      </button>
      {/* Se cierra con «Cerrar» o con Escape. Sin clic en el velo: un <dialog> con `onClick` rompe la línea de base de
          accesibilidad (elemento no interactivo con manejador de ratón). */}
      <dialog ref={dialogo} className="ayuda-panel" aria-labelledby="ayuda-titulo">
        <div className="ayuda-caja">
          <header className="ayuda-encabezado">
            <h3 id="ayuda-titulo">Ayuda: {seccion.titulo}</h3>
            <button type="button" className="ayuda-cerrar" onClick={cerrar}>Cerrar</button>
          </header>
          <ContenidoDeAyuda seccion={seccion} />
          {/* Sin sesión (pantalla «Ingresar») no hay manual que abrir: se entra primero. */}
          {!sinManual && (
            <p className="ayuda-pie">
              <Link to={`${rutaDelManual(tenantId)}#manual-${seccion.id}`} onClick={cerrar}>Abrir el manual completo</Link>
            </p>
          )}
        </div>
      </dialog>
    </>
  );
}
