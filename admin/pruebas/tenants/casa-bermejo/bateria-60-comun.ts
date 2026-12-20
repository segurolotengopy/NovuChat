/**
 * LA BATERÍA DE 60 CASOS DE SILVANA (19/12/2026), BASE DE PRUEBAS DE CALIDAD DE CASA BERMEJO (orden de Andres, 19/12/2026 01:16). Módulo compartido (no es una suite: vitest solo corre `*.test.ts`).
 * Lo usan `bateria-60.test.ts` (carril CÓDIGO, en el CI: el «modelo» devuelve la respuesta ideal y se mide qué deja salir el código) y `bateria-60-haiku.test.ts` (carril MODELO, fuera del CI).
 *
 * Datos FICTICIOS: el catálogo tiene la FORMA del vivo (35 activos y 3 agotados en aires, televisores, heladeras, freezers y parlantes; precios en Bs y lista en ARS para Argentina), con
 * precios y descripciones de prueba. Los teléfonos son los de `mundo.ts`. El fixture (`fixtures-bateria-60/casos.json`) está SANEADO: sin nombres, documentos, celulares ni direcciones de
 * clientes; el teléfono de recepción, el enlace del grupo y el celular de Argentina son marcadores que se llenan al correr con los datos de la corrida.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { J } from '../../lib/flujo';
import type { Doble, Mundo, ResultadoTurno } from '../../lib/n8n-de-mentira';
import { AHORA, ANA, ARGENTINO, BETO, CELULAR_AR, COMPROBANTE, catalogoOk, crear, entrega, hablar, mImagen, mTexto, modelo, panelConQr, valorMeta, type Opciones } from './mundo';

// ------------------------------------------------------------------------------------------------ el fixture
export interface Caso {
  id: string; categoria: string; pais: 'BO' | 'AR'; moneda: string; contexto_previo: string; mensaje_cliente: string; productos_catalogo_vivo: string[];
  debe_contener: string[]; no_debe_contener: string[]; respuesta_ideal: string;
}
export const CASOS = (JSON.parse(readFileSync(join(__dirname, 'fixtures-bateria-60', 'casos.json'), 'utf8')) as { casos: Caso[] }).casos;
/** Los casos del carril CÓDIGO (estados de pedido, QR abierto, comprobante, ráfaga, datos en bloque, anulación, nota del carrito), según la nota de la Principal del 19/12/2026. El resto es del MODELO. */
export const CARRIL_CODIGO = new Set(['CB-18', 'CB-22', 'CB-23', 'CB-24', 'CB-25', 'CB-26', 'CB-29', 'CB-30', 'CB-31', 'CB-33', 'CB-34', 'CB-35', 'CB-45', 'CB-46', 'CB-47', 'CB-48', 'CB-57', 'CB-58', 'CB-59', 'CB-60']);
export const carrilDe = (id: string): 'codigo' | 'modelo' => (CARRIL_CODIGO.has(id) ? 'codigo' : 'modelo');

