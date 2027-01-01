/**
 * LA BATERÍA DE «CENTURION» PARA CLAUDE HAIKU: lee `bateria-casos.json` (solo datos) y la entrega tipada. La corre `haiku-api-real.test.ts` (contra la API real solo con `HAIKU_API_REAL=1`; sin ella, solo la forma).
 */
import { readFileSync } from 'node:fs';

export interface Exigencia { re: string; dura: boolean }
export interface Turno { cliente: { texto: string }; accion?: 'ficha' | 'aviso' | 'avisado'; ficha?: string; debe?: Exigencia[]; noDebe?: Exigencia[] }
export interface Recorrido { id: string; accionFinal: 'respuesta' | 'pase_recepcion'; turnos: Turno[] }
export interface Bateria { version: number; minimo: number; repeticiones: number; recorridos: Recorrido[] }

export const BATERIA = JSON.parse(readFileSync(new URL('./bateria-casos.json', import.meta.url), 'utf8')) as Bateria;
export const expresion = (e: Exigencia): RegExp => new RegExp(e.re, 'iu');
