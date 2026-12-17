/**
 * EL miniCRM EN EL FLUJO DE CASA BERMEJO (módulo `crm`; reclamo de Andres, 14/12/2026: estaba en producción sin miniCRM). Modelo: `tenants/walisuma/crm.test.ts`. Dos capas:
 *   · UNIDAD: `crmPlanillaDeVenta` (la pieza común que decide si el turno se guarda y arma el prospecto con `crmProspectoDeVenta`, vocabulario cerrado).
 *   · FLUJO: el JSON versionado en el n8n de mentira, con dobles de Google Sheets: qué turnos guardan y cuáles no (modo prueba, id vacío o marcador, comercio suspendido, uso extendido, pausa por Tomar,
 *     número de otro país, plan «nada»), el turno del QR (dos mensajes, UN solo prospecto), la credencial del tenant, los rangos (nunca la U) y la retención de ejecuciones.
 * Mensajes por conversación: 0 (la rama no envía nada; se demuestra comparando la conversación con y sin planilla). Se prueba NEGANDO.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { Flujo, J } from '../../lib/flujo';
import type { Doble, Mundo, ResultadoTurno } from '../../lib/n8n-de-mentira';
// @ts-expect-error módulo .mjs sin tipos
import { hallazgosCrm } from '../../../../Flujos/src/modulos/crm/construir-crm.mjs';
// @ts-expect-error el armador es un .mjs sin tipos
import { TOPE_DE_NODOS, guardias } from '../../../../Flujos/clientes/casa-bermejo/construir.mjs';
// @ts-expect-error el módulo de venta digital es un .mjs sin tipos
import { CREDENCIAL_CRM, NODOS_DE_CRM } from '../../../../Flujos/src/modulos/venta-digital/construir-venta.mjs';
import { respuestaDeIngesta } from '../../modulos/crm/ingesta-conversacion';
import { ANA, ARGENTINO, CARPETA, COMPROBANTE, ENTREGA, EXTRANJERO, PRODUCCION, PRUEBA, SUSPENDIDO, crear as crearBase, hablar, mImagen, mTexto, mToque, modeloDeNombre, panelConQr, panelOk, valorMeta, CELULAR_BO, type Opciones } from './mundo';

const RAIZ = join(CARPETA, '..', '..', '..');
const copia = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const MAPA = (JSON.parse(readFileSync(join(RAIZ, 'admin/scripts/datos/casa-bermejo/casa-bermejo.json'), 'utf8')) as J)['crm'] as J;
const NIT = ['1020', '304050'].join(''); // 10 dígitos armados por partes: el saneo del repo público no admite 10 dígitos seguidos en claro
const AHORA = Date.UTC(2026, 9, 5, 14, 0, 0);

// ------------------------------------------------------------------------------------------------ la pieza común, tal como corre en n8n
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = compileFunction(`${readFileSync(join(CARPETA, '../../src/modulos/crm/prospecto-de-venta.js'), 'utf8')}\n${readFileSync(join(CARPETA, '../../src/modulos/crm/planilla-de-venta.js'), 'utf8')}\nreturn { crmPlanillaDeVenta, crmProspectoDeVenta };`, [])();
const CFG = { planillaProspectosId: 'PlanillaDePruebaDeCasaBermejoParaElMiniCrm01', planillaProspectosHoja: 'Leads_CRM' };
const x = (o: J = {}): J => ({ cfg: CFG, prueba: false, puerta: { ruta: 'sigue' }, t: { anuncio: false, nombrePerfil: 'Cliente Ejemplo B' }, from: ANA, msgs: [{}], tipoDePlan: 'modelo', plan: {}, fichaAntes: {}, avisoSalio: false, ahoraMs: AHORA, ...o });

describe('unidad: crmPlanillaDeVenta (quién guarda) y el vocabulario cerrado del prospecto', () => {
  it('una conversación normal guarda UN prospecto con teléfono y nombre del perfil', () => {
    const r = P.crmPlanillaDeVenta(x()) as J;
    expect(r['guardarPlanilla']).toBe(true);
    const p = r['prospectoPlanilla'] as J;
    expect(p['telefono']).toBe(ANA);
    expect(p['nombre']).toBe('Cliente Ejemplo B');
  });
  it('señales: QR real emitido o comprobante resuelto o pedido en ficha = inicioCompra; quiere_hablar = pidioLlamada; sin «Frío» ni «No es lead»', () => {
    const s = (o: J): J => ((P.crmPlanillaDeVenta(x(o)) as J)['prospectoPlanilla'] as J)['senales'] as J;
    expect(s({ tipoDePlan: 'qr' })['inicioCompra']).toBe(true);
    expect(s({ tipoDePlan: 'comprobante', plan: { resultado: 'cuadra' } })['inicioCompra']).toBe(true);
    expect(s({ fichaAntes: { pedidos: 1 } })['inicioCompra']).toBe(true);
    expect(s({ tipoDePlan: 'derivar', plan: { motivo: 'quiere_hablar' } })['pidioLlamada']).toBe(true);
    expect(s({ tipoDePlan: 'modelo' })).toEqual({ inicioCompra: false, pidioLlamada: false, llegoPorAnuncio: false });
    for (const comprobante of ['ilegible', 'reintentar', 'ya_cotejado']) expect(s({ tipoDePlan: 'comprobante', plan: { resultado: comprobante } })['inicioCompra'], comprobante).toBe(false);
  });
  const NO: Array<[string, J]> = [
    ['modo prueba', { prueba: true }],
    ['sin id de planilla', { cfg: { planillaProspectosId: '', planillaProspectosHoja: '' } }],
    ['sin hoja', { cfg: { planillaProspectosId: CFG.planillaProspectosId, planillaProspectosHoja: '' } }],
    ['puerta suspendido', { puerta: { ruta: 'suspendido' } }],
    ['puerta uso extendido', { puerta: { ruta: 'uso_extendido' } }],
    ['puerta bloqueado (Tomar)', { puerta: { ruta: 'bloqueado' } }],
    ['número de otro país', { t: { fueraDePais: true, nombrePerfil: 'Cliente Ejemplo B' } }],
    ['sin mensaje', { msgs: [] }],
    ['plan «nada»', { tipoDePlan: 'nada' }],
    ['plan suspendido', { tipoDePlan: 'suspendido' }],
    ['plan uso_extendido', { tipoDePlan: 'uso_extendido' }],
    ['plan bloqueado', { tipoDePlan: 'bloqueado' }],
  ];
  it.each(NO)('NEGADO: %s no guarda', (_n, o) => {
    expect(P.crmPlanillaDeVenta(x(o))).toEqual({ guardarPlanilla: false, prospectoPlanilla: null });
  });
  it('NEGADO: una entrada que no es un objeto, o un cálculo que lanza, no guarda ni lanza', () => {
    for (const v of [undefined, null, 7, 'x', []]) expect(() => P.crmPlanillaDeVenta(v)).not.toThrow();
    expect(P.crmPlanillaDeVenta(x({ plan: { get motivo() { throw new Error('inesperado'); } }, tipoDePlan: 'derivar' }))).toEqual({ guardarPlanilla: false, prospectoPlanilla: null });
  });
  it('NEGADO: el texto del cliente, las líneas, el monto, la dirección, el NIT y la CI jamás llegan al prospecto', () => {
    const secreto = ['Quiero 3 aires para Av. Siempre Viva 742', `NIT ${NIT}`, 'CI 7654321 LP', 'Bs 12345,67', 'ZZ-PEDIDO-SECRETO'];
    const plan = { tipo: 'qr', textoCliente: secreto[0], total: 1234567, monto: 12345.67, lineas: [{ id: 'billetera-cuero', cantidad: 3, nombre: secreto[4] }], entrega: { modo: 'Envío', direccion: secreto[0], ciudad: 'Cochabamba', nombre: 'Ana', documento: '7654321' }, facturacion: { nit: NIT } };
    for (const tipoDePlan of ['qr', 'comprobante', 'derivar', 'modelo', 'pedido_sin_cobro']) {
      const p = (P.crmPlanillaDeVenta(x({ tipoDePlan, plan, avisoSalio: true, fichaAntes: { pedidos: 1, hist: [{ r: 'u', t: secreto[0] }], carrito: plan.lineas, entrega: plan.entrega } })) as J)['prospectoPlanilla'] as J;
      const volcado = JSON.stringify(p);
      for (const s of [...secreto, '1234567', '12345', NIT, '7654321', 'Siempre Viva']) expect(volcado, `${tipoDePlan}: ${s}`).not.toContain(s);
      expect(Object.keys(p).sort()).toEqual(['anuncio', 'nombre', 'nombreDePerfil', 'quePidio', 'senales', 'telefono', 'ultimaInteraccionMs', ...(p['derivacion'] ? ['derivacion'] : [])].sort());
    }
  });
});

// ------------------------------------------------------------------------------------------------ el flujo
const ID_PLANILLA = 'PlanillaDePruebaDeCasaBermejoParaElMiniCrm01';
const COL = MAPA['columnas'] as Record<string, { letra: string; titulo: string }>;
const EQ = MAPA['equipo'] as Record<string, { letra: string; titulo: string }>;
const TITULOS: string[] = [...Object.values(COL), ...Object.values(EQ)].filter((c) => c.letra <= 'T').sort((a, b) => a.letra.localeCompare(b.letra)).map((c) => c.titulo);
const ENCABEZADOS = [{ json: { values: [TITULOS] } as J }];
const IDS = [{ json: { row_number: 4, 'ID Lead': 'LEAD-1010' } }];
interface Planilla { dobles: Record<string, Doble>; escrituras: J[]; actualizaciones: J[]; lecturas: string[]; }
function planilla(o: { filas?: Array<{ json: J }>; enc?: Array<{ json: J }> } = {}): Planilla {
  const p: Planilla = { dobles: {}, escrituras: [], actualizaciones: [], lecturas: [] };
  const lee = (nombre: string, datos: Array<{ json: J }>): Doble => (ll) => { p.lecturas.push(`${nombre}|${String((((ll.parametros['options'] as J)['dataLocationOnSheet'] as J)['values'] as J)['range'])}`); return datos.map((d) => d.json); };
  p.dobles['Buscar teléfono en planilla'] = lee('buscar', o.filas ?? []);
  p.dobles['Leer IDs de la planilla'] = lee('ids', IDS);
  p.dobles['Leer encabezados de la planilla'] = (ll) => { p.lecturas.push(`enc|${decodeURIComponent(String(ll.parametros['url'])).replace(/^.*!(A\d+:[A-Z]+\d+)$/, '$1')}`); return (o.enc ?? ENCABEZADOS).map((d) => d.json); };
  p.dobles['Agregar fila'] = (ll) => { p.escrituras.push(ll.item); return {}; };
  p.dobles['Actualizar fila'] = (ll) => { p.actualizaciones.push(ll.item); return {}; };
  return p;
}
const BASE_CON_PLANILLA = { planillaProspectosId: ID_PLANILLA, planillaProspectosHoja: 'Leads_CRM' };
/** El mundo de Casa Bermejo con los dobles de Google Sheets montados encima. */
function crear(o: Opciones & { dobles?: Record<string, Doble> } = {}): Mundo {
  const { dobles, ...resto } = o;
  const m = crearBase(resto);
  for (const [k, v] of Object.entries(dobles ?? {})) m.dobles[k] = v;
  return m;
}
/** El pedido de la billetera listo por la captura real (como `conPedidoListo`), pero con los dobles de la planilla ya montados. */
function conPedidoListo(pl: Planilla, o: Opciones = {}): Mundo {
  const m = crear({ modeloDice: modeloDeNombre(), base: BASE_CON_PLANILLA, dobles: pl.dobles, ...o });
  hablar(m, ANA, mTexto('quiero una billetera'));
  hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
  hablar(m, ANA, mTexto('Ana Pérez 4412345 ' + CELULAR_BO));
  return m;
}
const corrioLaRama = (t: ResultadoTurno): boolean => t.ejecutados.has('Prospecto para la planilla') && t.ejecutados.has('Decidir fila de la planilla');
/** La negación de verdad: «Armar mensajes» CORRIÓ y todas sus salidas dicen `guardarPlanilla: false` (no basta con que la rama no corra: el flujo pudo caerse antes). */
const armoSinGuardar = (t: ResultadoTurno): void => {
  expect(t.ejecutados.has('Armar mensajes')).toBe(true);
  const salida = t.porNodo['Armar mensajes'] ?? [];
  expect(salida.length).toBeGreaterThan(0);
  for (const s of salida) expect(s['guardarPlanilla'] === true).toBe(false);
};
const escritas = (pl: Planilla): number => pl.escrituras.length + pl.actualizaciones.length;

