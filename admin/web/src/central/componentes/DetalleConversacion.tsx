import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection, deleteField, doc, getDoc, getDocs, limit, limitToLast, onSnapshot, orderBy, query, startAfter, startAt, updateDoc,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '../../core/lib/firebase';
import { TextoSeguro } from './TextoSeguro';
import { BarraTurno } from './BarraTurno';
import { BloqueoContacto } from './BloqueoContacto';
import { accionesDeBloqueo, accionesSinBloqueadas, type CapaBloqueo } from '../lib/bloqueo';
import { VisorMedio } from './VisorMedio';
import { accionDeMedio, enlaceWaMe, textoAnotado, AVISO_WA_ME, TEXTO_VENCIDO, TEXTO_VENCIDO_ENVIADO, TEXTO_IMAGEN_DEL_ASISTENTE, etiquetaDeAdjunto, TEXTO_PENDIENTE, medioDeDatos, type MedioDeMensaje } from '../lib/medios';
import { PiezasDePersona } from './PiezasDePersona';
import { verAdjuntar, type CapaAdjunto } from '../lib/adjuntos';
import {
  etiquetaDia, horaCorta, iniciales, mismoDia, necesitaHumanoDe, textoRestante, turnoDeFicha, ventanaDeFicha, type Ficha,
} from '../lib/conversaciones';
import {
  AVISO_PROPIETARIO, ROTULO_PLANTILLA, SIN_PAUSA_AUTOMATICA, type PausaPorPersona, accionesDeTurno, contextoDeAviso, esPlantilla, estadoDeMensaje, retomadoEnDe, mostrarAvisoPropietario, rotuloDeAutor, situacionDeTurno, textoEstadoMensaje, textoEstadoTurno, textoRechazoMeta, vencidoDeEnvio, ventanaAbiertaParaTomar, ventanaDeEnvio,
  type CapaTurno, type EstadoMensajePersona,
} from '../lib/turno';

/**
 * EL DETALLE DE UNA CONVERSACIÓN: un solo hilo, con su propio scroll.
 *
 * Tres cosas que la pantalla de antes hacía mal y esta hace distinto:
 *
 *  1. Traía los 300 mensajes MÁS VIEJOS (`orderBy('ts','asc'), limit(300)`): en
 *     una conversación larga lo último —lo que el cliente acaba de escribir—
 *     no aparecía. Acá se piden los ÚLTIMOS (`limitToLast`) y los anteriores se
 *     cargan a pedido.
 *  2. Al cambiar de conversación quedaban los mensajes de la anterior hasta que
 *     llegaban los nuevos. Acá el hilo se vacía al cambiar la clave.
 *  3. Lista e hilo compartían el scroll de la página. Acá el hilo tiene el suyo.
 *
 * Todo texto que viene de un cliente pasa por <TextoSeguro>, nunca por HTML.
 */

const PAGINA = 50;
const ANTES = 20;
const DESPUES = 40;

interface Msg {
  id: string;
  texto: string;
  tipo: string;
  direccion: 'entrante' | 'saliente';
  autor: string;
  /** El uid de la persona que lo escribió (solo en los mensajes de `autor: 'persona'`). Se muestra abreviado. */
  autorUid: string;
  /** Estado del envío de un mensaje de una persona; `null` si no lo trae (el del asistente y los de antes de H2 no). */
  estadoEnvio: EstadoMensajePersona | null;
  /** El estado tal cual viene (`enviando` y `pendiente` se ven igual salvo cuando vencen). */
  envioCrudo: unknown;
  /** Cuándo lo reclamó el flujo (ms); `null` si no consta. */
  reclamadoEn: number | null;
  /** Si fue rechazado: el código de Meta o del relé (texto), y los segundos de espera si el servidor los manda. */
  codigoEnvio: string;
  esperaSegundos: unknown;
  ts: number;
  /** Campo `medio` que escribe `guardarMedio` (foto, PDF, audio); `null` si el mensaje no lo trae. */
  medio: MedioDeMensaje | null;
  /** El wamid del mensaje: es lo único que se manda a `verMedio`. */
  idMeta: string;
  /** El documento, para pedir los anteriores `startAfter` de él sin una lectura de más y sin perder los empatados. */
  snap: QueryDocumentSnapshot;
}