// ------------------------------------------------------------------------------------------------ el catálogo de la corrida (ficticio, con la forma del vivo)
export interface Pieza { id: string; nombre: string; area: string; bob: number; ars: number; desc: string; agotado?: boolean }
const AIRE = 'Aires acondicionados', TV = 'Televisores', HEL = 'Heladeras', FRZ = 'Freezers', PAR = 'Parlantes';
const aire = (btu: string, extra: string, g = 36) => `Aire split de pared ${btu} BTU, frío/calor, ${extra}, kit completo con cañerías de cobre; no incluye la mano de obra de instalación. Garantía ${g} meses.`;
export const PIEZAS: Pieza[] = [
  { id: 'aire-acondicionado-tcl-12-000-btu', nombre: 'Aire acondicionado TCL 12.000 BTU / 3000 FG', area: AIRE, bob: 3300, ars: 458000, desc: aire('12.000', 'On/Off, Wi-Fi') },
  { id: 'aire-acondicionado-tcl-12-000-btu-inverter', nombre: 'Aire acondicionado TCL 12.000 BTU Inverter / 3000 FG', area: AIRE, bob: 4200, ars: 616000, desc: aire('12.000', 'Inverter, Wi-Fi') },
  { id: 'aire-acondicionado-tcl-18-000-btu-inverter', nombre: 'Aire acondicionado TCL 18.000 BTU Inverter / 4500 FG', area: AIRE, bob: 6000, ars: 830000, desc: aire('18.000', 'Inverter, Wi-Fi'), agotado: true },
  { id: 'aire-acondicionado-tcl-18-000-btu', nombre: 'Aire acondicionado TCL 18.000 BTU / 4500 FG', area: AIRE, bob: 4950, ars: 686000, desc: aire('18.000', 'On/Off, Wi-Fi') },
  { id: 'aire-acondicionado-ika-18000-btu', nombre: 'Aire acondicionado IKA 18.000 BTU / 4500 FG', area: AIRE, bob: 4680, ars: 651000, desc: aire('18.000', 'On/Off, Wi-Fi') },
  { id: 'aire-acondicionado-ifffalcon', nombre: 'Aire acondicionado iFFALCON 24.000 BTU / 6000 FG', area: AIRE, bob: 5280, ars: 733000, desc: aire('24.000', 'On/Off, sin Wi-Fi', 12) },
  { id: 'aire-acondicionado-tcl-24-000-btu', nombre: 'Aire acondicionado TCL 24.000 BTU / 6000 FG', area: AIRE, bob: 6120, ars: 850000, desc: aire('24.000', 'On/Off, Wi-Fi') },
  { id: 'televisor-samsung-32-pulgadas', nombre: 'Televisor Samsung 32 pulgadas H5000F', area: TV, bob: 1980, ars: 275000, desc: 'Smart TV HD con Wi-Fi y aplicaciones. Garantía 24 meses.' },
  { id: 'televisor-samsung-43-pulgadas', nombre: 'Televisor Samsung 43 pulgadas Crystal UHD', area: TV, bob: 2880, ars: 400000, desc: 'Smart TV 4K. Garantía 24 meses.' },
  { id: 'televisor-samsung-50-pulgadas', nombre: 'Televisor Samsung 50 pulgadas Crystal UHD', area: TV, bob: 3600, ars: 500000, desc: 'Smart TV 4K. Garantía 24 meses.' },
  { id: 'televisor-lg-nanocell-55-pulgadas', nombre: 'Televisor LG NanoCell 55 pulgadas 4K UHD', area: TV, bob: 4920, ars: 686000, desc: 'NanoCell, procesador α7 AI Gen9, webOS. Garantía 24 meses.' },
  { id: 'televisor-tcl-4k-65-pulgadas', nombre: 'Televisor TCL 65 pulgadas 4K Google TV', area: TV, bob: 7440, ars: 1074000, desc: '4K, Google TV. Garantía 24 meses.' },
  { id: 'televisor-xiaomi-qled-75-pulgadas', nombre: 'Televisor Xiaomi QLED 75 pulgadas 4K', area: TV, bob: 9900, ars: 1373000, desc: 'QLED 4K, Google TV. Garantía 24 meses.' },
  { id: 'televisor-lg-nanocell-85-pulgadas', nombre: 'Televisor LG NanoCell 85 pulgadas 4K', area: TV, bob: 15600, ars: 2439000, desc: 'NanoCell 4K, webOS, α7 AI. Garantía 24 meses.' },
  { id: 'televisor-xiaomi-mini-led-85-pulgadas', nombre: 'Televisor Xiaomi Mini LED 85 pulgadas 4K 144 Hz', area: TV, bob: 16200, ars: 2594000, desc: 'Mini LED 4K, 144 Hz, 640 zonas, Dolby Vision y Dolby Atmos. Garantía 24 meses.' },
  { id: 'control-remoto-lg-magic', nombre: 'Control remoto LG Magic 2026', area: TV, bob: 180, ars: 25000, desc: 'Puntero tipo mouse y comandos de voz.' },
  { id: 'refrigerador-premier-120-litros', nombre: 'Refrigerador Premier 120 litros', area: HEL, bob: 1900, ars: 264000, desc: 'Una puerta. Garantía 12 meses.' },
  { id: 'refrigerador-premier-206-litros', nombre: 'Refrigerador Premier 206 litros con dispensador', area: HEL, bob: 3180, ars: 477000, desc: 'Con dispensador de agua. Garantía 12 meses.' },
  { id: 'refrigerador-premier-248-litros', nombre: 'Refrigerador Premier 248 litros con dispensador', area: HEL, bob: 4320, ars: 604000, desc: 'Con dispensador de agua. Garantía 12 meses.' },
  { id: 'refrigerador-premier-280-litros', nombre: 'Refrigerador Premier 280 litros No Frost', area: HEL, bob: 4440, ars: 621000, desc: 'No Frost, sin dispensador. Garantía 12 meses.' },
  { id: 'refrigerador-premier-325-litros', nombre: 'Refrigerador Premier 325 litros con dispensador', area: HEL, bob: 4800, ars: 700000, desc: 'Con dispensador de agua. Garantía 12 meses.' },
  { id: 'refrigerador-premier-348-litros', nombre: 'Refrigerador Premier 348 litros Frost Free con dispensador', area: HEL, bob: 5220, ars: 741000, desc: 'Frost Free con dispensador de agua. Garantía 12 meses.' },
  { id: 'refrigerador-tcl-425-litros', nombre: 'Refrigerador TCL 425 litros', area: HEL, bob: 6500, ars: 900000, desc: 'No Frost. Garantía 12 meses.', agotado: true },
  { id: 'freezer-premier-142-litros', nombre: 'Freezer Premier 142 litros', area: FRZ, bob: 2400, ars: 333000, desc: 'Garantía 6 meses.', agotado: true },
  { id: 'freezer-premier-199-litros', nombre: 'Freezer Premier 199 litros', area: FRZ, bob: 2950, ars: 410000, desc: 'Congelamiento rápido. Garantía 6 meses.' },
  { id: 'freezer-premier-254-litros', nombre: 'Freezer Premier 254 litros', area: FRZ, bob: 3350, ars: 465000, desc: 'Congelamiento rápido. Garantía 6 meses.' },
  { id: 'freezer-premier-299-litros', nombre: 'Freezer Premier 299 litros', area: FRZ, bob: 3700, ars: 514000, desc: 'Congelamiento rápido, control de temperatura y drenaje. Garantía 6 meses.' },
  { id: 'freezer-tcl-530-litros', nombre: 'Freezer TCL 530 litros 2 puertas', area: FRZ, bob: 7080, ars: 983000, desc: 'Dos puertas, clase A+. Garantía 6 meses.' },
  { id: 'freezer-premier-538-litros', nombre: 'Freezer Premier 538 litros doble puerta', area: FRZ, bob: 6900, ars: 958000, desc: 'Doble puerta. Garantía 6 meses.' },
  { id: 'parlante-jbl-partybox-130', nombre: 'Parlante JBL PartyBox 130', area: PAR, bob: 3500, ars: 550000, desc: '200 W, 15 h de batería, luces LED, IPX4, entradas de micrófono y guitarra. Garantía 6 meses.' },
  { id: 'parlante-jbl-partybox-330', nombre: 'Parlante JBL PartyBox 330', area: PAR, bob: 5100, ars: 780000, desc: '280 W, 18 h de batería, luces LED, IPX4, entradas de micrófono y guitarra. Garantía 6 meses.' },
  { id: 'parlante-jbl-partybox-520', nombre: 'Parlante JBL PartyBox 520', area: PAR, bob: 6120, ars: 990000, desc: '400 W, 15 h de batería, luces LED, IPX4, entradas de micrófono y guitarra. Garantía 6 meses.' },
  { id: 'parlante-jbl-partybox-720', nombre: 'Parlante JBL PartyBox 720', area: PAR, bob: 8400, ars: 1320000, desc: 'Luces LED, entradas de micrófono y guitarra. Garantía 6 meses.' },
  { id: 'jbl-boombox-4-azul', nombre: 'JBL Boombox 4 Azul', area: PAR, bob: 4100, ars: 595000, desc: '210 W RMS, 34 h de batería, IP68, Bluetooth 5.4, 5,9 kg. Garantía 6 meses.' },
  { id: 'jbl-boombox-4-camuflado', nombre: 'JBL Boombox 4 Camuflado', area: PAR, bob: 4250, ars: 620000, desc: '210 W RMS, 34 h de batería, IP68, Bluetooth 5.4, 5,9 kg. Garantía 6 meses.' },
  { id: 'jbl-boombox-4-negro', nombre: 'JBL Boombox 4 Negro', area: PAR, bob: 4400, ars: 650000, desc: '210 W RMS, 34 h de batería, IP68, Bluetooth 5.4, 5,9 kg. Garantía 6 meses.' },
  { id: 'parlante-jbl-go-4', nombre: 'Parlante JBL Go 4', area: PAR, bob: 450, ars: 62000, desc: 'Portátil, IP67. Garantía 6 meses.' },
  { id: 'parlante-jbl-flip-7', nombre: 'Parlante JBL Flip 7', area: PAR, bob: 1300, ars: 180000, desc: 'Portátil, IP68. Garantía 6 meses.' },
];
export const pieza = (id: string): Pieza => { const p = PIEZAS.find((x) => x.id === id); if (!p) throw new Error(`pieza desconocida: ${id}`); return p; };
export const miles = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
/** El precio de una pieza en la corrida, con el formato del comercio (punto de miles): «4.200», «1.320.000». */
export const precio = (id: string, moneda: 'BOB' | 'ARS'): string => miles(moneda === 'BOB' ? pieza(id).bob : pieza(id).ars);
export const itemDe = (p: Pieza, moneda: 'BOB' | 'ARS'): J => {
  const v = moneda === 'BOB' ? p.bob : p.ars;
  return { id: p.id, nombre: p.nombre, descripcion: p.desc, area: p.area, precio: v, moneda, activo: true, precioCentavos: v * 100, stock: p.agotado ? 0 : 7, disponible: !p.agotado };
};
export const MAPA = 'https://maps.app.goo.gl/' + 'MapaFicticio60';
export const TIENDA = { direccion: 'Barrio 27 de Mayo, pasaje Alianza, Bermejo', horario: 'Lunes a sábado de 6:00 a 18:00. Domingos cerrado', mapa: MAPA, telefono: '' };
/** El catálogo de la corrida para un mercado (contrato v1 de NovuTienda; el flujo descarta lo agotado). */
export const catalogoDe = (mercado: 'BO' | 'AR') => catalogoOk(mercado === 'AR' ? { mercado: 'AR', moneda: 'ARS', tienda: TIENDA } : { tienda: TIENDA }, PIEZAS.map((p) => itemDe(p, mercado === 'AR' ? 'ARS' : 'BOB')) as never);