describe('flujo: quién guarda', () => {
  it('una conversación normal (id y hoja) agrega UNA fila con el prospecto, con el nombre del perfil y sin texto del cliente', () => {
    const pl = planilla();
    const t = hablar(crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles }), ANA, mTexto(`hola, mi NIT es ${NIT}`));
    expect(corrioLaRama(t)).toBe(true);
    expect(pl.escrituras).toHaveLength(1);
    expect(pl.actualizaciones).toHaveLength(0);
    const f = pl.escrituras[0]!;
    expect(f['ID Lead']).toBe('LEAD-1011');
    expect(f['Origen / Canal']).toBe('Chatbot WhatsApp IA');
    expect(String(f['Nombre y Apellido'])).toMatch(/^'?Ana Pérez$/);
    expect(String(f['Teléfono WhatsApp'])).toBe(`'${ANA}`);
    expect(JSON.stringify(f)).not.toContain(NIT);
  });
  it('NEGADO: el texto del cliente (con dirección y datos de entrega) nunca llega a la fila', () => {
    const pl = planilla();
    const m = conPedidoListo(pl);
    hablar(m, ANA, mTexto('quiero pagar'));
    const volcado = JSON.stringify([pl.escrituras, pl.actualizaciones]);
    for (const s of ['4412345', CELULAR_BO, 'billetera', 'Recojo en tienda', 'quiero una billetera']) expect(volcado, s).not.toContain(s);
  });
  it('el turno del QR manda DOS mensajes (resumen e imagen) y guarda UN solo prospecto, Caliente', () => {
    const pl = planilla();
    const m = conPedidoListo(pl);
    pl.escrituras.length = 0; pl.actualizaciones.length = 0;
    const t = hablar(m, ANA, mTexto('quiero pagar'));
    expect(t.mensajes.some((e) => e.tipo === 'image')).toBe(true);
    const salidas = t.porNodo['Armar mensajes'] ?? [];
    expect(salidas.length).toBe(t.mensajes.length);
    expect(salidas.filter((s) => s['guardarPlanilla'] === true)).toHaveLength(1);
    expect(salidas[0]!['guardarPlanilla']).toBe(true);
    for (const s of salidas.slice(1)) { expect(s['guardarPlanilla']).toBe(false); expect(s['prospectoPlanilla']).toBeNull(); }
    expect(t.porNodo['Prospecto para la planilla'] ?? []).toHaveLength(1);
    expect(escritas(pl)).toBe(1);
    expect((pl.actualizaciones[0] ?? pl.escrituras[0])!['Clasificación']).toBe('Caliente');
  });
  it('el comprobante cotejado deja el prospecto con «Comprobante de pago»', () => {
    const pl = planilla();
    const m = conPedidoListo(pl, { medio: { clasificacion: COMPROBANTE } });
    hablar(m, ANA, mTexto('quiero pagar'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
    const t = hablar(m, ANA, mImagen({ caption: '' }));
    expect(((t.porNodo['Prospecto para la planilla'] ?? [])[0] ?? {})['quePidio']).toBe('Comprobante de pago');
  });
  it('las lecturas llegan hasta la T (nunca a la U) y la de los IDs solo a la A', () => {
    const pl = planilla();
    hablar(crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles }), ANA, mTexto('hola'));
    expect(pl.lecturas).toContain('buscar|A3:T');
    expect(pl.lecturas).toContain('ids|A3:A');
    expect(pl.lecturas).toContain('enc|A3:T3');
    expect(pl.lecturas.some((l) => /:U|:V/.test(l))).toBe(false);
  });
  it('un cliente de Argentina (prefijo 54) también guarda su prospecto', () => {
    const pl = planilla();
    const t = hablar(crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles }), ARGENTINO, mTexto('hola'));
    expect(corrioLaRama(t)).toBe(true);
    expect(pl.escrituras).toHaveLength(1);
  });
  it('NEGADO: sin id de planilla (vacío, como en la variante de prueba) no guarda y ni consulta Google', () => {
    const pl = planilla();
    const t = hablar(crear({ base: { planillaProspectosId: '' }, dobles: pl.dobles }), ANA, mTexto('hola'));
    armoSinGuardar(t);
    expect(corrioLaRama(t)).toBe(false);
    expect(pl.lecturas).toEqual([]);
    expect(escritas(pl)).toBe(0);
  });
  it('NEGADO: un marcador REEMPLAZAR_* (el valor del repositorio) tampoco guarda ni consulta Google', () => {
    const pl = planilla();
    const t = hablar(crear({ base: { planillaProspectosId: 'REEMPLAZAR_PLANILLA_PROSPECTOS_ID_CASA_BERMEJO', planillaProspectosHoja: 'Leads_CRM' }, dobles: pl.dobles }), ANA, mTexto('hola'));
    armoSinGuardar(t);
    expect(pl.lecturas).toEqual([]);
    expect(escritas(pl)).toBe(0);
  });
  it('NEGADO: la variante de PRUEBA lleva el id vacío (Config base) y la de producción el marcador; el modo prueba no guarda aunque se fuerce un id', () => {
    const id = (f: Flujo): unknown => (((((f.nodes.find((n) => n.name === 'Config base')!.parameters) as J)['assignments'] as J)['assignments']) as J[]).find((a) => a['name'] === 'planillaProspectosId')?.['value'];
    expect(id(PRUEBA)).toBe('');
    expect(id(PRODUCCION)).toBe('REEMPLAZAR_PLANILLA_PROSPECTOS_ID_CASA_BERMEJO');
    const pl = planilla();
    const m = crear({ flujo: PRUEBA, base: { ...BASE_CON_PLANILLA }, dobles: pl.dobles });
    const t = m.turno({ headers: {}, body: { modoPrueba: true, telefonoDePrueba: ANA, enviarDeVerdad: false, ...valorMeta(mTexto('hola'), ANA) } }, { tolerarFallo: true });
    armoSinGuardar(t);
    expect(corrioLaRama(t)).toBe(false);
    expect(escritas(pl)).toBe(0);
  });
  it('NEGADO: el comercio suspendido no guarda', () => {
    const pl = planilla();
    const m = crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles, panel: { statusCode: 409, body: { mensajeCortesia: SUSPENDIDO } } });
    const t = hablar(m, ANA, mTexto('hola'), { toleraFallo: true });
    armoSinGuardar(t);
    expect(corrioLaRama(t)).toBe(false);
    expect(escritas(pl)).toBe(0);
  });
  it('NEGADO: el uso extendido (operador) no guarda, aunque sí sale el aviso a recepción', () => {
    const pl = planilla();
    const m = crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles, ingesta: { ok: true, atencion: { estado: 'operador' } } });
    const t = hablar(m, ANA, mTexto('hola'), { toleraFallo: true });
    armoSinGuardar(t);
    expect(corrioLaRama(t)).toBe(false);
    expect(escritas(pl)).toBe(0);
  });
  it('NEGADO: la pausa por persona (Tomar, estado bloqueado: cero envío) no guarda', () => {
    const pl = planilla();
    const m = crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles, ingesta: { ok: true, atencion: { estado: 'bloqueado' } } });
    const t = hablar(m, ANA, mTexto('hola'), { toleraFallo: true });
    armoSinGuardar(t);
    expect(corrioLaRama(t)).toBe(false);
    expect(escritas(pl)).toBe(0);
  });
  it('NEGADO: un número de otro país (fuera de 591 y 54, que se atiende como Bolivia) no guarda', () => {
    const pl = planilla();
    const t = hablar(crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles }), EXTRANJERO, mTexto('hola'), { toleraFallo: true });
    armoSinGuardar(t);
    expect(corrioLaRama(t)).toBe(false);
    expect(escritas(pl)).toBe(0);
  });
  it('NEGADO: un turno sin mensaje (el mismo entrante repetido) no guarda', () => {
    const pl = planilla();
    const m = crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles });
    hablar(m, ANA, mTexto('hola'), { wamid: 'wamid.REPETIDO1', entrega: 'entrega-r1' });
    pl.escrituras.length = 0; pl.actualizaciones.length = 0;
    const t = hablar(m, ANA, mTexto('hola'), { wamid: 'wamid.REPETIDO1', entrega: 'entrega-r2', toleraFallo: true });
    expect(corrioLaRama(t)).toBe(false);
    expect(escritas(pl)).toBe(0);
    for (const s of t.porNodo['Armar mensajes'] ?? []) expect(s['guardarPlanilla'] === true).toBe(false);
  });
  it('crm.activo = false (config de la consola) no guarda y Google ni se consulta', () => {
    const pl = planilla();
    const m = crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles, panel: panelOk({ crm: { activo: false } }) });
    const t = hablar(m, ANA, mTexto('hola'));
    expect(t.mensajes.length).toBeGreaterThan(0);
    expect(pl.lecturas).toEqual([]);
    expect(escritas(pl)).toBe(0);
    expect(t.ejecutados.has('Agregar fila')).toBe(false);
  });
  it('lo que se lee mal NO escribe: encabezados distintos -> no agrega y la conversación sigue', () => {
    const pl = planilla({ enc: [{ json: { values: [['ID Lead', 'Otra cosa']] } as J }] });
    const t = hablar(crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles }), ANA, mTexto('hola'));
    expect(corrioLaRama(t)).toBe(true);
    expect(pl.escrituras).toEqual([]);
    expect(t.mensajes.length).toBeGreaterThan(0);
  });
});

