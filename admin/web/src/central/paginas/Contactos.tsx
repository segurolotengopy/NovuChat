import { useEffect, useState } from 'react';
import {
  collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc,
} from 'firebase/firestore';
import { useParams } from 'react-router-dom';
import { auth, db } from '../../core/lib/firebase';
import { TextoSeguro, sanearTexto } from '../componentes/TextoSeguro';
import {
  TEXTO_CONTACTO_QUITADO, TEXTO_ERROR_QUITAR_CONTACTO, textoConfirmarQuitarContacto,
} from '../lib/quitarContacto';
import { Pista } from '../componentes/Pista';
import { BotonCancelarEnFila } from '../componentes/BotonCancelarEnFila';

interface Contacto {
  id: string;
  nombre?: unknown;
  rolNegocio?: unknown;
  telefono?: unknown;
  correo?: unknown;
  esContactoComercial?: unknown;
}

const ROLES: Record<string, string> = {
  dueno: 'Dueño o dueña',
  recepcion: 'Recepción',
  facturacion: 'Facturación',
  tecnico: 'Técnico',
  otro: 'Otro',
};

/**
 * Personas de referencia del comercio.
 *
 * NO son usuarios del panel (ésos están en Usuarios): son las personas de
 * contacto del negocio, que en general no tienen acceso acá y muchas veces ni
 * saben que están anotadas. Son DATOS PERSONALES DE TERCEROS.
 *
 * Consecuencias visibles en esta pantalla:
 *  - Solo la ve el administrador del negocio. El operador no tiene acceso, y no
 *    porque se le esconda el menú sino porque las reglas se lo niegan.
 *  - `esContactoComercial` marca a quién puede ver NovuChat para asuntos de
 *    facturación. Es el ÚNICO contacto que el proveedor ve sin un permiso de
 *    soporte, y la casilla lo dice con todas las letras.
 *  - El campo de notas tiene un tope corto a propósito: no es una ficha ni un
 *    historial. Cuanto menos dato de terceros se acumule, menor el daño de
 *    cualquier fuga.
 */
export function Contactos() {
  const { tenantId = '' } = useParams();
  const [contactos, setContactos] = useState<Contacto[]>([]);
  const [nuevo, setNuevo] = useState({
    nombre: '', rolNegocio: 'dueno', telefono: '', correo: '', esContactoComercial: false,
  });
  const [estado, setEstado] = useState<string | null>(null);
  const [confirmandoQuitar, setConfirmandoQuitar] = useState<string | null>(null);
  const [quitandoId, setQuitandoId] = useState<string | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    return onSnapshot(collection(db, 'tenants', tenantId, 'contactos'),
      (i) => setContactos(i.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => setEstado('No se pudo leer la lista de contactos.'));
  }, [tenantId]);

  const guardar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    setEstado(null);
    try {
      const id = `k${Date.now()}`;
      await setDoc(doc(db, 'tenants', tenantId, 'contactos', id), {
        ...nuevo,
        actualizadoPor: auth.currentUser?.uid ?? '',
        actualizadoEn: serverTimestamp(),
      });
      setNuevo({ nombre: '', rolNegocio: 'dueno', telefono: '', correo: '', esContactoComercial: false });
      setEstado('Contacto guardado.');
    } catch {
      setEstado('El servidor rechazó el contacto. Revise el teléfono y el rol.');
    }
  };

  const quitar = async (id: string) => {
    setConfirmandoQuitar(null); setQuitandoId(id); setEstado(null);
    try {
      await deleteDoc(doc(db, 'tenants', tenantId, 'contactos', id));
      setEstado(TEXTO_CONTACTO_QUITADO);
    } catch {
      setEstado(TEXTO_ERROR_QUITAR_CONTACTO);
    }
    setQuitandoId(null);
  };

  return (
    <section>
      <div className="titulo-con-pista">
        <h2>Personas de referencia</h2>
        <Pista de="Personas de referencia">
          Son las personas de contacto del negocio. No necesitan acceso al panel.
          El operador no ve esta lista.
        </Pista>
      </div>

      <table>
        <thead>
          <tr><th>Nombre</th><th>Rol</th><th>Teléfono</th><th>Correo</th><th>NovuChat</th><th /></tr>
        </thead>
        <tbody>
          {contactos.map((c) => (
            <tr key={c.id}>
              <td><TextoSeguro valor={c.nombre} maxLargo={120} /></td>
              <td>{ROLES[String(c.rolNegocio)] ?? 'Otro'}</td>
              <td><TextoSeguro valor={c.telefono} maxLargo={15} /></td>
              <td><TextoSeguro valor={c.correo} maxLargo={254} /></td>
              <td>{c.esContactoComercial === true ? 'Sí' : 'No'}</td>
              <td>
                {confirmandoQuitar === c.id ? (
                  <>
                    <span>{textoConfirmarQuitarContacto(sanearTexto(c.nombre, 120))}</span>
                    <button type="button" className="btn btn-secondary" disabled={quitandoId !== null}
                            onClick={() => { void quitar(c.id); }}>Sí, quitar</button>
                    <BotonCancelarEnFila alCancelar={() => setConfirmandoQuitar(null)} />
                  </>
                ) : (
                  <button type="button" className="btn btn-secondary" disabled={quitandoId !== null}
                          onClick={() => { setEstado(null); setConfirmandoQuitar(c.id); }}>Quitar</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <form onSubmit={guardar}>
        <h3>Agregar</h3>
        <label>Nombre
          <input required maxLength={120} value={nuevo.nombre} placeholder="María Quispe"
                 onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} />
        </label>
        <label>Rol en el negocio
          <select value={nuevo.rolNegocio}
                  onChange={(e) => setNuevo({ ...nuevo, rolNegocio: e.target.value })}>
            {Object.entries(ROLES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
        <label>Teléfono (sin +, solo dígitos)
          <input required maxLength={15} pattern="[0-9]{8,15}" inputMode="numeric"
                 placeholder="59170000000" value={nuevo.telefono}
                 onChange={(e) => setNuevo({ ...nuevo, telefono: e.target.value })} />
        </label>
        <label>Correo (opcional)
          <input type="email" maxLength={254} placeholder="maria@ejemplo.com" value={nuevo.correo}
                 onChange={(e) => setNuevo({ ...nuevo, correo: e.target.value })} />
        </label>
        {/* La casilla y su advertencia son UNA pieza: el formulario se acomoda
            en columnas y, sueltas, la advertencia de privacidad terminaba
            debajo de otro campo o cruzada bajo la fila entera. */}
        <div className="grupo">
          <label className="campo-casilla">
            <input type="checkbox" checked={nuevo.esContactoComercial}
                   onChange={(e) => setNuevo({ ...nuevo, esContactoComercial: e.target.checked })} />
            <span>Es el contacto comercial</span>
          </label>
          {/* Antes esto terminaba diciendo que era «el único contacto que vemos
              sin que usted nos habilite un acceso de soporte». Se quitó esa
              mitad: es una promesa sobre lo que NovuChat ve, y el soporte la
              contradice el día que el comercio nos pide entrar con su usuario.
              Lo que el comercio necesita saber —para qué sirve marcarla— queda. */}
          <Pista de="Es el contacto comercial">
            Es la persona de referencia de su negocio para NovuChat. Su asistente
            no la usa: los avisos a su equipo van al «Número de recepción» de
            Configuración.
          </Pista>
        </div>
        <button type="submit">Guardar contacto</button>
      </form>
      {estado && <p role="status">{estado}</p>}
    </section>
  );
}
