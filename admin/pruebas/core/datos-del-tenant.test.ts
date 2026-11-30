/**
 * DATOS DEL TENANT EN EL ARMADO POR MANIFIESTO (B0, 29/11/2026; diseño de la dueña del core).
 *
 * El manifiesto declara `tenant` y `datosDelTenant`; el armado escribe esas claves en «Config base» leyendo
 * `admin/scripts/datos/<tenant>/config-base.json` con UN lector común (`Flujos/src/core/datos/datos-del-tenant.mjs`).
 *
 * Aquí, NEGANDO: dato faltante, clave no declarada, clave reservada (los rótulos del cobro simulado no son un dato), tipo y longitud
 * inválidos, y un teléfono o un identificador dentro del archivo. Y lo que no cambia: ningún manifiesto del repositorio lo declara todavía,
 * así que todos los armados quedan idénticos. Pura: directorios temporales y archivos del repositorio; sin red ni emulador.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CLAVES_RESERVADAS, PREFIJO_ID, TOPE_JSON_POR_CLAVE, TOPE_TEXTO,
  aplicarDatosDelManifiesto, aplicarDatosDelTenant, clavesDeclaradas, leerDatosDelTenant, motivoDeTextoProhibido, quitarDatosDelTenant,
  rutaDeDatos, traeTelefonoOIdentificador,
} from '../../../Flujos/src/core/datos/datos-del-tenant.mjs';
import {
  ensamblarEnMemoria, ensamblarFlujo, leerManifiesto, listarFlujos, listarFlujosConManifiestoEnSubcarpetas, verificarFlujo,
} from '../../scripts/ensamblar-flujo.mjs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Flujo = any;

const temporales: string[] = [];
afterAll(() => { for (const t of temporales) rmSync(t, { recursive: true, force: true }); });
const tmp = (): string => { const d = mkdtempSync(join(tmpdir(), 'novuchat-datos-tenant-')); temporales.push(d); return d; };

/** Una carpeta de datos temporal con el `config-base.json` de un tenant. */
const conDatos = (tenant: string, datos: unknown): string => {
  const raiz = tmp();
  mkdirSync(join(raiz, tenant), { recursive: true });
  writeFileSync(join(raiz, tenant, 'config-base.json'), typeof datos === 'string' ? datos : JSON.stringify(datos, null, 2) + '\n');
  return raiz;
};

const flujoSintetico = (): Flujo => ({
  name: 'Sintético',
  nodes: [
    { id: 'cb', name: 'Config base', type: 'n8n-nodes-base.set', typeVersion: 3.4, position: [0, 0], parameters: { assignments: { assignments: [
      { id: 'b01', name: 'nombreNegocio', type: 'string', value: 'Negocio de respaldo' },
      { id: 'b02', name: 'phoneNumberId', type: 'string', value: 'REEMPLAZAR_PHONE_NUMBER_ID' },
      { id: 'b03', name: 'numeroDueno', type: 'string', value: 'REEMPLAZAR_NUMERO_DUENO' },
      { id: 'b19', name: 'rotuloDemo', type: 'string', value: 'DEMOSTRACIÓN: cobro SIMULADO.' },
    ] }, includeOtherFields: true, options: {} } },
  ],
  connections: {},
});
const asignaciones = (f: Flujo) => f.nodes[0].parameters.assignments.assignments as { id: string; name: string; type: string; value: unknown }[];

const DATOS = {
  nombreNegocio: 'Jardín de ejemplo',
  saludo: '¡Hola! Soy el asistente virtual con IA del jardín de ejemplo.',
  menu: { boton: 'Ver opciones', filas: [{ id: 'uno', titulo: 'Información', descripcion: 'Horario de 08:00 a 13:00', accion: 'responder', texto: 'Atendemos de lunes a viernes.' }] },
  activo: true,
  cupo: 12,
};
const CLAVES = Object.keys(DATOS);

