/**
 * CAMPAÑAS (Andres, 24/09/2026): los anuncios de Meta del comercio.
 *
 * Cada campaña es el TEXTO EXACTO que el anuncio deja escrito en WhatsApp, con
 * una fecha de inicio y una de fin. Cuando alguien llega con ese texto, el
 * asistente se salta el menú y le responde a lo que vino a buscar.
 *
 * LA PANTALLA ACOMPAÑA, NO DECIDE (CLAUDE.md, base comercial §7):
 *   - el tope del plan lo hace cumplir la regla de `config/campanas`;
 *   - fechas, duplicados, emergencia y contenido los revisa `verificarCampanas`
 *     antes de aplicar, y el flujo recibe SOLO lo aprobado.
 * Acá se avisa antes de guardar, con las mismas cifras, y se muestra en qué
 * quedó cada campaña. Se escribe con `updateDoc` y solo `lista` más el sello:
 * `revision` y `vigentes` son del servidor y la regla rechaza tocarlos.
 */
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Link, useParams } from 'react-router-dom';
import { auth, db } from '../../core/lib/firebase';
import { TextoSeguro } from '../../central/componentes/TextoSeguro';
import { useCamposDelAsistente } from '../../central/lib/camposDelAsistente';
import { PLANES, PLANES_PUBLICADOS, esPlanPublicado, esPlanVendible, limiteDeCampanas, nombreDePlan } from '../../central/lib/planes';
import { Pista } from '../../central/componentes/Pista';
import {
  MAX_ADIDS, MAX_LARGO_TITULAR, MAX_TITULARES, TOPE_ANGULO, TOPE_TEXTO_CAMPANA, campanaParaGuardar, diaBolivia, estadoVisible, fechaLegible, hashListaEnNavegador, idNuevo,
  ilegiblesAlLeer, leerCampanas, motivoEsAlerta, problemaDeTitular, problemaEnPantalla, productosElegibles, sumarDias,
  type Campana, type ProductoElegible, type RevisionDeCampana,
} from './campanas';

const VACIA = (hoy: string): Campana => ({ id: '', texto: '', inicio: hoy, fin: sumarDias(hoy, 30) });

/** El plan publicado siguiente que admite más campañas que el tope de hoy, si existe. */
function planConMasCampanas(plan: unknown, limite: number): { nombre: string; campanas: number } | null {
  // Un plan del catálogo que no se publica (BYOC, el interno de demostración)
  // no tiene escalera: se decide por el catálogo, no por el nombre.
  if (esPlanVendible(plan) && !esPlanPublicado(plan)) return null;
  const orden = PLANES_PUBLICADOS as readonly (keyof typeof PLANES)[];
  const desde = esPlanVendible(plan) ? orden.indexOf(plan) : -1;
  for (const p of orden.slice(desde + 1)) {
    if (PLANES[p].campanas > limite) return { nombre: PLANES[p].nombre, campanas: PLANES[p].campanas };
  }
  return null;
}

function leerRevisiones(valor: unknown): { hash: string; porCampana: Record<string, RevisionDeCampana> } {
  if (typeof valor !== 'object' || valor === null) return { hash: '', porCampana: {} };
  const v = valor as Record<string, unknown>;
  const por = typeof v['porCampana'] === 'object' && v['porCampana'] !== null
    ? v['porCampana'] as Record<string, RevisionDeCampana> : {};
  return { hash: typeof v['hash'] === 'string' ? v['hash'] : '', porCampana: por };
}