function aMensaje(d: QueryDocumentSnapshot): Msg {
  const x = d.data();
  const ts = x['ts'] as { toMillis?: () => number } | undefined;
  return {
    id: d.id,
    texto: typeof x['texto'] === 'string' ? x['texto'] : '',
    tipo: typeof x['tipo'] === 'string' ? x['tipo'] : 'text',
    direccion: x['direccion'] === 'entrante' ? 'entrante' : 'saliente',
    autor: typeof x['autor'] === 'string' ? x['autor'] : '',
    autorUid: typeof x['autorUid'] === 'string' ? x['autorUid'].slice(0, 128) : '',
    estadoEnvio: x['autor'] === 'persona' ? estadoDeMensaje(x['estadoEnvio']) : null,
    envioCrudo: x['autor'] === 'persona' ? x['estadoEnvio'] : null,
    reclamadoEn: typeof (x['reclamadoEn'] as { toMillis?: unknown } | undefined)?.toMillis === 'function'
      ? (x['reclamadoEn'] as { toMillis: () => number }).toMillis() : null,
    codigoEnvio: typeof x['codigoEnvio'] === 'string' ? x['codigoEnvio'].slice(0, 20) : '',
    esperaSegundos: x['esperaSegundos'],
    ts: ts?.toMillis ? ts.toMillis() : 0,
    medio: medioDeDatos(x['medio']),
    idMeta: typeof x['idMeta'] === 'string' ? x['idMeta'].slice(0, 200) : '',
    snap: d,
  };
}

const porTs = (a: Msg, b: Msg) => a.ts - b.ts || a.id.localeCompare(b.id);

function unir(a: readonly Msg[], b: readonly Msg[]): Msg[] {
  const m = new Map<string, Msg>();
  for (const x of [...a, ...b]) m.set(x.id, x);
  return [...m.values()].sort(porTs);
}

