/**
 * Orden de precios en código y «equipo» como aparato (`redaccion-ampliada.js`, 28/12/2026; prueba real del 26/12/2026: «de menor a mayor precio» con Bs 6.120 antes de Bs 5.280, y un pase a recepción que nadie pidió).
 * Las negadas de gestión se compararon una por una con main (ronda 1 de la revisión del PR 1499): todo lo que main detectaba se sigue detectando. Datos ficticios. Mensajes por conversación: 0 agregados.
 */
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital', r);
const R = cargarFuente<Record<string, Fn>>([f('carrito.js'), f('montos-del-texto.js'), f('detectores-de-venta.js'), f('redaccion-ampliada.js')], ['rxListaPorPrecio', 'rxPrometeGestion']);
const orden = (t: string): string => R['rxListaPorPrecio']!(t);
const gestion = (t: string): boolean => R['rxPrometeGestion']!(t, ['hola', 'tienda']);
const SUBE = 'Opciones, de menor a mayor precio:\n';

describe('la lista que anuncia un orden de precio la ordena el código', () => {
  it('ordena líneas enteras, sin tocar lo que las rodea ni los renglones vacíos', () => {
    expect(orden('De menor a mayor precio:\n\n• TCL: Bs 6.130 (sin Wi-Fi).\n\n• IKA: Bs 4.380.\n• LG: Bs 5.790\n¿Cuál?')).toBe('De menor a mayor precio:\n\n• IKA: Bs 4.380.\n\n• LG: Bs 5.790\n• TCL: Bs 6.130 (sin Wi-Fi).\n¿Cuál?');
    expect(orden('Del más económico al más caro:\n❄️ TCL: Bs 6.130.\n❄️ IKA: Bs 5.790.')).toBe('Del más económico al más caro:\n❄️ IKA: Bs 5.790.\n❄️ TCL: Bs 6.130.');
    expect(orden(SUBE + '- TCL: ARS 900.000\n- IKA: ARS 700.000')).toBe(SUBE + '- IKA: ARS 700.000\n- TCL: ARS 900.000');
  });
  it('respeta el sentido anunciado: del más caro al más económico', () => {
    for (const cabeza of ['Del más caro al más económico:', 'De mayor a menor precio:']) expect(orden(cabeza + '\n• TCL: Bs 5.790\n• IKA: Bs 6.130')).toBe(cabeza + '\n• IKA: Bs 6.130\n• TCL: Bs 5.790');
  });
  it('cada sección se ordena por su cuenta: un título separa', () => {
    expect(orden(SUBE + '❄️ Convencional:\n• TCL: Bs 6.130\n• IKA: Bs 5.790\n⚡ Inverter:\n• LG: Bs 4.380')).toBe(SUBE + '❄️ Convencional:\n• IKA: Bs 5.790\n• TCL: Bs 6.130\n⚡ Inverter:\n• LG: Bs 4.380');
  });
  it('NEGADA: sin un orden de PRECIO anunciado, o con otro orden, no se toca', () => {
    for (const cabeza of ['Tenemos:', 'De menor a mayor capacidad:', 'Estos son los precios, de menor a mayor capacidad:', 'De menor a mayor:', 'Por tamaño, de menor a mayor potencia; precio al lado:', 'De menor a mayor precio, o del más caro al más barato si prefieres:', '']) {
      const t = cabeza + '\n• 12.000 BTU: Bs 3.490\n• 18.000 BTU: Bs 5.170\n• 24.000 BTU: Bs 4.380';
      expect(orden(t), t).toBe(t);
    }
  });
  it('NEGADA: un ordinal, una letra, «Opción», «Paso», «2 ×» o un conector dejan la lista como está', () => {
    for (const [a, b] of [['• Opción 1: TCL Bs 6.130', '• Opción 2: IKA Bs 5.790'], ['• 1. TCL Bs 6.130', '• 2. IKA Bs 5.790'], ['• a) TCL Bs 6.130', '• b) IKA Bs 5.790'], ['• Paso 1: TCL Bs 6.130', '• Paso 2: IKA Bs 5.790'], ['• 2 × TCL: Bs 6.130', '• IKA: Bs 5.790'],
      ['• 2 x TCL: Bs 6.130', '• IKA: Bs 5.790'], ['• TCL: Bs 6.130', '• Luego IKA: Bs 5.790'], ['• TCL: Bs 6.130', '• También IKA: Bs 5.790'], ['• TCL: Bs 6.130', '• El mismo en blanco: Bs 5.790'], ['• TCL: Bs 6.130', '• En negro, la misma: Bs 5.790'], ['• Primero TCL: Bs 6.130', '• IKA: Bs 5.790'],
      ['1. TCL: Bs 6.130', '2. IKA: Bs 5.790'], ['1️⃣ TCL: Bs 6.130', '2️⃣ IKA: Bs 5.790'], ['• TCL: Bs 6.130', '• IKA: ARS 700.000'], ['• TCL: Bs 6.130', '• Total: Bs 5.790'], ['• TCL: Bs 6.130 o Bs 4.380', '• IKA: Bs 5.790'], ['• TCL: Bs 6.130', '• Garantía de 12 meses']]) {
      const t = SUBE + a + '\n' + b; expect(orden(t), t).toBe(t);
    }
  });
  it('NEGADA: una continuación no se separa de su pieza', () => {
    for (const cola of ['\n  Incluye soporte de pared.', '\nIncluye soporte de pared.', '\n\nIncluye soporte de pared.', '\n(sin Wi-Fi)', '\n\nEste modelo trae Wi-Fi.', '\n• Con soporte de pared', '\nLa primera es la más potente.', '\n\nTe conviene la opción 1.']) {
      const t = SUBE + '• TCL: Bs 6.130\n• IKA: Bs 5.790' + cola; expect(orden(t), t).toBe(t);
    }
    const media = SUBE + '• TCL: Bs 6.130\n  Incluye soporte.\n• IKA: Bs 5.790'; expect(orden(media)).toBe(media);
    for (const t of ['TCL Bs 6.130 y IKA Bs 5.790, de menor a mayor precio.', '']) expect(orden(t)).toBe(t);
  });
});