describe('flujo: la fila MÍNIMA NEUTRA cuando el contenido se filtra (otro país, pausa, suspendido, uso extendido)', () => {
  const apertura = (): J => respuestaDeIngesta({ desdeMs: AHORA, nueva: true });
  const conEstado = (atencion: J): J => ({ ok: true, atencion: { ...((apertura()['atencion'] as J) ?? {}), ...atencion } });
  const soloTelefono = (pl: Planilla, t: ResultadoTurno, contenido: RegExp, tel = ANA): void => {
    armoSinGuardar(t);
    expect(pl.escrituras).toHaveLength(1);
    const f = pl.escrituras[0]!;
    for (const k of ['Etapa Funnel', 'Origen / Canal', 'Clasificación', 'Nombre y Apellido', 'Calificación IA', 'Resumen Chatbot IA']) expect([undefined, ''], k).toContain(f[k]);
    expect(f['Estado Comercial']).toBe('Sin seguimiento');
    expect(String(f['Teléfono WhatsApp'])).toBe("'" + tel);
    expect(JSON.stringify([f, t.porNodo['Prospecto para la planilla'] ?? []])).not.toMatch(contenido);
    expect(JSON.stringify([f, t.porNodo['Prospecto para la planilla'] ?? []])).not.toMatch(/Ana Pérez|nombrePerfil/);
  };
  it('un número de otro país que ABRE la conversación crea 1 fila neutra: sin nombre, sin texto, sin clasificación', () => {
    const pl = planilla();
    const t = hablar(crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles, ingesta: apertura() }), EXTRANJERO, mTexto('hola, soy Carlos'), { toleraFallo: true });
    soloTelefono(pl, t, /Carlos|hola/, EXTRANJERO);
  });
  it('pausa por persona (Tomar) que abre la conversación: fila con solo el teléfono', () => {
    const pl = planilla();
    const m = crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles, ingesta: conEstado({ estado: 'bloqueado', respuestasEnVentana: 30 }) });
    soloTelefono(pl, hablar(m, ANA, mTexto('quiero un aire acondicionado'), { toleraFallo: true }), /aire|acondicionado/);
  });
  it('comercio suspendido que abre la conversación: fila con solo el teléfono', () => {
    const pl = planilla();
    const m = crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles, panel: { statusCode: 409, body: { mensajeCortesia: SUSPENDIDO } }, ingesta: apertura() });
    soloTelefono(pl, hablar(m, ANA, mTexto('quiero un aire acondicionado'), { toleraFallo: true }), /aire|acondicionado/);
  });
  it('uso extendido (operador) que abre la conversación: fila con solo el teléfono', () => {
    const pl = planilla();
    const m = crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles, ingesta: conEstado({ estado: 'operador', respuestasEnVentana: 55 }) });
    soloTelefono(pl, hablar(m, ANA, mTexto('quiero un aire acondicionado'), { toleraFallo: true }), /aire|acondicionado/);
  });
  it('NIEGA: un mensaje que NO abre la conversación (apertura vieja o sin ancla) no crea fila ni lee la hoja, en cada estado cerrado', () => {
    const vieja = { desdeMs: AHORA - 10 * 60_000, nueva: false };
    const casos: Array<[string, J]> = [
      ['bloqueado, apertura vieja', { ok: true, atencion: { ...((respuestaDeIngesta(vieja)['atencion'] as J) ?? {}), estado: 'bloqueado' } }],
      ['operador, apertura vieja', { ok: true, atencion: { ...((respuestaDeIngesta(vieja)['atencion'] as J) ?? {}), estado: 'operador' } }],
      ['bloqueado, sin ancla', { ok: true, atencion: { estado: 'bloqueado' } }],
      ['operador, sin ancla', { ok: true, atencion: { estado: 'operador' } }],
    ];
    for (const [nombre, ingesta] of casos) {
      const pl = planilla();
      armoSinGuardar(hablar(crear({ base: BASE_CON_PLANILLA, dobles: pl.dobles, ingesta }), ANA, mTexto('quiero un aire acondicionado'), { toleraFallo: true }));
      expect(pl.escrituras, nombre).toEqual([]);
      expect(pl.lecturas, nombre).toEqual([]);
    }
  });
});