function useMensajes(tenantId: string, conversacionId: string, mensajeId: string | null) {
  const [mensajes, setMensajes] = useState<Msg[]>([]);
  const [hayAntes, setHayAntes] = useState(false);
  const [cargandoAntes, setCargandoAntes] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saltoFallido, setSaltoFallido] = useState(false);
  // Para qué clave son los mensajes que hay en pantalla: tras un cambio hay un
  // instante en que siguen siendo los de la anterior, y no se debe colocar el scroll con ellos.
  const [cargadaPara, setCargadaPara] = useState('');
  const clave = `${tenantId}/${conversacionId}/${mensajeId ?? ''}`;
  const claveVista = useRef('');
  const mensajesRef = useRef<Msg[]>([]);
  mensajesRef.current = mensajes;
  const cargoAnteriores = useRef(false);
  const cargandoAntesRef = useRef(false);

  // Cambió la conversación o el mensaje buscado: empieza de cero (nada de los
  // mensajes de la anterior).
  useEffect(() => {
    setMensajes([]); setHayAntes(false); setCargando(true); setError(null); setSaltoFallido(false); setCargadaPara('');
    setCargandoAntes(false);
    cargoAnteriores.current = false; cargandoAntesRef.current = false;
    claveVista.current = clave;
  }, [clave]);

  const modoSalto = mensajeId !== null && !saltoFallido;
  const colMensajes = () => collection(db, 'tenants', tenantId, 'conversaciones', conversacionId, 'mensajes');

  // Modo normal: el oyente en vivo mira SOLO los últimos 50. Lo que se va corriendo fuera de esa ventana (llegan
  // mensajes nuevos) no desaparece de la pantalla: lo que se vio se acumula (`unir`). Los anteriores vienen con `getDocs`.
  useEffect(() => {
    if (!tenantId || !conversacionId || modoSalto) return;
    return onSnapshot(
      query(colMensajes(), orderBy('ts', 'asc'), limitToLast(PAGINA)),
      (i) => {
        setMensajes((previos) => unir(previos, i.docs.map(aMensaje)));
        if (!cargoAnteriores.current) setHayAntes(i.size >= PAGINA);
        setCargadaPara(clave);
        setCargando(false);
      },
      () => { setError('No se pudieron leer los mensajes.'); setCargando(false); },
    );
  }, [tenantId, conversacionId, modoSalto]);

  // Modo salto: una ventana ALREDEDOR del mensaje que se buscó (una lectura,
  // no en vivo; «Ir a lo último» vuelve al modo normal).
  useEffect(() => {
    if (!tenantId || !conversacionId || !modoSalto || !mensajeId) return;
    let vigente = true;
    void (async () => {
      try {
        const col = colMensajes();
        const alvo = await getDoc(doc(col, mensajeId));
        const ts = alvo.data()?.['ts'];
        if (!alvo.exists() || !ts) { if (vigente) setSaltoFallido(true); return; }
        const [despues, antes] = await Promise.all([
          getDocs(query(col, orderBy('ts', 'asc'), startAt(ts), limit(DESPUES + 1))),
          getDocs(query(col, orderBy('ts', 'desc'), startAfter(ts), limit(ANTES))),
        ]);
        if (!vigente) return;
        setMensajes(unir(antes.docs.map(aMensaje), despues.docs.map(aMensaje)));
        setHayAntes(antes.size >= ANTES);
        setCargadaPara(clave);
        setCargando(false);
      } catch {
        if (vigente) { setError('No se pudo abrir el mensaje.'); setCargando(false); }
      }
    })();
    return () => { vigente = false; };
  }, [tenantId, conversacionId, modoSalto, mensajeId]);

  // Los anteriores al primero que se ve, con `getDocs` (en los dos modos). La respuesta de otra conversación se descarta.
  // Devuelve `true` solo si trajo mensajes que se sumaron a la pantalla (quien llama usa eso para saber si hay que
  // reacomodar el scroll: con una página vacía, con un error o descartada no hay nada que reacomodar).
  const cargarAnteriores = useCallback(async (): Promise<boolean> => {
    const primero = mensajesRef.current[0];
    if (!primero || cargandoAntesRef.current) return false;
    const miClave = claveVista.current;
    cargandoAntesRef.current = true;
    setCargandoAntes(true);
    setError(null);
    try {
      const antes = await getDocs(query(colMensajes(), orderBy('ts', 'desc'), startAfter(primero.snap), limit(PAGINA)));
      if (claveVista.current !== miClave) return false;
      cargoAnteriores.current = true;
      setMensajes((actuales) => unir(antes.docs.map(aMensaje), actuales));
      setHayAntes(antes.size >= PAGINA);
      return !antes.empty;
    } catch {
      if (claveVista.current === miClave) setError('No se pudieron cargar los mensajes anteriores.');
      return false;
    } finally {
      if (claveVista.current === miClave) { cargandoAntesRef.current = false; setCargandoAntes(false); }
    }
  }, [tenantId, conversacionId]);

  return { clave, cargadaPara, mensajes, hayAntes, cargandoAntes, cargando, error, modoSalto, saltoFallido, cargarAnteriores };
}

