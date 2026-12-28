import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../core/lib/firebase';
import { useSesion } from '../../core/lib/contexto';
import {
  IDS_CAMPOS, camposVisibles, mensajesConAprobacion, variantesDeFicha,
} from '../../../../functions/src/central/campos-del-asistente';
import type { FichaConVariantes, IdCampo, IdVariante } from '../../../../functions/src/central/campos-del-asistente';

/**
 * Los campos de Configuración que el asistente de ESTE comercio usa
 * (`tenants/{id}.variantesAsistente`; ver `functions/src/central/campos-del-asistente.ts`
 * y `docs/arquitectura/campos-del-asistente.md`).
 *
 * `visibles` es `null` MIENTRAS CARGA: quien pregunta no pinta nada que dependa
 * del asistente hasta saberlo. Si la lectura falla, se comporta como «sin dato»
 * (lo de siempre menos lo que ningún flujo lee). EL PROPIETARIO DE NOVUCHAT VE
 * TODOS LOS CAMPOS. ES SOLO PRESENTACIÓN: no cambia lo que el servidor permite.
 */
export function useCamposDelAsistente(tenantId: string | undefined):
  { visibles: ReadonlySet<IdCampo> | null; ocultosPorVariante: IdCampo[]; conAprobacion: boolean } {
  const { permisos } = useSesion();
  const [variantes, setVariantes] = useState<IdVariante[] | null | undefined>(undefined);
  const [ficha, setFicha] = useState<FichaConVariantes | undefined>(undefined);
  useEffect(() => {
    if (!tenantId) { setVariantes(undefined); return; }
    setVariantes(undefined);
    setFicha(undefined);
    return onSnapshot(doc(db, 'tenants', tenantId),
      (d) => { setFicha(d.data()); setVariantes(variantesDeFicha(d.data())); },
      () => setVariantes(null));
  }, [tenantId]);
  if (variantes === undefined) return { visibles: null, ocultosPorVariante: [], conAprobacion: false };
  const visibles = permisos.propietario ? new Set<IdCampo>(IDS_CAMPOS) : camposVisibles(variantes, ficha);
  return { visibles, ocultosPorVariante: IDS_CAMPOS.filter((c) => !visibles.has(c)), conAprobacion: mensajesConAprobacion(variantes) };
}