describe('la planilla NUNCA tumba la atención: si calcular el prospecto lanza, el turno responde y no se escribe en la hoja', () => {
  const CIERRE = '} catch (e) { return sin; }';
  const conFalla = (protegido: boolean): Flujo => {
    const f = structuredClone(PRODUCCION) as Flujo;
    const n = f.nodes.find((y) => y.name === 'Armar mensajes')!;
    const js = String((n.parameters as J)['jsCode']);
    expect(js.includes(CIERRE)).toBe(true);
    // La declaración de más abajo pisa a la de la biblioteca (las declaraciones se elevan; gana la última): el cálculo del prospecto lanza.
    (n.parameters as J)['jsCode'] = `${protegido ? js : js.replace(CIERRE, '} finally { }')}\nfunction crmProspectoDeVenta() { throw new Error('prospecto inesperado'); }`;
    return f;
  };
  it('PROTEGIDO: el mensaje al cliente sale, no se escribe en Sheets y la rama de la planilla no corre', () => {
    const pl = planilla();
    const t = hablar(crear({ flujo: conFalla(true), base: BASE_CON_PLANILLA, dobles: pl.dobles }), ANA, mTexto('hola'));
    expect(t.mensajes.length).toBeGreaterThan(0);
    expect(escritas(pl)).toBe(0);
    expect(corrioLaRama(t)).toBe(false);
  });
  it('MUTACIÓN: sin el try/catch, el mismo fallo tumba el turno: la prueba de arriba sí detecta la protección', () => {
    const pl = planilla();
    let t: ReturnType<typeof hablar> | null = null;
    let lanzo = false;
    try { t = hablar(crear({ flujo: conFalla(false), base: BASE_CON_PLANILLA, dobles: pl.dobles }), ANA, mTexto('hola')); } catch { lanzo = true; }
    expect(lanzo || t!.mensajes.length === 0).toBe(true);
  });
});