export function Campanas() {
  const { tenantId = '' } = useParams();
  // La frase de «respuesta directa» solo se dice si el asistente de este comercio la cumple (null = carga: no se dice).
  const { visibles } = useCamposDelAsistente(tenantId);
  const respuestaDirecta = visibles !== null && visibles.has('campanaRespuestaDirecta');
  const hoy = diaBolivia();
  const [existe, setExiste] = useState(false);
  const [lista, setLista] = useState<Campana[]>([]);
  const [revision, setRevision] = useState<{ hash: string; porCampana: Record<string, RevisionDeCampana> }>({ hash: '', porCampana: {} });
  const [cuenta, setCuenta] = useState<Record<string, unknown> | null>(null);
  const [hashActual, setHashActual] = useState<string | null>(null);
  const [edicion, setEdicion] = useState<Campana>(VACIA(hoy));
  const [original, setOriginal] = useState<Campana | null>(null);
  const [estado, setEstado] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [ilegibles, setIlegibles] = useState(0);
  const [productos, setProductos] = useState<ProductoElegible[]>([]);

  useEffect(() => {
    if (!tenantId) return;
    const a = onSnapshot(doc(db, 'tenants', tenantId, 'config', 'campanas'), (d) => {
      setExiste(d.exists());
      setLista(leerCampanas(d.get('lista')));
      setIlegibles(ilegiblesAlLeer(d.get('lista')));
      setRevision(leerRevisiones(d.get('revision')));
    }, () => setEstado('No se pudieron leer las campañas.'));
    const b = onSnapshot(doc(db, 'tenants', tenantId, 'cuenta', 'estado'),
      (d) => setCuenta(d.exists() ? d.data() : null), () => setCuenta(null));
    // Solo el catálogo de ESTE negocio; se ofrecen los productos activos, para mostrar nombre y precio.
    const p = onSnapshot(collection(db, 'tenants', tenantId, 'catalogo'),
      (s) => setProductos(productosElegibles(s.docs.map((x) => ({ id: x.id, data: x.data() })))),
      () => setProductos([]));
    return () => { a(); b(); p(); };
  }, [tenantId]);

  useEffect(() => { void hashListaEnNavegador(lista).then(setHashActual); }, [lista]);
  // Sin hash en el navegador no se puede saber si la revisión es de lo escrito: cuenta como «Revisando…».
  const fresca = hashActual !== null && (revision.hash !== '' && revision.hash === hashActual);

  const limite = limiteDeCampanas(cuenta);
  const plan = cuenta?.['plan'];
  const siguiente = planConMasCampanas(plan, limite);
  const editando = original !== null;
  const lleno = !editando && lista.length >= limite;
  const activos = useMemo(() => new Set(productos.map((x) => x.id)), [productos]);
  // Si el catálogo aún no cargó no se acusa al producto: lo decide el servidor.
  const problema = useMemo(
    () => problemaEnPantalla(edicion, lista, original, hoy, productos.length > 0 ? activos : undefined),
    [edicion, lista, original, hoy, productos, activos]);
  const titulares = edicion.titulares ?? [];
  const problemasDeTitulares = titulares.map((x) => (x.trim() === '' ? null : problemaDeTitular(x)));
  const productoElegido = productos.find((x) => x.id === edicion.productoId);

  const escribir = async (nueva: Array<Campana | Record<string, unknown>>) => {
    const datos = { lista: nueva, actualizadoPor: auth.currentUser?.uid ?? '', actualizadoEn: serverTimestamp() };
    const ref = doc(db, 'tenants', tenantId, 'config', 'campanas');
    await (existe ? updateDoc(ref, datos) : setDoc(ref, datos));
  };

  const guardar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    if (problema) { setEstado(problema.texto); return; }
    const c: Campana = { ...edicion, id: edicion.id || idNuevo() };
    const nueva = (editando ? lista.map((x) => (x.id === c.id ? c : x)) : [...lista, c]).map(campanaParaGuardar);
    setGuardando(true); setEstado(null);
    try {
      await escribir(nueva);
      setEdicion(VACIA(hoy)); setOriginal(null);
      setEstado('Guardada. La revisamos antes de aplicarla: en unos segundos verá el resultado en la lista.');
    } catch {
      setEstado(lleno
        ? 'Su plan no admite más campañas.'
        : 'El servidor rechazó la campaña. Revise el texto y las fechas.');
    } finally { setGuardando(false); }
  };

  const eliminar = async (c: Campana) => {
    if (!window.confirm('¿Eliminar esta campaña? Deja de aplicarse enseguida.')) return;
    try {
      await escribir(lista.filter((x) => x.id !== c.id).map(campanaParaGuardar));
      if (original?.id === c.id) { setEdicion(VACIA(hoy)); setOriginal(null); }
      setEstado('Campaña eliminada.');
    } catch { setEstado('No se pudo eliminar la campaña.'); }
  };

  return (
    <section>
      <div className="titulo-con-pista">
        <h2>Campañas</h2>
        <Pista de="Campañas">
      <span className="pista-parrafo">
        Cuando crea un anuncio de Meta que lleva a WhatsApp, elige el mensaje que le queda
        escrito a la persona. <strong>Pegue aquí ese mismo texto</strong>, con las fechas de la
        campaña. Cuando alguien llegue con ese mensaje, el asistente reconoce de qué campaña viene.
        {respuestaDirecta && ' Y le responde directo a lo que vino a buscar, sin mostrarle el menú.'}
      </span>
      <span className="pista-parrafo">
        No importan las mayúsculas, las tildes, los signos ni los emojis; una palabra de más o de
        menos, sí. {respuestaDirecta && 'Si el texto es igual a una opción de su menú, la persona entra directo a esa opción. '}
        Antes de aplicarla revisamos que las fechas tengan sentido y que el texto sea de lo
        que su negocio ofrece.
      </span>
        </Pista>
      </div>

      <div className={`uso-plan${lista.length > limite ? ' uso-plan-lleno' : ''}`}>
        <p className="uso-plan-cifra">
          <strong>{lista.length} de {limite} campañas</strong>
          {nombreDePlan(plan) && <> (plan {nombreDePlan(plan)})</>}
        </p>
        {limite === 0 && (
          <p className="ayuda"><strong>Su plan no incluye campañas.</strong>
            {siguiente && <> El plan {siguiente.nombre} admite hasta {siguiente.campanas} a la vez.</>}</p>
        )}
        {limite > 0 && lista.length >= limite && (
          <p className="ayuda"><strong>Llegó al tope de su plan.</strong> Puede editar o eliminar las
            que tiene.{siguiente && <> El plan {siguiente.nombre} admite hasta {siguiente.campanas}.</>}</p>
        )}
        {lista.length > limite && limite > 0 && (
          <p className="ayuda">Tiene más campañas cargadas de las que admite su plan: las que sobran no se aplican.</p>
        )}
        {siguiente && (limite === 0 || lista.length >= limite) && (
          <p className="ayuda">Para cambiar de plan, escríbanos desde{' '}
            <Link to={`/negocio/${encodeURIComponent(tenantId)}/reclamos`}>Reclamos</Link> con la
            categoría <em>Facturación</em>.</p>
        )}
      </div>

      {ilegibles > 0 && (
        <p className="ayuda alerta" role="alert">
          {ilegibles} {ilegibles === 1 ? 'campaña ilegible se eliminará' : 'campañas ilegibles se eliminarán'} al
          guardar: no tienen el formato que el sistema lee o pasan del máximo de 10.
        </p>
      )}

      {lista.length > 0 && (
        <table>
          <thead><tr><th>Anuncio</th><th>Desde</th><th>Hasta</th><th>Estado</th><th /></tr></thead>
          <tbody>
            {lista.map((c) => {
              const v = estadoVisible(c, revision.porCampana[c.id], fresca, hoy);
              return (
                <tr key={c.id} className={v.clase === 'mal' ? 'alerta' : ''}>
                  <td>
                    {(c.titulares ?? []).map((t, i) => (
                      <div key={`${i}-${t}`}>
                        <TextoSeguro valor={t} maxLargo={MAX_LARGO_TITULAR} />
                        {i === 0 && <span className="ayuda"> (principal)</span>}
                      </div>
                    ))}
                    {c.texto !== '' && <div><TextoSeguro valor={c.texto} maxLargo={TOPE_TEXTO_CAMPANA} /></div>}
                    {(c.adIds ?? []).length > 0 && (
                      <div className="ayuda">Ad ID: <TextoSeguro valor={(c.adIds ?? []).join(', ')} maxLargo={200} /></div>
                    )}
                    {c.productoId && (
                      <div className="ayuda">Producto: {productos.find((x) => x.id === c.productoId)?.nombre
                        ? <TextoSeguro valor={productos.find((x) => x.id === c.productoId)?.nombre ?? ''} maxLargo={100} /> : 'no disponible'}</div>
                    )}
                  </td>
                  <td>{fechaLegible(c.inicio)}</td>
                  <td>{fechaLegible(c.fin)}</td>
                  <td>
                    <strong>{v.etiqueta}</strong>
                    {v.motivo && <><br /><span className="ayuda"><TextoSeguro valor={v.motivo} maxLargo={300} /></span></>}
                  </td>
                  <td>
                    <button type="button" onClick={() => { setEdicion(c); setOriginal(c); setEstado(null); }}>Editar</button>{' '}
                    <button type="button" onClick={() => void eliminar(c)}>Eliminar</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {(editando || limite > lista.length) && (
        <form onSubmit={(e) => void guardar(e)}>
          <h3>{editando ? 'Editar campaña' : 'Nueva campaña'}</h3>
          <fieldset className="con-pista">
            <legend>
              Titulares del anuncio (de 1 a {MAX_TITULARES})
              <Pista de="Titulares del anuncio">
                Son los títulos que ve la persona en Meta. El primero es el principal; los demás son
                variantes del mismo anuncio. Sin precios: el precio se toma del producto.
              </Pista>
            </legend>
            {titulares.map((t, i) => (
              <div key={i}>
                <label>
                  {i === 0 ? 'Titular principal' : `Variante ${i}`}
                  <input type="text" value={t} maxLength={MAX_LARGO_TITULAR}
                    aria-invalid={problemasDeTitulares[i] !== null}
                    aria-describedby={problemasDeTitulares[i] ? `titular-error-${i}` : undefined}
                    onChange={(e) => setEdicion({ ...edicion, titulares: titulares.map((x, j) => (j === i ? e.target.value : x)) })} />
                </label>{' '}
                <button type="button" aria-label={`Quitar el titular ${i + 1}`}
                  onClick={() => setEdicion({ ...edicion, titulares: titulares.filter((_, j) => j !== i) })}>Quitar</button>
                {problemasDeTitulares[i] && <p id={`titular-error-${i}`} role="alert" className="ayuda alerta">{problemasDeTitulares[i]}</p>}
              </div>
            ))}
            {titulares.length < MAX_TITULARES && (
              <button type="button" onClick={() => setEdicion({ ...edicion, titulares: [...titulares, ''] })}>
                Agregar titular
              </button>
            )}
          </fieldset>
          <label>
            Producto del anuncio (opcional)
            <select value={edicion.productoId ?? ''} aria-invalid={problema?.campo === 'productoId'}
              onChange={(e) => {
                const nuevo: Campana = { ...edicion };
                if (e.target.value === '') delete nuevo.productoId; else nuevo.productoId = e.target.value;
                setEdicion(nuevo);
              }}>
              <option value="">Ninguno</option>
              {productos.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          </label>
          {productoElegido && (
            <p className="ayuda">
              <TextoSeguro valor={productoElegido.nombre} maxLargo={100} />
              {productoElegido.precio !== null ? `: ${productoElegido.precio} ${productoElegido.moneda}` : ': precio a consultar'}.
              {' '}Se toma del catálogo; para cambiarlo, edítelo en Catálogo.
            </p>
          )}
          <label>
            Ángulo del anuncio (opcional)
            <textarea value={edicion.angulo ?? ''} maxLength={TOPE_ANGULO} rows={3}
              aria-invalid={problema?.campo === 'angulo'} aria-describedby="angulo-ayuda"
              onChange={(e) => setEdicion({ ...edicion, angulo: e.target.value })} />
          </label>
          <p id="angulo-ayuda" className="ayuda">
            {(edicion.angulo ?? '').length} de {TOPE_ANGULO}. Lo revisa el sistema antes de aplicarse:
            no puede negar que es un asistente virtual ni afirmar pagos.
          </p>
          <label>
            Texto exacto que deja el anuncio {titulares.some((x) => x.trim() !== '') || (edicion.adIds ?? []).some((x) => x.trim() !== '') ? '(opcional si hay titulares o Ad ID)' : ''}
            <textarea value={edicion.texto} maxLength={TOPE_TEXTO_CAMPANA} rows={3}
              aria-invalid={problema?.campo === 'texto'}
              onChange={(e) => setEdicion({ ...edicion, texto: e.target.value })} />
          </label>
          <fieldset className="con-pista">
            <legend>
              Ad ID de Meta (opcional, hasta {MAX_ADIDS})
              <Pista de="Ad ID de Meta">
                Es el número de identificación del anuncio en Meta Ads Manager. Con él reconocemos que la
                persona vino de este anuncio aunque escriba otra cosa. Cópielo tal cual, solo números. Un
                mismo Ad ID no puede estar en dos campañas.
              </Pista>
            </legend>
            {(edicion.adIds ?? []).map((a, i) => (
              <div key={i}>
                <label>
                  {`Ad ID ${i + 1}`}
                  <input type="text" inputMode="numeric" value={a} maxLength={32}
                    aria-invalid={problema?.campo === 'adIds'}
                    onChange={(e) => setEdicion({ ...edicion, adIds: (edicion.adIds ?? []).map((x, j) => (j === i ? e.target.value : x)) })} />
                </label>{' '}
                <button type="button" aria-label={`Quitar el Ad ID ${i + 1}`}
                  onClick={() => setEdicion({ ...edicion, adIds: (edicion.adIds ?? []).filter((_, j) => j !== i) })}>Quitar</button>
              </div>
            ))}
            {(edicion.adIds ?? []).length < MAX_ADIDS && (
              <button type="button" onClick={() => setEdicion({ ...edicion, adIds: [...(edicion.adIds ?? []), ''] })}>
                Agregar Ad ID
              </button>
            )}
          </fieldset>
          <label>
            Desde
            <input type="date" value={edicion.inicio} min={editando && original ? (original.inicio < hoy ? original.inicio : hoy) : hoy}
              aria-invalid={problema?.campo === 'inicio'}
              onChange={(e) => setEdicion({ ...edicion, inicio: e.target.value })} />
          </label>
          <label>
            Hasta (incluido)
            <input type="date" value={edicion.fin} min={edicion.inicio || hoy}
              aria-invalid={problema?.campo === 'fin'}
              onChange={(e) => setEdicion({ ...edicion, fin: e.target.value })} />
          </label>
          {problema && (
            <p id="campana-motivo" key={motivoEsAlerta(edicion, problema.campo) ? 'alerta' : 'ayuda'} className={motivoEsAlerta(edicion, problema.campo) ? 'ayuda alerta' : 'ayuda'}
               role={motivoEsAlerta(edicion, problema.campo) ? 'alert' : undefined}>{problema.texto}</p>
          )}
          <button type="submit" disabled={guardando || problema !== null} aria-describedby={problema ? 'campana-motivo' : undefined}>
            {editando ? 'Guardar cambios' : 'Agregar campaña'}
          </button>
          {editando && (
            <button type="button" onClick={() => { setEdicion(VACIA(hoy)); setOriginal(null); }}>Cancelar</button>
          )}
        </form>
      )}

      {estado && <p className="ayuda">{estado}</p>}
    </section>
  );
}