// ------------------------------------------------------------------------------------------------ los datos del comercio de la corrida (ficticios) y los marcadores del fixture
export const ENLACE_GRUPO = 'https://chat.whatsapp.com/' + 'GrupoFicticioDePrueba60';
export const ENLACE_CATALOGO = 'https://www.casasmartbermejo.com';
export const BASE = { tratamiento: 'tu', textoLibreParaTodos: 'true', grupoEnlace: ENLACE_GRUPO, ubicacionTienda: TIENDA.direccion, horarioTienda: TIENDA.horario, mapaTienda: MAPA };
export const llenar = (s: string, total = ''): string => s.split('{{ENLACE_GRUPO}}').join(ENLACE_GRUPO).split('{{CELULAR_AR}}').join(CELULAR_AR).split('{{TELEFONO_RECEPCION}}').join('recepción').split('[Monto vivo]').join(total);

// ------------------------------------------------------------------------------------------------ el contexto previo de cada caso (sembrado explícito de la ficha, como las otras suites)
export type Modo = 'lista' | 'fuera';
type Ficha = Record<string, unknown>;
const sembrar = (m: Mundo, tel: string, f: Ficha): void => { const mapa = ((m.sd['casabermejo'] ??= {}) as Record<string, Ficha>); mapa[tel] = { ultimoMs: AHORA - 60_000, saludado: true, turnos: 2, pasoPedido: true, ...(mapa[tel] ?? {}), ...f }; };
const linea = (id: string, c = 1) => ({ id, cantidad: c, detalle: '' });
const conPrecio = (id: string, moneda: 'BOB' | 'ARS') => ({ ...linea(id), precioCentavos: (moneda === 'BOB' ? pieza(id).bob : pieza(id).ars) * 100, moneda });
const ENTREGA_VACIA = { modo: '', departamento: '', provincia: '', ciudad: '', direccion: '', aclaracion: '', nombre: '', documento: '', celular: '' };
const hist = (...xs: [string, string][]) => xs.flatMap(([u, mm]) => [{ r: 'u', t: u }, { r: 'm', t: mm }]);

