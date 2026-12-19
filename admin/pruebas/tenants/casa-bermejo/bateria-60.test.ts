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
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CASOS, ESCENARIOS, PIEZAS, TIENDA, carrilDe, correrCaso, llenar, resultadoDeTexto, totalDe, type Modo } from './bateria-60-comun';
import { salidaDe } from './bateria-60-traza';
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

describe('batería de 60 · el juez con formas equivalentes (revisión de la Principal sobre la corrida de Haiku real)', () => {
  // El juez acepta formas equivalentes («no contamos con» = «no tenemos», «la mano de obra no está incluida» = «no incluye la mano de obra»…), sin aflojar lo prohibido ni los montos.
  it('la respuesta ideal de Silvana pasa su propio juez en 58 de 60; las dos que no, miden la ficha (datos tomados), que un texto solo no trae', () => {
    const noPasan = CASOS.filter((c) => {
      const t = llenar(c.respuesta_ideal, totalDe(c));
      return ![resultadoDeTexto(t), resultadoDeTexto(t, { avisos: 1, boton: true, humano: true })].some((r) => juzgar(c, r).pasa);
    }).map((c) => c.id);
    expect(noPasan).toEqual(['CB-34', 'CB-35']);
  });
  const fijos = (JSON.parse(readFileSync(join(__dirname, 'fixtures-bateria-60', 'haiku-real.json'), 'utf8')) as { casos: { id: string; esperado: 'PASA' | 'FALLA'; porque: string; respuesta: string; avisos: number; boton: boolean; necesitaHumano: boolean }[] }).casos;
  it('las respuestas reales de Haiku (corrida sobre 4a9347449) tienen el veredicto revisado a mano: las correctas pasan y las incorrectas siguen fallando', () => {
    expect(fijos.length).toBeGreaterThanOrEqual(11);
    for (const f of fijos) {
      expect(/\d{10,}/.test(f.respuesta) || f.respuesta.includes('chat.whatsapp.com'), `${f.id}: saneo`).toBe(false);
      const c = CASOS.find((x) => x.id === f.id)!;
      const v = juzgar(c, resultadoDeTexto(llenar(f.respuesta), { avisos: f.avisos, boton: f.boton, humano: f.necesitaHumano }));
      expect(v.pasa ? 'PASA' : 'FALLA', `${f.id}: ${f.porque} · ${JSON.stringify(v)}`).toBe(f.esperado);
    }
  });
});

describe('batería de 60 · el catálogo de la corrida respalda la respuesta ideal (que el arnés mida el código, no el fixture)', () => {
  // Revisión de la Principal sobre 4a934744: si una cifra de la respuesta ideal no está en el catálogo de la corrida, el código la tumba por «sin respaldo» y la falla sería del fixture.
  const num = (x: string) => x.replace(/[.,]/g, '');
  const cifras = (t: string) => (t.match(/\d[\d.,]*\d|\d/g) ?? []).map(num);
  it('cada importe (Bs o ARS) de cada respuesta ideal es el precio de una pieza en esa moneda', () => {
    const bob = new Set(PIEZAS.map((p) => String(p.bob))), ars = new Set(PIEZAS.map((p) => String(p.ars)));
    for (const c of CASOS) for (const x of c.respuesta_ideal.matchAll(/\b(Bs|ARS)\s*(\d[\d.]*\d|\d)/g)) expect((x[1] === 'Bs' ? bob : ars).has(num(x[2]!)), `${c.id}: ${x[0]}`).toBe(true);
  });
  it('toda otra cifra (BTU, FG, W, horas, kg, litros, pulgadas, garantía, horario) está en el nombre o la ficha de alguna pieza, o en los datos de la tienda', () => {
    const fuente = new Set([...PIEZAS.flatMap((p) => cifras(`${p.nombre} ${p.desc}`)), ...cifras(`${TIENDA.direccion} ${TIENDA.horario} 6:00 18:00`)]);
    // Las que NO son del catálogo, una por una: la cantidad que se anota (CB-33), la dirección y el código postal del cliente (CB-34), el cuarto del cliente (CB-42) y la medida que NO hay (CB-54).
    const ajenas: Record<string, string[]> = { 'CB-33': ['1'], 'CB-34': ['250', '9100'], 'CB-42': ['4', '16'], 'CB-54': ['58'] };
    for (const c of CASOS) {
      const sinMontos = c.respuesta_ideal.replace(/\b(Bs|ARS)\s*[\d.]+/g, ' ').replace(/\{\{[^}]+\}\}|\[[^\]]+\]/g, ' ');
      const faltan = cifras(sinMontos).filter((n) => !fuente.has(n) && !(ajenas[c.id] ?? []).includes(n));
      expect(faltan, `${c.id}: cifras de la respuesta ideal sin pieza que las respalde`).toEqual([]);
    }
  });
});

describe('batería de 60 · carril CÓDIGO: lo que deja salir el código cuando el modelo contesta la respuesta ideal', () => {
  it('corre los 60 casos en los dos modos, escribe la tabla y no baja del piso', () => {
    const filas = CASOS.flatMap((c) => (['lista', 'fuera'] as const).map((modo) => {
      const r = correrCaso(c, modo);
      const v = juzgar(c, r);
      return { id: c.id, carril: carrilDe(c.id), modo, pasa: v.pasa, falta: v.falta, sobra: v.sobra, respuesta: r.texto, salida: salidaDe(c, modo, r.traza.tel, r.traza.lista, r.traza.turnos, r.traza.pedidoEnCurso), avisos: r.avisos, boton: r.boton, necesitaHumano: r.humano };
    }));
    const ruta = join(tmpdir(), 'bateria-60-codigo.json');
    writeFileSync(ruta, JSON.stringify(filas, null, 1));
    const totales = (['codigo', 'modelo'] as const).flatMap((carril) => (['lista', 'fuera'] as const).map((modo) => {
      const xs = filas.filter((f) => f.carril === carril && f.modo === modo);
      return `${carril}/${modo}: ${xs.filter((f) => f.pasa).length} de ${xs.length}`;
    }));
    console.log(`BATERIA-60 (carril código) ${totales.join(' · ')} · tabla: ${ruta}`);
    // La columna «salida» se apoya en una réplica de `vxTextoLibre`: donde el flujo dejó salir el texto entero, la réplica no puede descartarlo.
    expect(filas.filter((f) => f.salida.includes('RÉPLICA DISCREPA')).map((f) => `${f.id}/${f.modo}: ${f.salida}`)).toEqual([]);
    for (const modo of ['lista', 'fuera'] as const) {
      const caen = PISO[modo].filter((id) => !filas.find((f) => f.id === id && f.modo === modo)?.pasa);
      expect(caen, `regresión en el modo ${modo}: casos del piso que dejaron de pasar`).toEqual([]);
    }
  }, 600000);
});
