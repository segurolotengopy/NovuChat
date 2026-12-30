/** Catálogo FICTICIO de las mediciones con el modelo real: los precios, desordenados a propósito. */
import type { J } from '../../lib/flujo';

const pieza = (id: string, nombre: string, area: string, precio: number, descripcion = ''): J => ({ id, nombre, descripcion, area, precio, precioCentavos: precio * 100, moneda: 'BOB', activo: true, stock: 6, disponible: true });
const AIRES = 'Aires acondicionados';
export const CATALOGO_AIRES: J[] = [
  pieza('iff-24-onoff', 'Aire acondicionado iFFALCON 24.000 BTU On/Off', AIRES, 6130, 'Split de pared frío/calor, kit completo de instalación.'),
  pieza('tcl-12-inv', 'Aire acondicionado TCL 12.000 BTU Inverter', AIRES, 3490, 'Split de pared frío/calor, Wi-Fi, kit completo de instalación.'),
  pieza('tcl-18-onoff', 'Aire acondicionado TCL 18.000 BTU On/Off', AIRES, 5170, 'Split de pared frío/calor, Wi-Fi, kit completo de instalación.'),
  pieza('tcl-24-onoff', 'Aire acondicionado TCL 24.000 BTU On/Off', AIRES, 5790, 'Split de pared frío/calor, Wi-Fi, kit completo de instalación.'),
  pieza('ika-18-onoff', 'Aire acondicionado IKA 18.000 BTU On/Off', AIRES, 4380, 'Split de pared frío/calor, Wi-Fi, pantalla digital, kit completo de instalación.'),
  pieza('tcl-12-onoff', 'Aire acondicionado TCL 12.000 BTU On/Off', AIRES, 2960, 'Split de pared frío/calor, Wi-Fi, kit completo de instalación.'),
  pieza('jbl-boombox', 'Parlante JBL Boombox 4 Negro', 'Parlantes', 4040), pieza('jbl-130', 'Parlante JBL PartyBox 130', 'Parlantes', 3710), pieza('jbl-330', 'Parlante JBL PartyBox 330', 'Parlantes', 6480),
  pieza('lg-55', 'Televisor LG NanoCell 55" 4K UHD', 'Televisores', 5530), pieza('tcl-65', 'Televisor TCL 65" P6K 4K UHD', 'Televisores', 6290), pieza('sam-32', 'Televisor Samsung 32" H5000F', 'Televisores', 1870),
  pieza('pre-248', 'Refrigerador Premier 248 L', 'Refrigeradores', 3350), pieza('pre-199', 'Freezer Premier 199 L', 'Freezers', 2740),
  { ...pieza('tcl-18-inv', 'Aire acondicionado TCL 18.000 BTU Inverter', AIRES, 5650), stock: 0, disponible: false },
];