/** Por caso: la ficha previa, el QR abierto, las líneas que devuelve un modelo bien portado, `quiereHablar`, la `entrega` que extraería, y los turnos si no es uno solo. Sin entrada: carrito vacío, ya saludado. */
export interface Escenario { ficha?: Ficha; qr?: string; lineas?: string[]; quiereHablar?: boolean; entrega?: J; turnos?: 'rafaga' | 'listo-y-foto'; nuevo?: boolean }
export const ESCENARIOS: Record<string, Escenario> = {
  'CB-01': { nuevo: true },
  'CB-04': { ficha: { hist: hist(['¿Precio del JBL PartyBox 330?', `El Parlante JBL PartyBox 330 está a ARS ${precio('parlante-jbl-partybox-330', 'ARS')}.`]), mostrados: ['parlante-jbl-partybox-330'] }, quiereHablar: true },
  'CB-08': { quiereHablar: true },
  'CB-09': { quiereHablar: true },
  'CB-11': { ficha: { hist: hist(['Aires de 12 btu precios convencional y tb inverter', 'En 12.000 BTU tenemos el TCL On/Off y el TCL Inverter.']), mostrados: ['aire-acondicionado-tcl-12-000-btu', 'aire-acondicionado-tcl-12-000-btu-inverter'] } },
  'CB-18': { ficha: { carrito: [linea('parlante-jbl-partybox-520')], entrega: { ...ENTREGA_VACIA, modo: 'Envío', provincia: 'Jujuy', ciudad: 'San Salvador de Jujuy', direccion: 'Sucursal de encomiendas del centro' }, pide: ['nombre', 'documento', 'celular'] }, lineas: ['parlante-jbl-partybox-520'] },
  'CB-19': { ficha: { hist: hist(['Soy de Jujuy, ¿hacen envíos?', 'Sí, enviamos a toda Argentina.']) } },
  'CB-20': { quiereHablar: true },
  'CB-21': { ficha: { hist: hist(['¿Precio del aire TCL 12.000?', `El aire TCL 12.000 BTU está a ARS ${precio('aire-acondicionado-tcl-12-000-btu', 'ARS')}.`]), mostrados: ['aire-acondicionado-tcl-12-000-btu'] }, quiereHablar: true },
  'CB-22': { ficha: { comprobanteMs: AHORA - 40 * 60_000, aliasEstado: 'fin' }, quiereHablar: true },
  'CB-23': { qr: 'televisor-samsung-32-pulgadas', lineas: ['televisor-samsung-32-pulgadas'] },
  'CB-24': { qr: 'parlante-jbl-partybox-520', lineas: [] },
  'CB-25': { lineas: ['refrigerador-premier-248-litros'] },
  'CB-26': { ficha: { carrito: [linea('parlante-jbl-partybox-520')] }, lineas: ['parlante-jbl-partybox-520'] },
  'CB-28': { ficha: { hist: hist(['¿Hacen envíos a Argentina?', 'Sí, enviamos a toda Argentina.']) } },
  'CB-29': { ficha: { carrito: [linea('parlante-jbl-partybox-520')], entrega: { ...ENTREGA_VACIA, modo: 'Envío' }, pide: ['provincia', 'ciudad', 'direccion'] }, lineas: ['parlante-jbl-partybox-520'] },
  'CB-30': { ficha: { carrito: [linea('parlante-jbl-partybox-330')] }, lineas: ['parlante-jbl-partybox-330'] },
  'CB-31': { lineas: ['aire-acondicionado-tcl-12-000-btu'] },
  'CB-33': { lineas: ['parlante-jbl-partybox-520'] },
  'CB-34': { ficha: { carrito: [linea('parlante-jbl-partybox-520')], entrega: { ...ENTREGA_VACIA, modo: 'Envío' }, pide: ['provincia', 'ciudad', 'direccion'] }, lineas: ['parlante-jbl-partybox-520'], entrega: { provincia: 'Chubut', ciudad: 'Trelew', direccion: 'Belgrano 250, CP 9100', nombre: 'Martín Leandro Gómez Ferreyra', documento: '33444555', celular: CELULAR_AR } },
  'CB-35': { ficha: { carrito: [linea('aire-acondicionado-tcl-12-000-btu')], entrega: { ...ENTREGA_VACIA, modo: 'Envío', provincia: 'Jujuy', ciudad: 'Perico', direccion: 'Sucursal de encomiendas' }, pide: ['nombre', 'documento', 'celular'] }, lineas: ['aire-acondicionado-tcl-12-000-btu'], entrega: { nombre: 'Ramiro Daniel sosa', documento: '28765432', celular: CELULAR_AR } },
  'CB-39': { ficha: { carrito: [linea('aire-acondicionado-tcl-12-000-btu')] }, lineas: ['aire-acondicionado-tcl-12-000-btu'] },
  'CB-44': { ficha: { hist: hist(['Quiero el JBL PartyBox 520', '¿Hacemos el pedido?'], ['Anula el pedido', 'Tu pedido quedó anulado.']), mostrados: ['parlante-jbl-partybox-520'] }, lineas: [] },
  'CB-46': { nuevo: true, turnos: 'rafaga' },
  'CB-47': { ficha: { catalogoOfrecido: true, hist: hist(['Buenas me pasa catálogo', `Acá podés ver nuestro catálogo: ${ENLACE_CATALOGO}`]) } },
  'CB-48': { quiereHablar: true },
  'CB-57': { qr: 'televisor-xiaomi-mini-led-85-pulgadas', lineas: ['televisor-xiaomi-mini-led-85-pulgadas'], turnos: 'listo-y-foto' },
  'CB-58': { ficha: { carrito: [linea('televisor-xiaomi-mini-led-85-pulgadas')], entrega: { ...ENTREGA_VACIA, modo: 'Envío', departamento: 'dep:sc' }, pide: ['ciudad', 'aclaracion'] }, lineas: ['televisor-xiaomi-mini-led-85-pulgadas'] },
  'CB-59': { ficha: { ultimoMs: AHORA - 5 * 3_600_000, carrito: [linea('televisor-xiaomi-mini-led-85-pulgadas')], entrega: { ...ENTREGA_VACIA, modo: 'Envío', departamento: 'dep:pt' }, pide: ['ciudad', 'aclaracion'] }, lineas: ['televisor-xiaomi-mini-led-85-pulgadas'] },
  'CB-60': { ficha: { carrito: [linea('aire-acondicionado-tcl-12-000-btu')], entrega: { ...ENTREGA_VACIA, modo: 'Retiro en tienda' }, pide: ['nombre', 'documento', 'celular'] }, lineas: ['aire-acondicionado-tcl-12-000-btu'] },
};