describe('1. el lector: lee las claves declaradas y nada más', () => {
  it('devuelve exactamente las claves declaradas, en el orden declarado', () => {
    const raiz = conDatos('ejemplo', DATOS);
    const orden = ['menu', 'saludo', 'nombreNegocio', 'activo', 'cupo'];
    const d = leerDatosDelTenant({ tenant: 'ejemplo', claves: orden, raizDatos: raiz });
    expect(Object.keys(d)).toEqual(orden);
    expect(d.menu).toEqual(DATOS.menu);
  });
  it('NIEGA: sin el archivo de datos falla nombrando el tenant', () => {
    expect(() => leerDatosDelTenant({ tenant: 'no-existe', claves: ['saludo'], raizDatos: tmp() })).toThrow(/faltan los datos del tenant «no-existe»/);
  });
  it('NIEGA: una clave declarada que el archivo no trae (dato faltante)', () => {
    const raiz = conDatos('ejemplo', { saludo: 'Hola' });
    expect(() => leerDatosDelTenant({ tenant: 'ejemplo', claves: ['saludo', 'menu'], raizDatos: raiz })).toThrow(/falta la clave declarada «menu»/);
  });
  it('NIEGA: una clave del archivo que el manifiesto no declara', () => {
    const raiz = conDatos('ejemplo', { saludo: 'Hola', extra: 'no declarada' });
    expect(() => leerDatosDelTenant({ tenant: 'ejemplo', claves: ['saludo'], raizDatos: raiz })).toThrow(/claves que el manifiesto no declara.*extra/);
  });
  it('NIEGA: el archivo no es JSON, o no es un objeto', () => {
    expect(() => leerDatosDelTenant({ tenant: 'ejemplo', claves: ['saludo'], raizDatos: conDatos('ejemplo', '{ roto') })).toThrow(/no es JSON válido/);
    expect(() => leerDatosDelTenant({ tenant: 'ejemplo', claves: ['saludo'], raizDatos: conDatos('ejemplo', ['saludo']) })).toThrow(/tiene que ser un objeto/);
  });
  it('NIEGA: un tenant que sale de la carpeta o no tiene forma de carpeta', () => {
    for (const t of ['../afuera', 'Con Mayúsculas', '', 'a/b', '.', 'x'.repeat(41)]) {
      expect(() => rutaDeDatos(t, tmp()), t).toThrow(/no es válido/);
    }
    expect(() => rutaDeDatos(undefined, tmp())).toThrow(/no es válido/);
  });
});

describe('2. tipos y longitudes', () => {
  const leerCon = (valor: unknown) => () => leerDatosDelTenant({ tenant: 'ejemplo', claves: ['dato'], raizDatos: conDatos('ejemplo', { dato: valor }) });
  it('NIEGA: null, y un null anidado', () => {
    expect(leerCon(null)).toThrow(/tipo no admitido \(null\)/);
    expect(leerCon({ filas: [{ titulo: null }] })).toThrow(/tipo no admitido \(null\)/);
  });
  it('NIEGA: un texto de más del tope, y lo acepta justo en el tope', () => {
    expect(leerCon('a'.repeat(TOPE_TEXTO + 1))).toThrow(/pasa de 4000 caracteres/);
    expect(leerCon('a'.repeat(TOPE_TEXTO))).not.toThrow();
  });
  it('NIEGA: una clave cuyo JSON pasa del tope aunque cada texto quepa', () => {
    const lista = Array.from({ length: 6 }, () => 'a'.repeat(TOPE_TEXTO));
    expect(JSON.stringify(lista).length).toBeGreaterThan(TOPE_JSON_POR_CLAVE);
    expect(leerCon(lista)).toThrow(/pasa de 20000 caracteres como JSON/);
  });
  it('NIEGA: demasiados niveles anidados', () => {
    let v: unknown = 'fin';
    for (let i = 0; i < 9; i++) v = { a: v };
    expect(leerCon(v)).toThrow(/demasiados niveles/);
  });
  it('acepta texto, número, booleano, objeto y lista', () => {
    for (const v of ['texto', 0, 12.5, true, false, { a: ['b', 1, false] }, []]) expect(leerCon(v), JSON.stringify(v)).not.toThrow();
  });
});

