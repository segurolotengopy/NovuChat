/**
 * De la consulta descrita como datos (`ConsultaPlana`) a las restricciones de Firestore. Vive fuera de la pantalla para
 * que la prueba con emulador ejecute la MISMA traducción que la consola (no abre la app ni toca React).
 */
import {
  and, documentId, limit, or, orderBy, query, Timestamp, where,
  type CollectionReference, type Query, type QueryConstraint, type QueryNonFilterConstraint,
} from 'firebase/firestore';
import { CAMPOS_FECHA, type ConsultaPlana, type Restriccion } from './conversaciones';

function filtro(r: Restriccion) {
  const valor = typeof r.valor === 'number' && CAMPOS_FECHA.includes(r.campo) ? Timestamp.fromMillis(r.valor) : r.valor;
  return where(r.campo === '__name__' ? documentId() : r.campo, r.op, valor);
}

/**
 * `despues` va tras el orden y antes del límite (el SDK lo exige). Con `alguna`, el «o» y las demás restricciones van
 * juntos en un solo `and(...)`: el SDK no deja mezclar un filtro compuesto con `where` sueltos.
 */
export function consultaDe(base: CollectionReference, c: ConsultaPlana, despues: QueryConstraint[] = []): Query {
  const orden = c.orden.map((o) => orderBy(o.campo, o.dir));
  const cola = [...orden, ...despues, ...(c.limite !== undefined ? [limit(c.limite)] : [])];
  if (!c.alguna) return query(base, ...c.restricciones.map(filtro), ...cola);
  return query(base, and(or(...c.alguna.map(filtro)), ...c.restricciones.map(filtro)), ...(cola as QueryNonFilterConstraint[]));
}