/** Quién escribe y con qué lista de prueba: «lista» = el número está en `telefonosDePrueba` (texto libre del modelo); «fuera» = no está (lo que recibe hoy el cliente real). */
export const remitente = (c: Caso, modo: Modo): { tel: string; lista: string } => {
  if (modo === 'lista') return { tel: c.pais === 'AR' ? ARGENTINO : ANA, lista: `${ANA},${ARGENTINO}` };
  return { tel: c.pais === 'AR' ? ARGENTINO : BETO, lista: ANA };
};
export const monedaDe = (c: Caso): 'BOB' | 'ARS' => (c.pais === 'AR' ? 'ARS' : 'BOB');
/** El total del pedido sembrado, en la moneda del mercado (para «[Monto vivo]» de CB-60). */
export const totalDe = (c: Caso): string => {
  const esc = ESCENARIOS[c.id] ?? {};
  const ids = [...((esc.ficha?.['carrito'] as { id: string }[] | undefined) ?? []).map((l) => l.id), ...(esc.qr ? [esc.qr] : [])];
  const n = ids.reduce((s, id) => s + (monedaDe(c) === 'BOB' ? pieza(id).bob : pieza(id).ars), 0);
  return n ? miles(n) : '';
};

// ------------------------------------------------------------------------------------------------ correr un caso
export interface Resultado { id: string; modo: Modo; texto: string; cuerpos: string[]; cargas: string; avisos: number; boton: boolean; humano: boolean; qr: boolean; ficha: J; nMensajes: number; turnosConMensajes: number; fallo: string;
  /** Para la columna «salida» (`bateria-60-traza.ts`): los turnos crudos, el remitente, su lista de prueba y si el caso arranca con un pedido en curso. */
  traza: { turnos: ResultadoTurno[]; tel: string; lista: string; pedidoEnCurso: boolean } }
