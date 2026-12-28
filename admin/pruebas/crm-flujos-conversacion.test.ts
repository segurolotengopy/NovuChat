/**
 * miniCRM, una fila por conversación (08/11/2026): lo que se exige a los JSON regenerados de los flujos. Sin `git show`: la línea base está escrita aquí
 * (medida contra los 15 JSON de origin/main el 08/11/2026) y no depende de la historia del repositorio (se rompería en un clon superficial).
 * Mensajes por conversación: 0.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { esNodoIndicador } from '../../Flujos/src/core/indicador/indicador-escritura.mjs';
import { NODOS_DEL_MODELO_CLAUDE } from '../../Flujos/src/core/modelo/modelo.mjs';
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
type Nodo = { name: string; type: string; parameters?: { jsCode?: string } };
const cargar = (a: string): { nodes: Nodo[] } => JSON.parse(readFileSync(join(RAIZ, 'Flujos', 'experimental', a), 'utf8')) as { nodes: Nodo[] };

/** [archivo, nodos, nodos que hablan con Meta]: la línea base de origin/main. El cambio NO agrega ni quita ninguno (los nodos suben +2 por el indicador de escritura en los flujos con agente). */
const LINEA_BASE: Array<[string, number, number]> = [
  // Bellido: 73 + 4 de la ráfaga (25/11/2026, +4 nodos autorizados por Andres: «Sí, +4 nodos por flujo») = 77. Los 4 son IF, Wait, HTTP al servidor de NovuChat y Code: ninguno envía a Meta (los emisores siguen en 5).
  ['../clientes/agenda-minima/agenda-minima.prueba.json', 77, 5], ['../clientes/agenda-minima/agenda-minima.v0.json', 77, 5],
  ['captacion-minima/captacion-minima.novuchat.json', 52, 5], ['captacion-minima/captacion-minima.prueba.json', 52, 5],
  // Chat NovuChat: 78 + 2 de la ficha del anuncio (25/12/2026): un IF y un GET al relé, que no envían a Meta (los emisores siguen en 5).
  ['../clientes/novuchat/chat-novuchat.novuchat.json', 80, 5], ['../clientes/novuchat/chat-novuchat.prueba.json', 80, 5],
  // Los 8 JSON de Rubén y sus subcuentas (rroca-*) salieron el 29/11/2026 con el cliente (dado de baja el 23/11): de 15 a 7.
  ['../clientes/venta-minima/venta-minima.qtaco-3727.json', 86, 7],
];
const HOST_META = new RegExp(['graph', 'facebook', 'com'].join('\\.'));
// La rama del guardado de la imagen SALIENTE (16/11/2026) hace GET de una imagen ya enviada y la sube a `guardarMedio`: ningún nodo suyo manda un mensaje (+3 o +4 nodos en estos flujos, +0 emisores).
const RAMA_SALIENTE = ['Preparar guardado (saliente)', '¿Por enlace? (guardado saliente)', 'Descargar enlace (guardado saliente)', 'Pedir imagen a Meta (guardado saliente)', 'Descargar imagen de Meta (guardado saliente)', 'Guardar imagen enviada'];
// El indicador de escritura (21/11/2026; `status: read` + `typing_indicator`, pieza común del núcleo) tampoco manda mensajes: +2 nodos, +0 emisores. `esNodoIndicador` mira nombre Y forma.
const hablaConMeta = (n: Nodo): boolean => (!RAMA_SALIENTE.includes(n.name) && !esNodoIndicador(n) && HOST_META.test(JSON.stringify(n.parameters ?? {}))) || n.type.endsWith('whatsApp');

describe('una fila por conversación: sin mensajes de Meta nuevos en los JSON regenerados que siguen vivos', () => {
  it('hay 7 JSON en la línea base (eran 15; 8 eran de los rroca-*)', () => expect(LINEA_BASE).toHaveLength(7));
  it.each(LINEA_BASE)('%s: mismo conteo de nodos y de nodos que envían a Meta', (archivo, nodos, meta) => {
    const f = cargar(archivo);
    // (la cadena de Anthropic del modelo, +4 nodos cuando el dato `modelo` es de Claude, es del core y no envía nada a Meta: no cuenta en la línea base)
    expect(f.nodes.filter((n) => !NODOS_DEL_MODELO_CLAUDE.includes(n.name)).length).toBe(nodos);
    expect(f.nodes.filter(hablaConMeta).length).toBe(meta);
  });
});

describe('una fila por conversación: la declaración de la fila mínima y el contrato en cada flujo con miniCRM', () => {
  const CON_MINICRM = ['../clientes/agenda-minima/agenda-minima.v0.json', 'captacion-minima/captacion-minima.novuchat.json', '../clientes/novuchat/chat-novuchat.novuchat.json',
    '../clientes/venta-minima/venta-minima.qtaco-3727.json'];
  it.each(CON_MINICRM)('%s: el nodo «Prospecto para la planilla» lee el contrato nuevo y declara la fila mínima', (archivo) => {
    const codigo = cargar(archivo).nodes.find((n) => n.name === 'Prospecto para la planilla')?.parameters?.jsCode ?? '';
    expect(codigo).toContain('minima: true');
    expect(codigo).toContain('conversacionDesde');
    expect(codigo).toContain('conversacionNueva');
    expect(codigo).not.toContain('ventanaVenceEn');
  });
});
