import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../../core/lib/firebase';
import { nombreDeMiembro } from './turno';

/**
 * uid → nombre de las personas del negocio (`tenants/{id}/miembros`, el espejo que ya lee Usuarios). Las reglas dejan leer
 * `miembros` a admin y a oper. Si la lectura falla (o aún no llega), el mapa queda vacío y la pantalla dice
 * «otra persona del negocio»: nunca se muestra el uid.
 */
export function useNombresDeMiembros(tenantId: string): ReadonlyMap<string, string> {
  const [nombres, setNombres] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    if (!tenantId) { setNombres(new Map()); return; }
    return onSnapshot(
      collection(db, 'tenants', tenantId, 'miembros'),
      (snap) => {
        const m = new Map<string, string>();
        snap.forEach((d) => {
          const n = nombreDeMiembro(d.data() as { nombre?: unknown; correo?: unknown });
          if (n) m.set(d.id, n);
        });
        setNombres(m);
      },
      () => setNombres(new Map()),
    );
  }, [tenantId]);
  return nombres;
}