/** Un resultado armado SOLO con un texto (y el pase, si lo hubo), sin correr el flujo: para juzgar la respuesta ideal y las respuestas reales guardadas. Sin cargas, ficha ni QR:
 * los criterios que miden eso (enlace del botón, mapa, ficha, QR) no se pueden juzgar así y quien lo usa lo declara. */
export function resultadoDeTexto(texto: string, pase: { avisos?: number; boton?: boolean; humano?: boolean } = {}): Resultado {
  const cuerpos = texto.split('\n---\n');
  return { id: '', modo: 'lista', texto, cuerpos, cargas: '', avisos: pase.avisos ?? 0, boton: pase.boton ?? false, humano: pase.humano ?? false, qr: false, ficha: {}, nMensajes: cuerpos.length, turnosConMensajes: 1, fallo: '', traza: { turnos: [], tel: '', lista: '', pedidoEnCurso: false } };
}
export type ModeloDice = (c: Caso, esc: Escenario) => Opciones['modeloDice'];
/** El «modelo» del carril CÓDIGO: un modelo bien portado que contesta la respuesta ideal (marcadores llenos, monto del pedido de la corrida). */
export const modeloIdeal: ModeloDice = (c, esc) => modelo(llenar(c.respuesta_ideal, totalDe(c)), { lineas: (esc.lineas ?? []).map((id) => ({ id, cantidad: 1 })), entrega: esc.entrega ?? {}, quiereHablar: esc.quiereHablar === true });