export interface PropsDetalle {
  tenantId: string;
  ficha: Ficha;
  mensajeId: string | null;
  ahora: number;
  hrefLista: string;
  hrefUltimo: string;
  onAnterior: (() => void) | null;
  onSiguiente: (() => void) | null;
  posicion: string;
  /** Quien mira puede cambiar «No contactar» (admin u oper del negocio); el propietario de NovuChat solo mira. */
  puedeGestionar: boolean;
  /** Quien mira es el propietario de NovuChat (sesión de Google): se le explica por qué solo lee. */
  esPropietario?: boolean;
  /** El comercio está `activo`: con otro estado las reglas niegan toda escritura y el control se deshabilita. */
  comercioActivo: boolean;
  /** El comercio tiene activa la intervención (`usePersonaPuedeIntervenir`); falso mientras carga o si falla. */
  puedeIntervenir: boolean;
  /** Pausa por persona del comercio (`usePausaPorPersona`); ausente = apagada y 30 minutos. */
  pausa?: PausaPorPersona;
  /** Retomar: las dos banderas de la ficha (`usePersonaPuedeRetomar`); falso mientras carga o si falla. */
  puedeRetomar?: boolean;
  /** Retomar: la respuesta de `ejesDeCuenta` (tarifa y números), para el aviso de costo; ausente = no consta. */
  ejes?: Parameters<typeof contextoDeAviso>[0];
  /** H2: el uid de quien mira (para saber si la conversación la tiene «usted»); `null` sin sesión. */
  miUid: string | null;
  /** uid → nombre de las personas del negocio (para decir quién atiende, nunca el uid). */
  nombres: ReadonlyMap<string, string>;
  /** H2: quien mira es admin del negocio (puede devolver la conversación de otra persona). */
  esAdmin: boolean;
  /** H2: las tres callables (tomar, devolver, enviar). Las pruebas la reemplazan. */
  capa: CapaTurno;
  /** Bloquear contacto: las dos callables. */
  capaBloqueo: CapaBloqueo;
  /** Medios B4: el comercio puede enviar archivos (`usePersonaPuedeEnviarMedios`); falso mientras carga o si falla. */
  puedeEnviarMedios: boolean;
  /** Medios B4: la callable de adjuntos. Las pruebas la reemplazan. */
  capaAdjunto: CapaAdjunto;
}

