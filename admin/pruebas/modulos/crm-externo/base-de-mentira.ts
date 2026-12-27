/**
 * Un Firestore en memoria con lo que usan la réplica y el emisor, para correr miles de secuencias. Sabe MORIR: desde la
 * escritura o petición número `morirEn` no vuelve a leer ni a escribir nada, como un proceso cortado. Solo para pruebas.
 */
import { FieldValue, Timestamp } from 'firebase-admin/firestore';

type Datos = Record<string, unknown>;

const esMapa = (v: unknown): v is Datos => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const copia = (v: unknown): unknown => Array.isArray(v) ? v.map(copia)
  : esMapa(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copia(x)])) : v;

export class Muerto extends Error {}

export class BaseDeMentira {
  docs = new Map<string, Datos>();
  private pasos = 0;
  private morirEn = Infinity;
  muerto = false;

  constructor(private readonly ahora: () => number) {}

  programarMuerte(dentroDe: number): void { this.morirEn = this.pasos + dentroDe; }
  revivir(): void { this.morirEn = Infinity; this.muerto = false; }
  /** Cuenta un paso con efecto (escritura o petición). Devuelve `true` si el proceso muere justo aquí. */
  paso(): boolean {
    this.vivo();
    if (++this.pasos >= this.morirEn) this.muerto = true;
    return this.muerto;
  }
  private vivo(): void { if (this.muerto) throw new Muerto('muerto'); }

  private aplicar(destino: Datos, campo: string, valor: unknown, hondo: boolean): void {
    if (valor instanceof FieldValue) {
      const clase = valor.constructor.name;
      if (clase === 'DeleteTransform') delete destino[campo];
      else if (clase === 'ServerTimestampTransform') destino[campo] = Timestamp.fromMillis(this.ahora());
      else destino[campo] = (Number(destino[campo]) || 0) + (valor as unknown as { operand: number }).operand;
    } else if (hondo && esMapa(valor) && esMapa(destino[campo])) {
      for (const [k, v] of Object.entries(valor)) this.aplicar(destino[campo] as Datos, k, v, true);
    } else destino[campo] = copia(valor);
  }

  private escribir(ruta: string, datos: Datos | null, modo: 'set' | 'merge' | 'update' | 'create', campos?: string[]): void {
    if (this.paso()) throw new Muerto('muerto');
    if (datos === null) { this.docs.delete(ruta); return; }
    const previo = this.docs.get(ruta);
    if (modo === 'create' && previo) throw Object.assign(new Error('ya existe'), { code: 6 });
    if (modo === 'update' && !previo) throw Object.assign(new Error('no existe'), { code: 5 });
    const nuevo = modo === 'set' || modo === 'create' ? {} : copia(previo ?? {}) as Datos;
    for (const [k, v] of Object.entries(datos)) {
      if (!campos || campos.includes(k)) this.aplicar(nuevo, k, v, modo === 'merge' && !campos);
    }
    this.docs.set(ruta, nuevo);
  }

  private foto(ruta: string) {
    this.vivo();
    const d = this.docs.get(ruta);
    return {
      id: ruta.split('/').at(-1)!, exists: d !== undefined, ref: this.doc(ruta),
      data: () => (d === undefined ? undefined : copia(d) as Datos), get: (c: string) => copia(d?.[c]),
    };
  }

  doc(ruta: string) {
    return {
      path: ruta, id: ruta.split('/').at(-1)!,
      get: async () => this.foto(ruta),
      set: async (d: Datos, o?: { merge?: boolean; mergeFields?: string[] }) =>
        this.escribir(ruta, d, o?.merge || o?.mergeFields ? 'merge' : 'set', o?.mergeFields),
      update: async (d: Datos) => this.escribir(ruta, d, 'update'),
      create: async (d: Datos) => this.escribir(ruta, d, 'create'),
      delete: async () => this.escribir(ruta, null, 'set'),
    };
  }

  collection(ruta: string) {
    const consulta = (filtros: Array<(d: Datos) => boolean>, orden: string | null, tope: number) => ({
      doc: (id: string) => this.doc(`${ruta}/${id}`),
      where: (campo: string, op: string, v: unknown) => consulta([...filtros, (d) => {
        const x = d[campo];
        if (x === undefined) return false;
        if (op === '==') return x === v;
        if (op === '>') return (x as Timestamp).toMillis() > (v as Timestamp).toMillis();
        return Array.isArray(x) && x.includes(v);
      }], orden, tope),
      orderBy: (campo: string) => consulta(filtros, campo, tope),
      limit: (n: number) => consulta(filtros, orden, n),
      select: () => consulta(filtros, orden, tope),
      get: async () => {
        this.vivo();
        const hijas = [...this.docs.keys()].filter((k) => k.startsWith(`${ruta}/`) && !k.slice(ruta.length + 1).includes('/')).sort();
        const docs = hijas.filter((k) => { const d = this.docs.get(k)!; return filtros.every((f) => f(d)) && (!orden || d[orden] !== undefined); })
          .slice(0, tope).map((k) => this.foto(k));
        return { docs };
      },
    });
    return consulta([], null, Infinity);
  }

  getAll = async (...refs: Array<{ path: string }>) => refs.map((r) => this.foto(r.path));

  async runTransaction<T>(f: (tx: unknown) => Promise<T>): Promise<T> {
    return f({
      get: async (r: { path: string }) => this.foto(r.path),
      update: (r: { path: string }, d: Datos) => this.escribir(r.path, d, 'update'),
    });
  }
}
