/**
 * El nodo del modelo declara su credencial (30/11/2026). Al crear el flujo de CEAMI con `publicar-flujo.sh --crear --activar`, n8n lo creó pero
 * rechazó activarlo: «Node "Google Gemini Chat Model": Missing required credential: googlePalmApi». `--crear` resuelve las credenciales por TIPO
 * solo para los nodos que declaran el bloque (con id vacío); el nodo del modelo no lo declaraba. En el Demo B y en CEAMI (generado desde su lienzo)
 * todo nodo `lmChatGoogleGemini` declara `googlePalmApi` con id y nombre vacíos. Se prueba negando: sin el bloque, la prueba falla.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
type Nodo = { name: string; type: string; credentials?: Record<string, { id?: string; name?: string }> };
const TIPO = '@n8n/n8n-nodes-langchain.lmChatGoogleGemini';

const modelos = (nodos: Nodo[]) => nodos.filter((n) => n.type === TIPO);
const declara = (n: Nodo) => {
  const c = n.credentials?.['googlePalmApi'];
  return !!c && c.id === '' && c.name === '';
};

describe('los nodos del modelo Gemini declaran googlePalmApi con id vacío', () => {
  // CEAMI pasó a Claude Haiku 5.5 el 15/12/2026 (clave `modelo` del manifiesto): su sub-nodo declara anthropicApi con id vacío (ver `modelo-del-agente.test.ts`).
  for (const ruta of ['Flujos/clientes/demo-b/demo-b-venta-cobro.json']) {
    it(ruta, () => {
      const nodos = (JSON.parse(readFileSync(join(RAIZ, ruta), 'utf8')) as { nodes: Nodo[] }).nodes;
      const m = modelos(nodos);
      expect(m.length).toBeGreaterThan(0);
      for (const n of m) expect(declara(n), n.name).toBe(true);
    });
  }

  it('contraprueba: un nodo del modelo sin el bloque, o con un id, NO pasa', () => {
    expect(declara({ name: 'M', type: TIPO })).toBe(false);
    expect(declara({ name: 'M', type: TIPO, credentials: { googlePalmApi: { id: 'X', name: '' } } })).toBe(false);
    expect(declara({ name: 'M', type: TIPO, credentials: { googlePalmApi: { id: '', name: '' } } })).toBe(true);
  });
});