describe('3. un teléfono o un identificador dentro del archivo hace fallar', () => {
  const leerCon = (valor: unknown) => () => leerDatosDelTenant({ tenant: 'ejemplo', claves: ['dato'], raizDatos: conDatos('ejemplo', { dato: valor }) });
  const PROHIBIDOS: [string, unknown][] = [
    ['un teléfono pegado', 'Llama al 70000001'],
    ['un teléfono con prefijo y espacio', 'Recepción: +591 7000 0001'],
    ['un teléfono con guiones', 'Recepción: 7000-0001'],
    // Se arma en ejecución: 15 dígitos seguidos escritos literal los marca `verificar-saneo.sh`.
    ['un identificador largo de Meta', 'id ' + '9'.repeat(15)],
    ['un enlace wa.me', 'Escribe a https://wa.me/x'],
    ['un enlace api.whatsapp.com', 'https://api.whatsapp.com/send'],
    ['una ruta de webhook', 'https://ejemplo.test/webhook/abc'],
    ['un marcador REEMPLAZAR_', 'REEMPLAZAR_NUMERO_DUENO'],
    ['un teléfono como número', 70000001],
    ['un teléfono anidado en una fila', { filas: [{ texto: 'Recepción 70000001' }] }],
    ['un teléfono en una clave interna', { '70000001': 'x' }],
  ];
  for (const [nombre, valor] of PROHIBIDOS) {
    it(`NIEGA: ${nombre}`, () => { expect(leerCon(valor)).toThrow(/teléfono|identificador|WhatsApp|webhook|REEMPLAZAR_/); });
  }
  it('lo que SÍ es un dato público pasa: horarios, fechas, precios y una dirección', () => {
    const PERMITIDOS = [
      'Lunes a viernes de 08:00 a 16:30', 'Del 30 de noviembre al 18 de diciembre, de 08:00 a 12:30', 'Para niñas y niños de 3 a 8 años',
      'La mensualidad referencial es de Bs 1.600', 'Calacoto, calle 12 y Julio Patiño # 620, La Paz', 'Martes y jueves, de 10:00 a 11:00 o de 15:00 a 16:00',
      'Bs 400', '30/11 al 18/12', 'Año 2026',
    ];
    for (const t of PERMITIDOS) {
      expect(traeTelefonoOIdentificador(t), t).toBe(false);
      expect(motivoDeTextoProhibido(t), t).toBe('');
    }
  });
  it('es lineal: un texto de cien mil caracteres se revisa al instante', () => {
    const t0 = Date.now();
    expect(traeTelefonoOIdentificador('1 '.repeat(3).concat('a ').repeat(20000))).toBe(false);
    expect(traeTelefonoOIdentificador(' '.repeat(100000) + '1')).toBe(false);
    expect(Date.now() - t0).toBeLessThan(500);
  });
});

describe('4. las claves declaradas', () => {
  it('NIEGA: una clave reservada (canal, estado y RÓTULOS del cobro simulado: prohibición 3)', () => {
    expect(CLAVES_RESERVADAS).toEqual(expect.arrayContaining(['rotuloDemo', 'captionQr', 'textoPagoSimulado', 'qrMediaId', 'phoneNumberId', 'numeroDueno']));
    for (const c of CLAVES_RESERVADAS) expect(() => clavesDeclaradas([c]), c).toThrow(/es reservada/);
  });
  it('NIEGA: lista vacía, no lista, clave repetida, con forma inválida o que no es texto', () => {
    expect(() => clavesDeclaradas([])).toThrow(/lista no vacía/);
    expect(() => clavesDeclaradas('menu')).toThrow(/lista no vacía/);
    expect(() => clavesDeclaradas(['menu', 'menu'])).toThrow(/repetida/);
    for (const c of ['con espacio', '1empieza', 'con-guion', '__proto__', '', 7, null, 'x'.repeat(41)]) {
      expect(() => clavesDeclaradas([c]), String(c)).toThrow(/no es una clave válida/);
    }
    expect(() => clavesDeclaradas(Array.from({ length: 41 }, (_, i) => `clave${i}`))).toThrow(/hasta 40 claves/);
  });
});

