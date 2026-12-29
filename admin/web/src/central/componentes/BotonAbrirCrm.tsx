import { useEffect, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, funciones } from '../../core/lib/firebase';
import { useSesion } from '../../core/lib/contexto';
import { esAdmin as esAdminDe } from '../../core/lib/sesion';
import { ROTULO_ABRIENDO_CRM, ROTULO_ABRIR_CRM, abrirCrm, verAbrirCrm } from '../lib/abrirCrm';

/**
 * «ABRIR CRM» EN EL TABLERO, junto a «Abrir miniCRM»: es donde el administrador ya busca su CRM al entrar. Lo ve solo el
 * administrador del comercio y solo con `enlaces/crm-externo.accesoConsola === true`; sin documento, sin permiso o con un
 * error de lectura no se pinta nada. Quien no es administrador ni siquiera pide el documento (las reglas se lo negarían).
 * La dirección se pide al servidor en cada clic y nunca pasa por el estado ni por un `href` (ver `lib/abrirCrm`).
 */
export function BotonAbrirCrm({ tenantId }: { tenantId: string }) {
  const { permisos } = useSesion();
  const puedePedir = tenantId !== '' && !permisos.propietario && esAdminDe(permisos, tenantId);
  const [accesoConsola, setAccesoConsola] = useState<unknown>(undefined);
  const [abriendo, setAbriendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // El estado tarda un render en deshabilitar el botón: la referencia corta el doble clic en el acto.
  const enCurso = useRef(false);

  useEffect(() => {
    setAccesoConsola(undefined);
    setError(null);
    if (!puedePedir) return;
    return onSnapshot(doc(db, 'tenants', tenantId, 'enlaces', 'crm-externo'),
      (d) => setAccesoConsola(d.get('accesoConsola')), () => setAccesoConsola(undefined));
  }, [tenantId, puedePedir]);

  if (!verAbrirCrm({ permisos, tenantId, accesoConsola })) return null;

  const alPulsar = async () => {
    if (enCurso.current) return;
    enCurso.current = true;
    setAbriendo(true);
    setError(null);
    const r = await abrirCrm({
      tenantId,
      abrirPestana: () => window.open('about:blank', '_blank'),
      pedir: async (t) => (await httpsCallable(funciones, 'abrirCrmExterno')({ tenantId: t })).data,
    });
    enCurso.current = false;
    setAbriendo(false);
    if (!r.ok) setError(r.texto);
  };

  return (
    <p>
      {/* `aria-disabled` y no `disabled`: el botón conserva el foco mientras espera y el lector anuncia el cambio de texto.
          El doble clic lo corta `enCurso`, no el atributo. */}
      <button type="button" className="btn btn-secondary" onClick={alPulsar} aria-disabled={abriendo} aria-busy={abriendo}
              data-testid="abrir-crm">
        <span aria-live="polite">{abriendo ? ROTULO_ABRIENDO_CRM : ROTULO_ABRIR_CRM}</span>
      </button>
      {error && <span role="alert" className="ayuda aviso-datos" data-testid="abrir-crm-error"> {error}</span>}
    </p>
  );
}
