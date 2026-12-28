/** CRM externo: lo que se arma desde los seis mapas versionados y todos los tipos de evento entra en el esquema del receptor. Datos inventados. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  configDePlanilla, cuerpoSincronizado, filaParaElCrm, validarPlanilla, type ConfigPlanilla, type FilaLista,
} from '../../../functions/src/modulos/crm-externo/planilla.ts';
import { cuerpoDelEvento } from '../../../functions/src/modulos/crm-externo/contrato.ts';
import { eventosCrmDelTurno, type EntradaCrmDelTurno } from '../../../functions/src/modulos/crm-externo/alTurno.ts';
import { erroresDelReceptor } from './esquema-receptor.ts';

const DATOS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'scripts', 'datos');
const leerDatos = (f: string) => JSON.parse(readFileSync(join(DATOS, f), 'utf8')) as Record<string, any>;
const configDe = (f: string): ConfigPlanilla => {
  const c = configDePlanilla(leerDatos(f), 'Leads_CRM');
  if (!c.ok) throw new Error(c.motivo);
  return c.config;
};

/** Los `field_key` acordados para el alta de cada comercio en el CRM (27/12/2026). */
const BASE_CLAVES = ['origen', 'calificacion', 'responsable', 'estado', 'proxima_accion', 'valor', 'id'];
const AGENDA = ['clasificacion', 'que_pidio', 'dia_preferido', 'horario_preferido', 'derivacion', 'ventana24h'];
const SEIS: Array<[string, string[]]> = [
  // `extra_notas_del_equipo` no está acordada: el mapa de NovuChat declara esa columna y el CRM la guarda sin rótulo.
  ['chat-novuchat/novuchat.json', [...BASE_CLAVES, 'interes', 'campana_fecha_envio', 'campana_resultado',
    'campana_fecha_respuesta', 'campana_nombre', 'extra_notas_del_equipo']],
  ['shady-curi/shady-curi.json', [...BASE_CLAVES, 'clasificacion', 'dia_preferido', 'horario_preferido', 'derivacion',
    'ventana24h', 'interes', 'etapa_inicial']],
  ['venta-minima/qtaco-3727.json', [...BASE_CLAVES, ...AGENDA]],
  ['walisuma/walisuma.json', [...BASE_CLAVES, ...AGENDA]],
  ['casa-bermejo/casa-bermejo.json', [...BASE_CLAVES, ...AGENDA]],
  ['bellido/crm.json', [...BASE_CLAVES, ...AGENDA, 'servicio_elegido', 'agendo', 'fecha_cita']],
];

const NADA = { moneda: '', excluidos: new Set<string>(), enRiesgo: new Set<string>(), noContactar: new Set<string>() };
const BASE = { id: 'LEAD-1001', telefono: '59100000011' };
const lista = (c: ConfigPlanilla, valores: Record<string, unknown>, o = NADA) =>
  filaParaElCrm('comercio-a', c, Object.fromEntries(Object.entries(valores).map(([k, v]) => [c.columnas[k]!.letra, v])), o);
const campos = (f: FilaLista) => f.row['fields'] as Record<string, string>;
/** Todas las columnas con algo plausible y largo. */
const llena = (c: ConfigPlanilla, extra: Record<string, unknown> = {}) => ({
  ...Object.fromEntries(Object.keys(c.columnas).map((k) => [k, `v-${k}`])),
  ...BASE, fecha: '2026-12-26 10:30', origen: 'Chatbot WhatsApp IA', nombre: '😀'.repeat(200), resumen: '😀'.repeat(2000),
  ...('empresa' in c.columnas ? { empresa: '😀'.repeat(200) } : {}),
  ...('ultimaInteraccion' in c.columnas ? { ultimaInteraccion: '26/12/2026 11:00' } : {}),
  ...extra,
});

describe.each(SEIS)('mapa %s', (archivo, acordadas) => {
  const config = configDe(archivo);

  it('el receptor acepta el evento, con y sin moneda', () => {
    for (const moneda of ['', 'Bs', 'BOB', 'USD', '$us', 'ARS']) {
      const f = lista(config, llena(config, 'valor' in config.columnas ? { valor: 150 } : {}), { ...NADA, moneda }) as FilaLista;
      expect(erroresDelReceptor(cuerpoSincronizado('comercio-a', f, 1, 0)), moneda).toEqual([]);
    }
  });

  it('las claves son las acordadas, sin choques; las de reserva por fecha ilegible son `fecha` y `ultima_interaccion`', () => {
    const f = lista(config, llena(config, 'valor' in config.columnas ? { valor: 'unos 200' } : {})) as FilaLista;
    const claves = Object.keys(campos(f));
    expect(claves.filter((k) => !/^[a-z][a-z0-9_]*$/.test(k) || !acordadas.includes(k))).toEqual([]);
    // Ninguna columna se pierde por un choque de claves.
    const aparte = ['telefono', 'nombre', 'empresa', 'resumen', 'fecha', 'ultimaInteraccion', config.campoDeEtapa ?? 'etapaInicial'];
    expect(claves).toHaveLength(Object.keys(config.columnas).filter((k) => !aparte.includes(k)).length);
    const ilegible = lista(config, llena(config, {
      fecha: 'ayer', ...('ultimaInteraccion' in config.columnas ? { ultimaInteraccion: 'hoy' } : {}),
    })) as FilaLista;
    expect(campos(ilegible)['fecha']).toBe('ayer');
    if ('ultimaInteraccion' in config.columnas) expect(campos(ilegible)['ultima_interaccion']).toBe('hoy');
    expect(erroresDelReceptor(cuerpoSincronizado('comercio-a', ilegible, 1, 0))).toEqual([]);
  });
});