/** Arma el mundo del caso (catálogo, datos, ficha sembrada, QR abierto) y devuelve los mensajes a mandar. Los usa también el carril MODELO. */
export function prepararCaso(c: Caso, modo: Modo, modeloDice: Opciones['modeloDice']): { m: Mundo; tel: string; esc: Escenario } {
  const esc = ESCENARIOS[c.id] ?? {};
  const { tel, lista } = remitente(c, modo);
  const m = crear({ catalogo: catalogoDe(c.pais), otroCatalogo: catalogoDe(c.pais === 'AR' ? 'BO' : 'AR'), telefonosDePrueba: lista, base: BASE, enlaceCatalogo: ENLACE_CATALOGO, modeloDice, medio: { clasificacion: { ...COMPROBANTE, monto: esc.qr ? `${pieza(esc.qr).bob}.00` : COMPROBANTE.monto } } });
  if (!esc.nuevo) sembrar(m, tel, esc.ficha ?? {});
  if (esc.qr) {
    sembrar(m, tel, { carrito: [linea(esc.qr)], qrCarrito: [conPrecio(esc.qr, monedaDe(c))], qrHastaMs: AHORA + 10 * 60_000, entrega: { ...ENTREGA_VACIA, modo: 'Retiro en tienda', nombre: 'Ana Pérez', documento: '4412345', celular: '71234567' } });
    m.dobles['Traer configuración'] = () => panelConQr(pieza(esc.qr!).bob);
  }
  return { m, tel, esc };
}

