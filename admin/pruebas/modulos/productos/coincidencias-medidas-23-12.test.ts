/**
 * Una cifra de PESO o de DISTANCIA no nombra un modelo (auditoría de la comercial, 23/12/2026, punto 6b: «50 kilos» traía el televisor de 50). Datos neutros. Mensajes por conversación: 0.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type Fn = (...a: unknown[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const K = cargarFuente<{ czCrear: Fn }>(['Flujos/src/core/texto/frase.js', 'Flujos/src/modulos/productos/palabra-tolerante.js', 'Flujos/src/modulos/productos/coincidencias.js'], ['czCrear']);
const norm = (t: unknown): string => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const cz = K.czCrear({ norm, frase: () => '', monto: () => '' }) as Record<string, Fn>;
const P = (id: string, nombre: string, area: string): Record<string, unknown> => ({ id, nombre, area, moneda: 'BOB', precioCentavos: 100000 });
const CAT = [P('tv-50', 'Televisor Alfa 50 pulgadas', 'Televisores'), P('lav-9', 'Lavadora Beta 9 kg', 'Lavado'), P('lav-15', 'Lavadora Beta 15 kg', 'Lavado'), P('refri-130', 'Refrigerador Gama 130 litros', 'Refrigeración'), P('parl-5', 'Parlante Delta 5', 'Parlantes')];
const ids = (t: string): string[] => ((cz['puntuar']!(t, CAT) ?? []) as { v: { id: string } }[]).map((x) => x.v.id);

describe('peso y distancia no son un modelo', () => {
  for (const t of ['50 kilos', 'quiero enviar 50 kilos a Salta', 'son 50 kg de carga', 'estoy a 50 km', 'a 5 cuadras', '50 gramos', '5 toneladas']) {
    it(`NEGADA: «${t}» no trae el televisor de 50 ni el parlante 5`, () => expect(ids(t).filter((x) => x === 'tv-50' || x === 'parl-5')).toEqual([]));
  }
  for (const [t, id] of [['lavadora de 9 kg', 'lav-9'], ['lavadora de 9 kilos', 'lav-9'], ['lavadora 9kg', 'lav-9'], ['tele de 50', 'tv-50'], ['televisor 50 pulgadas', 'tv-50'], ['refrigerador de 130 litros', 'refri-130']] as const) {
    it(`AFIRMADA: «${t}» sigue coincidiendo con ${id}`, () => expect(ids(t)[0]).toBe(id));
  }
});
