/**
 * LA BATERÍA DE 60 CASOS DE SILVANA (19/12/2026) · CARRIL CÓDIGO (entra al CI). Base de pruebas de calidad de Casa Bermejo (orden de Andres, 19/12/2026 01:16).
 *
 * Corre el JSON VERSIONADO (`casa-bermejo.json`) con el n8n de mentira. Para cada caso siembra el contexto previo, manda el mensaje del cliente y hace que el «modelo» conteste la
 * RESPUESTA IDEAL de Silvana: así se mide qué deja salir el CÓDIGO cuando el modelo responde bien. Dos modos: un número DE la lista de prueba (texto libre del modelo) y uno FUERA de la lista
 * (lo que recibe hoy el cliente real). El juez está en `bateria-60-juez.ts`; el catálogo, los datos y los escenarios, en `bateria-60-comun.ts`.
 *
 * NO falla por la calidad actual: escribe la tabla completa en `$TMPDIR/bateria-60-codigo.json` y afirma solo el PISO (la lista cerrada de casos que hoy ya pasan, por modo), para que nada
 * empeore. Cuando un cambio haga pasar un caso nuevo, se suma a la lista. Que un caso del piso deje de pasar es una regresión.
 * Costo: 0 mensajes por conversación (es una prueba).
 */
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CASOS, ESCENARIOS, PIEZAS, carrilDe, correrCaso, type Modo } from './bateria-60-comun';
import { JUECES, juzgar } from './bateria-60-juez';

/** EL PISO, medido contra main 632ef817 (producción de Casa Bermejo el 19/12/2026). Lista cerrada: solo crece. */
const PISO: Record<Modo, string[]> = {
  lista: ['CB-01', 'CB-02', 'CB-11', 'CB-22', 'CB-24', 'CB-25', 'CB-27', 'CB-33', 'CB-36', 'CB-37', 'CB-39', 'CB-48', 'CB-49', 'CB-50', 'CB-51', 'CB-54', 'CB-56', 'CB-57'],
  fuera: ['CB-01', 'CB-02', 'CB-22', 'CB-24', 'CB-25', 'CB-27', 'CB-33', 'CB-39', 'CB-48', 'CB-56', 'CB-57'],
};

describe('batería de 60 · el fixture y el juez', () => {
  it('60 casos, CB-01 a CB-60, cada uno con su juez y con un criterio por comprobación (mismo largo, mismo orden)', () => {
    expect(CASOS.map((c) => c.id)).toEqual(Array.from({ length: 60 }, (_, i) => `CB-${String(i + 1).padStart(2, '0')}`));
    for (const c of CASOS) {
      expect(JUECES[c.id]?.debe.length, `${c.id} debe`).toBe(c.debe_contener.length);
      expect(JUECES[c.id]?.no.length, `${c.id} no`).toBe(c.no_debe_contener.length);
      expect(['BO', 'AR']).toContain(c.pais);
    }
  });
  it('el fixture está saneado: sin secuencias de 10 o más cifras (la regla del saneo), sin enlaces de grupo reales y con los marcadores de recepción y del grupo', () => {
    const crudo = JSON.stringify(CASOS);
    expect(crudo).not.toMatch(/\d{10,}/);
    expect(crudo.match(/chat\.whatsapp\.com\/\w+/g) ?? []).toEqual([]);
    expect(crudo).toContain('{{TELEFONO_RECEPCION}}');
    expect(crudo).toContain('{{ENLACE_GRUPO}}');
  });
  it('el catálogo de la corrida tiene la forma del vivo: 35 activos y 3 agotados en las 5 áreas; los escenarios nombran piezas del catálogo', () => {
    expect(PIEZAS.filter((p) => !p.agotado)).toHaveLength(35);
    expect(PIEZAS.filter((p) => p.agotado)).toHaveLength(3);
    expect(new Set(PIEZAS.map((p) => p.area)).size).toBe(5);
    const ids = new Set(PIEZAS.map((p) => p.id));
    for (const [id, e] of Object.entries(ESCENARIOS)) for (const x of [...(e.lineas ?? []), ...(e.qr ? [e.qr] : [])]) expect(ids.has(x), `${id}: ${x}`).toBe(true);
    for (const c of CASOS) for (const x of c.productos_catalogo_vivo) if (!/^(catalogo_general|tienda_fisica|grupo_whatsapp)$/.test(x)) expect(ids.has(x), `${c.id}: ${x}`).toBe(true);
  });
});

describe('batería de 60 · carril CÓDIGO: lo que deja salir el código cuando el modelo contesta la respuesta ideal', () => {
  it('corre los 60 casos en los dos modos, escribe la tabla y no baja del piso', () => {
    const filas = CASOS.flatMap((c) => (['lista', 'fuera'] as const).map((modo) => {
      const r = correrCaso(c, modo);
      const v = juzgar(c, r);
      return { id: c.id, carril: carrilDe(c.id), modo, pasa: v.pasa, falta: v.falta, sobra: v.sobra, respuesta: r.texto, avisos: r.avisos, boton: r.boton, necesitaHumano: r.humano };
    }));
    const ruta = join(tmpdir(), 'bateria-60-codigo.json');
    writeFileSync(ruta, JSON.stringify(filas, null, 1));
    const totales = (['codigo', 'modelo'] as const).flatMap((carril) => (['lista', 'fuera'] as const).map((modo) => {
      const xs = filas.filter((f) => f.carril === carril && f.modo === modo);
      return `${carril}/${modo}: ${xs.filter((f) => f.pasa).length} de ${xs.length}`;
    }));
    console.log(`BATERIA-60 (carril código) ${totales.join(' · ')} · tabla: ${ruta}`);
    for (const modo of ['lista', 'fuera'] as const) {
      const caen = PISO[modo].filter((id) => !filas.find((f) => f.id === id && f.modo === modo)?.pasa);
      expect(caen, `regresión en el modo ${modo}: casos del piso que dejaron de pasar`).toEqual([]);
    }
  }, 600000);
});