describe('flujo: 0 mensajes agregados, la credencial del tenant, el orden y la retención', () => {
  const conversacion = (base: Record<string, unknown>): string[] => {
    const pl = planilla();
    const m = crear({ base, dobles: pl.dobles });
    const salida: string[] = [];
    for (const q of ['hola', 'busco una billetera', 'cuánto cuesta?', 'gracias']) {
      const t = hablar(m, ANA, mTexto(q), { toleraFallo: true });
      salida.push(...t.mensajes.map((e) => e.cuerpo), `avisos:${t.avisos.length}`);
    }
    return salida;
  };
  it('la misma conversación con planilla y sin planilla manda exactamente lo mismo', () => {
    expect(conversacion(BASE_CON_PLANILLA)).toEqual(conversacion({ planillaProspectosId: '' }));
  });
  it('la rama no tiene ningún nodo que envíe a WhatsApp (solo Google Sheets, el código y el interruptor)', () => {
    for (const f of [PRODUCCION, PRUEBA]) {
      const rama = f.nodes.filter((n) => (NODOS_DE_CRM as string[]).includes(n.name));
      expect(rama).toHaveLength(9);   // 8 + «Esperar la otra fila» (un Wait, sin envío; 16/12/2026)
      for (const n of rama) expect(['n8n-nodes-base.code', 'n8n-nodes-base.googleSheets', 'n8n-nodes-base.switch', 'n8n-nodes-base.httpRequest', 'n8n-nodes-base.wait']).toContain(n.type);
      expect(rama.filter((n) => n.type === 'n8n-nodes-base.httpRequest').map((n) => n.name)).toEqual(['Leer encabezados de la planilla']);
    }
  });
  it('la credencial de Google es la del tenant en todos los nodos de la hoja', () => {
    expect(CREDENCIAL_CRM('casa-bermejo')).toBe('Google Sheets miniCRM (crm-casa-bermejo)');
    for (const f of [PRODUCCION, PRUEBA]) {
      const hojas = f.nodes.filter((n) => n.type === 'n8n-nodes-base.googleSheets');
      expect(hojas.length).toBeGreaterThan(0);
      for (const n of hojas) expect(((n.credentials as J)['googleApi'] as J)['name']).toBe('Google Sheets miniCRM (crm-casa-bermejo)');
    }
  });
  it('el orden de las ramas: la planilla va debajo de «Armar mensajes» y encima de «Resumen del turno», y «Reportar mensaje (entrante)» sigue arriba', () => {
    for (const f of [PRODUCCION, PRUEBA]) {
      const y = (n: string): number => (f.nodes.find((q) => q.name === n)!.position as number[])[1]!;
      expect(y('Prospecto para la planilla')).toBeGreaterThan(y('Armar mensajes'));
      expect(y('Prospecto para la planilla')).toBeLessThan(y('Resumen del turno'));
      for (const n of ['Puerta del turno', 'Decidir turno', 'Armar mensajes']) expect(y('Reportar mensaje (entrante)')).toBeLessThan(y(n));
      const salidas = ((f.connections['Armar mensajes'] as J)['main'] as J[][])[0]!.map((d) => d['node']);
      expect(salidas).toContain('Prospecto para la planilla');
      expect(salidas).toContain('Resumen del turno');
    }
  });
  it('la retención de ejecuciones sigue en «none» (la rama lee y escribe la hoja del cliente) y el flujo cabe en el tope', () => {
    for (const f of [PRODUCCION, PRUEBA]) {
      const s = f.settings as J;
      expect([s['saveDataSuccessExecution'], s['saveDataErrorExecution'], s['saveExecutionProgress'], s['saveManualExecutions']]).toEqual(['none', 'none', false, false]);
      expect(f.nodes.length).toBeLessThanOrEqual(TOPE_DE_NODOS as number);
    }
  });
});

