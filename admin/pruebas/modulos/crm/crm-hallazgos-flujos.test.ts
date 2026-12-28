/**
 * El CI exige las barreras del miniCRM a CADA flujo versionado que lo use: `hallazgosCrm` (rangos que no llegan a la
 * columna de Diagnóstico ni pasan de la última del bot; retención de ejecuciones en `none`, sin progreso y sin guardar
 * las manuales) tiene que dar vacío. Al sumar un flujo con miniCRM (F1 a F4), se agrega acá.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { hallazgosCrm } from '../../../../Flujos/src/modulos/crm/construir-crm.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const leerJson = (r: string) => JSON.parse(readFileSync(join(RAIZ, r), 'utf8'));

const FLUJOS: { flujo: string; json: string; datos: string }[] = [
  { flujo: 'chat-novuchat', json: 'Flujos/clientes/novuchat/chat-novuchat.novuchat.json', datos: 'admin/scripts/datos/chat-novuchat/novuchat.json' },
  { flujo: 'chat-novuchat (prueba)', json: 'Flujos/clientes/novuchat/chat-novuchat.prueba.json', datos: 'admin/scripts/datos/chat-novuchat/novuchat.json' },
  { flujo: 'captacion-minima', json: 'Flujos/experimental/captacion-minima/captacion-minima.novuchat.json', datos: 'admin/scripts/datos/captacion-minima/novuchat.json' },
  { flujo: 'captacion-minima (prueba)', json: 'Flujos/experimental/captacion-minima/captacion-minima.prueba.json', datos: 'admin/scripts/datos/captacion-minima/novuchat.json' },
  { flujo: 'walisuma', json: 'Flujos/clientes/walisuma/walisuma.json', datos: 'admin/scripts/datos/walisuma/walisuma.json' },
  { flujo: 'walisuma (prueba)', json: 'Flujos/clientes/walisuma/walisuma.prueba.json', datos: 'admin/scripts/datos/walisuma/walisuma.json' },
  { flujo: 'casa-bermejo', json: 'Flujos/clientes/casa-bermejo/casa-bermejo.json', datos: 'admin/scripts/datos/casa-bermejo/casa-bermejo.json' },
  { flujo: 'casa-bermejo (prueba)', json: 'Flujos/clientes/casa-bermejo/casa-bermejo.prueba.json', datos: 'admin/scripts/datos/casa-bermejo/casa-bermejo.json' },
  { flujo: 'agenda-minima (Bellido)', json: 'Flujos/clientes/agenda-minima/agenda-minima.v0.json', datos: 'admin/scripts/datos/bellido/crm.json' },
  { flujo: 'agenda-minima (Bellido, prueba)', json: 'Flujos/clientes/agenda-minima/agenda-minima.prueba.json', datos: 'admin/scripts/datos/bellido/crm.json' },
  { flujo: 'shady-curi', json: 'Flujos/clientes/shady-curi/shady-curi.json', datos: 'admin/scripts/datos/shady-curi/shady-curi.json' },
  { flujo: 'shady-curi (prueba)', json: 'Flujos/clientes/shady-curi/shady-curi.prueba.json', datos: 'admin/scripts/datos/shady-curi/shady-curi.json' },
];

describe('barreras del miniCRM en cada flujo versionado', () => {
  it.each(FLUJOS)('$flujo no tiene hallazgos', ({ json, datos }) => {
    const mapa = leerJson(datos).crm;
    expect(mapa, 'el archivo de datos trae el mapa crm').toBeTruthy();
    expect(hallazgosCrm(leerJson(json), mapa)).toEqual([]);
  });
  it('se NIEGA: un flujo con retención de ejecuciones sí es hallazgo', () => {
    const f = leerJson(FLUJOS[0].json);
    f.settings = { ...f.settings, saveManualExecutions: true };
    expect(hallazgosCrm(f, leerJson(FLUJOS[0].datos).crm).join(' ')).toMatch(/retencion/);
  });
});