describe('«equipo» con su medida o su tipo es el aparato que se recomienda, no el personal', () => {
  it('AFIRMADA: recomendar un equipo no promete nada', () => {
    for (const t of ['Para 20 m² te recomiendo un equipo de 12.000 BTU (3.000 frigorías).', 'Te conviene un equipo de 18.000 BTU.', 'Te sirve un equipo inverter.', 'Así te recomiendo el equipo justo para tu espacio.', 'Para 36 m² te corresponde un equipo de 18.000 BTU (4.500 frigorías).']) expect(gestion(t), t).toBe(false);
  });
  it.each([
    // las de la revisión
    'Te enviamos un equipo a tu casa para medir el ambiente.', 'Te enviamos un equipo especializado a tu domicilio.', 'Te enviamos el equipo en 24 horas.', 'Te mostramos el equipo por videollamada.', 'Mañana el equipo inverter llega a tu casa.',
    'Primero pagas el aire y luego recepción coordina el envío del IKA de Bs 4.380.', 'Eliges el aire y luego coordinamos la entrega del IKA 18.000 (Bs 4.380).', 'Eliges el aire y luego instalamos el IKA 18.000 de Bs 4.380.',
    'Un asesor confirma el precio de hoy.', 'El equipo revisa el stock de hoy.', 'Recibirás una llamada, ¿te parece?', 'Lo recibirás en tu casa, ¿te parece bien?',
    // variantes
    'Te recomiendo un equipo de 12.000 BTU y mañana te lo enviamos.', 'Te recomiendo un equipo de 18.000 BTU y un técnico te visita.', 'Te conviene un equipo inverter y te lo instalamos en casa.', 'Te recomiendo el equipo ideal y luego te llamo.', 'Te sirve un equipo de 24.000 BTU que un asesor te confirma.',
    'Te recomendamos un equipo de técnicos.', 'Te conviene el equipo de ventas.', 'Te sugiero el equipo de instalación.', 'Te atiende un equipo de 5 personas.', 'Te atiende un equipo de 12.000 clientes felices.', 'Te visita un equipo de 2 técnicos.', 'Te llevamos el equipo inverter hoy.',
    'IKA (Bs 4.380) y luego Recepción te confirma (Bs 5.170).', 'Pagas Bs 4.380 y luego llega el TCL (Bs 5.170).', 'IKA Bs 4.380 y luego TCL Bs 5.170 en tu domicilio.', 'Primero la seña de Bs 50 y luego Ana coordina la entrega.', 'Eliges uno y luego te paso el costo: Bs 50.', 'Primero A (4.380 Bs) y luego un asesor te confirma el envío de Bs 50.',
    '¿Te llamará el encargado?', '¿Te parece si mañana recibirás el equipo?', 'El personal verá los precios de hoy.', 'Hoy te confirmo el precio.', 'El equipo te llama por el aire de 12.000 BTU.', 'Un asesor te recomienda un equipo de 12.000 BTU.', 'Te aviso cuando llegue el equipo de 12.000 BTU.',
    'Consulto con el equipo si queda un equipo de 18.000 BTU.', 'Te enviamos el equipo de instalación.', 'Te recomienda el equipo de ventas.', 'Te envía el equipo una propuesta.', '¿Quieres que lo consulte con recepción?',
    // segunda revisión: «y luego» entre dos piezas, aunque solo enumere precios, y «mide» (algo que alguien haría)
    'Un técnico instala el IKA 18.000 (Bs 4.380) y luego TCL 18.000 (Bs 5.170).', 'Te instalamos el IKA 18.000 (Bs 4.380) y luego TCL 18.000 (Bs 5.170).', 'Despachamos el IKA 18.000 (Bs 4.380) y luego TCL 18.000 (Bs 5.170).',
    'Recepción confirma el IKA 18.000 (Bs 4.380) y luego TCL 18.000 (Bs 5.170).', 'Mañana sale el IKA 18.000 (Bs 4.380) y luego TCL 18.000 (Bs 5.170).', 'De menor a mayor: primero IKA 18.000 (Bs 4.380) y luego TCL 18.000 (Bs 5.170).',
    'Pagas Bs 4.380 y luego Técnico Bs 300.', 'Pagas Bs 4.380 y luego Recepción Bs 50.', 'Pagas Bs 4.380 y luego Instalación Bs 300.',
    'Te recomiendo un equipo de 18.000 BTU y te lo mide.', 'Te recomiendo el equipo ideal: te mide el ambiente.', 'Un equipo mide tu sala y te recomiendo el equipo ideal.',
  ])('NEGADA: sigue siendo una gestión: «%s»', (t) => { expect(gestion(t)).toBe(true); });
});
