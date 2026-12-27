/** Una planilla de mentira: sirve los rangos A1 que pide el lector y anota cuáles pidió. Datos inventados. */
import type { ConfigPlanilla } from '../../../functions/src/modulos/crm-externo/planilla.ts';

export class HojaDeMentira {
  pedidos: string[] = [];
  /** `filas[numeroDeFila]` = letra -> valor. */
  filas = new Map<number, Record<string, unknown>>();

  constructor(readonly config: ConfigPlanilla) {
    this.filas.set(config.filaEncabezados, Object.fromEntries(Object.values(config.columnas).map((c) => [c.letra, c.titulo])));
  }

  agregar(valores: Record<string, unknown>): number {
    const n = Math.max(...this.filas.keys()) + 1;
    this.filas.set(n, Object.fromEntries(Object.entries(valores).map(([campo, v]) => [this.config.columnas[campo]?.letra ?? campo, v])));
    return n;
  }

  poner(fila: number, campo: string, valor: unknown): void {
    this.filas.get(fila)![this.config.columnas[campo]!.letra] = valor;
  }

  leer = async (_archivo: string, rangos: string[]): Promise<unknown[][][]> => rangos.map((rango) => {
    this.pedidos.push(rango);
    const m = /^'[^']+'!([A-Z])(\d+):([A-Z])(\d+)$/.exec(rango)!;
    const [desde, hasta] = [Number(m[2]), Number(m[4])];
    const ultima = Math.min(hasta, Math.max(...this.filas.keys()));
    const bloque: unknown[][] = [];
    for (let f = desde; f <= ultima; f++) {
      const celdas: unknown[] = [];
      for (let c = m[1]!.charCodeAt(0); c <= m[3]!.charCodeAt(0); c++) celdas.push(this.filas.get(f)?.[String.fromCharCode(c)] ?? '');
      bloque.push(celdas);
    }
    return bloque;
  });

  /** ¿Algún rango pedido cubre esta columna? */
  pidio(letra: string): boolean {
    return this.pedidos.some((r) => {
      const m = /!([A-Z])\d+:([A-Z])\d+$/.exec(r)!;
      return m[1]! <= letra && letra <= m[2]!;
    });
  }
}