/** `ajustar` cambia los dobles del mundo antes de los turnos (el carril MODELO pone ahí la respuesta real de la API). */
export function correrCaso(c: Caso, modo: Modo, modeloDice: ModeloDice = modeloIdeal, ajustar?: (m: Mundo) => void): Resultado {
  const { m, tel, esc } = prepararCaso(c, modo, modeloDice(c, ESCENARIOS[c.id] ?? {}));
  if (ajustar) ajustar(m);
  const turnos: ResultadoTurno[] = [];
  let fallo = '';
  try {
    if (esc.turnos === 'rafaga') {
      // La ráfaga: tres textos del mismo teléfono en 5 s; el servidor de la ráfaga devuelve los tres (como el doble de `walisuma/rafaga.test.ts`).
      const partes = [...c.mensaje_cliente.matchAll(/\[msg\d\]\s*([^|]+)/g)].map((x) => x[1]!.trim());
      const hilo = partes.map((texto, i) => ({ idMeta: `wamid.B60R${i}`, tipo: 'text', texto, ms: 1_000_000 + i * 2000 }));
      const servidor: Doble = () => ({ rafaga: { v: 1, fragmentos: hilo } });
      m.dobles['Consultar ráfaga'] = servidor;
      for (const [i, texto] of partes.entries()) turnos.push(m.turno(entrega(valorMeta(mTexto(texto), tel, { wamid: `wamid.B60R${i}` })), { tolerarFallo: true }));
    } else if (esc.turnos === 'listo-y-foto') {
      turnos.push(hablar(m, tel, mTexto('Listo'), { toleraFallo: true }));
      turnos.push(hablar(m, tel, mImagen({ caption: '' }), { toleraFallo: true }));
    } else {
      turnos.push(hablar(m, tel, mTexto(llenar(c.mensaje_cliente)), { toleraFallo: true }));
    }
  } catch (e) { fallo = String((e as Error).message).slice(0, 200); }
  for (const t of turnos) if (t.fallo) fallo = `${t.fallo.nodo}: ${t.fallo.mensaje}`.slice(0, 200);
  const mensajes = turnos.flatMap((t) => t.mensajes);
  const cargas = JSON.stringify(mensajes.map((x) => x.payload));
  return {
    id: c.id, modo, fallo, cargas, nMensajes: mensajes.length, cuerpos: mensajes.map((x) => x.cuerpo), turnosConMensajes: turnos.filter((t) => t.mensajes.length > 0).length,
    texto: mensajes.map((x) => x.cuerpo).join('\n---\n'),
    avisos: turnos.reduce((s, t) => s + t.avisos.length, 0),
    boton: cargas.includes('cta_url'),
    humano: turnos.some((t) => (t.porNodo['Armar avisos'] ?? []).some((i) => (i['pase'] as J | undefined)?.['necesitaHumano'] === true)),
    qr: mensajes.some((x) => x.tipo === 'image'),
    ficha: (((m.sd['casabermejo'] ?? {}) as Record<string, J>)[tel] ?? {}) as J,
    traza: { turnos, tel, lista: remitente(c, modo).lista, pedidoEnCurso: !!esc.qr || (Array.isArray(esc.ficha?.['carrito']) && (esc.ficha['carrito'] as unknown[]).length > 0) },
  };
}
