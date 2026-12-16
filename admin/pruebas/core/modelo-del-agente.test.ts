/**
 * EL MODELO DE UN FLUJO CON AGENTE DE N8N (CEAMI, 15/12/2026): `injertarModeloDelAgente` de `Flujos/src/core/modelo/`.
 * Con `claude-*`, el sub-nodo `lmChatGoogleGemini` de un AI Agent pasa a `lmChatAnthropic` (mismo id, nombre, posición, conexión; credencial anthropicApi; SIN temperatura).
 * Con `gemini-*`, el flujo queda byte a byte igual. Los nodos `googleGemini` de audio o imagen no se tocan.
 * Los parámetros del nodo salen del paquete @n8n/n8n-nodes-langchain@2.36.5 (typeVersion 1.5, `model` resourceLocator).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CREDENCIAL_ANTHROPIC, TIPO_LM_ANTHROPIC, TIPO_LM_GEMINI, injertarModeloDelAgente } from '../../../Flujos/src/core/modelo/modelo.mjs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const clonar = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const flujoDePrueba = (): J => ({
  name: 'prueba',
  nodes: [
    { id: 'agente', name: 'AI Agent', type: '@n8n/n8n-nodes-langchain.agent', typeVersion: 1.7, position: [0, 0], parameters: {} },
    { id: 'modelo', name: 'Modelo del agente', type: TIPO_LM_GEMINI, typeVersion: 1, position: [10, 20], credentials: { googlePalmApi: { id: '', name: '' } },
      parameters: { modelName: 'models/gemini-3.5-flash-lite', options: { temperature: 0.3, maxOutputTokens: 2048 } }, retryOnFail: true, maxTries: 3, waitBetweenTries: 3000 },
    { id: 'suelto', name: 'Gemini suelto', type: TIPO_LM_GEMINI, typeVersion: 1, position: [30, 40], parameters: { modelName: 'models/gemini-3.5-flash-lite', options: { temperature: 0.1 } } },
    { id: 'audio', name: 'Transcribir audio', type: '@n8n/n8n-nodes-langchain.googleGemini', typeVersion: 1.2, position: [50, 60], parameters: { resource: 'audio', operation: 'transcribe' } },
  ],
  connections: { 'Modelo del agente': { ai_languageModel: [[{ node: 'AI Agent', type: 'ai_languageModel', index: 0 }]] } },
});

describe('modelo del agente: claude-*', () => {
  it('reemplaza el sub-nodo Gemini del agente por lmChatAnthropic, con credencial y sin temperatura', () => {
    const f = flujoDePrueba();
    expect(injertarModeloDelAgente(f, 'claude-haiku-5-5')).toBe(1);
    const n = f.nodes[1];
    expect(n.type).toBe(TIPO_LM_ANTHROPIC);
    expect(n.typeVersion).toBe(1.5);
    expect([n.id, n.name, n.position]).toEqual(['modelo', 'Modelo del agente', [10, 20]]);
    expect(n.credentials).toEqual({ anthropicApi: { id: '', name: CREDENCIAL_ANTHROPIC } });
    expect(n.parameters.model).toEqual({ __rl: true, mode: 'id', value: 'claude-haiku-5-5' });
    expect(n.parameters.options).toEqual({ maxTokensToSample: 2048 });
    expect(JSON.stringify(n)).not.toMatch(/temperature|topP|topK|googlePalmApi|gemini/i);
    expect([n.retryOnFail, n.maxTries, n.waitBetweenTries]).toEqual([true, 3, 3000]);
    expect(f.connections['Modelo del agente']).toEqual({ ai_languageModel: [[{ node: 'AI Agent', type: 'ai_languageModel', index: 0 }]] });
  });

  it('NO toca nodos fuera de un agente: el Gemini suelto y el de audio quedan igual', () => {
    const f = flujoDePrueba();
    const antes = clonar(f);
    injertarModeloDelAgente(f, 'claude-haiku-5-5');
    expect(f.nodes[2]).toEqual(antes.nodes[2]);
    expect(f.nodes[3]).toEqual(antes.nodes[3]);
    expect(f.nodes[0]).toEqual(antes.nodes[0]);
    expect(f.nodes.length).toBe(4);
  });

  it('rechaza un id que no es de Claude ni de Gemini', () => {
    expect(() => injertarModeloDelAgente(flujoDePrueba(), 'gpt-5')).toThrow(/no es un id de modelo/);
  });
});

describe('modelo del agente: gemini-* o sin modelo', () => {
  it.each(['gemini-3.5-flash-lite', undefined, null])('el flujo queda byte a byte igual con %s', (m) => {
    const f = flujoDePrueba();
    const antes = JSON.stringify(f);
    expect(injertarModeloDelAgente(f, m as string)).toBe(0);
    expect(JSON.stringify(f)).toBe(antes);
  });
});

describe('CEAMI (demostración) con Claude Haiku 5.5', () => {
  const ceami = JSON.parse(readFileSync(join(RAIZ, 'Flujos/clientes/ceami-demo/ceami-demo.json'), 'utf8')) as J;
  const man = JSON.parse(readFileSync(join(RAIZ, 'Flujos/manifiestos/clientes/ceami-demo/ceami-demo.json'), 'utf8')) as J;
  it('el manifiesto declara el modelo y el JSON lo trae en el sub-nodo del agente', () => {
    expect(man.modelo).toBe('claude-haiku-5-5');
    const lm = ceami.nodes.filter((n: J) => String(n.type).includes('lmChat'));
    expect(lm.map((n: J) => n.type)).toEqual([TIPO_LM_ANTHROPIC]);
    expect(lm[0].credentials).toEqual({ anthropicApi: { id: '', name: CREDENCIAL_ANTHROPIC } });
    expect(lm[0].parameters.model.value).toBe('claude-haiku-5-5');
    expect(JSON.stringify(lm[0])).not.toMatch(/temperature/i);
    const alAgente = ceami.connections[lm[0].name].ai_languageModel[0][0].node;
    expect(ceami.nodes.find((n: J) => n.name === alAgente).type).toBe('@n8n/n8n-nodes-langchain.agent');
  });
  it('los nodos googleGemini de audio o imagen siguen con Gemini', () => {
    const g = ceami.nodes.filter((n: J) => n.type === '@n8n/n8n-nodes-langchain.googleGemini');
    expect(g.length).toBeGreaterThan(0);
    for (const n of g) expect(JSON.stringify(n)).toMatch(/gemini/i);
  });
});