describe('los demás tipos de evento', () => {
  const turno: EntradaCrmDelTurno = {
    tenantId: 'comercio-a', ficha: { modulos: ['crm-externo'] }, rama: 'contado', telefono: '59100000011',
    direccion: 'entrante', ahoraMs: Date.UTC(2026, 11, 27), idMeta: 'wamid.x', nombreContacto: '😀'.repeat(200),
    origenVentana: 'anuncio', adId: '120', conversacionNueva: true, conversacionDesdeMs: Date.UTC(2026, 11, 27),
    aviso: 'operador', resultadoDeCampana: null,
  };

  it('contacto visto, no contactar, permiso, baja y pasar con recepción', () => {
    const eventos = [
      ...eventosCrmDelTurno({ ...turno, evento: 'no_contactar' }),
      ...eventosCrmDelTurno({ ...turno, evento: 'campana_respuesta', respuestaCampana: 'si', resultadoDeCampana: 'respuesta' }),
      ...eventosCrmDelTurno({ ...turno, evento: 'campana_respuesta', respuestaCampana: 'no', resultadoDeCampana: 'baja' }),
    ];
    expect(new Set(eventos.map((e) => e.tipo))).toEqual(new Set(['contact.seen', 'consent.updated', 'handoff.requested']));
    expect(eventos.map((e) => e.optInMarketing)).toEqual(expect.arrayContaining([true, false]));
    for (const e of eventos) expect(erroresDelReceptor(cuerpoDelEvento(e, e.eventId)), e.tipo).toEqual([]);
  });
});

describe('origen de la fila', () => {
  const c = configDe('bellido/crm.json');
  it.each([
    ['Chatbot WhatsApp IA', 'whatsapp'], ['WhatsApp Directo', 'whatsapp'], ['Campaña Meta Ads', 'meta_ad'], ['Meta Ads', 'meta_ad'],
    ['Anuncio de Meta', 'meta_ad'], ['Campaña retomar', undefined], ['Recomendación de una amiga', undefined],
  ])('%s', (origen, esperado) => {
    const f = lista(c, { ...BASE, origen }) as FilaLista;
    expect(f.contact['source']).toBe(esperado);
    expect(campos(f)['origen']).toBe(origen);
    expect(erroresDelReceptor(cuerpoSincronizado('comercio-a', f, 1, 0))).toEqual([]);
  });
});

describe('moneda', () => {
  const c = configDe('bellido/crm.json');
  it.each([['Bs', 'BOB'], ['BOB', 'BOB'], ['$us', 'USD'], ['USD', 'USD']])('%s viaja como %s', (moneda, currency) => {
    expect((lista(c, { ...BASE, valor: 150 }, { ...NADA, moneda }) as FilaLista).row).toMatchObject({ amount: 150, currency });
  });
  it('una moneda que el CRM no admite va como texto, nunca como monto', () => {
    const f = lista(c, { ...BASE, valor: 1500 }, { ...NADA, moneda: 'ARS' }) as FilaLista;
    expect(f.row['amount']).toBeUndefined();
    expect(f.row['currency']).toBeUndefined();
    expect(campos(f)['valor']).toBe('1500 ARS');
  });
});

describe('etapa vigente en otra columna', () => {
  const shady = configDe('shady-curi/shady-curi.json');
  const fila = { ...BASE, etapaInicial: '01_NUEVO_CONTACTO', quePidio: '04_INTERES_VISITA' };

  it('row.stage sale de la columna declarada; la de ingreso va en fields y la vigente no se repite', () => {
    expect(shady.campoDeEtapa).toBe('quePidio');
    const f = lista(shady, fila) as FilaLista;
    expect(f.row['stage']).toBe('04_INTERES_VISITA');
    expect(campos(f)['etapa_inicial']).toBe('01_NUEVO_CONTACTO');
    expect(campos(f)['que_pidio']).toBeUndefined();
  });

  it('con la vigente vacía no se manda etapa (nunca la de ingreso)', () => {
    expect((lista(shady, { ...fila, quePidio: '' }) as FilaLista).row['stage']).toBeUndefined();
  });

  it('la marca de riesgo se detecta en las dos columnas', () => {
    for (const campo of ['etapaInicial', 'quePidio']) {
      expect(lista(shady, { ...fila, [campo]: 'En riesgo' }), campo).toMatchObject({ omitida: 'riesgo' });
    }
  });

  it('NIEGA: una declaración que no nombra una columna del mapa', () => {
    for (const malo of ['noExiste', 'toString', 'telefono', '', 7, null]) {
      expect(validarPlanilla({ ...shady, campoDeEtapa: malo }), String(malo)).toBeNull();
    }
    const datos = leerDatos('shady-curi/shady-curi.json');
    for (const crmExterno of [{ campoDeEtapa: 'noExiste' }, { campoEtapa: 'quePidio' }, 'quePidio']) {
      expect(configDePlanilla({ ...datos, crmExterno }, 'Leads_CRM'), JSON.stringify(crmExterno)).toMatchObject({ ok: false });
    }
  });

  it('NIEGA: dos columnas que darían la misma clave en el CRM', () => {
    expect(validarPlanilla({ ...shady, columnas: { ...shady.columnas, que_pidio: { letra: 'Z', titulo: 'x' } } })).toBeNull();
  });
});