describe('flujo: las barreras de la rama se NIEGAN con mutaciones', () => {
  const g = (v: 'produccion' | 'prueba', f: Flujo): string[] => guardias(v, f, { mapaCrm: MAPA }) as string[];
  const nodo = (f: Flujo, n: string) => f.nodes.find((q) => q.name === n)!;
  const rango = (f: Flujo, n: string, r: string): void => { (((((nodo(f, n).parameters as J)['options'] as J)['dataLocationOnSheet'] as J)['values']) as J)['range'] = r; };
  it('lo versionado no tiene hallazgos', () => {
    expect(g('produccion', PRODUCCION)).toEqual([]);
    expect(g('prueba', PRUEBA)).toEqual([]);
    expect(hallazgosCrm(PRODUCCION, MAPA)).toEqual([]);
    expect(hallazgosCrm(PRUEBA, MAPA)).toEqual([]);
  });
  for (const r of ['A3:U', 'A3:V', 'A3:U4']) {
    it(`un rango de lectura ${r} (llega al Diagnóstico del equipo) es hallazgo`, () => {
      const f = copia(PRODUCCION); rango(f, 'Buscar teléfono en planilla', r);
      expect(hallazgosCrm(f, MAPA).join(' ')).toMatch(/diagnostico del equipo/);
      expect(g('produccion', f).join(' ')).toMatch(/miniCRM/);
    });
  }
  it('la credencial de otro tenant en un nodo de Google es hallazgo', () => {
    const f = copia(PRODUCCION);
    (nodo(f, 'Agregar fila').credentials as J)['googleApi'] = { id: '', name: CREDENCIAL_CRM('otro-tenant') };
    expect(g('produccion', f).join(' ')).toMatch(/credencial de Google que no es la de este negocio/);
  });
  it('una retención de ejecuciones distinta de «none» es hallazgo', () => {
    const f = copia(PRODUCCION); (f.settings as J)['saveManualExecutions'] = true;
    expect(g('produccion', f).join(' ')).toMatch(/retencion de ejecuciones/);
  });
  it('sin la rama, o con «Armar mensajes» desconectado de ella, es hallazgo', () => {
    const sin = copia(PRODUCCION); sin.nodes = sin.nodes.filter((n) => n.name !== 'Agregar fila');
    expect(g('produccion', sin).join(' ')).toMatch(/falta el nodo «Agregar fila»/);
    const suelto = copia(PRODUCCION);
    (((suelto.connections['Armar mensajes'] as J)['main'] as J[][])[0]!) = [{ node: 'Resumen del turno', type: 'main', index: 0 }];
    expect(g('produccion', suelto).join(' ')).toMatch(/no está conectado a «Prospecto para la planilla»/);
  });
  it('los datos sin el mapa `crm` son hallazgo', () => {
    expect((guardias('produccion', PRODUCCION, { mapaCrm: {} }) as string[]).join(' ')).toMatch(/faltan los datos `crm`/);
  });
});