describe('5. escribir en «Config base»: en sitio e idempotente', () => {
  it('pisa en sitio la clave que ya existe (mismo id) y agrega al final las nuevas con id `dt-`', () => {
    const f = aplicarDatosDelTenant(flujoSintetico(), DATOS);
    const a = asignaciones(f);
    expect(a.map((x) => x.name)).toEqual(['nombreNegocio', 'phoneNumberId', 'numeroDueno', 'rotuloDemo', 'saludo', 'menu', 'activo', 'cupo']);
    expect(a[0]).toEqual({ id: 'b01', name: 'nombreNegocio', type: 'string', value: 'Jardín de ejemplo' });
    expect(a.find((x) => x.name === 'saludo')!.id).toBe(`${PREFIJO_ID}saludo`);
    // Un objeto viaja como TEXTO JSON (igual que `vendiblesCatalogo`); un booleano y un número, con su tipo.
    const menu = a.find((x) => x.name === 'menu')!;
    expect(menu.type).toBe('string');
    expect(JSON.parse(menu.value as string)).toEqual(DATOS.menu);
    expect(a.find((x) => x.name === 'activo')).toMatchObject({ type: 'boolean', value: true });
    expect(a.find((x) => x.name === 'cupo')).toMatchObject({ type: 'number', value: 12 });
  });
  it('los marcadores y los rótulos quedan intactos', () => {
    const a = asignaciones(aplicarDatosDelTenant(flujoSintetico(), DATOS));
    expect(a.find((x) => x.name === 'phoneNumberId')!.value).toBe('REEMPLAZAR_PHONE_NUMBER_ID');
    expect(a.find((x) => x.name === 'numeroDueno')!.value).toBe('REEMPLAZAR_NUMERO_DUENO');
    expect(a.find((x) => x.name === 'rotuloDemo')!.value).toBe('DEMOSTRACIÓN: cobro SIMULADO.');
  });
  it('aplicar dos veces da el mismo JSON, y con menos claves las de antes se van', () => {
    const una = JSON.stringify(aplicarDatosDelTenant(flujoSintetico(), DATOS));
    const dos = JSON.stringify(aplicarDatosDelTenant(aplicarDatosDelTenant(flujoSintetico(), DATOS), DATOS));
    expect(dos).toBe(una);
    const menos = aplicarDatosDelTenant(aplicarDatosDelTenant(flujoSintetico(), DATOS), { saludo: 'Otro' });
    expect(asignaciones(menos).filter((x) => x.id.startsWith(PREFIJO_ID)).map((x) => x.name)).toEqual(['saludo']);
    expect(asignaciones(quitarDatosDelTenant(menos)).some((x) => x.id.startsWith(PREFIJO_ID))).toBe(false);
  });
  it('NIEGA: pisar una asignación que lleva un marcador REEMPLAZAR_, o una clave reservada', () => {
    const f = flujoSintetico();
    asignaciones(f).push({ id: 'b40', name: 'recepcion', type: 'string', value: 'REEMPLAZAR_RECEPCION' });
    expect(() => aplicarDatosDelTenant(f, { recepcion: 'un dato' })).toThrow(/lleva un marcador REEMPLAZAR_/);
    expect(() => aplicarDatosDelTenant(flujoSintetico(), { rotuloDemo: 'Pago real' })).toThrow(/es reservada/);
  });
  it('NIEGA: un flujo sin «Config base», o con uno que no es un Set', () => {
    expect(() => aplicarDatosDelTenant({ nodes: [], connections: {} }, DATOS)).toThrow(/no tiene el nodo «Config base»/);
    const f = flujoSintetico();
    f.nodes[0].type = 'n8n-nodes-base.code';
    expect(() => aplicarDatosDelTenant(f, DATOS)).toThrow(/no es un nodo Set/);
  });
});

