import { useCallback, useEffect, useId, useRef, useState } from 'react';

/**
 * LA PISTA: el «?» que guarda la explicación de un campo o de una sección (pedido de Andres, 15/12/2026).
 *
 * Por qué existe: la consola explicaba cada campo con un párrafo a la vista y la pantalla se leía como un manual. La
 * explicación sigue completa, pero queda detrás de un «?» que se abre al tocarlo.
 *
 * Reglas de uso (las verifica `pruebas/central/pistas.test.ts`):
 * - NUNCA dentro de un `<label>`: el clic iría al campo y el nombre accesible del campo cambiaría. Va como hermano.
 * - Solo texto FIJO que explica qué es algo o cómo llenarlo. Las advertencias, los estados, las cantidades y todo lo
 *   que diga si el dinero entró (CLAUDE.md, prohibición 3) se quedan a la vista: un texto escondido se puede no leer.
 *
 * Comportamiento: abre con clic, toque, Enter o Espacio; con puntero fino también al pasar el mouse, y no se cierra al
 * llevar el mouse al globo (puede tener enlaces). Cierra con Escape (el foco vuelve al botón), al tocar afuera y al
 * abrir otra pista. El globo ocupa el ancho de su contenedor (`.grupo` o `.titulo-con-pista`, que son `position:
 * relative`), así nunca se sale de la pantalla ni agranda el ancho de la página.
 */
const EVENTO_ABRIR = 'novuchat:pista-abierta';

export function Pista({ de, id, children }: { de: string; id?: string; children: React.ReactNode }) {
  const [abierta, setAbierta] = useState(false);
  const raiz = useRef<HTMLSpanElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const cierre = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Un `id` explícito se conserva en el globo: hay campos que lo nombran en `aria-describedby`.
  const idAuto = useId();
  const idGlobo = id ?? idAuto;

  const cancelarCierre = () => {
    if (cierre.current !== null) { clearTimeout(cierre.current); cierre.current = null; }
  };
  const abrir = useCallback(() => {
    cancelarCierre();
    // Avisa a las demás para que se cierren: solo una pista abierta a la vez.
    window.dispatchEvent(new CustomEvent(EVENTO_ABRIR, { detail: idGlobo }));
    setAbierta(true);
  }, [idGlobo]);

  useEffect(() => {
    if (!abierta) return undefined;
    const otraAbrio = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== idGlobo) setAbierta(false);
    };
    const tocoAfuera = (e: PointerEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAbierta(false);
    };
    // Escape cierra y devuelve el foco al botón, esté el foco en el botón o en un enlace del globo. Se escucha en el
    // documento (y no con `onKeyDown` en el contenedor) porque un elemento no interactivo con manejador de teclado
    // es una violación de accesibilidad que la línea de base no admite.
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setAbierta(false);
      boton.current?.focus();
    };
    window.addEventListener(EVENTO_ABRIR, otraAbrio);
    document.addEventListener('pointerdown', tocoAfuera);
    document.addEventListener('keydown', alTeclear);
    return () => {
      window.removeEventListener(EVENTO_ABRIR, otraAbrio);
      document.removeEventListener('pointerdown', tocoAfuera);
      document.removeEventListener('keydown', alTeclear);
    };
  }, [abierta, idGlobo]);

  useEffect(() => cancelarCierre, []);

  const alPasarMouse = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') abrir();
  };
  const alSalirMouse = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    // Un respiro, para poder cruzar del «?» al globo sin que se cierre.
    cancelarCierre();
    cierre.current = setTimeout(() => setAbierta(false), 250);
  };
  return (
    <span className="pista" ref={raiz}
          onPointerEnter={alPasarMouse} onPointerLeave={alSalirMouse}>
      <button type="button" ref={boton} className="pista-boton"
              aria-expanded={abierta} aria-controls={idGlobo}
              onClick={() => (abierta ? setAbierta(false) : abrir())}>
        <span className="pista-signo" aria-hidden="true">?</span>
        <span className="pista-nombre">Más sobre {de}</span>
      </button>
      <span id={idGlobo} role="note" className="pista-globo" hidden={!abierta}>{children}</span>
    </span>
  );
}
