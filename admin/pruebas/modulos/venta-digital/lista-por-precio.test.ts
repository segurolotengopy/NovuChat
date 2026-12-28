/**
 * Orden de precios en código y «equipo» como aparato (`redaccion-ampliada.js`, 28/12/2026; prueba real del 26/12/2026: «de menor a mayor precio» con Bs 6.120 antes de Bs 5.280, y un pase a recepción que nadie pidió).
 * Datos ficticios. Mensajes por conversación: 0 agregados.
 */
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital', r);
const R = cargarFuente<Record<string, Fn>>([f('carrito.js'), f('montos-del-texto.js'), f('detectores-de-venta.js'), f('redaccion-ampliada.js')], ['rxListaPorPrecio', 'rxPrometeGestion']);
const pieza = (area: string, bs: number, moneda = 'BOB'): unknown => ({ nombre: `${area} ${bs}`, area, precioCentavos: bs * 100, moneda });
const PIEZAS = [pieza('Aires', 6130), pieza('Aires', 5790), pieza('Aires', 4380), pieza('Parlantes', 3710), pieza('Aires', 900000, 'ARS'), pieza('Aires', 700000, 'ARS')];
const orden = (t: string): string => R['rxListaPorPrecio']!(t, PIEZAS);
const gestion = (t: string): boolean => R['rxPrometeGestion']!(t, ['hola', 'tienda']);

describe('la lista de precios la ordena el código', () => {
  it('ordena líneas enteras, sin tocar lo que las rodea ni los renglones vacíos', () => {
    expect(orden('De menor a mayor precio:\n\n• A: Bs 6.130 (sin Wi-Fi).\n\n• B: Bs 4.380.\n• C: Bs 5.790\n¿Cuál?')).toBe('De menor a mayor precio:\n\n• B: Bs 4.380.\n\n• C: Bs 5.790\n• A: Bs 6.130 (sin Wi-Fi).\n¿Cuál?');
    expect(orden('Hay dos:\n❄️ A: Bs 6.130.\n❄️ B: Bs 5.790.')).toBe('Hay dos:\n❄️ B: Bs 5.790.\n❄️ A: Bs 6.130.');
    expect(orden('Hay:\n- A: ARS 900.000\n- B: ARS 700.000')).toBe('Hay:\n- B: ARS 700.000\n- A: ARS 900.000');
  });
  it('cada sección se ordena por su cuenta: un título separa', () => {
    expect(orden('❄️ Convencional:\n• A: Bs 6.130\n• B: Bs 5.790\n⚡ Inverter:\n• C: Bs 4.380')).toBe('❄️ Convencional:\n• B: Bs 5.790\n• A: Bs 6.130\n⚡ Inverter:\n• C: Bs 4.380');
  });
  it('NEGADA: no toca lo que no es una lista de precios de una misma área', () => {
    for (const t of [
      '1. A: Bs 6.130\n2. B: Bs 5.790', 'De mayor a menor precio:\n• A: Bs 6.130\n• B: Bs 5.790', '• A: Bs 6.130\n• B: Bs 5.790\nLa primera es la más potente.',
      '• Aire: Bs 6.130\n• Parlante: Bs 3.710', '• A: Bs 6.130\n• B: ARS 700.000', '• A: Bs 6.130\n• Total: Bs 5.790', '• A: Bs 6.130 o Bs 4.380\n• B: Bs 5.790', 'A Bs 6.130 y B Bs 5.790.', '',
    ]) expect(orden(t), t).toBe(t);
  });
});

describe('«equipo» con su medida o su tipo es el aparato, no el personal', () => {
  it('AFIRMADA: recomendar un equipo y preguntar por su uso no promete nada', () => {
    for (const t of ['Para 20 m² te recomiendo un equipo de 12.000 BTU (3.000 frigorías).', 'Te conviene un equipo de 18.000 BTU.', 'Te sirve un equipo inverter.', 'Así te recomiendo el equipo justo para tu espacio.', 'De menor a mayor: primero IKA 18.000 (Bs 4.380) y luego TCL 18.000 BTU On/Off (Bs 5.170).', 'El Inverter es más eficiente, pero en 24.000 BTU no lo tenemos en el catálogo de hoy.', '¿Cuál prefieres y necesitas que te enviemos el equipo o prefieres retirarlo en tienda?', '¿Qué uso le darás más: enfriar o también calentar?']) expect(gestion(t), t).toBe(false);
  });
  it('NEGADA: el personal y las promesas siguen siendo una gestión', () => {
    for (const t of [
      'Te atiende el equipo de ventas.', 'Te atiende un equipo de 5 personas.', 'El equipo te llama por el aire de 12.000 BTU.', 'Un asesor te recomienda un equipo de 12.000 BTU.', 'Te aviso cuando llegue el equipo de 12.000 BTU.',
      'Consulto con el equipo si queda un equipo de 18.000 BTU.', '¿Quieres que lo consulte con recepción?', 'Recibirás una llamada.', 'Te enviamos el equipo de instalación.', 'Te atiende el equipo.', 'Te recomienda el equipo de ventas.', 'Te envía el equipo una propuesta.', 'Hoy te confirmo el precio.', 'Primero A (4.380 Bs) y luego un asesor te confirma el envío de Bs 50.', 'Eliges uno y luego te paso el costo: Bs 50.', '¿Te llamará el encargado?',
    ]) expect(gestion(t), t).toBe(true);
  });
});