describe('6. el armado por manifiesto', () => {
  /** Una raíz `Flujos/` temporal con un flujo sintético y su manifiesto. */
  const raizDeFlujos = (manifiesto: Record<string, unknown>): string => {
    const dir = tmp();
    mkdirSync(join(dir, 'manifiestos'), { recursive: true });
    writeFileSync(join(dir, 'sintetico.json'), JSON.stringify(flujoSintetico(), null, 2) + '\n');
    writeFileSync(join(dir, 'manifiestos', 'sintetico.json'), JSON.stringify({ flujo: 'sintetico.json', conservanMarcadores: { 'Config base': 'REEMPLAZAR_' }, codigo: {}, prompts: {}, ...manifiesto }, null, 2) + '\n');
    return dir;
  };

  it('sin `datosDelTenant` el armado no toca nada (identidad byte a byte)', () => {
    const dir = raizDeFlujos({});
    const r = ensamblarEnMemoria('sintetico.json', dir, tmp());
    expect(r.datosDelTenant).toBe(false);
    expect(r.texto).toBe(r.original);
    expect(aplicarDatosDelManifiesto(flujoSintetico(), { flujo: 'x.json' })).toBe(false);
  });
  it('con `tenant` y `datosDelTenant`: `ensamblar` escribe las claves, y después `verificar` da idéntico', () => {
    const dir = raizDeFlujos({ tenant: 'ejemplo', datosDelTenant: CLAVES });
    const datos = conDatos('ejemplo', DATOS);
    expect(verificarFlujo('sintetico.json', dir, datos).estado).toBe('difiere');
    expect(verificarFlujo('sintetico.json', dir, datos).diferencias).toEqual(['datosDelTenant']);
    expect(ensamblarFlujo('sintetico.json', dir, datos)).toBe(true);
    expect(verificarFlujo('sintetico.json', dir, datos).estado).toBe('identico');
    expect(ensamblarFlujo('sintetico.json', dir, datos)).toBe(false);
    const a = asignaciones(JSON.parse(readFileSync(join(dir, 'sintetico.json'), 'utf8')));
    expect(a.find((x) => x.name === 'saludo')!.value).toBe(DATOS.saludo);
    expect(a.find((x) => x.name === 'numeroDueno')!.value).toBe('REEMPLAZAR_NUMERO_DUENO');
  });
  it('NIEGA: un dato cambiado en el archivo y no en el JSON hace fallar `verificar`', () => {
    const dir = raizDeFlujos({ tenant: 'ejemplo', datosDelTenant: CLAVES });
    ensamblarFlujo('sintetico.json', dir, conDatos('ejemplo', DATOS));
    expect(verificarFlujo('sintetico.json', dir, conDatos('ejemplo', { ...DATOS, saludo: 'Otro saludo' })).estado).toBe('difiere');
  });
  it('NIEGA: `datosDelTenant` sin `tenant`, sin archivo, con un dato faltante o con un teléfono: el armado falla y no escribe', () => {
    const antes = (dir: string) => readFileSync(join(dir, 'sintetico.json'), 'utf8');
    const sinTenant = raizDeFlujos({ datosDelTenant: ['saludo'] });
    const original = antes(sinTenant);
    expect(() => ensamblarFlujo('sintetico.json', sinTenant, tmp())).toThrow(/le falta `tenant`/);
    const dir = raizDeFlujos({ tenant: 'ejemplo', datosDelTenant: ['saludo', 'menu'] });
    expect(() => ensamblarFlujo('sintetico.json', dir, tmp())).toThrow(/faltan los datos del tenant/);
    expect(() => ensamblarFlujo('sintetico.json', dir, conDatos('ejemplo', { saludo: 'Hola' }))).toThrow(/falta la clave declarada «menu»/);
    expect(() => ensamblarFlujo('sintetico.json', dir, conDatos('ejemplo', { saludo: 'Hola', menu: { texto: 'Recepción 70000001' } }))).toThrow(/teléfono o un identificador/);
    expect(() => ensamblarFlujo('sintetico.json', dir, conDatos('ejemplo', { saludo: 'Hola', menu: {}, rotuloDemo: 'x' }))).toThrow(/no declara/);
    expect(antes(sinTenant)).toBe(original);
    expect(antes(dir)).toBe(original);
  });
  it('NIEGA: declarar un rótulo del cobro simulado como dato del tenant', () => {
    const dir = raizDeFlujos({ tenant: 'ejemplo', datosDelTenant: ['captionQr'] });
    expect(() => ensamblarFlujo('sintetico.json', dir, conDatos('ejemplo', { captionQr: 'Pago real' }))).toThrow(/es reservada/);
  });
  // Señales internas del flujo (revisión del #1182): con `avisarDueno: true` como dato, un «Hola» mandaría un aviso al negocio.
  const SENALES_INTERNAS: [string, unknown][] = [
    ['avisarDueno', true],
    ['textoAvisoTransferencia', 'Aviso de prueba'],
    ['avisoPlantilla', 'plantilla_de_prueba'],
    ['porCodigo', true],
    ['mensajeCodigo', 'Texto por código'],
  ];
  for (const [clave, valor] of SENALES_INTERNAS) {
    it(`NIEGA: un archivo de datos con la señal interna «${clave}» hace fallar el armado y no escribe`, () => {
      expect(CLAVES_RESERVADAS).toContain(clave);
      // Declarada en el manifiesto: reservada.
      const declarada = raizDeFlujos({ tenant: 'ejemplo', datosDelTenant: ['saludo', clave] });
      const original = readFileSync(join(declarada, 'sintetico.json'), 'utf8');
      expect(() => ensamblarFlujo('sintetico.json', declarada, conDatos('ejemplo', { saludo: 'Hola', [clave]: valor }))).toThrow(/es reservada/);
      expect(readFileSync(join(declarada, 'sintetico.json'), 'utf8')).toBe(original);
      // Sin declarar, colada en el archivo: tampoco entra.
      const sinDeclarar = raizDeFlujos({ tenant: 'ejemplo', datosDelTenant: ['saludo'] });
      expect(() => ensamblarFlujo('sintetico.json', sinDeclarar, conDatos('ejemplo', { saludo: 'Hola', [clave]: valor }))).toThrow(/no declara/);
      // Y el escritor directo tampoco la acepta.
      expect(() => aplicarDatosDelTenant(flujoSintetico(), { [clave]: valor })).toThrow(/es reservada/);
    });
  }
});

describe('7. el repositorio: nadie lo declara todavía, así que ningún armado cambia', () => {
  const FLUJOS = [...listarFlujos(), ...listarFlujosConManifiestoEnSubcarpetas()];
  it('un manifiesto declara `tenant` y `datosDelTenant` juntos o ninguno; los demos no los declaran', () => {
    const aMedias = FLUJOS.filter((f) => { const m = leerManifiesto(f); return m !== null && (m.datosDelTenant === undefined) !== (m.tenant === undefined); });
    expect(aMedias).toEqual([]);
    for (const f of ['clientes/demo-a/demo-a-agendamiento.json', 'clientes/demo-b/demo-b-venta-cobro.json']) {
      expect(leerManifiesto(f)!.datosDelTenant, f).toBeUndefined();
    }
  });
  it('todos los flujos con manifiesto siguen idénticos a sus módulos (el Demo B incluido)', () => {
    const conManifiesto = FLUJOS.filter((f) => leerManifiesto(f) !== null);
    expect(conManifiesto).toContain('clientes/demo-b/demo-b-venta-cobro.json');
    for (const f of conManifiesto) expect(verificarFlujo(f).estado, f).toBe('identico');
  });
});
