import { useEffect, useRef } from 'react';

/**
 * «CANCELAR» DE UNA CONFIRMACIÓN EN FILA, con el foco puesto al aparecer.
 *
 * Al pulsar «Quitar», la confirmación reemplaza el botón que tenía el foco: sin
 * esto el foco se pierde y quien navega con teclado o lector de pantalla vuelve
 * al inicio de la página. Se lleva el foco a la opción que NO destruye nada, de
 * modo que un Enter apresurado cancela en lugar de borrar.
 *
 * El foco se pone con un efecto y no con `autoFocus`: el atributo se ignora al
 * montar el componente en algunos navegadores y la regla de accesibilidad del
 * lint lo desaconseja.
 */
export function BotonCancelarEnFila({ alCancelar }: { alCancelar: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <button type="button" className="btn btn-secondary" ref={ref} onClick={alCancelar}>Cancelar</button>
  );
}