export function DetalleConversacion(p: PropsDetalle) {
  const { tenantId, ficha, mensajeId } = p;
  const m = useMensajes(tenantId, ficha.id, mensajeId);
  const hiloRef = useRef<HTMLDivElement | null>(null);
  const contenidoRef = useRef<HTMLDivElement | null>(null);
  const pegado = useRef(true);
  const restaurar = useRef<{ alto: number; top: number } | null>(null);
  const ultimoVisto = useRef('');
  const [errorNoContactar, setErrorNoContactar] = useState<string | null>(null);

  const visibles = m.mensajes;
  const claveHilo = `${ficha.id}/${mensajeId ?? ''}`;

  // Otra conversación: el error de «No contactar» era de la anterior.
  useEffect(() => { setErrorNoContactar(null); }, [ficha.id]);

  // Posición del scroll: al fondo al abrir y cuando llega algo estando al fondo;
  // en el mensaje buscado cuando se llegó por una búsqueda; sin saltos cuando se
  // cargan mensajes anteriores.
  useLayoutEffect(() => {
    const el = hiloRef.current;
    if (!el || m.cargando || m.cargadaPara !== m.clave) return;
    if (restaurar.current) {
      el.scrollTop = el.scrollHeight - restaurar.current.alto + restaurar.current.top;
      restaurar.current = null;
      return;
    }
    const primera = ultimoVisto.current !== claveHilo;
    if (primera) {
      ultimoVisto.current = claveHilo;
      if (mensajeId && m.modoSalto) {
        el.querySelector(`[data-mid="${CSS.escape(mensajeId)}"]`)?.scrollIntoView({ block: 'center' });
      } else {
        el.scrollTop = el.scrollHeight;
      }
      pegado.current = !mensajeId;
      return;
    }
    if (pegado.current) el.scrollTop = el.scrollHeight;
  }, [visibles.length, m.cargando, m.cargadaPara, m.clave, claveHilo, mensajeId, m.modoSalto]);

  // Si el contenido cambia de alto estando al fondo (llega un mensaje, aparece o
  // desaparece un botón, se acomoda una lectura de la caché), se sigue al fondo.
  useEffect(() => {
    const el = hiloRef.current;
    const contenido = contenidoRef.current;
    if (!el || !contenido || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => { if (pegado.current) el.scrollTop = el.scrollHeight; });
    obs.observe(contenido);
    return () => obs.disconnect();
  }, []);

  function alScroll() {
    const el = hiloRef.current;
    if (el) pegado.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  function masAntiguos() {
    const el = hiloRef.current;
    if (el) restaurar.current = { alto: el.scrollHeight, top: el.scrollTop };
    // Si no llegó nada que sumar (página vacía, error, otra conversación), no queda un reacomodo pendiente para el próximo render.
    void m.cargarAnteriores().then((hubo) => { if (!hubo) restaurar.current = null; });
  }

  // Si una persona toca la casilla, la causa ya es ella: se quita la marca de «fue un pase a recepción» en la misma escritura.
  async function cambiarNoContactar(valor: boolean) {
    setErrorNoContactar(null);
    try {
      await updateDoc(doc(db, 'tenants', tenantId, 'conversaciones', ficha.id), { noContactar: valor, noContactarSinPedido: deleteField() });
    } catch {
      setErrorNoContactar('No se pudo cambiar «No contactar». Vuelva a intentarlo.');
    }
  }

  const v = ventanaDeFicha(ficha, p.ahora);
  // Quién responde AHORA: el veredicto del servidor (Core), no el campo crudo: un turno vencido ya es del asistente.
  const pausa = p.pausa ?? SIN_PAUSA_AUTOMATICA;
  const turno = turnoDeFicha(ficha, p.ahora, pausa.inactividadMs);
  const situacion = situacionDeTurno(turno, p.miUid);
  const acciones = accionesSinBloqueadas(accionesDeTurno({
    situacion, puedeGestionar: p.puedeGestionar, esAdmin: p.esAdmin, comercioActivo: p.comercioActivo, puedeIntervenir: p.puedeIntervenir, pausaAutomatica: pausa.automatica,
    ventanaAbierta: ventanaAbiertaParaTomar(ficha.ultimoEntranteEn, p.ahora),
    puedeRetomar: p.puedeRetomar === true, ventanaConDato: ficha.ultimoEntranteEn !== null,
    noContactar: ficha.noContactar, bloqueada: ficha.bloqueada,
    ultimaRetomadaEn: ficha.ultimaRetomadaEn, ultimoEntranteEn: ficha.ultimoEntranteEn, ahora: p.ahora, retomadaIlegible: ficha.ultimaRetomadaIlegible,
  }), ficha.bloqueada);
  // Se retomó con una plantilla (`turno.retomadoEn`, lo escribe el servidor): con la ventana cerrada se espera al cliente.
  const retomadoEn = retomadoEnDe(ficha.turno);
  const accionesBloqueo = accionesDeBloqueo({
    puedeGestionar: p.puedeGestionar, esAdmin: p.esAdmin, comercioActivo: p.comercioActivo, bloqueada: ficha.bloqueada, situacion,
  });

  // Los botones de adjuntar existen solo con las cuatro condiciones. Si se veían y dejan de verse por la ventana o por el
  // turno, se explica (el archivo preparado se pierde con ellos).
  const ventanaEnvio = ventanaDeEnvio(ficha.ultimoEntranteEn, p.ahora).estado;
  const puedeAdjuntar = verAdjuntar({ verEscribir: acciones.verEscribir, puedeEnviarMedios: p.puedeEnviarMedios, ventana: ventanaEnvio, habilitados: acciones.habilitados });
  const vioAdjuntar = useRef(false);
  if (puedeAdjuntar) vioAdjuntar.current = true;

  // La cuenta regresiva de la ventana vive en el campo de escribir (una sola vez): la pastilla de la cabecera se omite cuando está.
  const ventanaEnRedactor = acciones.verEscribir && ventanaEnvio === 'abierta';

  let diaPrevio = 0;
  return (
    <div className="cv-detalle" data-testid="detalle">
      <header className="cv-det-cab">
        <Link to={p.hrefLista} className="btn btn-ghost cv-volver" aria-label="Volver a la lista de conversaciones">
          ← <span>Conversaciones</span>
        </Link>
        <div className="cv-avatar" aria-hidden="true">{iniciales(ficha.nombre)}</div>
        <div className="cv-det-titulo">
          <strong><TextoSeguro valor={ficha.nombre || ficha.telefono} maxLargo={60} /></strong>
          <span className="text-muted">+<TextoSeguro valor={ficha.telefono} maxLargo={15} /></span>
        </div>
        {/* Quién atiende, como etiqueta chica (los botones para tomar y devolver están en «Opciones»). */}
        <p role="status" data-testid="estado-turno" className={`cv-etiqueta cv-det-turno ${turno ? 'cv-etiqueta--persona' : ''}`}>
          <TextoSeguro valor={textoEstadoTurno(turno, p.miUid, p.nombres)} maxLargo={80} />
        </p>
        {necesitaHumanoDe(ficha, p.ahora) && (
          <span className="cv-etiqueta cv-etiqueta--humano">Necesita que intervenga una persona</span>
        )}
        {/* Sin dato (una conversación de antes de H1): no se pinta pastilla, porque «cerrada» sería falso. */}
        {ficha.ultimoEntranteEn === null && (
          // Misma regla que el campo de escribir: sin `ultimoEntranteEn` no se sabe, y se dice.
          <span className="cv-pastilla cv-pastilla--cerrada" title="No consta cuándo escribió el cliente por última vez">Ventana: sin dato</span>
        )}
        {ficha.ultimoEntranteEn !== null && v.estado !== 'sin-dato' && (
          <span className={`cv-pastilla cv-pastilla--${v.estado}`} hidden={ventanaEnRedactor}
            title="Ventana de 24 h de WhatsApp: desde el último mensaje del cliente">
            {v.estado === 'cerrada' ? 'Ventana cerrada' : `Ventana: ${textoRestante(v.restanteMs)}`}
          </span>
        )}
        <div className="cv-det-acciones">
          <button type="button" className="btn btn-secondary btn-icon" onClick={p.onAnterior ?? undefined}
            disabled={!p.onAnterior} aria-label="Conversación anterior (Alt+↑)" title="Anterior (Alt+↑)">↑</button>
          <button type="button" className="btn btn-secondary btn-icon" onClick={p.onSiguiente ?? undefined}
            disabled={!p.onSiguiente} aria-label="Conversación siguiente (Alt+↓)" title="Siguiente (Alt+↓)">↓</button>
          <span className="text-muted cv-pos">{p.posicion}</span>
        </div>
        {/* Todo lo que rodea al hilo va aquí. Es un <details>: plegado sigue en el DOM, y en el celular funciona igual. */}
        <details className="cv-opciones">
          <summary className="btn btn-secondary">⋯ Opciones</summary>
          <div className="cv-opciones-panel">
            {mostrarAvisoPropietario(p.esPropietario === true) && (
              <p className="cv-aviso-linea" role="note">{AVISO_PROPIETARIO}</p>
            )}
            {p.puedeGestionar ? (
              <label className="cv-nocontactar">
                <input type="checkbox" checked={ficha.noContactar} disabled={!p.comercioActivo}
                  title={p.comercioActivo ? undefined : 'El comercio no está activo: no se puede cambiar.'}
                  onChange={(e) => void cambiarNoContactar(e.target.checked)} />
                {' '}No contactar
              </label>
            ) : (
              // El propietario de NovuChat mira con una ventana de soporte y no escribe: el control no se ofrece.
              ficha.noContactar && <span className="cv-etiqueta">No contactar</span>
            )}
            {p.puedeGestionar && (
              <p className="text-muted cv-nocontactar-ayuda">
                El asistente sigue respondiendo cuando el cliente escribe; solo se detienen los mensajes que su negocio envía por iniciativa propia, como recordatorios y campañas.
              </p>
            )}
            {p.puedeGestionar && ficha.noContactarSinPedido && (
              <>
                <p className="text-muted cv-nocontactar-ayuda" data-testid="no-contactar-por-pase">
                  Se encendió automáticamente y no consta que el cliente lo haya pedido. Si lo pidió, márquelo aquí.
                </p>
                <button type="button" className="btn btn-secondary" disabled={!p.comercioActivo}
                  title={p.comercioActivo ? 'Registra que el cliente pidió no recibir mensajes' : 'El comercio no está activo: no se puede cambiar.'}
                  onClick={() => void cambiarNoContactar(true)}>El cliente lo pidió</button>
              </>
            )}
            {errorNoContactar && <span role="alert" className="cv-error">{errorNoContactar}</span>}
            {/* «Bloquear contacto» va al lado de «No contactar»: bloquear quita visibilidad, y se decide en el mismo lugar. */}
            <BloqueoContacto
              tenantId={tenantId} conversacionId={ficha.id} bloqueada={ficha.bloqueada} acciones={accionesBloqueo} capa={p.capaBloqueo}
            />
            <BarraTurno
              tenantId={tenantId} conversacionId={ficha.id} turno={turno} situacion={situacion}
              acciones={acciones} miUid={p.miUid} nombres={p.nombres} capa={p.capa} sinEstado minutosInactividad={pausa.minutos} aviso={contextoDeAviso(p.ejes, ficha.phoneNumberId)}
            />
            {enlaceWaMe(ficha.telefono) && (
              <div className="cv-wame-bloque">
                <a href={enlaceWaMe(ficha.telefono)!} target="_blank" rel="noopener noreferrer"
                   className="cv-wame btn btn-secondary" title={AVISO_WA_ME} data-testid="enlace-wame">Abrir en WhatsApp</a>
                <span className="text-muted cv-wame-aviso" data-testid="aviso-wame">{AVISO_WA_ME}</span>
              </div>
            )}
            <PiezasDePersona
              zona="opciones"
              tenantId={tenantId} conversacionId={ficha.id} nombreContacto={ficha.nombre} telefono={ficha.telefono}
              ultimoEntranteEn={ficha.ultimoEntranteEn} miUid={p.miUid}
              verEscribir={acciones.verEscribir} habilitados={acciones.habilitados} retomadoEn={retomadoEn} puedeAdjuntar={puedeAdjuntar}
              avisoSinArchivos={!puedeAdjuntar && vioAdjuntar.current && p.puedeEnviarMedios && (ventanaEnvio !== 'abierta' || !acciones.verEscribir)}
              capa={p.capa} capaAdjunto={p.capaAdjunto}
            />
          </div>
        </details>
      </header>

      {m.saltoFallido && (
        <p className="cv-aviso-linea" role="status">
          El mensaje buscado ya no está en esta conversación. Se muestran los últimos.
        </p>
      )}
      {m.error && <p role="alert" className="cv-error cv-aviso-linea">{m.error}</p>}

      <div className="cv-hilo" ref={hiloRef} onScroll={alScroll} tabIndex={0} aria-label="Mensajes de la conversación">
        <div ref={contenidoRef}>
        {m.hayAntes && (
          <div className="cv-mas">
            <button type="button" className="btn btn-secondary" disabled={m.cargandoAntes} onClick={masAntiguos}>
              {m.cargandoAntes ? 'Cargando…' : 'Cargar mensajes anteriores'}
            </button>
          </div>
        )}
        {m.cargando && <p className="cv-vacio">Cargando mensajes…</p>}
        {!m.cargando && visibles.length === 0 && (
          <p className="cv-vacio">Esta conversación todavía no tiene mensajes guardados.</p>
        )}
        <ol className="cv-mensajes">
          {visibles.map((x) => {
            const nuevoDia = !mismoDia(x.ts, diaPrevio);
            diaPrevio = x.ts;
            // Solo se rotula cuando el mensaje dice quién lo escribió (los de hoy no lo dicen: no se inventa).
            // El de una persona lleva su uid ABREVIADO («usted» si es el de quien mira), nunca entero.
            const rotuloAutor = x.direccion === 'saliente' ? rotuloDeAutor(x.autor, x.autorUid, p.miUid, p.nombres) : '';
            const esPersona = x.direccion === 'saliente' && x.autor === 'persona';
            const vencido = vencidoDeEnvio(x.envioCrudo, x.ts, p.ahora, x.reclamadoEn);
            return (
              <li key={x.id} className="cv-fila">
                {nuevoDia && x.ts > 0 && <div className="cv-dia"><span>{etiquetaDia(x.ts, p.ahora)}</span></div>}
                <div data-mid={x.id}
                  className={`cv-burbuja cv-burbuja--${x.direccion}${esPersona ? ' cv-burbuja--persona' : ''}${x.id === mensajeId && m.modoSalto ? ' cv-burbuja--buscada' : ''}`}>
                  {rotuloAutor && <span className="cv-autor"><TextoSeguro valor={rotuloAutor} maxLargo={40} /></span>}
                  {etiquetaDeAdjunto(x.direccion, esPersona, x.tipo, x.medio?.voz === true, x.medio?.origen === 'asistente') && (
                    <span className="adjunto">{etiquetaDeAdjunto(x.direccion, esPersona, x.tipo, x.medio?.voz === true, x.medio?.origen === 'asistente')}</span>
                  )}
                  {esPlantilla(x.tipo)
                    ? <span className="cv-plantilla" data-testid="plantilla-retomar">{ROTULO_PLANTILLA}</span>
                    : <TextoSeguro valor={x.texto} />}
                  {x.medio?.origen === 'asistente' && <span className="cv-medio-texto">{TEXTO_IMAGEN_DEL_ASISTENTE}</span>}
                  {x.medio?.origen === 'enviado' && x.medio.nombre && (
                    <span className="cv-medio-texto"><TextoSeguro valor={x.medio.nombre} maxLargo={240} /></span>
                  )}
                  {accionDeMedio(x.medio, p.ahora) === 'ver' && x.medio?.origen === 'enviado' && (
                    <VisorMedio tenantId={tenantId} conversacionId={ficha.id} idMeta="" mensajeId={x.id} medio={x.medio} />
                  )}
                  {accionDeMedio(x.medio, p.ahora) === 'ver' && x.medio?.origen !== 'enviado' && x.idMeta && x.medio && (
                    <VisorMedio tenantId={tenantId} conversacionId={ficha.id} idMeta={x.idMeta} medio={x.medio} />
                  )}
                  {accionDeMedio(x.medio, p.ahora) === 'vencido' && (
                    <span className="cv-medio-texto">{x.medio?.origen === 'enviado' ? TEXTO_VENCIDO_ENVIADO : TEXTO_VENCIDO}</span>
                  )}
                  {accionDeMedio(x.medio, p.ahora) === 'pendiente' && <span className="cv-medio-texto">{TEXTO_PENDIENTE}</span>}
                  {accionDeMedio(x.medio, p.ahora) === 'anotado' && x.medio && (
                    <span className="cv-medio-texto">{textoAnotado(x.medio.mime)}</span>
                  )}
                  <time dateTime={x.ts ? new Date(x.ts).toISOString() : undefined}>{x.ts ? horaCorta(x.ts) : ''}</time>
                  {esPersona && x.estadoEnvio && (
                    <span className={`cv-envio cv-envio--${vencido === 'pendiente' ? 'rechazado' : vencido === 'enviando' ? 'incierto' : x.estadoEnvio}`} data-estado={vencido ?? x.estadoEnvio}>
                      {textoEstadoMensaje(x.estadoEnvio, vencido, x.codigoEnvio)}
                    </span>
                  )}
                  {esPersona && x.estadoEnvio === 'rechazado' && (
                    <span className="cv-envio cv-envio--motivo" data-testid="motivo-rechazo">
                      {textoRechazoMeta(x.codigoEnvio, x.esperaSegundos)}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        {m.modoSalto && (
          <div className="cv-mas">
            <Link to={p.hrefUltimo} className="btn btn-cta">Ir a los últimos mensajes ↓</Link>
          </div>
        )}
        </div>
      </div>

      <PiezasDePersona
        zona="barra" tenantId={tenantId} conversacionId={ficha.id} nombreContacto={ficha.nombre} telefono={ficha.telefono}
        ultimoEntranteEn={ficha.ultimoEntranteEn} miUid={p.miUid}
        verEscribir={acciones.verEscribir} habilitados={acciones.habilitados} retomadoEn={retomadoEn} puedeAdjuntar={puedeAdjuntar}
        avisoSinArchivos={!puedeAdjuntar && vioAdjuntar.current && p.puedeEnviarMedios && (ventanaEnvio !== 'abierta' || !acciones.verEscribir)}
        capa={p.capa} capaAdjunto={p.capaAdjunto}
      />
    </div>
  );
}
